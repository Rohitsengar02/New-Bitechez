import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { bridge, isDesktop, type SerialOpts } from './platform'
import {
  billDoc, kotDoc, testDoc, toEscpos, toRaster, toCanvas, receiptPage, toB64, colsFor, defaultTemplate,
  type Doc, type Font, type LogoBits, type Paper, type ReceiptBill, type ReceiptTemplate
} from './escpos'
import { totals, lineTotal, type Order, type Kot } from '@/store/pos'
import { useOps } from '@/store/ops'

// Printers set up on this device. Each one is reached one of six ways:
//   serial     built-in or cable printer on a COM port (desktop app), raw ESC/POS
//   lan        Wi-Fi or LAN cable, raw ESC/POS on port 9100 (desktop app)
//   bluetooth  Bluetooth Low Energy, through Web Bluetooth (desktop app, Chrome on Android/Windows/Mac)
//   usb        USB without a driver, through WebUSB (desktop app, Chrome)
//   system     a printer installed in Windows/macOS, printed silently (desktop app)
//   browser    the browser's print dialog (works everywhere, as a last resort)

export type PrinterKind = 'serial' | 'lan' | 'bluetooth' | 'usb' | 'system' | 'browser'
export type RenderMode = 'text' | 'image'
export interface PrinterCfg {
  id: string
  name: string
  kind: PrinterKind
  host?: string
  port?: number
  deviceId?: string
  deviceName?: string
  usb?: { vendorId: number; productId: number; serial?: string }
  /** COM port and line settings, for kind 'serial'. */
  comPath?: string
  serial?: SerialOpts
  paper: Paper
  /** Printer font: A is the normal size, B is smaller and fits more characters on a line. */
  font: Font
  /** Characters per line. 0 uses the usual number for the paper and font. */
  cols: number
  /** text is fastest; image prints the logo, Hindi and the exact look of the preview. */
  render: RenderMode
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
  /** Blank margin on each side (mm) for installed printers and the print dialog. Unset uses 5 mm on 80 mm paper, 3 mm on 58 mm. */
  side?: number
  status: 'ready' | 'error' | 'unknown'
  lastError?: string
  printed: number
  day: string
}

const today = () => new Date().toISOString().slice(0, 10)
export const newPrinter = (p: Partial<PrinterCfg> & Pick<PrinterCfg, 'name' | 'kind'>): PrinterCfg => ({
  id: 'pr_' + Math.random().toString(36).slice(2, 9),
  paper: 80,
  font: 'a',
  cols: 0,
  render: 'text',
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
  serial: p.kind === 'serial' ? { ...defaultSerial } : undefined,
  ...p
})

export const defaultSerial: SerialOpts = { baud: 9600, dataBits: 8, stopBits: 1, parity: 'none', flow: 'none' }
export const BAUD_RATES = [9600, 19200, 38400, 57600, 115200, 4800, 2400, 230400]
export const colsOf = (p: Pick<PrinterCfg, 'paper' | 'font' | 'cols'>) => p.cols || colsFor(p.paper, p.font ?? 'a')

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
    {
      name: 'bitechez-printers',
      version: 2,
      migrate: (old, v) => {
        const st = (old ?? { printers: [] }) as { printers: PrinterCfg[] }
        if (v < 2) st.printers = (st.printers ?? []).map((p) => Object.assign({ font: 'a', cols: 0, render: 'text' }, p))
        return st as PrintState
      }
    }
  )
)

// ---------- bill and KOT template (one per device, shared by its printers) ----------

interface TemplateState {
  tpl: ReceiptTemplate
  logo: LogoBits | null
  set: (t: Partial<ReceiptTemplate>) => void
  setLogo: (l: LogoBits | null) => void
  reset: () => void
}
export const useReceipt = create<TemplateState>()(
  persist(
    (set) => ({
      tpl: defaultTemplate,
      logo: null,
      set: (t) => set((s) => ({ tpl: { ...s.tpl, ...t } })),
      setLogo: (logo) => set({ logo }),
      reset: () => set({ tpl: defaultTemplate })
    }),
    { name: 'bitechez-receipt-template', version: 1, merge: (p, c) => ({ ...c, ...(p as object), tpl: { ...defaultTemplate, ...((p as TemplateState | undefined)?.tpl ?? {}) } }) }
  )
)

// ---------- what this device can do ----------

