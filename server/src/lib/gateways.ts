import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto'
import { one, q, tx } from '../db.js'
import { config } from '../config.js'
import { HttpError, bad } from './http.js'
import { safeEqual } from './security.js'

// A restaurant's own Cashfree or Razorpay account, used to collect customer bills online.
// Money goes straight to the restaurant; BiteChez only creates the order and checks it was paid.

export type Provider = 'cashfree' | 'razorpay'
export type Gateway = { id: string; restaurant_id: string; provider: Provider; key_id: string; secret: string; env: 'production' | 'sandbox'; active: boolean; is_default: boolean }

// ------------------------------------------------------------------ secrets at rest

const key = () => createHash('sha256').update(`${config.appSecret}:restaurant-gateways`).digest()
export function encrypt(plain: string) {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', key(), iv)
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()])
  return `v1.${iv.toString('base64')}.${c.getAuthTag().toString('base64')}.${enc.toString('base64')}`
}
export function decrypt(blob: string) {
  const [v, iv, tag, enc] = blob.split('.')
  if (v !== 'v1') throw new Error('unknown secret format')
  const d = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'))
  d.setAuthTag(Buffer.from(tag, 'base64'))
  return Buffer.concat([d.update(Buffer.from(enc, 'base64')), d.final()]).toString('utf8')
}
export const mask = (s: string) => (s.length <= 8 ? '••••' : `${s.slice(0, 4)}••••${s.slice(-4)}`)

type Row = Omit<Gateway, 'secret'> & { secret_enc: string }
const toGw = (r: Row): Gateway => ({ ...r, secret: decrypt(r.secret_enc) })

/** The gateway to use: the one asked for, else the default, else any active one. */
export async function pickGateway(restaurantId: string, provider?: Provider): Promise<Gateway | null> {
  const rows = await q<Row>('SELECT id, restaurant_id, provider, key_id, secret_enc, env, active, is_default FROM restaurant_gateways WHERE restaurant_id = $1 AND active ORDER BY is_default DESC, updated_at DESC', [restaurantId])
  const r = (provider && rows.find((x) => x.provider === provider)) || rows[0]
  return r ? toGw(r) : null
}
export async function gatewayById(id: string): Promise<Gateway | null> {
  const r = await one<Row>('SELECT id, restaurant_id, provider, key_id, secret_enc, env, active, is_default FROM restaurant_gateways WHERE id = $1', [id])
  return r ? toGw(r) : null
}

// ------------------------------------------------------------------ provider APIs

const cfBase = (env: string) => process.env.GW_CASHFREE_URL || (env === 'sandbox' ? 'https://sandbox.cashfree.com/pg' : 'https://api.cashfree.com/pg')
const rzBase = () => process.env.GW_RAZORPAY_URL || 'https://api.razorpay.com/v1'

async function http<T>(url: string, init: RequestInit, label: string): Promise<{ status: number; body: T }> {
  let r: Response
  try {
    r = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) })
  } catch {
    throw new HttpError(502, 'gateway_unreachable', `Could not reach ${label}. Try again in a minute.`)
  }
  const body = (await r.json().catch(() => ({}))) as T
  return { status: r.status, body }
}

const cf = (gw: Pick<Gateway, 'key_id' | 'secret' | 'env'>, method: string, path: string, body?: unknown) =>
  http<any>(`${cfBase(gw.env)}${path}`, { method, headers: { 'content-type': 'application/json', 'x-client-id': gw.key_id, 'x-client-secret': gw.secret, 'x-api-version': '2023-08-01' }, body: body ? JSON.stringify(body) : undefined }, 'Cashfree')
const rz = (gw: Pick<Gateway, 'key_id' | 'secret'>, method: string, path: string, body?: unknown) =>
  http<any>(`${rzBase()}${path}`, { method, headers: { 'content-type': 'application/json', authorization: `Basic ${Buffer.from(`${gw.key_id}:${gw.secret}`).toString('base64')}` }, body: body ? JSON.stringify(body) : undefined }, 'Razorpay')

