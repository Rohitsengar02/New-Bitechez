import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import { appStorage, queueSync, chainHash, bridge, pendingSync } from '@/lib/platform'
import { can, canSee, type Perm } from '@/lib/roles'
import { taxCfg, rateOf } from '@/lib/taxRates'
import { fmtWeight, priceFor, parseWeight, withWeightSizes } from '@/lib/weight'
import {
  menu as seedMenu,
  tables as seedTables,
  categories as seedCategories,
  seedFloors,
  type Category,
  type Floor,
  outlets,
  staff,
  type MenuItem,
  type DiningTable,
  type TableStatus
} from '@/data/seed'
import {
  customers as seedCustomers,
  requests as seedRequests,
  printers as seedPrinters,
  shifts as seedShifts,
  type Customer,
  type TableRequest,
  type Printer,
  type Shift,
  type RequestStatus
} from '@/data/seed2'

export type ScreenId =
  | 'dashboard'
  | 'pos'
  | 'tables'
  | 'kitchen'
  | 'requests'
  | 'customers'
  | 'menu'
  | 'printers'
  | 'tools'
  | 'shifts'
  | 'orders'
  | 'audit'
  | 'staff'
  | 'inventory'
  | 'reports'
  | 'marketing'
  | 'attendance'
  | 'drawer'
  | 'settings'
  | 'ai'
  | 'subscription'
  | 'payments'
  | 'outlets'
  | 'games'
  | 'supplies'
  | 'channels'
  | 'media'
  | 'keyboard'
  | 'contact'
  | 'downloads'
  | 'website'

export type Channel = 'Dine In' | 'Takeaway' | 'Delivery' | 'Swiggy' | 'Zomato' | 'QR'
export type PayMode = 'Cash' | 'UPI' | 'Card' | 'Online'

export interface Line {
  key: string
  itemId: string
  name: string
  variant?: string
  addOns: string[]
  unitPrice: number
  qty: number
  veg: boolean
  note?: string
  sentQty: number
  /** GST rate (%) saved on the line when the bill is paid. Before that the item's current rate applies. */
  gst?: number
  /** Items sold by weight: kg (or L) in each unit of this line. The price is already for this weight. */
  weight?: number
}

/** A coupon on a bill (a copy of the Marketing coupon, so the bill keeps its terms). */
export interface BillCoupon { id: string; code: string; kind: 'percent' | 'flat'; value: number; maxOff?: number; minBill?: number }

/** Discount % that gives a coupon's rupees off for this subtotal (flat coupons and capped percent ones). */
export function couponPct(c: BillCoupon, subtotal: number) {
  if (subtotal <= 0) return 0
  const off = c.kind === 'flat' ? c.value : (subtotal * c.value) / 100
  const capped = Math.min(subtotal, c.kind === 'percent' && c.maxOff ? Math.min(off, c.maxOff) : off)
  return Math.round((capped / subtotal) * 100 * 10000) / 10000
}

/** "Coupon WELCOME10" or "Discount 10%" for bills and printers. */
export function discountLabel(o: { discountPct: number; coupon?: BillCoupon }) {
  if (o.coupon) return `Coupon ${o.coupon.code}`
  return o.discountPct ? `Discount ${Math.round(o.discountPct * 100) / 100}%` : 'Discount'
}

export interface Draft {
  id: string
  channel: Channel
  tableId?: string
  /** An open order without a table (takeaway, delivery) that this cart adds items to. */
  orderId?: string
  guests: number
  lines: Line[]
  note?: string
  discountPct: number
  /** Coupon applied from Marketing › Coupons. discountPct is worked out from it. */
  coupon?: BillCoupon
  customer?: string
  phone?: string
  buyer?: { gstin: string; name: string }
  createdAt: number
}

export interface Order {
  id: string
  no: number
  billNo?: string
  channel: Channel
  tableId?: string
  guests: number
  lines: Line[]
  status: 'open' | 'paid' | 'cancelled'
  discountPct: number
  coupon?: BillCoupon
  customer?: string
  /** Guest's mobile number: their bill appears on their QR page and earns loyalty points. */
  phone?: string
  /** Delivery platform details for Swiggy, Zomato and other online orders. */
  online?: { platform: string; extId: string; channelOrderId: string; address?: string; note?: string; payment?: string; test?: boolean }
  /** Bill totals, saved when the bill is paid. */
  bill?: { subtotal: number; discount: number; gst: number; total: number }
  createdAt: number
  paidAt?: number
  payMode?: PayMode
  staff: string
  voids?: { name: string; qty: number; reason: string; by: string; at: number }[]
  cancelReason?: string
  /** Business guest's GST details for a B2B tax invoice. */
  buyer?: { gstin: string; name: string }
}

export interface AuditEntry {
  id: number
  ts: number
  staff: string
  action: string
  detail: string
  prev: string
  hash: string
}

export interface Approval {
  perm: Perm
  reason: string
  resolve: (approver: string | null) => void
}

export type PrintJob = { kind: 'bill'; orderId: string; order?: Order } | { kind: 'kot'; kotId: string } | null

/** Indian GST financial year, e.g. 26-27 for Apr 2026 to Mar 2027. */
export function finYear(d = new Date()) {
  const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1
  return `${String(y).slice(2)}-${String(y + 1).slice(2)}`
}

export type KotStatus = 'new' | 'preparing' | 'ready' | 'served'
export type { Station } from '@/data/seed'
import type { Station } from '@/data/seed'

export interface Kot {
  id: string
  no: number
  orderId: string
  label: string
  channel: Channel
  station: Station
  /** station: the item's own kitchen station, so a KOT with mixed items can still print each part at its department printer. */
  items: { name: string; qty: number; note?: string; veg: boolean; station?: Station }[]
  status: KotStatus
  createdAt: number
  startedAt?: number
  readyAt?: number
  note?: string
  qrRef?: string
  /** Guest on the order, printed on the KOT for takeaway and delivery. */
  customer?: string
  phone?: string
  /** Items added to an order that already went to the kitchen. */
  addOn?: boolean
}

export interface Toast {
  id: number
  title: string
  body?: string
  tone: 'success' | 'info' | 'warn'
}

// ---------- helpers ----------

let uid = 0
/** Unique across counters: time + a per-device sequence + random. */
export const newId = (p = 'id') => `${p}_${Date.now().toString(36)}${(uid++).toString(36)}${Math.random().toString(36).slice(2, 6)}`

export function lineTotal(l: Line) {
  return l.unitPrice * l.qty
}

/** Splits a bill into GST rate slabs. The bill discount is shared across lines by value. */
export function taxSlabs(lines: Line[], discountPct = 0) {
  const subtotal = lines.reduce((s, l) => s + lineTotal(l), 0)
  const discount = Math.round(subtotal * (discountPct / 100))
  const keep = subtotal ? (subtotal - discount) / subtotal : 0
  const slabs = new Map<number, { taxable: number; gst: number }>()
  for (const l of lines) {
    const r = rateOf(l)
    const taxable = lineTotal(l) * keep
    const e = slabs.get(r) ?? { taxable: 0, gst: 0 }
    slabs.set(r, { taxable: e.taxable + taxable, gst: e.gst + (taxable * r) / 100 })
  }
  return { subtotal, discount, slabs: [...slabs].map(([rate, v]) => ({ rate, taxable: Math.round(v.taxable * 100) / 100, gst: Math.round(v.gst * 100) / 100 })).sort((a, b) => a.rate - b.rate) }
}

export function totals(lines: Line[], discountPct = 0) {
  const { subtotal, discount, slabs } = taxSlabs(lines, discountPct)
  const taxable = subtotal - discount
  const gst = Math.round(slabs.reduce((a, x) => a + x.gst, 0) * 100) / 100
  const total = Math.round(taxable + gst)
  return { subtotal, discount, gst, total, count: lines.reduce((s, l) => s + l.qty, 0) }
}

const legacyStation = (cat: string): Station =>
  cat === 'starters' || cat === 'breads' ? 'Tandoor' : cat === 'beverages' ? 'Bar' : cat === 'desserts' ? 'Dessert' : 'Main'
