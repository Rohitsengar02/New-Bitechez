import http from 'node:http'
const cfo = new Map(), rzo = new Map()
let n = 0
http.createServer((req, res) => {
  let b = ''
  req.on('data', (c) => (b += c))
  req.on('end', () => {
    res.setHeader('access-control-allow-origin', '*')
    const send = (code, o) => (res.writeHead(code, { 'content-type': 'application/json' }), res.end(JSON.stringify(o)))
    const u = new URL(req.url, 'http://x')
    let m = u.pathname.match(/^\/__pay\/(.+)$/)
    if (m) { const o = cfo.get(m[1]) ?? rzo.get(m[1]); if (!o) return send(404, {}); o.paid = true; return send(200, { ok: true }) }
    if (u.pathname === '/__state') return send(200, { cf: [...cfo.keys()], rz: [...rzo.keys()] })
    if (u.pathname.startsWith('/cf')) {
      const p = u.pathname.slice(3)
      if (req.headers['x-client-id'] !== 'CFAPP01' || req.headers['x-client-secret'] !== 'CFSECRET01') return send(401, { message: 'auth failed' })
      if (req.method === 'POST' && p === '/orders') { const o = JSON.parse(b); cfo.set(o.order_id, o); return send(200, { order_id: o.order_id, payment_session_id: 'session_' + o.order_id }) }
      m = p.match(/^\/orders\/([^/]+)(\/payments)?$/)
      if (m) { const o = cfo.get(m[1]); if (!o) return send(404, { message: 'order not found' }); if (m[2]) return send(200, o.paid ? [{ cf_payment_id: 5550001, payment_status: 'SUCCESS' }] : []); return send(200, { order_status: o.paid ? 'PAID' : 'ACTIVE', order_amount: o.order_amount }) }
      return send(404, {})
    }
    if (u.pathname.startsWith('/rz')) {
      const p = u.pathname.slice(3)
      if (req.headers.authorization !== 'Basic ' + Buffer.from('rzp_test_ABCDEF:RZSECRET').toString('base64')) return send(401, { error: { description: 'auth' } })
      if (req.method === 'GET' && p === '/orders') return send(200, { items: [] })
      if (req.method === 'POST' && p === '/orders') { const o = JSON.parse(b); const id = 'order_' + (++n) + Date.now(); rzo.set(id, o); return send(200, { id, ...o }) }
      m = p.match(/^\/orders\/([^/]+)(\/payments)?$/)
      if (m) { const o = rzo.get(m[1]); if (!o) return send(400, {}); if (m[2]) return send(200, { items: o.paid ? [{ id: 'pay_MOCK1', status: 'captured' }] : [] }); return send(200, { id: m[1], status: o.paid ? 'paid' : 'created', amount: o.amount, amount_paid: o.paid ? o.amount : 0 }) }
    }
    send(404, {})
  })
}).listen(9556, () => console.log('gw mock 9556'))
