// BiteChez Field end to end. Needs: node test/owmock.mjs, node test/gsmock.mjs, and a server started with
// FIELD_ADMIN_EMAIL=field@example.com FIELD_ADMIN_PASSWORD='TestField#2026' ADMIN_EMAIL=rohit@example.com ADMIN_PASSWORD=SuperAdmin123
// OPENWA_URL=http://localhost:2785 OPENWA_API_KEY=testkey OPENWA_WEBHOOK_SECRET=testsecret1234567890
// GOOGLE_TOKEN_URL=http://localhost:2786/token GSHEET_API_URL=http://localhost:2786 and waPacing {minGapSec:0,maxGapSec:0}.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'

const API = 'http://localhost:8080', WA = 'http://localhost:2785', GS = 'http://localhost:2786'
const rnd = String(Math.floor(Math.random() * 1e8)).padStart(8, '0')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function call(method, path, body, token) {
  const r = await fetch(API + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const t = await r.text()
  return { status: r.status, body: t ? JSON.parse(t) : null }
}
let adminT = '', agentT = '', agentId = '', panelT = '', visitId = ''
const owner = `98${rnd}`.slice(0, 10)

test('field admin from .env signs in', async () => {
  const r = await call('POST', '/api/field/auth/login', { login: 'field@example.com', password: 'TestField#2026' })
  assert.equal(r.status, 200, JSON.stringify(r.body))
  assert.equal(r.body.agent.role, 'admin')
  adminT = r.body.token
})

test('sign up waits for approval, admin approves', async () => {
  const s = await call('POST', '/api/field/auth/signup', { name: 'Ravi Kumar', email: `ravi${rnd}@example.com`, mobile: `97${rnd}`.slice(0, 10), password: 'fieldpass1' })
  assert.equal(s.status, 201, JSON.stringify(s.body))
  assert.equal(s.body.agent.status, 'pending')
  agentT = s.body.token; agentId = s.body.agent.id
  const me = await call('GET', '/api/field/me', null, agentT)
  assert.equal(me.body.agent.status, 'pending')
  assert.equal((await call('GET', '/api/field/visits', null, agentT)).status, 403)
  assert.equal((await call('POST', '/api/field/auth/signup', { name: 'Xy', email: `ravi${rnd}@example.com`, mobile: '9000000000', password: 'fieldpass1' })).status, 409)
  const team = await call('GET', '/api/field/team', null, adminT)
  assert.ok(team.body.rows.some((r) => r.id === agentId && r.status === 'pending'))
  assert.equal((await call('PATCH', `/api/field/team/${agentId}`, { status: 'active' }, adminT)).status, 200)
  const login = await call('POST', '/api/field/auth/login', { login: `97${rnd}`.slice(0, 10), password: 'fieldpass1' })
  assert.equal(login.status, 200, JSON.stringify(login.body))
  agentT = login.body.token
})

test('admin links the Field WhatsApp number', async () => {
  const c = await call('POST', '/api/field/wa/connect', {}, adminT)
  assert.equal(c.status, 200, JSON.stringify(c.body))
  assert.equal(c.body.status, 'ready')
  assert.equal((await call('POST', '/api/field/wa/connect', {}, agentT)).status, 403)
})

test('agent pings location and saves a visit; owner gets WhatsApp', async () => {
  assert.equal((await call('POST', '/api/field/ping', { lat: 28.6139, lng: 77.209, accuracy: 12 }, agentT)).status, 200)
  const body = {
    clientId: `c-${rnd}`, restoName: 'Spice Garden', ownerName: 'Mr Sharma', ownerMobile: `+91 ${owner}`, contactName: 'Manager Ajay', contactMobile: '9811122233',
    extraNumbers: ['9822233344', 'bad'], city: 'Delhi', billingSoftware: 'Petpooja', hasSubscription: true, subscriptionCost: 12000, interest: 'hot', notes: 'Wants a demo next week',
    followUpAt: '2026-12-10', location: { lat: 28.6141, lng: 77.2093, accuracy: 9 }, sendWhatsApp: true
  }
  const v = await call('POST', '/api/field/visits', body, agentT)
  assert.equal(v.status, 201, JSON.stringify(v.body))
  visitId = v.body.visit.id
  assert.equal(v.body.visit.ownerMobile, owner)
  assert.deepEqual(v.body.visit.extraNumbers, ['9822233344'])
  assert.equal(v.body.visit.followUpAt, '2026-12-10')
  assert.equal(v.body.whatsapp.length, 2) // owner + contact (extra numbers are off by default)
  const again = await call('POST', '/api/field/visits', body, agentT)
  assert.equal(again.status, 200)
  assert.equal(again.body.duplicate, true)
  let sent = []
  for (let i = 0; i < 30 && sent.length < 2; i++) {
    await sleep(500)
    sent = (await (await fetch(WA + '/_sent')).json()).filter((m) => /Spice Garden/.test(JSON.stringify(m)))
  }
  assert.equal(sent.length, 2, 'two intro messages delivered')
  assert.match(JSON.stringify(sent[0]), /Ravi Kumar/)
})

test('lists, map, stats and lookup', async () => {
  assert.equal((await call('GET', '/api/field/visits?scope=mine', null, agentT)).body.total, 1)
  assert.ok((await call('GET', '/api/field/visits?q=spice', null, adminT)).body.total >= 1)
  const map = await call('GET', '/api/field/map', null, adminT)
  assert.ok(map.body.visits.some((v) => v.id === visitId))
  assert.ok(map.body.team.some((t) => t.id === agentId && t.lat))
  assert.equal((await call('GET', '/api/field/map', null, agentT)).body.team.length, 0)
  const st = await call('GET', '/api/field/stats', null, agentT)
  assert.equal(st.body.today, 1)
  assert.equal(st.body.days.length, 7)
  assert.equal((await call('GET', `/api/field/lookup?mobile=${owner}`, null, agentT)).body.matches.length, 1)
  assert.ok((await call('GET', `/api/field/team/${agentId}/trail`, null, adminT)).body.points.length >= 1)
  const d = await call('GET', `/api/field/visits/${visitId}`, null, agentT)
  assert.equal(d.status, 200)
  assert.ok(d.body.whatsapp.length >= 2)
})

test('another agent cannot see the visit', async () => {
  const s = await call('POST', '/api/field/auth/signup', { name: 'Other', email: `o${rnd}@example.com`, mobile: `96${rnd}`.slice(0, 10), password: 'fieldpass1' })
  await call('PATCH', `/api/field/team/${s.body.agent.id}`, { status: 'active' }, adminT)
  assert.equal((await call('GET', `/api/field/visits/${visitId}`, null, s.body.token)).status, 404)
  assert.equal((await call('PATCH', `/api/field/visits/${visitId}`, { status: 'won' }, s.body.token)).status, 404)
})

test('super admin panel token and admin-table login both work', async () => {
  const p = await call('POST', '/api/admin/auth/login', { email: 'rohit@example.com', password: 'SuperAdmin123' })
  panelT = p.body.token
  assert.equal((await call('GET', '/api/field/team', null, panelT)).status, 200)
  assert.equal((await call('POST', '/api/field/visits', { clientId: 'xxxxxx', restoName: 'abc', ownerMobile: '9876543210' }, panelT)).status, 403)
  const l = await call('POST', '/api/field/auth/login', { login: 'rohit@example.com', password: 'SuperAdmin123' })
  assert.equal(l.status, 200)
  assert.equal(l.body.agent.role, 'admin')
})

test('Google Sheet sync appends then updates the same row', async () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const sa = JSON.stringify({ type: 'service_account', client_email: 'bot@proj.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) })
  const c = await call('PUT', '/api/field/config', { sheet: { enabled: true, spreadsheet: 'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit#gid=0', tab: 'Visits' }, serviceAccountJson: sa }, panelT)
  assert.equal(c.status, 200, JSON.stringify(c.body))
  assert.equal(c.body.sync.error, undefined, JSON.stringify(c.body.sync))
  assert.ok(c.body.sync.synced >= 1)
  assert.equal(c.body.hasKey, true)
  assert.equal(JSON.stringify(c.body).includes('PRIVATE'), false)
  let rows = (await (await fetch(GS + '/_rows')).json()).Visits
  assert.equal(rows[0][0], 'Visit ID')
  const at = rows.findIndex((r) => r[0] === visitId)
  assert.ok(at > 0)
  await call('PATCH', `/api/field/visits/${visitId}`, { status: 'demo', notes: 'Demo fixed' }, agentT)
  await sleep(2500)
  rows = (await (await fetch(GS + '/_rows')).json()).Visits
  assert.equal(rows.findIndex((r) => r[0] === visitId), at)
  assert.equal(rows[at][23], 'Demo')
  assert.equal(rows[at][25], 'Demo fixed')
})

test('broadcast and block', async () => {
  const d = await call('POST', '/api/field/broadcast', { message: 'Hello {owner}, special offer for {restaurant}', interests: ['hot'], dryRun: true }, adminT)
  assert.ok(d.body.recipients >= 1)
  assert.equal((await call('PATCH', `/api/field/team/${agentId}`, { status: 'blocked' }, adminT)).status, 200)
  assert.equal((await call('GET', '/api/field/me', null, agentT)).status, 401)
})
