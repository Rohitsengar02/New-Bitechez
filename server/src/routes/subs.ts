import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import { z } from 'zod'
import { q, one } from '../db.js'
import { parse, bad, notFound } from '../lib/http.js'
import { requireAdmin, requireUser } from '../lib/auth.js'
import { audit, bustRestaurant, settings, planById, planTerms, oneMonthOffer } from '../lib/platform.js'
import { getSetting, putSetting } from '../lib/kv.js'
import { enqueueWa, getWa, PLATFORM } from '../lib/wa.js'

// Subscription controls for the BiteChez admin: trials, custom prices, extensions, coupons, promotions,
// pausing, grace period, renewal reminders, GST invoices and the history of every change.

export type BillingSettings = {
  graceDays: number; autoSuspend: boolean; reminders: boolean; reminderDays: number[]; autoRenewDefault: boolean
  seller: { name: string; gstin: string; address: string; state: string; email: string; sac: string }
  referralAddon: { price: number; includedIn: string[] }
}
export const billingDefaults: BillingSettings = {
  graceDays: 7, autoSuspend: false, reminders: true, reminderDays: [7, 3, 1], autoRenewDefault: true,
  seller: { name: 'BiteChez', gstin: '', address: '', state: '', email: '', sac: '998314' },
  referralAddon: { price: 299, includedIn: ['growth', 'pro'] }
}

type Coupon = { code: string; kind: 'percent' | 'flat' | 'days'; value: number; plans: string[]; max_uses: number | null; used: number; expires_at: Date | null; active: boolean; note: string }

export async function event(restaurantId: string, kind: string, detail: Record<string, unknown>, by: string, c?: pg.PoolClient) {
  await q('INSERT INTO subscription_events (restaurant_id, kind, detail, by_name) VALUES ($1,$2,$3,$4)', [restaurantId, kind, JSON.stringify(detail), by], c)
}

async function couponFor(code: string, planId: string) {
  const c = await one<Coupon>('SELECT * FROM coupons WHERE upper(code) = upper($1)', [code.trim()])
  if (!c || !c.active) throw bad('This coupon is not valid')
  if (c.expires_at && c.expires_at.getTime() < Date.now()) throw bad('This coupon has expired')
  if (c.max_uses !== null && c.used >= c.max_uses) throw bad('This coupon has been fully used')
  if (c.plans.length && !c.plans.includes(planId)) throw bad('This coupon is not for this plan')
  return c
}

/** The price of 12 months: the plan's yearly price when the admin set one, otherwise 12 × the monthly price. */
export const yearPrice = (plan: { price_monthly: number; price_yearly: number }) => (plan.price_yearly > 0 ? plan.price_yearly : plan.price_monthly * 12)

/**
 * Months asked for, checked against the terms on sale (12 months minimum). Old apps that send cycle 'yearly' get 12.
 * 1 month is the one-month pass, sold once per restaurant before its first paid plan.
 */
export async function termFor(months: number | undefined, cycle: string | undefined, restaurantId?: string) {
  const t = await planTerms()
  const m = months ?? (cycle === 'yearly' ? 12 : undefined)
  if (m === 1) {
    const offer = restaurantId ? await oneMonthOffer(restaurantId) : { available: false }
    if (!offer.available) throw bad(`The one-month plan is for a restaurant's first purchase only. Please pick ${t.months.join(', ')} months.`, 'one_month_used')
    return { months: 1, termDiscountPct: 0 }
  }
  if (!m || !t.months.includes(m)) throw bad(`Plans are sold for ${t.months.join(', ')} months. Please pick one of these.`, 'bad_term')
  return { months: m, termDiscountPct: Math.max(0, Math.min(90, Number(t.discounts[String(m)] ?? 0))) }
}

