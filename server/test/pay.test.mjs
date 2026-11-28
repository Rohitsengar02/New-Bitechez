// Restaurant online payments against fake Cashfree and Razorpay servers. Start them first:
//   node test/gwmock.mjs &   and run the API with GW_CASHFREE_URL=http://localhost:9556/cf GW_RAZORPAY_URL=http://localhost:9556/rz
//   GW_MOCK=http://localhost:9556 API=http://localhost:8080 node --test test/pay.test.mjs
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
const skip = !MOCK && 'set GW_MOCK to run payment tests'
const rnd = Math.floor(Math.random() * 1e8).toString().padStart(8, '0')
const mobile = `8${rnd}2`.slice(0, 10)
let token = ''
let outletId = ''

async function call(method, path, body, auth) {
  const r = await fetch(API + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(auth ? { Authorization: `Bearer ${auth}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const text = await r.text()
  return { status: r.status, body: text ? JSON.parse(text) : null }
}
const order = (id, table, lines, extra = {}) => ({ store: 'pos', coll: 'orders', id, data: { id, no: 7, status: 'open', tableId: table, lines, discountPct: 0, createdAt: Date.now(), ...extra } })
const push = (changes) => call('POST', `/api/sync/${outletId}/push`, { deviceId: 'dev_test', changes }, token)

test('restaurant online payments', { skip }, async (t) => {
  await t.test('sign up', async () => {
    const s = await call('POST', '/api/auth/otp/send', { mobile, purpose: 'signup' })
    const v = await call('POST', '/api/auth/otp/verify', { mobile, purpose: 'signup', code: s.body.devCode })
    const r = await call('POST', '/api/auth/register', {
      owner: { name: 'Pay Owner', mobile, email: `pay${rnd}@example.com` }, password: 'Secret1234', otpToken: v.body.otpToken,
      restaurant: { name: `Pay Cafe ${rnd}`, type: 'Cafe', cuisines: ['Cafe'], seats: 20, address: 'FC Road', city: 'Pune', state: 'Maharashtra', pincode: '411004' },
      business: biz(), setup: { services: ['Dine-in'], aggregators: [], tables: 4, outlets: 1, billPrinter: true, kotPrinter: true }, plan: 'Growth', billing: 'monthly'
    })
    assert.equal(r.status, 201, JSON.stringify(r.body))
    token = r.body.token
    outletId = r.body.outlets[0].id
  })

  await t.test('no gateway yet', async () => {
    assert.equal((await call('POST', '/api/pay/order', { outletId, orderRef: 'o1', amount: 100 }, token)).body.error, 'no_gateway')
    const b = await call('GET', `/api/qr/${outletId}/bill?table=T1`)
    assert.equal(b.status, 200)
    assert.equal(b.body.online, false)
  })

  await t.test('connect Cashfree: wrong keys refused, right keys saved masked', async () => {
    const bad = await call('PUT', '/api/pay/gateways/cashfree', { keyId: 'CFAPP01', secret: 'WRONGSECRET', env: 'sandbox' }, token)
    assert.equal(bad.status, 400)
    const ok = await call('PUT', '/api/pay/gateways/cashfree', { keyId: 'CFAPP01', secret: 'CFSECRET01', env: 'sandbox' }, token)
    assert.equal(ok.status, 200, JSON.stringify(ok.body))
    const list = await call('GET', '/api/pay/gateways', null, token)
    assert.equal(list.body.gateways.length, 1)
    assert.equal(list.body.gateways[0].isDefault, true)
    assert.ok(!JSON.stringify(list.body).includes('CFSECRET01'), 'secret never sent back')
  })

  await t.test('guest pays the table bill from the QR page', async () => {
    const lines = [{ name: 'Masala Dosa', unitPrice: 120, qty: 2 }, { name: 'Filter Coffee', unitPrice: 40, qty: 1 }]
    assert.equal((await push([order('o_qr1', 'T2', lines)])).status, 200)
    const b = await call('GET', `/api/qr/${outletId}/bill?table=T2`)
    assert.equal(b.body.online, true)
    assert.equal(b.body.provider, 'cashfree')
    assert.equal(b.body.bill.total, 294) // 280 + 5% GST
    const c = await call('POST', `/api/qr/${outletId}/pay`, { table: 'T2', phone: '9876543210', name: 'Asha' })
    assert.equal(c.status, 200, JSON.stringify(c.body))
    assert.equal(c.body.provider, 'cashfree')
    assert.ok(c.body.paymentSessionId)
    const v1 = await call('POST', `/api/qr/${outletId}/pay/verify`, { payId: c.body.payId })
    assert.equal(v1.body.status, 'pending')
    await fetch(`${MOCK}/__pay/${c.body.orderId}`)
    const v2 = await call('POST', `/api/qr/${outletId}/pay/verify`, { payId: c.body.payId })
    assert.equal(v2.body.status, 'paid')
    assert.equal(v2.body.amount, 294)
    // counters hear about it through the sync inbox, exactly once
    const pull = await call('GET', `/api/sync/${outletId}/pull?since=0&limit=1000`, null, token)
    const inbox = pull.body.docs.filter((d) => d.store === 'qr' && d.coll === 'inbox' && d.data.type === 'payment')
    assert.equal(inbox.length, 1)
    assert.equal(inbox[0].data.orderId, 'o_qr1')
    assert.equal(inbox[0].data.source, 'qr')
    await call('POST', `/api/qr/${outletId}/pay/verify`, { payId: c.body.payId })
    const again = await call('GET', `/api/sync/${outletId}/pull?since=0&limit=1000`, null, token)
    assert.equal(again.body.docs.filter((d) => d.store === 'qr' && d.data?.type === 'payment').length, 1)
    assert.ok((await call('GET', `/api/qr/${outletId}/bill?table=T2`)).body.paid)
    assert.equal((await call('POST', `/api/qr/${outletId}/pay`, { table: 'T2' })).body.error, 'already_paid')
  })

  await t.test('a bill that grew after payment can be paid again for the new total only', async () => {
    const lines = [{ name: 'Masala Dosa', unitPrice: 120, qty: 3 }, { name: 'Filter Coffee', unitPrice: 40, qty: 1 }]
    await push([order('o_qr1', 'T2', lines)])
    const b = await call('GET', `/api/qr/${outletId}/bill?table=T2`)
    assert.equal(b.body.paid, null)
    assert.equal(b.body.bill.total, 420)
  })

  await t.test('guest cannot pay a table with no open bill', async () => {
    assert.equal((await call('POST', `/api/qr/${outletId}/pay`, { table: 'T9' })).body.error, 'no_bill')
  })

  await t.test('connect Razorpay, make it the default, and take a counter bill', async () => {
    const ok = await call('PUT', '/api/pay/gateways/razorpay', { keyId: 'rzp_test_ABCDEF', secret: 'RZSECRET' }, token)
    assert.equal(ok.status, 200, JSON.stringify(ok.body))
    assert.equal(ok.body.env, 'sandbox')
    assert.equal((await call('POST', '/api/pay/gateways/razorpay/default', null, token)).status, 200)
    const list = await call('GET', '/api/pay/gateways', null, token)
    assert.equal(list.body.gateways.find((g) => g.isDefault).provider, 'razorpay')
    const c = await call('POST', '/api/pay/order', { outletId, orderRef: 'o_pos1', amount: 525, label: 'Order #9', deviceId: 'dev_counter' }, token)
    assert.equal(c.status, 200, JSON.stringify(c.body))
    assert.equal(c.body.provider, 'razorpay')
    assert.equal(c.body.amount, 52500)
    assert.equal(c.body.keyId, 'rzp_test_ABCDEF')
    await fetch(`${MOCK}/__pay/${c.body.orderId}`)
    const v = await call('POST', '/api/pay/verify', { payId: c.body.payId, razorpay_order_id: c.body.orderId, razorpay_payment_id: 'pay_MOCK1', razorpay_signature: 'x' }, token)
    assert.equal(v.body.status, 'paid')
    const pull = await call('GET', `/api/sync/${outletId}/pull?since=0&limit=1000`, null, token)
    const ev = pull.body.docs.find((d) => d.data?.type === 'payment' && d.data.orderId === 'o_pos1')
    assert.equal(ev.data.device, 'dev_counter')
    assert.equal(ev.data.source, 'pos')
    const h = await call('GET', '/api/pay/history', null, token)
    assert.equal(h.body.payments.filter((p) => p.status === 'paid').length, 2)
  })

  await t.test('Cashfree webhook with a bad signature is refused', async () => {
    const list = await call('GET', '/api/pay/gateways', null, token)
    assert.ok(list.status === 200)
    const r = await fetch(`${API}/api/pay/webhook/cashfree/00000000-0000-0000-0000-000000000000`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-webhook-timestamp': '1', 'x-webhook-signature': 'bad' }, body: '{}' })
    assert.equal(r.status, 401)
  })

  await t.test('remove a gateway', async () => {
    assert.equal((await call('DELETE', '/api/pay/gateways/razorpay', null, token)).status, 200)
    const list = await call('GET', '/api/pay/gateways', null, token)
    assert.equal(list.body.gateways.length, 1)
    assert.equal(list.body.gateways[0].isDefault, true)
  })
})
