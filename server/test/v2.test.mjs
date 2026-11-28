// Signup payments, guest loyalty, supplies store and online ordering platforms.
// Needs the gateway mock and the API started with CASHFREE_API_URL=http://localhost:9556/cf.
import { test } from 'node:test'
import assert from 'node:assert/strict'

// Every sign-up needs its own PAN and FSSAI (one account per business).
const biz = () => {
  const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', r = (n) => Math.floor(Math.random() * n)
  const pan = `${L[r(26)]}${L[r(26)]}${L[r(26)]}P${L[r(26)]}${String(r(10000)).padStart(4, '0')}${L[r(26)]}`
  return { gstRegistered: false, pan, fssai: `1${String(Date.now()).slice(-7)}${String(r(1e6)).padStart(6, '0')}` }
}


const API = process.env.API ?? 'http://localhost:8080'
const MOCK = process.env.GW_MOCK
const skip = !MOCK && 'set GW_MOCK to run these tests'
const rnd = Math.floor(Math.random() * 1e8).toString().padStart(8, '0')
const mobile = `7${rnd}3`.slice(0, 10)
const guestPhone = `9${rnd}1`.slice(0, 10)
let token = ''
let admin = ''
let outletId = ''
let outlet2 = ''

async function call(method, path, body, auth, headers = {}) {
  const r = await fetch(API + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(auth ? { Authorization: `Bearer ${auth}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined })
  const text = await r.text()
  return { status: r.status, body: text ? JSON.parse(text) : null }
}
const push = (o, changes) => call('POST', `/api/sync/${o}/push`, { deviceId: 'dev_v2', changes }, token)
const pullInbox = async (o) => (await call('GET', `/api/sync/${o}/pull?since=0`, null, token)).body.docs.filter((d) => d.store === 'qr' && d.coll === 'inbox')

test('v2 features', { skip }, async (t) => {
  await t.test('admin saves the BiteChez Cashfree account', async () => {
    const l = await call('POST', '/api/admin/auth/login', { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD })
    admin = l.body.token
    const bad = await call('PUT', '/api/admin/payment-account', { appId: 'CFAPP01', secretKey: 'WRONGSECRET99', env: 'sandbox' }, admin)
    assert.equal(bad.status, 400, JSON.stringify(bad.body))
    const ok = await call('PUT', '/api/admin/payment-account', { appId: 'CFAPP01', secretKey: 'CFSECRET01', env: 'sandbox' }, admin)
    assert.equal(ok.status, 200, JSON.stringify(ok.body))
    assert.equal(ok.body.source, 'admin')
    assert.ok(!JSON.stringify(ok.body).includes('CFSECRET01'))
    const s = await call('GET', '/api/admin/settings', null, admin)
    assert.ok(!('subscriptionCashfree' in s.body), 'encrypted keys stay out of settings')
    const cfg = await call('GET', '/api/public/config')
    assert.equal(cfg.body.payments, true)
  })

  await t.test('sign up on a paid plan and pay during the trial', async () => {
    const s = await call('POST', '/api/auth/otp/send', { mobile, purpose: 'signup' })
    const v = await call('POST', '/api/auth/otp/verify', { mobile, purpose: 'signup', code: s.body.devCode })
    const r = await call('POST', '/api/auth/register', {
      owner: { name: 'Loyal Owner', mobile, email: `v2${rnd}@example.com` }, password: 'Secret1234', otpToken: v.body.otpToken,
      restaurant: { name: `Stamp Cafe ${rnd}`, type: 'Cafe', cuisines: ['Cafe'], seats: 20, address: 'MG Road', city: 'Pune', state: 'Maharashtra', pincode: '411001' },
      business: biz(), setup: { services: ['Dine In'], aggregators: [], tables: 4, outlets: 1, billPrinter: true, kotPrinter: true }, plan: 'pro', billing: 'monthly'
    })
    assert.equal(r.status, 201, JSON.stringify(r.body))
    token = r.body.token
    outletId = r.body.outlets[0].id
    const monthly = await call('POST', '/api/billing/checkout', { planId: 'pro', cycle: 'monthly' }, token)
    assert.equal(monthly.status, 400, 'monthly is not sold')
    assert.equal(monthly.body.error, 'bad_term')
    assert.equal((await call('POST', '/api/billing/checkout', { planId: 'pro', months: 6 }, token)).status, 400, 'only 12/24/36/48')
    const c = await call('POST', '/api/billing/checkout', { planId: 'pro', months: 24 }, token)
    assert.equal(c.status, 200, JSON.stringify(c.body))
    await fetch(`${MOCK}/__pay/${c.body.orderId}`)
    const p = await call('POST', '/api/billing/verify', { orderId: c.body.orderId }, token)
    assert.equal(p.body.status, 'paid')
    const me = await call('GET', '/api/me', null, token)
    assert.ok(me.body.restaurant.current_period_end > me.body.restaurant.trial_ends_at + 700 * 86400_000, '24 paid months start after the trial')
    assert.ok(me.body.restaurant.trial_ends_at - Date.now() < 5.1 * 86400_000, '5-day trial')
    const o2 = await call('POST', '/api/me/outlets', { name: 'Second Outlet', area: 'Baner' }, token)
    assert.ok([200, 201].includes(o2.status), JSON.stringify(o2.body))
    outlet2 = o2.body.created
  })

  let gtoken = ''
  const gh = () => ({ 'x-guest-phone': guestPhone, 'x-guest-token': gtoken })
  await t.test('guest signs up on the QR page and gets welcome points', async () => {
    assert.equal((await call('POST', `/api/qr/${outletId}/guest/lookup`, { phone: guestPhone })).body.exists, false)
    const weak = await call('POST', `/api/qr/${outletId}/guest/register`, { phone: guestPhone, name: 'Riya', pin: '1111' })
    assert.equal(weak.status, 400)
    const r = await call('POST', `/api/qr/${outletId}/guest/register`, { phone: guestPhone, name: 'Riya Shah', pin: '4826' })
    assert.equal(r.status, 200, JSON.stringify(r.body))
    assert.equal(r.body.guest.points, 50)
    gtoken = r.body.token
    assert.equal((await call('POST', `/api/qr/${outletId}/guest/register`, { phone: guestPhone, name: 'Thief', pin: '9381' })).status, 409)
    assert.equal((await call('POST', `/api/qr/${outletId}/guest/login`, { phone: guestPhone, pin: '0000' })).status, 403)
    assert.equal((await call('POST', `/api/qr/${outletId}/guest/login`, { phone: guestPhone, pin: '4826' })).status, 200)
    assert.equal((await call('GET', `/api/qr/${outletId}/guest/me`, null, null, { 'x-guest-phone': guestPhone, 'x-guest-token': 'nope' })).status, 401)
  })

  await t.test('paid bills earn points and a stamp, and each outlet shows only its own bills', async () => {
    const lines = [{ name: 'Paneer Tikka', unitPrice: 280, qty: 1 }, { name: 'Cold Coffee', unitPrice: 120, qty: 1 }]
    const ord = (id, extra) => ({ store: 'pos', coll: 'orders', id, data: { id, no: 1, status: 'paid', channel: 'QR', tableId: 'T2', lines, discountPct: 0, phone: guestPhone, customer: 'Riya Shah', billNo: `T1/26-27/${id}`, paidAt: Date.now(), payMode: 'UPI', ...extra } })
    assert.equal((await push(outletId, [ord('o_b1')])).status, 200)
    assert.equal((await push(outletId, [ord('o_b1')])).status, 200, 'same bill twice counts once')
    assert.equal((await push(outlet2, [ord('o_b2', { lines: [{ name: 'Tea', unitPrice: 30, qty: 1 }] })])).status, 200)
    const me = await call('GET', `/api/qr/${outletId}/guest/me`, null, null, gh())
    assert.equal(me.status, 200)
    assert.equal(me.body.guest.points, 50 + 40 + 3)
    assert.equal(me.body.guest.stamps, 1)
    assert.equal(me.body.bills.length, 1, 'only this outlet')
    assert.equal(me.body.bills[0].total, 420)
    const me2 = await call('GET', `/api/qr/${outlet2}/guest/me`, null, null, gh())
    assert.equal(me2.body.bills.length, 1)
    assert.equal(me2.body.bills[0].lines[0].name, 'Tea')
  })

  await t.test('owner sees the customer and gives and redeems stamps and points', async () => {
    const list = await call('GET', '/api/me/guests', null, token)
    assert.equal(list.status, 200)
    assert.equal(list.body.rows.length, 1)
    assert.equal(list.body.rows[0].visits, 2)
    const give = await call('POST', `/api/me/guests/${guestPhone}/adjust`, { kind: 'stamps', delta: 4 }, token)
    assert.equal(give.status, 200, JSON.stringify(give.body))
    assert.equal(give.body.gifts, 1, 'a full card makes a gift')
    assert.equal(give.body.stamps, 0)
    const take = await call('POST', `/api/me/guests/${guestPhone}/adjust`, { kind: 'points', delta: -60, note: 'Redeemed at counter' }, token)
    assert.equal(take.body.points, 33)
    assert.equal((await call('POST', `/api/me/guests/${guestPhone}/adjust`, { kind: 'points', delta: -999 }, token)).status, 400)
    const d = await call('GET', `/api/me/guests/${guestPhone}`, null, token)
    assert.equal(d.body.rewards.length, 1)
    assert.equal(d.body.bills.length, 2)
    assert.equal(d.body.guest.favourite !== undefined, true)
    const me = await call('GET', `/api/qr/${outletId}/guest/me`, null, null, gh())
    assert.equal(me.body.guest.points, 33, 'guest sees the same balance')
    assert.equal(me.body.rewards.filter((r) => !r.used_at).length, 1)
    // Guest uses the gift voucher
    const use = await call('POST', `/api/qr/${outletId}/guest/rewards/${me.body.rewards[0].id}/use`, { table: 'T2' }, null, gh())
    assert.equal(use.status, 200)
    assert.equal((await call('POST', `/api/qr/${outletId}/guest/rewards/${me.body.rewards[0].id}/use`, { table: 'T2' }, null, gh())).status, 400)
  })

  await t.test('guest spends points on a QR order and the counter gets the discount', async () => {
    await call('POST', `/api/me/guests/${guestPhone}/adjust`, { kind: 'points', delta: 100 }, token)
    const ref = `qr_v2${rnd}`
    const ev = await call('POST', `/api/qr/${outletId}/event`, { type: 'order', ref, table: 'T3', name: 'Riya Shah', phone: guestPhone, at: Date.now(), lines: [{ itemId: 'm1', qty: 1 }] })
    assert.equal(ev.status, 200, JSON.stringify(ev.body))
    const r = await call('POST', `/api/qr/${outletId}/guest/redeem`, { orderRef: ref, points: 100 }, null, gh())
    assert.equal(r.status, 200, JSON.stringify(r.body))
    assert.equal(r.body.amount, 25)
    assert.equal((await call('POST', `/api/qr/${outletId}/guest/redeem`, { orderRef: ref, points: 100 }, null, gh())).status, 400)
    const inbox = await pullInbox(outletId)
    assert.ok(inbox.some((d) => d.data.type === 'reward' && d.data.source === 'loyalty' && d.data.amount === 25))
  })

  await t.test('staff reset a forgotten PIN', async () => {
    assert.equal((await call('POST', `/api/me/guests/${guestPhone}/reset-pin`, null, token)).status, 200)
    assert.equal((await call('GET', `/api/qr/${outletId}/guest/me`, null, null, gh())).status, 401)
    assert.equal((await call('POST', `/api/qr/${outletId}/guest/lookup`, { phone: guestPhone })).body.hasPin, false)
    const r = await call('POST', `/api/qr/${outletId}/guest/register`, { phone: guestPhone, name: 'Riya Shah', pin: '5937' })
    assert.equal(r.status, 200)
    assert.equal(r.body.guest.points, 33, 'no second welcome bonus, balance kept')
  })

  let productId = ''
  await t.test('admin builds the supplies store', async () => {
    const c = await call('POST', '/api/admin/store/categories', { name: `Packaging ${rnd}`, icon: 'package', sort: 1 }, admin)
    assert.equal(c.status, 200, JSON.stringify(c.body))
    const p = await call('POST', '/api/admin/store/products', { categoryId: c.body.id, name: 'Thermal paper roll 79mm', unit: 'roll', price: 40, mrp: 55, gstPct: 18, minQty: 10, maxQty: 200, step: 10, stock: 500 }, admin)
    assert.equal(p.status, 200, JSON.stringify(p.body))
    productId = p.body.id
    const badLimits = await call('POST', '/api/admin/store/products', { name: 'Bad', price: 10, minQty: 50, maxQty: 10 }, admin)
    assert.equal(badLimits.status, 400)
    assert.equal((await call('PUT', '/api/admin/store/settings', { deliveryFee: 60, freeAbove: 1000, cod: true }, admin)).status, 200)
  })

  await t.test('owner deletes a customer', async () => {
    const add = await call('POST', '/api/me/guests', { phone: '9811122233', name: 'Gone Guest' }, token)
    assert.equal(add.status, 200, JSON.stringify(add.body))
    await call('POST', '/api/me/guests/9811122233/adjust', { kind: 'points', delta: 50 }, token)
    const del = await call('DELETE', '/api/me/guests/9811122233', null, token)
    assert.equal(del.status, 200, JSON.stringify(del.body))
    assert.equal((await call('GET', '/api/me/guests/9811122233', null, token)).status, 404)
    assert.equal((await call('DELETE', '/api/me/guests/9811122233', null, token)).status, 404)
  })

  await t.test('restaurant orders supplies within the limits', async () => {
    const cat = await call('GET', '/api/store/catalog', null, token)
    assert.ok(cat.body.products.some((p) => p.id === productId))
    const ship = { name: 'Loyal Owner', phone: mobile, address: 'Shop 4, MG Road, Pune 411001' }
    assert.equal((await call('POST', '/api/store/orders', { items: [{ productId, qty: 5 }], ship, payment: 'cod' }, token)).status, 400, 'below the minimum')
    assert.equal((await call('POST', '/api/store/orders', { items: [{ productId, qty: 15 }], ship, payment: 'cod' }, token)).status, 400, 'not a whole pack')
    const o = await call('POST', '/api/store/orders', { items: [{ productId, qty: 20 }], ship, payment: 'cod' }, token)
    assert.equal(o.status, 200, JSON.stringify(o.body))
    assert.equal(o.body.total, 800 + 144 + 60)
    const on = await call('POST', '/api/store/orders', { items: [{ productId, qty: 30 }], ship, payment: 'online' }, token)
    assert.equal(on.status, 200, JSON.stringify(on.body))
    assert.ok(on.body.payment.paymentSessionId)
    await fetch(`${MOCK}/__pay/${on.body.payment.orderId}`)
    assert.equal((await call('POST', `/api/store/orders/${on.body.id}/verify`, null, token)).body.status, 'paid')
    const list = await call('GET', '/api/store/orders', null, token)
    assert.equal(list.body.length, 2)
    assert.equal(list.body.find((x) => x.id === on.body.id).status, 'confirmed')
    const ao = await call('GET', '/api/admin/store/orders?status=placed', null, admin)
    assert.ok(ao.body.rows.some((r) => r.id === o.body.id))
    assert.equal((await call('POST', `/api/admin/store/orders/${o.body.id}`, { status: 'shipped', tracking: 'DTDC 123' }, admin)).status, 200)
    assert.equal((await call('POST', `/api/store/orders/${o.body.id}/cancel`, null, token)).status, 400, 'shipped orders cannot be cancelled')
    const prods = await call('GET', '/api/admin/store/products', null, admin)
    assert.equal(prods.body.find((p) => p.id === productId).stock, 450)
  })

  await t.test('Swiggy and Zomato orders arrive through the webhook', async () => {
    const s = await call('PUT', '/api/me/channels/swiggy', { outletId, enabled: true, storeId: 'SW123' }, token)
    assert.equal(s.status, 200, JSON.stringify(s.body))
    const url = new URL(s.body.webhookUrl)
    const hook = (body) => call('POST', url.pathname, body)
    assert.equal((await call('POST', url.pathname.replace(/[^/]+$/, 'wrongsecret123'), { id: 'x' })).status, 404)
    const r = await hook({ id: 'SWG-1001', customer: { name: 'Aman', phone: '9876500000', address: 'Koregaon Park' }, items: [{ name: 'Paneer Tikka', qty: 2, price: 280 }], total: 588 })
    assert.equal(r.status, 200, JSON.stringify(r.body))
    assert.equal((await hook({ id: 'SWG-1001', items: [{ name: 'Paneer Tikka', qty: 2, price: 280 }] })).body.duplicate, true)
    // UrbanPiper shape, sent to the zomato link
    const z = await call('PUT', '/api/me/channels/zomato', { outletId, enabled: true }, token)
    const up = await call('POST', new URL(z.body.webhookUrl).pathname, { order: { details: { id: 778899, order_total: 410, channel: 'zomato', instructions: 'Less spicy' }, items: [{ title: 'Veg Biryani', quantity: 1, price: 410, merchant_id: 'm9' }] }, customer: { name: 'Neha', phone: '+919811100000', address: { line_1: 'Baner Road', city: 'Pune' } } })
    assert.equal(up.status, 200, JSON.stringify(up.body))
    const inbox = await pullInbox(outletId)
    const online = inbox.filter((d) => d.data.type === 'online')
    assert.equal(online.length, 2)
    assert.ok(online.some((d) => d.data.channel === 'Zomato' && d.data.lines[0].itemId === 'm9' && d.data.phone === '9811100000'))
    const list = await call('GET', `/api/me/channels?outletId=${outletId}`, null, token)
    assert.equal(list.body.orders.length, 2)
    assert.equal(list.body.links.find((l) => l.platform === 'swiggy').ordersCount, 1)
    const st = await call('POST', `/api/me/channels/orders/${list.body.orders[0].id}/status`, { status: 'accepted' }, token)
    assert.equal(st.status, 200)
    const test = await call('POST', '/api/me/channels/swiggy/test', { outletId, items: [{ name: 'Masala Chai', qty: 2, price: 30 }] }, token)
    assert.equal(test.status, 200, JSON.stringify(test.body))
    // cancelled by the platform
    await hook({ order_id: 'SWG-1001', order_status: 'Cancelled' })
    const after = await call('GET', `/api/me/channels?outletId=${outletId}`, null, token)
    assert.equal(after.body.orders.find((o) => o.ext_id === 'SWG-1001').status, 'cancelled')
  })

  await t.test('admin removes the payment account', async () => {
    const r = await call('DELETE', '/api/admin/payment-account', null, admin)
    assert.equal(r.status, 200)
    assert.notEqual(r.body.source, 'admin')
  })
})
