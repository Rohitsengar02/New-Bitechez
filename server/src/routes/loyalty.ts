import type { FastifyInstance, FastifyRequest } from 'fastify'
import type pg from 'pg'
import { z } from 'zod'
import { q, one, tx } from '../db.js'
import { allow } from '../redis.js'
import { parse, bad, forbidden, notFound, tooMany, conflict, HttpError } from '../lib/http.js'
import { requireUser, requireAdmin } from '../lib/auth.js'
import { hashPassword, verifyPassword, hmac, normMobile, safeEqual } from '../lib/security.js'
import { config } from '../config.js'
import { outletOpen } from './public.js'
import { getSetting } from '../lib/kv.js'
import { billingDefaults } from './subs.js'
import { randomBytes } from 'node:crypto'
import { loyaltyEvent } from '../lib/flows.js'
import { requireModule } from '../lib/platform.js'

// Guest loyalty kept on the server: one stamp card and points balance per restaurant (shared by its outlets),
// set by bills the counter settles and by staff who give or take stamps and points. Guests sign in on the
// table QR page with their mobile number and a 4-digit PIN, and see the bills of the outlet they are at.

export type LoyaltySettings = {
  on: boolean
  rupeesPerPoint: number
  stampMin: number
  stampsForGift: number
  gift: string
  welcome: number
  autoStamp: boolean
  autoPoints: boolean
  redeem: { points: number; value: number }[]
  referral: Referral
}
/** Refer a friend: the friend's first order gets money off, the referrer gets points once that order is paid. */
export type Referral = { on: boolean; friendOff: number; referrerPoints: number; minBill: number; perReferrerMonth: number; perIpDay: number; campaign: string; endsAt: string | null }
export const referralDefaults: Referral = { on: true, friendOff: 50, referrerPoints: 100, minBill: 199, perReferrerMonth: 10, perIpDay: 3, campaign: 'Refer a friend', endsAt: null }
export const loyaltyDefaults: LoyaltySettings = {
  on: true, rupeesPerPoint: 10, stampMin: 200, stampsForGift: 5, gift: 'Free dessert of your choice', welcome: 50, autoStamp: true, autoPoints: true,
  redeem: [{ points: 100, value: 25 }, { points: 200, value: 60 }, { points: 500, value: 175 }],
  referral: referralDefaults
}

/** Referrals are a paid add-on (₹299 a month by default), included in the plans the BiteChez admin picks. */
export async function referralsAllowed(restaurantId: string) {
  const r = await one<{ plan_id: string; addons: string[] | null; promo_plan: string | null; promo_until: Date | null }>('SELECT plan_id, addons, promo_plan, promo_until FROM restaurants WHERE id = $1', [restaurantId])
  if (!r) return false
  const b = await getSetting('billing', billingDefaults)
  const plan = r.promo_plan && r.promo_until && r.promo_until.getTime() > Date.now() ? r.promo_plan : r.plan_id
  return (r.addons ?? []).includes('referrals') || b.referralAddon.includedIn.includes(plan)
}
const referralLive = (r: Referral) => r.on && (!r.endsAt || new Date(r.endsAt).getTime() > Date.now())
const newRefCode = () => {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  return [...randomBytes(6)].map((b) => abc[b % abc.length]).join('')
}
async function refCodeFor(restaurantId: string, phone: string, c?: pg.PoolClient) {
  for (let i = 0; i < 5; i++) {
    const r = await one<{ ref_code: string }>(
      'UPDATE guests SET ref_code = COALESCE(ref_code, $3) WHERE restaurant_id = $1 AND phone = $2 RETURNING ref_code',
      [restaurantId, phone, newRefCode()],
      c
    ).catch((e) => (String(e.message).includes('guests_ref_code_uq') ? undefined : Promise.reject(e)))
    if (r !== undefined) return r?.ref_code ?? null
  }
  return null
}

const int = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d
}

export async function loyaltySettings(outletId: string): Promise<LoyaltySettings> {
  const row = await one<{ data: { loyalty?: Partial<LoyaltySettings> } }>("SELECT data FROM sync_docs WHERE outlet_id = $1 AND store = 'ops' AND coll = 'outlet' AND NOT deleted LIMIT 1", [outletId])
  const l = row?.data?.loyalty ?? {}
  const d = loyaltyDefaults
  const redeem = Array.isArray(l.redeem)
    ? l.redeem.map((r) => ({ points: int(r?.points, 10, 100000, 0), value: int(r?.value, 1, 10000, 0) })).filter((r) => r.points && r.value).slice(0, 6)
    : d.redeem
  return {
    on: l.on !== false,
    rupeesPerPoint: int(l.rupeesPerPoint, 1, 1000, d.rupeesPerPoint),
    stampMin: int(l.stampMin, 0, 100000, d.stampMin),
    stampsForGift: int(l.stampsForGift, 2, 20, d.stampsForGift),
    gift: String(l.gift ?? d.gift).slice(0, 80) || d.gift,
    welcome: int(l.welcome, 0, 1000, d.welcome),
    autoStamp: l.autoStamp !== false,
    autoPoints: l.autoPoints !== false,
    redeem: redeem.length ? redeem.sort((a, b) => a.points - b.points) : d.redeem,
    referral: (() => {
      const r = (l.referral ?? {}) as Partial<Referral>
      const rd = referralDefaults
      return {
        on: r.on !== false,
        friendOff: int(r.friendOff, 0, 5000, rd.friendOff),
        referrerPoints: int(r.referrerPoints, 0, 10000, rd.referrerPoints),
        minBill: int(r.minBill, 0, 100000, rd.minBill),
        perReferrerMonth: int(r.perReferrerMonth, 1, 500, rd.perReferrerMonth),
        perIpDay: int(r.perIpDay, 1, 50, rd.perIpDay),
        campaign: String(r.campaign ?? rd.campaign).slice(0, 60) || rd.campaign,
        endsAt: typeof r.endsAt === 'string' && !Number.isNaN(Date.parse(r.endsAt)) ? r.endsAt : null
      }
    })()
  }
}

