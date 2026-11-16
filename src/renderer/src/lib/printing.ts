import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { bridge, isDesktop } from './platform'
import { billBytes, kotBytes, testBytes, toB64, previewLines, receiptHtml, type Paper, type ReceiptBill } from './escpos'
import { totals, lineTotal, type Order, type Kot } from '@/store/pos'
import { useOps } from '@/store/ops'

// Printers set up on this device. Each one is reached one of five ways:
//   lan        Wi-Fi or LAN cable, raw ESC/POS on port 9100 (desktop app)
//   bluetooth  Bluetooth Low Energy, through Web Bluetooth (desktop app, Chrome on Android/Windows/Mac)
//   usb        USB without a driver, through WebUSB (desktop app, Chrome)
//   system     a printer installed in Windows/macOS, printed silently (desktop app)
//   browser    the browser's print dialog (works everywhere, as a last resort)

export type PrinterKind = 'lan' | 'bluetooth' | 'usb' | 'system' | 'browser'
export interface PrinterCfg {
  id: string
  name: string
  kind: PrinterKind
  host?: string
  port?: number
  deviceId?: string
  deviceName?: string
  usb?: { vendorId: number; productId: number; serial?: string }
  paper: Paper
  bills: boolean
  kots: boolean
  /** Kitchen stations this printer takes KOTs for. Empty means all. */
  stations: string[]
  copies: number
  cut: boolean
  drawer: boolean
  beep: boolean
  autoKot: boolean
  autoBill: boolean
  status: 'ready' | 'error' | 'unknown'
  lastError?: string
  printed: number
  day: string
}

const today = () => new Date().toISOString().slice(0, 10)
export const newPrinter = (p: Partial<PrinterCfg> & Pick<PrinterCfg, 'name' | 'kind'>): PrinterCfg => ({
  id: 'pr_' + Math.random().toString(36).slice(2, 9),
  paper: 80,
  bills: true,
  kots: true,
  stations: [],
  copies: 1,
  cut: true,
  drawer: false,
  beep: false,
  autoKot: true,
  autoBill: false,
  status: 'unknown',
  printed: 0,
  day: today(),
  port: p.kind === 'lan' ? 9100 : undefined,
  ...p
})

interface PrintState {
  printers: PrinterCfg[]
  add: (p: PrinterCfg) => void
  update: (id: string, p: Partial<PrinterCfg>) => void
  remove: (id: string) => void
}
export const usePrinters = create<PrintState>()(
  persist(
    (set) => ({
      printers: [],
      add: (p) => set((s) => ({ printers: [...s.printers, p] })),
      update: (id, p) => set((s) => ({ printers: s.printers.map((x) => (x.id === id ? { ...x, ...p } : x)) })),
      remove: (id) => set((s) => ({ printers: s.printers.filter((x) => x.id !== id) }))
    }),
    { name: 'bitechez-printers', version: 1 }
  )
)

// ---------- what this device can do ----------

/* eslint-disable @typescript-eslint/no-explicit-any */
const nav = navigator as any
export const support = {
  lan: isDesktop && !!bridge?.printers,
  system: isDesktop && !!bridge?.printers,
  bluetooth: !!nav.bluetooth,
  usb: !!nav.usb,
  browser: true
}

// ---------- Bluetooth (BLE) ----------

// GATT services used by common thermal printers (generic serial, Xprinter/Goojprt, Microchip ISSC, Nordic UART and others).
const BT_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000fee7-0000-1000-8000-00805f9b34fb',
  '0000ae30-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb'
]
const bt = new Map<string, { device: any; ch: any }>()

async function btWritable(device: any) {
  const server = device.gatt.connected ? device.gatt : await device.gatt.connect()
  const services = await server.getPrimaryServices()
  for (const s of services) {
    for (const c of await s.getCharacteristics()) {
      if (c.properties.write || c.properties.writeWithoutResponse) return c
    }
  }
  throw new Error('This Bluetooth device does not accept print data')
}

/** Opens the Bluetooth chooser listing every nearby device. Returns the device the owner picked. */
export async function pickBluetooth() {
  if (!nav.bluetooth) throw new Error('Bluetooth printing needs the BiteChez desktop app or Chrome')
  const device = await nav.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: BT_SERVICES })
  const ch = await btWritable(device)
  bt.set(device.id, { device, ch })
  return { id: device.id as string, name: (device.name as string) || 'Bluetooth printer' }
}

