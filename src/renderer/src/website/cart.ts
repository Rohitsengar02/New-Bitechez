import { create } from 'zustand'
import type { SiteItem } from './types'

// The guest's cart on a restaurant website. Kept in the browser per site, so a reload keeps it.

export type CartLine = { key: string; id: string; variant?: string; addOns: string[]; qty: number; note?: string }

const storeKey = (slug: string) => `bz-cart-${slug}`
const read = (slug: string): CartLine[] => {
  try {
    const v = JSON.parse(localStorage.getItem(storeKey(slug)) ?? '[]')
    return Array.isArray(v) ? v.filter((l) => l && typeof l.id === 'string' && l.qty > 0).slice(0, 60) : []
  } catch {
    return []
  }
}

type Cart = {
  slug: string
  lines: CartLine[]
  init: (slug: string, persist: boolean) => void
  add: (l: Omit<CartLine, 'key'>) => void
  setQty: (key: string, qty: number) => void
  clear: () => void
  persist: boolean
}

const save = (s: Pick<Cart, 'slug' | 'lines' | 'persist'>) => {
  if (!s.persist) return
  try {
    localStorage.setItem(storeKey(s.slug), JSON.stringify(s.lines))
  } catch {
    /* private mode: keep it in memory */
  }
}

export const useCart = create<Cart>((set, get) => ({
  slug: '',
  lines: [],
  persist: true,
  init: (slug, persist) => set({ slug, persist, lines: persist ? read(slug) : [] }),
  add: (l) => {
    const same = get().lines.find((x) => x.id === l.id && x.variant === l.variant && x.addOns.join('|') === l.addOns.join('|') && (x.note ?? '') === (l.note ?? ''))
    const lines = same ? get().lines.map((x) => (x === same ? { ...x, qty: Math.min(50, x.qty + l.qty) } : x)) : [...get().lines, { ...l, key: Math.random().toString(36).slice(2, 10) }]
    set({ lines })
    save(get())
  },
  setQty: (key, qty) => {
    set({ lines: qty <= 0 ? get().lines.filter((x) => x.key !== key) : get().lines.map((x) => (x.key === key ? { ...x, qty: Math.min(50, qty) } : x)) })
    save(get())
  },
  clear: () => (set({ lines: [] }), save(get()))
}))

/** Price of one cart line from the menu (the server works it out again before payment). */
export function linePrice(menu: SiteItem[], l: CartLine) {
  const m = menu.find((x) => x.id === l.id)
  if (!m) return null
  const v = l.variant ? m.variants.find((x) => x.id === l.variant) : undefined
  const adds = l.addOns.map((id) => m.addOns.find((a) => a.id === id)).filter((a): a is NonNullable<typeof a> => !!a)
  const unit = (v?.price ?? m.price) + adds.reduce((s, a) => s + a.price, 0)
  return { item: m, variant: v, addOns: adds, unit, amount: unit * l.qty }
}

export function cartTotals(menu: SiteItem[], lines: CartLine[], o: { gstRate: number; mode: 'delivery' | 'pickup'; deliveryFee: number; freeAbove: number }) {
  const priced = lines.map((l) => ({ l, p: linePrice(menu, l) })).filter((x) => x.p)
  const subtotal = priced.reduce((s, x) => s + x.p!.amount, 0)
  const fee = o.mode === 'delivery' && !(o.freeAbove && subtotal >= o.freeAbove) ? o.deliveryFee : 0
  const taxable = subtotal + fee
  const gst = Math.round(taxable * (o.gstRate / 100) * 100) / 100
  return { subtotal, fee, gst, total: Math.round(taxable + gst), count: priced.reduce((s, x) => s + x.l.qty, 0), missing: lines.length - priced.length }
}

// ------------------------------------------------------------------ talking to the server

export class SiteError extends Error {
  constructor(public code: string, message: string) {
    super(message)
  }
}

export async function siteApi<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  let r: Response
  try {
    r = await fetch(path, { method, headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined })
  } catch {
    throw new SiteError('offline', 'Could not connect. Check your internet and try again.')
  }
  const data = await r.json().catch(() => null)
  if (!r.ok) throw new SiteError(data?.error ?? 'error', data?.message ?? 'Something went wrong. Please try again.')
  return data as T
}

/** Orders this browser placed on this site, so the guest can find them again. */
export type MyOrder = { id: string; token: string; code: string; total: number; at: number }
export const myOrders = (slug: string): MyOrder[] => {
  try {
    const v = JSON.parse(localStorage.getItem(`bz-orders-${slug}`) ?? '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}
export const rememberOrder = (slug: string, o: MyOrder) => {
  try {
    localStorage.setItem(`bz-orders-${slug}`, JSON.stringify([o, ...myOrders(slug).filter((x) => x.id !== o.id)].slice(0, 10)))
  } catch {
    /* ignore */
  }
}
