import { q, one } from '../db.js'
import { redis } from '../redis.js'
import { normMobile } from './security.js'
import { enqueueWa, getWa } from './wa.js'
import { openwa, type WaMedia } from './openwa.js'
import { textPdf, cols, money, rupees, type PdfLine } from './pdf.js'
import type { LoyaltySettings } from '../routes/loyalty.js'

// WhatsApp automations that run on the server. The counter, the kitchen screen and the QR page all sync
// their orders here, so a message goes out once per order however many devices touched it, even when
// the counter that took the order is offline later. Each message has a fixed reference
// (flow + order), which makes a second trigger of the same event a no-op.

// ------------------------------------------------------------------ flows

export const TRIGGERS = {
  order_placed: 'Order received',
  order_ready: 'Order ready',
  order_served: 'Order served',
  bill_paid: 'Bill paid',
  order_cancelled: 'Order cancelled',
  stamp_earned: 'Stamp earned',
  reward_unlocked: 'Stamp card full',
  inactive: 'Guest has not visited for a while'
} as const
export type Trigger = keyof typeof TRIGGERS

export type FlowRow = {
  id: string; restaurant_id: string; builtin: string | null; name: string; trigger: Trigger; delay_min: number; message: string
  media: WaMedia | null; attach_bill: boolean; conditions: { minAmount?: number; channels?: string[]; days?: number }; enabled: boolean; sent: number; created_at: Date; updated_at: Date
}

/** Starter flows every restaurant gets, already switched on (except the win-back offer). */
const STARTERS: { key: string; name: string; trigger: Trigger; message: string; delay?: number; bill?: boolean; enabled?: boolean; conditions?: FlowRow['conditions'] }[] = [
  { key: 'placed', name: 'Order received', trigger: 'order_placed', message: 'Hi {name}, we have received your order at {restaurant} 🍽️\n{items}\n\nWe will message you when it is ready.' },
  { key: 'ready', name: 'Order ready', trigger: 'order_ready', message: 'Hi {name}, your order {where} is ready! 🔔' },
  { key: 'served', name: 'Served: ask for a Google review', trigger: 'order_served', message: 'Enjoy your meal, {name}! 😊\n\nIf you liked it, a quick Google review helps us a lot:\n{review_link}' },
  { key: 'bill', name: 'Bill PDF on WhatsApp', trigger: 'bill_paid', message: 'Thank you for visiting {restaurant}, {name}! 🙏\nYour bill {bill} for ₹{amount} is attached.', bill: true },
  { key: 'stamp', name: 'Stamp earned', trigger: 'stamp_earned', message: 'You earned a stamp at {restaurant}! ⭐ {stamps}/{stamps_needed}\nOnly {stamps_left} more for {reward}.' },
  { key: 'reward', name: 'Stamp card full', trigger: 'reward_unlocked', message: '🎉 Your stamp card is full, {name}!\nYour reward: *{reward}*\nShow code *{reward_code}* on your next visit.' },
  { key: 'cancelled', name: 'Order cancelled', trigger: 'order_cancelled', message: 'Hi {name}, your order at {restaurant} was cancelled. Sorry about that! Call us if this is a mistake.', enabled: false },
  { key: 'winback', name: 'Win-back offer', trigger: 'inactive', message: 'We miss you, {name}! 💚 Here is 15% off your next visit to {restaurant}. Show this message at the counter.', enabled: false, conditions: { days: 30 } }
]

const seeded = new Set<string>()
const flowCache = new Map<string, { at: number; v: FlowRow[] }>()
export const bustFlows = (restaurantId: string) => flowCache.delete(restaurantId)

export async function seedFlows(restaurantId: string) {
  if (seeded.has(restaurantId)) return
  for (const s of STARTERS)
    await q(
      `INSERT INTO wa_flows (restaurant_id, builtin, name, trigger, message, delay_min, attach_bill, enabled, conditions) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (restaurant_id, builtin) WHERE builtin IS NOT NULL DO NOTHING`,
      [restaurantId, s.key, s.name, s.trigger, s.message, s.delay ?? 0, !!s.bill, s.enabled !== false, JSON.stringify(s.conditions ?? {})]
    )
  seeded.add(restaurantId)
}

export async function flowsFor(restaurantId: string): Promise<FlowRow[]> {
  const hit = flowCache.get(restaurantId)
  if (hit && Date.now() - hit.at < 20_000) return hit.v
  await seedFlows(restaurantId)
  const v = await q<FlowRow>('SELECT * FROM wa_flows WHERE restaurant_id = $1 ORDER BY created_at', [restaurantId])
  flowCache.set(restaurantId, { at: Date.now(), v })
  return v
}

/** Messages only go out while the restaurant's WhatsApp is linked; otherwise events are skipped, not piled up. */
async function waLive(restaurantId: string) {
  const k = `wa:live:${restaurantId}`
  const c = await redis.get(k).catch(() => null)
  if (c) return c === '1'
  const row = await getWa(restaurantId)
  const live = !!row?.openwa_id && row.status === 'ready'
  await redis.set(k, live ? '1' : '0', 'EX', 20).catch(() => {})
  return live
}

// ------------------------------------------------------------------ outlet details

export type OutletInfo = { outletId: string; restaurantId: string; name: string; address: string; phone: string; gstin: string; fssai: string; footer: string; reviewUrl: string; gstRate: number }
const outletCache = new Map<string, { at: number; v: OutletInfo }>()

