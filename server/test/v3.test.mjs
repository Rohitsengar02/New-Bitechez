// Control center: subscriptions and coupons, desktop releases, maintenance, security and guest referrals.
// Needs the gateway mock and the API started with CASHFREE_API_URL=http://localhost:9556/cf.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import pg from 'pg'

// Every sign-up needs its own PAN and FSSAI (one account per business).
const biz = () => {
  const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', r = (n) => Math.floor(Math.random() * n)
  const pan = `${L[r(26)]}${L[r(26)]}${L[r(26)]}P${L[r(26)]}${String(r(10000)).padStart(4, '0')}${L[r(26)]}`
  return { gstRegistered: false, pan, fssai: `1${String(Date.now()).slice(-7)}${String(r(1e6)).padStart(6, '0')}` }
}


const API = process.env.API ?? 'http://localhost:8080'
const MOCK = process.env.GW_MOCK
const skip = (!MOCK || !process.env.DATABASE_URL) && 'set GW_MOCK and DATABASE_URL to run these tests'
const rnd = Math.floor(Math.random() * 1e8).toString().padStart(8, '0')
const mobile = `6${rnd}4`.slice(0, 10)
const friendA = `8${rnd}5`.slice(0, 10)
const friendB = `8${rnd}6`.slice(0, 10)
let token = ''
let admin = ''
let outletId = ''
let restaurantId = ''
let userId = ''

