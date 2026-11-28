import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import { appStorage } from '@/lib/platform'
import { staff, outlets } from '@/data/seed'

import { api, ApiError, errMsg } from '@/lib/api'
import { setPlanModules } from '@/lib/modules'

// The signed-in restaurant. Accounts live on the BiteChez cloud API (PostgreSQL); this store keeps the
// session token and the latest copy of the account so the POS opens and bills even when offline.

export type RestaurantType = 'Casual dining' | 'Fine dining' | 'Quick service' | 'Cafe' | 'Cloud kitchen' | 'Bar & pub' | 'Bakery & sweets' | 'Food court'
export type Plan = string

export type PlanLimits = { outlets: number | null; counters: number | null; staff: number | null; waMessages: number; qrOrdering: boolean; aggregators: boolean; inventory: boolean; crm: boolean; kds: boolean; ai: boolean; modules?: string[] }
export type PlanInfo = { id: string; name: string; blurb: string; tag: string | null; price_monthly: number; price_yearly: number; features: string[]; limits: PlanLimits }
export type CloudOutlet = { id: string; name: string; area: string; address?: string; phone?: string; gstin?: string; status: 'active' | 'suspended'; suspend_reason: string | null; created_at?: string }
export type Access = { ok: boolean; reason?: string; code?: string }

export type Account = {
  id: string
  userId: string
  token: string
  createdAt: number
  owner: { name: string; mobile: string; email: string; mobileVerified: boolean; role: 'owner' | 'manager' }
  restaurant: { name: string; type: string; cuisines: string[]; seats: number; address: string; city: string; state: string; pincode: string }
  business: { gstRegistered: boolean; gstin: string; gstScheme: 'Regular' | 'Composition'; fssai: string; pan: string; legalName: string; pricesIncludeTax: boolean }
  setup: { services: string[]; aggregators: string[]; tables: number; outlets: number; billPrinter: boolean; kotPrinter: boolean }
  status: 'trial' | 'active' | 'past_due' | 'suspended' | 'cancelled'
  suspendReason: string | null
  planId: string
  plan: PlanInfo | null
  billing: 'monthly' | 'yearly'
  trialEnds: number | null
  periodEnd: number | null
  outlets: CloudOutlet[]
  access: Access
  /** The one-month pass: 1 month at a flat price, once, before the first paid plan. */
  oneMonth?: { available: boolean; price: number }
  wa: { status: string; phone: string | null; limit: number; used: number }
  platform: { announcement: { text: string; tone: 'info' | 'warn' | 'success'; active: boolean }; supportPhone: string; supportEmail: string; payments?: boolean }
  syncedAt: number
}

export type Bootstrap = {
  user: { id: string; name: string; email: string; mobile: string; role: 'owner' | 'manager'; mobileVerified: boolean }
  restaurant: Record<string, any>
  outlets: CloudOutlet[]
  plan: PlanInfo | null
  access: Access
  oneMonth?: Account['oneMonth']
  wa: Account['wa']
  platform: Account['platform']
}

export function fromBootstrap(b: Bootstrap, token: string): Account {
  const r = b.restaurant
  return {
    id: r.id,
    userId: b.user.id,
    token,
    createdAt: r.created_at,
    owner: { name: b.user.name, mobile: b.user.mobile, email: b.user.email, mobileVerified: b.user.mobileVerified, role: b.user.role },
    restaurant: { name: r.name, type: r.type, cuisines: r.cuisines ?? [], seats: r.seats, address: r.address, city: r.city, state: r.state, pincode: r.pincode },
    business: { gstRegistered: false, gstin: '', gstScheme: 'Regular', fssai: '', pan: '', legalName: '', pricesIncludeTax: false, ...(r.business ?? {}) },
    setup: { services: [], aggregators: [], tables: 0, outlets: 1, billPrinter: false, kotPrinter: false, ...(r.setup ?? {}) },
    status: r.status,
    suspendReason: r.suspend_reason,
    planId: r.plan_id,
    plan: b.plan,
    billing: r.billing_cycle,
    trialEnds: r.trial_ends_at,
    periodEnd: r.current_period_end,
    outlets: b.outlets,
    access: b.access,
    oneMonth: b.oneMonth,
    wa: b.wa,
    platform: b.platform,
    syncedAt: Date.now()
  }
}

type AuthOk = { token: string } & Bootstrap