/** Kitchen station for a category: the one set on the category, else a guess from the sample ids. */
// The live categories, kept in step with the store below (the demo history is built before the store exists).
let liveCats: Category[] = seedCategories
const stationFor = (cat: string): Station => liveCats.find((c) => c.id === cat)?.station ?? legacyStation(cat)
/**
 * Everything sent together goes on ONE KOT, in the order it was added, so the kitchen gets a single slip per order.
 * The KOT takes the station that has most of the items.
 */
function oneKot(by: Map<Station, Line[]>, all: Line[]): Map<Station, Line[]> {
  if (by.size <= 1) return by
  const main = [...by].sort((a, b) => b[1].length - a[1].length)[0][0]
  const stOf = new Map<string, Station>()
  for (const [st, ls] of by) for (const l of ls) stOf.set(l.key, st)
  return new Map([[main, all.filter((l) => stOf.has(l.key)).map((l) => ({ ...l, st: stOf.get(l.key) }))]])
}
/** The station oneKot tagged on a line (only when the KOT mixes stations). */
const stOf = (l: Line) => (l as Line & { st?: Station }).st

/** Categories in display order. */
export const sortedCategories = (list: Category[]) => [...list].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.name.localeCompare(b.name))
/** Floors in display order, plus any floor a table names that has no entry yet. */
export function floorNames(floors: Floor[], tables: { floor: string }[]) {
  const names = [...new Set([...floors].sort((a, b) => a.sort - b.sort).map((f) => f.name))]
  for (const t of tables) if (t.floor && !names.includes(t.floor)) names.push(t.floor)
  return names
}

/** The open order a cart adds to: the table's bill, or the takeaway/delivery order picked from Orders. */
export function openOrderOf(d: Pick<Draft, 'tableId' | 'orderId'>, orders: Order[]) {
  if (d.tableId) return orders.find((o) => o.status === 'open' && o.tableId === d.tableId)
  if (d.orderId) return orders.find((o) => o.status === 'open' && o.id === d.orderId)
  return undefined
}
/** Takeaway, delivery and counter orders without a table can take more items until they are settled. App orders cannot. */
export const canAddItems = (o: Order) => o.status === 'open' && !o.tableId && !o.online && !['Swiggy', 'Zomato', 'QR'].includes(o.channel)
/** Short name for an order on screens, KOTs and bills. */
export const orderLabel = (o: Pick<Order, 'tableId' | 'channel' | 'no'>) => (o.tableId ? `Table ${o.tableId}` : `${o.channel} #${o.no}`)

const emptyDraft = (channel: Channel = 'Dine In'): Draft => ({
  id: newId('d'),
  channel,
  guests: 2,
  lines: [],
  discountPct: 0,
  createdAt: Date.now()
})

// ---------- demo history so the dashboard has a story on first launch ----------

function seedHistory() {
  const orders: Order[] = []
  const kots: Kot[] = []
  const now = Date.now()
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const channels: Channel[] = ['Dine In', 'Dine In', 'Dine In', 'Takeaway', 'Swiggy', 'Zomato', 'QR', 'Delivery']
  const modes: PayMode[] = ['UPI', 'UPI', 'Cash', 'Card']
  let no = 1000
  let rnd = 7
  const rand = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647)

  // paid orders: today and yesterday, weighted toward lunch and dinner
  for (let day = 1; day >= 0; day--) {
    const base = today.getTime() - day * 86400000
    const count = day === 0 ? 48 : 61
    for (let i = 0; i < count; i++) {
      const hour = [12, 13, 13, 14, 15, 17, 19, 20, 20, 21, 22, 11][Math.floor(rand() * 12)]
      const ts = base + hour * 3600000 + Math.floor(rand() * 3600000)
      if (ts > now - 20 * 60000) continue
      const lines: Line[] = []
      const n = 1 + Math.floor(rand() * 4)
      for (let j = 0; j < n; j++) {
        const it = seedMenu[Math.floor(rand() * seedMenu.length)]
        lines.push({ key: newId('l'), itemId: it.id, name: it.name, addOns: [], unitPrice: it.price, qty: 1 + Math.floor(rand() * 2), veg: it.veg, sentQty: 1 })
      }
      const ch = channels[Math.floor(rand() * channels.length)]
      no++
      orders.push({
        id: newId('o'), no, billNo: `T1-${String(no).padStart(6, '0')}`, channel: ch, tableId: ch === 'Dine In' ? `T${1 + Math.floor(rand() * 10)}` : undefined,
        guests: 2, lines, status: 'paid', discountPct: 0, createdAt: ts - 40 * 60000, paidAt: ts, payMode: modes[Math.floor(rand() * modes.length)], staff: 'Aman Verma'
      })
    }
  }

  // live open tables with KOTs in different stages
  const live: { table: string; items: string[]; mins: number; status: KotStatus; channel?: Channel }[] = [
    { table: 'T2', items: ['m6', 'm11', 'm11', 'm20'], mins: 32, status: 'served' },
    { table: 'T4', items: ['m1', 'm3', 'm18'], mins: 9, status: 'preparing' },
    { table: 'T7', items: ['m15', 'm8', 'm12', 'm22'], mins: 54, status: 'served' },
    { table: 'T9', items: ['m2', 'm19'], mins: 3, status: 'new' },
    { table: 'F2', items: ['m10', 'm13', 'm13'], mins: 18, status: 'ready' },
    { table: 'F5', items: ['m7', 'm14', 'm21'], mins: 12, status: 'preparing' },
    { table: 'R1', items: ['m5', 'm24'], mins: 6, status: 'new' },
    { table: '', items: ['m15', 'm20'], mins: 7, status: 'preparing', channel: 'Swiggy' },
    { table: '', items: ['m6', 'm11', 'm11'], mins: 2, status: 'new', channel: 'Zomato' },
    { table: '', items: ['m19', 'm24'], mins: 4, status: 'ready', channel: 'Takeaway' }
  ]
  let kno = 200
  for (const l of live) {
    no++
    const lines: Line[] = l.items.reduce<Line[]>((acc, id) => {
      const it = seedMenu.find((m) => m.id === id)!
      const ex = acc.find((a) => a.itemId === id)
      if (ex) {
        ex.qty++
        ex.sentQty++
      } else acc.push({ key: newId('l'), itemId: id, name: it.name, addOns: [], unitPrice: it.price, qty: 1, veg: it.veg, sentQty: 1 })
      return acc
    }, [])
    const ch = l.channel ?? 'Dine In'
    const order: Order = { id: newId('o'), no, channel: ch, tableId: l.table || undefined, guests: 2 + (no % 3), lines, status: 'open', discountPct: 0, createdAt: now - l.mins * 60000 - 60000, staff: 'Imran Khan' }
    orders.push(order)
    const byStation = new Map<Station, Line[]>()
    for (const ln of lines) {
      const st = stationFor(seedMenu.find((m) => m.id === ln.itemId)!.category)
      byStation.set(st, [...(byStation.get(st) ?? []), ln])
    }
    for (const [st, ls] of byStation) {
      kno++
      kots.push({
        id: newId('k'), no: kno, orderId: order.id, label: l.table ? `Table ${l.table}` : `${ch} #${no}`, channel: ch, station: st,
        items: ls.map((x) => ({ name: x.name, qty: x.qty, veg: x.veg })), status: l.status, createdAt: now - l.mins * 60000,
        startedAt: l.status !== 'new' ? now - (l.mins - 1) * 60000 : undefined, readyAt: l.status === 'ready' || l.status === 'served' ? now - 60000 : undefined,
        note: l.table === 'T4' ? 'Less spicy, no onion in crispy corn' : undefined
      })
    }
  }
  return { orders, kots, nextNo: no + 1, nextKot: kno + 1 }
}

const history = seedHistory()

// ---------- store ----------

export interface PosState {
  screen: ScreenId
  tab?: string
  outletId: string
  online: boolean
  staffId: string
  locked: boolean
  paletteOpen: boolean

