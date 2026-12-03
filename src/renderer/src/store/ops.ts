import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import { appStorage, queueSync } from '@/lib/platform'
import { newId } from './pos'
import { taxCfg } from '@/lib/taxRates'

// Back-office data for the More tools pages: inventory, purchasing, attendance, cash drawer,
// settings, WhatsApp automations, campaigns, gift cards and coupons. Saved on the device
// (encrypted SQLite on desktop) exactly like the billing data.

export type Unit = 'kg' | 'g' | 'L' | 'ml' | 'pcs'

export interface RawMaterial {
  id: string; name: string; unit: Unit; stock: number; min: number; cost: number; supplierId?: string
  /** Group shown as a filter on the Stock tab (Dairy, Vegetables, Masala…). */
  category?: string
  /** Order-up-to level: reorders suggest enough to get back to this. */
  par?: number
  /** Use-by date of the stock on hand (YYYY-MM-DD). */
  expiry?: string
  /** 'prep' = made in the kitchen from other materials (gravy, dough, sugar syrup). */
  kind?: 'raw' | 'prep'
}
export interface RecipeLine { rmId: string; qty: number }
/** Extra recipe details for a dish. For an item sold by weight the recipe is for 1 kg (or 1 L). */
export interface RecipeMeta { wastePct?: number; method?: string; targetPct?: number }
/** How a prepared material is made: one batch uses `lines` and gives `yield` of the material. */
export interface PrepRecipe { yield: number; lines: RecipeLine[] }
export interface StockMove { id: string; rmId: string; qty: number; reason: 'sale' | 'purchase' | 'wastage' | 'adjustment' | 'production' | 'count'; note?: string; ref?: string; at: number; by: string }
export interface Supplier { id: string; name: string; phone: string; category: string; gstin?: string; balance: number }
export interface PoLine { rmId: string; qty: number; rate: number }
export interface PurchaseOrder { id: string; no: number; supplierId: string; lines: PoLine[]; status: 'draft' | 'ordered' | 'received'; at: number; receivedAt?: number }
export interface Attendance { id: string; staffId: string; date: string; in: number; out?: number; /** Who added or corrected this punch by hand. */ editedBy?: string }
/** A day's attendance status set by hand. P present, A absent, H half day, L paid leave, U unpaid leave, WO week off, HO holiday. */
export type DayStatus = 'P' | 'A' | 'H' | 'L' | 'U' | 'WO' | 'HO'
export interface DayMark { id: string; staffId: string; date: string; status: DayStatus; note?: string; by: string; at: number }
export interface PayEntry { id: string; staffId: string; date: string; kind: 'advance' | 'bonus' | 'deduction'; amount: number; note?: string; by: string; at: number }
export interface Payslip {
  id: string; staffId: string; month: string
  days: { present: number; half: number; leave: number; unpaid: number; absent: number; off: number; payable: number; inMonth: number }
  hours: number; otHours: number; late: number
  base: number; ot: number; bonus: number; deductions: number; advances: number; net: number
  paidAt: number; mode: 'Cash' | 'UPI' | 'Bank'; ref?: string; by: string
}
export interface Holiday { id: string; date: string; name: string }
export interface HrPolicy {
  /** Ask everyone to pick themselves and enter a PIN each time the app opens. */
  lockOnOpen: boolean
  /** The first unlock of the day clocks the person in. */
  clockOnUnlock: boolean
  /** Minutes after shift start before a punch counts as late. */
  lateGraceMins: number
  /** Hours for a full day; at least half of that is a half day. */
  fullDayHours: number
  /** Salary days in a month: 0 = calendar days, otherwise a fixed number (e.g. 26 or 30). */
  monthDays: number
}
export interface DrawerEvent { id: string; at: number; kind: 'open' | 'cash sale' | 'payout' | 'float' | 'no sale'; amount: number; by: string; note?: string }
export interface Automation { id: string; name: string; trigger: string; type: 'Utility' | 'Marketing'; template: string; enabled: boolean; sent: number }
export interface WaMessage { id: string; to: string; name: string; automation: string; text: string; at: number; status: 'queued' | 'scheduled' | 'sent'; sendAt?: number }
export interface Campaign { id: string; name: string; segment: string; template: string; at: number; recipients: number; status: 'draft' | 'queued' }
export interface GiftCard { id: string; code: string; kind: 'Gift card' | 'Wallet'; holder: string; phone: string; initial: number; balance: number; expires: string; active: boolean }
export interface Coupon {
  id: string; code: string; kind: 'percent' | 'flat'; value: number; minBill: number; validTill: string; uses: number; active: boolean
  /** 'HH:MM-HH:MM': the coupon only works in this window each day. */
  happyHour?: string
  /** Most a percent coupon can take off one bill (₹). */
  maxOff?: number
  /** Stops working after this many bills. */
  maxUses?: number
  /** First day it works (YYYY-MM-DD). */
  validFrom?: string
  /** Shown to the cashier in the POS list, e.g. "Weekday lunch offer". */
  note?: string
}

