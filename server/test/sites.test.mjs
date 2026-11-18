// Restaurant websites: design, publish, custom domains (DNS check + HTTPS gate), online orders paid through
// the restaurant's own gateway and handed to the POS, and admin blocking.
//   node test/gwmock.mjs &
//   run the API with GW_CASHFREE_URL=http://localhost:9556/cf SITES_IP=1.2.3.4
//     SITES_TEST_DNS='{"spicehub.test":["1.2.3.4"],"wrong.test":["9.9.9.9"]}' ADMIN_EMAIL/ADMIN_PASSWORD set
//   GW_MOCK=http://localhost:9556 ADMIN_EMAIL=... ADMIN_PASSWORD=... node --test test/sites.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'

const API = process.env.API ?? 'http://localhost:8080'
const MOCK = process.env.GW_MOCK
const skip = !MOCK && 'set GW_MOCK to run website tests'
const rnd = Math.floor(Math.random() * 1e8).toString().padStart(8, '0')
const mobile = `7${rnd}3`.slice(0, 10)
let token = ''
let outletId = ''
let slug = ''

async function call(method, path, body, auth, headers = {}) {
  const r = await fetch(API + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(auth ? { Authorization: `Bearer ${auth}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined })
  const text = await r.text()
  let parsed = null
  try { parsed = text ? JSON.parse(text) : null } catch { parsed = text }
  return { status: r.status, body: parsed, headers: r.headers }
}
/** fetch() cannot set Host, so requests "to" another domain go through http.request. */
function viaHost(host, path, method = 'GET', body) {
  const u = new URL(API + path)
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, method, headers: { host, ...(body ? { 'content-type': 'application/json' } : {}) } }, (res) => {
      let d = ''
      res.on('data', (c) => (d += c))
      res.on('end', () => { let b = d; try { b = JSON.parse(d) } catch { /* html */ } resolve({ status: res.statusCode, body: b, headers: res.headers }) })
    })
    req.on('error', reject)
    req.end(body ? JSON.stringify(body) : undefined)
  })
}
const push = (changes) => call('POST', `/api/sync/${outletId}/push`, { deviceId: 'dev_site', changes }, token)

test('restaurant websites', { skip }, async (t) => {
  await t.test('sign up and add a menu', async () => {
    const s = await call('POST', '/api/auth/otp/send', { mobile, purpose: 'signup' })
    const v = await call('POST', '/api/auth/otp/verify', { mobile, purpose: 'signup', code: s.body.devCode })
    const r = await call('POST', '/api/auth/register', {
      owner: { name: 'Site Owner', mobile, email: `site${rnd}@example.com` }, password: 'Secret1234', otpToken: v.body.otpToken,
      restaurant: { name: `Spice Hub ${rnd}`, type: 'Casual dining', cuisines: ['North Indian'], seats: 40, address: 'MG Road', city: 'Pune', state: 'Maharashtra', pincode: '411001' },
      setup: { services: ['Dine-in', 'Delivery'], aggregators: [], tables: 6, outlets: 1, billPrinter: true, kotPrinter: true }, plan: 'Growth', billing: 'monthly'
    })
    assert.equal(r.status, 201, JSON.stringify(r.body))
    token = r.body.token
    outletId = r.body.outlets[0].id
    const p = await push([
      { store: 'pos', coll: 'menu', id: 'm1', data: { id: 'm1', name: 'Paneer Tikka', category: 'starters', price: 260, veg: true, emoji: '🧀', hue: 30, available: true, stock: 5, variants: [{ id: 'half', name: 'Half', price: 160 }, { id: 'full', name: 'Full', price: 260 }], addOns: [{ id: 'cheese', name: 'Extra cheese', price: 40 }] } },
      { store: 'pos', coll: 'menu', id: 'm2', data: { id: 'm2', name: 'Butter Naan', category: 'breads', price: 60, veg: true, emoji: '🫓', hue: 40, available: true } },
      { store: 'pos', coll: 'menu', id: 'm3', data: { id: 'm3', name: 'Hidden Dish', category: 'mains', price: 999, veg: false, emoji: '🍗', hue: 10, available: false } }
    ])
    assert.equal(p.status, 200)
  })

  await t.test('the site is created as a draft with the menu', async () => {
    const r = await call('GET', '/api/me/site', null, token)
    assert.equal(r.status, 200, JSON.stringify(r.body))
    slug = r.body.site.slug
    assert.match(slug, /^spice-hub-/)
    assert.equal(r.body.site.published, false)
    assert.equal(r.body.preview.menu.length, 2, 'unavailable dishes are hidden')
    assert.ok(!('stock' in r.body.preview.menu[0]), 'no internal fields')
    assert.equal(r.body.preview.ordering.available, false)
    assert.equal(r.body.preview.ordering.reason, 'no_gateway')
    const pub = await call('GET', `/api/site/data?slug=${slug}`)
    assert.equal(pub.body.published, false)
  })

  await t.test('design is validated and saved; publish', async () => {
    const cur = (await call('GET', '/api/me/site', null, token)).body.site.config
    const bad = await call('PUT', '/api/me/site', { config: { ...cur, theme: { ...cur.theme, primary: 'red' } } }, token)
    assert.equal(bad.status, 400)
    const cfg = { ...cur, tagline: 'Pune’s favourite tikka', theme: { ...cur.theme, primary: '#c2410c', headingFont: 'Playfair Display' }, hours: Array.from({ length: 7 }, () => ({ closed: false, open: '00:00', close: '00:00' })), ordering: { ...cur.ordering, deliveryFee: 40, minOrder: 100 } }
    const ok = await call('PUT', '/api/me/site', { config: cfg, published: true }, token)
    assert.equal(ok.status, 200, JSON.stringify(ok.body))
    const pub = await call('GET', `/api/site/data?slug=${slug}`)
    assert.equal(pub.body.published, true)
    assert.equal(pub.body.config.theme.primary, '#c2410c')
  })

  await t.test('subdomain serves the page with SEO tags and data', async () => {
    const r = await viaHost(`${slug}.localhost`, '/')
    assert.equal(r.status, 200)
    assert.match(r.body, /<title>Spice Hub \d+ \| Pune’s favourite tikka<\/title>/)
    assert.match(r.body, /application\/ld\+json/)
    assert.match(r.body, /id="site-data"/)
    assert.match(r.headers['content-security-policy'], /fonts\.googleapis\.com/)
    const robots = await viaHost(`${slug}.localhost`, '/robots.txt')
    assert.match(robots.body, /Sitemap:/)
    const unknown = await viaHost('nobody.example.org', '/')
    assert.equal(unknown.status, 404)
    const preview = await call('GET', `/s/${slug}`)
    assert.equal(preview.status, 200)
    assert.match(preview.body, /site-data/)
  })

  await t.test('slug change checks for clashes', async () => {
    assert.equal((await call('GET', '/api/me/site/slug-check?slug=www', null, token)).body.ok, false)
    const nice = `spice${rnd}`
    assert.equal((await call('PUT', '/api/me/site/slug', { slug: nice }, token)).status, 200)
    slug = nice
    assert.equal((await viaHost(`${slug}.localhost`, '/api/site/data')).body.slug, slug)
  })

  await t.test('custom domain: wrong DNS waits, right DNS goes live, TLS gate follows', async () => {
    const w = await call('POST', '/api/me/site/domains', { domain: 'https://www.Wrong.test/menu' }, token)
    assert.equal(w.status, 200, JSON.stringify(w.body))
    assert.equal(w.body.domain, 'wrong.test')
    assert.equal(w.body.status, 'pending')
    assert.match(w.body.error, /9\.9\.9\.9/)
    assert.equal(w.body.records[0].type, 'A')
    assert.equal(w.body.records[0].value, '1.2.3.4')
    assert.equal((await call('GET', '/api/site/tls-ask?domain=wrong.test')).status, 404)

    const g = await call('POST', '/api/me/site/domains', { domain: 'spicehub.test' }, token)
    assert.equal(g.body.status, 'live', JSON.stringify(g.body))
    assert.equal((await call('GET', '/api/site/tls-ask?domain=spicehub.test')).status, 200)
    assert.equal((await call('GET', '/api/site/tls-ask?domain=www.spicehub.test')).status, 200)
    assert.equal((await call('GET', `/api/site/tls-ask?domain=${slug}.localhost`)).status, 200)
    assert.equal((await call('GET', '/api/site/tls-ask?domain=random.localhost')).status, 404)
    assert.equal((await call('GET', '/api/site/tls-ask?domain=evil.example.com')).status, 404)

    const page = await viaHost('spicehub.test', '/')
    assert.equal(page.status, 200)
    assert.match(page.body, /<link rel="canonical" href="https:\/\/spicehub\.test\/"/)
    const www = await viaHost('www.spicehub.test', '/?x=1')
    assert.equal(www.status, 301)
    assert.equal(www.headers.location, 'https://spicehub.test/?x=1')
    const dup = await call('POST', '/api/me/site/domains', { domain: 'spicehub.test' }, token)
    assert.equal(dup.status, 409)
  })

  await t.test('no online payment account: no ordering (no cash on delivery)', async () => {
    const r = await viaHost('spicehub.test', '/api/site/order', 'POST', { mode: 'pickup', items: [{ id: 'm2', qty: 2 }], customer: { name: 'Asha', phone: '9876543210' } })
    assert.equal(r.status, 403)
    assert.equal(r.body.error, 'no_gateway')
  })

  let order
  await t.test('guest orders and pays online; prices come from the server', async () => {
    assert.equal((await call('PUT', '/api/pay/gateways/cashfree', { keyId: 'CFAPP01', secret: 'CFSECRET01', env: 'sandbox' }, token)).status, 200)
    const min = await viaHost('spicehub.test', '/api/site/order', 'POST', { mode: 'pickup', items: [{ id: 'm2', qty: 1 }], customer: { name: 'Asha', phone: '9876543210' } })
    assert.equal(min.body.error, 'min_order')
    const noSize = await viaHost('spicehub.test', '/api/site/order', 'POST', { mode: 'pickup', items: [{ id: 'm1', qty: 1 }], customer: { name: 'Asha', phone: '9876543210' } })
    assert.equal(noSize.status, 400)
    const noAddr = await viaHost('spicehub.test', '/api/site/order', 'POST', { mode: 'delivery', items: [{ id: 'm2', qty: 3 }], customer: { name: 'Asha', phone: '9876543210' } })
    assert.equal(noAddr.body.error, 'invalid_address')
    const r = await viaHost('spicehub.test', '/api/site/order', 'POST', {
      mode: 'delivery', items: [{ id: 'm1', variant: 'half', addOns: ['cheese'], qty: 2, note: 'less spicy' }, { id: 'm2', qty: 1 }],
      customer: { name: 'Asha', phone: '+91 98765 43210', address: '12 Lane 5, Koregaon Park', landmark: 'Near the bakery' }, note: 'Ring the bell'
    })
    assert.equal(r.status, 200, JSON.stringify(r.body))
    // (160 + 40) × 2 + 60 = 460 items + 40 delivery = 500, GST 5% = 25 → 525
    assert.equal(r.body.total, 525)
    assert.equal(r.body.checkout.provider, 'cashfree')
    order = r.body
    const before = await call('GET', `/api/site/order/${order.orderId}?t=${order.token}`)
    assert.equal(before.body.payment, 'awaiting_payment')
    assert.equal((await call('GET', `/api/site/order/${order.orderId}?t=wrongtoken12345`)).status, 404)
    await fetch(`${MOCK}/__pay/${order.checkout.orderId}`)
    const v = await viaHost('spicehub.test', `/api/site/order/${order.orderId}/verify`, 'POST', { token: order.token, payId: order.checkout.payId })
    assert.equal(v.body.status, 'paid', JSON.stringify(v.body))
  })

  await t.test('the paid order reaches the POS as a paid online order', async () => {
    const pull = await call('GET', `/api/sync/${outletId}/pull?since=0`, null, token)
    const ev = pull.body.docs.find((d) => d.store === 'qr' && d.coll === 'inbox' && d.data?.platform === 'website')
    assert.ok(ev, 'inbox event')
    assert.equal(ev.data.type, 'online')
    assert.equal(ev.data.paid.amount, 525)
    assert.equal(ev.data.channel, 'Delivery')
    assert.equal(ev.data.lines.length, 3, 'two dishes and the delivery charge')
    assert.equal(ev.data.lines[0].variant, 'Half')
    assert.match(ev.data.lines[0].note, /Extra cheese/)
    assert.ok(!pull.body.docs.some((d) => d.coll === 'inbox' && d.data?.type === 'payment' && d.data?.source === 'web'), 'no table payment event for website orders')
    // A second verify does not send it twice.
    await viaHost('spicehub.test', `/api/site/order/${order.orderId}/verify`, 'POST', { token: order.token })
    const again = await call('GET', `/api/sync/${outletId}/pull?since=0`, null, token)
    assert.equal(again.body.docs.filter((d) => d.data?.platform === 'website').length, 1)

    const ch = await call('GET', `/api/me/channels?outletId=${outletId}`, null, token)
    const co = ch.body.orders.find((o) => o.platform === 'website')
    assert.ok(co)
    assert.equal((await call('POST', `/api/me/channels/orders/${co.id}/status`, { status: 'accepted' }, token)).status, 200)
    const tr = await call('GET', `/api/site/order/${order.orderId}?t=${order.token}`)
    assert.equal(tr.body.payment, 'paid')
    assert.equal(tr.body.kitchen, 'accepted')
    const list = await call('GET', '/api/me/site/orders', null, token)
    assert.equal(list.body.orders.length, 1)
  })

  await t.test('closed hours refuse new orders', async () => {
    const cur = (await call('GET', '/api/me/site', null, token)).body.site.config
    await call('PUT', '/api/me/site', { config: { ...cur, hours: Array.from({ length: 7 }, () => ({ closed: true, open: '10:00', close: '22:00' })) } }, token)
    const r = await viaHost('spicehub.test', '/api/site/order', 'POST', { mode: 'pickup', items: [{ id: 'm2', qty: 3 }], customer: { name: 'Asha', phone: '9876543210' } })
    assert.equal(r.body.error, 'closed_hours')
    await call('PUT', '/api/me/site', { config: cur }, token)
  })

  await t.test('admin sees sites and domains, blocks a domain and a site', async () => {
    const login = await call('POST', '/api/admin/auth/login', { email: process.env.ADMIN_EMAIL ?? 'admin@example.com', password: process.env.ADMIN_PASSWORD ?? 'AdminPass1234' })
    assert.equal(login.status, 200, JSON.stringify(login.body))
    const at = login.body.token
    const list = await call('GET', `/api/admin/sites?search=${encodeURIComponent(slug)}`, null, at)
    assert.equal(list.status, 200)
    assert.equal(list.body.sites.length, 1)
    const d = list.body.domains.find((x) => x.domain === 'spicehub.test')
    assert.equal((await call('POST', `/api/admin/sites/domains/${d.id}/block`, { blocked: true, reason: 'Test block' }, at)).status, 200)
    assert.equal((await call('GET', '/api/site/tls-ask?domain=spicehub.test')).status, 404)
    assert.equal((await viaHost('spicehub.test', '/')).status, 404)
    const rid = list.body.sites[0].restaurant_id
    assert.equal((await call('POST', `/api/admin/sites/${rid}/block`, { blocked: true, reason: 'Policy' }, at)).status, 200)
    assert.equal((await call('GET', `/api/site/data?slug=${slug}`)).body.published, false)
    const pub = await call('PUT', '/api/me/site', { config: (await call('GET', '/api/me/site', null, token)).body.site.config, published: true }, token)
    assert.equal(pub.status, 403)
    const s = await call('GET', '/api/admin/sites/settings', null, at)
    assert.equal(s.status, 200)
    assert.equal((await call('PUT', '/api/admin/sites/settings', { googleKey: 'AIzaTESTKEY0000000000000000' }, at)).status, 200)
    assert.match((await call('GET', '/api/admin/sites/settings', null, at)).body.googleKey, /AIza/)
    assert.ok(!JSON.stringify((await call('GET', '/api/admin/sites/settings', null, at)).body).includes('TESTKEY0000000000000000'))
  })
})
