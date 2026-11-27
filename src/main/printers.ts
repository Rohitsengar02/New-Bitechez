import { app, BrowserWindow, ipcMain, session } from 'electron'
import { join } from 'node:path'
import { Socket } from 'node:net'
import { networkInterfaces } from 'node:os'
import { windowsPrinters, write as serialWrite, status as serialStatus, list as serialList, validPath, validOpts } from './serial'
import { createBridge, bitechezOrigin } from './printBridge'
import { rawPrint, rawStatus } from './winraw'

// Printer support for the desktop app:
// - Wi-Fi / LAN: finds ESC/POS printers by scanning the local network for port 9100 (and 4370/515/631 as hints), sends raw bytes over TCP.
// - USB / installed printers: lists the printers Windows/macOS know, prints a receipt page to one silently.
// - Bluetooth and USB (raw): the renderer uses Web Bluetooth / WebUSB; here we feed the device chooser so it shows our own list.

const RAW_PORT = 9100

function localSubnets() {
  const out: { base: string; self: string; iface: string }[] = []
  for (const [name, list] of Object.entries(networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family !== 'IPv4' || a.internal) continue
      const p = a.address.split('.')
      // Skip link-local and very large virtual networks.
      if (p[0] === '169' && p[1] === '254') continue
      out.push({ base: `${p[0]}.${p[1]}.${p[2]}`, self: a.address, iface: name })
    }
  }
  const seen = new Set<string>()
  return out.filter((s) => (seen.has(s.base) ? false : (seen.add(s.base), true)))
}

export function probe(host: string, port: number, timeout = 450) {
  return new Promise<boolean>((resolve) => {
    const s = new Socket()
    let done = false
    const end = (ok: boolean) => {
      if (done) return
      done = true
      s.destroy()
      resolve(ok)
    }
    s.setTimeout(timeout)
    s.once('connect', () => end(true))
    s.once('timeout', () => end(false))
    s.once('error', () => end(false))
    s.connect(port, host)
  })
}

export async function scanLan(extra?: string) {
  const subnets = localSubnets()
  const bases = new Set(subnets.map((s) => s.base))
  if (extra && /^\d+\.\d+\.\d+$/.test(extra)) bases.add(extra)
  const hosts: string[] = []
  for (const b of bases) for (let i = 1; i < 255; i++) hosts.push(`${b}.${i}`)
  const found: { host: string; port: number }[] = []
  let i = 0
  const worker = async () => {
    while (i < hosts.length) {
      const h = hosts[i++]
      if (await probe(h, RAW_PORT)) found.push({ host: h, port: RAW_PORT })
    }
  }
  await Promise.all(Array.from({ length: 96 }, worker))
  return { subnets: [...bases], found: found.sort((a, b) => Number(a.host.split('.')[3]) - Number(b.host.split('.')[3])) }
}

export function sendRaw(host: string, port: number, data: Buffer) {
  return new Promise<void>((resolve, reject) => {
    const s = new Socket()
    s.setTimeout(6000)
    s.once('timeout', () => (s.destroy(), reject(new Error('Printer did not answer'))))
    s.once('error', (e) => reject(e))
    s.connect(port, host, () => {
      s.end(data, () => resolve())
    })
  })
}

async function printHtml(deviceName: string, html: string, widthMm: number, heightMm = 297) {
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } })
  try {
    await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
    return await new Promise<boolean>((resolve) =>
      w.webContents.print(
        { silent: true, deviceName, printBackground: false, landscape: false, margins: { marginType: 'none' }, pageSize: { width: widthMm * 1000, height: Math.round(heightMm * 1000) } },
        (ok) => resolve(ok)
      )
    )
  } finally {
    w.destroy()
  }
}

type Pick = { id: string; name: string }
let pendingPick: { kind: 'bluetooth' | 'usb'; cb: (id: string) => void; list: Pick[] } | null = null

export function registerPrinterIpc(getWin: () => BrowserWindow | null) {
  const host = (v: unknown) => {
    if (typeof v !== 'string' || !/^[a-zA-Z0-9.-]{1,253}$/.test(v)) throw new Error('bad host')
    return v
  }
  const port = (v: unknown) => {
    const n = Number(v ?? RAW_PORT)
    if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error('bad port')
    return n
  }
  ipcMain.handle('printers:scan', (_e, extra) => scanLan(typeof extra === 'string' ? extra : undefined))
  ipcMain.handle('printers:probe', (_e, h, p) => probe(host(h), port(p), 1500))
  ipcMain.handle('printers:raw', async (_e, h, p, b64) => {
    if (typeof b64 !== 'string' || b64.length > 4_000_000) throw new Error('bad data')
    await sendRaw(host(h), port(p), Buffer.from(b64, 'base64'))
    return true
  })
  ipcMain.handle('printers:system', async () => {
    const w = getWin()
    if (!w) return []
    const [list, win] = await Promise.all([w.webContents.getPrintersAsync(), windowsPrinters()])
    return list.map((p) => {
      const extra = win.find((x) => x.name === p.name)
      return { name: p.name, displayName: p.displayName || p.name, isDefault: !!(p as { isDefault?: boolean }).isDefault, driver: extra?.driver, port: extra?.port }
    })
  })
  ipcMain.handle('printers:html', (_e, device, html, width, height) => {
    if (typeof device !== 'string' || typeof html !== 'string' || html.length > 8_000_000) throw new Error('bad argument')
    const h = Number(height)
    return printHtml(device, html, Number(width) === 58 ? 58 : 80, Number.isFinite(h) && h >= 40 && h <= 3000 ? h : 297)
  })
  // Device chooser for Web Bluetooth / WebUSB: the renderer shows the list and answers with an id ('' cancels).
  ipcMain.handle('printers:pick', (_e, id) => {
    if (!pendingPick) return false
    const p = pendingPick
    pendingPick = null
    p.cb(typeof id === 'string' ? id : '')
    return true
  })
}