type GuestRow = {
  phone: string; name: string; birthday: string | null; pin_hash: string | null; points: number; lifetime_points: number; stamps: number; cards: number
  visits: number; spend: number; favourites: string[]; note: string; created_at: Date; last_visit_at: Date | null
}
const GCOLS = 'phone, name, birthday::text AS birthday, pin_hash, points, lifetime_points, stamps, cards, visits, spend, favourites, note, created_at, last_visit_at'

const tokenFor = (rid: string, phone: string, pinHash: string) => hmac(config.appSecret, `guest|${rid}|${phone}|${pinHash}`).slice(0, 48)
const code = () => Math.random().toString(36).slice(2, 8).toUpperCase()

/** Adds (or takes) points or stamps, with a ledger line. A full stamp card turns into a gift voucher. */
export async function adjust(
  c: pg.PoolClient,
  a: { restaurantId: string; outletId: string | null; phone: string; kind: 'points' | 'stamps'; delta: number; note: string; by: string; ref?: string | null; settings: LoyaltySettings }
) {
  if (!a.delta) return { gifts: 0, codes: [] as string[] }
  if (a.ref) {
    const ins = await one('INSERT INTO guest_ledger (restaurant_id, outlet_id, phone, kind, delta, note, ref, by_name) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING RETURNING id', [a.restaurantId, a.outletId, a.phone, a.kind, a.delta, a.note, a.ref, a.by], c)
    if (!ins) return { gifts: 0, codes: [] as string[] } // already applied
  } else {
    await q('INSERT INTO guest_ledger (restaurant_id, outlet_id, phone, kind, delta, note, by_name) VALUES ($1,$2,$3,$4,$5,$6,$7)', [a.restaurantId, a.outletId, a.phone, a.kind, a.delta, a.note, a.by], c)
  }
  if (a.kind === 'points') {
    const r = await one('UPDATE guests SET points = points + $3, lifetime_points = lifetime_points + GREATEST($3, 0) WHERE restaurant_id = $1 AND phone = $2 AND points + $3 >= 0 RETURNING points', [a.restaurantId, a.phone, a.delta], c)
    if (!r) throw bad('Not enough points for that.')
    return { gifts: 0, codes: [] as string[] }
  }
  const g = await one<{ stamps: number }>('SELECT stamps FROM guests WHERE restaurant_id = $1 AND phone = $2 FOR UPDATE', [a.restaurantId, a.phone], c)
  if (!g) throw notFound('Guest not found')
  let stamps = g.stamps + a.delta
  if (stamps < 0) throw bad('The guest does not have that many stamps.')
  let gifts = 0
  const codes: string[] = []
  while (stamps >= a.settings.stampsForGift) {
    stamps -= a.settings.stampsForGift
    gifts++
    const k = code()
    codes.push(k)
    await q("INSERT INTO guest_rewards (restaurant_id, phone, code, label, kind) VALUES ($1,$2,$3,$4,'stamp-gift')", [a.restaurantId, a.phone, k, a.settings.gift], c)
  }
  await q('UPDATE guests SET stamps = $3, cards = cards + $4 WHERE restaurant_id = $1 AND phone = $2', [a.restaurantId, a.phone, stamps, gifts], c)
  return { gifts, codes }
}

type BillDoc = {
  id?: string; status?: string; phone?: string; customer?: string; billNo?: string; channel?: string; tableId?: string; paidAt?: number; payMode?: string; discountPct?: number
  lines?: { name?: string; variant?: string; qty?: number; unitPrice?: number }[]
  bill?: { subtotal?: number; discount?: number; gst?: number; total?: number }
}

/** Called after the counter syncs its orders: every paid bill with a guest phone is copied for the guest and earns points and a stamp. */
export async function recordBills(restaurantId: string, outletId: string, docs: { id: string; data: unknown }[]) {
  const paid = docs.map((d) => ({ id: d.id, o: d.data as BillDoc })).filter((x) => x.o?.status === 'paid' && normMobile(x.o.phone ?? ''))
  if (!paid.length) return
  const s = await loyaltySettings(outletId)
  for (const { id, o } of paid) {
    const phone = normMobile(o.phone!)!
    const lines = (o.lines ?? []).slice(0, 200).map((l) => ({ name: String(l.name ?? '').slice(0, 120) + (l.variant ? ` (${String(l.variant).slice(0, 40)})` : ''), qty: Number(l.qty) || 0, price: Math.round(Number(l.unitPrice) || 0) }))
    const subtotal = o.bill?.subtotal ?? lines.reduce((a, l) => a + l.qty * l.price, 0)
    const discount = o.bill?.discount ?? Math.round(subtotal * ((Number(o.discountPct) || 0) / 100))
    const tax = Math.round(o.bill?.gst ?? (subtotal - discount) * 0.05)
    const total = Math.round(o.bill?.total ?? subtotal - discount + tax)
    const paidAt = new Date(Number(o.paidAt) || Date.now())
    let stamp: { codes: string[] } | null = null
    let points = 0
    await tx(async (c) => {
      const ins = await one(
        `INSERT INTO guest_bills (restaurant_id, outlet_id, order_id, phone, bill_no, channel, table_id, lines, subtotal, discount, tax, total, pay_mode, paid_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) ON CONFLICT (outlet_id, order_id) DO NOTHING RETURNING order_id`,
        [restaurantId, outletId, id, phone, String(o.billNo ?? ''), String(o.channel ?? ''), o.tableId ?? null, JSON.stringify(lines), subtotal, discount, tax, total, String(o.payMode ?? ''), paidAt],
        c
      )
      if (!ins) return // this bill was already counted
      await q(
        `INSERT INTO guests (restaurant_id, phone, name, first_outlet, visits, spend, last_visit_at) VALUES ($1,$2,$3,$4,1,$5,$6)
         ON CONFLICT (restaurant_id, phone) DO UPDATE SET visits = guests.visits + 1, spend = guests.spend + $5, last_visit_at = GREATEST(guests.last_visit_at, $6),
           name = CASE WHEN guests.name = '' THEN EXCLUDED.name ELSE guests.name END`,
        [restaurantId, phone, String(o.customer ?? '').slice(0, 80), outletId, total, paidAt],
        c
      )
      await settleReferral(c, restaurantId, outletId, phone, total, `${o.billNo || id}`, s)
      if (!s.on) return
      const pts = s.autoPoints ? Math.floor(Math.max(0, subtotal - discount) / s.rupeesPerPoint) : 0
      if (pts) await adjust(c, { restaurantId, outletId, phone, kind: 'points', delta: pts, note: `Bill ${o.billNo || ''}`.trim(), by: 'Bill', ref: `bill:${outletId}:${id}`, settings: s })
      points = pts
      if (s.autoStamp && subtotal - discount >= s.stampMin) {
        // One stamp a day, like a paper card.
        const today = await one("SELECT 1 FROM guest_ledger WHERE restaurant_id = $1 AND phone = $2 AND kind = 'stamps' AND delta > 0 AND ref LIKE 'bill:%' AND created_at > now() - interval '20 hours'", [restaurantId, phone], c)
        if (!today) stamp = await adjust(c, { restaurantId, outletId, phone, kind: 'stamps', delta: 1, note: `Bill ${o.billNo || ''}`.trim(), by: 'Bill', ref: `bill:${outletId}:${id}`, settings: s })
      }
    }).catch((e) => console.error('loyalty: bill', id, e))
    // WhatsApp: "you earned a stamp" and "your card is full" messages.
    const st = stamp as { codes: string[] } | null
    if (st) void loyaltyEvent({ restaurantId, outletId, phone, key: `bill:${outletId}:${id}`, codes: st.codes, points, settings: s }).catch((e) => console.error('flows: stamp', e))
  }
}