type State = {
  account: Account | null
  /** Kept for older code: the signed-in restaurant id. */
  sessionId: string | null
  demo: boolean
  current: () => Account | null
  /** Called after sign-up or login with the API reply. Prepares this device for the restaurant. */
  signedIn: (r: AuthOk, opts?: { ownerPin?: string }) => Promise<void>
  login: (id: string, password: string) => Promise<void>
  loginWithOtp: (otpToken: string) => Promise<void>
  sendOtp: (mobile: string, purpose: 'signup' | 'login' | 'reset') => Promise<{ sent: string; devCode?: string }>
  verifyOtp: (mobile: string, purpose: 'signup' | 'login' | 'reset', code: string) => Promise<string>
  resetPassword: (otpToken: string, password: string) => Promise<void>
  /** Re-reads plan, status, outlets and WhatsApp usage from the server. */
  refresh: () => Promise<void>
  logout: () => Promise<void>
  startDemo: () => void
}

const ownerDefault = { ...(staff.find((s) => s.role === 'Owner') ?? { name: 'Owner', initials: 'OW' }) }
const outletsDefault = outlets.map((o) => ({ ...o }))

/** The outlet switcher and header show this restaurant's real outlets. */
export function applyAccount(a: Account | null) {
  if (!a) return
  outlets.splice(0, outlets.length, ...a.outlets.map((o, i) => ({ id: o.id, name: o.name || a.restaurant.name, area: o.area || (i === 0 ? a.restaurant.city : `Outlet ${i + 1}`) })))
}

function restoreDemoLists() {
  const owner = staff.find((s) => s.role === 'Owner')
  if (owner) Object.assign(owner, ownerDefault)
  outlets.splice(0, outlets.length, ...outletsDefault.map((o) => ({ ...o })))
}

export const useAccount = create<State>()(
  persist(
    (set, get) => ({
      account: null,
      sessionId: null,
      demo: false,
      current: () => get().account,
      signedIn: async (r, opts) => {
        const a = fromBootstrap(r, r.token)
        set({ account: a, sessionId: a.id, demo: false })
        applyAccount(a)
        const { prepareDevice } = await import('@/lib/cloud')
        await prepareDevice(a, opts)
      },
      login: async (id, password) => {
        const r = await api<AuthOk>('POST', '/api/auth/login', { body: { id, password } })
        await get().signedIn(r)
      },
      loginWithOtp: async (otpToken) => {
        const r = await api<AuthOk>('POST', '/api/auth/login-otp', { body: { otpToken } })
        await get().signedIn(r)
      },
      sendOtp: (mobile, purpose) => api('POST', '/api/auth/otp/send', { body: { mobile, purpose } }),
      verifyOtp: async (mobile, purpose, code) => (await api<{ otpToken: string }>('POST', '/api/auth/otp/verify', { body: { mobile, purpose, code } })).otpToken,
      resetPassword: async (otpToken, password) => {
        await api('POST', '/api/auth/reset', { body: { otpToken, password } })
      },
      refresh: async () => {
        const a = get().account
        if (!a) return
        try {
          const b = await api<Bootstrap>('GET', '/api/me', { token: a.token })
          const next = fromBootstrap(b, a.token)
          set({ account: next })
          applyAccount(next)
        } catch (e) {
          // A revoked session (password reset, disabled login) signs this device out.
          if (e instanceof ApiError && e.status === 401) await get().logout()
          else if (e instanceof ApiError && e.code === 'user_disabled') await get().logout()
        }
      },
      logout: async () => {
        const a = get().account
        if (a) void api('POST', '/api/auth/logout', { token: a.token }).catch(() => {})
        const { stopCloud, wipeDevice } = await import('@/lib/cloud')
        stopCloud()
        await wipeDevice()
        set({ account: null, sessionId: null, demo: false })
        restoreDemoLists()
      },
      startDemo: () => {
        if (get().account) return
        set({ demo: true })
        void import('@/lib/cloud').then((m) => m.loadDemo())
      }
    }),
    {
      name: 'bitechez-account',
      version: 2,
      storage: createJSONStorage(() => appStorage),
      partialize: (s) => ({ account: s.account, sessionId: s.sessionId, demo: s.demo }),
      // Accounts from the old on-device sign-up (version 1) are not valid on the server: sign them out.
      migrate: (old, v) => (v < 2 ? { account: null, sessionId: null, demo: !!(old as { demo?: boolean })?.demo } : old) as State,
      onRehydrateStorage: () => (s) => applyAccount(s?.account ?? null)
    }
  )
)