export async function outletInfo(outletId: string): Promise<OutletInfo | undefined> {
  const hit = outletCache.get(outletId)
  if (hit && Date.now() - hit.at < 60_000) return hit.v
  const o = await one<{ restaurant_id: string; name: string; address: string; phone: string; gstin: string; rname: string; raddress: string; city: string }>(
    'SELECT o.restaurant_id, o.name, o.address, o.phone, o.gstin, r.name AS rname, r.address AS raddress, r.city FROM outlets o JOIN restaurants r ON r.id = o.restaurant_id WHERE o.id = $1',
    [outletId]
  )
  if (!o) return undefined
  const d = ((await one<{ data: Record<string, unknown> }>("SELECT data FROM sync_docs WHERE outlet_id = $1 AND store = 'ops' AND coll = 'outlet' AND NOT deleted LIMIT 1", [outletId]))?.data ?? {}) as Record<string, string | number | undefined>
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  const name = str(d.name) || o.rname || o.name
  const address = str(d.address) || o.address || [o.raddress, o.city].filter(Boolean).join(', ')
  const v: OutletInfo = {
    outletId,
    restaurantId: o.restaurant_id,
    name,
    address,
    phone: str(d.phone) || o.phone,
    gstin: str(d.gstin) || o.gstin,
    fssai: str(d.fssai),
    footer: str(d.billFooter),
    gstRate: Number(d.gstRate ?? 5) || 0,
    reviewUrl: str(d.googleReviewUrl) || `https://www.google.com/search?q=${encodeURIComponent(`${name} ${address} reviews`.trim())}`
  }
  outletCache.set(outletId, { at: Date.now(), v })
  return v
}
export const bustOutlet = (outletId: string) => outletCache.delete(outletId)

// ------------------------------------------------------------------ orders

type OrderLine = { name?: string; variant?: string; addOns?: string[]; qty?: number; unitPrice?: number }
export type OrderDoc = {
  id?: string; no?: number; billNo?: string; channel?: string; tableId?: string; lines?: OrderLine[]; status?: string; discountPct?: number; customer?: string; phone?: string
  bill?: { subtotal?: number; discount?: number; gst?: number; total?: number }; createdAt?: number; paidAt?: number; payMode?: string; cancelReason?: string; staff?: string
}
type KotDoc = { orderId?: string; status?: string; createdAt?: number; startedAt?: number; readyAt?: number; label?: string }

export function orderTotals(o: OrderDoc, gstRate = 5) {
  const subtotal = o.bill?.subtotal ?? (o.lines ?? []).reduce((a, l) => a + (Number(l.qty) || 0) * (Number(l.unitPrice) || 0), 0)
  const discount = o.bill?.discount ?? Math.round(subtotal * ((Number(o.discountPct) || 0) / 100))
  const gst = o.bill?.gst ?? Math.round((subtotal - discount) * (gstRate / 100))
  const total = o.bill?.total ?? Math.round(subtotal - discount + gst)
  return { subtotal, discount, gst, total }
}

const firstName = (n?: string) => {
  const f = String(n ?? '').trim().split(/\s+/)[0]
  return f && !/^guest$/i.test(f) ? f : 'there'
}
const lineName = (l: OrderLine) => `${l.name ?? 'Item'}${l.variant ? ` (${l.variant})` : ''}`
const itemsText = (o: OrderDoc) => {
  const ls = (o.lines ?? []).filter((l) => (Number(l.qty) || 0) > 0)
  const shown = ls.slice(0, 8).map((l) => `• ${l.qty}× ${lineName(l)}`)
  if (ls.length > 8) shown.push(`• and ${ls.length - 8} more`)
  return shown.join('\n')
}
const istTime = (ms: number, withDate = true) =>
  new Date(ms).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', ...(withDate ? { day: '2-digit', month: 'short', year: 'numeric' } : {}), hour: 'numeric', minute: '2-digit' })

function orderVars(o: OrderDoc, info: OutletInfo, status: string): Record<string, string | number> {
  const t = orderTotals(o, info.gstRate)
  return {
    name: firstName(o.customer),
    restaurant: info.name,
    bill: o.billNo || `#${o.no ?? ''}`,
    amount: Math.round(t.total).toLocaleString('en-IN'),
    table: o.tableId ?? '',
    where: o.tableId ? `at Table ${o.tableId}` : `(${o.channel ?? 'Order'} #${o.no ?? ''})`,
    items: itemsText(o),
    order_no: o.no ?? '',
    status,
    review_link: info.reviewUrl,
    phone: info.phone,
    date: istTime(Date.now(), true)
  }
}

export const fill = (t: string, v: Record<string, string | number>) => t.replace(/\{(\w+)\}/g, (m, k: string) => (v[k] !== undefined ? String(v[k]) : m))

/** The bill as a one-page PDF, laid out like the counter's printed bill. */
export function billPdf(o: OrderDoc, info: OutletInfo): Buffer {
  const W = 48
  const { center, row, wrap, rule } = cols(W)
  const t = orderTotals(o, info.gstRate)
  const L: PdfLine[] = []
  L.push({ text: center(info.name || 'Restaurant'), bold: true })
  for (const a of wrap(info.address, W)) L.push({ text: center(a) })
  if (info.phone) L.push({ text: center(`Phone ${info.phone}`) })
  if (info.gstin) L.push({ text: center(`GSTIN ${info.gstin}`) })
  if (info.fssai) L.push({ text: center(`FSSAI ${info.fssai}`) })
  L.push(rule())
  L.push({ text: center('TAX INVOICE'), bold: true })
  L.push({ text: row(`Bill ${o.billNo || '#' + (o.no ?? '')}`, istTime(Number(o.paidAt) || Date.now())) })
  L.push({ text: row(o.tableId ? `Table ${o.tableId}` : o.channel || '', o.payMode ? `Paid by ${o.payMode}` : '') })
  if (o.customer || o.phone) L.push({ text: row(`Guest ${o.customer ?? ''}`.trim(), o.phone ? `+91 ${normMobile(o.phone) ?? o.phone}` : '') })
  L.push(rule())
  L.push({ text: row('Item', 'Qty      Amount'), bold: true })
  for (const l of o.lines ?? []) {
    const qty = Number(l.qty) || 0
    if (!qty) continue
    const name = wrap(lineName(l) + (l.addOns?.length ? ` + ${l.addOns.join(', ')}` : ''), W - 18)
    L.push({ text: row(name[0] ?? '', `${String(qty).padStart(3)} ${money(qty * (Number(l.unitPrice) || 0)).padStart(11)}`) })
    for (const more of name.slice(1)) L.push({ text: `  ${more}` })
  }
  L.push(rule())
  L.push({ text: row('Subtotal', money(t.subtotal)) })
  if (t.discount) L.push({ text: row('Discount', `-${money(t.discount)}`) })
  if (t.gst) {
    L.push({ text: row('CGST', money(t.gst / 2)) })
    L.push({ text: row('SGST', money(t.gst / 2)) })
  }
  L.push({ text: row('TOTAL (Rs.)', money(t.total)), bold: true })
  L.push(rule())
  for (const f of wrap(info.footer || 'Thank you. Visit again!', W)) L.push({ text: center(f) })
  L.push({ text: center('Bill made with BiteChez POS') })
  return textPdf([L], { chars: W, receipt: true })
}

