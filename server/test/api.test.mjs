// End-to-end API test. Needs a running server with an empty database and OTP_DEV_ECHO=true:
//   API=http://localhost:8080 ADMIN_EMAIL=... ADMIN_PASSWORD=... node --test test/
import { test } from 'node:test'
import assert from 'node:assert/strict'

// Every sign-up needs its own PAN and FSSAI (one account per business).
const biz = () => {
  const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', r = (n) => Math.floor(Math.random() * n)
  const pan = `${L[r(26)]}${L[r(26)]}${L[r(26)]}P${L[r(26)]}${String(r(10000)).padStart(4, '0')}${L[r(26)]}`
  return { gstRegistered: false, pan, fssai: `1${String(Date.now()).slice(-7)}${String(r(1e6)).padStart(6, '0')}` }
}


const API = process.env.API ?? 'http://localhost:8080'
const rnd = Math.floor(Math.random() * 1e8).toString().padStart(8, '0')
const mobile = `9${rnd}1`.slice(0, 10)
const email = `owner${rnd}@example.com`
let token = ''
let admin = ''
let restaurantId = ''
let outletId = ''

async function call(method, path, body, auth) {
  const r = await fetch(API + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(auth ? { Authorization: `Bearer ${auth}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const text = await r.text()
  return { status: r.status, body: text ? JSON.parse(text) : null }
}

test('health and public plans', async () => {
  const h = await call('GET', '/api/health')
  assert.equal(h.status, 200)
  assert.equal(h.body.db, 'ok')
  const p = await call('GET', '/api/public/plans')
  assert.ok(p.body.length >= 3)
  assert.ok(p.body.find((x) => x.id === 'growth'))
})

test('sign up with a verified mobile', async () => {
  const s = await call('POST', '/api/auth/otp/send', { mobile, purpose: 'signup' })
  assert.equal(s.status, 200, JSON.stringify(s.body))
  assert.match(s.body.devCode, /^\d{6}$/)
  const wrong = await call('POST', '/api/auth/otp/verify', { mobile, purpose: 'signup', code: s.body.devCode === '111111' ? '222222' : '111111' })
  assert.equal(wrong.status, 400)
  const v = await call('POST', '/api/auth/otp/verify', { mobile, purpose: 'signup', code: s.body.devCode })
  assert.equal(v.status, 200)
  const r = await call('POST', '/api/auth/register', {
    owner: { name: 'Test Owner', mobile, email }, password: 'Secret1234', otpToken: v.body.otpToken,
    restaurant: { name: `Test Dhaba ${rnd}`, type: 'Casual dining', cuisines: ['North Indian'], seats: 40, address: 'MG Road', city: 'Pune', state: 'Maharashtra', pincode: '411001' },
    business: biz(), setup: { services: ['Dine-in'], aggregators: [], tables: 10, outlets: 3, billPrinter: true, kotPrinter: true }, plan: 'Growth', billing: 'monthly'
  })
  assert.equal(r.status, 201, JSON.stringify(r.body))
  token = r.body.token
  restaurantId = r.body.restaurant.id
  assert.equal(r.body.outlets.length, 1, 'growth allows 1 outlet')
  outletId = r.body.outlets[0].id
  assert.equal(r.body.restaurant.status, 'trial')
  assert.equal(r.body.user.mobileVerified, true)
  assert.equal(r.body.access.ok, true)
  const dup = await call('POST', '/api/auth/otp/send', { mobile, purpose: 'signup' })
  assert.equal(dup.status, 409)
})

test('login and wrong password', async () => {
  assert.equal((await call('POST', '/api/auth/login', { id: email, password: 'nope' })).status, 401)
  const ok = await call('POST', '/api/auth/login', { id: mobile, password: 'Secret1234' })
  assert.equal(ok.status, 200)
  assert.equal((await call('GET', '/api/me', null, ok.body.token)).status, 200)
  assert.equal((await call('GET', '/api/me', null, 'bad-token')).status, 401)
})

test('plan limit blocks a second outlet', async () => {
  const r = await call('POST', '/api/me/outlets', { name: 'Second' }, token)
  assert.equal(r.status, 403)
  assert.equal(r.body.error, 'plan_limit')
})

test('sync push and pull', async () => {
  const order = { id: 'o1', status: 'paid', paidAt: Date.now(), discountPct: 10, lines: [{ unitPrice: 200, qty: 2 }, { unitPrice: 100, qty: 1 }] }
  const p = await call('POST', `/api/sync/${outletId}/push`, { deviceId: 'd1', changes: [
    { store: 'pos', coll: 'orders', id: 'o1', data: order },
    { store: 'pos', coll: 'menu', id: 'm1', data: { id: 'm1', name: 'Paneer Tikka', price: 280, available: true } }
  ] }, token)
  assert.equal(p.status, 200, JSON.stringify(p.body))
  assert.equal(p.body.applied, 2)
  const all = await call('GET', `/api/sync/${outletId}/pull?since=0`, null, token)
  assert.equal(all.body.docs.length, 2)
  const later = await call('GET', `/api/sync/${outletId}/pull?since=${all.body.rev}`, null, token)
  assert.equal(later.body.docs.length, 0)
  await call('POST', `/api/sync/${outletId}/push`, { changes: [{ store: 'pos', coll: 'menu', id: 'm1', deleted: true }] }, token)
  const del = await call('GET', `/api/sync/${outletId}/pull?since=${all.body.rev}`, null, token)
  assert.equal(del.body.docs.length, 1)
  assert.equal(del.body.docs[0].deleted, true)
})

test('guest QR ordering over the internet', async () => {
  await call('POST', `/api/sync/${outletId}/push`, { changes: [{ store: 'pos', coll: 'menu', id: 'm2', data: { id: 'm2', name: 'Dal Makhani', price: 290, available: true } }] }, token)
  const m = await call('GET', `/api/qr/${outletId}/menu`)
  assert.equal(m.status, 200)
  assert.ok(m.body.menu.find((x) => x.id === 'm2'))
  const e = await call('POST', `/api/qr/${outletId}/event`, { type: 'order', ref: 'qr-1', table: 'T4', lines: [{ itemId: 'm2', qty: 1 }], phone: '9876543210' })
  assert.equal(e.status, 200)
  const pull = await call('GET', `/api/sync/${outletId}/pull?since=0`, null, token)
  assert.ok(pull.body.docs.find((d) => d.store === 'qr' && d.id === 'qr-1'))
})

test('WhatsApp without the gateway configured says so', async () => {
  const w = await call('GET', '/api/wa', null, token)
  assert.equal(w.status, 200)
  assert.equal(w.body.limit, 1000)
  const c = await call('POST', '/api/wa/connect', null, token)
  assert.ok([503, 200].includes(c.status))
})

test('admin login, overview and restaurant controls', async () => {
  assert.equal((await call('POST', '/api/admin/auth/login', { email: process.env.ADMIN_EMAIL, password: 'wrong' })).status, 401)
  const l = await call('POST', '/api/admin/auth/login', { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD })
  assert.equal(l.status, 200, JSON.stringify(l.body))
  admin = l.body.token
  assert.equal((await call('GET', '/api/admin/overview', null, token)).status, 401, 'a restaurant token is not an admin token')
  const o = await call('GET', '/api/admin/overview', null, admin)
  assert.equal(o.status, 200, JSON.stringify(o.body))
  assert.ok(o.body.restaurants.total >= 1)
  assert.ok(o.body.sales30.net >= 450)
  const list = await call('GET', `/api/admin/restaurants?q=${encodeURIComponent('dhaba ' + rnd)}`, null, admin)
  assert.equal(list.body.total, 1)
  const d = await call('GET', `/api/admin/restaurants/${restaurantId}`, null, admin)
  assert.equal(d.status, 200)
  assert.equal(d.body.outlets[0].orders, 1)

  // suspend: POS writes stop with the reason
  assert.equal((await call('POST', `/api/admin/restaurants/${restaurantId}/suspend`, { reason: 'Unpaid invoice' }, admin)).status, 200)
  const blocked = await call('POST', `/api/sync/${outletId}/push`, { changes: [{ store: 'pos', coll: 'menu', id: 'x', data: {} }] }, token)
  assert.equal(blocked.status, 403)
  assert.equal(blocked.body.error, 'suspended')
  assert.equal(blocked.body.message, 'Unpaid invoice')
  assert.equal((await call('GET', `/api/qr/${outletId}/menu`)).status, 403)
  assert.equal((await call('POST', `/api/admin/restaurants/${restaurantId}/activate`, {}, admin)).status, 200)
  assert.equal((await call('POST', `/api/sync/${outletId}/push`, { changes: [{ store: 'pos', coll: 'menu', id: 'x', data: {} }] }, token)).status, 200)

  // outlet-level suspension
  assert.equal((await call('PATCH', `/api/admin/outlets/${outletId}`, { status: 'suspended', suspend_reason: 'Outlet closed' }, admin)).status, 200)
  assert.equal((await call('POST', `/api/sync/${outletId}/push`, { changes: [{ store: 'pos', coll: 'menu', id: 'y', data: {} }] }, token)).body.error, 'outlet_suspended')
  await call('PATCH', `/api/admin/outlets/${outletId}`, { status: 'active' }, admin)

  // custom WhatsApp quota
  assert.equal((await call('PATCH', `/api/admin/restaurants/${restaurantId}`, { wa_quota_override: 2500 }, admin)).status, 200)
  assert.equal((await call('GET', '/api/wa', null, token)).body.limit, 2500)

  // pricing change shows on the public site
  assert.equal((await call('PATCH', '/api/admin/plans/growth', { price_monthly: 1199 }, admin)).status, 200)
  assert.equal((await call('GET', '/api/public/plans')).body.find((p) => p.id === 'growth').price_monthly, 1199)
  await call('PATCH', '/api/admin/plans/growth', { price_monthly: 999 }, admin)

  // manual payment activates the plan
  const pay = await call('POST', '/api/admin/payments', { restaurantId, planId: 'pro', cycle: 'monthly', method: 'upi', note: 'test' }, admin)
  assert.equal(pay.status, 200, JSON.stringify(pay.body))
  const me = await call('GET', '/api/me', null, token)
  assert.equal(me.body.restaurant.status, 'active')
  assert.equal(me.body.plan.id, 'pro')
  assert.ok(me.body.restaurant.current_period_end > Date.now() + 27 * 86400_000)
  assert.equal((await call('POST', '/api/me/outlets', { name: 'Second' }, token)).status, 200, 'pro allows more outlets')

  const audit = await call('GET', `/api/admin/audit?restaurant=${restaurantId}`, null, admin)
  assert.ok(audit.body.rows.some((r) => r.action === 'restaurant.suspend'))
  assert.ok(audit.body.rows.some((r) => r.action === 'payment.paid'))
})

test('disabling a user signs them out', async () => {
  const users = await call('GET', `/api/admin/users?q=${mobile}`, null, admin)
  const id = users.body.rows[0].id
  assert.equal((await call('PATCH', `/api/admin/users/${id}`, { status: 'disabled' }, admin)).status, 200)
  assert.equal((await call('GET', '/api/me', null, token)).status, 401)
  assert.equal((await call('POST', '/api/auth/login', { id: mobile, password: 'Secret1234' })).status, 403)
  await call('PATCH', `/api/admin/users/${id}`, { status: 'active' }, admin)
})

test('password reset with a code', async () => {
  const s = await call('POST', '/api/auth/otp/send', { mobile, purpose: 'reset' })
  const v = await call('POST', '/api/auth/otp/verify', { mobile, purpose: 'reset', code: s.body.devCode })
  assert.equal((await call('POST', '/api/auth/reset', { otpToken: v.body.otpToken, password: 'NewSecret99' })).status, 200)
  assert.equal((await call('POST', '/api/auth/login', { id: email, password: 'NewSecret99' })).status, 200)
})
