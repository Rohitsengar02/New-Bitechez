import { taxSlabs, type Order } from '@/store/pos'
import { hsnOf, rateOf } from './taxRates'
import { localDay } from '@/store/ops'

// GST working for the Reports › GST tab and its Excel/PDF downloads. Built from paid bills on this
// device, in the shape of the returns: GSTR-1 (B2B, B2C small rate-wise, HSN summary, documents
// issued, credit notes) and GSTR-3B table 3.1 (outward supplies, nil-rated, supplies through an
// e-commerce operator under section 9(5)).

/** Swiggy, Zomato and other apps collect and pay the 5% GST on restaurant orders (CGST Act s.9(5)). */
export const ECO_CHANNELS = new Set(['Swiggy', 'Zomato'])

export const STATES: Record<string, string> = {
  '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh', '10': 'Bihar',
  '11': 'Sikkim', '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur', '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal', '20': 'Jharkhand',
  '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat', '26': 'Dadra & Nagar Haveli and Daman & Diu', '27': 'Maharashtra', '29': 'Karnataka', '30': 'Goa', '31': 'Lakshadweep',
  '32': 'Kerala', '33': 'Tamil Nadu', '34': 'Puducherry', '35': 'Andaman & Nicobar', '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh'
}
export const stateOf = (gstin?: string) => (gstin && /^\d{2}/.test(gstin) ? gstin.slice(0, 2) : '')
export const isGstin = (v: string) => /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v.trim().toUpperCase())

const r2 = (n: number) => Math.round(n * 100) / 100

export type Supply = 'B2C' | 'B2B' | 'ECO'
export interface BillTax {
  o: Order
  date: string
  supply: Supply
  inter: boolean
  slabs: { rate: number; taxable: number; gst: number }[]
  taxable: number
  cgst: number
  sgst: number
  igst: number
  tax: number
  roundOff: number
  total: number
}

export function billTax(o: Order, ownState: string): BillTax {
  const { slabs } = taxSlabs(o.lines, o.discountPct)
  const taxable = r2(slabs.reduce((a, x) => a + x.taxable, 0))
  const tax = r2(slabs.reduce((a, x) => a + x.gst, 0))
  const buyerState = stateOf(o.buyer?.gstin)
  const inter = !!buyerState && !!ownState && buyerState !== ownState
  const total = o.bill?.total ?? Math.round(taxable + tax)
  return {
    o,
    date: localDay(o.paidAt ?? o.createdAt),
    supply: ECO_CHANNELS.has(o.channel) ? 'ECO' : o.buyer?.gstin ? 'B2B' : 'B2C',
    inter,
    slabs,
    taxable,
    cgst: inter ? 0 : r2(tax / 2),
    sgst: inter ? 0 : r2(tax - r2(tax / 2)),
    igst: inter ? tax : 0,
    tax,
    roundOff: r2(total - taxable - tax),
    total
  }
}

type Agg = { bills: number; taxable: number; cgst: number; sgst: number; igst: number; tax: number; total: number }
const zero = (): Agg => ({ bills: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, tax: 0, total: 0 })
const addTo = (a: Agg, b: { taxable: number; cgst: number; sgst: number; igst: number; tax: number; total: number }, bills = 1) => {
  a.bills += bills
  a.taxable = r2(a.taxable + b.taxable)
  a.cgst = r2(a.cgst + b.cgst)
  a.sgst = r2(a.sgst + b.sgst)
  a.igst = r2(a.igst + b.igst)
  a.tax = r2(a.tax + b.tax)
  a.total = r2(a.total + b.total)
}
/** Splits one slab of a bill into CGST/SGST or IGST like the bill does. */
const slabSplit = (b: BillTax, s: { taxable: number; gst: number }) => ({ taxable: s.taxable, tax: s.gst, cgst: b.inter ? 0 : r2(s.gst / 2), sgst: b.inter ? 0 : r2(s.gst - r2(s.gst / 2)), igst: b.inter ? s.gst : 0, total: r2(s.taxable + s.gst) })

