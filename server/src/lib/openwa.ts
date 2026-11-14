import { config } from '../config.js'
import { HttpError } from './http.js'

// Thin client for the OpenWA gateway (github.com/rmyndharis/OpenWA), which runs as its own
// container next to this API. Every restaurant gets one OpenWA session; the platform has one more
// for sending login codes.

export type WaStatus = 'created' | 'initializing' | 'qr_ready' | 'authenticating' | 'ready' | 'disconnected' | 'action_required' | 'failed'
export type WaSession = { id: string; name: string; status: WaStatus; phone: string | null; pushName: string | null; connectedAt: string | null }

export const openwaConfigured = () => !!(config.openwa.url && config.openwa.apiKey)

async function call<T>(method: string, path: string, body?: unknown, timeoutMs = 20_000): Promise<T> {
  if (!openwaConfigured()) throw new HttpError(503, 'wa_not_configured', 'WhatsApp gateway is not set up on the server yet')
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const r = await fetch(`${config.openwa.url}/api${path}`, {
      method,
      headers: { 'X-API-Key': config.openwa.apiKey, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal
    })
    const text = await r.text()
    const data = text ? JSON.parse(text) : {}
    if (!r.ok) {
      const msg = typeof data?.message === 'string' ? data.message : Array.isArray(data?.message) ? data.message.join(', ') : `WhatsApp gateway error ${r.status}`
      throw new HttpError(r.status === 404 ? 404 : 502, r.status === 404 ? 'wa_not_found' : 'wa_gateway', msg, { gatewayStatus: r.status })
    }
    return data as T
  } catch (e) {
    if (e instanceof HttpError) throw e
    throw new HttpError(502, 'wa_unreachable', 'Could not reach the WhatsApp gateway')
  } finally {
    clearTimeout(t)
  }
}

export const openwa = {
  list: () => call<WaSession[] | { data: WaSession[] }>('GET', '/sessions').then((r) => (Array.isArray(r) ? r : r.data ?? [])),
  create: (name: string) => call<WaSession>('POST', '/sessions', { name }),
  get: (id: string) => call<WaSession>('GET', `/sessions/${id}`),
  start: (id: string) => call<WaSession>('POST', `/sessions/${id}/start`, undefined, 60_000),
  qr: (id: string) => call<{ qrCode: string | null; status: WaStatus }>('GET', `/sessions/${id}/qr`),
  logout: (id: string) => call<WaSession>('POST', `/sessions/${id}/logout`),
  remove: (id: string) => call<unknown>('DELETE', `/sessions/${id}`),
  addWebhook: (id: string, url: string, secret: string) =>
    call<{ id: string }>('POST', `/sessions/${id}/webhooks`, { url, secret, events: ['session.status', 'session.authenticated', 'session.disconnected', 'message.ack', 'message.failed'] }),
  sendText: (id: string, phone10: string, text: string) => call<{ messageId: string }>('POST', `/sessions/${id}/messages/send-text`, { chatId: `91${phone10}@c.us`, text }, 45_000)
}
