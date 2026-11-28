// One-month pass and one account per business (GSTIN, PAN, FSSAI, mobile, email).
// Needs the gateway mock and the API started with CASHFREE_API_URL=http://localhost:9556/cf and OTP_DEV_ECHO=true.
import { test } from 'node:test'
import assert from 'node:assert/strict'

const API = process.env.API ?? 'http://localhost:8080'
const MOCK = process.env.GW_MOCK
const skip = !MOCK && 'set GW_MOCK to run these tests'
const rnd = Math.floor(Math.random() * 1e8).toString().padStart(8, '0')
const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const r = (n) => Math.floor(Math.random() * n)
const newPan = () => `${L[r(26)]}${L[r(26)]}${L[r(26)]}P${L[r(26)]}${String(r(10000)).padStart(4, '0')}${L[r(26)]}`
const newFssai = () => `2${String(Date.now()).slice(-7)}${String(r(1e6)).padStart(6, '0')}`
const B36 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const withCheck = (v14) => {
  let sum = 0
  for (let i = 0; i < 14; i++) {
    const p = B36.indexOf(v14[i]) * (i % 2 ? 2 : 1)
    sum += Math.floor(p / 36) + (p % 36)
  }
  return v14 + B36[(36 - (sum % 36)) % 36]
}

async function call(method, path, body, auth) {
  const res = await fetch(API + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(auth ? { Authorization: `Bearer ${auth}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const text = await res.text()
  return { status: res.status, body: text ? JSON.parse(text) : null }
}

let n = 0
async function signup(over = {}) {
  n++
  const mobile = over.mobile ?? `6${rnd}${n}`.slice(0, 10)
  const s = await call('POST', '/api/auth/otp/send', { mobile, purpose: 'signup' })
  const v = s.status === 200 ? await call('POST', '/api/auth/otp/verify', { mobile, purpose: 'signup', code: s.body.devCode }) : { body: {} }
  return call('POST', '/api/auth/register', {
    owner: { name: 'Id Owner', mobile, email: over.email ?? `id${rnd}${n}@example.com` }, password: 'Secret1234', otpToken: v.body.otpToken,
    restaurant: { name: `Id Cafe ${rnd} ${n}`, type: 'Cafe', cuisines: ['Cafe'], seats: 10, address: 'MG Road', city: 'Pune', state: 'Maharashtra', pincode: '411001' },
    business: over.business ?? { gstRegistered: false, pan: newPan(), fssai: newFssai() },
    setup: { services: ['Dine In'], aggregators: [], tables: 2, outlets: 1, billPrinter: false, kotPrinter: false }, plan: 'growth'
  })
}

test('one-month pass and one account per business', { skip }, async (t) => {
  let admin = ''
  const gstin = withCheck(`27${L[r(26)]}${L[r(26)]}${L[r(26)]}C${L[r(26)]}${String(r(10000)).padStart(4, '0')}${L[r(26)]}1Z`)
  const pan = gstin.slice(2, 12)
  const fssai = newFssai()
  const email = `Ow.Ner${rnd}+a@gmail.com`
  let token = ''

  await t.test('admin turns on payments and the one-month pass', async () => {
    admin = (await call('POST', '/api/admin/auth/login', { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD })).body.token
    assert.equal((await call('PUT', '/api/admin/payment-account', { appId: 'CFAPP01', secretKey: 'CFSECRET01', env: 'sandbox' }, admin)).status, 200)
    const s = await call('PUT', '/api/admin/settings', { planTerms: { months: [12, 24, 36, 48], discounts: {}, oneMonth: { enabled: true, price: 600 } } }, admin)
    assert.equal(s.status, 200, JSON.stringify(s.body))
    const cfg = await call('GET', '/api/public/config')
    assert.deepEqual(cfg.body.planTerms.oneMonth, { enabled: true, price: 600 })
  })

  await t.test('sign-up checks GSTIN check digit, PAN match and FSSAI', async () => {
    const badCheck = gstin.slice(0, 14) + (gstin[14] === 'A' ? 'B' : 'A')
    assert.equal((await signup({ business: { gstRegistered: true, gstin: badCheck, pan, fssai, legalName: 'X Pvt Ltd' } })).body.error, 'bad_gstin')
    assert.equal((await signup({ business: { gstRegistered: true, gstin, pan: newPan(), fssai, legalName: 'X Pvt Ltd' } })).body.error, 'pan_mismatch')
    assert.equal((await signup({ business: { gstRegistered: false, pan: '', fssai } })).body.error, 'bad_pan')
    assert.equal((await signup({ business: { gstRegistered: false, pan: newPan(), fssai: '123' } })).body.error, 'bad_fssai')
  })

  await t.test('first account opens with a 5-day trial and the one-month pass', async () => {
    const res = await signup({ email, business: { gstRegistered: true, gstin, pan: '', fssai, legalName: 'X Pvt Ltd' } })
    assert.equal(res.status, 201, JSON.stringify(res.body))
    token = res.body.token
    assert.equal(res.body.restaurant.business.pan, pan, 'PAN filled from the GSTIN')
    assert.deepEqual(res.body.oneMonth, { available: true, price: 600 })
  })

  await t.test('the same GSTIN, PAN, FSSAI or Gmail address cannot open another account', async () => {
    assert.equal((await signup({ business: { gstRegistered: true, gstin, pan, fssai: newFssai(), legalName: 'X' } })).body.error, 'gstin_taken')
    // (sign-ups are rate limited per IP, so the rest go through the step check the app uses)
    assert.equal((await call('POST', '/api/auth/check', { fssai })).body.code, 'fssai_taken')
    assert.equal((await signup({ email: `o.w.n.e.r${rnd}+zz@googlemail.com` })).body.error, 'email_taken', 'Gmail dots and +tags are the same inbox')
    const chk = await call('POST', '/api/auth/check', { pan: pan.toLowerCase() })
    assert.equal(chk.body.ok, false)
    assert.equal(chk.body.field, 'pan')
    assert.equal((await call('POST', '/api/auth/check', { pan: newPan(), fssai: newFssai() })).body.ok, true)
  })

  await t.test('one month costs the flat price, once', async () => {
    const qt = await call('POST', '/api/billing/quote', { planId: 'pro', months: 1 }, token)
    assert.equal(qt.status, 200, JSON.stringify(qt.body))
    assert.equal(qt.body.base, 600)
    assert.equal(qt.body.months, 1)
    assert.equal(qt.body.total, 600 + qt.body.gst)
    const c = await call('POST', '/api/billing/checkout', { planId: 'growth', months: 1 }, token)
    assert.equal(c.status, 200, JSON.stringify(c.body))
    await fetch(`${MOCK}/__pay/${c.body.orderId}`)
    assert.equal((await call('POST', '/api/billing/verify', { orderId: c.body.orderId }, token)).body.status, 'paid')
    const me = await call('GET', '/api/me', null, token)
    const days = (me.body.restaurant.current_period_end - me.body.restaurant.trial_ends_at) / 86400_000
    assert.ok(days >= 28 && days <= 31.5, `one month after the trial (${days} days)`)
    assert.equal(me.body.oneMonth.available, false, 'hidden once used')
    const again = await call('POST', '/api/billing/quote', { planId: 'growth', months: 1 }, token)
    assert.equal(again.body.error, 'one_month_used')
    assert.equal((await call('POST', '/api/billing/quote', { planId: 'growth', months: 12 }, token)).status, 200, '12 months still sold')
  })

  await t.test('signing up again after deleting gets no free trial and no one-month pass', async () => {
    const del = await call('POST', '/api/me/delete-account', { password: 'Secret1234', confirm: 'DELETE' }, token)
    assert.equal(del.status, 200, JSON.stringify(del.body))
    const res = await signup({ email, business: { gstRegistered: true, gstin, pan, fssai, legalName: 'X Pvt Ltd' } })
    assert.equal(res.status, 201, JSON.stringify(res.body))
    assert.equal(res.body.access.ok, false, 'trial already over')
    assert.equal(res.body.oneMonth.available, false)
    assert.equal((await call('POST', '/api/billing/quote', { planId: 'growth', months: 1 }, res.body.token)).body.error, 'one_month_used')
  })

  await t.test('admin ends a trial: the next sync tells the counter at once', async () => {
    const res = await signup({ email: `end${rnd}@example.com` })
    assert.equal(res.status, 201, JSON.stringify(res.body))
    const tk = res.body.token, rid = res.body.restaurant.id, oid = res.body.outlets[0].id
    assert.equal((await call('GET', `/api/sync/${oid}/pull?since=0`, null, tk)).body.access.ok, true)
    const e = await call('POST', `/api/admin/restaurants/${rid}/subscription`, { action: 'end-trial' }, admin)
    assert.equal(e.status, 200, JSON.stringify(e.body))
    const pl = await call('GET', `/api/sync/${oid}/pull?since=0`, null, tk)
    assert.deepEqual(pl.body.access, { ok: false, code: 'trial_ended' })
    assert.equal((await call('GET', '/api/me', null, tk)).body.access.code, 'trial_ended')
    assert.equal((await call('POST', `/api/admin/restaurants/${rid}/subscription`, { action: 'end-trial' }, admin)).status, 200, 'still status trial, ending again is harmless')
  })
})