async function call(method, path, body, auth, headers = {}) {
  const r = await fetch(API + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(auth ? { Authorization: `Bearer ${auth}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined })
  const text = await r.text()
  let parsed = null
  try { parsed = text ? JSON.parse(text) : null } catch { parsed = text }
  return { status: r.status, body: parsed }
}
const push = (o, changes) => call('POST', `/api/sync/${o}/push`, { deviceId: 'dev_v3_counter', changes }, token)
// Settings are cached for a few seconds on the server.
const settle = () => new Promise((r) => setTimeout(r, 5200))

test('control center', { skip }, async (t) => {
  const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 })
  t.after(() => db.end())

  await t.test('setup: admin and a Growth restaurant', async () => {
    const l = await call('POST', '/api/admin/auth/login', { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD })
    admin = l.body.token
    await call('PUT', '/api/admin/payment-account', { appId: 'CFAPP01', secretKey: 'CFSECRET01', env: 'sandbox' }, admin)
    const s = await call('POST', '/api/auth/otp/send', { mobile, purpose: 'signup' })
    const v = await call('POST', '/api/auth/otp/verify', { mobile, purpose: 'signup', code: s.body.devCode })
    const r = await call('POST', '/api/auth/register', {
      owner: { name: 'Control Owner', mobile, email: `v3${rnd}@example.com` }, password: 'Secret1234', otpToken: v.body.otpToken,
      restaurant: { name: `Refer Bistro ${rnd}`, type: 'Cafe', cuisines: ['Cafe'], seats: 20, address: 'FC Road', city: 'Pune', state: 'Maharashtra', pincode: '411004' },
      business: biz(), setup: { services: ['Dine In'], aggregators: [], tables: 4, outlets: 1, billPrinter: true, kotPrinter: true }, plan: 'growth', billing: 'monthly'
    })
    assert.equal(r.status, 201, JSON.stringify(r.body))
    token = r.body.token
    outletId = r.body.outlets[0].id
    const me = await call('GET', '/api/me', null, token)
    restaurantId = me.body.restaurant.id
    userId = me.body.user.id
  })

  await t.test('coupons and custom price change the checkout amount, and paid gets a GST invoice', async () => {
    const code = `SAVE${rnd.slice(0, 4)}`
    assert.equal((await call('POST', '/api/admin/coupons', { code, kind: 'percent', value: 20, plans: ['growth'], maxUses: 5 }, admin)).status, 200)
    const cp = await call('POST', `/api/admin/restaurants/${restaurantId}/subscription`, { action: 'custom-price', price: 800 }, admin)
    assert.equal(cp.status, 200, JSON.stringify(cp.body))
    const qte = await call('POST', '/api/billing/quote', { planId: 'growth', months: 12, coupon: code }, token)
    assert.equal(qte.status, 200, JSON.stringify(qte.body))
    assert.equal(qte.body.base, 7680, 'custom 800/month x 12, less 20%')
    assert.equal(qte.body.total, 7680 + Math.round(7680 * 0.18))
    assert.equal((await call('POST', '/api/billing/quote', { planId: 'growth', cycle: 'monthly' }, token)).status, 400, 'monthly is not sold')
    assert.equal((await call('POST', '/api/billing/quote', { planId: 'growth', months: 12, coupon: 'NOPE999' }, token)).status, 400)
    const c = await call('POST', '/api/billing/checkout', { planId: 'growth', months: 12, coupon: code }, token)
    assert.equal(c.status, 200, JSON.stringify(c.body))
    assert.equal(c.body.price.total, qte.body.total)
    await fetch(`${MOCK}/__pay/${c.body.orderId}`)
    assert.equal((await call('POST', '/api/billing/verify', { orderId: c.body.orderId }, token)).body.status, 'paid')
    const list = await call('GET', '/api/admin/coupons', null, admin)
    assert.equal(list.body.rows.find((x) => x.code === code).used, 1)
    const inv = await call('GET', `/api/billing/invoice/${c.body.paymentId}`, null, token)
    assert.equal(inv.status, 200)
    assert.match(String(inv.body), /BC-\d+/)
    assert.match(String(inv.body), /CGST|IGST/)
    const sub = await call('GET', `/api/admin/restaurants/${restaurantId}/subscription`, null, admin)
    assert.ok(sub.body.events.some((e) => e.kind === 'paid'))
    const dash = await call('GET', '/api/admin/subscriptions', null, admin)
    assert.equal(dash.status, 200, JSON.stringify(dash.body))
    assert.ok(dash.body.mrr >= 0 && dash.body.arr === dash.body.mrr * 12)
  })

  await t.test('manual extension, pause and resume are recorded', async () => {
    const before = (await call('GET', '/api/me', null, token)).body.restaurant.current_period_end
    assert.equal((await call('POST', `/api/admin/restaurants/${restaurantId}/subscription`, { action: 'extend', days: 10, note: 'Goodwill' }, admin)).status, 200)
    const after = (await call('GET', '/api/me', null, token)).body.restaurant.current_period_end
    assert.ok(new Date(after) - new Date(before) >= 9 * 86400_000)
    assert.equal((await call('POST', `/api/admin/restaurants/${restaurantId}/subscription`, { action: 'pause', reason: 'Renovation' }, admin)).status, 200)
    assert.equal((await call('POST', `/api/admin/restaurants/${restaurantId}/subscription`, { action: 'resume' }, admin)).status, 200)
    const sub = await call('GET', `/api/admin/restaurants/${restaurantId}/subscription`, null, admin)
    for (const k of ['extend', 'pause', 'resume']) assert.ok(sub.body.events.some((e) => e.kind === k), k)
  })

  await t.test('guest referral: friend gets a voucher, referrer gets points after the first bill', async () => {
    const a = await call('POST', `/api/qr/${outletId}/guest/register`, { phone: friendA, name: 'Asha Rao', pin: '4826' })
    assert.equal(a.status, 200, JSON.stringify(a.body))
    assert.ok(a.body.referral?.code, 'Growth includes referrals')
    const code = a.body.referral.code
    const look = await call('GET', `/api/qr/${outletId}/referral/${code}`)
    assert.equal(look.body.valid, true)
    assert.equal(look.body.name, 'Asha')
    const self = await call('POST', `/api/qr/${outletId}/guest/register`, { phone: friendB, name: 'Bala K', pin: '5937', ref: code })
    assert.equal(self.status, 200, JSON.stringify(self.body))
    assert.match(self.body.referralNote, /applied/)
    assert.ok(self.body.rewards.some((r) => r.kind === 'referral'))
    const ord = { store: 'pos', coll: 'orders', id: 'o_ref1', data: { id: 'o_ref1', no: 1, status: 'paid', channel: 'Dine In', lines: [{ name: 'Thali', unitPrice: 250, qty: 1 }], discountPct: 0, phone: friendB, customer: 'Bala K', billNo: 'R1', paidAt: Date.now(), payMode: 'Cash' } }
    assert.equal((await push(outletId, [ord])).status, 200)
    const me = await call('POST', `/api/qr/${outletId}/guest/login`, { phone: friendA, pin: '4826' })
    assert.equal(me.body.guest.points, 50 + 100)
    assert.equal(me.body.referral.friends, 1)
    const stats = await call('GET', '/api/me/referrals', null, token)
    assert.equal(stats.body.stats.rewarded, 1)
    const adm = await call('GET', '/api/admin/referrals', null, admin)
    assert.ok(adm.body.totals.rewarded >= 1)
  })

  await t.test('desktop releases: draft, live with a file, update offer and rollback', async () => {
    const f = await db.query("INSERT INTO files (scope, key, name, mime, bytes, kind, status) VALUES ('platform', $1, 'BiteChez-Setup.exe', 'application/octet-stream', 1048576, 'installer', 'ready') RETURNING id", [`platform/test/${rnd}.exe`])
    const v = `9.${Number(rnd.slice(0, 3))}.${Number(rnd.slice(3, 6))}`
    const r = await call('POST', '/api/admin/releases', { version: v, title: 'Faster billing', features: ['New update popup'], fixes: ['Printer reconnects'], mandatory: true, minVersion: '1.0.0' }, admin)
    assert.equal(r.status, 200, JSON.stringify(r.body))
    const id = r.body.id
    assert.equal((await call('POST', `/api/admin/releases/${id}/status`, { status: 'live' }, admin)).status, 400, 'no installer yet')
    assert.equal((await call('PATCH', `/api/admin/releases/${id}`, { version: v, title: 'Faster billing', fileId: f.rows[0].id, sha512: 'abc123==', mandatory: true }, admin)).status, 200)
    assert.equal((await call('POST', `/api/admin/releases/${id}/status`, { status: 'live' }, admin)).status, 200)
    const u = await call('GET', `/api/desktop/update?version=1.0.0&outlet=${outletId}`)
    assert.equal(u.body.available, true, JSON.stringify(u.body))
    assert.equal(u.body.version, v)
    assert.equal(u.body.mandatory, true)
    const rep = await call('POST', '/api/desktop/report', { deviceId: `dev_v3_${rnd}`, version: '1.0.0', outletId, status: 'failed', target: v, error: 'disk full' }, token)
    assert.equal(rep.status, 200)
    const list = await call('GET', '/api/admin/releases', null, admin)
    assert.ok(list.body.failed.some((d) => d.id === `dev_v3_${rnd}`))
    assert.equal((await call('POST', `/api/admin/releases/${id}/status`, { status: 'rolled_back' }, admin)).status, 200)
    const after = await call('GET', `/api/desktop/update?version=${v}&outlet=${outletId}`)
    assert.notEqual(after.body.version, v)
  })

  await t.test('maintenance blocks new sign-ins but not open sessions', async () => {
    const m = { global: true, website: true, pos: true, mobile: true, restaurants: [], outlets: [], title: "We'll Be Back Soon!", message: 'Upgrading servers.', reason: 'Upgrade', startsAt: null, endsAt: null, emergency: false, allowAdmins: true }
    assert.equal((await call('PUT', '/api/admin/maintenance', m, admin)).status, 200)
    await settle()
    const st = await call('GET', '/api/public/status')
    assert.equal(st.body.maintenance.active, true)
    assert.equal((await call('POST', '/api/auth/login', { id: mobile, password: 'Secret1234' })).status, 503)
    assert.equal((await call('GET', '/api/me', null, token)).status, 200, 'open sessions keep working')
    assert.equal((await call('POST', `/api/sync/${outletId}/push`, { deviceId: 'dev_v3_counter', changes: [] }, token)).status, 200, 'billing sync keeps working')
    assert.equal((await call('PUT', '/api/admin/maintenance', { ...m, global: false, website: false, pos: false, mobile: false }, admin)).status, 200)
    await settle()
    assert.equal((await call('POST', '/api/auth/login', { id: mobile, password: 'Secret1234' })).status, 200)
  })

  await t.test('kill switch needs confirmation and stops restaurant calls', async () => {
    assert.equal((await call('POST', '/api/admin/security/kill', { on: true, reason: 'Breach drill', confirm: 'yes' }, admin)).status, 400)
    assert.equal((await call('POST', '/api/admin/security/kill', { on: true, reason: 'Breach drill', confirm: 'KILL' }, admin)).status, 200)
    await settle()
    assert.equal((await call('GET', '/api/me', null, token)).status, 503)
    assert.equal((await call('GET', '/api/admin/security', null, admin)).status, 200, 'admin keeps working')
    assert.equal((await call('POST', '/api/admin/security/kill', { on: false, confirm: 'RESTORE' }, admin)).status, 200)
    await settle()
    assert.equal((await call('GET', '/api/me', null, token)).status, 200)
  })

  await t.test('lockout after failed logins, admin unlock and force reset', async () => {
    for (let i = 0; i < 5; i++) await call('POST', '/api/auth/login', { id: mobile, password: 'wrongpass' })
    const locked = await call('POST', '/api/auth/login', { id: mobile, password: 'Secret1234' })
    assert.equal(locked.status, 423, JSON.stringify(locked.body))
    assert.equal(locked.body.error, 'locked')
    assert.equal((await call('POST', `/api/admin/security/users/${userId}`, { action: 'unlock' }, admin)).status, 200)
    assert.equal((await call('POST', '/api/auth/login', { id: mobile, password: 'Secret1234' })).status, 200)
    assert.equal((await call('POST', `/api/admin/security/users/${userId}`, { action: 'force-reset' }, admin)).status, 200)
    assert.equal((await call('POST', '/api/auth/login', { id: mobile, password: 'Secret1234' })).body.error, 'must_reset')
    assert.equal((await call('POST', `/api/admin/security/users/${userId}`, { action: 'clear-reset' }, admin)).status, 200)
    assert.equal((await call('GET', '/api/me', null, token)).status, 401, 'a forced reset signs the user out')
    const again = await call('POST', '/api/auth/login', { id: mobile, password: 'Secret1234' })
    assert.equal(again.status, 200)
    token = again.body.token
  })

  await t.test('force logout ends the restaurant sessions, and blocked devices stop syncing', async () => {
    const dev = `dev_v3_block_${rnd}`
    assert.equal((await call('POST', `/api/sync/${outletId}/push`, { deviceId: dev, changes: [] }, token)).status, 200)
    assert.equal((await call('POST', `/api/admin/security/devices/${dev}`, { status: 'blocked' }, admin)).status, 200)
    const b = await call('POST', `/api/sync/${outletId}/push`, { deviceId: dev, changes: [] }, token)
    assert.equal(b.status, 403)
    assert.equal(b.body.error, 'device_blocked')
    assert.equal((await call('POST', '/api/admin/security/ips', { ip: '203.0.113.*', note: 'test', hours: 1 }, admin)).status, 200)
    assert.equal((await call('DELETE', `/api/admin/security/ips/${encodeURIComponent('203.0.113.*')}`, null, admin)).status, 200)
    const out = await call('POST', '/api/admin/security/logout', { scope: 'restaurant', id: restaurantId }, admin)
    assert.equal(out.status, 200)
    assert.equal((await call('GET', '/api/me', null, token)).status, 401)
  })
})
