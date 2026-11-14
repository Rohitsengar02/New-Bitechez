// Guest accounts for the QR ordering app: mobile number + 4-digit PIN, loyalty points and a stamp card.
// Kept on the guest's phone (localStorage). Each order also carries the phone number to the POS,
// so the restaurant's customer list stays in step.

export const STAMPS_FOR_GIFT = 5
export const STAMP_MIN_ORDER = 200 // ₹ before GST for an order to earn a stamp
export const POINTS_PER_RUPEES = 10 // 1 point for every ₹10
export const WELCOME_POINTS = 50
export const STAMP_GIFT = 'Free dessert of your choice'

export const redeemOptions = [
  { points: 100, value: 25 },
  { points: 200, value: 60 },
  { points: 500, value: 175 }
]

export type Visit = { ref: string; at: number; table: string; total: number; lines: { itemId: string; name: string; qty: number; price: number; variant?: string }[]; stamp: boolean; points: number }
export type Reward = { code: string; label: string; kind: 'stamp-gift' | 'points'; at: number; used: boolean }
export type PointsEntry = { at: number; delta: number; note: string }

export type Guest = {
  phone: string
  name: string
  pinHash: string
  salt: string
  birthday?: string
  createdAt: number
  points: number
  stamps: number // 0..STAMPS_FOR_GIFT-1 on the current card
  cardsCompleted: number
  visits: Visit[]
  rewards: Reward[]
  ledger: PointsEntry[]
  favourites: string[]
  reviewedGoogle?: boolean
}

const KEY = 'bitechez-guests'
const SESSION = 'bitechez-guest-session'

const read = (): Record<string, Guest> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}')
  } catch {
    return {}
  }
}
const write = (all: Record<string, Guest>) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    /* private mode: works for this visit only */
  }
}

export async function hashPin(pin: string, salt: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${pin}`))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
const salt = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('')
export const code = () => Math.random().toString(36).slice(2, 8).toUpperCase()

export const findGuest = (phone: string): Guest | undefined => read()[phone]

export function sessionPhone(): string | null {
  try {
    return localStorage.getItem(SESSION)
  } catch {
    return null
  }
}
export function setSession(phone: string | null) {
  try {
    if (phone) localStorage.setItem(SESSION, phone)
    else localStorage.removeItem(SESSION)
  } catch {
    /* ignore */
  }
}

export async function createGuest(phone: string, name: string, pin: string, birthday?: string): Promise<Guest> {
  const s = salt()
  const g: Guest = {
    phone, name: name.trim(), pinHash: await hashPin(pin, s), salt: s, birthday, createdAt: Date.now(),
    points: WELCOME_POINTS, stamps: 0, cardsCompleted: 0, visits: [], rewards: [], favourites: [],
    ledger: [{ at: Date.now(), delta: WELCOME_POINTS, note: 'Welcome bonus' }]
  }
  const all = read()
  all[phone] = g
  write(all)
  setSession(phone)
  return g
}

export async function checkPin(phone: string, pin: string) {
  const g = findGuest(phone)
  if (!g) return false
  return (await hashPin(pin, g.salt)) === g.pinHash
}

export async function resetPin(phone: string, pin: string) {
  const all = read()
  const g = all[phone]
  if (!g) return
  g.salt = salt()
  g.pinHash = await hashPin(pin, g.salt)
  write(all)
}

export function saveGuest(g: Guest) {
  const all = read()
  all[g.phone] = g
  write(all)
  return { ...g }
}

/** Adds points and, for a big enough order, a stamp. A full card turns into a gift voucher. */
export function recordVisit(g: Guest, v: Omit<Visit, 'stamp' | 'points'>, redeemed?: { points: number; value: number }) {
  const subtotal = v.lines.reduce((a, l) => a + l.qty * l.price, 0)
  const points = Math.floor(subtotal / POINTS_PER_RUPEES)
  const today = new Date(v.at).toDateString()
  const stampToday = g.visits.some((x) => x.stamp && new Date(x.at).toDateString() === today)
  const stamp = subtotal >= STAMP_MIN_ORDER && !stampToday // one stamp per day
  const next: Guest = { ...g, visits: [{ ...v, stamp, points }, ...g.visits].slice(0, 100), ledger: [...g.ledger] }
  if (redeemed) {
    next.points -= redeemed.points
    next.ledger.unshift({ at: v.at, delta: -redeemed.points, note: `Redeemed for ₹${redeemed.value} off` })
  }
  next.points += points
  if (points) next.ledger.unshift({ at: v.at, delta: points, note: `Order at table ${v.table}` })
  let gift: Reward | null = null
  if (stamp) {
    next.stamps += 1
    if (next.stamps >= STAMPS_FOR_GIFT) {
      next.stamps = 0
      next.cardsCompleted += 1
      gift = { code: code(), label: STAMP_GIFT, kind: 'stamp-gift', at: v.at, used: false }
      next.rewards = [gift, ...next.rewards]
    }
  }
  return { guest: saveGuest(next), stamp, points, gift }
}

export const tierOf = (g: Guest) => {
  const spend = g.visits.reduce((a, v) => a + v.total, 0)
  if (spend >= 20000) return { name: 'Gold', next: null, spend, at: 20000 }
  if (spend >= 5000) return { name: 'Silver', next: 'Gold', spend, at: 20000 }
  return { name: 'Bronze', next: 'Silver', spend, at: 5000 }
}
