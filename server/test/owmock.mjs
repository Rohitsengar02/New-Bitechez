// Mock OpenWA gateway for test/waflows.test.mjs: records sends at /_sent.
// Mock OpenWA: records sends, lets the test fire webhooks.
import http from 'node:http'
import { createHmac } from 'node:crypto'
const sessions = new Map(); const sent = []; const hooks = []
let n = 0
const srv = http.createServer(async (req, res) => {
  let b = ''; for await (const c of req) b += c
  const body = b ? JSON.parse(b) : {}
  const j = (code, d) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(d)) }
  const u = req.url
  if (u === '/_sent') return j(200, sent)
  if (u === '/_hooks') return j(200, hooks)
  if (u === '/_reset') { sent.length = 0; return j(200, {}) }
  if (req.headers['x-api-key'] !== 'testkey') return j(401, { message: 'no key' })
  let m
  if (req.method === 'POST' && u === '/api/sessions') { const id = 's' + (++n); const s = { id, name: body.name, status: 'created', phone: null, pushName: null }; sessions.set(id, s); return j(201, s) }
  if (req.method === 'GET' && u === '/api/sessions') return j(200, [...sessions.values()])
  if ((m = u.match(/^\/api\/sessions\/(\w+)\/start$/))) { const s = sessions.get(m[1]); s.status = 'ready'; s.phone = '919000000001'; s.pushName = 'Test'; return j(200, s) }
  if ((m = u.match(/^\/api\/sessions\/(\w+)\/webhooks$/))) { if (req.method === 'GET') return j(200, hooks.filter((h) => h.sessionId === m[1])); const h = { id: 'h' + hooks.length, sessionId: m[1], ...body }; hooks.push(h); return j(201, h) }
  if ((m = u.match(/^\/api\/sessions\/(\w+)\/webhooks\/(\w+)$/))) { const h = hooks.find((x) => x.id === m[2]); Object.assign(h, body); return j(200, h) }
  if ((m = u.match(/^\/api\/sessions\/(\w+)\/contacts\/([^/]+)\/phone$/))) return j(200, { contactId: decodeURIComponent(m[2]), phone: '919811122233' })
  if ((m = u.match(/^\/api\/sessions\/(\w+)\/messages\/send-(\w+)$/))) { sent.push({ type: m[2], ...body, base64: body.base64 ? body.base64.length : undefined, pdf: body.base64 ? Buffer.from(body.base64, 'base64').toString('latin1').slice(0, 8) : undefined }); return j(201, { messageId: 'mid' + sent.length }) }
  if ((m = u.match(/^\/api\/sessions\/(\w+)$/))) return j(200, sessions.get(m[1]))
  j(404, { message: 'nf ' + u })
})
srv.listen(2785, () => console.log('mock openwa on 2785'))