/** Price for a restaurant: list price for the term (or the admin's custom monthly price), term discount, coupon, then GST. */
export async function quoteFor(restaurantId: string, plan: { id: string; price_monthly: number; price_yearly: number }, months: number, couponCode?: string | null) {
  const r = await one<{ custom_price: number | null; plan_id: string; coupon: string | null }>('SELECT custom_price, plan_id, coupon FROM restaurants WHERE id = $1', [restaurantId])
  const { termDiscountPct } = await termFor(months, undefined, restaurantId)
  // The one-month pass has one flat price for every plan, set in Admin › Plans.
  const flat = months === 1 ? (plan.price_monthly > 0 || plan.price_yearly > 0 ? (await planTerms()).oneMonth.price : 0) : null
  const list = flat ?? Math.round(yearPrice(plan) * (months / 12))
  const custom = flat === null && r?.custom_price !== null && r?.custom_price !== undefined && r.plan_id === plan.id ? r.custom_price * months : null
  const termDiscount = Math.round(((custom ?? list) * termDiscountPct) / 100)
  let base = (custom ?? list) - termDiscount
  let discount = 0
  let extraDays = 0
  let coupon: Coupon | null = null
  const code = couponCode || r?.coupon
  if (code) {
    try {
      coupon = await couponFor(code, plan.id)
    } catch (e) {
      if (couponCode) throw e // a code typed now must be valid; a saved one that lapsed is ignored
    }
  }
  if (coupon?.kind === 'percent') discount = Math.round((base * Math.min(100, coupon.value)) / 100)
  else if (coupon?.kind === 'flat') discount = Math.min(base, coupon.value)
  else if (coupon?.kind === 'days') extraDays = coupon.value
  base -= discount
  const gstPct = (await settings()).gstOnSubscription ?? 18
  const gst = Math.round((base * gstPct) / 100)
  return { months, list, custom, termDiscountPct, termDiscount, base, discount, extraDays, coupon: coupon?.code ?? null, gstPct, gst, total: base + gst, perMonth: Math.round(base / months) }
}

export async function useCoupon(code: string | null, c?: pg.PoolClient) {
  if (code) await q('UPDATE coupons SET used = used + 1 WHERE upper(code) = upper($1)', [code], c)
}

