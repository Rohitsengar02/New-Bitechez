import type { StateStorage } from 'zustand/middleware'

// Bridge exposed by the Electron preload. Absent when the UI runs in a browser (web / Vercel / phone),
// in which case the same calls fall back to the browser's own storage.
interface Bridge {
  isDesktop: true
  platform: string
  db: { get(k: string): Promise<string | null>; set(k: string, v: string): Promise<void>; del(k: string): Promise<void> }
  outbox: { add(kind: string, payload: unknown): Promise<void>; pending(): Promise<number> }
  audit: { append(staff: string, action: string, detail: string): Promise<{ ts: number; hash: string }>; verify(): Promise<number | null> }
  print(): Promise<boolean>
  printers?: PrinterBridge
  desktop?: DesktopBridge
}

export type BridgeInfo = { enabled: boolean; running: boolean; port: number; jobs: number; error: string; code: { value: string; until: number } | null; paired: { id: string; name: string; created: number; lastUsed?: number }[] }
export type DevicePick = { kind: 'bluetooth' | 'usb'; list: { id: string; name: string }[] }
export type SerialOpts = { baud: number; dataBits: 7 | 8; stopBits: 1 | 2; parity: 'none' | 'even' | 'odd'; flow: 'none' | 'rtscts' | 'xonxoff' }
export type SerialPortInfo = { path: string; manufacturer: string; chip: string; vendorId: string; productId: string; friendly: string }
export type SerialSignals = { cts: boolean; dsr: boolean; dcd: boolean }
export type SerialStatus = { answered: boolean; online?: boolean; coverOpen?: boolean; paperLow?: boolean; paperOut?: boolean; signals?: SerialSignals | null }
export type SerialPortReport = { path: string; label: string; state: 'answered' | 'device' | 'empty' | 'unknown' | 'busy' | 'missing' | 'error'; baud?: number; error?: string; signals?: SerialSignals | null }
export type SerialDiagnosis = { ports: SerialPortReport[]; installed: { name: string; port: string; driver: string }[] }
export interface PrinterBridge {
  scan(extra?: string): Promise<{ subnets: string[]; found: { host: string; port: number }[] }>
  probe(host: string, port: number): Promise<boolean>
  raw(host: string, port: number, b64: string): Promise<boolean>
  system(): Promise<{ name: string; displayName: string; isDefault: boolean; driver?: string; port?: string }[]>
  /** Raw ESC/POS into an installed printer's queue (Windows winspool, CUPS lp elsewhere). */
  winRaw?(printer: string, b64: string, doc?: string): Promise<boolean>
  winRawStatus?(printer: string): Promise<{ found: boolean; problem: string; jobs?: number; port?: string; error?: string }>
  html(device: string, html: string, width: number, height?: number): Promise<boolean>
  serialList?(): Promise<SerialPortInfo[]>
  serialWrite?(path: string, opts: SerialOpts, b64: string): Promise<boolean>
  serialStatus?(path: string, opts: SerialOpts): Promise<SerialStatus>
  serialDetect?(paths: string[]): Promise<{ found: { path: string; baud: number }[]; tried: { path: string; error?: string }[] }>
  serialRelease?(path: string): Promise<void>
  serialDiagnose?(): Promise<SerialDiagnosis>
  pick(id: string): Promise<boolean>
  /** The print bridge for BiteChez in a browser on this computer. */
  bridge?: {
    info(): Promise<BridgeInfo>
    set(on: boolean): Promise<BridgeInfo>
    code(): Promise<{ code: string; until: number }>
    forget(id?: string): Promise<BridgeInfo>
    onChange(cb: () => void): () => void
  }
  onDevices(cb: (d: DevicePick) => void): () => void
}