const billMedia = (o: OrderDoc, info: OutletInfo): WaMedia => ({
  kind: 'document',
  base64: billPdf(o, info).toString('base64'),
  mime: 'application/pdf',
  name: `Bill-${String(o.billNo || o.no || 'bill').replace(/[^\w-]+/g, '-')}.pdf`
})

// ------------------------------------------------------------------ sending

type EmitCtx = { only?: string; restaurantId: string; outletId: string | null; phone: string; key: string; vars: Record<string, string | number>; order?: OrderDoc; info?: OutletInfo; amount?: number; channel?: string }

async function optedOut(restaurantId: string, phone: string) {
  return !!(await one('SELECT 1 FROM wa_optouts WHERE restaurant_id = $1 AND phone = $2', [restaurantId, phone]))
}

/** Runs every switched-on flow for this trigger. Returns how many messages were queued. */
async function emit(trigger: Trigger, c: EmitCtx): Promise<number> {
  const flows = (await flowsFor(c.restaurantId)).filter((f) => f.enabled && f.trigger === trigger && (!c.only || f.id === c.only))
  if (!flows.length) return 0
  const refs = flows.map((f) => `flow:${f.id}:${c.key}`)
  const done = new Set((await q<{ ref: string }>('SELECT ref FROM wa_messages WHERE owner_key = $1 AND ref = ANY($2)', [c.restaurantId, refs])).map((r) => r.ref))
  if (trigger === 'inactive' && (await optedOut(c.restaurantId, c.phone))) return 0
  let n = 0
  for (const f of flows) {
    const ref = `flow:${f.id}:${c.key}`
    if (done.has(ref)) continue
    const cond = f.conditions ?? {}
    if (cond.minAmount && (c.amount ?? 0) < cond.minAmount) continue
    if (cond.channels?.length && c.channel && !cond.channels.includes(c.channel)) continue
    const body = fill(f.message, c.vars)
    const sendAfter = new Date(Date.now() + Math.max(0, f.delay_min) * 60_000)
    const bill = f.attach_bill && c.order && c.order.status === 'paid' && c.info ? billMedia(c.order, c.info) : null
    const base = { owner: c.restaurantId, restaurantId: c.restaurantId, outletId: c.outletId, to: c.phone, kind: trigger === 'inactive' ? 'marketing' : 'automation', sendAfter }
    try {
      const r = await enqueueWa({ ...base, body, ref, media: f.media ?? bill })
      if (r.duplicate) continue
      if (f.media && bill) await enqueueWa({ ...base, body: '', ref: `${ref}:bill`, media: bill, sendAfter: new Date(sendAfter.getTime() + 1000) })
      n++
      await q('UPDATE wa_flows SET sent = sent + 1 WHERE id = $1', [f.id])
    } catch (e) {
      const code = (e as { code?: string }).code
      if (code === 'wa_quota' || code === 'account_inactive') return n
      console.warn('[flows]', trigger, (e as Error).message)
    }
  }
  return n
}

type Change = { store: string; coll: string; id: string; data?: unknown; deleted?: boolean }
const FRESH = 3 * 3600_000

/** Called after a device syncs: new orders, kitchen progress, paid and cancelled bills. */
export async function onSync(restaurantId: string, outletId: string, changes: Change[]) {
  const orders = changes.filter((c) => c.store === 'pos' && c.coll === 'orders' && !c.deleted && c.data)
  const kots = changes.filter((c) => c.store === 'pos' && c.coll === 'kots' && !c.deleted && c.data)
  if (!orders.length && !kots.length) return
  if (!(await waLive(restaurantId))) return
  const on = new Set((await flowsFor(restaurantId)).filter((f) => f.enabled).map((f) => f.trigger))
  if (!on.size) return
  const info = await outletInfo(outletId)
  if (!info) return
  const now = Date.now()
  const base = (id: string, o: OrderDoc, phone: string, status: string): EmitCtx => ({ restaurantId, outletId, phone, key: id, vars: orderVars(o, info, status), order: o, info, amount: orderTotals(o, info.gstRate).total, channel: o.channel })

  for (const c of orders) {
    const o = c.data as OrderDoc
    const phone = normMobile(o.phone ?? '')
    if (!phone) continue
    if (o.status === 'open' && on.has('order_placed') && now - (Number(o.createdAt) || 0) < FRESH) await emit('order_placed', base(c.id, o, phone, 'received'))
    if (o.status === 'paid' && on.has('bill_paid') && now - (Number(o.paidAt) || 0) < FRESH) await emit('bill_paid', base(c.id, o, phone, 'paid'))
    if (o.status === 'cancelled' && on.has('order_cancelled') && now - (Number(o.createdAt) || 0) < 4 * FRESH) await emit('order_cancelled', base(c.id, o, phone, 'cancelled'))
  }

  if (!on.has('order_ready') && !on.has('order_served')) return
  const ids = [...new Set(kots.map((k) => (k.data as KotDoc).orderId).filter((x): x is string => !!x))].slice(0, 50)
  for (const oid of ids) {
    const o = (orders.find((x) => x.id === oid)?.data as OrderDoc | undefined) ??
      (await one<{ data: OrderDoc }>("SELECT data FROM sync_docs WHERE outlet_id = $1 AND store = 'pos' AND coll = 'orders' AND doc_id = $2 AND NOT deleted", [outletId, oid]))?.data
    const phone = normMobile(o?.phone ?? '')
    if (!o || !phone || o.status === 'cancelled') continue
    const ks = (await q<{ data: KotDoc }>("SELECT data FROM sync_docs WHERE outlet_id = $1 AND store = 'pos' AND coll = 'kots' AND NOT deleted AND data->>'orderId' = $2", [outletId, oid])).map((r) => r.data)
    if (!ks.length) continue
    const latest = Math.max(...ks.map((k) => Number(k.readyAt ?? k.startedAt ?? k.createdAt) || 0))
    if (now - latest > FRESH) continue
    if (ks.every((k) => k.status === 'served')) await emit('order_served', base(oid, o, phone, 'served'))
    else if (ks.every((k) => k.status === 'ready' || k.status === 'served')) await emit('order_ready', base(oid, o, phone, 'ready'))
  }
}