/* eslint-disable @typescript-eslint/no-explicit-any */
const nav = navigator as any
export const support = {
  serial: isDesktop && !!bridge?.printers?.serialList,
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

async function sendBytes(p: PrinterCfg, data: Uint8Array) {
  if (p.kind === 'serial') {
    if (!bridge?.printers?.serialWrite) throw new Error('COM port printers work in the BiteChez desktop app')
    if (!p.comPath) throw new Error('Pick the COM port in printer settings')
    await bridge.printers.serialWrite(p.comPath, p.serial ?? defaultSerial, toB64(data))
  } else if (p.kind === 'lan') {
    if (!bridge?.printers) throw new Error('Wi-Fi and LAN printers work in the BiteChez desktop app')
    await bridge.printers.raw(p.host!, p.port ?? 9100, toB64(data))
  } else if (p.kind === 'bluetooth') await btSend(p, data)
  else if (p.kind === 'usb') await usbSend(p, data)
  else throw new Error('This printer takes pages, not raw data')
}

type Extra = { cut?: boolean; drawer?: boolean; beep?: boolean }

/** Sends one laid-out receipt in the printer's mode. Installed printers and the print dialog get the same image, scaled to the paper. */
export async function sendDoc(p: PrinterCfg, doc: Doc, extra: Extra = {}) {
  const logo = useReceipt.getState().logo
  const opts = { paper: p.paper, font: p.font ?? 'a', cols: doc.cols, logo, side: p.side, ...extra }
  if (p.kind === 'system' || p.kind === 'browser') {
    const page = receiptPage(doc, opts)
    if (p.kind === 'browser') return browserPrint(page.html)
    if (!bridge?.printers) throw new Error('Installed printers work in the BiteChez desktop app')
    const ok = await bridge.printers.html(p.deviceName!, page.html, p.paper, page.heightMm)
    if (!ok) throw new Error('The printer did not accept the job')
    return
  }
  await sendBytes(p, p.render === 'image' ? toRaster(doc, opts) : toEscpos(doc, opts))
}

// One job at a time per printer, so two bills never mix on the paper.
const queues = new Map<string, Promise<unknown>>()
// Recent job ids, so a double tap or an auto print racing a manual print does not print twice.
const recent = new Map<string, number>()

async function run(p: PrinterCfg, job: (p: PrinterCfg) => Promise<void>, jobId?: string) {
  const { update } = usePrinters.getState()
  if (jobId) {
    const key = p.id + '|' + jobId
    const now = Date.now()
    for (const [k, t] of recent) if (now - t > 10_000) recent.delete(k)
    if (recent.has(key)) return true
    recent.set(key, now)
  }
  const prev = queues.get(p.id) ?? Promise.resolve()
  const next = prev.catch(() => {}).then(async () => {
    try {
      try {
        await job(p)
      } catch (e) {
        // One quiet retry: the port, socket or Bluetooth link is opened again on the second try.
        if (p.kind === 'system' || p.kind === 'browser') throw e
        await new Promise((r) => setTimeout(r, 700))
        await job(p)
      }
      const cur = usePrinters.getState().printers.find((x) => x.id === p.id)
      const day = today()
      update(p.id, { status: 'ready', lastError: undefined, day, printed: (cur?.day === day ? cur.printed : 0) + 1 })
      return true
    } catch (e) {
      if (jobId) recent.delete(p.id + '|' + jobId)
      update(p.id, { status: 'error', lastError: e instanceof Error ? e.message : String(e) })
      return false
    }
  })
  queues.set(p.id, next)
  return next
}

const how = (p: PrinterCfg) =>
  ({
    serial: `${p.comPath ?? 'COM'} at ${p.serial?.baud ?? 9600} baud`,
    lan: `Wi-Fi/LAN ${p.host}:${p.port ?? 9100}`,
    bluetooth: 'Bluetooth',
    usb: 'USB',
    system: p.deviceName ?? 'Installed',
    browser: 'Browser'
  })[p.kind] + (p.render === 'image' && p.kind !== 'system' && p.kind !== 'browser' ? ', image mode' : '')

export async function testPrint(p: PrinterCfg) {
  return run(p, (pp) => sendDoc(pp, testDoc(pp.name, how(pp), pp.paper, colsOf(pp), !!useReceipt.getState().logo), { cut: pp.cut }))
}

export async function openDrawer(p: PrinterCfg) {
  if (p.kind === 'system' || p.kind === 'browser') return false
  return run(p, (pp) => sendBytes(pp, new Uint8Array([0x1b, 0x40, 0x1b, 0x70, 0x00, 0x19, 0xfa])))
}

/** Asks a COM port printer for its state: online, cover, paper. */
export async function serialStatus(p: PrinterCfg) {
  if (p.kind !== 'serial' || !p.comPath || !bridge?.printers?.serialStatus) return null
  try {
    const st = await bridge.printers.serialStatus(p.comPath, p.serial ?? defaultSerial)
    const problem = !st.answered ? '' : st.paperOut ? 'Out of paper' : st.coverOpen ? 'Cover is open' : st.online === false ? 'Printer is offline' : ''
    usePrinters.getState().update(p.id, problem ? { status: 'error', lastError: problem } : { status: st.answered ? 'ready' : p.status, lastError: undefined })
    return { ...st, problem }
  } catch (e) {
    usePrinters.getState().update(p.id, { status: 'error', lastError: e instanceof Error ? e.message : String(e) })
    return null
  }
}

export type SerialVerdict = { tone: 'success' | 'warn' | 'info'; title: string; body: string }

/**
 * After data went out on a COM port, checks whether a printer is really there. Windows accepts bytes on any open
 * COM port even with nothing attached, so "sent" alone does not mean printed.
 */
export async function confirmSerial(p: PrinterCfg): Promise<SerialVerdict> {
  const at = `${p.comPath} at ${p.serial?.baud ?? 9600} baud`
  const st = await serialStatus(p)
  if (!st) {
    const err = usePrinters.getState().printers.find((x) => x.id === p.id)?.lastError
    return { tone: 'warn', title: `${p.comPath} stopped answering`, body: err ?? 'Run Check ports in printer settings.' }
  }
  if (st.answered) return st.problem ? { tone: 'warn', title: st.problem, body: `The printer on ${p.comPath} reported it.` } : { tone: 'success', title: 'Printer confirmed', body: `The printer on ${at} is online.` }
  const sig = st.signals
  if (sig && !sig.cts && !sig.dsr && !sig.dcd) {
    const msg = `Nothing seems connected to ${p.comPath}, so the data went nowhere. This is probably not the printer's port. Use Check ports to find the right one.`
    usePrinters.getState().update(p.id, { status: 'error', lastError: msg })
    return { tone: 'warn', title: `No printer on ${p.comPath}`, body: msg }
  }
  usePrinters.getState().update(p.id, { status: 'unknown', lastError: undefined })
  return { tone: 'info', title: `Sent to ${at}`, body: 'The printer did not confirm. If no page came out, try the other baud rates, or use Check ports: the printer may be on another port or on USB.' }
}

function outletInfo() {
  const o = useOps.getState().outlet
  return { name: o.name, address: o.address, phone: o.phone, gstin: o.gstin, fssai: o.fssai, footer: o.billFooter, gstRate: o.gstRate }
}

const printedBills = (() => {
  try {
    return new Set<string>(JSON.parse(localStorage.getItem('bitechez-printed-bills') || '[]'))
  } catch {
    return new Set<string>()
  }
})()
const notePrinted = (billNo: string) => {
  printedBills.add(billNo)
  try {
    localStorage.setItem('bitechez-printed-bills', JSON.stringify([...printedBills].slice(-400)))
  } catch {
    /* storage full or blocked */
  }
}

export function billOf(o: Order, draft = false): ReceiptBill {
  const t = o.bill ?? totals(o.lines, o.discountPct)
  const isDraft = draft || o.status === 'open'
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
    draft: isDraft,
    mark: o.status === 'cancelled' ? (o.paidAt ? 'REFUND / CANCELLED' : 'CANCELLED') : !isDraft && o.billNo && printedBills.has(o.billNo) ? 'DUPLICATE COPY' : undefined
  }
}