/** Checks the keys work before saving them. */
export async function testKeys(provider: Provider, keyId: string, secret: string, env: 'production' | 'sandbox') {
  if (provider === 'cashfree') {
    const r = await cf({ key_id: keyId, secret, env }, 'GET', '/orders/bitechez_key_check')
    if (r.status === 401 || r.status === 403) throw bad(`Cashfree did not accept these ${env} keys. Check the App ID, Secret key and the Production / Test switch.`)
    if (r.status >= 500) throw new HttpError(502, 'gateway_error', 'Cashfree is not responding right now. Try again in a minute.')
    return
  }
  const r = await rz({ key_id: keyId, secret }, 'GET', '/orders?count=1')
  if (r.status === 401 || r.status === 403) throw bad('Razorpay did not accept these keys. Check the Key ID and Key secret.')
  if (r.status >= 400) throw new HttpError(502, 'gateway_error', 'Razorpay is not responding right now. Try again in a minute.')
}

export type Checkout =
  | { provider: 'cashfree'; payId: string; mode: 'production' | 'sandbox'; paymentSessionId: string; orderId: string }
  | { provider: 'razorpay'; payId: string; keyId: string; orderId: string; amount: number; currency: 'INR'; name: string; contact?: string }

/** Creates the order at the gateway for a bill_payments row. */
export async function createCheckout(gw: Gateway, p: { payId: string; amount: number; phone: string; name: string; label: string; restaurantName: string }): Promise<Checkout> {
  const orderId = `bp_${p.payId.replace(/-/g, '')}`
  if (gw.provider === 'cashfree') {
    const r = await cf(gw, 'POST', '/orders', {
      order_id: orderId,
      order_amount: p.amount,
      order_currency: 'INR',
      customer_details: { customer_id: `g_${p.phone}`, customer_name: p.name.slice(0, 60) || 'Guest', customer_phone: p.phone },
      order_meta: { notify_url: `${config.publicUrl}/api/pay/webhook/cashfree/${gw.id}` },
      order_note: p.label.slice(0, 200)
    })
    if (r.status >= 300) throw new HttpError(502, 'gateway_error', `Cashfree: ${r.body?.message ?? 'could not start the payment'}`)
    await q('UPDATE bill_payments SET gateway_order_id = $2 WHERE id = $1', [p.payId, orderId])
    return { provider: 'cashfree', payId: p.payId, mode: gw.env, paymentSessionId: r.body.payment_session_id, orderId }
  }
  const r = await rz(gw, 'POST', '/orders', { amount: p.amount * 100, currency: 'INR', receipt: orderId.slice(0, 40), notes: { bitechez: p.payId, bill: p.label.slice(0, 200) } })
  if (r.status >= 300) throw new HttpError(502, 'gateway_error', `Razorpay: ${r.body?.error?.description ?? 'could not start the payment'}`)
  await q('UPDATE bill_payments SET gateway_order_id = $2 WHERE id = $1', [p.payId, r.body.id])
  return { provider: 'razorpay', payId: p.payId, keyId: gw.key_id, orderId: r.body.id, amount: p.amount * 100, currency: 'INR', name: p.restaurantName, contact: p.phone }
}

/** Asks the gateway whether the order was paid, and for how much. */
async function gatewayStatus(gw: Gateway, orderId: string): Promise<{ status: 'paid' | 'pending' | 'failed'; amount: number; paymentId?: string }> {
  if (gw.provider === 'cashfree') {
    const o = await cf(gw, 'GET', `/orders/${encodeURIComponent(orderId)}`)
    if (o.status >= 300) return { status: 'pending', amount: 0 }
    if (o.body.order_status === 'PAID') {
      const pays = await cf(gw, 'GET', `/orders/${encodeURIComponent(orderId)}/payments`)
      const ok = Array.isArray(pays.body) ? pays.body.find((x: any) => x.payment_status === 'SUCCESS') : null
      return { status: 'paid', amount: Number(o.body.order_amount), paymentId: ok ? String(ok.cf_payment_id) : undefined }
    }
    if (o.body.order_status === 'EXPIRED' || o.body.order_status === 'TERMINATED') return { status: 'failed', amount: 0 }
    return { status: 'pending', amount: 0 }
  }
  const o = await rz(gw, 'GET', `/orders/${encodeURIComponent(orderId)}`)
  if (o.status >= 300) return { status: 'pending', amount: 0 }
  if (o.body.status === 'paid') {
    const pays = await rz(gw, 'GET', `/orders/${encodeURIComponent(orderId)}/payments`)
    const ok = pays.body?.items?.find((x: any) => x.status === 'captured')
    return { status: 'paid', amount: Number(o.body.amount_paid) / 100, paymentId: ok?.id }
  }
  return { status: 'pending', amount: 0 }
}