export interface GstReport {
  from: string
  to: string
  bills: BillTax[]
  all: Agg
  own: Agg // tax the restaurant pays (excludes section 9(5) supplies)
  bySupply: Record<Supply, Agg>
  byRate: (Agg & { rate: number })[]
  b2csByRate: (Agg & { rate: number; pos: string })[]
  nil: Agg
  hsn: { hsn: string; rate: number; qty: number; taxable: number; cgst: number; sgst: number; igst: number; tax: number }[]
  byDay: (Agg & { date: string })[]
  byMode: (Agg & { mode: string })[]
  byChannel: (Agg & { channel: string })[]
  credit: BillTax[]
  creditAgg: Agg
  docs: { series: string; from: string; to: string; total: number; cancelled: number }[]
}

export function gstReport(orders: Order[], from: string, to: string, ownGstin: string): GstReport {
  const own = stateOf(ownGstin)
  const inRange = (o: Order) => {
    const d = localDay(o.paidAt ?? o.createdAt)
    return d >= from && d <= to
  }
  const bills = orders.filter((o) => o.status === 'paid' && o.paidAt && inRange(o)).map((o) => billTax(o, own)).sort((a, b) => (a.o.paidAt ?? 0) - (b.o.paidAt ?? 0))
  const credit = orders.filter((o) => o.status === 'cancelled' && o.billNo && o.paidAt && inRange(o)).map((o) => billTax(o, own))

  const all = zero(), ownAgg = zero(), nil = zero(), creditAgg = zero()
  const bySupply: Record<Supply, Agg> = { B2C: zero(), B2B: zero(), ECO: zero() }
  const rate = new Map<number, Agg>()
  const b2cs = new Map<number, Agg>()
  const hsn = new Map<string, GstReport['hsn'][number]>()
  const day = new Map<string, Agg>()
  const mode = new Map<string, Agg>()
  const chan = new Map<string, Agg>()
  for (const b of bills) {
    addTo(all, b)
    addTo(bySupply[b.supply], b)
    if (b.supply !== 'ECO') addTo(ownAgg, b)
    addTo(day.get(b.date) ?? (day.set(b.date, zero()), day.get(b.date)!), b)
    const pm = b.o.payMode ?? 'Other'
    addTo(mode.get(pm) ?? (mode.set(pm, zero()), mode.get(pm)!), b)
    addTo(chan.get(b.o.channel) ?? (chan.set(b.o.channel, zero()), chan.get(b.o.channel)!), b)
    for (const s of b.slabs) {
      const part = slabSplit(b, s)
      addTo(rate.get(s.rate) ?? (rate.set(s.rate, zero()), rate.get(s.rate)!), part, 0)
      if (s.rate === 0) addTo(nil, part, 0)
      if (b.supply === 'B2C' && s.rate > 0) addTo(b2cs.get(s.rate) ?? (b2cs.set(s.rate, zero()), b2cs.get(s.rate)!), part, 0)
    }
    // Bill counts per rate: a bill counts once in every slab it has.
    for (const s of new Set(b.slabs.map((x) => x.rate))) rate.get(s)!.bills += 1
    for (const s of new Set(b.slabs.filter((x) => x.rate > 0).map((x) => x.rate))) if (b.supply === 'B2C') b2cs.get(s)!.bills += 1
    // HSN summary, line by line, with the bill discount shared by value.
    const sub = b.o.lines.reduce((a, l) => a + l.unitPrice * l.qty, 0)
    const keep = sub ? b.taxable / sub : 0
    for (const l of b.o.lines) {
      const rt = rateOf(l)
      const key = `${hsnOf(l.itemId)}|${rt}`
      const t = l.unitPrice * l.qty * keep
      const g = (t * rt) / 100
      const e = hsn.get(key) ?? { hsn: hsnOf(l.itemId), rate: rt, qty: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, tax: 0 }
      e.qty += l.qty
      e.taxable = r2(e.taxable + t)
      e.tax = r2(e.tax + g)
      if (b.inter) e.igst = r2(e.igst + g)
      else (e.cgst = r2(e.cgst + g / 2), e.sgst = r2(e.sgst + g / 2))
      hsn.set(key, e)
    }
  }
  for (const c of credit) addTo(creditAgg, c)

  // Documents issued: bill numbers per counter series (T1/26-27/000123).
  const series = new Map<string, { nums: number[]; first: string; last: string; cancelled: number }>()
  for (const b of [...bills, ...credit]) {
    const no = b.o.billNo ?? ''
    const m = /^(.*\/)(\d+)$/.exec(no)
    if (!m) continue
    const e = series.get(m[1]) ?? { nums: [], first: no, last: no, cancelled: 0 }
    const n = Number(m[2])
    if (!e.nums.length || n < Math.min(...e.nums)) e.first = no
    if (!e.nums.length || n > Math.max(...e.nums)) e.last = no
    e.nums.push(n)
    if (b.o.status === 'cancelled') e.cancelled += 1
    series.set(m[1], e)
  }

  return {
    from, to, bills, all, own: ownAgg, bySupply, nil, credit, creditAgg,
    byRate: [...rate].map(([r, a]) => ({ rate: r, ...a })).sort((a, b) => a.rate - b.rate),
    b2csByRate: [...b2cs].map(([r, a]) => ({ rate: r, pos: own ? `${own}-${STATES[own] ?? ''}` : '', ...a })).sort((a, b) => a.rate - b.rate),
    hsn: [...hsn.values()].sort((a, b) => a.hsn.localeCompare(b.hsn) || a.rate - b.rate),
    byDay: [...day].map(([date, a]) => ({ date, ...a })).sort((a, b) => a.date.localeCompare(b.date)),
    byMode: [...mode].map(([m, a]) => ({ mode: m, ...a })).sort((a, b) => b.total - a.total),
    byChannel: [...chan].map(([c, a]) => ({ channel: c, ...a })).sort((a, b) => b.total - a.total),
    docs: [...series].map(([s, e]) => ({ series: s.replace(/\/$/, ''), from: e.first, to: e.last, total: e.nums.length, cancelled: e.cancelled }))
  }
}