/** A stamp was added (by a bill or by staff): "you earned a stamp", or "your card is full" with the reward code. */
export async function loyaltyEvent(e: { restaurantId: string; outletId: string; phone: string; key: string; codes: string[]; points: number; settings: LoyaltySettings }) {
  if (!(await waLive(e.restaurantId))) return
  const g = await one<{ name: string; stamps: number; points: number }>('SELECT name, stamps, points FROM guests WHERE restaurant_id = $1 AND phone = $2', [e.restaurantId, e.phone])
  const info = await outletInfo(e.outletId)
  if (!g || !info) return
  const need = e.settings.stampsForGift
  const vars = {
    name: firstName(g.name), restaurant: info.name, stamps: g.stamps, stamps_needed: need, stamps_left: Math.max(0, need - g.stamps), reward: e.settings.gift,
    reward_code: e.codes[0] ?? '', points: g.points, points_earned: e.points, review_link: info.reviewUrl
  }
  if (e.codes.length) await emit('reward_unlocked', { restaurantId: e.restaurantId, outletId: e.outletId, phone: e.phone, key: e.key, vars })
  else await emit('stamp_earned', { restaurantId: e.restaurantId, outletId: e.outletId, phone: e.phone, key: e.key, vars })
}

/** Sample values for previews and test sends. */
export function sampleVars(info?: Partial<OutletInfo>): Record<string, string | number> {
  return {
    name: 'Aarav', restaurant: info?.name || 'Your restaurant', bill: 'T1/26-27/000123', amount: '1,240', table: 'T4', where: 'at Table T4', items: '• 2× Paneer Tikka\n• 4× Butter Naan', order_no: 42,
    status: 'ready', review_link: info?.reviewUrl || 'https://g.page/r/your-review-link', phone: info?.phone || '', date: istTime(Date.now()), stamps: 3, stamps_needed: 5, stamps_left: 2,
    reward: 'Free dessert', reward_code: 'GIFT7Q2K', points: 240, points_earned: 24
  }
}
export const sampleOrder: OrderDoc = {
  no: 42, billNo: 'T1/26-27/000123', channel: 'Dine In', tableId: 'T4', status: 'paid', customer: 'Aarav', phone: '9876543210', payMode: 'UPI', paidAt: Date.now(),
  lines: [{ name: 'Paneer Tikka', qty: 2, unitPrice: 320 }, { name: 'Butter Naan', qty: 4, unitPrice: 60 }, { name: 'Dal Makhani', qty: 1, unitPrice: 280 }]
}
export { billMedia }

// ------------------------------------------------------------------ owner reports

export const REPORTS = {
  today: "Today's report",
  orders_today: "Today's orders",
  recent: 'Recent orders',
  yesterday: "Yesterday's report",
  week: 'Last 7 days',
  month: 'This month',
  last_month: 'Last month'
} as const
export type ReportKind = keyof typeof REPORTS
const MENU: ReportKind[] = ['today', 'orders_today', 'recent', 'yesterday', 'week', 'month', 'last_month']

const IST = 5.5 * 3600_000
const DAY = 86400_000
const istDayStart = (ms: number) => Math.floor((ms + IST) / DAY) * DAY - IST
export const istDate = (ms = Date.now()) => new Date(ms + IST).toISOString().slice(0, 10)

