import { isDesktop } from './platform'

// Talks to the BiteChez cloud API (server/). On the web the API is on the same domain (/api).
// The desktop app and a separately hosted site use VITE_API_URL, set at build time.

const envUrl = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? ''

export function apiBase(): string {
  try {
    const o = localStorage.getItem('bitechez-api')
    if (o) return o.replace(/\/$/, '')
  } catch {
    /* ignore */
  }
  return envUrl
}

/** The desktop app needs to know where the server is: set at build time, or typed once on the login screen. */
export const needsServerAddress = () => isDesktop && !apiBase()
export function setServerAddress(url: string) {
  try {
    localStorage.setItem('bitechez-api', url.trim().replace(/\/$/, ''))
  } catch {
    /* ignore */
  }
}

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public data?: Record<string, unknown>) {
    super(message)
  }
}

type Opts = { token?: string | null; body?: unknown; signal?: AbortSignal; timeoutMs?: number }

export async function api<T = any>(method: string, path: string, opts: Opts = {}): Promise<T> {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 20_000)
  opts.signal?.addEventListener('abort', () => ctrl.abort())
  let r: Response
  try {
    r = await fetch(`${apiBase()}${path}`, {
      method,
      headers: { ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}) },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: ctrl.signal
    })
  } catch {
    throw new ApiError(0, 'offline', navigator.onLine === false ? 'You are offline. Check the internet connection.' : 'Could not reach BiteChez servers. Check the internet connection and try again.')
  } finally {
    clearTimeout(t)
  }
  const text = await r.text()
  let data: any = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    throw new ApiError(r.status, 'bad_response', 'BiteChez servers sent an unexpected reply. Please try again.')
  }
  if (!r.ok) throw new ApiError(r.status, data?.error ?? 'error', data?.message ?? `Request failed (${r.status})`, data ?? undefined)
  return data as T
}

export const errMsg = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Please try again.')
