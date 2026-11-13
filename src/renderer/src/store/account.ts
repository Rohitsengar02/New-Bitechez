import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import { appStorage } from '@/lib/platform'
import { staff, outlets } from '@/data/seed'

// Restaurant accounts for the website sign-up and login.
// There is no cloud backend yet, so accounts live on this device (encrypted SQLite on desktop,
// browser storage on the web). Passwords are stored only as a salted SHA-256 hash.

export type RestaurantType = 'Casual dining' | 'Fine dining' | 'Quick service' | 'Cafe' | 'Cloud kitchen' | 'Bar & pub' | 'Bakery & sweets' | 'Food court'
export type Plan = 'Starter' | 'Growth' | 'Pro'

export type Account = {
  id: string
  createdAt: number
  trialEnds: number
  owner: { name: string; mobile: string; email: string; mobileVerified: boolean }
  passwordHash: string
  salt: string
  restaurant: { name: string; type: RestaurantType; cuisines: string[]; seats: number; address: string; city: string; state: string; pincode: string }
  business: { gstRegistered: boolean; gstin: string; gstScheme: 'Regular' | 'Composition'; fssai: string; pan: string; legalName: string; pricesIncludeTax: boolean }
  setup: { services: string[]; aggregators: string[]; tables: number; outlets: number; billPrinter: boolean; kotPrinter: boolean }
  plan: Plan
  billing: 'monthly' | 'yearly'
  pin: string
  marketing: boolean
}

type State = {
  accounts: Account[]
  sessionId: string | null
  demo: boolean
  current: () => Account | null
  register: (a: Account) => void
  login: (id: string, password: string) => Promise<'ok' | 'no-account' | 'wrong-password'>
  resetPassword: (id: string, password: string) => Promise<boolean>
  /** After a verified one-time code. */
  loginTrusted: (id: string) => void
  findByLogin: (id: string) => Account | undefined
  logout: () => void
  startDemo: () => void
}