/** The friend's first paid bill at or above the minimum rewards the referrer. Runs inside the bill's transaction. */
async function settleReferral(c: pg.PoolClient, restaurantId: string, outletId: string, phone: string, total: number, billRef: string, s: LoyaltySettings) {
  const ref = await one<{ referrer_phone: string }>("SELECT referrer_phone FROM guest_referrals WHERE restaurant_id = $1 AND friend_phone = $2 AND status = 'pending' FOR UPDATE", [restaurantId, phone], c)
  if (!ref) return
  if (total < s.referral.minBill) return // waits for a bigger bill
  const month = await one<{ n: number }>("SELECT count(*)::int AS n FROM guest_referrals WHERE restaurant_id = $1 AND referrer_phone = $2 AND status = 'rewarded' AND rewarded_at > now() - interval '30 days'", [restaurantId, ref.referrer_phone], c)
  if ((month?.n ?? 0) >= s.referral.perReferrerMonth) {
    await q("UPDATE guest_referrals SET status = 'rejected', reason = 'monthly limit reached', bill_ref = $3 WHERE restaurant_id = $1 AND friend_phone = $2", [restaurantId, phone, billRef], c)
    return
  }
  await q("UPDATE guest_referrals SET status = 'rewarded', rewarded_at = now(), bill_ref = $3 WHERE restaurant_id = $1 AND friend_phone = $2", [restaurantId, phone, billRef], c)
  if (s.referral.referrerPoints) {
    await adjust(c, { restaurantId, outletId, phone: ref.referrer_phone, kind: 'points', delta: s.referral.referrerPoints, note: `Friend's first order (${phone.slice(-4).padStart(10, '•')})`, by: 'Referral', ref: `referral:${phone}`, settings: s })
  }
}

// ------------------------------------------------------------------ guest side

const P = z.object({ outletId: z.string().uuid() })
const Phone = z.string().max(20)
const Pin = z.string().regex(/^\d{4}$/, 'Use a 4-digit PIN')

function guestAuth(req: FastifyRequest) {
  const phone = normMobile(String(req.headers['x-guest-phone'] ?? ''))
  const token = String(req.headers['x-guest-token'] ?? '')
  if (!phone || !token) throw new HttpError(401, 'guest_signin', 'Please sign in again')
  return { phone, token }
}

async function signedGuest(req: FastifyRequest, outletId: string) {
  const o = await outletOpen(outletId)
  const { phone, token } = guestAuth(req)
  const g = await one<GuestRow>(`SELECT ${GCOLS} FROM guests WHERE restaurant_id = $1 AND phone = $2`, [o.restaurant_id, phone])
  if (!g?.pin_hash || !safeEqual(token, tokenFor(o.restaurant_id, phone, g.pin_hash))) throw new HttpError(401, 'guest_signin', 'Please sign in again')
  return { o, g, phone }
}

/** A new guest signs up with a friend's code. Checks for abuse before the friend's voucher is given. */
async function applyReferral(c: pg.PoolClient, a: { restaurantId: string; phone: string; code: string; ip: string; existing: { visits: number } | undefined; s: LoyaltySettings }): Promise<string> {
  const r = a.s.referral
  if (!referralLive(r) || !(await referralsAllowed(a.restaurantId))) return 'Referrals are not running here right now.'
  const referrer = await one<{ phone: string }>('SELECT phone FROM guests WHERE restaurant_id = $1 AND ref_code = $2', [a.restaurantId, a.code.toUpperCase()], c)
  if (!referrer) return 'That referral code was not found.'
  const reject = async (reason: string, msg: string) => {
    await q("INSERT INTO guest_referrals (restaurant_id, friend_phone, referrer_phone, status, reason, ip) VALUES ($1,$2,$3,'rejected',$4,$5) ON CONFLICT DO NOTHING", [a.restaurantId, a.phone, referrer.phone, reason, a.ip], c)
    return msg
  }
  if (referrer.phone === a.phone) return 'You cannot use your own code.'
  if (await one('SELECT 1 FROM guest_referrals WHERE restaurant_id = $1 AND friend_phone = $2', [a.restaurantId, a.phone], c)) return 'This number has already used a referral code.'
  if (a.existing && a.existing.visits > 0) return reject('existing guest', 'Referral offers are for first-time guests.')
  const ipCount = await one<{ n: number }>("SELECT count(*)::int AS n FROM guest_referrals WHERE restaurant_id = $1 AND ip = $2 AND created_at > now() - interval '24 hours'", [a.restaurantId, a.ip], c)
  if ((ipCount?.n ?? 0) >= r.perIpDay) return reject('too many from one network', 'Too many sign-ups from this network today.')
  const ring = await one('SELECT 1 FROM guest_referrals WHERE restaurant_id = $1 AND friend_phone = $2 AND referrer_phone = $3', [a.restaurantId, referrer.phone, a.phone], c)
  if (ring) return reject('referral loop', 'This referral could not be applied.')
  await q("INSERT INTO guest_referrals (restaurant_id, friend_phone, referrer_phone, ip) VALUES ($1,$2,$3,$4)", [a.restaurantId, a.phone, referrer.phone, a.ip], c)
  if (r.friendOff) {
    const label = `₹${r.friendOff} off your first order${r.minBill ? ` above ₹${r.minBill}` : ''}`
    await q("INSERT INTO guest_rewards (restaurant_id, phone, code, label, kind) VALUES ($1,$2,$3,$4,'referral')", [a.restaurantId, a.phone, code(), label], c)
  }
  return `Referral applied: ₹${r.friendOff} off is waiting in your rewards.`
}