async function btSend(p: PrinterCfg, data: Uint8Array) {
  let conn = p.deviceId ? bt.get(p.deviceId) : undefined
  if (!conn && p.deviceId && nav.bluetooth?.getDevices) {
    const list = await nav.bluetooth.getDevices()
    const device = list.find((d: any) => d.id === p.deviceId)
    if (device) conn = { device, ch: await btWritable(device) }
  }
  if (!conn) throw new Error('Tap Reconnect to pair this Bluetooth printer again')
  if (!conn.device.gatt.connected) conn.ch = await btWritable(conn.device)
  bt.set(p.deviceId!, conn)
  const size = 180
  for (let i = 0; i < data.length; i += size) {
    const part = data.subarray(i, i + size)
    if (conn.ch.properties.writeWithoutResponse && conn.ch.writeValueWithoutResponse) await conn.ch.writeValueWithoutResponse(part)
    else await conn.ch.writeValue(part)
    await new Promise((r) => setTimeout(r, 12))
  }
}

// ---------- USB (WebUSB) ----------

const usb = new Map<string, any>()
const usbKey = (d: any) => `${d.vendorId}:${d.productId}:${d.serialNumber ?? ''}`

export async function pickUsb() {
  if (!nav.usb) throw new Error('USB printing needs the BiteChez desktop app or Chrome')
  const d = await nav.usb.requestDevice({ filters: [] })
  usb.set(usbKey(d), d)
  return { name: (d.productName as string) || 'USB printer', usb: { vendorId: d.vendorId as number, productId: d.productId as number, serial: d.serialNumber as string | undefined } }
}

async function usbSend(p: PrinterCfg, data: Uint8Array) {
  if (!p.usb) throw new Error('USB printer details missing')
  const key = `${p.usb.vendorId}:${p.usb.productId}:${p.usb.serial ?? ''}`
  let d = usb.get(key)
  if (!d && nav.usb) {
    const list = await nav.usb.getDevices()
    d = list.find((x: any) => usbKey(x) === key)
  }
  if (!d) throw new Error('Plug the printer in, then tap Reconnect')
  if (!d.opened) await d.open()
  if (d.configuration === null) await d.selectConfiguration(1)
  let target: { iface: number; ep: number } | null = null
  for (const i of d.configuration.interfaces) {
    for (const alt of i.alternates) {
      const ep = alt.endpoints.find((e: any) => e.direction === 'out' && e.type === 'bulk')
      if (ep) {
        target = { iface: i.interfaceNumber, ep: ep.endpointNumber }
        break
      }
    }
    if (target) break
  }
  if (!target) throw new Error('This USB device is not a printer')
  try {
    await d.claimInterface(target.iface)
  } catch {
    throw new Error('Windows is using this printer. Add it as an installed printer instead.')
  }
  usb.set(key, d)
  for (let i = 0; i < data.length; i += 4096) await d.transferOut(target.ep, data.subarray(i, i + 4096))
}

// ---------- browser dialog ----------

function browserPrint(html: string) {
  return new Promise<void>((resolve) => {
    const f = document.createElement('iframe')
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
    f.srcdoc = html
    f.onload = () => {
      setTimeout(() => {
        f.contentWindow?.focus()
        f.contentWindow?.print()
        setTimeout(() => (f.remove(), resolve()), 500)
      }, 50)
    }
    document.body.appendChild(f)
  })
}

// ---------- sending ----------

export async function sendTo(p: PrinterCfg, data: Uint8Array) {
  if (p.kind === 'lan') {
    if (!bridge?.printers) throw new Error('Wi-Fi and LAN printers work in the BiteChez desktop app')
    await bridge.printers.raw(p.host!, p.port ?? 9100, toB64(data))
  } else if (p.kind === 'bluetooth') await btSend(p, data)
  else if (p.kind === 'usb') await usbSend(p, data)
  else if (p.kind === 'system') {
    if (!bridge?.printers) throw new Error('Installed printers work in the BiteChez desktop app')
    const ok = await bridge.printers.html(p.deviceName!, receiptHtml(previewLines(data), p.paper), p.paper)
    if (!ok) throw new Error('The printer did not accept the job')
  } else await browserPrint(receiptHtml(previewLines(data), p.paper))
}