const kotOf = (k: Kot, reprint: boolean) => ({ no: k.no, station: k.station, label: k.label, channel: k.channel, at: k.createdAt, items: k.items, note: k.note, reprint })

export const billPrinters = () => usePrinters.getState().printers.filter((p) => p.bills)
export const kotPrinters = (station: string) => {
  const all = usePrinters.getState().printers.filter((p) => p.kots)
  const match = all.filter((p) => !p.stations.length || p.stations.includes(station))
  return match.length ? match : all
}

/** Prints a bill on every bill printer. Returns false when none is set up (the caller falls back to the print dialog). */
export async function printBill(o: Order, opts: { draft?: boolean } = {}) {
  const list = billPrinters()
  if (!list.length) return false
  const b = billOf(o, opts.draft)
  const out = outletInfo()
  const { tpl, logo } = useReceipt.getState()
  const jobId = `bill:${o.id}:${b.draft ? 'draft' : b.billNo}:${o.status}`
  const res = await Promise.all(
    list.map((p) => run(p, (pp) => sendDoc(pp, billDoc(b, out, tpl, colsOf(pp), !!logo), { cut: pp.cut, drawer: pp.drawer && !b.draft && !b.mark && o.payMode === 'Cash' }), jobId))
  )
  if (res.some(Boolean) && !b.draft && o.billNo && o.status === 'paid') notePrinted(o.billNo)
  return res.some(Boolean)
}