/** Whether a coupon can go on a bill of this size right now, and why not. */
export function couponCheck(c: Coupon, subtotal: number, at = new Date()): { ok: boolean; why?: string } {
  const today = localDay(at)
  if (!c.active) return { ok: false, why: 'Turned off' }
  if (c.validTill && c.validTill < today) return { ok: false, why: 'Expired' }
  if (c.validFrom && c.validFrom > today) return { ok: false, why: `Starts ${new Date(c.validFrom).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` }
  if (c.maxUses && c.uses >= c.maxUses) return { ok: false, why: 'Used up' }
  if (c.happyHour) {
    const [a, b] = c.happyHour.split('-').map((x) => x.trim())
    const hm = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`
    if (a && b && !(a <= b ? hm >= a && hm < b : hm >= a || hm < b)) return { ok: false, why: `Only ${a} to ${b}` }
  }
  if (subtotal < (c.minBill || 0)) return { ok: false, why: `Bill must be ₹${c.minBill}+ (add ₹${Math.ceil(c.minBill - subtotal)})` }
  return { ok: true }
}
/** Rupees a coupon takes off a bill of this size. */
export function couponOff(c: Pick<Coupon, 'kind' | 'value' | 'maxOff'>, subtotal: number) {
  const raw = c.kind === 'flat' ? c.value : (subtotal * c.value) / 100
  return Math.max(0, Math.min(subtotal, c.kind === 'percent' && c.maxOff ? Math.min(raw, c.maxOff) : raw))
}

/** Inventory alert rules for the outlet. */
export interface InventorySettings {
  /** Days before the use-by date that a material shows as expiring. */
  expiryDays: number
  /** Warn when stock lasts fewer than this many days at the last 7 days' usage. */
  coverDays: number
  /** Show dishes as sold out in the POS when an ingredient cannot make one more plate. */
  blockWhenOut: boolean
}
export const inventoryDefaults: InventorySettings = { expiryDays: 3, coverDays: 2, blockWhenOut: false }

export interface OutletSettings {
  name: string; address: string; phone: string; gstin: string; fssai: string; billFooter: string
  gstRate: number; serviceCharge: number; roundOff: boolean; autoPrintKot: boolean; autoAcceptOnline: boolean; qrOrdering: boolean
  /** QR orders wait for Accept / Reject before going to the kitchen (on unless turned off). */
  confirmQr?: boolean
  /** Link guests open to leave a Google review (from Google Business Profile › Ask for reviews). */
  googleReviewUrl?: string
  /** Game Zone on the guest QR page: points per ₹1 of discount and the limits. */
  gameZone?: GameZoneSettings
  loyalty?: LoyaltySettings
  inventory?: InventorySettings
}
export interface GameZoneSettings { on: boolean; pointsPerRupee: number; maxEarnPerOrder: number; maxRedeemPerBill: number; minRedeem: number }
export const gameZoneDefaults: GameZoneSettings = { on: true, pointsPerRupee: 10, maxEarnPerOrder: 150, maxRedeemPerBill: 100, minRedeem: 100 }
/** Stamp card and points rules. Bills with a guest's mobile number earn them when paid; staff can also give and take. */
export interface LoyaltySettings { on: boolean; rupeesPerPoint: number; stampMin: number; stampsForGift: number; gift: string; welcome: number; autoStamp: boolean; autoPoints: boolean; redeem: { points: number; value: number }[]; referral?: ReferralSettings }
/** Refer a friend: the friend's first order gets money off, the referrer earns points once it is paid. */
export interface ReferralSettings { on: boolean; friendOff: number; referrerPoints: number; minBill: number; perReferrerMonth: number; perIpDay: number; campaign: string; endsAt: string | null }
export const referralDefaults: ReferralSettings = { on: true, friendOff: 50, referrerPoints: 100, minBill: 199, perReferrerMonth: 10, perIpDay: 3, campaign: 'Refer a friend', endsAt: null }
export const loyaltyDefaults: LoyaltySettings = { on: true, rupeesPerPoint: 10, stampMin: 200, stampsForGift: 5, gift: 'Free dessert of your choice', welcome: 50, autoStamp: true, autoPoints: true, redeem: [{ points: 100, value: 25 }, { points: 200, value: 60 }, { points: 500, value: 175 }] }
export interface Prefs { sound: boolean; language: 'English' | 'हिन्दी'; compact: boolean; autoLockMins: number; reduceMotion: boolean }
export interface Integration { id: string; name: string; desc: string; enabled: boolean; needs: string; config?: string }

const day = 86400000
const now = Date.now()
/** Local calendar date (YYYY-MM-DD), so a punch at 1 AM in India lands on the right day. */
export const localDay = (t: number | Date = Date.now()) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const today = () => localDay()

const rm: RawMaterial[] = [
  { id: 'rm1', name: 'Paneer', unit: 'kg', stock: 8.5, min: 5, cost: 380, supplierId: 'sp1' },
  { id: 'rm2', name: 'Chicken (boneless)', unit: 'kg', stock: 14, min: 8, cost: 260, supplierId: 'sp2' },
  { id: 'rm3', name: 'Mutton', unit: 'kg', stock: 3.2, min: 4, cost: 720, supplierId: 'sp2' },
  { id: 'rm4', name: 'Basmati rice', unit: 'kg', stock: 40, min: 15, cost: 110, supplierId: 'sp3' },
  { id: 'rm5', name: 'Maida (flour)', unit: 'kg', stock: 25, min: 10, cost: 38, supplierId: 'sp3' },
  { id: 'rm6', name: 'Butter', unit: 'kg', stock: 6, min: 4, cost: 520, supplierId: 'sp1' },
  { id: 'rm7', name: 'Fresh cream', unit: 'L', stock: 4, min: 3, cost: 240, supplierId: 'sp1' },
  { id: 'rm8', name: 'Tomato', unit: 'kg', stock: 18, min: 10, cost: 32, supplierId: 'sp4' },
  { id: 'rm9', name: 'Onion', unit: 'kg', stock: 22, min: 10, cost: 28, supplierId: 'sp4' },
  { id: 'rm10', name: 'Whole urad dal', unit: 'kg', stock: 9, min: 5, cost: 140, supplierId: 'sp3' },
  { id: 'rm11', name: 'Milk', unit: 'L', stock: 12, min: 10, cost: 62, supplierId: 'sp1' },
  { id: 'rm12', name: 'Mango pulp', unit: 'L', stock: 2.5, min: 3, cost: 180, supplierId: 'sp3' },
  { id: 'rm13', name: 'Fish (basa)', unit: 'kg', stock: 5, min: 3, cost: 340, supplierId: 'sp2' },
  { id: 'rm14', name: 'Lemon', unit: 'pcs', stock: 120, min: 50, cost: 4, supplierId: 'sp4' },
  { id: 'rm15', name: 'Coffee decoction', unit: 'L', stock: 3, min: 2, cost: 600, supplierId: 'sp3' },
  { id: 'rm16', name: 'Sweet corn', unit: 'kg', stock: 7, min: 4, cost: 90, supplierId: 'sp4' }
]

// grams/ml converted to the material's unit (kg / L)
const recipes: Record<string, RecipeLine[]> = {
  m1: [{ rmId: 'rm1', qty: 0.2 }, { rmId: 'rm9', qty: 0.05 }, { rmId: 'rm14', qty: 1 }],
  m2: [{ rmId: 'rm2', qty: 0.22 }, { rmId: 'rm9', qty: 0.04 }],
  m3: [{ rmId: 'rm16', qty: 0.18 }, { rmId: 'rm5', qty: 0.03 }],
  m5: [{ rmId: 'rm13', qty: 0.22 }, { rmId: 'rm14', qty: 1 }],
  m6: [{ rmId: 'rm2', qty: 0.25 }, { rmId: 'rm6', qty: 0.04 }, { rmId: 'rm7', qty: 0.05 }, { rmId: 'rm8', qty: 0.15 }],
  m7: [{ rmId: 'rm1', qty: 0.2 }, { rmId: 'rm6', qty: 0.03 }, { rmId: 'rm7', qty: 0.04 }, { rmId: 'rm8', qty: 0.15 }],
  m8: [{ rmId: 'rm10', qty: 0.12 }, { rmId: 'rm6', qty: 0.03 }, { rmId: 'rm7', qty: 0.03 }],
  m9: [{ rmId: 'rm1', qty: 0.18 }, { rmId: 'rm8', qty: 0.1 }, { rmId: 'rm9', qty: 0.08 }],
  m10: [{ rmId: 'rm3', qty: 0.25 }, { rmId: 'rm9', qty: 0.1 }],
  m11: [{ rmId: 'rm5', qty: 0.09 }, { rmId: 'rm6', qty: 0.01 }],
  m12: [{ rmId: 'rm5', qty: 0.09 }, { rmId: 'rm6', qty: 0.01 }],
  m13: [{ rmId: 'rm5', qty: 0.1 }, { rmId: 'rm6', qty: 0.015 }],
  m14: [{ rmId: 'rm5', qty: 0.12 }, { rmId: 'rm9', qty: 0.03 }],
  m15: [{ rmId: 'rm4', qty: 0.2 }, { rmId: 'rm2', qty: 0.2 }, { rmId: 'rm9', qty: 0.08 }],
  m16: [{ rmId: 'rm4', qty: 0.2 }, { rmId: 'rm9', qty: 0.06 }],
  m17: [{ rmId: 'rm4', qty: 0.15 }],
  m18: [{ rmId: 'rm14', qty: 2 }],
  m19: [{ rmId: 'rm15', qty: 0.06 }, { rmId: 'rm11', qty: 0.15 }],
  m20: [{ rmId: 'rm12', qty: 0.1 }, { rmId: 'rm11', qty: 0.2 }],
  m21: [{ rmId: 'rm11', qty: 0.12 }],
  m22: [{ rmId: 'rm11', qty: 0.15 }, { rmId: 'rm5', qty: 0.02 }],
  m23: [{ rmId: 'rm11', qty: 0.2 }],
  m24: [{ rmId: 'rm5', qty: 0.06 }, { rmId: 'rm6', qty: 0.03 }]
}

const automations: Automation[] = [
  { id: 'a1', name: 'Digital bill (PDF)', trigger: 'Bill settled', type: 'Utility', template: 'Hi {name}, thanks for dining at BiteChez! Your bill {bill} for ₹{amount} is attached.', enabled: true, sent: 0 },
  { id: 'a2', name: 'Order confirmation & status', trigger: 'QR / website order placed or ready', type: 'Utility', template: 'Hi {name}, your order at Table {table} is {status}.', enabled: true, sent: 0 },
  { id: 'a3', name: 'Feedback request', trigger: '1 hour after bill', type: 'Utility', template: 'Hi {name}, how was your meal today? Reply 1-5 ⭐', enabled: true, sent: 0 },
  { id: 'a4', name: 'Daily sales report to owner', trigger: 'Shift / day close', type: 'Utility', template: 'BiteChez day close: sales ₹{amount}, {orders} orders.', enabled: true, sent: 0 },
  { id: 'a5', name: 'Low-stock alert', trigger: 'Raw material below minimum', type: 'Utility', template: '⚠️ Low stock: {item} is at {stock} (min {min}).', enabled: true, sent: 0 },
  { id: 'a6', name: 'Birthday offer', trigger: 'Customer birthday', type: 'Marketing', template: 'Happy birthday {name}! 🎂 Enjoy a free dessert at BiteChez this week.', enabled: true, sent: 0 },
  { id: 'a7', name: 'Win-back offer', trigger: '30 days inactive', type: 'Marketing', template: 'We miss you, {name}! Here is 20% off your next visit: code COMEBACK20', enabled: false, sent: 0 },
  { id: 'a8', name: 'Table booking confirmation', trigger: 'Table reserved', type: 'Utility', template: 'Your table {table} at BiteChez is booked for {time}.', enabled: true, sent: 0 }
]

interface OpsState {
  rawMaterials: RawMaterial[]
  recipes: Record<string, RecipeLine[]>
  recipeMeta: Record<string, RecipeMeta>
  preps: Record<string, PrepRecipe>
  moves: StockMove[]
  suppliers: Supplier[]
  pos: PurchaseOrder[]
  attendance: Attendance[]
  dayMarks: DayMark[]
  ledger: PayEntry[]
  payslips: Payslip[]
  holidays: Holiday[]
  hrPolicy: HrPolicy
  drawer: DrawerEvent[]
  outlet: OutletSettings
  prefs: Prefs
  integrations: Integration[]
  automations: Automation[]
  messages: WaMessage[]
  campaigns: Campaign[]
  giftCards: GiftCard[]
  coupons: Coupon[]
  nextPo: number

  move: (rmId: string, qty: number, reason: StockMove['reason'], by: string, note?: string, ref?: string) => void
  upsertRm: (r: RawMaterial) => void
  setRecipe: (itemId: string, lines: RecipeLine[]) => void
  setRecipeMeta: (itemId: string, meta: RecipeMeta) => void
  setPrep: (rmId: string, p: PrepRecipe | null) => void
  /** Makes batches of a prepared material: uses its ingredients and adds the yield. */
  produce: (rmId: string, batches: number, by: string) => boolean
  /** Saves a physical stock count: each difference goes in the ledger. Returns the value of the difference. */
  saveCount: (counts: Record<string, number>, by: string, note?: string) => number
  removeRm: (id: string) => void
  /** Counts one more use of a coupon (when a bill with it is paid). */
  useCoupon: (id: string) => void
  removeCoupon: (id: string) => void
  upsertSupplier: (s: Supplier) => void
  createPo: (supplierId: string, lines: PoLine[]) => void
  setPoStatus: (id: string, status: PurchaseOrder['status'], by: string) => void
  clockIn: (staffId: string) => void
  clockOut: (staffId: string) => void
  upsertPunch: (a: Attendance) => void
  removePunch: (id: string) => void
  markDay: (staffId: string, date: string, status: DayStatus | null, by: string, note?: string) => void
  addPayEntry: (e: Omit<PayEntry, 'id' | 'at'>) => void
  removePayEntry: (id: string) => void
  savePayslip: (p: Payslip) => void
  removePayslip: (id: string) => void
  setHolidays: (h: Holiday[]) => void
  setHrPolicy: (p: Partial<HrPolicy>) => void
  drawerEvent: (e: Omit<DrawerEvent, 'id' | 'at'>) => void
  setOutlet: (p: Partial<OutletSettings>) => void
  setPrefs: (p: Partial<Prefs>) => void
  toggleIntegration: (id: string) => void
  setIntegration: (id: string, p: Partial<Integration>) => void
  importData: (d: Partial<OpsState>) => void
  toggleAutomation: (id: string) => void
  setTemplate: (id: string, t: string) => void
  queueMessage: (m: Omit<WaMessage, 'id' | 'at' | 'status'> & { status?: WaMessage['status']; sendAt?: number }) => void
  addCampaign: (c: Omit<Campaign, 'id' | 'at' | 'status'>) => void
  issueCard: (g: Omit<GiftCard, 'id' | 'code' | 'balance' | 'active'>) => void
  redeemCard: (id: string, amount: number) => boolean
  topUpCard: (id: string, amount: number) => void
  upsertCoupon: (c: Coupon) => void
}

const fill = (tpl: string, v: Record<string, string | number>) => tpl.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''))
export { fill as fillTemplate }

export const useOps = create<OpsState>()(
  persist(
    (set, get) => ({
      rawMaterials: rm,
      recipes,
      recipeMeta: {},
      preps: {},
      moves: rm.map((r, i) => ({ id: `mv${i}`, rmId: r.id, qty: r.stock, reason: 'purchase' as const, note: 'Opening stock', at: now - 3 * day, by: 'Priya Nair' })),
      suppliers: [
        { id: 'sp1', name: 'Amul Dairy Distributors', phone: '+91 98110 22334', category: 'Dairy', gstin: '07AAACA1234B1Z2', balance: 12400 },
        { id: 'sp2', name: 'FreshCut Meats', phone: '+91 98990 11223', category: 'Meat & seafood', gstin: '07AAFCF5678K1Z9', balance: 28650 },
        { id: 'sp3', name: 'Sharma Grains & Grocers', phone: '+91 98111 44556', category: 'Dry goods', balance: 6200 },
        { id: 'sp4', name: 'Azadpur Veg Mandi Supply', phone: '+91 97170 66778', category: 'Vegetables', balance: 3150 }
      ],
      pos: [
        { id: 'po1', no: 101, supplierId: 'sp2', lines: [{ rmId: 'rm2', qty: 10, rate: 255 }, { rmId: 'rm3', qty: 5, rate: 710 }], status: 'ordered', at: now - 0.3 * day },
        { id: 'po2', no: 100, supplierId: 'sp1', lines: [{ rmId: 'rm1', qty: 6, rate: 375 }, { rmId: 'rm7', qty: 4, rate: 235 }], status: 'received', at: now - 2 * day, receivedAt: now - 1.8 * day }
      ],
      attendance: [
        { id: 'at1', staffId: 's3', date: today(), in: now - 5.5 * 3600000 },
        { id: 'at2', staffId: 's4', date: today(), in: now - 6 * 3600000 },
        { id: 'at3', staffId: 's5', date: today(), in: now - 7 * 3600000 },
        { id: 'at4', staffId: 's2', date: today(), in: now - 3 * 3600000 }
      ],
      drawer: [
        { id: 'd1', at: now - 5.5 * 3600000, kind: 'float', amount: 5000, by: 'Aman Verma', note: 'Opening float' },
        { id: 'd2', at: now - 2 * 3600000, kind: 'payout', amount: 800, by: 'Aman Verma', note: 'Vegetable vendor' }
      ],
      outlet: { name: 'BiteChez', address: 'Block N, Connaught Place, New Delhi 110001', phone: '+91 11 4000 1234', gstin: '07ABCDE1234F1Z5', fssai: '13324999000123', billFooter: 'Thank you, visit again!', gstRate: 5, serviceCharge: 0, roundOff: true, autoPrintKot: true, autoAcceptOnline: true, qrOrdering: true },
      dayMarks: [],
      ledger: [],
      payslips: [],
      holidays: [],
      hrPolicy: { lockOnOpen: true, clockOnUnlock: false, lateGraceMins: 15, fullDayHours: 8, monthDays: 0 },
      prefs: { sound: true, language: 'English', compact: false, autoLockMins: 5, reduceMotion: false },
      integrations: [
        { id: 'swiggy', name: 'Swiggy', desc: 'Orders, menu and stock sync via UrbanPiper', enabled: false, needs: 'UrbanPiper store ID' },
        { id: 'zomato', name: 'Zomato', desc: 'Orders, menu and stock sync via UrbanPiper', enabled: false, needs: 'UrbanPiper store ID' },
        { id: 'ondc', name: 'ONDC', desc: 'Seller app through a network participant', enabled: false, needs: 'Seller NP credentials' },
        { id: 'whatsapp', name: 'WhatsApp Business', desc: 'Bills, order updates, campaigns', enabled: false, needs: 'Cloud API phone number ID + token' },
        { id: 'cashfree', name: 'Cashfree UPI', desc: 'Dynamic UPI QR, auto-mark paid', enabled: false, needs: 'App ID + secret key' },
        { id: 'pinelabs', name: 'Pine Labs EDC', desc: 'Push amount to card machine', enabled: false, needs: 'Terminal ID' },
        { id: 'tally', name: 'Tally', desc: 'Daily sales & purchase vouchers export', enabled: false, needs: 'Company name' },
        { id: 'gbp', name: 'Google Business Profile', desc: 'Menu and review sync', enabled: false, needs: 'Google sign-in' }
      ],
      automations,
      messages: [],
      campaigns: [],
      giftCards: [
        { id: 'g1', code: 'BTZ-4K7Q-92MX', kind: 'Gift card', holder: 'Ananya Iyer', phone: '+91 98173 45913', initial: 2000, balance: 1240, expires: new Date(now + 200 * day).toISOString().slice(0, 10), active: true },
        { id: 'g2', code: 'BTZ-WL-8831', kind: 'Wallet', holder: 'Arjun Mehta', phone: '+91 98432 11890', initial: 5000, balance: 3610, expires: new Date(now + 340 * day).toISOString().slice(0, 10), active: true }
      ],
      coupons: [
        { id: 'cp1', code: 'WELCOME10', kind: 'percent', value: 10, minBill: 500, validTill: new Date(now + 60 * day).toISOString().slice(0, 10), uses: 42, active: true },
        { id: 'cp2', code: 'HAPPYHOUR', kind: 'percent', value: 15, minBill: 0, validTill: new Date(now + 90 * day).toISOString().slice(0, 10), uses: 118, active: true, happyHour: '16:00-19:00' },
        { id: 'cp3', code: 'FLAT100', kind: 'flat', value: 100, minBill: 999, validTill: new Date(now + 30 * day).toISOString().slice(0, 10), uses: 17, active: false }
      ],
      nextPo: 102,

      move: (rmId, qty, reason, by, note, ref) => {
        set((s) => ({
          rawMaterials: s.rawMaterials.map((r) => (r.id === rmId ? { ...r, stock: Math.round((r.stock + qty) * 1000) / 1000 } : r)),
          moves: [...s.moves, { id: newId('mv'), rmId, qty, reason, by, note, ref, at: Date.now() }].slice(-3000)
        }))
        queueSync('stock.move', { rmId, qty, reason, ref })
      },
      upsertRm: (r) => set((s) => ({ rawMaterials: s.rawMaterials.some((x) => x.id === r.id) ? s.rawMaterials.map((x) => (x.id === r.id ? r : x)) : [...s.rawMaterials, r] })),
      setRecipe: (itemId, lines) => set((s) => ({ recipes: { ...s.recipes, [itemId]: lines } })),
      setRecipeMeta: (itemId, meta) => set((s) => ({ recipeMeta: { ...s.recipeMeta, [itemId]: meta } })),
      setPrep: (rmId, p) =>
        set((s) => {
          const preps = { ...s.preps }
          if (p) preps[rmId] = p
          else delete preps[rmId]
          return { preps }
        }),
      produce: (rmId, batches, by) => {
        const s = get()
        const p = s.preps[rmId]
        const r = s.rawMaterials.find((x) => x.id === rmId)
        if (!p || !r || batches <= 0 || !p.lines.length) return false
        const ref = newId('prod')
        for (const l of p.lines) get().move(l.rmId, -Math.round(l.qty * batches * 1000) / 1000, 'production', by, `Made ${Math.round(p.yield * batches * 1000) / 1000} ${r.unit} ${r.name}`, ref)
        get().move(rmId, Math.round(p.yield * batches * 1000) / 1000, 'production', by, `${batches} batch${batches === 1 ? '' : 'es'}`, ref)
        const cost = Math.round(matCost(rmId, get().rawMaterials, get().preps) * 100) / 100
        if (cost > 0) set((st) => ({ rawMaterials: st.rawMaterials.map((x) => (x.id === rmId ? { ...x, cost } : x)) }))
        return true
      },
      saveCount: (counts, by, note) => {
        let value = 0
        const ref = newId('cnt')
        for (const [id, counted] of Object.entries(counts)) {
          const r = get().rawMaterials.find((x) => x.id === id)
          if (!r || !Number.isFinite(counted)) continue
          const diff = Math.round((counted - r.stock) * 1000) / 1000
          if (!diff) continue
          value += diff * r.cost
          get().move(id, diff, 'count', by, note || 'Stock count', ref)
        }
        return Math.round(value)
      },
      removeRm: (id) =>
        set((s) => ({
          rawMaterials: s.rawMaterials.filter((x) => x.id !== id),
          recipes: Object.fromEntries(Object.entries(s.recipes).map(([k, ls]) => [k, ls.filter((l) => l.rmId !== id)])),
          preps: Object.fromEntries(Object.entries(s.preps).filter(([k]) => k !== id).map(([k, p]) => [k, { ...p, lines: p.lines.filter((l) => l.rmId !== id) }]))
        })),
      useCoupon: (id) => set((s) => ({ coupons: s.coupons.map((c) => (c.id === id ? { ...c, uses: c.uses + 1 } : c)) })),
      removeCoupon: (id) => set((s) => ({ coupons: s.coupons.filter((c) => c.id !== id) })),
      upsertSupplier: (sp) => set((s) => ({ suppliers: s.suppliers.some((x) => x.id === sp.id) ? s.suppliers.map((x) => (x.id === sp.id ? sp : x)) : [...s.suppliers, sp] })),
      createPo: (supplierId, lines) => {
        set((s) => ({ pos: [{ id: newId('po'), no: s.nextPo, supplierId, lines, status: 'ordered', at: Date.now() }, ...s.pos], nextPo: s.nextPo + 1 }))
        queueSync('po.create', { supplierId, lines })
      },
      setPoStatus: (id, status, by) => {
        const po = get().pos.find((p) => p.id === id)
        if (!po || po.status === status) return
        set((s) => ({ pos: s.pos.map((p) => (p.id === id ? { ...p, status, receivedAt: status === 'received' ? Date.now() : p.receivedAt } : p)) }))
        if (status === 'received') {
          for (const l of po.lines) {
            // Cost per unit becomes the weighted average of the stock on hand and this delivery.
            const r = get().rawMaterials.find((x) => x.id === l.rmId)
            if (r && l.qty > 0 && l.rate > 0) {
              const have = Math.max(0, r.stock)
              const cost = Math.round(((have * r.cost + l.qty * l.rate) / (have + l.qty)) * 100) / 100
              set((st) => ({ rawMaterials: st.rawMaterials.map((x) => (x.id === r.id ? { ...x, cost } : x)) }))
            }
            get().move(l.rmId, l.qty, 'purchase', by, `PO #${po.no}`, po.id)
          }
          const total = po.lines.reduce((a, l) => a + l.qty * l.rate, 0)
          set((s) => ({ suppliers: s.suppliers.map((x) => (x.id === po.supplierId ? { ...x, balance: x.balance + total } : x)) }))
        }
      },
      clockIn: (staffId) => set((s) => (s.attendance.some((a) => a.staffId === staffId && !a.out) ? s : { attendance: [...s.attendance, { id: newId('at'), staffId, date: today(), in: Date.now() }].slice(-20000) })),
      upsertPunch: (a) => set((s) => ({ attendance: s.attendance.some((x) => x.id === a.id) ? s.attendance.map((x) => (x.id === a.id ? a : x)) : [...s.attendance, a] })),
      removePunch: (id) => set((s) => ({ attendance: s.attendance.filter((x) => x.id !== id) })),
      markDay: (staffId, date, status, by, note) =>
        set((s) => {
          const id = `${staffId}_${date}`
          const rest = s.dayMarks.filter((x) => x.id !== id)
          return { dayMarks: status ? [...rest, { id, staffId, date, status, note, by, at: Date.now() }] : rest }
        }),
      addPayEntry: (e) => set((s) => ({ ledger: [{ ...e, id: newId('pe'), at: Date.now() }, ...s.ledger] })),
      removePayEntry: (id) => set((s) => ({ ledger: s.ledger.filter((x) => x.id !== id) })),
      savePayslip: (p) => set((s) => ({ payslips: [p, ...s.payslips.filter((x) => x.id !== p.id)] })),
      removePayslip: (id) => set((s) => ({ payslips: s.payslips.filter((x) => x.id !== id) })),
      setHolidays: (holidays) => set({ holidays }),
      setHrPolicy: (p) => set((s) => ({ hrPolicy: { ...s.hrPolicy, ...p } })),
      clockOut: (staffId) => set((s) => ({ attendance: s.attendance.map((a) => (a.staffId === staffId && !a.out ? { ...a, out: Date.now() } : a)) })),
      drawerEvent: (e) => set((s) => ({ drawer: [...s.drawer, { ...e, id: newId('d'), at: Date.now() }].slice(-2000) })),
      setOutlet: (p) => set((s) => ({ outlet: { ...s.outlet, ...p } })),
      setPrefs: (p) => set((s) => ({ prefs: { ...s.prefs, ...p } })),
      toggleIntegration: (id) => set((s) => ({ integrations: s.integrations.map((i) => (i.id === id ? { ...i, enabled: !i.enabled } : i)) })),
      setIntegration: (id, p) => set((s) => ({ integrations: s.integrations.map((i) => (i.id === id ? { ...i, ...p } : i)) })),
      importData: (d) => set(d),
      toggleAutomation: (id) => set((s) => ({ automations: s.automations.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a)) })),
      setTemplate: (id, template) => set((s) => ({ automations: s.automations.map((a) => (a.id === id ? { ...a, template } : a)) })),
      queueMessage: (m) => {
        set((s) => ({
          messages: [{ ...m, id: newId('wa'), at: Date.now(), status: m.status ?? 'queued' }, ...s.messages].slice(0, 1000),
          automations: s.automations.map((a) => (a.name === m.automation ? { ...a, sent: a.sent + 1 } : a))
        }))
        queueSync('whatsapp.queue', { to: m.to, automation: m.automation })
      },
      addCampaign: (c) => set((s) => ({ campaigns: [{ ...c, id: newId('cmp'), at: Date.now(), status: 'queued' }, ...s.campaigns] })),
      issueCard: (g) => {
        const code = `BTZ-${Math.random().toString(36).slice(2, 6).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
        set((s) => ({ giftCards: [{ ...g, id: newId('g'), code, balance: g.initial, active: true }, ...s.giftCards] }))
      },
      redeemCard: (id, amount) => {
        const g = get().giftCards.find((x) => x.id === id)
        if (!g || !g.active || amount <= 0 || amount > g.balance) return false
        set((s) => ({ giftCards: s.giftCards.map((x) => (x.id === id ? { ...x, balance: x.balance - amount } : x)) }))
        return true
      },
      topUpCard: (id, amount) => set((s) => ({ giftCards: s.giftCards.map((x) => (x.id === id ? { ...x, balance: x.balance + amount, initial: x.initial + amount } : x)) })),
      upsertCoupon: (c) => set((s) => ({ coupons: s.coupons.some((x) => x.id === c.id) ? s.coupons.map((x) => (x.id === c.id ? c : x)) : [c, ...s.coupons] }))
    }),
    {
      name: 'bitechez-ops',
      version: 1,
      storage: createJSONStorage(() => appStorage),
      // Older saves don't have the HR lists yet.
      merge: (saved, cur) => {
        const s = (saved ?? {}) as Partial<OpsState>
        return { ...cur, ...s, hrPolicy: { ...cur.hrPolicy, ...(s.hrPolicy ?? {}) }, dayMarks: s.dayMarks ?? [], ledger: s.ledger ?? [], payslips: s.payslips ?? [], holidays: s.holidays ?? [], recipeMeta: s.recipeMeta ?? {}, preps: s.preps ?? {} }
      }
    }
  )
)

// Bill totals use the outlet's GST rate.
taxCfg.defaultRate = useOps.getState().outlet.gstRate ?? 5
useOps.subscribe((s) => (taxCfg.defaultRate = s.outlet.gstRate ?? 5))

/** Cost of one unit of a material. A prepared material with a recipe costs what its ingredients cost per unit made. */
export function matCost(rmId: string, mats = useOps.getState().rawMaterials, preps = useOps.getState().preps, depth = 0): number {
  const r = mats.find((m) => m.id === rmId)
  const p = preps?.[rmId]
  if (p && p.lines.length && p.yield > 0 && depth < 4) return p.lines.reduce((a, l) => a + l.qty * matCost(l.rmId, mats, preps, depth + 1), 0) / p.yield
  return r?.cost ?? 0
}

/** Cost of one plate of a menu item from its recipe, with its prep wastage. For an item sold by weight: the cost of 1 kg (or 1 L). */
export function plateCost(itemId: string, recipesMap = useOps.getState().recipes, mats = useOps.getState().rawMaterials, preps = useOps.getState().preps, meta = useOps.getState().recipeMeta) {
  const base = (recipesMap[itemId] ?? []).reduce((a, l) => a + l.qty * matCost(l.rmId, mats, preps), 0)
  return base * (1 + (meta?.[itemId]?.wastePct ?? 0) / 100)
}

/** Quantity of each material one sale of a dish uses (recipe × wastage), per plate or per kg. */
export function usesPerSale(itemId: string, s: Pick<OpsState, 'recipes' | 'recipeMeta'> = useOps.getState()) {
  const k = 1 + (s.recipeMeta?.[itemId]?.wastePct ?? 0) / 100
  return (s.recipes[itemId] ?? []).map((l) => ({ rmId: l.rmId, qty: l.qty * k }))
}

/** How many more plates (or kg) of a dish the stock can make. Infinity when the dish has no recipe. */
export function portionsLeft(itemId: string, s: Pick<OpsState, 'recipes' | 'recipeMeta' | 'rawMaterials'> = useOps.getState()) {
  let n = Infinity
  for (const u of usesPerSale(itemId, s)) {
    if (u.qty <= 0) continue
    const r = s.rawMaterials.find((m) => m.id === u.rmId)
    if (!r) continue
    n = Math.min(n, Math.max(0, r.stock) / u.qty)
  }
  return n
}

/** Average a material used per day over the last 7 days (sales, prep and wastage). */
export function dailyUse(rmId: string, moves: StockMove[], days = 7) {
  const from = Date.now() - days * 86400000
  const used = -moves.filter((m) => m.rmId === rmId && m.at > from && m.qty < 0 && (m.reason === 'sale' || m.reason === 'production' || m.reason === 'wastage')).reduce((a, m) => a + m.qty, 0)
  return used / days
}

export type StockAlert = { rm: RawMaterial; kind: 'out' | 'low' | 'expired' | 'expiring' | 'cover'; text: string; order: number }
/** Everything in inventory that needs attention, most urgent first. */
export function stockAlerts(s: Pick<OpsState, 'rawMaterials' | 'moves' | 'outlet'> = useOps.getState()): StockAlert[] {
  const cfg = { ...inventoryDefaults, ...(s.outlet.inventory ?? {}) }
  const today = localDay()
  const soon = localDay(Date.now() + cfg.expiryDays * 86400000)
  const out: StockAlert[] = []
  const q = (n: number, u: string) => `${Math.round(n * 100) / 100} ${u}`
  for (const r of s.rawMaterials) {
    if (r.stock <= 0) out.push({ rm: r, kind: 'out', text: 'Out of stock', order: 0 })
    else if (r.stock < r.min) out.push({ rm: r, kind: 'low', text: `${q(r.stock, r.unit)} left, minimum ${q(r.min, r.unit)}`, order: 1 })
    else {
      const use = dailyUse(r.id, s.moves)
      if (use > 0 && r.stock / use < cfg.coverDays) out.push({ rm: r, kind: 'cover', text: `Lasts about ${Math.max(0.1, Math.round((r.stock / use) * 10) / 10)} day${r.stock / use >= 1.05 ? 's' : ''} at ${q(use, r.unit)}/day`, order: 3 })
    }
    if (r.expiry && r.stock > 0) {
      if (r.expiry < today) out.push({ rm: r, kind: 'expired', text: `Expired on ${new Date(r.expiry).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`, order: 0.5 })
      else if (r.expiry <= soon) out.push({ rm: r, kind: 'expiring', text: r.expiry === today ? 'Use by today' : `Use by ${new Date(r.expiry).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`, order: 2 })
    }
  }
  return out.sort((a, b) => a.order - b.order || a.rm.name.localeCompare(b.rm.name))
}

/** Suggested quantity to reorder: back up to the par level (or twice the minimum). */
export const reorderQty = (r: RawMaterial) => Math.max(0, Math.ceil(((r.par && r.par > r.min ? r.par : r.min * 2) - Math.max(0, r.stock)) * 100) / 100)
