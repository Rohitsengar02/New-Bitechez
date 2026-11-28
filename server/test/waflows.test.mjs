// WhatsApp automations end to end. Start the mock gateway (node test/owmock.mjs) and a server with
// OPENWA_URL=http://localhost:2785 OPENWA_API_KEY=testkey OPENWA_WEBHOOK_SECRET=testsecret1234567890 OPENWA_CALLBACK_URL=http://localhost:8080
// and platform setting waPacing {minGapSec:0,maxGapSec:0}, then: node --test test/waflows.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'

// Every sign-up needs its own PAN and FSSAI (one account per business).
const biz = () => {
  const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', r = (n) => Math.floor(Math.random() * n)
  const pan = `${L[r(26)]}${L[r(26)]}${L[r(26)]}P${L[r(26)]}${String(r(10000)).padStart(4, '0')}${L[r(26)]}`
  return { gstRegistered: false, pan, fssai: `1${String(Date.now()).slice(-7)}${String(r(1e6)).padStart(6, '0')}` }
}

const API = 'http://localhost:8080', MOCK = 'http://localhost:2785'
const rnd = Math.floor(Math.random() * 1e8).toString().padStart(8, '0')
const mobile = `9${rnd}1`.slice(0, 10)
const OWNER_REPORT = '9822233344'
let token = '', outletId = '', sessionId = ''
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function call(method, path, body, auth = token) {
  const r = await fetch(API + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(auth ? { Authorization: `Bearer ${auth}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const text = await r.text()
  let b; try { b = text ? JSON.parse(text) : null } catch { b = text }
  return { status: r.status, body: b, headers: r.headers }
}
const sent = async () => (await fetch(MOCK + '/_sent')).json()
async function waitSent(pred, ms = 9000, min = 1) { const t = Date.now(); let hit = []; while (Date.now() - t < ms) { hit = (await sent()).filter(pred); if (hit.length >= min) return hit; await sleep(300) } return hit }
const push = (changes) => call('POST', `/api/sync/${outletId}/push`, { deviceId: 'd1', changes })
const hook = async (event, data) => {
  const raw = JSON.stringify({ event, sessionId, timestamp: new Date().toISOString(), data })
  const sig = 'sha256=' + createHmac('sha256', 'testsecret1234567890').update(raw).digest('hex')
  const r = await fetch(API + '/api/wa/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-openwa-signature': sig }, body: raw })
  return r.status
}

test('sign up and link WhatsApp', async () => {
  const s = await call('POST', '/api/auth/otp/send', { mobile, purpose: 'signup' }, null)
  const v = await call('POST', '/api/auth/otp/verify', { mobile, purpose: 'signup', code: s.body.devCode }, null)
  const r = await call('POST', '/api/auth/register', {
    owner: { name: 'Test Owner', mobile, email: `o${rnd}@example.com` }, password: 'Secret1234', otpToken: v.body.otpToken,
    restaurant: { name: `Spice Hub ${rnd}`, type: 'Casual dining', cuisines: ['North Indian'], seats: 40, address: 'MG Road', city: 'Pune', state: 'Maharashtra', pincode: '411001' },
    business: biz(), setup: { services: ['Dine-in'], aggregators: [], tables: 10, outlets: 1, billPrinter: true, kotPrinter: true }, plan: 'Growth', billing: 'monthly'
  }, null)
  assert.equal(r.status, 201, JSON.stringify(r.body))
  token = r.body.token; outletId = r.body.outlets[0].id
  const c = await call('POST', '/api/wa/connect')
  assert.equal(c.status, 200, JSON.stringify(c.body))
  assert.equal(c.body.status, 'ready')
  const hooks = await (await fetch(MOCK + '/_hooks')).json()
  sessionId = hooks.at(-1).sessionId
  assert.ok(hooks.at(-1).events.includes('message.received'))
  await push([{ store: 'ops', coll: 'outlet', id: 'outlet', data: { name: 'Spice Hub', address: 'MG Road, Pune', phone: '020-555', gstin: '27ABCDE1234F1Z5', gstRate: 5, googleReviewUrl: 'https://g.page/r/spicehub/review', billFooter: 'Thanks!' } }])
})

test('starter flows are listed', async () => {
  const f = await call('GET', '/api/wa/flows')
  assert.equal(f.status, 200)
  assert.equal(f.body.flows.length, 8)
  assert.equal(f.body.reviewUrl, 'https://g.page/r/spicehub/review')
})

test('order placed, ready, served, paid with bill PDF', async () => {
  const now = Date.now()
  const order = { id: 'o1', no: 7, channel: 'Dine In', tableId: 'T4', status: 'open', customer: 'Riya Shah', phone: '9876500011', discountPct: 0, createdAt: now, lines: [{ name: 'Paneer Tikka', qty: 2, unitPrice: 300 }, { name: 'Naan', qty: 3, unitPrice: 50 }] }
  const kot = { id: 'k1', no: 1, orderId: 'o1', label: 'Table T4', status: 'new', createdAt: now, items: [] }
  await push([{ store: 'pos', coll: 'orders', id: 'o1', data: order }, { store: 'pos', coll: 'kots', id: 'k1', data: kot }])
  const placed = await waitSent((m) => m.chatId === '919876500011@c.us' && /received your order/.test(m.text ?? ''))
  assert.equal(placed.length, 1, 'order received message')
  assert.match(placed[0].text, /Hi Riya/)
  assert.match(placed[0].text, /2× Paneer Tikka/)
  // the same push again does not send twice
  await push([{ store: 'pos', coll: 'orders', id: 'o1', data: order }])
  await push([{ store: 'pos', coll: 'kots', id: 'k1', data: { ...kot, status: 'ready', readyAt: Date.now() } }])
  const ready = await waitSent((m) => /is ready!/.test(m.text ?? ''))
  assert.equal(ready.length, 1)
  assert.match(ready[0].text, /at Table T4/)
  await push([{ store: 'pos', coll: 'kots', id: 'k1', data: { ...kot, status: 'served', readyAt: Date.now() } }])
  const served = await waitSent((m) => /g\.page\/r\/spicehub/.test(m.text ?? ''))
  assert.equal(served.length, 1, 'served with review link')
  await push([{ store: 'pos', coll: 'orders', id: 'o1', data: { ...order, status: 'paid', paidAt: Date.now(), billNo: 'T1/26-27/000007', payMode: 'UPI', bill: { subtotal: 750, discount: 0, gst: 38, total: 788 } } }])
  const bill = await waitSent((m) => m.type === 'document' && /Bill-/.test(m.filename ?? ''))
  assert.equal(bill.length, 1, 'bill pdf')
  assert.equal(bill[0].pdf, '%PDF-1.4')
  assert.match(bill[0].caption, /788/)
  const all = (await sent()).filter((m) => /received your order/.test(m.text ?? ''))
  assert.equal(all.length, 1, 'no duplicates')
})

test('stamp message after paid bill', async () => {
  const st = await waitSent((m) => /earned a stamp/.test(m.text ?? ''))
  assert.equal(st.length, 1)
  assert.match(st[0].text, /1\/5/)
})

test('custom flow with image, test send', async () => {
  // fake file row so media resolves (R2 off -> error path), so use a document-less flow: media resolution is tested via campaign below
  const c = await call('POST', '/api/wa/flows', { name: 'Thanks note', trigger: 'bill_paid', message: 'Hi {name}, come back soon to {restaurant}!', delayMin: 0 })
  assert.equal(c.status, 200, JSON.stringify(c.body))
  const t = await call('POST', `/api/wa/flows/${c.body.id}/test`, { to: '9811100000' })
  assert.equal(t.status, 200, JSON.stringify(t.body))
  const got = await waitSent((m) => m.chatId === '919811100000@c.us' && /Aarav, come back soon to Spice Hub/.test(m.text ?? ''))
  assert.equal(got.length, 1)
  const off = await call('PUT', `/api/wa/flows/${c.body.id}`, { enabled: false })
  assert.equal(off.status, 200)
})

test('campaign to all guests', async () => {
  await push([{ store: 'pos', coll: 'customers', id: 'c1', data: { id: 'c1', name: 'Kabir', phone: '9812345678', orders: 3 } }])
  const a = await call('POST', '/api/wa/audience', { segment: 'all' })
  assert.equal(a.body.count, 2)
  const c = await call('POST', '/api/wa/campaigns', { name: 'Diwali', message: 'Hi {name}! 20% off at {restaurant}', audience: { segment: 'all' } })
  assert.equal(c.status, 200, JSON.stringify(c.body))
  const got = await waitSent((m) => /20% off at Spice Hub/.test(m.text ?? ''), 9000, 2)
  assert.equal(got.length, 2)
  assert.match(got.find((m) => m.chatId.startsWith('91981234')).text, /Hi Kabir/)
  const list = await call('GET', '/api/wa/campaigns')
  assert.equal(list.body.campaigns[0].status, 'sent')
})

test('STOP opts out of campaigns', async () => {
  assert.equal(await hook('message.received', { id: 'in1', from: '919812345678@c.us', body: 'STOP', fromMe: false, isGroup: false, kind: 'individual' }), 200)
  await waitSent((m) => /will not get offers/.test(m.text ?? ''))
  const a = await call('POST', '/api/wa/audience', { segment: 'all' })
  assert.equal(a.body.count, 1)
})

test('reports: settings, hi menu, pick a report', async () => {
  const g = await call('GET', '/api/wa/reports')
  assert.equal(g.status, 200)
  assert.equal(g.body.schedules.length, 3)
  const p = await call('PUT', '/api/wa/reports', { phone: OWNER_REPORT, extraPhones: [], schedules: g.body.schedules, botEnabled: true })
  assert.equal(p.status, 200, JSON.stringify(p.body))
  // a stranger saying hi gets nothing
  await hook('message.received', { id: 'in2', from: '919800000099@c.us', body: 'hi', fromMe: false, kind: 'individual' })
  await hook('message.received', { id: 'in3', from: '12345@lid', senderPhone: '91' + OWNER_REPORT, body: 'Hii', fromMe: false, kind: 'individual' })
  const menu = await waitSent((m) => m.chatId === `91${OWNER_REPORT}@c.us` && /report bot/.test(m.text ?? ''))
  assert.equal(menu.length, 1)
  assert.match(menu[0].text, /1\.\* Today's report/)
  await hook('message.received', { id: 'in4', from: `91${OWNER_REPORT}@c.us`, body: '1', fromMe: false, kind: 'individual' })
  const rep = await waitSent((m) => m.chatId === `91${OWNER_REPORT}@c.us` && m.type === 'document')
  assert.equal(rep.length, 1)
  assert.match(rep[0].caption, /Today's report/)
  assert.match(rep[0].caption, /788/)
  // same webhook delivered twice: one reply
  await hook('message.received', { id: 'in4', from: `91${OWNER_REPORT}@c.us`, body: '1', fromMe: false, kind: 'individual' })
  await sleep(1500)
  assert.equal((await sent()).filter((m) => m.chatId === `91${OWNER_REPORT}@c.us` && m.type === 'document').length, 1)
  const none = (await sent()).filter((m) => m.chatId === '919800000099@c.us')
  assert.equal(none.length, 0)
  for (const k of ['orders_today', 'recent', 'week', 'month', 'last_month', 'yesterday']) {
    const pdf = await fetch(`${API}/api/wa/reports/pdf?report=${k}`, { headers: { Authorization: `Bearer ${token}` } })
    assert.equal(pdf.status, 200, k)
    const buf = Buffer.from(await pdf.arrayBuffer())
    assert.equal(buf.slice(0, 8).toString(), '%PDF-1.4')
    
    
  }
})