export async function hashPassword(password: string, salt: string) {
  const data = new TextEncoder().encode(`${salt}:${password}`)
  const buf = await crypto.subtle.digest('SHA-256', data)
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export const newSalt = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('')

const norm = (id: string) => {
  const t = id.trim().toLowerCase()
  const digits = t.replace(/\D/g, '')
  return t.includes('@') ? t : digits.slice(-10)
}

const ownerDefault = { ...(staff.find((s) => s.role === 'Owner') ?? { name: 'Owner', initials: 'OW' }) }
const outletsDefault = outlets.map((o) => ({ ...o }))

/** Puts the signed-in owner's name on the Owner staff card, so the PIN screen and header show them. */
function applyOwner(a: Account | null) {
  const owner = staff.find((s) => s.role === 'Owner')
  if (!owner || !a) return
  owner.name = a.owner.name
  owner.initials = a.owner.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()
  // The outlet switcher shows this restaurant instead of the sample outlets.
  outlets.splice(0, outlets.length, ...outletsDefault.slice(0, Math.max(1, Math.min(a.setup.outlets, outletsDefault.length))).map((o, i) => ({ ...o, name: a.restaurant.name, area: i === 0 ? a.restaurant.city : `Outlet ${i + 1}` })))
}

/** A fresh sign-in starts at the PIN screen with the owner picked. */
function lockForOwner() {
  const owner = staff.find((s) => s.role === 'Owner')
  // Loaded lazily so the website pages don't pull in the whole POS store.
  void import('@/store/pos').then(({ usePos }) => usePos.setState({ locked: true, ...(owner ? { staffId: owner.id } : {}), outletId: outlets[0]?.id ?? 'o1' }))
}

export const useAccount = create<State>()(
  persist(
    (set, get) => ({
      accounts: [],
      sessionId: null,
      demo: false,
      current: () => get().accounts.find((a) => a.id === get().sessionId) ?? null,
      findByLogin: (id) => {
        const n = norm(id)
        return get().accounts.find((a) => a.owner.email.toLowerCase() === n || a.owner.mobile === n)
      },
      register: (a) => {
        set((s) => ({ accounts: [...s.accounts.filter((x) => x.owner.mobile !== a.owner.mobile), a], sessionId: a.id, demo: false }))
        applyOwner(a)
        lockForOwner()
      },
      login: async (id, password) => {
        const a = get().findByLogin(id)
        if (!a) return 'no-account'
        if ((await hashPassword(password, a.salt)) !== a.passwordHash) return 'wrong-password'
        set({ sessionId: a.id, demo: false })
        applyOwner(a)
        lockForOwner()
        return 'ok'
      },
      loginTrusted: (id) => {
        const a = get().findByLogin(id)
        if (!a) return
        set({ sessionId: a.id, demo: false })
        applyOwner(a)
        lockForOwner()
      },
      resetPassword: async (id, password) => {
        const a = get().findByLogin(id)
        if (!a) return false
        const salt = newSalt()
        const passwordHash = await hashPassword(password, salt)
        set((s) => ({ accounts: s.accounts.map((x) => (x.id === a.id ? { ...x, salt, passwordHash } : x)) }))
        return true
      },
      logout: () => {
        set({ sessionId: null, demo: false })
        const owner = staff.find((s) => s.role === 'Owner')
        if (owner) Object.assign(owner, ownerDefault)
        outlets.splice(0, outlets.length, ...outletsDefault.map((o) => ({ ...o })))
        void import('@/store/pos').then(({ usePos }) => usePos.setState({ outletId: outlets[0].id }))
      },
      startDemo: () => set({ demo: true })
    }),
    {
      name: 'bitechez-account',
      storage: createJSONStorage(() => appStorage),
      partialize: (s) => ({ accounts: s.accounts, sessionId: s.sessionId, demo: s.demo }),
      onRehydrateStorage: () => (s) => applyOwner(s?.current() ?? null)
    }
  )
)

// ---------- Indian reference data used by the sign-up form ----------

export const states: [code: string, name: string][] = [
  ['35', 'Andaman and Nicobar Islands'], ['37', 'Andhra Pradesh'], ['12', 'Arunachal Pradesh'], ['18', 'Assam'], ['10', 'Bihar'], ['04', 'Chandigarh'],
  ['22', 'Chhattisgarh'], ['26', 'Dadra and Nagar Haveli and Daman and Diu'], ['07', 'Delhi'], ['30', 'Goa'], ['24', 'Gujarat'], ['06', 'Haryana'],
  ['02', 'Himachal Pradesh'], ['01', 'Jammu and Kashmir'], ['20', 'Jharkhand'], ['29', 'Karnataka'], ['32', 'Kerala'], ['38', 'Ladakh'], ['31', 'Lakshadweep'],
  ['23', 'Madhya Pradesh'], ['27', 'Maharashtra'], ['14', 'Manipur'], ['17', 'Meghalaya'], ['15', 'Mizoram'], ['13', 'Nagaland'], ['21', 'Odisha'],
  ['34', 'Puducherry'], ['03', 'Punjab'], ['08', 'Rajasthan'], ['11', 'Sikkim'], ['33', 'Tamil Nadu'], ['36', 'Telangana'], ['16', 'Tripura'],
  ['09', 'Uttar Pradesh'], ['05', 'Uttarakhand'], ['19', 'West Bengal']
]

export const valid = {
  name: (v: string) => v.trim().length >= 2,
  mobile: (v: string) => /^[6-9]\d{9}$/.test(v),
  email: (v: string) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v.trim()),
  password: (v: string) => v.length >= 8 && /[a-z]/i.test(v) && /\d/.test(v),
  pincode: (v: string) => /^[1-9]\d{5}$/.test(v),
  gstin: (v: string) => /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v),
  fssai: (v: string) => /^[12]\d{13}$/.test(v),
  pan: (v: string) => v === '' || /^[A-Z]{5}\d{4}[A-Z]$/.test(v),
  pin: (v: string) => /^\d{4}$/.test(v)
}

export const passwordScore = (v: string) => [v.length >= 8, /[a-z]/.test(v) && /[A-Z]/.test(v), /\d/.test(v), /[^a-z0-9]/i.test(v), v.length >= 12].filter(Boolean).length

export const plans: { id: Plan; price: number; yearly: number; tag?: string; blurb: string; features: string[] }[] = [
  { id: 'Starter', price: 0, yearly: 0, blurb: 'For a single counter getting started', features: ['1 outlet, 1 billing counter', 'Billing, KOT and tables', 'GST bills and daily Z-report', 'Works offline', 'Email support'] },
  { id: 'Growth', price: 999, yearly: 9990, tag: 'Most popular', blurb: 'For busy restaurants and cafes', features: ['Everything in Starter', 'Unlimited counters and captain app', 'QR table ordering', 'Swiggy and Zomato orders', 'Inventory, recipes and food cost', 'CRM, loyalty and WhatsApp bills'] },
  { id: 'Pro', price: 2499, yearly: 24990, blurb: 'For chains and multi-outlet brands', features: ['Everything in Growth', 'Multi-outlet and central menu', 'Kitchen display for every station', 'AI menu and stock insights', 'Staff roles, approvals and audit', 'Priority phone support'] }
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
