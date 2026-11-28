import { apiBase } from './api'
// Messages between the customer's QR ordering page and the POS.
//
// Three transports, picked automatically:
// 1. Restaurant Wi-Fi: the desktop app runs a small server (Bridge mode) on port 7777.
//    Phones open http://<counter-ip>:7777/#/qr/T4 and talk to it over HTTP.
// 2. Same browser (web demo / Vercel): BroadcastChannel + a localStorage inbox,
//    so a QR tab and a POS tab on one device talk to each other.
// 3. Desktop renderer side: events arrive from the main process over IPC.

export interface QrLine {
  itemId: string
  qty: number
  variant?: string
  note?: string
}

export type QrEvent =
  | { type: 'order'; ref: string; table: string; lines: QrLine[]; name?: string; phone?: string; at: number }
  | { type: 'request'; table: string; kind: 'Service' | 'Refill' | 'Bill' | 'Assistance' | 'Special'; note: string; at: number }
  | { type: 'feedback'; table: string; ref: string; stars: number; comment?: string; at: number }
  | { type: 'reward'; ref: string; orderRef: string; table: string; amount: number; points: number; name?: string; phone?: string; source?: 'loyalty' | 'games'; at: number }
  | { type: 'online'; ref: string; channelOrderId: string; platform: string; platformName: string; channel: string; extId: string; name?: string; phone?: string; address?: string; note?: string; payment?: string; total: number; test?: boolean; paid?: { amount: number; provider: string; paymentId?: string | null }; mode?: 'delivery' | 'pickup'; lines: { name: string; qty: number; price: number; itemId?: string; variant?: string; note?: string }[]; autoAccepted?: boolean; at: number }
  | { type: 'payment'; ref: string; table: string; orderId: string; amount: number; provider: string; paymentId?: string | null; source: 'pos' | 'qr'; device?: string | null; at: number }

/** waiting: the restaurant has not accepted it yet. rejected: the restaurant turned it down. */
export type QrStage = 'waiting' | 'rejected' | 'received' | 'preparing' | 'ready' | 'served' | 'paid'

const CH = 'bitechez-qr'
const INBOX = 'bitechez-qr-inbox'
const STATUS = 'bitechez-qr-status'

const chan = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CH) : null

interface QrBridge {
  onEvent(cb: (e: QrEvent) => void): void
  pushMenu(json: string): void
  pushStatus(map: string): void
  lanUrl(): Promise<string | null>
}
const desktop = (window as unknown as { bitechez?: { qr?: QrBridge } }).bitechez?.qr

/** True when this page was served by the desktop app's Wi-Fi server. */
export const servedByCounter = () => location.port === '7777'

// ---------- customer side ----------

/** Outlet id printed in internet QR codes (#/qr/T4?o=<outlet>). Orders then go through the BiteChez server. */
export function cloudOutlet(): string | null {
  const m = location.hash.match(/[?&]o=([0-9a-f-]{36})/i)
  return m ? m[1] : null
}

export async function sendQr(e: QrEvent): Promise<boolean> {
  const o = cloudOutlet()
  if (o) {
    const r = await fetch(`${apiBase()}/api/qr/${o}/event`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(e) }).catch(() => null)
    return !!r?.ok
  }
  if (servedByCounter()) {
    const r = await fetch(e.type === 'order' ? '/api/qr/order' : '/api/qr/request', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(e) })
    return r.ok
  }
  try {
    const inbox = JSON.parse(localStorage.getItem(INBOX) ?? '[]') as QrEvent[]
    inbox.push(e)
    localStorage.setItem(INBOX, JSON.stringify(inbox.slice(-200)))
  } catch {
    /* storage blocked */
  }
  chan?.postMessage({ kind: 'event', e })
  return true
}

export async function fetchStatus(ref: string): Promise<QrStage | null> {
  const o = cloudOutlet()
  if (o) {
    const r = await fetch(`${apiBase()}/api/qr/${o}/status`).catch(() => null)
    return r?.ok ? (((await r.json()) as Record<string, QrStage>)[ref] ?? null) : null
  }
  if (servedByCounter()) {
    const r = await fetch(`/api/qr/status?ref=${encodeURIComponent(ref)}`)
    return r.ok ? ((await r.json()).stage as QrStage | null) : null
  }
  try {
    return (JSON.parse(localStorage.getItem(STATUS) ?? '{}') as Record<string, QrStage>)[ref] ?? null
  } catch {
    return null
  }
}

export function onStatus(cb: (map: Record<string, QrStage>) => void) {
  const h = (m: MessageEvent) => m.data?.kind === 'status' && cb(m.data.map)
  chan?.addEventListener('message', h)
  return () => chan?.removeEventListener('message', h)
}

/** Menu and outlet details for an internet QR code. Throws with the server's reason when ordering is closed. */
export async function fetchCloudMenu(o: string): Promise<{ outlet: { name: string; address: string; gstRate: number; googleReviewUrl: string; qrOrdering: boolean }; menu: unknown[]; categories?: unknown[] }> {
  const r = await fetch(`${apiBase()}/api/qr/${o}/menu`)
  const data = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(data?.message ?? 'This restaurant is not taking QR orders right now')
  return data
}

export async function fetchMenuFromCounter() {
  const r = await fetch('/api/menu')
  if (!r.ok) throw new Error('menu unavailable')
  return r.json()
}

// ---------- POS side ----------

/** Subscribe to customer events from every transport. Drains the same-browser inbox first. */
export function listenQr(cb: (e: QrEvent) => void) {
  const drain = () => {
    try {
      const inbox = JSON.parse(localStorage.getItem(INBOX) ?? '[]') as QrEvent[]
      if (inbox.length) {
        localStorage.setItem(INBOX, '[]')
        inbox.forEach(cb)
      }
    } catch {
      /* ignore */
    }
  }
  drain()
  const h = (m: MessageEvent) => m.data?.kind === 'event' && drain()
  chan?.addEventListener('message', h)
  desktop?.onEvent(cb)
  return () => chan?.removeEventListener('message', h)
}

let cloudStatusHook: ((map: Record<string, QrStage>) => void) | null = null
/** The cloud sync sends order stages to guests who ordered over the internet. */
export function setCloudStatusHook(fn: typeof cloudStatusHook) {
  cloudStatusHook = fn
}

export function publishStatus(map: Record<string, QrStage>) {
  cloudStatusHook?.(map)
  const json = JSON.stringify(map)
  try {
    localStorage.setItem(STATUS, json)
  } catch {
    /* ignore */
  }
  chan?.postMessage({ kind: 'status', map })
  desktop?.pushStatus(json)
}

export function publishMenu(menu: unknown) {
  desktop?.pushMenu(JSON.stringify(menu))
}

/** Base URL printed on table QR codes. */
export async function qrBaseUrl(): Promise<string> {
  const lan = await desktop?.lanUrl()
  if (lan) return lan
  return `${location.origin}${location.pathname}`
}

/**
 * QR image from the hosted QR API (https://qr.cyberlim.com/api/v1/qr). The table link is the only
 * thing sent. Callers keep a locally generated code as the fallback, so printing works offline too.
 */
export function qrApiUrl(text: string, { size = 300, color = '0b4d31', bg = 'ffffff', level = 'M' } = {}) {
  return `https://qr.cyberlim.com/api/v1/qr?data=${encodeURIComponent(text)}&size=${size}&color=${color}&bg=${bg}&level=${level}&format=png`
}
