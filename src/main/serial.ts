import { ipcMain } from 'electron'
import type { SerialPort as SP } from 'serialport'

// Built-in thermal printers on POS terminals usually sit on a COM port (often a CH340 USB-serial chip).
// Only one program can hold a COM port, so we open it per job queue and close it after a short idle time,
// which also gives automatic reconnection: a failed write closes the port and the next try opens it again.

export type SerialOpts = { baud: number; dataBits: 7 | 8; stopBits: 1 | 2; parity: 'none' | 'even' | 'odd'; flow: 'none' | 'rtscts' | 'xonxoff' }
const BAUDS = [2400, 4800, 9600, 19200, 38400, 57600, 115200, 230400]
const IDLE_MS = 20_000

let mod: typeof import('serialport') | null = null
async function lib() {
  if (!mod) mod = await import('serialport')
  return mod
}

const validPath = (v: unknown) => {
  if (typeof v !== 'string' || !(/^COM\d{1,3}$/i.test(v) || /^\/dev\/(tty|cu)[\w.-]{1,40}$/.test(v))) throw new Error('bad port')
  return v
}
const validOpts = (v: unknown): SerialOpts => {
  const o = (v ?? {}) as Partial<SerialOpts>
  const baud = Number(o.baud ?? 9600)
  if (!BAUDS.includes(baud)) throw new Error('bad baud rate')
  return {
    baud,
    dataBits: o.dataBits === 7 ? 7 : 8,
    stopBits: o.stopBits === 2 ? 2 : 1,
    parity: o.parity === 'even' || o.parity === 'odd' ? o.parity : 'none',
    flow: o.flow === 'rtscts' || o.flow === 'xonxoff' ? o.flow : 'none'
  }
}
const sameOpts = (a: SerialOpts, b: SerialOpts) => a.baud === b.baud && a.dataBits === b.dataBits && a.stopBits === b.stopBits && a.parity === b.parity && a.flow === b.flow

type Held = { port: SP; opts: SerialOpts; timer?: NodeJS.Timeout }
const held = new Map<string, Held>()
const queues = new Map<string, Promise<unknown>>()

/** Runs jobs for one port one after another, so bills and KOTs never mix on the paper. */
function enqueue<T>(path: string, job: () => Promise<T>): Promise<T> {
  const prev = queues.get(path) ?? Promise.resolve()
  const next = prev.catch(() => {}).then(job)
  queues.set(path, next)
  return next
}

function close(path: string) {
  const h = held.get(path)
  if (!h) return Promise.resolve()
  held.delete(path)
  clearTimeout(h.timer)
  return new Promise<void>((r) => (h.port.isOpen ? h.port.close(() => r()) : r()))
}

const friendly = (e: unknown, path: string) => {
  const m = e instanceof Error ? e.message : String(e)
  if (/access denied|busy|EBUSY|resource busy/i.test(m)) return new Error(`${path} is in use by another program. Close the other POS software and try again.`)
  if (/file not found|cannot find|ENOENT|no such file/i.test(m)) return new Error(`${path} was not found. Check the printer cable, then scan again.`)
  return new Error(`${path}: ${m}`)
}

async function open(path: string, opts: SerialOpts) {
  const h = held.get(path)
  if (h && h.port.isOpen && sameOpts(h.opts, opts)) return h
  await close(path)
  const { SerialPort } = await lib()
  const port = await new Promise<SP>((resolve, reject) => {
    const p = new SerialPort(
      { path, baudRate: opts.baud, dataBits: opts.dataBits, stopBits: opts.stopBits, parity: opts.parity, rtscts: opts.flow === 'rtscts', xon: opts.flow === 'xonxoff', xoff: opts.flow === 'xonxoff', autoOpen: false },
    )
    p.open((err) => (err ? reject(friendly(err, path)) : resolve(p)))
  })
  port.on('error', () => void close(path))
  port.on('close', () => held.get(path)?.port === port && held.delete(path))
  const n: Held = { port, opts }
  held.set(path, n)
  return n
}

const keepAlive = (path: string) => {
  const h = held.get(path)
  if (!h) return
  clearTimeout(h.timer)
  h.timer = setTimeout(() => void close(path), IDLE_MS)
}