/** Razorpay Checkout signs order_id|payment_id with the key secret. */
export const razorpaySignatureOk = (secret: string, orderId: string, paymentId: string, sig: string) => safeEqual(createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex'), sig)
export const cashfreeWebhookOk = (secret: string, ts: string, raw: string, sig: string) => safeEqual(createHmac('sha256', secret).update(ts + raw).digest('base64'), sig)

type BillRow = { id: string; restaurant_id: string; outlet_id: string; gateway_id: string | null; provider: Provider; order_ref: string; table_ref: string | null; amount: number; source: string; status: string; gateway_order_id: string | null; device: string | null }

/**
 * Checks a bill payment with the gateway. The first time it turns paid, the counters are told through
 * the sync inbox, so whichever counter is open settles the bill (even if the paying browser was closed).
 */
export async function settleBill(payId: string): Promise<{ status: string; amount: number; orderRef: string }> {
  const p = await one<BillRow>('SELECT * FROM bill_payments WHERE id = $1', [payId])
  if (!p) throw new HttpError(404, 'not_found', 'Payment not found')
  if (p.status === 'paid' && p.source === 'web') await (await import('../routes/sites.js')).finalizeWebOrder(p.id)
  if (p.status !== 'pending' || !p.gateway_order_id || !p.gateway_id) return { status: p.status, amount: p.amount, orderRef: p.order_ref }
  const gw = await gatewayById(p.gateway_id)
  if (!gw) return { status: p.status, amount: p.amount, orderRef: p.order_ref }
  const s = await gatewayStatus(gw, p.gateway_order_id)
  if (s.status === 'failed') {
    await q("UPDATE bill_payments SET status = 'failed' WHERE id = $1 AND status = 'pending'", [p.id])
    return { status: 'failed', amount: p.amount, orderRef: p.order_ref }
  }
  if (s.status !== 'paid') return { status: 'pending', amount: p.amount, orderRef: p.order_ref }
  if (Math.round(s.amount) !== p.amount) throw new HttpError(409, 'amount_mismatch', 'The amount paid does not match the bill. Check the payment in your gateway dashboard.')
  await tx(async (c) => {
    const upd = await c.query("UPDATE bill_payments SET status = 'paid', paid_at = now(), gateway_payment_id = $2 WHERE id = $1 AND status = 'pending' RETURNING id", [p.id, s.paymentId ?? null])
    if (!upd.rowCount) return false
    // Website orders are not on any counter yet: they reach the POS as a new paid order instead (routes/sites.ts).
    if (p.source === 'web') return true
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [p.outlet_id])
    await c.query(
      `INSERT INTO sync_docs (outlet_id, store, coll, doc_id, data, device) VALUES ($1, 'qr', 'inbox', $2, $3, 'server')
       ON CONFLICT (outlet_id, store, coll, doc_id) DO NOTHING`,
      [p.outlet_id, `pay_${p.id}`, JSON.stringify({ type: 'payment', ref: `pay_${p.id}`, table: p.table_ref ?? '', orderId: p.order_ref, amount: p.amount, provider: p.provider, paymentId: s.paymentId ?? null, source: p.source, device: p.device ?? null, at: Date.now() })]
    )
    return true
  })
  if (p.source === 'web') {
    // Also covers a payment confirmed earlier whose hand-over to the POS did not finish.
    const { finalizeWebOrder } = await import('../routes/sites.js')
    await finalizeWebOrder(p.id)
  }
  return { status: 'paid', amount: p.amount, orderRef: p.order_ref }
}