export { errMsg }

// ---------- Indian reference data used by the sign-up form ----------

export const states: [code: string, name: string][] = [
  ['35', 'Andaman and Nicobar Islands'], ['37', 'Andhra Pradesh'], ['12', 'Arunachal Pradesh'], ['18', 'Assam'], ['10', 'Bihar'], ['04', 'Chandigarh'],
  ['22', 'Chhattisgarh'], ['26', 'Dadra and Nagar Haveli and Daman and Diu'], ['07', 'Delhi'], ['30', 'Goa'], ['24', 'Gujarat'], ['06', 'Haryana'],
  ['02', 'Himachal Pradesh'], ['01', 'Jammu and Kashmir'], ['20', 'Jharkhand'], ['29', 'Karnataka'], ['32', 'Kerala'], ['38', 'Ladakh'], ['31', 'Lakshadweep'],
  ['23', 'Madhya Pradesh'], ['27', 'Maharashtra'], ['14', 'Manipur'], ['17', 'Meghalaya'], ['15', 'Mizoram'], ['13', 'Nagaland'], ['21', 'Odisha'],
  ['34', 'Puducherry'], ['03', 'Punjab'], ['08', 'Rajasthan'], ['11', 'Sikkim'], ['33', 'Tamil Nadu'], ['36', 'Telangana'], ['16', 'Tripura'],
  ['09', 'Uttar Pradesh'], ['05', 'Uttarakhand'], ['19', 'West Bengal']
]

const B36 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'
/** The last GSTIN character is a check digit (mod 36). Same rule as the server. */
export function gstinCheck(v: string) {
  let sum = 0
  for (let i = 0; i < 14; i++) {
    const p = B36.indexOf(v[i]) * (i % 2 ? 2 : 1)
    sum += Math.floor(p / 36) + (p % 36)
  }
  return B36[(36 - (sum % 36)) % 36] === v[14]
}

export const valid = {
  name: (v: string) => v.trim().length >= 2,
  mobile: (v: string) => /^[6-9]\d{9}$/.test(v),
  email: (v: string) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v.trim()),
  password: (v: string) => v.length >= 8 && /[a-z]/i.test(v) && /\d/.test(v),
  pincode: (v: string) => /^[1-9]\d{5}$/.test(v),
  gstin: (v: string) => /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v) && gstinCheck(v),
  fssai: (v: string) => /^[12]\d{13}$/.test(v),
  pan: (v: string) => v === '' || /^[A-Z]{5}\d{4}[A-Z]$/.test(v),
  pin: (v: string) => /^\d{4}$/.test(v)
}

export const passwordScore = (v: string) => [v.length >= 8, /[a-z]/.test(v) && /[A-Z]/.test(v), /\d/.test(v), /[^a-z0-9]/i.test(v), v.length >= 12].filter(Boolean).length

/** Shown until the live prices load from the server (and if it cannot be reached). */
export const plans: { id: Plan; price: number; yearly: number; tag?: string; blurb: string; features: string[] }[] = [
  { id: 'Starter', price: 599, yearly: 0, blurb: 'For a single counter getting started', features: ['1 outlet, 1 billing counter', 'Billing, KOT and tables', 'GST bills and daily Z-report', 'Works offline', 'Email support'] },
  { id: 'Growth', price: 1199, yearly: 0, tag: 'Most popular', blurb: 'For busy restaurants and cafes', features: ['Everything in Starter', 'Unlimited counters and captain app', 'QR table ordering', 'Swiggy and Zomato orders', 'Inventory, recipes and food cost', 'CRM, loyalty and WhatsApp bills'] },
  { id: 'Pro', price: 1999, yearly: 0, blurb: 'For chains and multi-outlet brands', features: ['Everything in Growth', 'Multi-outlet and central menu', 'Kitchen display for every station', 'AI menu and stock insights', 'Staff roles, approvals and audit', 'Priority phone support'] }
]

/** True once saved accounts are loaded (instant on the web, one IPC round-trip on desktop). */
export function useAccountReady() {
  const [ready, setReady] = useState(() => useAccount.persist.hasHydrated())
  useEffect(() => {
    if (useAccount.persist.hasHydrated()) setReady(true)
    return useAccount.persist.onFinishHydration(() => setReady(true))
  }, [])
  return ready
}

// Live plans, prices and trial length from the admin panel. Fetched once per page and again whenever
// the tab comes back into view, so a price changed in the admin panel shows without a hard refresh.