function writeAll(port: SP, data: Buffer, baud: number) {
  // Ten bits per byte on the wire, plus room for the printer to keep up.
  const ms = 10_000 + ((data.length * 10) / baud) * 1000 * 1.6
  return new Promise<void>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('The printer stopped taking data (check paper, cover and cable)')), ms)
    port.write(data, (err) => {
      if (err) return (clearTimeout(t), reject(err))
      port.drain((e) => (clearTimeout(t), e ? reject(e) : resolve()))
    })
  })
}

async function write(path: string, opts: SerialOpts, data: Buffer) {
  return enqueue(path, async () => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const h = await open(path, opts)
        await writeAll(h.port, data, opts.baud)
        keepAlive(path)
        return true
      } catch (e) {
        await close(path)
        if (attempt === 1) throw e instanceof Error && e.message.startsWith(path) ? e : friendly(e, path)
        await new Promise((r) => setTimeout(r, 400))
      }
    }
    return false
  })
}

/** Sends DLE EOT n and waits for the one status byte the printer answers with. */
function ask(port: SP, n: number, wait = 350) {
  return new Promise<number | null>((resolve) => {
    let done = false
    const onData = (d: Buffer) => finish(d[d.length - 1])
    const finish = (b: number | null) => {
      if (done) return
      done = true
      clearTimeout(t)
      port.off('data', onData)
      resolve(b)
    }
    const t = setTimeout(() => finish(null), wait)
    port.on('data', onData)
    port.write(Buffer.from([0x10, 0x04, n]))
  })
}

async function status(path: string, opts: SerialOpts) {
  return enqueue(path, async () => {
    try {
      const h = await open(path, opts)
      const s1 = await ask(h.port, 1)
      if (s1 === null) return { answered: false }
      const s2 = await ask(h.port, 2)
      const s4 = await ask(h.port, 4)
      keepAlive(path)
      return {
        answered: true,
        online: (s1 & 0x08) === 0,
        coverOpen: s2 !== null && (s2 & 0x04) !== 0,
        paperLow: s4 !== null && (s4 & 0x0c) !== 0,
        paperOut: s4 !== null && (s4 & 0x60) !== 0
      }
    } catch (e) {
      await close(path)
      throw e instanceof Error && e.message.startsWith(path) ? e : friendly(e, path)
    }
  })
}

async function list() {
  const { SerialPort } = await lib()
  const ports = await SerialPort.list()
  return ports.map((p) => {
    const vid = (p.vendorId ?? '').toLowerCase()
    const chip = vid === '1a86' ? 'CH340' : vid === '067b' ? 'Prolific' : vid === '0403' ? 'FTDI' : vid === '10c4' ? 'CP210x' : ''
    return { path: p.path, manufacturer: p.manufacturer ?? '', chip, vendorId: p.vendorId ?? '', productId: p.productId ?? '', friendly: (p as { friendlyName?: string }).friendlyName ?? '' }
  })
}

/** Tries each port and common baud rate until a printer answers a status request. */
async function detect(paths: string[]) {
  const found: { path: string; baud: number }[] = []
  const tried: { path: string; error?: string }[] = []
  for (const path of paths) {
    let hit = 0
    let error: string | undefined
    for (const baud of [9600, 19200, 38400, 115200, 57600]) {
      try {
        const res = await status(path, { baud, dataBits: 8, stopBits: 1, parity: 'none', flow: 'none' })
        if (res.answered) {
          hit = baud
          break
        }
      } catch (e) {
        error = e instanceof Error ? e.message : String(e)
        if (/in use|not found/.test(error)) break
      }
    }
    await close(path)
    if (hit) found.push({ path, baud: hit })
    tried.push({ path, error: hit ? undefined : error })
  }
  return { found, tried }
}

export function registerSerialIpc() {
  ipcMain.handle('printers:serial-list', () => list())
  ipcMain.handle('printers:serial-write', async (_e, path, opts, b64) => {
    if (typeof b64 !== 'string' || b64.length > 6_000_000) throw new Error('bad data')
    return write(validPath(path), validOpts(opts), Buffer.from(b64, 'base64'))
  })
  ipcMain.handle('printers:serial-status', (_e, path, opts) => status(validPath(path), validOpts(opts)))
  ipcMain.handle('printers:serial-detect', (_e, paths) => {
    if (!Array.isArray(paths) || paths.length > 32) throw new Error('bad ports')
    return detect(paths.map(validPath))
  })
  ipcMain.handle('printers:serial-release', (_e, path) => close(validPath(path)))
}

export const releaseAllSerial = () => Promise.all([...held.keys()].map(close))