/** Indian financial quarters and year for the period picker. */
export function periodRange(p: string, now = new Date()): [string, string] {
  const d = (t: Date) => localDay(t)
  const y = now.getFullYear(), m = now.getMonth()
  const fyStart = m >= 3 ? y : y - 1
  switch (p) {
    case 'today': return [d(now), d(now)]
    case 'yesterday': { const t = new Date(now); t.setDate(t.getDate() - 1); return [d(t), d(t)] }
    case 'week': { const t = new Date(now); t.setDate(t.getDate() - ((t.getDay() + 6) % 7)); return [d(t), d(now)] }
    case 'month': return [d(new Date(y, m, 1)), d(now)]
    case 'lastmonth': return [d(new Date(y, m - 1, 1)), d(new Date(y, m, 0))]
    case 'quarter': return [d(new Date(y, Math.floor(m / 3) * 3, 1)), d(now)] // Apr–Jun, Jul–Sep, Oct–Dec, Jan–Mar
    case 'fy': return [d(new Date(fyStart, 3, 1)), d(now)]
    case 'lastfy': return [d(new Date(fyStart - 1, 3, 1)), d(new Date(fyStart, 2, 31))]
    default: return [d(now), d(now)]
  }
}

/** Tax lines for a printed bill: CGST + SGST per rate, or IGST for a business guest from another state. */
export function billTaxLines(o: Pick<Order, 'lines' | 'discountPct' | 'buyer'>, ownGstin: string) {
  const { slabs } = taxSlabs(o.lines as Order['lines'], o.discountPct)
  const inter = !!o.buyer?.gstin && !!stateOf(ownGstin) && stateOf(o.buyer.gstin) !== stateOf(ownGstin)
  const out: { label: string; amount: number; rate: number }[] = []
  for (const s of slabs) {
    if (s.gst <= 0) continue
    if (inter) out.push({ label: `IGST @${s.rate}%`, amount: s.gst, rate: s.rate })
    else {
      const half = r2(s.gst / 2)
      out.push({ label: `CGST @${s.rate / 2}%`, amount: half, rate: s.rate }, { label: `SGST @${s.rate / 2}%`, amount: r2(s.gst - half), rate: s.rate })
    }
  }
  return { lines: out, inter, rates: [...new Set(slabs.filter((s) => s.gst > 0).map((s) => s.rate))] }
}
