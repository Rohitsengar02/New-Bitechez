import { create } from 'zustand'

// BiteChez in a browser prints silently through the BiteChez desktop app on the same computer (its "Print bridge",
// see src/main/printBridge.ts). Browsers can't reach LAN printers, COM ports or the Windows print queue themselves.
// The bridge listens on 127.0.0.1 only and needs a one-time pairing code from the desktop app.

const BASE = 'http://127.0.0.1:17777/bz-print/v1'
const TOKEN_KEY = 'bitechez-bridge-token'

const getToken = () => {
  try {
    return localStorage.getItem(TOKEN_KEY) || ''
  } catch {
    return ''
  }
}
const setToken = (t: string) => {
  try {
    if (t) localStorage.setItem(TOKEN_KEY, t)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    /* storage blocked */
  }
}

export type BridgeTarget = { kind: 'lan'; host: string; port?: number } | { kind: 'serial'; path: string; opts?: unknown } | { kind: 'winraw'; name: string }
export type BridgeState = 'unknown' | 'checking' | 'missing' | 'unpaired' | 'paired'

async function call<T>(path: string, init: { method?: string; body?: unknown; timeout?: number } = {}): Promise<T> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), init.timeout ?? 8000)
  try {
    const res = await fetch(BASE + path, {
      method: init.method ?? 'GET',
      headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(getToken() ? { 'X-BiteChez-Token': getToken() } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: ctl.signal
    })
    const j = (await res.json().catch(() => ({}))) as T & { error?: string }
    if (res.status === 401 && path !== '/pair') useBridge.setState({ state: 'unpaired' })
    if (!res.ok) throw new Error(j.error || `Print bridge error ${res.status}`)
    return j
  } catch (e) {
    if (e instanceof TypeError || (e as Error).name === 'AbortError') throw new Error('The BiteChez desktop app is not answering. Open it on this computer and turn on Print bridge in Printers.')
    throw e
  } finally {
    clearTimeout(t)
  }
}

interface S {
  state: BridgeState
  version?: string
  check: () => Promise<BridgeState>
  pair: (code: string) => Promise<void>
  unpair: () => void
}
export const useBridge = create<S>()((set) => ({
  state: 'unknown',
  check: async () => {
    set({ state: 'checking' })
    try {
      const h = await call<{ app: string; version: string; paired: boolean }>('/hello', { timeout: 2500 })
      const state: BridgeState = h.app === 'BiteChez' ? (h.paired ? 'paired' : 'unpaired') : 'missing'
      set({ state, version: h.version })
      return state
    } catch {
      set({ state: 'missing' })
      return 'missing'
    }
  },
  pair: async (code) => {
    const name = `${/Edg\//.test(navigator.userAgent) ? 'Edge' : /Firefox/.test(navigator.userAgent) ? 'Firefox' : 'Chrome'} on this computer`
    const r = await call<{ token: string }>('/pair', { method: 'POST', body: { code, name } })
    setToken(r.token)
    set({ state: 'paired' })
  },
  unpair: () => {
    setToken('')
    set({ state: 'unpaired' })
  }
}))

export const bridgePaired = () => !!getToken()

export type Discovered = {
  lan: { host: string; port: number }[]
  serial: { path: string; manufacturer: string; chip: string; friendly: string }[]
  system: { name: string; displayName: string; isDefault: boolean; driver?: string; port?: string }[]
  raw: boolean
}
export const bridgeDiscover = () => call<Discovered>('/discover', { timeout: 30_000 })
export const bridgePrint = (target: BridgeTarget, b64: string) => call<{ ok: boolean }>('/print', { method: 'POST', body: { target, b64 }, timeout: 25_000 })
export const bridgeStatus = <T = unknown>(target: BridgeTarget) => call<T>('/status', { method: 'POST', body: { target }, timeout: 10_000 })
