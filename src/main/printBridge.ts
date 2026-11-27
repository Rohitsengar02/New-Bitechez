import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { randomBytes, randomInt, createHash, timingSafeEqual } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

// Print bridge: lets BiteChez running in a browser on THIS computer print silently through the desktop app.
// Browsers can't open raw printer ports, COM ports or the Windows print queue; the desktop app can.
//
// - Listens on 127.0.0.1 only, so other devices on the network can't reach it.
// - Off until the owner turns it on in the desktop app.
// - A browser must pair first with a 6-digit code shown in the desktop app (valid 5 minutes); it then gets a
//   token, sent on every request. Tokens can be revoked from the desktop app.
// - Only BiteChez web origins (and the dev server) may call it from a page (CORS), including Chrome's
//   Private Network Access preflight.
// - It only moves bytes to printers this computer can reach: LAN (raw 9100), COM ports, installed printers (raw).

export const BRIDGE_PORT = 17777
const PREFIX = '/bz-print/v1'

export type Target =
  | { kind: 'lan'; host: string; port?: number }
  | { kind: 'serial'; path: string; opts?: unknown }
  | { kind: 'winraw'; name: string }

export interface BridgeDeps {
  version: string
  statePath: string
  allowOrigin: (origin: string) => boolean
  send: (t: Target, data: Buffer) => Promise<void>
  discover: () => Promise<unknown>
  status?: (t: Target) => Promise<unknown>
  onChange?: () => void
}