async function referralInfo(restaurantId: string, phone: string, s: LoyaltySettings) {
  if (!referralLive(s.referral) || !(await referralsAllowed(restaurantId))) return null
  const [code, stats] = await Promise.all([
    refCodeFor(restaurantId, phone),
    one<{ friends: number; pending: number }>("SELECT count(*) FILTER (WHERE status = 'rewarded')::int AS friends, count(*) FILTER (WHERE status = 'pending')::int AS pending FROM guest_referrals WHERE restaurant_id = $1 AND referrer_phone = $2", [restaurantId, phone])
  ])
  return { code, campaign: s.referral.campaign, friendOff: s.referral.friendOff, referrerPoints: s.referral.referrerPoints, minBill: s.referral.minBill, friends: stats?.friends ?? 0, pending: stats?.pending ?? 0 }
}

async function profile(outletId: string, restaurantId: string, g: GuestRow) {
  const s = await loyaltySettings(outletId)
  const [ledger, rewards, bills, outlet] = await Promise.all([
    q("SELECT kind, delta, note, created_at AS at FROM guest_ledger WHERE restaurant_id = $1 AND phone = $2 ORDER BY id DESC LIMIT 40", [restaurantId, g.phone]),
    q('SELECT id, code, label, kind, used_at, created_at AS at FROM guest_rewards WHERE restaurant_id = $1 AND phone = $2 ORDER BY created_at DESC LIMIT 50', [restaurantId, g.phone]),
    // Only this outlet's bills: a guest scanning a table QR here sees what they ordered here.
    q('SELECT order_id AS id, bill_no, channel, table_id, lines, subtotal, discount, tax, total, pay_mode, paid_at FROM guest_bills WHERE outlet_id = $1 AND phone = $2 ORDER BY paid_at DESC LIMIT 200', [outletId, g.phone]),
    one<{ data: { name?: string; address?: string; phone?: string; gstin?: string; fssai?: string; legalName?: string } }>("SELECT data FROM sync_docs WHERE outlet_id = $1 AND store = 'ops' AND coll = 'outlet' AND NOT deleted LIMIT 1", [outletId])
  ])
  const od = outlet?.data ?? {}
  return {
    guest: { phone: g.phone, name: g.name, birthday: g.birthday, points: g.points, lifetimePoints: g.lifetime_points, stamps: g.stamps, cards: g.cards, visits: g.visits, spend: g.spend, favourites: g.favourites, createdAt: g.created_at },
    settings: { rupeesPerPoint: s.rupeesPerPoint, stampMin: s.stampMin, stampsForGift: s.stampsForGift, gift: s.gift, welcome: s.welcome, redeem: s.redeem, on: s.on },
    ledger, rewards, bills,
    referral: await referralInfo(restaurantId, g.phone, s),
    outlet: { name: od.name ?? '', address: od.address ?? '', phone: od.phone ?? '', gstin: od.gstin ?? '', fssai: od.fssai ?? '', legalName: od.legalName ?? '' }
  }
}