export type PlanTerms = { months: number[]; discounts: Record<string, number>; oneMonth?: { enabled: boolean; price: number } }
type PublicConfig = { trialDays: number; signupEnabled: boolean; gstOnSubscription: number; payments?: boolean; planTerms?: PlanTerms }
type PlansState = { list: PlanInfo[] | null; failed: boolean; config: PublicConfig | null }
let plansState: PlansState = { list: null, failed: false, config: null }
let plansAt = 0
let plansLoading: Promise<void> | null = null
const plansSubs = new Set<() => void>()

function loadPlans(force = false) {
  if (plansLoading || (!force && plansAt && Date.now() - plansAt < 30_000)) return
  plansLoading = Promise.all([
    api<PlanInfo[]>('GET', '/api/public/plans', { timeoutMs: 8000 }),
    api<PublicConfig>('GET', '/api/public/config', { timeoutMs: 8000 }).catch(() => null)
  ])
    .then(([list, config]) => {
      plansAt = Date.now()
      plansState = { list, failed: false, config: config ?? plansState.config }
    })
    .catch(() => {
      plansState = { ...plansState, failed: !plansState.list }
    })
    .finally(() => {
      plansLoading = null
      plansSubs.forEach((f) => f())
    })
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && plansSubs.size && loadPlans())
  // While a page shows prices, check for admin changes every minute so they show everywhere without a refresh.
  setInterval(() => document.visibilityState === 'visible' && plansSubs.size && loadPlans(true), 60_000)
}

function usePlansState() {
  const [, tick] = useState(0)
  useEffect(() => {
    const f = () => tick((n) => n + 1)
    plansSubs.add(f)
    loadPlans()
    return () => void plansSubs.delete(f)
  }, [])
  return plansState
}

/** Live plans and prices from the admin panel (null while loading). */
export function usePlans() {
  return usePlansState().list
}
/** True when the plans could not be loaded (no server), so the built-in list is shown instead. */
export function usePlansFailed() {
  return usePlansState().failed
}
/** Free trial length set in the admin panel. */
export function useTrialDays() {
  return usePlansState().config?.trialDays ?? 5
}

export const defaultTerms: PlanTerms = { months: [12, 24, 36, 48], discounts: {} }
/** Plan lengths on sale (12 months minimum) and any extra discount per length, from the admin panel. */
export function usePlanTerms(): PlanTerms {
  const t = usePlansState().config?.planTerms
  return t?.months?.length ? t : defaultTerms
}
/** GST on plan payments (%), from the admin panel. */
export function useSubscriptionGst() {
  return usePlansState().config?.gstOnSubscription ?? 18
}

/** Price of 12 months: the yearly price when set, otherwise 12 × the monthly price. Same rule as the server. */
export const yearPrice = (p: { price_monthly: number; price_yearly: number }) => (p.price_yearly > 0 ? p.price_yearly : p.price_monthly * 12)

/** What a plan costs for a term, before GST and coupons. The server makes the final quote at checkout. */
export function termPrice(p: { price_monthly: number; price_yearly: number }, months: number, terms: PlanTerms = defaultTerms) {
  // The one-month pass costs the same for every plan.
  if (months === 1) {
    const base = p.price_monthly > 0 || p.price_yearly > 0 ? (terms.oneMonth?.price ?? 600) : 0
    return { months, list: base, pct: 0, off: 0, base, perMonth: base, save: 0 }
  }
  const list = Math.round((yearPrice(p) * months) / 12)
  const pct = Math.max(0, Math.min(90, Number(terms.discounts?.[String(months)] ?? 0)))
  const off = Math.round((list * pct) / 100)
  const base = list - off
  // "Save" compares with paying the monthly price month after month.
  const monthlyTotal = p.price_monthly * months
  return { months, list, pct, off, base, perMonth: Math.round(base / months), save: Math.max(0, monthlyTotal - base) }
}
/** True when BiteChez can take plan payments online (its Cashfree account is set up in the admin panel). */
export function useOnlinePayments() {
  return !!usePlansState().config?.payments
}

// The POS shows only the features of the restaurant's plan (null for the demo: everything).
const applyModules = () => {
  const a = useAccount.getState().account
  setPlanModules(a ? (a.plan?.limits?.modules ?? null) : null)
}
useAccount.subscribe(applyModules)
if (useAccount.persist.hasHydrated()) applyModules()
else useAccount.persist.onFinishHydration(applyModules)
