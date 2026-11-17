import { config } from '../config.js'
import { HttpError } from './http.js'

// Thin client for the OpenWA gateway (github.com/rmyndharis/OpenWA), which runs as its own
// container next to this API. Every restaurant gets one OpenWA session; the platform has one more
// for sending login codes.

export type WaStatus = 'created' | 'initializing' | 'qr_ready' | 'authenticating' | 'ready' | 'disconnected' | 'action_required' | 'failed'
export type WaSession = { id: string; name: string; status: WaStatus; phone: string | null; pushName: string | null; connectedAt: string | null }

/** A photo, video, audio clip or document sent with a message: by public address, or inline (small generated PDFs). */
export type WaMedia = { kind: 'image' | 'video' | 'audio' | 'document'; url?: string; base64?: string; mime?: string; name?: string; fileId?: string }
export const WEBHOOK_EVENTS = ['session.status', 'session.authenticated', 'session.disconnected', 'message.ack', 'message.failed', 'message.received']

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
  addWebhook: (id: string, url: string, secret: string) => call<{ id: string }>('POST', `/sessions/${id}/webhooks`, { url, secret, events: WEBHOOK_EVENTS }),
  webhooks: (id: string) => call<{ id: string; url: string; events: string[] }[]>('GET', `/sessions/${id}/webhooks`),
  updateWebhook: (id: string, hookId: string, events: string[]) => call<unknown>('PUT', `/sessions/${id}/webhooks/${hookId}`, { events }),
  /** WhatsApp id like 1234@lid to a phone number, when WhatsApp hides the sender's number. */
  phoneOf: (id: string, contactId: string) => call<{ phone: string | null }>('GET', `/sessions/${id}/contacts/${encodeURIComponent(contactId)}/phone`),
  sendMedia: (id: string, phone10: string, m: WaMedia, caption: string) =>
    call<{ messageId: string }>(
      'POST',
      `/sessions/${id}/messages/send-${m.kind}`,
      {
        chatId: `91${phone10}@c.us`,
        ...(m.base64 ? { base64: m.base64, mimetype: m.mime } : { url: m.url, ...(m.mime ? { mimetype: m.mime } : {}) }),
        ...(m.kind === 'document' || m.kind === 'video' ? { filename: (m.name || 'file').slice(0, 120) } : {}),
        ...(caption && m.kind !== 'audio' ? { caption: caption.slice(0, 1024) } : {})
      },
      120_000
    ),
  sendText: (id: string, phone10: string, text: string) => call<{ messageId: string }>('POST', `/sessions/${id}/messages/send-text`, { chatId: `91${phone10}@c.us`, text }, 45_000)
}
