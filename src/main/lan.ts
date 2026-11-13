import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { readFile } from 'node:fs/promises'
import { networkInterfaces } from 'node:os'
import { join, normalize, extname } from 'node:path'

// Bridge mode: a tiny server on the restaurant Wi-Fi so guests' phones can order from the table QR
// with no internet. Serves the bundled UI and a 4-endpoint JSON API. Nothing leaves the LAN.

export const LAN_PORT = 7777
let menuJson = '[]'
let statusMap: Record<string, string> = {}

export const setMenu = (json: string) => (menuJson = json)
export const setStatus = (json: string) => {
  try {
    statusMap = JSON.parse(json)
  } catch {
    /* ignore */
  }
}

export function lanAddress(): string | null {
  for (const list of Object.values(networkInterfaces()))
    for (const n of list ?? []) if (n.family === 'IPv4' && !n.internal) return n.address
  return null
}

const types: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' }

function body(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let data = ''
    req.on('data', (c) => {
      data += c
      if (data.length > 64_000) reject(new Error('too large'))
    })
    req.on('end', () => {
      try {
        resolve(JSON.parse(data || '{}'))
      } catch (e) {
        reject(e)
      }
    })
  })
}

const json = (res: ServerResponse, code: number, obj: unknown) => {
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  res.end(JSON.stringify(obj))
}

const tableOk = (t: unknown) => typeof t === 'string' && /^[A-Z]{1,2}\d{1,3}$/.test(t)

export function startLanServer(rendererDir: string, onEvent: (e: unknown) => void) {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://local')
    try {
      if (url.pathname === '/api/menu') return json(res, 200, JSON.parse(menuJson))
      if (url.pathname === '/api/qr/status') return json(res, 200, { stage: statusMap[url.searchParams.get('ref') ?? ''] ?? null })
      if (req.method === 'POST' && (url.pathname === '/api/qr/order' || url.pathname === '/api/qr/request')) {
        const e = (await body(req)) as { type?: string; table?: string; lines?: unknown[] }
        if (!tableOk(e.table)) return json(res, 400, { error: 'bad table' })
        if (url.pathname.endsWith('order') && (!Array.isArray(e.lines) || e.lines.length === 0 || e.lines.length > 50)) return json(res, 400, { error: 'bad order' })
        onEvent({ ...e, at: Date.now() })
        return json(res, 200, { ok: true })
      }
      // static UI
      const rel = normalize(url.pathname === '/' ? '/index.html' : url.pathname).replace(/^(\.\.[/\\])+/, '')
      const file = join(rendererDir, rel)
      if (!file.startsWith(rendererDir)) return json(res, 403, { error: 'forbidden' })
      const data = await readFile(file).catch(() => readFile(join(rendererDir, 'index.html')))
      res.writeHead(200, { 'content-type': types[extname(file)] ?? 'text/html; charset=utf-8' })
      res.end(data)
    } catch {
      json(res, 500, { error: 'server error' })
    }
  })
  server.on('error', (e) => console.warn('[bitechez] LAN server not started:', e.message))
  server.listen(LAN_PORT, '0.0.0.0')
  return server
}