async function run(p: PrinterCfg, make: (p: PrinterCfg) => Uint8Array) {
  const { update } = usePrinters.getState()
  try {
    const data = make(p)
    for (let i = 0; i < Math.max(1, p.copies); i++) await sendTo(p, data)
    const cur = usePrinters.getState().printers.find((x) => x.id === p.id)
    const day = today()
    update(p.id, { status: 'ready', lastError: undefined, day, printed: (cur?.day === day ? cur.printed : 0) + 1 })
    return true
  } catch (e) {
    update(p.id, { status: 'error', lastError: e instanceof Error ? e.message : String(e) })
    return false
  }
}

export async function testPrint(p: PrinterCfg) {
  const how = { lan: `Wi-Fi/LAN ${p.host}:${p.port ?? 9100}`, bluetooth: 'Bluetooth', usb: 'USB', system: p.deviceName ?? 'Installed', browser: 'Browser' }[p.kind]
  return run({ ...p, copies: 1 }, () => testBytes(p.name, p.paper, how))
}

export async function openDrawer(p: PrinterCfg) {
  return run({ ...p, copies: 1 }, () => new Uint8Array([0x1b, 0x40, 0x1b, 0x70, 0x00, 0x19, 0xfa]))
}

function outletInfo() {
  const o = useOps.getState().outlet
  return { name: o.name, address: o.address, phone: o.phone, gstin: o.gstin, fssai: o.fssai, footer: o.billFooter, gstRate: o.gstRate }
}

export function billOf(o: Order, draft = false): ReceiptBill {
  const t = o.bill ?? totals(o.lines, o.discountPct)
  return {
    billNo: o.billNo,
    label: o.tableId ? `Table ${o.tableId}` : `${o.channel} #${o.no}`,
    at: o.paidAt ?? Date.now(),
    customer: o.customer,
    phone: o.phone,
    staff: o.staff || undefined,
    lines: o.lines.map((l) => ({ name: l.name + (l.variant ? ` (${l.variant})` : '') + (l.addOns?.length ? ` + ${l.addOns.join(', ')}` : ''), qty: l.qty, price: lineTotal(l) / Math.max(1, l.qty) })),
    subtotal: t.subtotal,
    discount: t.discount,
    discountLabel: o.discountPct ? `Discount ${o.discountPct}%` : 'Discount',
    gst: t.gst,
    total: t.total,
    payMode: o.payMode,
    draft: draft || o.status !== 'paid'
  }
}

const kotOf = (k: Kot, reprint: boolean) => ({ no: k.no, station: k.station, label: k.label, channel: k.channel, at: k.createdAt, items: k.items, note: k.note, reprint })

export const billPrinters = () => usePrinters.getState().printers.filter((p) => p.bills)
export const kotPrinters = (station: string) => usePrinters.getState().printers.filter((p) => p.kots && (!p.stations.length || p.stations.includes(station)))

/** Prints a bill on every bill printer. Returns false when none is set up (the caller falls back to the print dialog). */
export async function printBill(o: Order, opts: { draft?: boolean } = {}) {
  const list = billPrinters()
  if (!list.length) return false
  const b = billOf(o, opts.draft)
  const out = outletInfo()
  const res = await Promise.all(list.map((p) => run(p, (pp) => billBytes(b, out, { paper: pp.paper, cut: pp.cut, drawer: pp.drawer && !b.draft && o.payMode === 'Cash' }))))
  return res.some(Boolean)
}

export async function printKot(k: Kot, opts: { reprint?: boolean } = {}) {
  const list = kotPrinters(k.station)
  if (!list.length) return false
  const res = await Promise.all(list.map((p) => run(p, (pp) => kotBytes(kotOf(k, !!opts.reprint), { paper: pp.paper, cut: pp.cut, beep: pp.beep }))))
  return res.some(Boolean)
}

export function previewBill(o: Order, paper: Paper) {
  return previewLines(billBytes(billOf(o), outletInfo(), { paper }))
}