export default async function loyaltyRoutes(app: FastifyInstance) {
  /** Is this number already a guest here? Only the first name is returned. */
  app.post('/api/qr/:outletId/guest/lookup', async (req) => {
    const { outletId } = parse(P, req.params)
    if (!(await allow(`lg:l:${req.ip}`, 40, 600))) throw tooMany()
    const b = parse(z.object({ phone: Phone }), req.body)
    const o = await outletOpen(outletId)
    const phone = normMobile(b.phone)
    if (!phone) throw bad('Enter a valid mobile number')
    const g = await one<{ name: string; pin_hash: string | null }>('SELECT name, pin_hash FROM guests WHERE restaurant_id = $1 AND phone = $2', [o.restaurant_id, phone])
    return { exists: !!g, hasPin: !!g?.pin_hash, name: (g?.name ?? '').split(' ')[0] }
  })

  /** First visit, or a guest the counter already knows by number (no PIN yet, or staff reset it). */
  app.post('/api/qr/:outletId/guest/register', async (req) => {
    const { outletId } = parse(P, req.params)
    if (!(await allow(`lg:r:${req.ip}`, 15, 3600))) throw tooMany()
    const b = parse(z.object({ phone: Phone, name: z.string().trim().min(2).max(80), pin: Pin, birthday: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')), ref: z.string().trim().max(12).optional() }), req.body)
    const o = await outletOpen(outletId)
    const phone = normMobile(b.phone)
    if (!phone) throw bad('Enter a valid mobile number')
    if (/^(\d)\1{3}$/.test(b.pin) || b.pin === '1234') throw bad('Pick a PIN that is harder to guess')
    const s = await loyaltySettings(outletId)
    const pinHash = await hashPassword(b.pin)
    let refNote: string | null = null
    const g = await tx(async (c) => {
      const cur = await one<{ pin_hash: string | null; created_at: Date; visits: number }>('SELECT pin_hash, created_at, visits FROM guests WHERE restaurant_id = $1 AND phone = $2 FOR UPDATE', [o.restaurant_id, phone], c)
      if (cur?.pin_hash) throw conflict('This number already has a PIN. Sign in instead.', 'has_pin')
      await q(
        `INSERT INTO guests (restaurant_id, phone, name, birthday, pin_hash, first_outlet) VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (restaurant_id, phone) DO UPDATE SET pin_hash = EXCLUDED.pin_hash, name = EXCLUDED.name, birthday = COALESCE(EXCLUDED.birthday, guests.birthday)`,
        [o.restaurant_id, phone, b.name, b.birthday || null, pinHash, outletId],
        c
      )
      const welcomed = await one("SELECT 1 FROM guest_ledger WHERE restaurant_id = $1 AND phone = $2 AND ref = 'welcome'", [o.restaurant_id, phone], c)
      if (s.on && s.welcome && !welcomed) await adjust(c, { restaurantId: o.restaurant_id, outletId, phone, kind: 'points', delta: s.welcome, note: 'Welcome bonus', by: 'BiteChez', ref: 'welcome', settings: s })
      if (b.ref) refNote = await applyReferral(c, { restaurantId: o.restaurant_id, phone, code: b.ref, ip: req.ip, existing: cur, s })
      return one<GuestRow>(`SELECT ${GCOLS} FROM guests WHERE restaurant_id = $1 AND phone = $2`, [o.restaurant_id, phone], c)
    })
    return { token: tokenFor(o.restaurant_id, phone, g!.pin_hash!), referralNote: refNote, ...(await profile(outletId, o.restaurant_id, g!)) }
  })

  /** Shows whose code it is before the friend signs up. */
  app.get('/api/qr/:outletId/referral/:code', async (req) => {
    const { outletId, code: rc } = parse(P.extend({ code: z.string().regex(/^[A-Za-z0-9]{4,12}$/) }), req.params)
    if (!(await allow(`lg:rc:${req.ip}`, 30, 600))) throw tooMany()
    const o = await outletOpen(outletId)
    const s = await loyaltySettings(outletId)
    if (!referralLive(s.referral) || !(await referralsAllowed(o.restaurant_id))) return { valid: false }
    const g = await one<{ name: string }>('SELECT name FROM guests WHERE restaurant_id = $1 AND ref_code = $2', [o.restaurant_id, rc.toUpperCase()])
    return g ? { valid: true, name: g.name.split(' ')[0], friendOff: s.referral.friendOff, minBill: s.referral.minBill, campaign: s.referral.campaign } : { valid: false }
  })

  app.post('/api/qr/:outletId/guest/login', async (req) => {
    const { outletId } = parse(P, req.params)
    const b = parse(z.object({ phone: Phone, pin: Pin }), req.body)
    const o = await outletOpen(outletId)
    const phone = normMobile(b.phone)
    if (!phone) throw bad('Enter a valid mobile number')
    if (!(await allow(`lg:pin:${o.restaurant_id}:${phone}`, 6, 900)) || !(await allow(`lg:pinip:${req.ip}`, 40, 900))) throw tooMany('Too many wrong PINs. Wait 15 minutes, or ask the staff to reset your PIN.')
    const g = await one<GuestRow>(`SELECT ${GCOLS} FROM guests WHERE restaurant_id = $1 AND phone = $2`, [o.restaurant_id, phone])
    if (!g?.pin_hash) throw bad('Set up your PIN first', 'no_pin')
    if (!(await verifyPassword(b.pin, g.pin_hash))) throw forbidden('Wrong PIN. Try again.', 'wrong_pin')
    return { token: tokenFor(o.restaurant_id, phone, g.pin_hash), ...(await profile(outletId, o.restaurant_id, g)) }
  })

  app.get('/api/qr/:outletId/guest/me', async (req) => {
    const { outletId } = parse(P, req.params)
    if (!(await allow(`lg:me:${req.ip}`, 240, 600))) throw tooMany()
    const { o, g } = await signedGuest(req, outletId)
    return profile(outletId, o.restaurant_id, g)
  })

  app.post('/api/qr/:outletId/guest/profile', async (req) => {
    const { outletId } = parse(P, req.params)
    const { o, phone } = await signedGuest(req, outletId)
    const b = parse(z.object({ name: z.string().trim().min(2).max(80).optional(), birthday: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), favourites: z.array(z.string().max(60)).max(200).optional() }), req.body)
    await q(
      `UPDATE guests SET name = COALESCE($3, name), birthday = CASE WHEN $4::boolean THEN $5::date ELSE birthday END, favourites = COALESCE($6, favourites) WHERE restaurant_id = $1 AND phone = $2`,
      [o.restaurant_id, phone, b.name ?? null, b.birthday !== undefined, b.birthday ?? null, b.favourites ? JSON.stringify(b.favourites) : null]
    )
    const g = await one<GuestRow>(`SELECT ${GCOLS} FROM guests WHERE restaurant_id = $1 AND phone = $2`, [o.restaurant_id, phone])
    return profile(outletId, o.restaurant_id, g!)
  })

  app.post('/api/qr/:outletId/guest/pin', async (req) => {
    const { outletId } = parse(P, req.params)
    const { o, g, phone } = await signedGuest(req, outletId)
    const b = parse(z.object({ oldPin: Pin, newPin: Pin }), req.body)
    if (!(await allow(`lg:pin:${o.restaurant_id}:${phone}`, 6, 900))) throw tooMany()
    if (!(await verifyPassword(b.oldPin, g.pin_hash!))) throw forbidden('Your current PIN is not right.', 'wrong_pin')
    if (/^(\d)\1{3}$/.test(b.newPin) || b.newPin === '1234') throw bad('Pick a PIN that is harder to guess')
    const pinHash = await hashPassword(b.newPin)
    await q('UPDATE guests SET pin_hash = $3 WHERE restaurant_id = $1 AND phone = $2', [o.restaurant_id, phone, pinHash])
    return { token: tokenFor(o.restaurant_id, phone, pinHash) }
  })

  /** Spend points on this table's bill. The counter adds the discount line by itself. */
  app.post('/api/qr/:outletId/guest/redeem', async (req) => {
    const { outletId } = parse(P, req.params)
    if (!(await allow(`lg:rd:${req.ip}`, 20, 600))) throw tooMany()
    const { o, g, phone } = await signedGuest(req, outletId)
    const b = parse(z.object({ orderRef: z.string().regex(/^[A-Za-z0-9_-]{4,60}$/), points: z.number().int() }), req.body)
    const s = await loyaltySettings(outletId)
    const opt = s.redeem.find((r) => r.points === b.points)
    if (!s.on || !opt) throw bad('That reward is not available.')
    const ord = await one<{ data: { type?: string; phone?: string; table?: string; at?: number } }>("SELECT data FROM sync_docs WHERE outlet_id = $1 AND store = 'qr' AND coll = 'inbox' AND doc_id = $2 AND NOT deleted", [outletId, b.orderRef])
    if (ord?.data?.type !== 'order' || normMobile(ord.data.phone ?? '') !== phone) throw notFound('Order not found')
    if (Date.now() - (Number(ord.data.at) || 0) > 6 * 3600_000) throw forbidden('This order is too old to use points on.', 'order_old')
    return tx(async (c) => {
      const used = await one("SELECT 1 FROM guest_ledger WHERE restaurant_id = $1 AND phone = $2 AND ref = $3", [o.restaurant_id, phone, `redeem:${b.orderRef}`], c)
      if (used) throw bad('Points were already used on this order.')
      await adjust(c, { restaurantId: o.restaurant_id, outletId, phone, kind: 'points', delta: -opt.points, note: `₹${opt.value} off at table ${ord.data.table ?? ''}`.trim(), by: 'Guest', ref: `redeem:${b.orderRef}`, settings: s })
      const ev = { type: 'reward', source: 'loyalty', ref: `lp_${b.orderRef}`, orderRef: b.orderRef, table: String(ord.data.table ?? ''), amount: opt.value, points: opt.points, name: g.name, phone, at: Date.now() }
      await q(`INSERT INTO sync_docs (outlet_id, store, coll, doc_id, data, device) VALUES ($1,'qr','inbox',$2,$3,'guest') ON CONFLICT (outlet_id, store, coll, doc_id) DO NOTHING`, [outletId, ev.ref, JSON.stringify(ev)], c)
      const p = await one<{ points: number }>('SELECT points FROM guests WHERE restaurant_id = $1 AND phone = $2', [o.restaurant_id, phone], c)
      return { amount: opt.value, points: p?.points ?? 0 }
    })
  })

  /** Show a gift voucher to the waiter: the counter gets a request and the voucher is marked used. */
  app.post('/api/qr/:outletId/guest/rewards/:id/use', async (req) => {
    const { outletId, id } = parse(P.extend({ id: z.string().uuid() }), req.params)
    const { o, g, phone } = await signedGuest(req, outletId)
    const b = parse(z.object({ table: z.string().max(20).default('') }), req.body ?? {})
    const r = await one<{ code: string; label: string }>('UPDATE guest_rewards SET used_at = now(), used_by = $4 WHERE id = $1 AND restaurant_id = $2 AND phone = $3 AND used_at IS NULL RETURNING code, label', [id, o.restaurant_id, phone, 'Guest'])
    if (!r) throw bad('This reward was already used.')
    const ref = `rw_${id.replace(/-/g, '').slice(0, 20)}`
    const ev = { type: 'request', table: b.table, kind: 'Special', note: `Reward: ${g.name} (+91 ${phone}) is using "${r.label}", code ${r.code}`, at: Date.now() }
    await q(`INSERT INTO sync_docs (outlet_id, store, coll, doc_id, data, device) VALUES ($1,'qr','inbox',$2,$3,'guest') ON CONFLICT DO NOTHING`, [outletId, ref, JSON.stringify(ev)])
    return { ok: true, code: r.code }
  })

  /** A birthday treat once a year, in the birthday month. */
  app.post('/api/qr/:outletId/guest/birthday', async (req) => {
    const { outletId } = parse(P, req.params)
    const { o, g, phone } = await signedGuest(req, outletId)
    if (!g.birthday || new Date(g.birthday).getMonth() !== new Date().getMonth()) throw bad('Your birthday treat opens in your birthday month.')
    const y = new Date().getFullYear()
    const had = await one("SELECT 1 FROM guest_rewards WHERE restaurant_id = $1 AND phone = $2 AND kind = 'birthday' AND date_part('year', created_at) = $3", [o.restaurant_id, phone, y])
    if (!had) await q("INSERT INTO guest_rewards (restaurant_id, phone, code, label, kind) VALUES ($1,$2,$3,'Birthday treat: free dessert','birthday')", [o.restaurant_id, phone, code()])
    return profile(outletId, o.restaurant_id, g)
  })

  // ------------------------------------------------------------------ owner side: Customers page

  const Ph = z.object({ phone: z.string().regex(/^[6-9]\d{9}$/) })

  /** Referral results for the restaurant: who brought whom, and what was given. */
  app.get('/api/me/referrals', async (req) => {
    const user = await requireUser(req)
    const rid = user.restaurantId
    const [allowed, stats, top, recent, b] = await Promise.all([
      referralsAllowed(rid),
      one(`SELECT count(*)::int AS total, count(*) FILTER (WHERE status = 'rewarded')::int AS rewarded, count(*) FILTER (WHERE status = 'pending')::int AS pending,
             count(*) FILTER (WHERE status = 'rejected')::int AS rejected FROM guest_referrals WHERE restaurant_id = $1`, [rid]),
      q(`SELECT r.referrer_phone AS phone, max(g.name) AS name, count(*) FILTER (WHERE r.status = 'rewarded')::int AS friends, count(*)::int AS total
           FROM guest_referrals r LEFT JOIN guests g ON g.restaurant_id = r.restaurant_id AND g.phone = r.referrer_phone
          WHERE r.restaurant_id = $1 GROUP BY r.referrer_phone ORDER BY friends DESC, total DESC LIMIT 10`, [rid]),
      q(`SELECT r.friend_phone, f.name AS friend_name, r.referrer_phone, g.name AS referrer_name, r.status, r.reason, r.created_at, r.rewarded_at
           FROM guest_referrals r LEFT JOIN guests f ON f.restaurant_id = r.restaurant_id AND f.phone = r.friend_phone
           LEFT JOIN guests g ON g.restaurant_id = r.restaurant_id AND g.phone = r.referrer_phone
          WHERE r.restaurant_id = $1 ORDER BY r.created_at DESC LIMIT 50`, [rid]),
      getSetting('billing', billingDefaults)
    ])
    const spend = await one<{ n: number }>("SELECT COALESCE(sum(b.total), 0)::int AS n FROM guest_bills b JOIN guest_referrals r ON r.restaurant_id = b.restaurant_id AND r.friend_phone = b.phone AND r.status = 'rewarded' WHERE b.restaurant_id = $1", [rid])
    return { allowed, addonPrice: b.referralAddon.price, includedIn: b.referralAddon.includedIn, stats: { ...stats, friendSpend: spend?.n ?? 0 }, top, recent }
  })

  /** BiteChez admin: referrals across restaurants. */
  app.get('/api/admin/referrals', async (req) => {
    await requireAdmin(req)
    const [totals, byRestaurant, flagged, b] = await Promise.all([
      one(`SELECT count(*)::int AS total, count(*) FILTER (WHERE status = 'rewarded')::int AS rewarded, count(*) FILTER (WHERE status = 'pending')::int AS pending,
             count(*) FILTER (WHERE status = 'rejected')::int AS rejected, count(DISTINCT restaurant_id)::int AS restaurants FROM guest_referrals`),
      q(`SELECT x.id, x.name, x.plan_id, x.addons, count(r.*)::int AS total, count(r.*) FILTER (WHERE r.status = 'rewarded')::int AS rewarded,
               count(r.*) FILTER (WHERE r.status = 'rejected')::int AS rejected
           FROM restaurants x LEFT JOIN guest_referrals r ON r.restaurant_id = x.id
          WHERE 'referrals' = ANY(x.addons) OR r.restaurant_id IS NOT NULL
          GROUP BY x.id ORDER BY total DESC LIMIT 200`),
      q(`SELECT r.restaurant_id, x.name AS restaurant, r.ip, count(*)::int AS n, max(r.created_at) AS last
           FROM guest_referrals r JOIN restaurants x ON x.id = r.restaurant_id
          WHERE r.ip IS NOT NULL AND r.created_at > now() - interval '7 days'
          GROUP BY r.restaurant_id, x.name, r.ip HAVING count(*) >= 3 ORDER BY n DESC LIMIT 30`),
      getSetting('billing', billingDefaults)
    ])
    return { totals, byRestaurant, flagged, addon: b.referralAddon }
  })

  app.get('/api/me/guests', async (req) => {
    const user = await requireUser(req)
    const f = parse(z.object({ q: z.string().max(80).default(''), sort: z.enum(['recent', 'spend', 'visits', 'points', 'stamps', 'new']).default('recent') }), req.query)
    const order = { recent: 'last_visit_at DESC NULLS LAST', spend: 'spend DESC', visits: 'visits DESC', points: 'points DESC', stamps: 'stamps DESC, cards DESC', new: 'created_at DESC' }[f.sort]
    const like = `%${f.q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`
    const rows = await q(
      `SELECT phone, name, birthday::text AS birthday, points, stamps, cards, visits, spend, created_at, last_visit_at, (pin_hash IS NOT NULL) AS has_pin
       FROM guests WHERE restaurant_id = $1 AND ($2 = '' OR name ILIKE $3 OR phone LIKE $3) ORDER BY ${order} LIMIT 500`,
      [user.restaurantId, f.q, like]
    )
    const stats = await one(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE created_at > date_trunc('month', now()))::int AS new_month,
              count(*) FILTER (WHERE visits >= 2 AND visits < 5)::int AS repeat,
              count(*) FILTER (WHERE visits >= 5)::int AS loyal,
              count(*) FILTER (WHERE last_visit_at < now() - interval '45 days')::int AS inactive,
              COALESCE(sum(spend),0)::bigint AS spend, COALESCE(sum(points),0)::bigint AS points, COALESCE(sum(stamps),0)::bigint AS stamps
       FROM guests WHERE restaurant_id = $1`,
      [user.restaurantId]
    )
    const openRewards = await one<{ n: number }>('SELECT count(*)::int AS n FROM guest_rewards WHERE restaurant_id = $1 AND used_at IS NULL', [user.restaurantId])
    return { rows, stats: { ...stats, openRewards: openRewards?.n ?? 0 } }
  })

  app.get('/api/me/guests/:phone', async (req) => {
    const user = await requireUser(req)
    const { phone } = parse(Ph, req.params)
    const g = await one<GuestRow>(`SELECT ${GCOLS} FROM guests WHERE restaurant_id = $1 AND phone = $2`, [user.restaurantId, phone])
    if (!g) throw notFound('Customer not found')
    const [ledger, rewards, bills, games] = await Promise.all([
      q('SELECT l.kind, l.delta, l.note, l.by_name, l.created_at AS at, o.name AS outlet FROM guest_ledger l LEFT JOIN outlets o ON o.id = l.outlet_id WHERE l.restaurant_id = $1 AND l.phone = $2 ORDER BY l.id DESC LIMIT 100', [user.restaurantId, phone]),
      q('SELECT id, code, label, kind, used_at, used_by, created_at AS at FROM guest_rewards WHERE restaurant_id = $1 AND phone = $2 ORDER BY created_at DESC LIMIT 100', [user.restaurantId, phone]),
      q('SELECT b.order_id AS id, b.bill_no, b.channel, b.table_id, b.lines, b.subtotal, b.discount, b.tax, b.total, b.pay_mode, b.paid_at, o.name AS outlet, o.address AS outlet_address, o.gstin AS outlet_gstin FROM guest_bills b JOIN outlets o ON o.id = b.outlet_id WHERE b.restaurant_id = $1 AND b.phone = $2 ORDER BY b.paid_at DESC LIMIT 100', [user.restaurantId, phone]),
      one<{ points: number; lifetime: number }>('SELECT points, lifetime FROM game_wallets WHERE restaurant_id = $1 AND phone = $2', [user.restaurantId, phone])
    ])
    // Favourite dish from their bills.
    const counts = new Map<string, number>()
    for (const b of bills as { lines: { name: string; qty: number }[] }[]) for (const l of b.lines) counts.set(l.name, (counts.get(l.name) ?? 0) + l.qty)
    const favourite = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
    const { pin_hash, ...rest } = g
    return { guest: { ...rest, has_pin: !!pin_hash, favourite }, ledger, rewards, bills, games: games ?? { points: 0, lifetime: 0 } }
  })

  app.post('/api/me/guests', async (req) => {
    const user = await requireUser(req)
    await requireModule(user.restaurantId, 'crm')
    const b = parse(z.object({ phone: z.string(), name: z.string().trim().min(2).max(80), birthday: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')), outletId: z.string().uuid().optional() }), req.body)
    const phone = normMobile(b.phone)
    if (!phone) throw bad('Enter a valid 10-digit mobile number')
    const r = await one('INSERT INTO guests (restaurant_id, phone, name, birthday) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING phone', [user.restaurantId, phone, b.name, b.birthday || null])
    if (!r) throw conflict('A customer with this number is already saved.')
    return { phone }
  })

  app.patch('/api/me/guests/:phone', async (req) => {
    const user = await requireUser(req)
    const { phone } = parse(Ph, req.params)
    const b = parse(z.object({ name: z.string().trim().min(2).max(80).optional(), birthday: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), note: z.string().max(500).optional() }), req.body)
    await q('UPDATE guests SET name = COALESCE($3, name), birthday = CASE WHEN $4::boolean THEN $5::date ELSE birthday END, note = COALESCE($6, note) WHERE restaurant_id = $1 AND phone = $2', [user.restaurantId, phone, b.name ?? null, b.birthday !== undefined, b.birthday ?? null, b.note ?? null])
    return { ok: true }
  })

  /** Staff give or take stamps or points. Taking is how a reward is redeemed at the counter. */
  app.post('/api/me/guests/:phone/adjust', async (req) => {
    const user = await requireUser(req)
    const { phone } = parse(Ph, req.params)
    const b = parse(z.object({ kind: z.enum(['points', 'stamps']), delta: z.number().int().min(-100000).max(100000).refine((n) => n !== 0, 'Enter an amount'), note: z.string().trim().max(160).default(''), outletId: z.string().uuid().optional() }), req.body)
    if (b.kind === 'stamps' && Math.abs(b.delta) > 50) throw bad('Give or take at most 50 stamps at a time')
    if (!(await allow(`lg:adj:${user.id}`, 120, 600))) throw tooMany()
    let outletId: string | null = null
    if (b.outletId) outletId = (await one<{ id: string }>('SELECT id FROM outlets WHERE id = $1 AND restaurant_id = $2', [b.outletId, user.restaurantId]))?.id ?? null
    outletId ??= (await one<{ id: string }>('SELECT id FROM outlets WHERE restaurant_id = $1 ORDER BY created_at LIMIT 1', [user.restaurantId]))?.id ?? null
    const s = outletId ? await loyaltySettings(outletId) : loyaltyDefaults
    const note = b.note || (b.kind === 'stamps' ? (b.delta > 0 ? 'Stamp from staff' : 'Stamps redeemed') : b.delta > 0 ? 'Points from staff' : 'Points redeemed')
    const r = await tx(async (c) => {
      const g = await one('SELECT 1 FROM guests WHERE restaurant_id = $1 AND phone = $2', [user.restaurantId, phone], c)
      if (!g) throw notFound('Customer not found')
      return adjust(c, { restaurantId: user.restaurantId, outletId, phone, kind: b.kind, delta: b.delta, note, by: user.name, settings: s })
    })
    if (b.kind === 'stamps' && b.delta > 0 && outletId) void loyaltyEvent({ restaurantId: user.restaurantId, outletId, phone, key: `staff:${Date.now()}`, codes: r.codes, points: 0, settings: s }).catch(() => {})
    const g = await one('SELECT points, stamps, cards FROM guests WHERE restaurant_id = $1 AND phone = $2', [user.restaurantId, phone])
    return { ...g, gifts: r.gifts }
  })

  app.post('/api/me/guests/:phone/rewards/:id/use', async (req) => {
    const user = await requireUser(req)
    const { phone, id } = parse(Ph.extend({ id: z.string().uuid() }), req.params)
    const r = await one('UPDATE guest_rewards SET used_at = now(), used_by = $4 WHERE id = $1 AND restaurant_id = $2 AND phone = $3 AND used_at IS NULL RETURNING id', [id, user.restaurantId, phone, user.name])
    if (!r) throw bad('This reward was already used.')
    return { ok: true }
  })

  /** Clears the guest's PIN so they can set a new one on their next scan. */
  // Owner or manager removes a customer: their card, points, stamps, rewards, saved bills and game points.
  // Sales records on the POS stay as they are.
  app.delete('/api/me/guests/:phone', async (req) => {
    const user = await requireUser(req)
    if (user.role !== 'owner' && user.role !== 'manager') throw forbidden('Only the owner or a manager can delete customers')
    const { phone } = parse(Ph, req.params)
    const gone = await tx(async (c) => {
      const r = await c.query('DELETE FROM guests WHERE restaurant_id = $1 AND phone = $2 RETURNING phone', [user.restaurantId, phone])
      if (!r.rowCount) return false
      for (const t of ['guest_ledger', 'guest_rewards', 'guest_bills', 'game_wallets']) await c.query(`DELETE FROM ${t} WHERE restaurant_id = $1 AND phone = $2`, [user.restaurantId, phone])
      return true
    })
    if (!gone) throw notFound('Customer not found')
    return { ok: true }
  })

  app.post('/api/me/guests/:phone/reset-pin', async (req) => {
    const user = await requireUser(req)
    const { phone } = parse(Ph, req.params)
    await q('UPDATE guests SET pin_hash = NULL WHERE restaurant_id = $1 AND phone = $2', [user.restaurantId, phone])
    return { ok: true }
  })
}