  menu: MenuItem[]
  categories: Category[]
  floors: Floor[]
  favourites: string[]
  tables: (DiningTable & { reservedFor?: string })[]
  orders: Order[]
  kots: Kot[]
  draft: Draft
  held: Draft[]
  customers: Customer[]
  requests: TableRequest[]
  printers: Printer[]
  shifts: Shift[]
  toasts: Toast[]
  nextNo: number
  nextKot: number
  storeOnline: boolean
  terminalId: string
  billSeq: number
  audit: AuditEntry[]
  approval: Approval | null
  printJob: PrintJob
  syncPending: number

  log: (action: string, detail: string, staffName?: string) => void
  requestApproval: (perm: Perm, reason: string) => Promise<string | null>
  resolveApproval: (approver: string | null) => void
  voidLine: (orderId: string, key: string, qty: number, reason: string, by: string) => void
  cancelOrder: (orderId: string, reason: string, by: string) => void
  print: (job: PrintJob) => void
  setTerminal: (id: string) => void
  refreshSync: () => void

  go: (s: ScreenId, tab?: string) => void
  setOutlet: (id: string) => void
  setOnline: (v: boolean) => void
  setPalette: (v: boolean) => void
  lock: () => void
  unlock: (staffId: string) => void
  toast: (t: Omit<Toast, 'id'>) => void
  dismissToast: (id: number) => void

  // billing
  addItem: (item: MenuItem, opts?: { variant?: { name: string; price: number }; addOns?: { name: string; price: number }[]; qty?: number; weight?: number }) => void
  /** Sets the bill discount (a % or a coupon) on the cart and on the open order it adds to. */
  setDiscount: (pct: number, coupon?: BillCoupon) => void
  setQty: (key: string, qty: number) => void
  setLineNote: (key: string, note: string) => void
  setDraft: (p: Partial<Draft>) => void
  /** Puts a guest's name and mobile on the current order, so the bill reaches them and earns points. */
  setCustomer: (name: string, phone: string) => void
  /** GSTIN and legal name for a business (B2B) tax invoice. Empty removes it. */
  setBuyer: (buyer?: { gstin: string; name: string }) => void
  clearDraft: () => void
  holdDraft: () => void
  resumeHeld: (id: string) => void
  openTable: (tableId: string) => void
  /** Opens a takeaway or delivery order in the POS so more items can be added before it is settled. */
  openOrder: (orderId: string) => void
  placeOrder: () => void
  pay: (mode: PayMode) => Order | undefined
  /** Sends anything unsent and returns the order to bill (for online payment, which settles later). */
  prepareBill: () => Order | undefined
  settleOrder: (orderId: string, mode: PayMode) => void
  toggleFav: (id: string) => void
  reorderLast: () => void

  // tables
  setTableStatus: (id: string, s: TableStatus) => void
  moveTable: (from: string, to: string) => void
  mergeTables: (from: string, into: string) => void

  // kitchen
  advanceKot: (id: string) => void
  setKot: (id: string, s: KotStatus) => void

  // requests
  setRequest: (id: string, s: RequestStatus, assignedTo?: string) => void
  addRequest: (r: Omit<TableRequest, 'id' | 'createdAt' | 'status'>) => void

  // menu
  updateItem: (id: string, p: Partial<MenuItem>) => void
  addMenuItem: (item: MenuItem) => void
  importMenu: (newCats: Category[], adds: MenuItem[], updates: { id: string; patch: Partial<MenuItem> }[]) => void
  removeMenuItem: (id: string) => void
  upsertCategory: (c: Category) => void
  removeCategory: (id: string) => void

  // floors and tables
  upsertFloor: (f: Floor) => void
  removeFloor: (id: string) => void
  upsertTable: (t: DiningTable) => void
  removeTable: (id: string) => void

  // printers
  updatePrinter: (id: string, p: Partial<Printer>) => void

  // shifts
  openShift: (staffName: string, role: string, openingCash: number) => void
  closeShift: (id: string) => void
  cashMove: (id: string, kind: 'in' | 'out', amount: number) => void

  setStoreOnline: (v: boolean) => void
  injectOnlineOrder: (channel: Channel) => void
  receiveQr: (e: import('@/lib/qr').QrEvent) => void

  // QR and online orders waiting for Accept / Reject
  incoming: Incoming[]
  /** Opens the bill and sends the KOTs for a QR or online order. */
  takeOrder: (e: IncomingEvent) => { orderId: string; kots: Kot[] } | undefined
  acceptIncoming: (id: string) => { orderId: string; kots: Kot[] } | undefined
  rejectIncoming: (id: string, reason: string) => void
}

type QrEventT = import('@/lib/qr').QrEvent
export type IncomingEvent = Extract<QrEventT, { type: 'order' } | { type: 'online' }>
/** A QR or online order waiting for the team to accept or reject it. Synced, so every counter sees the same list. */
export interface Incoming {
  id: string
  kind: 'qr' | 'online'
  e: IncomingEvent
  status: 'pending' | 'accepted' | 'rejected'
  at: number
  by?: string
  reason?: string
  decidedAt?: number
  orderId?: string
}
export const incomingLabel = (x: Pick<Incoming, 'e'>) => (x.e.type === 'online' ? `${x.e.platformName} ${x.e.extId}` : `Table ${x.e.table}`)
/** Decided orders are kept a day (guests' pages read their state), then dropped. */
const pruneIncoming = (l: Incoming[]) => l.filter((x) => x.status === 'pending' || Date.now() - (x.decidedAt ?? x.at) < 86_400_000)

/** Which orders ask first. Set from the outlet's settings (App.tsx), so this store does not import the ops store. */
let confirmPolicy: () => { qr: boolean; web: boolean; apps: boolean } = () => ({ qr: true, web: true, apps: false })
export const setConfirmPolicy = (fn: typeof confirmPolicy) => void (confirmPolicy = fn)
function needsConfirm(e: IncomingEvent) {
  const p = confirmPolicy()
  if (e.type === 'order') return p.qr
  if (e.autoAccepted) return false
  return e.platform === 'website' ? p.web : p.apps
}

let toastId = 0

