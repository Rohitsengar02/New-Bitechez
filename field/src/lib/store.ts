import { create } from 'zustand'
import { api, setToken, setOnUnauthorized, type Agent, type Visit } from './api'

// Session, navigation, the offline outbox and toasts.

const KEY = 'bitechez-field-session'
const OUTBOX = 'bitechez-field-outbox'
type Session = { token: string; agent: Agent; expiresAt: number } | null

const read = <T,>(k: string, d: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(k) ?? 'null') as T) ?? d
  } catch {
    return d
  }
}
const write = (k: string, v: unknown) => {
  try {
    if (v === null) localStorage.removeItem(k)
    else localStorage.setItem(k, JSON.stringify(v))
  } catch {
    /* storage full or blocked */
  }
}

const initial = (() => {
  const s = read<Session>(KEY, null)
  return s && s.expiresAt > Date.now() ? s : null
})()
setToken(initial?.token ?? null)

export type Route =
  | { name: 'home' }
  | { name: 'visits'; filter?: string }
  | { name: 'map' }
  | { name: 'team' }
  | { name: 'more' }
  | { name: 'new' }
  | { name: 'edit'; visit: Visit }
  | { name: 'visit'; id: string }
  | { name: 'member'; id: string; title: string }
  | { name: 'whatsapp' }
  | { name: 'settings' }
  | { name: 'broadcast' }
  | { name: 'nearby' }
  | { name: 'leaderboard' }
  | { name: 'widgets' }

export const TABS = ['home', 'visits', 'map', 'team', 'more'] as const

/** A visit saved with no internet waits here and goes up as soon as the phone is back online. */
export type Pending = { clientId: string; body: Record<string, unknown>; savedAt: number; error?: string }

type State = {
  session: Session
  setSession: (s: Session) => void
  stack: Route[]
  go: (r: Route) => void
  tab: (r: Route) => void
  back: () => boolean
  outbox: Pending[]
  queue: (p: Pending) => void
  flush: () => Promise<number>
  toast: { text: string; tone: 'ok' | 'err' } | null
  say: (text: string, tone?: 'ok' | 'err') => void
  bump: number
  refresh: () => void
}

export const useApp = create<State>((set, get) => ({
  session: initial,
  setSession: (s) => {
    write(KEY, s)
    setToken(s?.token ?? null)
    set({ session: s, stack: [{ name: 'home' }] })
  },
  stack: [{ name: 'home' }],
  go: (r) => set((s) => ({ stack: [...s.stack, r] })),
  tab: (r) => set({ stack: [r] }),
  back: () => {
    const s = get().stack
    if (s.length > 1) {
      set({ stack: s.slice(0, -1) })
      return true
    }
    if (s[0].name !== 'home') {
      set({ stack: [{ name: 'home' }] })
      return true
    }
    return false
  },
  outbox: read<Pending[]>(OUTBOX, []),
  queue: (p) => {
    const next = [...get().outbox.filter((o) => o.clientId !== p.clientId), p]
    write(OUTBOX, next)
    set({ outbox: next })
  },
  flush: async () => {
    let sent = 0
    for (const p of get().outbox) {
      try {
        await api('POST', '/visits', p.body)
        const next = get().outbox.filter((o) => o.clientId !== p.clientId)
        write(OUTBOX, next)
        set({ outbox: next })
        sent++
      } catch (e) {
        const err = e as { status?: number; message: string }
        if (err.status === 0) break // still offline
        // The server refused it (for example a wrong number): keep it with the reason so it can be fixed.
        const next = get().outbox.map((o) => (o.clientId === p.clientId ? { ...o, error: err.message } : o))
        write(OUTBOX, next)
        set({ outbox: next })
      }
    }
    if (sent) get().refresh()
    return sent
  },
  toast: null,
  say: (text, tone = 'ok') => {
    set({ toast: { text, tone } })
    setTimeout(() => set((s) => (s.toast?.text === text ? { toast: null } : s)), 3200)
  },
  bump: 0,
  refresh: () => set((s) => ({ bump: s.bump + 1 }))
}))

setOnUnauthorized(() => useApp.getState().setSession(null))

export const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
export const isAdmin = () => useApp.getState().session?.agent.role === 'admin'