/** GST tax invoice for a paid subscription payment, as a printable page. */
async function invoiceHtml(paymentId: string, restaurantId?: string) {
  const p = await one(`SELECT p.*, r.name AS rname, r.address, r.city, r.state, r.pincode, r.business, pl.name AS plan_name FROM payments p JOIN restaurants r ON r.id = p.restaurant_id JOIN plans pl ON pl.id = p.plan_id WHERE p.id = $1 ${restaurantId ? 'AND p.restaurant_id = $2' : ''}`, restaurantId ? [paymentId, restaurantId] : [paymentId])
  if (!p) throw notFound('Payment not found')
  if (p.status !== 'paid' && p.status !== 'refunded') throw bad('Invoices are made for paid payments')
  if (!p.invoice_no) {
    const n = await one<{ n: string }>("SELECT nextval('invoice_no_seq')::text AS n")
    p.invoice_no = `BC/${new Date(p.paid_at ?? Date.now()).getFullYear()}/${n!.n}`
    await q('UPDATE payments SET invoice_no = $2 WHERE id = $1 AND invoice_no IS NULL', [p.id, p.invoice_no])
  }
  const b = await getSetting('billing', billingDefaults)
  const gstPct = (await settings()).gstOnSubscription ?? 18
  const total = Number(p.amount)
  const taxable = Math.round((total / (1 + gstPct / 100)) * 100) / 100
  const tax = Math.round((total - taxable) * 100) / 100
  const same = !!b.seller.state && b.seller.state.toLowerCase() === String(p.state ?? '').toLowerCase()
  const gstin = (p.business as { gstin?: string })?.gstin ?? ''
  const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
  const d = (x: Date | null) => (x ? new Date(x).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '')
  const rs = (n: number) => `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  return `<!doctype html><html><head><meta charset="utf-8"><title>Invoice ${esc(p.invoice_no)}</title><style>
body{font:14px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#0f1f18;margin:0;background:#f4f6f5}.page{max-width:780px;margin:24px auto;background:#fff;padding:40px;border-radius:16px;box-shadow:0 10px 30px -15px rgba(0,0,0,.2)}
h1{margin:0;font-size:26px;color:#0b4d31}.muted{color:#66746f}.row{display:flex;justify-content:space-between;gap:24px}table{width:100%;border-collapse:collapse;margin-top:24px}th,td{padding:10px 8px;border-bottom:1px solid #e9edeb;text-align:left}th{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#66746f}td.n,th.n{text-align:right}.tot td{font-weight:700;font-size:16px;border-bottom:0}.tag{display:inline-block;padding:2px 10px;border-radius:99px;background:#e8f7ef;color:#0b4d31;font-weight:700;font-size:12px}
@media print{body{background:#fff}.page{box-shadow:none;margin:0}.noprint{display:none}}</style></head><body><div class="page">
<div class="row"><div><h1>${esc(b.seller.name || 'BiteChez')}</h1><div class="muted">${esc(b.seller.address)}</div>${b.seller.gstin ? `<div>GSTIN <b>${esc(b.seller.gstin)}</b></div>` : ''}${b.seller.email ? `<div class="muted">${esc(b.seller.email)}</div>` : ''}</div>
<div style="text-align:right"><div class="tag">${p.status === 'refunded' ? 'REFUNDED' : 'PAID'}</div><h2 style="margin:8px 0 0">Tax invoice</h2><div>No. <b>${esc(p.invoice_no)}</b></div><div class="muted">Date ${d(p.paid_at)}</div></div></div>
<div class="row" style="margin-top:28px"><div><div class="muted">Billed to</div><b>${esc(p.rname)}</b><div>${esc([p.address, p.city, p.state, p.pincode].filter(Boolean).join(', '))}</div>${gstin ? `<div>GSTIN ${esc(gstin)}</div>` : ''}</div>
<div style="text-align:right"><div class="muted">Service period</div><div>${d(p.period_start)} to ${d(p.period_end)}</div><div class="muted">Place of supply: ${esc(p.state || '-')}</div></div></div>
<table><thead><tr><th>Description</th><th>SAC</th><th class="n">Amount</th></tr></thead><tbody>
<tr><td>BiteChez POS, ${esc(p.plan_name)} plan (${p.months ? `${p.months} months` : esc(p.cycle)})${p.coupon ? `<div class="muted">Coupon ${esc(p.coupon)}</div>` : ''}</td><td>${esc(b.seller.sac)}</td><td class="n">${rs(taxable)}</td></tr>
${same ? `<tr><td>CGST @ ${gstPct / 2}%</td><td></td><td class="n">${rs(tax / 2)}</td></tr><tr><td>SGST @ ${gstPct / 2}%</td><td></td><td class="n">${rs(tax / 2)}</td></tr>` : `<tr><td>IGST @ ${gstPct}%</td><td></td><td class="n">${rs(tax)}</td></tr>`}
<tr class="tot"><td>Total</td><td></td><td class="n">${rs(total)}</td></tr></tbody></table>
<p class="muted" style="margin-top:28px">Paid by ${esc(p.method)}${p.gateway_payment_id ? `, reference ${esc(p.gateway_payment_id)}` : ''}. This is a computer-generated invoice.</p>
<p class="noprint"><button onclick="print()" style="padding:10px 18px;border-radius:10px;border:0;background:#0f9d58;color:#fff;font-weight:700;cursor:pointer">Print or save as PDF</button></p></div></body></html>`
}

/** Hourly: renewal reminders on WhatsApp, and suspension after the grace period when switched on. */
export async function subscriptionJobs() {
  const b = await getSetting('billing', billingDefaults)
  // Paused subscriptions do not run out while paused.
  if (b.reminders && (await getWa(PLATFORM))?.status === 'ready') {
    for (const days of b.reminderDays) {
      const due = await q<{ id: string; name: string; end: Date; mobile: string; owner: string; status: string }>(
        `SELECT r.id, r.name, COALESCE(r.current_period_end, r.trial_ends_at) AS end, u.mobile, u.name AS owner, r.status FROM restaurants r
         JOIN LATERAL (SELECT mobile, name FROM users WHERE restaurant_id = r.id AND role = 'owner' AND status = 'active' ORDER BY created_at LIMIT 1) u ON true
         WHERE r.status IN ('trial','active') AND r.paused_at IS NULL AND (r.promo_until IS NULL OR r.promo_until < now())
           AND COALESCE(r.current_period_end, r.trial_ends_at) BETWEEN now() + ($1 || ' days')::interval - interval '1 hour' AND now() + ($1 || ' days')::interval`,
        [String(days)]
      )
      for (const r of due) {
        const what = r.status === 'trial' ? 'free trial' : 'BiteChez plan'
        const body = `Hi ${r.owner.split(' ')[0]}, your ${what} for ${r.name} ends in ${days} day${days === 1 ? '' : 's'} (${new Date(r.end).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}).\n\nRenew from the POS: Settings › Subscription. Your data and bills stay safe.`
        await enqueueWa({ owner: PLATFORM, restaurantId: null, to: r.mobile, body, kind: 'renewal', ref: `due:${r.id}:${new Date(r.end).toISOString().slice(0, 10)}:${days}` }).catch(() => {})
      }
    }
  }
  if (b.autoSuspend) {
    const lapsed = await q<{ id: string }>(
      `UPDATE restaurants SET status = 'suspended', suspend_reason = 'Payment overdue. Renew to continue.', updated_at = now()
       WHERE status = 'past_due' AND paused_at IS NULL AND current_period_end < now() - ($1 || ' days')::interval AND (promo_until IS NULL OR promo_until < now()) RETURNING id`,
      [String(b.graceDays)]
    )
    for (const r of lapsed) (await event(r.id, 'auto_suspend', { graceDays: b.graceDays }, 'System'), await bustRestaurant(r.id))
  }
}

const Action = z.discriminatedUnion('action', [
  z.object({ action: z.literal('extend-trial'), days: z.number().int().min(1).max(365) }),
  z.object({ action: z.literal('end-trial') }),
  z.object({ action: z.literal('extend'), days: z.number().int().min(1).max(3650), note: z.string().max(200).default('') }),
  z.object({ action: z.literal('custom-price'), price: z.number().int().min(0).max(10_000_000).nullable() }),
  z.object({ action: z.literal('promo'), planId: z.string().max(40), until: z.string().datetime(), note: z.string().max(200).default('') }),
  z.object({ action: z.literal('end-promo') }),
  z.object({ action: z.literal('pause'), reason: z.string().max(200).default('') }),
  z.object({ action: z.literal('resume') }),
  z.object({ action: z.literal('auto-renew'), on: z.boolean() }),
  z.object({ action: z.literal('coupon'), code: z.string().max(40).nullable() }),
  z.object({ action: z.literal('addon'), addon: z.enum(['referrals']), on: z.boolean() }),
  z.object({ action: z.literal('remind') })
])

export default async function subsRoutes(app: FastifyInstance) {
  // ---------------------------------------------------------- overview and analytics
  app.get('/api/admin/subscriptions', async (req) => {
    await requireAdmin(req, 'support')
    const [counts, mrr, churn, overdue, trials, events, paused, promos] = await Promise.all([
      one(`SELECT count(*) FILTER (WHERE status = 'active')::int AS active, count(*) FILTER (WHERE status = 'trial')::int AS trial, count(*) FILTER (WHERE status = 'past_due')::int AS past_due,
             count(*) FILTER (WHERE status = 'suspended')::int AS suspended, count(*) FILTER (WHERE status = 'cancelled')::int AS cancelled, count(*) FILTER (WHERE paused_at IS NOT NULL)::int AS paused,
             count(*) FILTER (WHERE promo_until > now())::int AS promo FROM restaurants`),
      one(`SELECT COALESCE(sum(CASE WHEN r.custom_price IS NOT NULL THEN r.custom_price WHEN r.billing_cycle = 'yearly' THEN p.price_yearly / 12.0 ELSE p.price_monthly END), 0)::int AS mrr
           FROM restaurants r JOIN plans p ON p.id = r.plan_id WHERE r.status = 'active' AND r.paused_at IS NULL AND (r.promo_until IS NULL OR r.promo_until < now())`),
      one(`SELECT (SELECT count(*)::int FROM subscription_events WHERE kind IN ('cancel','auto_suspend') AND at > now() - interval '30 days')
                + (SELECT count(*)::int FROM audit_log WHERE action IN ('restaurant.suspend','restaurant.delete') AND created_at > now() - interval '30 days') AS lost,
             (SELECT count(*)::int FROM restaurants WHERE status IN ('active','past_due')) AS base`),
      q(`SELECT r.id, r.name, r.status, r.current_period_end, p.name AS plan, (SELECT mobile FROM users WHERE restaurant_id = r.id AND role = 'owner' LIMIT 1) AS mobile
         FROM restaurants r JOIN plans p ON p.id = r.plan_id WHERE r.status = 'past_due' OR (r.status = 'active' AND r.current_period_end < now()) ORDER BY r.current_period_end LIMIT 50`),
      q(`SELECT r.id, r.name, r.trial_ends_at, p.name AS plan FROM restaurants r JOIN plans p ON p.id = r.plan_id WHERE r.status = 'trial' AND r.trial_ends_at < now() + interval '7 days' ORDER BY r.trial_ends_at LIMIT 50`),
      q(`SELECT e.kind, e.detail, e.by_name, e.at, r.name AS restaurant, r.id AS restaurant_id FROM subscription_events e JOIN restaurants r ON r.id = e.restaurant_id ORDER BY e.id DESC LIMIT 40`),
      q(`SELECT id, name, paused_at FROM restaurants WHERE paused_at IS NOT NULL ORDER BY paused_at DESC LIMIT 30`),
      q(`SELECT id, name, promo_plan, promo_until FROM restaurants WHERE promo_until > now() ORDER BY promo_until LIMIT 30`)
    ])
    const m = (mrr?.mrr as number) ?? 0
    // Churn: restaurants lost in 30 days out of those paying now plus those lost.
    const base = Math.max(1, Number(churn?.base ?? 0) + Number(churn?.lost ?? 0))
    return { counts, mrr: m, arr: m * 12, churnPct: Math.round((Number(churn?.lost ?? 0) / base) * 1000) / 10, lost30: churn?.lost ?? 0, overdue, trials, events, paused, promos, settings: await getSetting('billing', billingDefaults) }
  })

  app.put('/api/admin/billing-settings', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const b = parse(
      z.object({
        graceDays: z.number().int().min(0).max(90), autoSuspend: z.boolean(), reminders: z.boolean(), reminderDays: z.array(z.number().int().min(1).max(60)).max(5), autoRenewDefault: z.boolean(),
        seller: z.object({ name: z.string().max(120), gstin: z.string().max(20), address: z.string().max(300), state: z.string().max(60), email: z.string().max(120), sac: z.string().max(10) }),
        referralAddon: z.object({ price: z.number().int().min(0).max(100000), includedIn: z.array(z.string().max(40)).max(10) })
      }),
      req.body
    )
    await putSetting('billing', b)
    await audit(null, { actorType: 'admin', actorId: a.id, actorName: a.name, action: 'billing.settings', ip: req.ip })
    return { ok: true }
  })

  // ---------------------------------------------------------- one restaurant
  app.get('/api/admin/restaurants/:id/subscription', async (req) => {
    await requireAdmin(req, 'support')
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const r = await one('SELECT id, name, status, plan_id, billing_cycle, trial_ends_at, current_period_end, custom_price, paused_at, auto_renew, promo_until, promo_plan, coupon, addons FROM restaurants WHERE id = $1', [id])
    if (!r) throw notFound('Restaurant not found')
    const [events, payments] = await Promise.all([
      q('SELECT kind, detail, by_name, at FROM subscription_events WHERE restaurant_id = $1 ORDER BY id DESC LIMIT 100', [id]),
      q('SELECT id, plan_id, cycle, amount, status, method, invoice_no, coupon, discount, period_start, period_end, created_at, paid_at FROM payments WHERE restaurant_id = $1 ORDER BY created_at DESC LIMIT 100', [id])
    ])
    return { restaurant: r, events, payments }
  })

  app.post('/api/admin/restaurants/:id/subscription', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const b = parse(Action, req.body)
    const r = await one<{ id: string; name: string; status: string; trial_ends_at: Date | null; current_period_end: Date | null; paused_at: Date | null; plan_id: string; addons: string[] }>('SELECT * FROM restaurants WHERE id = $1', [id])
    if (!r) throw notFound('Restaurant not found')
    let detail: Record<string, unknown> = {}
    switch (b.action) {
      case 'extend-trial': {
        await q("UPDATE restaurants SET trial_ends_at = GREATEST(COALESCE(trial_ends_at, now()), now()) + ($2 || ' days')::interval, status = CASE WHEN status IN ('past_due') THEN 'trial' ELSE status END, updated_at = now() WHERE id = $1", [id, String(b.days)])
        detail = { days: b.days }
        break
      }
      case 'end-trial': {
        // Ends the free trial now. Every counter locks within seconds and asks the owner to choose a plan.
        if (r.status !== 'trial') throw bad('This restaurant is not on a free trial')
        await q("UPDATE restaurants SET trial_ends_at = now() - interval '1 second', updated_at = now() WHERE id = $1", [id])
        detail = { was: r.trial_ends_at }
        break
      }
      case 'extend': {
        await q("UPDATE restaurants SET current_period_end = GREATEST(COALESCE(current_period_end, now()), now()) + ($2 || ' days')::interval, status = CASE WHEN status IN ('past_due','trial') THEN 'active' ELSE status END, updated_at = now() WHERE id = $1", [id, String(b.days)])
        detail = { days: b.days, note: b.note }
        break
      }
      case 'custom-price':
        await q('UPDATE restaurants SET custom_price = $2, updated_at = now() WHERE id = $1', [id, b.price])
        detail = { price: b.price }
        break
      case 'promo': {
        const plan = await planById(b.planId)
        if (!plan) throw bad('Pick a plan')
        if (new Date(b.until).getTime() <= Date.now()) throw bad('Pick a date in the future')
        await q("UPDATE restaurants SET promo_plan = $2, promo_until = $3, plan_id = $2, current_period_end = GREATEST(COALESCE(current_period_end, now()), $3::timestamptz), status = CASE WHEN status IN ('past_due','trial') THEN 'active' ELSE status END, updated_at = now() WHERE id = $1", [id, plan.id, b.until])
        detail = { plan: plan.id, until: b.until, note: b.note }
        break
      }
      case 'end-promo':
        await q('UPDATE restaurants SET promo_until = NULL, promo_plan = NULL, updated_at = now() WHERE id = $1', [id])
        break
      case 'pause':
        if (r.paused_at) throw bad('Already paused')
        await q("UPDATE restaurants SET paused_at = now(), status = 'suspended', suspend_reason = $2, updated_at = now() WHERE id = $1", [id, b.reason || 'Subscription paused. Contact BiteChez to resume.'])
        detail = { reason: b.reason }
        break
      case 'resume': {
        if (!r.paused_at) throw bad('Not paused')
        // The paused days are added back to the paid period and the trial.
        await q(
          `UPDATE restaurants SET current_period_end = CASE WHEN current_period_end IS NOT NULL THEN current_period_end + (now() - paused_at) END,
             trial_ends_at = CASE WHEN trial_ends_at IS NOT NULL AND current_period_end IS NULL THEN trial_ends_at + (now() - paused_at) ELSE trial_ends_at END,
             status = CASE WHEN current_period_end IS NOT NULL THEN 'active' ELSE 'trial' END, suspend_reason = NULL, paused_at = NULL, updated_at = now() WHERE id = $1`,
          [id]
        )
        detail = { pausedDays: Math.round((Date.now() - r.paused_at.getTime()) / 86400_000) }
        break
      }
      case 'auto-renew':
        await q('UPDATE restaurants SET auto_renew = $2 WHERE id = $1', [id, b.on])
        detail = { on: b.on }
        break
      case 'coupon':
        if (b.code) await couponFor(b.code, r.plan_id)
        await q('UPDATE restaurants SET coupon = $2 WHERE id = $1', [id, b.code ? b.code.toUpperCase() : null])
        detail = { code: b.code }
        break
      case 'addon': {
        const set = new Set(r.addons ?? [])
        if (b.on) set.add(b.addon)
        else set.delete(b.addon)
        await q('UPDATE restaurants SET addons = $2 WHERE id = $1', [id, [...set]])
        detail = { addon: b.addon, on: b.on }
        break
      }
      case 'remind': {
        if ((await getWa(PLATFORM))?.status !== 'ready') throw bad('Link the BiteChez WhatsApp number first')
        const o = await one<{ mobile: string; name: string }>("SELECT mobile, name FROM users WHERE restaurant_id = $1 AND role = 'owner' AND status = 'active' ORDER BY created_at LIMIT 1", [id])
        if (!o) throw bad('This restaurant has no active owner login')
        const end = r.current_period_end ?? r.trial_ends_at
        await enqueueWa({ owner: PLATFORM, restaurantId: null, to: o.mobile, kind: 'renewal', ref: `remind:${id}:${Date.now()}`, body: `Hi ${o.name.split(' ')[0]}, a reminder from BiteChez: the plan for ${r.name} ${end && end.getTime() < Date.now() ? 'has ended' : `ends on ${end ? end.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'soon'}`}.\n\nRenew from the POS: Settings › Subscription. Reply here if you need help.` })
        break
      }
    }
    await event(id, b.action, detail, a.name)
    await audit(null, { actorType: 'admin', actorId: a.id, actorName: a.name, restaurantId: id, action: `subscription.${b.action}`, target: r.name, detail, ip: req.ip })
    await bustRestaurant(id)
    return { ok: true }
  })

  // ---------------------------------------------------------- coupons
  app.get('/api/admin/coupons', async (req) => {
    await requireAdmin(req, 'support')
    return { rows: await q('SELECT * FROM coupons ORDER BY created_at DESC') }
  })
  app.post('/api/admin/coupons', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const b = parse(z.object({ code: z.string().trim().regex(/^[A-Za-z0-9_-]{3,30}$/, 'Use 3 to 30 letters or numbers'), kind: z.enum(['percent', 'flat', 'days']), value: z.number().int().min(1).max(1_000_000), plans: z.array(z.string()).max(10).default([]), maxUses: z.number().int().min(1).nullable().default(null), expiresAt: z.string().datetime().nullable().default(null), note: z.string().max(200).default('') }), req.body)
    if (b.kind === 'percent' && b.value > 100) throw bad('A percentage cannot be more than 100')
    await q('INSERT INTO coupons (code, kind, value, plans, max_uses, expires_at, note) VALUES (upper($1),$2,$3,$4,$5,$6,$7) ON CONFLICT (code) DO UPDATE SET kind = EXCLUDED.kind, value = EXCLUDED.value, plans = EXCLUDED.plans, max_uses = EXCLUDED.max_uses, expires_at = EXCLUDED.expires_at, note = EXCLUDED.note, active = true', [b.code, b.kind, b.value, b.plans, b.maxUses, b.expiresAt, b.note])
    await audit(null, { actorType: 'admin', actorId: a.id, actorName: a.name, action: 'coupon.save', target: b.code.toUpperCase(), ip: req.ip })
    return { ok: true }
  })
  app.patch('/api/admin/coupons/:code', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const { code } = parse(z.object({ code: z.string().max(40) }), req.params)
    const { active } = parse(z.object({ active: z.boolean() }), req.body)
    await q('UPDATE coupons SET active = $2 WHERE code = upper($1)', [code, active])
    await audit(null, { actorType: 'admin', actorId: a.id, actorName: a.name, action: active ? 'coupon.on' : 'coupon.off', target: code, ip: req.ip })
    return { ok: true }
  })

  // ---------------------------------------------------------- invoices
  app.get('/api/admin/payments/:id/invoice', async (req, reply) => {
    await requireAdmin(req, 'support')
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    return reply.header('Content-Type', 'text/html; charset=utf-8').send(await invoiceHtml(id))
  })
  app.get('/api/billing/invoice/:id', async (req, reply) => {
    const user = await requireUser(req)
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    return reply.header('Content-Type', 'text/html; charset=utf-8').send(await invoiceHtml(id, user.restaurantId))
  })
  /** Price with the restaurant's custom price and a coupon, before paying. */
  app.post('/api/billing/quote', async (req) => {
    const user = await requireUser(req)
    const b = parse(z.object({ planId: z.string(), months: z.number().int().optional(), cycle: z.enum(['monthly', 'yearly']).optional(), coupon: z.string().max(40).optional() }), req.body)
    const plan = await planById(b.planId)
    if (!plan || plan.archived) throw bad('That plan is not available')
    const { months } = await termFor(b.months, b.cycle, user.restaurantId)
    return quoteFor(user.restaurantId, plan, months, b.coupon)
  })
}