/**
 * Prints the KOTs sent together (one per kitchen station) as ONE ticket per printer:
 * a printer that takes several of those stations gets all their items on a single slip.
 */
export async function printKots(ks: Kot[], opts: { reprint?: boolean; auto?: boolean } = {}) {
  if (!ks.length) return false
  const { tpl } = useReceipt.getState()
  const printers = usePrinters.getState().printers.filter((p) => p.kots && (!opts.auto || p.autoKot))
  const res = await Promise.all(
    printers.map((p) => {
      // A KOT whose station no printer takes still prints, on every KOT printer, so nothing is lost.
      const homeless = ks.filter((k) => !printers.some((x) => !x.stations.length || x.stations.includes(k.station)))
      const mine = ks.filter((k) => !p.stations.length || p.stations.includes(k.station) || homeless.includes(k))
      if (!mine.length) return false
      const first = mine[0]
      const nos = mine.map((k) => k.no)
      const r = {
        ...kotOf(first, !!opts.reprint),
        no: nos.length > 1 ? `${Math.min(...nos)}-${Math.max(...nos)}` : nos[0],
        station: mine.map((k) => k.station).join(' + '),
        items: mine.flatMap((k) => k.items),
        groups: mine.map((k) => ({ station: k.station, items: k.items })),
        note: mine.map((k) => k.note).find(Boolean)
      }
      const jobId = opts.reprint ? undefined : `kot:${mine.map((k) => k.id).join('+')}`
      return run(p, (pp) => sendDoc(pp, kotDoc(r, tpl, colsOf(pp)), { cut: pp.cut, beep: pp.beep }), jobId)
    })
  )
  return res.some(Boolean)
}

export async function printKot(k: Kot, opts: { reprint?: boolean } = {}) {
  const list = kotPrinters(k.station)
  if (!list.length) return false
  const { tpl } = useReceipt.getState()
  const jobId = opts.reprint ? undefined : `kot:${k.id}`
  const res = await Promise.all(list.map((p) => run(p, (pp) => sendDoc(pp, kotDoc(kotOf(k, !!opts.reprint), tpl, colsOf(pp)), { cut: pp.cut, beep: pp.beep }), jobId)))
  return res.some(Boolean)
}

// ---------- previews ----------

export const sampleBill = (gstRate: number): ReceiptBill => {
  const sub = 640
  const gst = (sub * (gstRate || 0)) / 100
  return {
    billNo: 'B-1042', label: 'Table 4', at: Date.now(), customer: 'Priya', phone: '98xxxxxx10', staff: 'Aman',
    lines: [{ name: 'Paneer Tikka', qty: 1, price: 280 }, { name: 'Butter Naan', qty: 3, price: 60 }, { name: 'Dal Makhani (Full)', qty: 1, price: 180 }],
    subtotal: sub, discount: 0, gst, total: sub + gst, payMode: 'UPI'
  }
}

/** The bill or KOT exactly as this printer will lay it out, as an image. */
export function previewImage(p: Pick<PrinterCfg, 'paper' | 'font' | 'cols'>, which: 'bill' | 'kot', tpl = useReceipt.getState().tpl) {
  const { logo } = useReceipt.getState()
  const cols = colsOf(p)
  const out = outletInfo()
  const doc =
    which === 'bill'
      ? billDoc(sampleBill(out.gstRate ?? 5), out, tpl, cols, !!logo)
      : kotDoc({ no: 57, station: 'Main', label: 'Table 4', channel: 'Dine-in', at: Date.now(), items: [{ name: 'Paneer Tikka', qty: 1, note: 'Less spicy', price: 280 }, { name: 'Butter Naan', qty: 3, price: 60 }] }, tpl, cols)
  const c = toCanvas(doc, { paper: p.paper, font: p.font ?? 'a', cols, logo })
  return { url: c.toDataURL('image/png'), width: c.width, height: c.height }
}
