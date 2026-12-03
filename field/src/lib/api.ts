// Talks to the BiteChez API (the same server and database as the POS).
const BASE = ((import.meta.env.VITE_API_URL as string | undefined) || 'https://bitechez.com').replace(/\/$/, '')
export const API_BASE = BASE || location.origin

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message)
  }
}

let token: string | null = null
let onUnauthorized: (() => void) | null = null
export const setToken = (t: string | null) => (token = t)
export const setOnUnauthorized = (fn: () => void) => (onUnauthorized = fn)

export async function api<T = any>(method: string, path: string, body?: unknown, timeoutMs = 20_000): Promise<T> {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), timeoutMs)
  let r: Response
  try {
    r = await fetch(`${BASE}/api/field${path}`, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl.signal
    })
  } catch {
    throw new ApiError(0, 'offline', 'No internet. Check the connection and try again.')
  } finally {
    clearTimeout(t)
  }
  const text = await r.text()
  let data: any = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    throw new ApiError(r.status, 'bad_response', 'The server sent an unexpected reply. Please try again.')
  }
  if (r.status === 401 && token) onUnauthorized?.()
  if (!r.ok) throw new ApiError(r.status, data?.error ?? 'error', data?.message ?? `Request failed (${r.status})`)
  return data as T
}

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong')

// ---------------------------------------------------------------- shared types

export type Agent = { id: string; name: string; email: string; mobile: string | null; role: 'agent' | 'admin'; status: 'pending' | 'active' | 'blocked' }
export type Status = 'new' | 'follow_up' | 'demo' | 'won' | 'lost'
export type Interest = 'hot' | 'warm' | 'cold'
export type Visit = {
  id: string; clientId: string; agentId: string; agentName?: string; agentMobile?: string | null
  restoName: string; businessType: string | null; ownerName: string | null; ownerMobile: string | null
  contactName: string | null; contactMobile: string | null; contactRole: string | null; extraNumbers: string[]
  email: string | null; city: string | null; address: string | null; outlets: number | null
  billingSoftware: string | null; hasSubscription: boolean | null; subscriptionPlan: string | null; subscriptionCost: number | null; subscriptionRenewal: string | null
  interest: Interest | null; status: Status; followUpAt: string | null; notes: string | null
  lat: number | null; lng: number | null; accuracy: number | null; waRequested: boolean; visitedAt: string; updatedAt: string
}
export type MapVisit = { id: string; restoName: string; ownerName: string | null; city: string | null; status: Status; interest: Interest | null; lat: number; lng: number; visitedAt: string; agentName: string }
export type TeamPin = { id: string; name: string; mobile: string | null; role: string; lat: number; lng: number; acc: number | null; at: string; today: number }

export const STATUS: Record<Status, { label: string; cls: string; dot: string }> = {
  new: { label: 'New lead', cls: 'bg-sky-50 text-sky-700 ring-sky-100', dot: '#0ea5e9' },
  follow_up: { label: 'Follow up', cls: 'bg-saffron-50 text-saffron-700 ring-saffron-100', dot: '#f99307' },
  demo: { label: 'Demo', cls: 'bg-violet-50 text-violet-700 ring-violet-100', dot: '#8b5cf6' },
  won: { label: 'Won', cls: 'bg-brand-50 text-brand-700 ring-brand-100', dot: '#0fb866' },
  lost: { label: 'Lost', cls: 'bg-ink-100 text-ink-500 ring-ink-200', dot: '#8a9893' }
}
export const INTEREST: Record<Interest, { label: string; cls: string }> = {
  hot: { label: 'Hot', cls: 'bg-rose-50 text-rose-600 ring-rose-100' },
  warm: { label: 'Warm', cls: 'bg-saffron-50 text-saffron-700 ring-saffron-100' },
  cold: { label: 'Cold', cls: 'bg-sky-50 text-sky-700 ring-sky-100' }
}
export const BILLING = ['Petpooja', 'POSist (Restroworks)', 'DotPe', 'Rista', 'Torqus', 'Gofrugal', 'Slick POS', 'Zomato/Swiggy tablet', 'Excel / manual', 'No software', 'Other']
export const TYPES = ['Restaurant', 'Cafe', 'QSR / Fast food', 'Cloud kitchen', 'Bakery', 'Dhaba', 'Bar & lounge', 'Sweet shop', 'Food court', 'Other']

export type LivePos = { lat: number; lng: number; acc: number | null; at: string; speed: number | null; battery: number | null; online: boolean }
export type LiveMember = {
  id: string; name: string; mobile: string | null; role: string; today: number; dayStartedAt: string | null; dayEndedAt: string | null
  pos: LivePos | null; km: number; firstAt: string | null; route?: [number, number][]
}
export type LiveVisit = { id: string; agentId: string; restoName: string; ownerName: string | null; status: Status; interest: Interest | null; lat: number; lng: number; visitedAt: string; agentName: string }
export type Live = { at: string; members: LiveMember[]; visits: LiveVisit[] }
export type DayInfo = { day: string; startedAt: string | null; endedAt: string | null; km: number; points?: number; firstAt?: string | null }
export type Leader = { id: string; name: string; visits: number; hot: number; demo: number; won: number; score: number; rank: number; me: boolean }
export type Nearby = { id: string; restoName: string; ownerName: string | null; ownerMobile: string | null; status: Status; interest: Interest | null; lat: number; lng: number; visitedAt: string; agentName: string; followUpAt: string | null; metres: number }

/** Route colours: each team member keeps the same colour everywhere. */
export const ROUTE_COLORS = ['#0fb866', '#f97316', '#2563eb', '#db2777', '#7c3aed', '#0891b2', '#ca8a04', '#dc2626', '#16a34a', '#9333ea']
export const colorFor = (id: string) => ROUTE_COLORS[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % ROUTE_COLORS.length]
export const distance = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 10_000 ? 1 : 0)} km`)