function range(kind: ReportKind, now = Date.now()): [number, number, string] {
  const today = istDayStart(now)
  const d = new Date(now + IST)
  const y = d.getUTCFullYear()
  const m = d.getUTCMonth()
  const fmt = (ms: number) => new Date(ms).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' })
  switch (kind) {
    case 'yesterday':
      return [today - DAY, today, fmt(today - DAY)]
    case 'week':
      return [today - 6 * DAY, now, `${fmt(today - 6 * DAY)} to ${fmt(now)}`]
    case 'month': {
      const s = Date.UTC(y, m, 1) - IST
      return [s, now, new Date(now).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', month: 'long', year: 'numeric' })]
    }
    case 'last_month': {
      const s = Date.UTC(y, m - 1, 1) - IST
      const e = Date.UTC(y, m, 1) - IST
      return [s, e, new Date(s + DAY).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', month: 'long', year: 'numeric' })]
    }
    default:
      return [today, now, fmt(now)]
  }
}

type Row = { outlet_id: string; doc_id: string; data: OrderDoc }

export async function buildReport(restaurantId: string, kind: ReportKind): Promise<{ title: string; caption: string; pdf: Buffer; filename: string }> {
  const r = await one<{ name: string }>('SELECT name FROM restaurants WHERE id = $1', [restaurantId])
  const outlets = await q<{ id: string; name: string }>('SELECT id, name FROM outlets WHERE restaurant_id = $1 ORDER BY created_at', [restaurantId])
  const ids = outlets.map((o) => o.id)
  const oname = new Map(outlets.map((o) => [o.id, o.name]))
  const multi = outlets.length > 1
  const [from, to, period] = range(kind)
  const title = REPORTS[kind]
  const W = 78
  const { center, row, rule, table } = cols(W)
  const L: PdfLine[] = []
  const restName = r?.name ?? 'Restaurant'
  L.push({ text: center(restName), bold: true })
  L.push({ text: center(`${title} - ${period}`), bold: true })
  L.push({ text: center(`Made ${istTime(Date.now())} by BiteChez POS`) })
  L.push(rule('='))

  if (kind === 'orders_today' || kind === 'recent') {
    const rows =
      kind === 'recent'
        ? await q<Row>(
            `SELECT outlet_id, doc_id, data FROM sync_docs WHERE outlet_id = ANY($1) AND store = 'pos' AND coll = 'orders' AND NOT deleted AND updated_at > now() - interval '3 days'
             ORDER BY GREATEST(COALESCE((data->>'paidAt')::bigint, 0), COALESCE((data->>'createdAt')::bigint, 0)) DESC LIMIT 15`,
            [ids]
          )
        : await q<Row>(
            `SELECT outlet_id, doc_id, data FROM sync_docs WHERE outlet_id = ANY($1) AND store = 'pos' AND coll = 'orders' AND NOT deleted AND updated_at >= to_timestamp($2 / 1000.0)
               AND COALESCE((data->>'createdAt')::bigint, 0) >= $2 ORDER BY (data->>'createdAt')::bigint DESC LIMIT 400`,
            [ids, from]
          )
    const widths = [8, 8, 12, 9, 25, -11]
    L.push({ text: table(['Bill', 'Time', 'Table', 'Status', 'Items', 'Amount'], widths), bold: true })
    L.push(rule())
    let sum = 0
    let open = 0
    for (const x of rows) {
      const o = x.data
      const t = orderTotals(o)
      if (o.status !== 'cancelled') sum += t.total
      if (o.status === 'open') open++
      const items = (o.lines ?? []).reduce((a, l) => a + (Number(l.qty) || 0), 0)
      const first = o.lines?.[0] ? `${o.lines[0].qty}x ${lineName(o.lines[0])}` : ''
      L.push({ text: table([o.billNo?.split('/').pop() || `#${o.no ?? ''}`, istTime(Number(o.paidAt ?? o.createdAt) || 0, false), o.tableId ? `Table ${o.tableId}` : o.channel ?? '', o.status ?? '', `${items} items ${first}`, money(t.total)], widths) })
      if (multi) L.push({ text: `   ${oname.get(x.outlet_id) ?? ''}${o.customer ? ' - ' + o.customer : ''}` })
      else if (o.customer) L.push({ text: `   ${o.customer}${o.phone ? ' (' + o.phone + ')' : ''}` })
    }
    if (!rows.length) L.push({ text: center('No orders yet.') })
    L.push(rule())
    L.push({ text: row(`${rows.length} order${rows.length === 1 ? '' : 's'}${open ? `, ${open} still open` : ''}`, `Total ${money(sum)}`), bold: true })
    const caption = `🧾 *${title}* · ${restName}\n${rows.length} orders${open ? ` (${open} open)` : ''} · ${rupees(sum)}`
    return { title, caption, pdf: textPdf([L], { chars: W, footer: `${restName} - ${title}` }), filename: `${title.replace(/[^\w]+/g, '-')}-${istDate()}.pdf` }
  }

  const paid = await q<Row>(
    `SELECT outlet_id, doc_id, data FROM sync_docs WHERE outlet_id = ANY($1) AND store = 'pos' AND coll = 'orders' AND NOT deleted
       AND (data->>'paidAt')::bigint >= $2 AND (data->>'paidAt')::bigint < $3 AND data->>'status' = 'paid'`,
    [ids, from, to]
  )
  const cancelled = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM sync_docs WHERE outlet_id = ANY($1) AND store = 'pos' AND coll = 'orders' AND NOT deleted AND data->>'status' = 'cancelled'
       AND updated_at >= to_timestamp($2 / 1000.0) AND COALESCE((data->>'createdAt')::bigint, 0) BETWEEN $2 AND $3`,
    [ids, from, to]
  )
  let sales = 0, disc = 0, tax = 0, sub = 0, guests = 0
  const byMode = new Map<string, { n: number; amt: number }>()
  const byChannel = new Map<string, { n: number; amt: number }>()
  const byOutlet = new Map<string, { n: number; amt: number }>()
  const items = new Map<string, { qty: number; amt: number }>()
  const buckets = new Map<string, { n: number; amt: number }>()
  const daily = kind !== 'today' && kind !== 'yesterday'
  const add = (m: Map<string, { n: number; amt: number }>, k: string, amt: number) => {
    const v = m.get(k) ?? { n: 0, amt: 0 }
    v.n++
    v.amt += amt
    m.set(k, v)
  }
  for (const x of paid) {
    const o = x.data
    const t = orderTotals(o)
    sales += t.total
    disc += t.discount
    tax += t.gst
    sub += t.subtotal
    if (o.phone) guests++
    add(byMode, o.payMode || 'Other', t.total)
    add(byChannel, o.channel || 'Other', t.total)
    add(byOutlet, oname.get(x.outlet_id) ?? 'Outlet', t.total)
    const pd = new Date(Number(o.paidAt) + IST)
    add(buckets, daily ? pd.toISOString().slice(0, 10) : String(pd.getUTCHours()).padStart(2, '0'), t.total)
    for (const l of o.lines ?? []) {
      const k = lineName(l)
      const v = items.get(k) ?? { qty: 0, amt: 0 }
      v.qty += Number(l.qty) || 0
      v.amt += (Number(l.qty) || 0) * (Number(l.unitPrice) || 0)
      items.set(k, v)
    }
  }
  const n = paid.length
  const avg = n ? sales / n : 0
  L.push({ text: 'SUMMARY', bold: true })
  L.push({ text: row('Net sales', money(sales)), bold: true })
  L.push({ text: row('Bills', String(n)) })
  L.push({ text: row('Average bill', money(avg)) })
  L.push({ text: row('Item total before discount', money(sub)) })
  L.push({ text: row('Discounts', money(disc)) })
  L.push({ text: row('GST collected', money(tax)) })
  L.push({ text: row('Bills with a guest mobile number', String(guests)) })
  L.push({ text: row('Cancelled orders', String(cancelled?.n ?? 0)) })
  const section = (name: string, m: Map<string, { n: number; amt: number }>, sort = true) => {
    if (!m.size) return
    L.push(rule())
    L.push({ text: table([name, 'Bills', 'Amount', 'Share'], [40, -8, -16, -10]), bold: true })
    const list = [...m.entries()]
    if (sort) list.sort((a, b) => b[1].amt - a[1].amt)
    else list.sort((a, b) => a[0].localeCompare(b[0]))
    for (const [k, v] of list) L.push({ text: table([k, v.n, money(v.amt), sales ? `${((v.amt / sales) * 100).toFixed(1)}%` : '-'], [40, -8, -16, -10]) })
  }
  section('Payment mode', byMode)
  section('Order type', byChannel)
  if (multi) section('Outlet', byOutlet)
  if (items.size) {
    L.push(rule())
    L.push({ text: table(['Top items', 'Qty', 'Amount'], [52, -8, -16]), bold: true })
    for (const [k, v] of [...items.entries()].sort((a, b) => b[1].qty - a[1].qty).slice(0, 15)) L.push({ text: table([k, v.qty, money(v.amt)], [52, -8, -16]) })
  }
  if (buckets.size) {
    L.push(rule())
    const lbl = (k: string) => (daily ? new Date(k + 'T00:00:00Z').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : `${k}:00 - ${String((Number(k) + 1) % 24).padStart(2, '0')}:00`)
    const peak = Math.max(...[...buckets.values()].map((v) => v.amt))
    L.push({ text: table([daily ? 'Day' : 'Hour', 'Bills', 'Amount', ''], [18, -6, -14, 36]), bold: true })
    for (const [k, v] of [...buckets.entries()].sort((a, b) => a[0].localeCompare(b[0]))) L.push({ text: table([lbl(k), v.n, money(v.amt), '#'.repeat(Math.max(1, Math.round((v.amt / (peak || 1)) * 34)))], [18, -6, -14, 36]) })
  }
  if (!n) {
    L.push(rule())
    L.push({ text: center('No paid bills in this period.') })
  }
  const top = [...items.entries()].sort((a, b) => b[1].qty - a[1].qty)[0]
  const caption = [
    `📊 *${title}* · ${restName}`,
    period,
    `Sales: *${rupees(sales)}* · Bills: ${n} · Avg: ${rupees(avg)}`,
    [...byMode.entries()].sort((a, b) => b[1].amt - a[1].amt).map(([k, v]) => `${k} ${rupees(v.amt)}`).join(' · '),
    top ? `Top item: ${top[0]} (${top[1].qty})` : ''
  ].filter(Boolean).join('\n')
  return { title, caption, pdf: textPdf([L], { chars: W, footer: `${restName} - ${title}` }), filename: `${title.replace(/[^\w]+/g, '-')}-${istDate()}.pdf` }
}

export type ReportSettings = { restaurant_id: string; phone: string; extra_phones: string[]; schedules: Schedule[]; bot_enabled: boolean; last_sent: Record<string, string>; updated_at: Date }
export type Schedule = { id: string; report: ReportKind; every: 'day' | 'week' | 'month'; at: string; weekday?: number; monthday?: number; enabled: boolean }

export const defaultSchedules = (): Schedule[] => [
  { id: 'daily', report: 'today', every: 'day', at: '23:00', enabled: true },
  { id: 'weekly', report: 'week', every: 'week', at: '10:00', weekday: 1, enabled: true },
  { id: 'monthly', report: 'last_month', every: 'month', at: '10:00', monthday: 1, enabled: true }
]

export async function reportSettings(restaurantId: string): Promise<ReportSettings> {
  return (
    (await one<ReportSettings>('SELECT * FROM wa_report_settings WHERE restaurant_id = $1', [restaurantId])) ?? {
      restaurant_id: restaurantId, phone: '', extra_phones: [], schedules: defaultSchedules(), bot_enabled: true, last_sent: {}, updated_at: new Date()
    }
  )
}

/** Builds the report and queues it as a PDF with a short summary. */
export async function sendReport(restaurantId: string, to: string, kind: ReportKind, ref: string | null) {
  const r = await buildReport(restaurantId, kind)
  return enqueueWa({ owner: restaurantId, restaurantId, to, body: r.caption, kind: 'report', ref, media: { kind: 'document', base64: r.pdf.toString('base64'), mime: 'application/pdf', name: r.filename } })
}

// ------------------------------------------------------------------ inbound: the owner's "hi" menu and STOP

const menuText = (name: string) =>
  `👋 Hi! This is the BiteChez report bot for *${name}*.\nReply with a number:\n\n${MENU.map((k, i) => `*${i + 1}.* ${REPORTS[k]}`).join('\n')}\n\nYou will get the report as a PDF.`

const WORDS: Record<string, ReportKind> = { today: 'today', orders: 'orders_today', recent: 'recent', yesterday: 'yesterday', week: 'week', weekly: 'week', month: 'month', monthly: 'month', 'last month': 'last_month' }

type Inbound = { id?: string; from?: string; chatId?: string; body?: string; fromMe?: boolean; isGroup?: boolean; kind?: string; senderPhone?: string | null; button?: { id?: string; text?: string } }

async function senderPhone(openwaId: string, d: Inbound): Promise<string | null> {
  if (d.senderPhone) return normMobile(d.senderPhone)
  const jid = String(d.from ?? d.chatId ?? '')
  if (/@(c\.us|s\.whatsapp\.net)$/.test(jid)) return normMobile(jid.split('@')[0])
  if (jid.endsWith('@lid')) {
    const r = await openwa.phoneOf(openwaId, jid).catch(() => null)
    return r?.phone ? normMobile(r.phone) : null
  }
  return null
}

export async function handleInbound(restaurantId: string, openwaId: string, d: Inbound) {
  if (!d || d.fromMe || d.isGroup || (d.kind && d.kind !== 'individual')) return
  const phone = await senderPhone(openwaId, d)
  if (!phone) return
  const text = String(d.button?.id ?? d.body ?? '').trim().toLowerCase().replace(/[^\w\s]/g, '').trim()
  if (!text) return
  const ref = d.id ? `in:${d.id}` : null

  if (/^(stop|unsubscribe)$/.test(text)) {
    await q('INSERT INTO wa_optouts (restaurant_id, phone) VALUES ($1,$2) ON CONFLICT DO NOTHING', [restaurantId, phone])
    const r = await one<{ name: string }>('SELECT name FROM restaurants WHERE id = $1', [restaurantId])
    await enqueueWa({ owner: restaurantId, restaurantId, to: phone, body: `Done. You will not get offers from ${r?.name ?? 'us'} any more. Order and bill messages still come. Reply START to get offers again.`, kind: 'automation', ref }).catch(() => {})
    return
  }
  if (/^start$/.test(text)) {
    const del = await q('DELETE FROM wa_optouts WHERE restaurant_id = $1 AND phone = $2 RETURNING phone', [restaurantId, phone])
    if (del.length) await enqueueWa({ owner: restaurantId, restaurantId, to: phone, body: 'Welcome back! You will get our offers again. 💚', kind: 'automation', ref }).catch(() => {})
    return
  }

  const s = await reportSettings(restaurantId)
  const owners = [s.phone, ...(s.extra_phones ?? [])].map((p) => normMobile(p)).filter(Boolean)
  if (!s.bot_enabled || !owners.includes(phone)) return
  const stateKey = `wa:bot:${restaurantId}:${phone}`
  const r = await one<{ name: string }>('SELECT name FROM restaurants WHERE id = $1', [restaurantId])
  const num = /^\d{1,2}$/.test(text) ? Number(text) : 0
  const pick: ReportKind | undefined = num >= 1 && num <= MENU.length ? MENU[num - 1] : WORDS[text] ?? WORDS[text.replace(/^(send|show)\s+/, '').replace(/\s*report$/, '')]
  if (pick) {
    await redis.set(stateKey, '1', 'EX', 1800).catch(() => {})
    await sendReport(restaurantId, phone, pick, ref).catch((e) => console.warn('[bot] report', (e as Error).message))
    return
  }
  const inMenu = await redis.get(stateKey).catch(() => null)
  if (/^(hi+|hello|hey|hii+|menu|report|reports|start|help|namaste)$/.test(text) || inMenu) {
    await redis.set(stateKey, '1', 'EX', 1800).catch(() => {})
    await enqueueWa({ owner: restaurantId, restaurantId, to: phone, body: inMenu && !/^(hi+|hello|hey|menu|help)/.test(text) ? `Please reply with a number from 1 to ${MENU.length}.\n\n${menuText(r?.name ?? '')}` : menuText(r?.name ?? ''), kind: 'automation', ref }).catch((e) =>
      console.warn('[bot] menu', (e as Error).message)
    )
  }
}

// ------------------------------------------------------------------ campaigns and audiences

export type Audience = { segment: 'all' | 'new' | 'regular' | 'loyal' | 'inactive' | 'custom'; phones?: string[]; inactiveDays?: number }

/** Guests of the restaurant: loyalty sign-ups and bills with a number, plus the counter's customer list. */
export async function audience(restaurantId: string, a: Audience): Promise<{ phone: string; name: string }[]> {
  if (a.segment === 'custom') return [...new Set((a.phones ?? []).map((p) => normMobile(p)).filter((p): p is string => !!p))].slice(0, 5000).map((phone) => ({ phone, name: '' }))
  const map = new Map<string, { phone: string; name: string; visits: number; last: number }>()
  for (const g of await q<{ phone: string; name: string; visits: number; last_visit_at: Date | null }>('SELECT phone, name, visits, last_visit_at FROM guests WHERE restaurant_id = $1', [restaurantId]))
    map.set(g.phone, { phone: g.phone, name: g.name, visits: g.visits, last: g.last_visit_at ? new Date(g.last_visit_at).getTime() : 0 })
  const cust = await q<{ data: { name?: string; phone?: string; orders?: number; lastVisit?: string } }>(
    "SELECT d.data FROM sync_docs d JOIN outlets o ON o.id = d.outlet_id WHERE o.restaurant_id = $1 AND d.store = 'pos' AND d.coll = 'customers' AND NOT d.deleted",
    [restaurantId]
  )
  for (const { data: c } of cust) {
    const p = normMobile(c?.phone ?? '')
    if (!p) continue
    const ex = map.get(p)
    const last = c.lastVisit ? Date.parse(c.lastVisit) || 0 : 0
    if (ex) map.set(p, { ...ex, name: ex.name || c.name || '', visits: Math.max(ex.visits, Number(c.orders) || 0), last: Math.max(ex.last, last) })
    else map.set(p, { phone: p, name: c.name ?? '', visits: Number(c.orders) || 0, last })
  }
  const out = await q<{ phone: string }>('SELECT phone FROM wa_optouts WHERE restaurant_id = $1', [restaurantId])
  const blocked = new Set(out.map((o) => o.phone))
  const cutoff = Date.now() - (a.inactiveDays ?? 30) * DAY
  return [...map.values()]
    .filter((g) => !blocked.has(g.phone))
    .filter((g) =>
      a.segment === 'new' ? g.visits <= 1 : a.segment === 'regular' ? g.visits >= 2 && g.visits <= 5 : a.segment === 'loyal' ? g.visits >= 6 : a.segment === 'inactive' ? g.last > 0 && g.last < cutoff : true
    )
    .map((g) => ({ phone: g.phone, name: g.name }))
}

type CampaignRow = { id: string; restaurant_id: string; name: string; message: string; media: WaMedia | null; audience: Audience; status: string }

export async function runCampaign(c: CampaignRow) {
  const claimed = await one("UPDATE wa_campaigns SET status = 'sending' WHERE id = $1 AND status = 'scheduled' RETURNING id", [c.id])
  if (!claimed) return
  const list = await audience(c.restaurant_id, c.audience)
  const r = await one<{ name: string }>('SELECT name FROM restaurants WHERE id = $1', [c.restaurant_id])
  let queued = 0
  for (const g of list) {
    try {
      const body = `${fill(c.message, { name: firstName(g.name), restaurant: r?.name ?? '' })}\n\n_Reply STOP to stop offers_`
      const x = await enqueueWa({ owner: c.restaurant_id, restaurantId: c.restaurant_id, to: g.phone, body, kind: 'campaign', ref: `camp:${c.id}:${g.phone}`, media: c.media })
      if (!x.duplicate) queued++
    } catch (e) {
      const code = (e as { code?: string }).code
      if (code === 'wa_quota' || code === 'account_inactive') break
    }
  }
  await q("UPDATE wa_campaigns SET status = 'sent', total = $2, queued = $3 WHERE id = $1", [c.id, list.length, queued])
}

// ------------------------------------------------------------------ timed jobs

let timer: NodeJS.Timeout | undefined
export function startFlowJobs() {
  if (timer) return
  timer = setInterval(() => void jobs().catch((e) => console.error('[flows] jobs', (e as Error).message)), 60_000)
  setTimeout(() => void jobs().catch(() => {}), 15_000)
}
export function stopFlowJobs() {
  if (timer) clearInterval(timer)
  timer = undefined
}

function due(s: Schedule, now = Date.now()): boolean {
  if (!s.enabled) return false
  const d = new Date(now + IST)
  const [hh, mm] = s.at.split(':').map(Number)
  const mins = d.getUTCHours() * 60 + d.getUTCMinutes()
  const at = (hh || 0) * 60 + (mm || 0)
  if (mins < at || mins > at + 120) return false // missed by more than 2 hours: wait for the next one
  if (s.every === 'week') return d.getUTCDay() === (s.weekday ?? 1)
  if (s.every === 'month') return d.getUTCDate() === Math.min(28, Math.max(1, s.monthday ?? 1))
  return true
}

async function jobs() {
  const lock = await redis.set('wa:jobs:lock', '1', 'EX', 55, 'NX').catch(() => 'OK')
  if (lock !== 'OK') return
  // 1. campaigns that are due
  for (const c of await q<CampaignRow>("SELECT * FROM wa_campaigns WHERE status = 'scheduled' AND scheduled_at <= now() ORDER BY scheduled_at LIMIT 5"))
    await runCampaign(c).catch((e) => console.error('[flows] campaign', c.id, (e as Error).message))

  // 2. owner reports on a timer
  const today = istDate()
  for (const s of await q<ReportSettings>("SELECT * FROM wa_report_settings WHERE phone <> '' AND jsonb_array_length(schedules) > 0")) {
    for (const sc of s.schedules ?? []) {
      if (!due(sc) || s.last_sent?.[sc.id] === today) continue
      if (!(await waLive(s.restaurant_id))) break
      await q("UPDATE wa_report_settings SET last_sent = last_sent || jsonb_build_object($2::text, $3::text) WHERE restaurant_id = $1", [s.restaurant_id, sc.id, today])
      for (const to of [s.phone, ...(s.extra_phones ?? [])].filter((p) => normMobile(p)))
        await sendReport(s.restaurant_id, to, sc.report, `report:${sc.id}:${today}:${normMobile(to)}`).catch((e) => console.warn('[flows] report', (e as Error).message))
    }
  }

  // 3. win-back: once a day, after 11 AM, guests whose last visit was the set number of days ago
  const hour = new Date(Date.now() + IST).getUTCHours()
  if (hour >= 11 && hour < 20) {
    for (const f of await q<FlowRow>("SELECT * FROM wa_flows WHERE trigger = 'inactive' AND enabled")) {
      const flag = await redis.set(`wa:winback:${f.id}:${today}`, '1', 'EX', 2 * 86400, 'NX').catch(() => null)
      if (flag !== 'OK' || !(await waLive(f.restaurant_id))) continue
      const days = Math.max(7, Number(f.conditions?.days) || 30)
      const r = await one<{ name: string }>('SELECT name FROM restaurants WHERE id = $1', [f.restaurant_id])
      const gs = await q<{ phone: string; name: string; last_visit_at: Date }>(
        `SELECT phone, name, last_visit_at FROM guests WHERE restaurant_id = $1 AND last_visit_at < now() - $2::interval AND last_visit_at >= now() - $3::interval LIMIT 300`,
        [f.restaurant_id, `${days} days`, `${days + 7} days`]
      )
      for (const g of gs)
        await emit('inactive', { only: f.id, restaurantId: f.restaurant_id, outletId: null, phone: g.phone, key: `${g.phone}:${istDate(new Date(g.last_visit_at).getTime())}`, vars: { name: firstName(g.name), restaurant: r?.name ?? '', days } })
    }
  }
}