export type UpdateState = { status: 'idle' | 'checking' | 'available' | 'none' | 'downloading' | 'ready' | 'error' | 'dev'; version?: string; percent?: number; error?: string }
export type DesktopPrefs = { launchAtLogin: boolean; counterMode: boolean; autoUpdate: boolean; backupDaily: boolean; backupKeep: number }
export type DesktopInfo = {
  version: string
  electron: string
  platform: string
  packaged: boolean
  dataDir: string
  backupDir: string
  prefs: DesktopPrefs
  update: UpdateState
  backups: { name: string; size: number; at: number }[]
}
interface DesktopBridge {
  info(): Promise<DesktopInfo>
  set(key: keyof DesktopPrefs, value: boolean): Promise<DesktopPrefs>
  backup(): Promise<{ file: string; at: number }>
  open(which: 'backups' | 'data'): Promise<void>
  checkUpdate(): Promise<UpdateState>
  installUpdate(): Promise<boolean | void>
  setUpdateFeed?(url: string): Promise<boolean>
  relaunch(): Promise<void>
  onUpdate(cb: (u: UpdateState) => void): () => void
}

export const bridge: Bridge | undefined = (window as unknown as { bitechez?: Bridge }).bitechez
export const isDesktop = !!bridge
/** True inside the Android (Capacitor) app. */
export const isNative = !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
/** The installed apps (desktop or Android) open the POS directly, never the marketing site. */
export const isApp = isDesktop || isNative
export const desktop: DesktopBridge | undefined = bridge?.desktop

/** Major Chrome / WebView version, 0 when not Chromium. */
export const chromeMajor = Number(/Chrome\/(\d+)/.exec(navigator.userAgent)?.[1] ?? 0)

/**
 * Low-power mode for budget POS terminals (2 GB Android boxes such as the Sunmi D2mini, old WebViews):
 * screens are built when first opened instead of all at start-up, blur and decorative motion are off.
 * Force it with localStorage 'bitechez-lite' = '1' (on) or '0' (off).
 */
export const isLite = (() => {
  if (isDesktop) return false
  let forced: string | null = null
  try {
    forced = localStorage.getItem('bitechez-lite')
  } catch {
    /* storage blocked */
  }
  if (forced === '1') return true
  if (forced === '0') return false
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
  const android = /Android/i.test(navigator.userAgent)
  return (mem !== undefined && mem <= 2) || (android && chromeMajor > 0 && chromeMajor < 110)
})()

const safe = <T>(fn: () => T, fallback: T): T => {
  try {
    return fn()
  } catch {
    return fallback
  }
}

/** Storage for the app state: encrypted SQLite on desktop, localStorage in the browser. */
export const appStorage: StateStorage = bridge
  ? { getItem: (k) => bridge.db.get(k), setItem: (k, v) => bridge.db.set(k, v), removeItem: (k) => bridge.db.del(k) }
  : {
      getItem: (k) => safe(() => localStorage.getItem(k), null),
      setItem: (k, v) => safe(() => localStorage.setItem(k, v), undefined),
      removeItem: (k) => safe(() => localStorage.removeItem(k), undefined)
    }

/** Queue a change for cloud sync. Nothing is lost when offline; the sync worker drains it later. */
export function queueSync(kind: string, payload: unknown) {
  if (bridge) void bridge.outbox.add(kind, payload)
  else
    safe(() => {
      const q = JSON.parse(localStorage.getItem('bitechez-outbox') ?? '[]') as unknown[]
      q.push({ kind, payload, at: Date.now() })
      localStorage.setItem('bitechez-outbox', JSON.stringify(q.slice(-2000)))
    }, undefined)
}

export async function pendingSync(): Promise<number> {
  if (bridge) return bridge.outbox.pending()
  return safe(() => (JSON.parse(localStorage.getItem('bitechez-outbox') ?? '[]') as unknown[]).length, 0)
}

export function clearSyncQueue() {
  if (!bridge) safe(() => localStorage.removeItem('bitechez-outbox'), undefined)
}

/** Small, fast, non-cryptographic hash for the in-app chain view. The desktop app also keeps a SHA-256 chain in SQLite. */
export function chainHash(input: string) {
  let h1 = 0xdeadbeef ^ input.length
  let h2 = 0x41c6ce57 ^ input.length
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 2654435761)
    h2 = Math.imul(h2 ^ c, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0')
}

/** Print the current print-area. Silent on desktop, browser dialog on web. */
export async function printNow() {
  if (bridge) {
    const ok = await bridge.print()
    if (ok) return
  }
  window.print()
}
