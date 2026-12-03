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

test('WhatsApp picture goes with the intro message', async () => {
  // 1x1 PNG
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='
  assert.equal((await call('PUT', '/api/field/wa/image', { data: 'data:image/png;base64,' + png }, agentT)).status, 403)
  assert.equal((await call('PUT', '/api/field/wa/image', { data: Buffer.from('not an image at all').toString('base64') }, adminT)).status, 400)
  await call('PUT', '/api/field/config', { wa: { withImage: true } }, adminT)
  const up = await call('PUT', '/api/field/wa/image', { data: 'data:image/png;base64,' + png }, adminT)
  assert.equal(up.status, 200, JSON.stringify(up.body))
  assert.match(up.body.imageUrl, /\/api\/field\/wa\/image\/[a-f0-9]{16}\.png$/)
  const img = await fetch(API + new URL(up.body.imageUrl).pathname)
  assert.equal(img.status, 200)
  assert.equal(img.headers.get('content-type'), 'image/png')
  assert.equal((await fetch(API + '/api/field/wa/image/0000000000000000.png')).status, 404)
  const v = await call('POST', '/api/field/visits', { clientId: `img-${rnd}`, restoName: 'Picture Cafe', ownerMobile: `95${rnd}`.slice(0, 10), sendWhatsApp: true }, agentT)
  assert.equal(v.status, 201, JSON.stringify(v.body))
  let sent = []
  for (let i = 0; i < 30 && !sent.length; i++) {
    await sleep(500)
    sent = (await (await fetch(WA + '/_sent')).json()).filter((m) => /Picture Cafe/.test(JSON.stringify(m)))
  }
  assert.equal(sent[0].type, 'image')
  assert.match(sent[0].url, /\/api\/field\/wa\/image\//)
  assert.match(sent[0].caption, /Picture Cafe/)
  const off = await call('PUT', '/api/field/config', { wa: { withImage: false } }, adminT)
  assert.equal(off.body.wa.withImage, false)
  assert.equal((await call('DELETE', '/api/field/wa/image', null, adminT)).status, 200)
  assert.equal((await call('GET', '/api/field/config', null, adminT)).body.imageUrl, null)
})

test('live routes stay in the cache; day, leaderboard, nearby and widget', async () => {
  // A short walk: three points about 100 m apart, two minutes of fake time is not needed since they moved.
  for (const [i, lat] of [28.62, 28.621, 28.622].entries()) {
    assert.equal((await call('POST', '/api/field/ping', { lat, lng: 77.21, accuracy: 10, battery: 80 - i }, agentT)).status, 200)
  }
  const day0 = await call('GET', '/api/field/day', null, agentT)
  assert.equal(day0.body.startedAt, null)
  const st = await call('POST', '/api/field/day', { action: 'start', location: { lat: 28.62, lng: 77.21, accuracy: 8 } }, agentT)
  assert.equal(st.status, 200, JSON.stringify(st.body))
  assert.ok(st.body.startedAt)
  const live = await call('GET', '/api/field/live', null, adminT)
  const me = live.body.members.find((m) => m.id === agentId)
  assert.ok(me && me.pos.online, JSON.stringify(live.body))
  assert.ok(me.route.length >= 3)
  // These pings come seconds apart, faster than anyone moves, so they are read as GPS noise (distance is checked below).
  assert.equal(typeof me.km, 'number')
  assert.equal(me.pos.battery, 78)
  const own = await call('GET', '/api/field/live', null, agentT)
  assert.equal(own.body.members.length, 1)
  const trail = await call('GET', `/api/field/team/${agentId}/trail`, null, adminT)
  assert.ok(trail.body.points.length >= 3 && trail.body.kept)
  const team = await call('GET', '/api/field/team', null, adminT)
  const row = team.body.rows.find((r) => r.id === agentId)
  assert.ok(row.online && typeof row.kmToday === "number" && row.dayStartedAt)
  const att = await call('GET', '/api/field/attendance', null, adminT)
  assert.ok(att.body.rows.find((r) => r.id === agentId).startedAt)
  const end = await call('POST', '/api/field/day', { action: 'end' }, agentT)
  assert.ok(end.body.endedAt)
  const lb = await call('GET', '/api/field/leaderboard?period=month', null, agentT)
  assert.ok(lb.body.rows.some((r) => r.id === agentId && r.me && r.visits >= 1))
  const near = await call('GET', '/api/field/nearby?lat=28.6141&lng=77.2093&radius=500', null, agentT)
  assert.ok(near.body.rows.some((r) => r.id === visitId && r.metres < 100), JSON.stringify(near.body))
  const pipe = await call('GET', '/api/field/pipeline', null, agentT)
  assert.ok(pipe.body.stages.demo.n >= 1)
  const w = await call('GET', '/api/field/widget', null, agentT)
  assert.equal(w.status, 200, JSON.stringify(w.body))
  assert.equal(w.body.days.length, 7)
  assert.ok(w.body.today >= 1 && w.body.streak >= 1 && w.body.target === 8)
  assert.ok(w.body.route.points.length >= 3 && w.body.pos)
  assert.equal(w.body.team, null)
  assert.ok((await call('GET', '/api/field/widget', null, adminT)).body.team.active >= 1)
  assert.equal((await call('GET', '/api/field/widget', null, panelT)).status, 403)
})

test('route distance skips bad GPS jumps', async () => {
  const { routeKm } = await import('../dist/lib/fieldLive.js')
  const t = (min) => Date.UTC(2026, 0, 1, 10, min)
  // A 1.1 km walk over 20 minutes, with one wild fix 50 km away in the middle.
  const walk = [[28.62, 0], [28.625, 5], [29.1, 6], [28.63, 10], [28.6299, 20]].map(([lat, min]) => ({ lat, lng: 77.21, acc: 10, at: t(min) }))
  const km = routeKm(walk)
  assert.ok(km > 1 && km < 1.3, String(km))
  // A gap in data (phone off, then 30 km away an hour later) is not counted as a jump, and walking continues from there.
  assert.ok(routeKm([{ lat: 28.62, lng: 77.21, at: t(0) }, { lat: 28.9, lng: 77.21, at: t(1) }, { lat: 28.9001, lng: 77.21, at: t(2) }, { lat: 28.901, lng: 77.21, at: t(4) }]) < 0.2)
})

test('broadcast and block', async () => {
  const d = await call('POST', '/api/field/broadcast', { message: 'Hello {owner}, special offer for {restaurant}', interests: ['hot'], dryRun: true }, adminT)
  assert.ok(d.body.recipients >= 1)
  assert.equal((await call('PATCH', `/api/field/team/${agentId}`, { status: 'blocked' }, adminT)).status, 200)
  assert.equal((await call('GET', '/api/field/me', null, agentT)).status, 401)
})