interface Paired {
  id: string
  name: string
  hash: string
  created: number
  lastUsed?: number
}
interface State {
  enabled: boolean
  paired: Paired[]
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex')

export function createBridge(deps: BridgeDeps) {
  let state: State = { enabled: false, paired: [] }
  try {
    state = { ...state, ...JSON.parse(readFileSync(deps.statePath, 'utf8')) }
  } catch {
    /* first run */
  }
  const save = () => {
    try {
      writeFileSync(deps.statePath, JSON.stringify(state, null, 2))
    } catch {
      /* read-only disk: keep in memory */
    }
    deps.onChange?.()
  }
  let code: { value: string; until: number } | null = null
  let server: Server | null = null
  let lastError = ''
  let jobs = 0

  const authed = (req: IncomingMessage) => {
    const t = req.headers['x-bitechez-token']
    if (typeof t !== 'string' || t.length < 20) return null
    const h = Buffer.from(sha(t))
    const p = state.paired.find((x) => {
      const b = Buffer.from(x.hash)
      return b.length === h.length && timingSafeEqual(b, h)
    })
    if (p) p.lastUsed = Date.now()
    return p ?? null
  }

  const readBody = (req: IncomingMessage, max: number) =>
    new Promise<Record<string, unknown>>((resolve, reject) => {
      let data = ''
      req.setEncoding('utf8')
      req.on('data', (c: string) => {
        data += c
        if (data.length > max) {
          reject(new Error('too large'))
          req.destroy()
        }
      })
      req.on('end', () => {
        try {
          resolve(JSON.parse(data || '{}'))
        } catch {
          reject(new Error('bad json'))
        }
      })
      req.on('error', reject)
    })

  const target = (v: unknown): Target => {
    const t = (v ?? {}) as Record<string, unknown>
    if (t.kind === 'lan' && typeof t.host === 'string' && /^[a-zA-Z0-9.-]{1,253}$/.test(t.host)) {
      const port = Number(t.port ?? 9100)
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('bad port')
      return { kind: 'lan', host: t.host, port }
    }
    if (t.kind === 'serial' && typeof t.path === 'string') return { kind: 'serial', path: t.path, opts: t.opts }
    if (t.kind === 'winraw' && typeof t.name === 'string' && t.name.trim() && t.name.length <= 260) return { kind: 'winraw', name: t.name }
    throw new Error('bad printer')
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const origin = String(req.headers.origin ?? '')
    const okOrigin = !origin || deps.allowOrigin(origin)
    const json = (status: number, body: unknown) => {
      res.writeHead(status, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        ...(origin && okOrigin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {})
      })
      res.end(JSON.stringify(body))
    }
    if (!okOrigin) return json(403, { error: 'This website may not use the BiteChez print bridge' })
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'GET, POST',
        'Access-Control-Allow-Headers': 'Content-Type, X-BiteChez-Token',
        'Access-Control-Allow-Private-Network': 'true',
        'Access-Control-Max-Age': '600',
        Vary: 'Origin'
      })
      return res.end()
    }
    const url = (req.url ?? '').split('?')[0]
    if (!url.startsWith(PREFIX)) return json(404, { error: 'not found' })
    const path = url.slice(PREFIX.length)
    try {
      if (path === '/hello' && req.method === 'GET') return json(200, { app: 'BiteChez', version: deps.version, paired: !!authed(req) })
      if (path === '/pair' && req.method === 'POST') {
        const b = await readBody(req, 2_000)
        if (!code || Date.now() > code.until) return json(400, { error: 'No pairing code is open. In the BiteChez desktop app, open Printers > Print bridge and press Pair a browser.' })
        if (String(b.code ?? '').replace(/\D/g, '') !== code.value) return json(401, { error: 'That code is not right. Check the code shown in the desktop app.' })
        code = null
        const token = randomBytes(32).toString('base64url')
        state.paired.push({ id: randomBytes(6).toString('hex'), name: String(b.name ?? 'Browser').slice(0, 60), hash: sha(token), created: Date.now() })
        save()
        return json(200, { token })
      }
      const who = authed(req)
      if (!who) return json(401, { error: 'Not paired. Pair this browser with the desktop app first.' })
      if (path === '/discover' && req.method === 'GET') return json(200, await deps.discover())
      if (path === '/status' && req.method === 'POST' && deps.status) return json(200, await deps.status(target((await readBody(req, 4_000)).target)))
      if (path === '/print' && req.method === 'POST') {
        const b = await readBody(req, 8_000_000)
        const t = target(b.target)
        if (typeof b.b64 !== 'string' || !b.b64) return json(400, { error: 'nothing to print' })
        await deps.send(t, Buffer.from(b.b64, 'base64'))
        jobs++
        lastError = ''
        return json(200, { ok: true })
      }
      return json(404, { error: 'not found' })
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e)
      if (path === '/print') lastError = m
      return json(m === 'too large' || m === 'bad json' || m.startsWith('bad ') ? 400 : 502, { error: m })
    }
  }

  function listen() {
    if (server) return Promise.resolve()
    return new Promise<void>((resolve, reject) => {
      const s = createServer((req, res) => void handle(req, res))
      s.once('error', (e) => {
        server = null
        lastError = (e as NodeJS.ErrnoException).code === 'EADDRINUSE' ? `Port ${BRIDGE_PORT} is used by another program` : String(e)
        reject(new Error(lastError))
      })
      s.listen(BRIDGE_PORT, '127.0.0.1', () => {
        server = s
        resolve()
      })
    })
  }
  function stop() {
    server?.close()
    server = null
  }

  return {
    async start() {
      if (state.enabled) await listen().catch(() => {})
    },
    async setEnabled(on: boolean) {
      state.enabled = on
      save()
      if (on) await listen().catch(() => {})
      else stop()
      return this.info()
    },
    newCode() {
      code = { value: String(randomInt(0, 1_000_000)).padStart(6, '0'), until: Date.now() + 5 * 60_000 }
      return { code: code.value, until: code.until }
    },
    forget(id?: string) {
      state.paired = id ? state.paired.filter((p) => p.id !== id) : []
      save()
      return this.info()
    },
    info() {
      return {
        enabled: state.enabled,
        running: !!server,
        port: BRIDGE_PORT,
        jobs,
        error: lastError,
        code: code && Date.now() < code.until ? code : null,
        paired: state.paired.map(({ id, name, created, lastUsed }) => ({ id, name, created, lastUsed }))
      }
    },
    stop,
    /** For tests. */
    handle
  }
}

/** BiteChez web origins: the live site, restaurant subdomains, and local dev. */
export const bitechezOrigin = (o: string) => /^https:\/\/([a-z0-9-]+\.)*bitechez\.com$/i.test(o) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o)