export function attachDeviceChooser(win: BrowserWindow) {
  win.webContents.on('select-bluetooth-device', (event, devices, callback) => {
    event.preventDefault()
    const list = devices.map((d) => ({ id: d.deviceId, name: d.deviceName || 'Unnamed device' }))
    // Chromium calls this again as more devices are discovered; keep the latest callback.
    pendingPick = { kind: 'bluetooth', cb: callback, list }
    win.webContents.send('printers:devices', { kind: 'bluetooth', list })
  })
  const ses = session.defaultSession
  ses.on('select-usb-device', (event, details, callback) => {
    event.preventDefault()
    const list = details.deviceList.map((d) => ({ id: d.deviceId, name: d.productName || `USB ${d.vendorId.toString(16)}:${d.productId.toString(16)}` }))
    pendingPick = { kind: 'usb', cb: (id) => callback(id || undefined), list }
    win.webContents.send('printers:devices', { kind: 'usb', list })
  })
  // Lets the app reopen a USB printer it was given before, without asking again.
  ses.setDevicePermissionHandler((d) => d.deviceType === 'usb' || d.deviceType === 'serial')
}

/** Raw ESC/POS into an installed printer's print queue (see winraw.ts). */
export function registerRawIpc() {
  const name = (v: unknown) => {
    if (typeof v !== 'string' || !v.trim() || v.length > 260) throw new Error('bad printer name')
    return v
  }
  ipcMain.handle('printers:winraw', async (_e, printer, b64, doc) => {
    if (typeof b64 !== 'string' || b64.length > 6_000_000) throw new Error('bad data')
    await rawPrint(name(printer), Buffer.from(b64, 'base64'), typeof doc === 'string' ? doc.slice(0, 80) : undefined)
    return true
  })
  ipcMain.handle('printers:winraw-status', (_e, printer) => rawStatus(name(printer)))
}

/** The print bridge for BiteChez in a browser on this computer (see printBridge.ts). */
export function registerBridgeIpc(getWin: () => BrowserWindow | null) {
  const bridge = createBridge({
    version: app.getVersion(),
    statePath: join(app.getPath('userData'), 'print-bridge.json'),
    allowOrigin: bitechezOrigin,
    send: async (t, data) => {
      if (t.kind === 'lan') return sendRaw(t.host, t.port ?? RAW_PORT, data)
      if (t.kind === 'serial') return void (await serialWrite(validPath(t.path), validOpts(t.opts), data))
      return rawPrint(t.name, data)
    },
    status: async (t) => {
      if (t.kind === 'lan') return { reachable: await probe(t.host, t.port ?? RAW_PORT, 1500) }
      if (t.kind === 'serial') return serialStatus(validPath(t.path), validOpts(t.opts))
      return rawStatus(t.name)
    },
    discover: async () => {
      const w = getWin()
      const [lan, com, sys, win] = await Promise.all([
        scanLan(),
        serialList().catch(() => []),
        w ? w.webContents.getPrintersAsync() : Promise.resolve([]),
        windowsPrinters()
      ])
      return {
        lan: lan.found,
        serial: com,
        system: sys.map((p) => ({ name: p.name, displayName: p.displayName || p.name, isDefault: !!(p as { isDefault?: boolean }).isDefault, driver: win.find((x) => x.name === p.name)?.driver, port: win.find((x) => x.name === p.name)?.port })),
        raw: process.platform === 'win32' || process.platform === 'darwin' || process.platform === 'linux'
      }
    },
    onChange: () => getWin()?.webContents.send('bridge:changed')
  })
  void bridge.start()
  ipcMain.handle('bridge:info', () => bridge.info())
  ipcMain.handle('bridge:set', (_e, on) => bridge.setEnabled(on === true))
  ipcMain.handle('bridge:code', () => bridge.newCode())
  ipcMain.handle('bridge:forget', (_e, id) => bridge.forget(typeof id === 'string' ? id : undefined))
  app.on('before-quit', () => bridge.stop())
}
