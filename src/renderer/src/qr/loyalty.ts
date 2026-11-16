import { apiBase } from '@/lib/api'
import { cloudOutlet } from '@/lib/qr'
import type { PdfBill, PdfOutlet } from '@/lib/billPdf'
import type { Guest, Reward, Visit, PointsEntry } from './guest'

// Guest accounts on the BiteChez server, used when the table QR carries the outlet id (internet QR).
// Points, stamps, gift vouchers and bills live on the server, so staff can give stamps and redeem points
// from the POS and the guest sees the same numbers on any phone. The demo QR keeps the on-phone version.

export type LoyaltyRules = { rupeesPerPoint: number; stampMin: number; stampsForGift: number; gift: string; welcome: number; redeem: { points: number; value: number }[]; on: boolean }
type Profile = {
  guest: { phone: string; name: string; birthday: string | null; points: number; lifetimePoints: number; stamps: number; cards: number; visits: number; spend: number; favourites: string[]; createdAt: string }
  settings: LoyaltyRules
  ledger: { kind: 'points' | 'stamps'; delta: number; note: string; at: string }[]
  rewards: { id: string; code: string; label: string; kind: string; used_at: string | null; at: string }[]
  bills: PdfBill[]
  outlet: PdfOutlet
  referral?: Referral | null
}
export type Referral = { code: string | null; campaign: string; friendOff: number; referrerPoints: number; minBill: number; friends: number; pending: number }
export type CloudGuest = Guest & { server: { rules: LoyaltyRules; bills: PdfBill[]; outlet: PdfOutlet; stampLog: PointsEntry[]; referral: Referral | null } }

/** A friend's code from the link they shared (…&ref=CODE), kept until this guest signs up. */
const REF = 'bitechez-ref'
export function pendingRef(): string {
  try {
    const m = location.hash.match(/[?&]ref=([A-Za-z0-9]{4,12})/)
    if (m) localStorage.setItem(REF, m[1].toUpperCase())
    return localStorage.getItem(REF) ?? ''
  } catch {
    return ''
  }
}
export const clearRef = () => {
  try {
    localStorage.removeItem(REF)
  } catch {
    /* ignore */
  }
}

export class LpError extends Error {
  constructor(message: string, public code = '', public status = 0) {
    super(message)
  }
}

const KEY = (o: string) => `bitechez-guest-cloud-${o}`
type Auth = { phone: string; token: string; cache?: Profile }
function readAuth(): Auth | null {
  const o = cloudOutlet()
  if (!o) return null
  try {
    return JSON.parse(localStorage.getItem(KEY(o)) ?? 'null')
  } catch {
    return null
  }
}
function writeAuth(a: Auth | null) {
  const o = cloudOutlet()
  if (!o) return
  try {
    if (a) localStorage.setItem(KEY(o), JSON.stringify(a))
    else localStorage.removeItem(KEY(o))
  } catch {
    /* private mode */
  }
}

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown, auth = true): Promise<T> {
  const o = cloudOutlet()
  const a = readAuth()
  const r = await fetch(`${apiBase()}/api/qr/${o}/guest/${path}`, {
    method,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(auth && a ? { 'x-guest-phone': a.phone, 'x-guest-token': a.token } : {}) },
    body: body ? JSON.stringify(body) : undefined
  }).catch(() => null)
  if (!r) throw new LpError('No internet connection. Try again in a moment.', 'offline')
  const j = await r.json().catch(() => ({}))
  if (!r.ok) {
    if (r.status === 401 && auth) writeAuth(null)
    throw new LpError(j.message ?? 'Something went wrong', j.error, r.status)
  }
  return j as T
}

/** Turns the server profile into the guest shape the QR screens already use. */
export function toGuest(p: Profile): CloudGuest {
  const g = p.guest
  const visits: Visit[] = p.bills.map((b) => ({ ref: b.id, at: new Date(b.paid_at).getTime(), table: b.table_id ?? '', total: b.total, lines: b.lines.map((l) => ({ itemId: '', name: l.name, qty: l.qty, price: l.price })), stamp: false, points: 0 }))
  const rewards: (Reward & { id: string })[] = p.rewards.map((r) => ({ id: r.id, code: r.code, label: r.label, kind: r.kind === 'birthday' ? 'stamp-gift' : 'stamp-gift', at: new Date(r.at).getTime(), used: !!r.used_at }))
  const ledger: PointsEntry[] = p.ledger.filter((l) => l.kind === 'points').map((l) => ({ at: new Date(l.at).getTime(), delta: l.delta, note: l.note }))
  const stampLog: PointsEntry[] = p.ledger.filter((l) => l.kind === 'stamps').map((l) => ({ at: new Date(l.at).getTime(), delta: l.delta, note: l.note }))
  return {
    phone: g.phone, name: g.name, pinHash: '', salt: '', birthday: g.birthday ?? undefined, createdAt: new Date(g.createdAt).getTime(),
    points: g.points, stamps: g.stamps, cardsCompleted: g.cards, visits, rewards, ledger, favourites: g.favourites ?? [],
    server: { rules: p.settings, bills: p.bills, outlet: p.outlet, stampLog, referral: p.referral ?? null }
  }
}

const signedIn = (phone: string) => (r: Profile & { token: string }) => {
  const { token, ...p } = r
  writeAuth({ phone, token, cache: p })
  return toGuest(p)
}

export const lp = {
  /** The guest saved for this outlet on this phone, from the last time it was loaded. */
  cached(): CloudGuest | null {
    const a = readAuth()
    return a?.cache ? toGuest(a.cache) : null
  },
  signOut: () => writeAuth(null),
  lookup: (phone: string) => call<{ exists: boolean; hasPin: boolean; name: string }>('POST', 'lookup', { phone }, false),
  register: (phone: string, name: string, pin: string, birthday?: string, ref?: string) =>
    call<Profile & { token: string; referralNote?: string | null }>('POST', 'register', { phone, name, pin, birthday: birthday || '', ...(ref ? { ref } : {}) }, false).then((r) => {
      if (ref) clearRef()
      const { referralNote: _n, ...rest } = r
      return signedIn(phone)(rest)
    }),
  referral: (code: string) =>
    fetch(`${apiBase()}/api/qr/${cloudOutlet()}/referral/${encodeURIComponent(code)}`).then((r) => r.json() as Promise<{ valid: boolean; name?: string; friendOff?: number; minBill?: number; campaign?: string }>).catch(() => ({ valid: false })),
  login: (phone: string, pin: string) => call<Profile & { token: string }>('POST', 'login', { phone, pin }, false).then(signedIn(phone)),
  async me(): Promise<CloudGuest> {
    const p = await call<Profile>('GET', 'me')
    const a = readAuth()
    if (a) writeAuth({ ...a, cache: p })
    return toGuest(p)
  },
  async profile(patch: { name?: string; birthday?: string | null; favourites?: string[] }): Promise<CloudGuest> {
    const p = await call<Profile>('POST', 'profile', patch)
    const a = readAuth()
    if (a) writeAuth({ ...a, cache: p })
    return toGuest(p)
  },
  async changePin(oldPin: string, newPin: string) {
    const r = await call<{ token: string }>('POST', 'pin', { oldPin, newPin })
    const a = readAuth()
    if (a) writeAuth({ ...a, token: r.token })
  },
  redeem: (orderRef: string, points: number) => call<{ amount: number; points: number }>('POST', 'redeem', { orderRef, points }),
  useReward: (id: string, table: string) => call<{ ok: true; code: string }>('POST', `rewards/${id}/use`, { table }),
  birthday: () => call<Profile>('POST', 'birthday').then(toGuest)
}