export const usePos = create<PosState>()(
  persist(
  (set, get) => ({
  screen: 'dashboard',
  outletId: outlets[0].id,
  online: true,
  staffId: staff[0].id,
  // Every app start opens on the staff lock screen (Staff › Access can turn this off).
  locked: true,
  paletteOpen: false,

  menu: seedMenu,
  categories: seedCategories,
  floors: seedFloors,
  favourites: ['m1', 'm6', 'm15'],
  tables: seedTables.map((t) => (t.id === 'T6' || t.id === 'R3' ? { ...t, status: 'reserved' as TableStatus, reservedFor: t.id === 'T6' ? 'Mehta · 8:30 PM' : 'Kapoor · 9:00 PM' } : t.id === 'T1' || t.id === 'F7' ? { ...t, status: 'cleaning' as TableStatus } : t)),
  orders: history.orders,
  kots: history.kots,
  draft: emptyDraft(),
  held: [],
  customers: seedCustomers,
  requests: seedRequests,
  printers: seedPrinters,
  shifts: seedShifts,
  toasts: [],
  nextNo: history.nextNo,
  nextKot: history.nextKot,
  storeOnline: true,
  terminalId: 'T1',
  billSeq: 1,
  audit: [],
  approval: null,
  printJob: null,
  syncPending: 0,

  log: (action, detail, staffName) => {
    const s = get()
    const who = staffName ?? staff.find((x) => x.id === s.staffId)!.name
    const prev = s.audit[s.audit.length - 1]?.hash ?? 'GENESIS'
    const ts = Date.now()
    const entry: AuditEntry = { id: (s.audit[s.audit.length - 1]?.id ?? 0) + 1, ts, staff: who, action, detail, prev, hash: chainHash(`${prev}|${ts}|${who}|${action}|${detail}`) }
    set({ audit: [...s.audit, entry].slice(-1000) })
    if (bridge) void bridge.audit.append(who, action, detail)
  },
  requestApproval: (perm, reason) => {
    const s = get()
    const me = staff.find((x) => x.id === s.staffId)!
    if (can(me, perm)) return Promise.resolve(me.name)
    return new Promise((resolve) => set({ approval: { perm, reason, resolve } }))
  },
  resolveApproval: (approver) => {
    const a = get().approval
    set({ approval: null })
    if (a) {
      if (approver) get().log('Manager approval', `${a.reason} · approved by ${approver}`, approver)
      a.resolve(approver)
    }
  },
  voidLine: (orderId, key, qty, reason, by) => {
    const s = get()
    const o = s.orders.find((x) => x.id === orderId)
    const l = o?.lines.find((x) => x.key === key)
    if (!o || !l) return
    const lines = l.qty - qty <= 0 ? o.lines.filter((x) => x.key !== key) : o.lines.map((x) => (x.key === key ? { ...x, qty: x.qty - qty, sentQty: Math.max(0, x.sentQty - qty) } : x))
    set({ orders: s.orders.map((x) => (x.id === orderId ? { ...x, lines, voids: [...(x.voids ?? []), { name: l.name, qty, reason, by, at: Date.now() }] } : x)) })
    get().log('Void item', `${qty}× ${l.name} on ${o.tableId ? 'Table ' + o.tableId : '#' + o.no} · ${reason}`)
    queueSync('order.void', { orderId, key, qty, reason, by })
    get().refreshSync()
    get().toast({ title: `Voided ${qty}× ${l.name}`, body: `Approved by ${by}`, tone: 'warn' })
  },
  cancelOrder: (orderId, reason, by) => {
    const s = get()
    const o = s.orders.find((x) => x.id === orderId)
    if (!o) return
    set({
      orders: s.orders.map((x) => (x.id === orderId ? { ...x, status: 'cancelled', cancelReason: reason } : x)),
      kots: s.kots.filter((k) => k.orderId !== orderId || k.status === 'served'),
      tables: o.tableId ? s.tables.map((t) => (t.id === o.tableId ? { ...t, status: 'cleaning' } : t)) : s.tables
    })
    get().log('Cancel order', `${o.tableId ? 'Table ' + o.tableId : '#' + o.no} · ₹${totals(o.lines).total} · ${reason}`)
    queueSync('order.cancel', { orderId, reason, by })
    get().refreshSync()
    get().toast({ title: 'Order cancelled', body: `Approved by ${by}`, tone: 'warn' })
  },
  print: (printJob) => set({ printJob }),
  setTerminal: (terminalId) => {
    set({ terminalId })
    get().log('Settings', `Terminal set to ${terminalId}`)
  },
  refreshSync: () => void pendingSync().then((n) => set({ syncPending: n })),

  go: (screen, tab) => {
    const me = staff.find((x) => x.id === get().staffId)!
    if (!canSee(me, screen)) return get().toast({ title: `${me.role}s can't open this screen`, body: 'Ask a manager to switch staff', tone: 'warn' })
    set({ screen, tab, paletteOpen: false })
  },
  setOutlet: (outletId) => set({ outletId }),
  setOnline: (online) => {
    set({ online })
    get().refreshSync()
    get().toast(online ? { title: 'Back online', body: `${get().syncPending} queued changes are safe in the outbox and upload once cloud sync is connected`, tone: 'success' } : { title: 'Working offline', body: 'Billing continues. Changes are queued on this device.', tone: 'warn' })
  },
  setPalette: (paletteOpen) => set({ paletteOpen }),
  lock: () => set({ locked: true }),
  unlock: (staffId) => {
    const me = staff.find((x) => x.id === staffId)!
    const screen = canSee(me, get().screen) ? get().screen : me.role === 'Chef' ? 'kitchen' : 'pos'
    set({ locked: false, staffId, screen })
    get().log('Login', `${me.name} (${me.role}) unlocked the terminal`, me.name)
  },
  toast: (t) => {
    const id = ++toastId
    set((s) => ({ toasts: [...s.toasts.slice(-3), { ...t, id }] }))
    setTimeout(() => get().dismissToast(id), 3200)
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  addItem: (item, opts = {}) =>
    set((s) => {
      // Sold by weight: the weight becomes the line's size, priced from the per-kg (or per-L) rate.
      const w = item.soldBy && opts.weight && opts.weight > 0 ? opts.weight : undefined
      const variant = w ? { name: fmtWeight(w, item.soldBy!), price: priceFor(item.price, w) } : opts.variant
      const addOns = opts.addOns ?? []
      const unitPrice = (variant?.price ?? item.price) + addOns.reduce((a, b) => a + b.price, 0)
      const name = item.name
      const addNames = addOns.map((a) => a.name)
      const existing = s.draft.lines.find((l) => l.itemId === item.id && l.variant === variant?.name && l.addOns.join() === addNames.join())
      const lines = existing
        ? s.draft.lines.map((l) => (l === existing ? { ...l, qty: l.qty + (opts.qty ?? 1) } : l))
        : [...s.draft.lines, { key: newId('l'), itemId: item.id, name, variant: variant?.name, addOns: addNames, unitPrice, qty: opts.qty ?? 1, veg: item.veg, sentQty: 0, ...(w ? { weight: w } : {}) }]
      return { draft: { ...s.draft, lines } }
    }),
  setDiscount: (discountPct, coupon) =>
    set((s) => {
      const open = openOrderOf(s.draft, s.orders)
      const p = { discountPct, coupon }
      return { draft: { ...s.draft, ...p }, orders: open ? s.orders.map((o) => (o.id === open.id ? { ...o, ...p } : o)) : s.orders }
    }),
  setQty: (key, qty) =>
    set((s) => ({ draft: { ...s.draft, lines: qty <= 0 ? s.draft.lines.filter((l) => l.key !== key) : s.draft.lines.map((l) => (l.key === key ? { ...l, qty } : l)) } })),
  setLineNote: (key, note) => set((s) => ({ draft: { ...s.draft, lines: s.draft.lines.map((l) => (l.key === key ? { ...l, note } : l)) } })),
  setDraft: (p) => set((s) => ({ draft: { ...s.draft, ...p } })),
  setCustomer: (name, phone) =>
    set((s) => {
      const open = openOrderOf(s.draft, s.orders)
      const c = { customer: name || undefined, phone: phone || undefined }
      // A guest with a valid mobile number is saved to Customers (or their name updated) straight from the counter.
      let customers = s.customers
      if (phone && /^[6-9]\d{9}$/.test(phone)) {
        const ex = customers.find((x) => x.phone.replace(/\D/g, '').slice(-10) === phone)
        if (!ex) customers = [...customers, { id: newId('c'), name: name || 'Guest', phone, segment: 'New', orders: 0, spend: 0, points: 0, lastVisit: new Date().toISOString(), favourite: '' }]
        else if (name && ex.name !== name && (ex.name === 'Guest' || !ex.name)) customers = customers.map((x) => (x.id === ex.id ? { ...x, name } : x))
      }
      return { customers, draft: { ...s.draft, ...c }, orders: open ? s.orders.map((o) => (o.id === open.id ? { ...o, ...c } : o)) : s.orders }
    }),
  setBuyer: (buyer) =>
    set((s) => {
      const open = openOrderOf(s.draft, s.orders)
      return { draft: { ...s.draft, buyer }, orders: open ? s.orders.map((o) => (o.id === open.id ? { ...o, buyer } : o)) : s.orders }
    }),
  clearDraft: () => set((s) => ({ draft: emptyDraft(s.draft.channel) })),
  holdDraft: () => {
    const { draft } = get()
    if (!draft.lines.length) return
    set((s) => ({ held: [...s.held, draft], draft: emptyDraft(draft.channel) }))
    get().toast({ title: 'Order held', body: `${totals(draft.lines).count} items parked. Resume it from Held.`, tone: 'info' })
  },
  resumeHeld: (id) =>
    set((s) => {
      const h = s.held.find((x) => x.id === id)
      if (!h) return s
      const held = s.held.filter((x) => x.id !== id)
      return { draft: h, held: s.draft.lines.length ? [...held, s.draft] : held, screen: 'pos' }
    }),
  openTable: (tableId) => {
    const s = get()
    const open = s.orders.find((o) => o.status === 'open' && o.tableId === tableId)
    set({ draft: { ...emptyDraft('Dine In'), tableId, guests: open?.guests ?? 2, customer: open?.customer }, screen: 'pos' })
  },
  openOrder: (orderId) => {
    const s = get()
    const o = s.orders.find((x) => x.id === orderId)
    if (!o || !canAddItems(o)) return
    // Anything already in the cart is parked so it is not lost.
    const held = s.draft.lines.length ? [...s.held, s.draft] : s.held
    if (s.draft.lines.length) get().toast({ title: 'Cart parked in Held', body: 'The items you had in the cart are safe under Held', tone: 'info' })
    set({ held, draft: { ...emptyDraft(o.channel), orderId: o.id, guests: o.guests, customer: o.customer, phone: o.phone, buyer: o.buyer }, screen: 'pos', tab: undefined })
  },

  placeOrder: () => {
    const s = get()
    const d = s.draft
    if (!d.lines.length) return
    const toSend = d.lines.filter((l) => l.qty > l.sentQty)
    let order = openOrderOf(d, s.orders)
    const addOn = !!order
    let orders = s.orders
    let nextNo = s.nextNo
    if (order) {
      const merged = [...order.lines]
      for (const l of d.lines) {
        const ex = merged.find((m) => m.itemId === l.itemId && m.variant === l.variant && m.addOns.join() === l.addOns.join())
        if (ex) merged[merged.indexOf(ex)] = { ...ex, qty: ex.qty + l.qty, sentQty: ex.sentQty + l.qty }
        else merged.push({ ...l, sentQty: l.qty })
      }
      order = { ...order, lines: merged, guests: d.guests, customer: d.customer ?? order.customer, phone: d.phone ?? order.phone, buyer: d.buyer ?? order.buyer, ...(d.discountPct || d.coupon ? { discountPct: d.discountPct, coupon: d.coupon } : {}) }
      orders = orders.map((o) => (o.id === order!.id ? order! : o))
    } else {
      order = { id: newId('o'), no: nextNo++, channel: d.channel, tableId: d.tableId, guests: d.guests, lines: d.lines.map((l) => ({ ...l, sentQty: l.qty })), status: 'open', discountPct: d.discountPct, coupon: d.coupon, customer: d.customer, phone: d.phone, buyer: d.buyer, createdAt: Date.now(), staff: staff.find((x) => x.id === s.staffId)!.name }
      orders = [...orders, order]
    }
    // split KOT per kitchen station
    const byStation = new Map<Station, Line[]>()
    for (const l of toSend) {
      const st = stationFor(s.menu.find((m) => m.id === l.itemId)?.category ?? 'mains')
      byStation.set(st, [...(byStation.get(st) ?? []), l])
    }
    let nextKot = s.nextKot
    const newKots: Kot[] = [...oneKot(byStation, toSend)].map(([station, ls]) => ({
      id: newId('k'), no: nextKot++, orderId: order!.id, label: orderLabel(order!), channel: order!.channel, station,
      items: ls.map((l) => ({ name: l.name + (l.variant ? ` (${l.variant})` : ''), qty: l.qty - l.sentQty, note: l.note, veg: l.veg , station: stOf(l) })), status: 'new' as KotStatus, createdAt: Date.now(), note: d.note,
      customer: order!.customer, phone: order!.tableId ? undefined : order!.phone, addOn: addOn || undefined
    }))
    set({ orders, kots: [...s.kots, ...newKots], nextNo, nextKot, draft: emptyDraft(d.channel) })
    if (addOn && d.orderId) get().toast({ title: `Added to ${orderLabel(order)}`, body: `KOT #${newKots.map((k) => k.no).join(', #')} sent to the kitchen`, tone: 'success' })
    queueSync('order.kot', { orderId: order.id, kots: newKots })
    get().refreshSync()
    if (d.discountPct) get().log('Discount', `${d.coupon ? `Coupon ${d.coupon.code}` : `${d.discountPct}%`} on ${d.tableId ? 'Table ' + d.tableId : '#' + order.no}`)
    // The live alert in the corner announces this (components/LiveAlerts.tsx).
  },

  prepareBill: () => {
    const s = get()
    const d = s.draft
    let orderId: string | undefined
    if (d.lines.length) {
      get().placeOrder()
      const st = get()
      orderId = openOrderOf(d, st.orders)?.id ?? (d.tableId ? undefined : st.orders[st.orders.length - 1]?.id)
    } else {
      orderId = openOrderOf(d, s.orders)?.id
    }
    return orderId ? get().orders.find((o) => o.id === orderId) : undefined
  },

  pay: (mode) => {
    // paying from POS: send anything unsent, then settle the order
    const o = get().prepareBill()
    if (!o) return
    get().settleOrder(o.id, mode)
    return get().orders.find((x) => x.id === o.id)
  },

  settleOrder: (orderId, mode) => {
    const s0 = get()
    const o0 = s0.orders.find((x) => x.id === orderId)
    if (!o0) return
    // A coupon's discount is worked out again from the final bill (items may have changed since it was applied).
    if (o0.coupon) {
      const sub = o0.lines.reduce((a, l) => a + lineTotal(l), 0)
      const ok = sub >= (o0.coupon.minBill ?? 0)
      const pct = ok ? couponPct(o0.coupon, sub) : 0
      if (pct !== o0.discountPct || !ok) set({ orders: s0.orders.map((x) => (x.id === orderId ? { ...x, discountPct: pct, coupon: ok ? x.coupon : undefined } : x)) })
    }
    const s = get()
    const o = s.orders.find((x) => x.id === orderId)!
    const billNo = `${s.terminalId}/${finYear()}/${String(s.billSeq).padStart(6, '0')}`
    set({
      billSeq: s.billSeq + 1,
      orders: s.orders.map((x) => (x.id === orderId ? { ...x, lines: x.lines.map((l) => ({ ...l, gst: rateOf(l) })), status: 'paid', paidAt: Date.now(), payMode: mode, billNo, bill: (({ subtotal, discount, gst, total }) => ({ subtotal, discount, gst, total }))(totals(x.lines, x.discountPct)) } : x)),
      tables: o.tableId ? s.tables.map((t) => (t.id === o.tableId ? { ...t, status: 'cleaning' } : t)) : s.tables,
      kots: s.kots.map((k) => (k.orderId === orderId && k.status === 'ready' ? { ...k, status: 'served' } : k)),
      draft: (o.tableId ? s.draft.tableId === o.tableId : s.draft.orderId === o.id) ? emptyDraft(s.draft.channel) : s.draft
    })
    queueSync('bill.settled', { orderId, billNo, mode, total: totals(o.lines, o.discountPct).total })
    get().refreshSync()
    get().log('Bill settled', `${billNo} · ₹${totals(o.lines, o.discountPct).total} · ${mode}`)
    get().toast({ title: `Paid · ₹${totals(o.lines, o.discountPct).total.toLocaleString('en-IN')}`, body: `Bill ${billNo} via ${mode}${s.online ? '' : ' · will sync when online'}`, tone: 'success' })
  },

  toggleFav: (id) => set((s) => ({ favourites: s.favourites.includes(id) ? s.favourites.filter((f) => f !== id) : [...s.favourites, id] })),
  reorderLast: () => {
    const last = [...get().orders].reverse().find((o) => o.status === 'paid')
    if (!last) return
    set((s) => ({ draft: { ...s.draft, lines: last.lines.map((l) => ({ ...l, key: newId('l'), sentQty: 0 })) } }))
    get().toast({ title: 'Last bill copied', body: `${last.billNo} items added to cart`, tone: 'info' })
  },

  setTableStatus: (id, status) => set((s) => ({ tables: s.tables.map((t) => (t.id === id ? { ...t, status, reservedFor: status === 'reserved' ? t.reservedFor ?? 'Walk-in hold' : undefined } : t)) })),
  moveTable: (from, to) => {
    set((s) => ({
      orders: s.orders.map((o) => (o.status === 'open' && o.tableId === from ? { ...o, tableId: to } : o)),
      kots: s.kots.map((k) => (k.label === `Table ${from}` ? { ...k, label: `Table ${to}` } : k)),
      tables: s.tables.map((t) => (t.id === from ? { ...t, status: 'cleaning' } : t))
    }))
    get().toast({ title: `Moved ${from} → ${to}`, tone: 'info' })
  },
  mergeTables: (from, into) => {
    const s = get()
    const a = s.orders.find((o) => o.status === 'open' && o.tableId === from)
    const b = s.orders.find((o) => o.status === 'open' && o.tableId === into)
    if (!a) return
    if (!b) return get().moveTable(from, into)
    set({
      orders: s.orders.filter((o) => o.id !== a.id).map((o) => (o.id === b.id ? { ...o, lines: [...o.lines, ...a.lines], guests: o.guests + a.guests } : o)),
      tables: s.tables.map((t) => (t.id === from ? { ...t, status: 'cleaning' } : t))
    })
    get().toast({ title: `Merged ${from} into ${into}`, tone: 'info' })
  },

  advanceKot: (id) =>
    set((s) => ({
      kots: s.kots.map((k) => {
        if (k.id !== id) return k
        const next: Record<KotStatus, KotStatus> = { new: 'preparing', preparing: 'ready', ready: 'served', served: 'served' }
        const st = next[k.status]
        return { ...k, status: st, startedAt: st === 'preparing' ? Date.now() : k.startedAt, readyAt: st === 'ready' ? Date.now() : k.readyAt }
      })
    })),
  setKot: (id, status) => set((s) => ({ kots: s.kots.map((k) => (k.id === id ? { ...k, status } : k)) })),

  setRequest: (id, status, assignedTo) => set((s) => ({ requests: s.requests.map((r) => (r.id === id ? { ...r, status, assignedTo: assignedTo ?? r.assignedTo, doneAt: status === 'done' ? Date.now() : r.doneAt } : r)) })),
  addRequest: (r) => set((s) => ({ requests: [{ ...r, id: newId('r'), createdAt: Date.now(), status: 'pending' }, ...s.requests] })),

  updateItem: (id, p) => {
    const old = get().menu.find((m) => m.id === id)
    set((s) => ({ menu: s.menu.map((m) => (m.id === id ? { ...m, ...p } : m)) }))
    if (old && p.price !== undefined && p.price !== old.price) get().log('Price change', `${old.name}: ₹${old.price} → ₹${p.price}`)
    if (old && p.available !== undefined && p.available !== old.available) get().log('Availability', `${old.name} turned ${p.available ? 'on' : 'off'}`)
    queueSync('menu.update', { id, ...p })
    get().refreshSync()
  },
  addMenuItem: (item) => {
    set((s) => ({ menu: [...s.menu, item] }))
    get().log('Menu item added', `${item.name} at ₹${item.price}`)
  },
  importMenu: (newCats, adds, updates) => {
    const patch = new Map(updates.map((u) => [u.id, u.patch]))
    set((s) => {
      let sort = Math.max(0, ...s.categories.map((x) => x.sort ?? 0))
      return {
        categories: [...s.categories, ...newCats.map((c) => ({ ...c, sort: c.sort ?? ++sort }))],
        menu: [...s.menu.map((m) => (patch.has(m.id) ? { ...m, ...patch.get(m.id) } : m)), ...adds]
      }
    })
    get().log('Menu imported', `${adds.length} added, ${updates.length} updated${newCats.length ? `, ${newCats.length} new ${newCats.length === 1 ? 'category' : 'categories'}` : ''}`)
    for (const u of updates) queueSync('menu.update', { id: u.id, ...u.patch })
    if (updates.length) get().refreshSync()
  },
  removeMenuItem: (id) => {
    const old = get().menu.find((m) => m.id === id)
    set((s) => ({ menu: s.menu.filter((m) => m.id !== id), favourites: s.favourites.filter((f) => f !== id) }))
    if (old) get().log('Menu item deleted', old.name)
  },
  upsertCategory: (c) => {
    const old = get().categories.find((x) => x.id === c.id)
    set((s) => ({ categories: old ? s.categories.map((x) => (x.id === c.id ? c : x)) : [...s.categories, { ...c, sort: c.sort ?? Math.max(0, ...s.categories.map((x) => x.sort ?? 0)) + 1 }] }))
    get().log(old ? 'Category updated' : 'Category added', c.name)
  },
  removeCategory: (id) => {
    const old = get().categories.find((x) => x.id === id)
    set((s) => ({ categories: s.categories.filter((x) => x.id !== id) }))
    if (old) get().log('Category deleted', old.name)
  },

  upsertFloor: (f) => {
    // A floor that only exists because tables name it has a 'virtual:<name>' id until it is saved.
    if (f.id.startsWith('virtual:')) {
      const oldName = f.id.slice(8)
      f = { ...f, id: newId('fl') }
      set((s) => ({ floors: [...s.floors, f], tables: s.tables.map((t) => (t.floor === oldName ? { ...t, floor: f.name } : t)) }))
      get().log('Floor updated', `${oldName} → ${f.name}`)
      return
    }
    const old = get().floors.find((x) => x.id === f.id)
    // The first real floor also saves the floors that so far only existed through table names, so they keep their place.
    const implied = old ? [] : floorNames([], get().tables).filter((n) => !get().floors.some((x) => x.name === n) && n !== f.name)
    const base = implied.length ? [...get().floors, ...implied.map((name, i) => ({ id: newId('fl'), name, sort: i + 1 }))] : get().floors
    if (!old && implied.length) f = { ...f, sort: Math.max(f.sort, base.length) }
    set((s) => ({
      floors: old ? s.floors.map((x) => (x.id === f.id ? f : x)) : [...base, f],
      // Tables keep the floor's name, so a rename moves them along.
      tables: old && old.name !== f.name ? s.tables.map((t) => (t.floor === old.name ? { ...t, floor: f.name } : t)) : s.tables
    }))
    get().log(old ? 'Floor updated' : 'Floor added', old && old.name !== f.name ? `${old.name} → ${f.name}` : f.name)
  },
  removeFloor: (id) => {
    const old = id.startsWith('virtual:') ? { id, name: id.slice(8), sort: 0 } : get().floors.find((x) => x.id === id)
    if (!old) return
    set((s) => ({ floors: s.floors.filter((x) => x.id !== id), tables: s.tables.filter((t) => t.floor !== old.name) }))
    get().log('Floor deleted', old.name)
  },
  upsertTable: (t) => {
    const old = get().tables.find((x) => x.id === t.id)
    set((s) => ({ tables: old ? s.tables.map((x) => (x.id === t.id ? { ...x, ...t, status: x.status } : x)) : [...s.tables, t] }))
    get().log(old ? 'Table updated' : 'Table added', `${t.name} · ${t.floor} · ${t.seats} seats`)
  },
  removeTable: (id) => {
    const old = get().tables.find((x) => x.id === id)
    set((s) => ({ tables: s.tables.filter((x) => x.id !== id) }))
    if (old) get().log('Table deleted', `${old.name} · ${old.floor}`)
  },

  updatePrinter: (id, p) => set((s) => ({ printers: s.printers.map((x) => (x.id === id ? { ...x, ...p } : x)) })),

  openShift: (staffName, role, openingCash) => set((s) => ({ shifts: [{ id: newId('sh'), staff: staffName, role, start: Date.now(), openingCash, cashIn: 0, cashOut: 0, sales: 0, orders: 0 }, ...s.shifts] })),
  closeShift: (id) => {
    set((s) => ({ shifts: s.shifts.map((x) => (x.id === id ? { ...x, end: Date.now() } : x)) }))
    get().log('Shift closed', get().shifts.find((x) => x.id === id)?.staff ?? id)
  },
  cashMove: (id, kind, amount) => {
    set((s) => ({ shifts: s.shifts.map((x) => (x.id === id ? { ...x, cashIn: x.cashIn + (kind === 'in' ? amount : 0), cashOut: x.cashOut + (kind === 'out' ? amount : 0) } : x)) }))
    get().log(kind === 'in' ? 'Cash in' : 'Cash out', `₹${amount}`)
  },

  incoming: [],
  setStoreOnline: (storeOnline) => set({ storeOnline }),
  injectOnlineOrder: (channel) => {
    const s = get()
    const picks = [...s.menu].filter((m) => m.available).sort(() => Math.random() - 0.5).slice(0, 1 + Math.floor(Math.random() * 3))
    const lines: Line[] = picks.map((m) => ({ key: newId('l'), itemId: m.id, name: m.name, addOns: [], unitPrice: m.price, qty: 1 + Math.floor(Math.random() * 2), veg: m.veg, sentQty: 0 }))
    const no = s.nextNo
    const names = ['Rahul', 'Sneha', 'Karan', 'Meera', 'Dev', 'Tanya']
    const order: Order = { id: newId('o'), no, channel, guests: 1, lines: lines.map((l) => ({ ...l, sentQty: l.qty })), status: 'open', discountPct: 0, customer: names[no % names.length], createdAt: Date.now(), staff: 'Auto-accept' }
    let nextKot = s.nextKot
    const byStation = new Map<Station, Line[]>()
    for (const l of lines) {
      const st = stationFor(s.menu.find((m) => m.id === l.itemId)!.category)
      byStation.set(st, [...(byStation.get(st) ?? []), l])
    }
    const kots: Kot[] = [...oneKot(byStation, lines)].map(([station, ls]) => ({ id: newId('k'), no: nextKot++, orderId: order.id, label: `${channel} #${no}`, channel, station, items: ls.map((l) => ({ name: l.name, qty: l.qty, veg: l.veg , station: stOf(l) })), status: 'new' as KotStatus, createdAt: Date.now() }))
    set({ orders: [...s.orders, order], kots: [...s.kots, ...kots], nextNo: no + 1, nextKot })
    // The live alert in the corner announces this (components/LiveAlerts.tsx).
  }
,
  receiveQr: (e) => {
    const s = get()
    if (e.type === 'request') {
      get().addRequest({ table: e.table, type: e.kind, note: e.note, source: 'QR' })
      // The live alert in the corner announces this (components/LiveAlerts.tsx).
      return
    }
    if (e.type === 'feedback') {
      get().log('Feedback', `Table ${e.table} rated ${e.stars}★${e.comment ? ' · ' + e.comment : ''}`, 'Guest')
      return
    }
    if (e.type === 'reward') {
      // Points the guest spent (Game Zone or loyalty card): a discount line on the table's open bill (before GST).
      const o = s.orders.find((x) => x.status === 'open' && x.tableId === e.table)
      const amt = Math.max(0, Math.round(e.amount))
      const what = e.source === 'loyalty' ? 'Loyalty points' : 'Game Zone'
      get().log(`${what} reward`, `Table ${e.table} · ₹${amt} off for ${e.points} points · ${e.name || 'Guest'}${e.phone ? ' (+91 ' + e.phone + ')' : ''}`, 'Guest')
      if (!o || !amt) {
        get().addRequest({ table: e.table, type: 'Special', note: `${what}: ${e.name || 'Guest'} used ${e.points} points for ₹${amt} off. Take it off the bill.`, source: 'QR' })
        return
      }
      const sub = o.lines.reduce((a, l) => a + l.unitPrice * l.qty, 0)
      const off = Math.min(amt, Math.max(0, sub))
      const line: Line = { key: newId('l'), itemId: e.source === 'loyalty' ? 'loyalty' : 'gamezone', name: `${e.source === 'loyalty' ? 'Loyalty points' : 'Game Zone reward'} (${e.points} pts)`, addOns: [], unitPrice: -off, qty: 1, veg: true, sentQty: 1 }
      set({ orders: s.orders.map((x) => (x.id === o.id ? { ...x, lines: [...x.lines, line], phone: x.phone ?? e.phone } : x)) })
      get().refreshSync()
      get().toast({ title: `Table ${e.table}: ₹${off} ${what.toLowerCase()} discount`, body: `${e.name || 'The guest'} used ${e.points} points. It is on the bill.`, tone: 'success' })
      return
    }
    if (e.type === 'payment') {
      // Money confirmed by the restaurant's gateway (guest on the QR page, or another counter).
      const o = s.orders.find((x) => x.id === e.orderId) ?? (e.table ? s.orders.find((x) => x.status === 'open' && x.tableId === e.table) : undefined)
      const where = e.table ? `Table ${e.table}` : o ? `#${o.no}` : 'Bill'
      get().log('Online payment', `${where} · ₹${e.amount} · ${e.provider}${e.paymentId ? ' · ' + e.paymentId : ''}`, e.source === 'qr' ? 'Guest' : 'Counter')
      if (!o || o.status !== 'open') return
      const due = totals(o.lines, o.discountPct).total
      if (e.amount >= due) {
        get().settleOrder(o.id, 'Online')
        if (e.source === 'qr') get().toast({ title: `${where} paid online`, body: `₹${e.amount.toLocaleString('en-IN')} received from the guest's phone`, tone: 'success' })
      } else {
        get().toast({ title: `${where} paid ₹${e.amount} online`, body: `Bill is now ₹${due}. Collect the remaining ₹${due - e.amount} at the counter.`, tone: 'warn' })
      }
      return
    }
    if (e.type !== 'online' && e.type !== 'order') return
    // A new QR or online order: straight to the kitchen, or first to the Accept / Reject popup (components/IncomingOrders.tsx).
    if (s.incoming.some((x) => x.id === e.ref)) return
    if (e.type === 'online' && s.orders.some((o) => o.online?.channelOrderId === e.channelOrderId)) return
    if (e.type === 'order' && s.kots.some((k) => k.qrRef === e.ref)) return
    if (!needsConfirm(e)) {
      get().takeOrder(e)
      return
    }
    set({ incoming: [...pruneIncoming(s.incoming), { id: e.ref, kind: e.type === 'online' ? 'online' : 'qr', e, status: 'pending', at: Date.now() }] })
    get().log(e.type === 'online' ? 'Online order waiting' : 'QR order waiting', e.type === 'online' ? `${e.platformName} ${e.extId}` : `Table ${e.table}`, e.type === 'online' ? e.platformName : e.name || 'Guest')
  },

  takeOrder: (e) => {
    const s = get()
    if (e.type === 'online') {
      // Swiggy, Zomato and other platforms: a new order with KOTs, like any delivery order.
      if (s.orders.some((o) => o.online?.channelOrderId === e.channelOrderId)) return undefined
      const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '')
      const lines: Line[] = e.lines.slice(0, 100).map((q) => {
        const m = s.menu.find((x) => (q.itemId && x.id === q.itemId) || norm(x.name) === norm(q.name))
        return { key: newId('l'), itemId: m?.id ?? `ext_${norm(q.name).slice(0, 30)}`, name: m?.name ?? q.name, variant: m && q.variant ? q.variant : undefined, addOns: [], unitPrice: Math.max(0, Math.round(q.price)), qty: Math.max(1, Math.floor(q.qty)), veg: m?.veg ?? true, note: q.note?.slice(0, 120), sentQty: Math.max(1, Math.floor(q.qty)), ...(m?.soldBy && parseWeight(q.variant) ? { weight: parseWeight(q.variant) } : {}) }
      })
      if (!lines.length) return undefined
      const channel: Channel = e.channel === 'Swiggy' || e.channel === 'Zomato' || e.channel === 'Takeaway' ? e.channel : 'Delivery'
      let nextNo = s.nextNo
      const order: Order = {
        id: newId('o'), no: nextNo++, channel, guests: 1, lines, status: 'open', discountPct: 0, customer: e.name || e.platformName, phone: e.phone || undefined, createdAt: Date.now(), staff: e.platformName,
        online: { platform: e.platform, extId: e.extId, channelOrderId: e.channelOrderId, address: e.address, note: e.note, payment: e.payment, test: e.test }
      }
      const byStation = new Map<Station, Line[]>()
      for (const l of lines) {
        const m = s.menu.find((x) => x.id === l.itemId)
        const st = m ? stationFor(m.category) : 'Main'
        byStation.set(st, [...(byStation.get(st) ?? []), l])
      }
      let nextKot = s.nextKot
      const label = `${e.platformName} ${e.extId}`.slice(0, 40)
      const kots: Kot[] = [...oneKot(byStation, lines)].map(([station, ls]) => ({ id: newId('k'), no: nextKot++, orderId: order.id, label, channel, station, items: ls.map((l) => ({ name: l.name, qty: l.qty, note: l.note, veg: l.veg , station: stOf(l) })), status: 'new' as KotStatus, createdAt: Date.now() }))
      set({ orders: [...s.orders, order], kots: [...s.kots, ...kots], nextNo, nextKot })
      queueSync('online.order', { platform: e.platform, extId: e.extId, orderId: order.id })
      // Website orders are paid online before they arrive: close the bill as Online once it matches.
      if (e.paid && e.paid.amount >= totals(lines, 0).total) get().settleOrder(order.id, 'Online')
      get().refreshSync()
      get().log('Online order', `${e.platformName} ${e.extId} · ${lines.map((l) => `${l.qty}× ${l.name}`).join(', ')}`, e.platformName)
      return { orderId: order.id, kots }
    }
    // QR table order: added to the table's open bill, or a new one.
    if (s.kots.some((k) => k.qrRef === e.ref)) return undefined // already received
    const lines: Line[] = e.lines.flatMap((q) => {
      const m = s.menu.find((x) => x.id === q.itemId && x.available)
      if (!m || q.qty < 1 || q.qty > 50) return []
      const v = withWeightSizes(m).variants?.find((x) => x.name === q.variant)
      const w = m.soldBy && v ? parseWeight(v.name) : undefined
      return [{ key: newId('l'), itemId: m.id, name: m.name, variant: v?.name, addOns: [], unitPrice: v?.price ?? m.price, qty: Math.floor(q.qty), veg: m.veg, note: q.note?.slice(0, 120), sentQty: Math.floor(q.qty), ...(w ? { weight: w } : {}) }]
    })
    if (!lines.length) return undefined
    let orders = s.orders
    let order = orders.find((o) => o.status === 'open' && o.tableId === e.table)
    let nextNo = s.nextNo
    if (order) {
      order = { ...order, lines: [...order.lines, ...lines], phone: order.phone ?? e.phone, customer: order.customer ?? e.name }
      orders = orders.map((o) => (o.id === order!.id ? order! : o))
    } else {
      order = { id: newId('o'), no: nextNo++, channel: 'QR', tableId: e.table, guests: 2, lines, status: 'open', discountPct: 0, customer: e.name, phone: e.phone, createdAt: Date.now(), staff: 'QR order' }
      orders = [...orders, order]
    }
    const byStation = new Map<Station, Line[]>()
    for (const l of lines) {
      const st = stationFor(s.menu.find((m) => m.id === l.itemId)!.category)
      byStation.set(st, [...(byStation.get(st) ?? []), l])
    }
    let nextKot = s.nextKot
    const kots: Kot[] = [...oneKot(byStation, lines)].map(([station, ls]) => ({ id: newId('k'), no: nextKot++, orderId: order!.id, label: `Table ${e.table}`, channel: 'QR' as Channel, station, items: ls.map((l) => ({ name: l.name + (l.variant ? ` (${l.variant})` : ''), qty: l.qty, note: l.note, veg: l.veg , station: stOf(l) })), status: 'new' as KotStatus, createdAt: Date.now(), qrRef: e.ref }))
    set({ orders, kots: [...s.kots, ...kots], nextNo, nextKot, tables: s.tables.map((t) => (t.id === e.table && t.status !== 'occupied' ? { ...t, status: 'available' as TableStatus } : t)) })
    if (e.name || e.phone) {
      const exists = s.customers.find((c) => e.phone && c.phone.replace(/\D/g, '').endsWith(e.phone.replace(/\D/g, '').slice(-10)))
      if (!exists && e.phone) set({ customers: [...get().customers, { id: newId('c'), name: e.name || 'Guest', phone: e.phone, segment: 'New', orders: 1, spend: 0, points: 0, lastVisit: new Date().toISOString(), favourite: lines[0].name }] })
    }
    queueSync('qr.order', { ref: e.ref, table: e.table, orderId: order.id })
    get().refreshSync()
    get().log('QR order', `Table ${e.table} · ${lines.map((l) => `${l.qty}× ${l.name}`).join(', ')}`, e.name || 'Guest')
    // The live alert in the corner announces this (components/LiveAlerts.tsx).
    return { orderId: order!.id, kots }
  },

  acceptIncoming: (id) => {
    const s = get()
    const x = s.incoming.find((i) => i.id === id)
    if (!x || x.status !== 'pending') return undefined
    const by = currentStaff()?.name ?? 'Counter'
    // Marked first, so a second tap cannot send it to the kitchen twice.
    set({ incoming: s.incoming.map((i) => (i.id === id ? { ...i, status: 'accepted' as const, by, decidedAt: Date.now() } : i)) })
    const r = get().takeOrder(x.e)
    if (r) set({ incoming: get().incoming.map((i) => (i.id === id ? { ...i, orderId: r.orderId } : i)) })
    get().log('Order accepted', incomingLabel(x), by)
    return r
  },

  rejectIncoming: (id, reason) => {
    const s = get()
    const x = s.incoming.find((i) => i.id === id)
    if (!x || x.status !== 'pending') return
    const by = currentStaff()?.name ?? 'Counter'
    set({ incoming: s.incoming.map((i) => (i.id === id ? { ...i, status: 'rejected' as const, by, reason, decidedAt: Date.now() } : i)) })
    get().log('Order rejected', `${incomingLabel(x)}${reason ? ' · ' + reason : ''}`, by)
  }
}),
    {
      // Saved on this device so a refresh or power cut never loses bills, tables or KOTs.
      name: 'bitechez-pos',
      version: 2,
      storage: createJSONStorage(() => appStorage),
      // v1 had fixed categories and floors. Keep the ones the saved menu and tables use, so a real
      // restaurant does not suddenly get the sample categories.
      migrate: (old: any, v) => {
        if (v < 2 && old) {
          const used = new Set<string>((old.menu ?? []).map((m: MenuItem) => m.category))
          old.categories = seedCategories.filter((c) => used.has(c.id))
          const names: string[] = [...new Set<string>((old.tables ?? []).map((t: DiningTable) => t.floor))]
          old.floors = names.map((name, i) => ({ id: newId('fl'), name, sort: i + 1 }))
        }
        return old
      },
      partialize: (s) => ({
        outletId: s.outletId, staffId: s.staffId, menu: s.menu, categories: s.categories, floors: s.floors, favourites: s.favourites, tables: s.tables, orders: s.orders, kots: s.kots,
        draft: s.draft, held: s.held, customers: s.customers, requests: s.requests, printers: s.printers, shifts: s.shifts,
        nextNo: s.nextNo, nextKot: s.nextKot, storeOnline: s.storeOnline, terminalId: s.terminalId, billSeq: s.billSeq, audit: s.audit, incoming: s.incoming
      })
    }
  )
)

liveCats = usePos.getState().categories
const syncTaxItems = (menu: MenuItem[]) => {
  taxCfg.items.clear()
  for (const m of menu) if (m.gstRate !== undefined || m.hsn) taxCfg.items.set(m.id, { rate: m.gstRate, hsn: m.hsn })
}
syncTaxItems(usePos.getState().menu)
usePos.subscribe((s, p) => {
  liveCats = s.categories
  if (s.menu !== p.menu) syncTaxItems(s.menu)
})

// ---------- selectors ----------

export function tableState(tables: PosState['tables'], orders: Order[]) {
  return tables.map((t) => {
    const order = orders.find((o) => o.status === 'open' && o.tableId === t.id)
    const status: TableStatus = order ? 'occupied' : t.status === 'occupied' ? 'available' : t.status
    return { ...t, status, order }
  })
}

export const currentStaff = () => staff.find((s) => s.id === usePos.getState().staffId)!
