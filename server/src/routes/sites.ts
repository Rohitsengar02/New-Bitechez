import type { FastifyInstance, FastifyRequest } from 'fastify'
import { randomBytes, randomInt } from 'node:crypto'
import { z } from 'zod'
import { q, one, tx } from '../db.js'
import { allow, bust } from '../redis.js'
import { parse, bad, forbidden, notFound, conflict, tooMany } from '../lib/http.js'
import { requireUser, requireAdmin } from '../lib/auth.js'
import { audit, restaurantGate, accessState, requireModule } from '../lib/platform.js'
import { normMobile, safeEqual } from '../lib/security.js'
import { pickGateway, createCheckout, settleBill, mask } from '../lib/gateways.js'
import {
  SiteConfig, readConfig, defaultConfig, siteRow, siteBundle, siteForHost, siteBySlug, siteUrl, slugify, SlugZ, RESERVED, normDomain, dnsRecords, verifyDomain,
  tlsAllowed, placeSearch, placeReviews, googleKey, sitesSettings, saveSitesSettings, encryptKey, serverIps, cnameTarget, mainDomain, bustHosts, bustSite, publicMenu,
  outletSettings, siteOutlet, isAppHost, orderingState, orderHours, type SiteRow, type HostSite
} from '../lib/sites.js'
import { publishLive, onLive, trackStream } from '../lib/live.js'

// Restaurant websites. Owners design them in More tools › Website; guests see them at <slug>.bitechez.com
// or the restaurant's own domain, and order there with online payment only.

const MAX_DOMAINS = 3

/** Creates the site the first time an owner opens the Website screen: draft, not yet published. */
async function ensureSite(restaurantId: string): Promise<SiteRow> {
  const s = await siteRow(restaurantId)
  if (s) return s
  const r = await one<{ name: string; address: string; city: string }>('SELECT name, address, city FROM restaurants WHERE id = $1', [restaurantId])
  const outlet = await siteOutlet(restaurantId, null)
  const base = slugify(r?.name ?? 'restaurant').slice(0, 34)
  let slug = RESERVED.has(base) || base.length < 3 ? `${base}-site`.replace(/^-/, '') : base
  for (let i = 2; await one('SELECT 1 FROM restaurant_sites WHERE lower(slug) = $1', [slug]); i++) slug = `${base}-${i}`
  const cfg = defaultConfig()
  cfg.name = r?.name ?? ''
  cfg.contact.address = outlet?.address || [r?.address, r?.city].filter(Boolean).join(', ')
  cfg.contact.phone = outlet?.phone ?? ''
  cfg.hours = Array.from({ length: 7 }, () => ({ closed: false, open: '11:00', close: '23:00' }))
  await q('INSERT INTO restaurant_sites (restaurant_id, slug, outlet_id, config) VALUES ($1,$2,$3,$4) ON CONFLICT (restaurant_id) DO NOTHING', [restaurantId, slug, outlet?.id ?? null, JSON.stringify(cfg)])
  return (await siteRow(restaurantId))!
}

async function customDomainAllowed(restaurantId: string) {
  const s = await sitesSettings()
  if (!s.customDomainPlans) return true
  const r = await restaurantGate(restaurantId)
  return !!r && s.customDomainPlans.includes(r.plan_id)
}

type DomainRow = { id: string; domain: string; status: string; last_error: string | null; last_check_at: Date | null; checks: number; https_ok: boolean; live_at: Date | null; blocked_reason: string | null; created_at: Date }
const domainView = async (d: DomainRow) => ({
  id: d.id, domain: d.domain, status: d.status, error: d.last_error, lastCheckAt: d.last_check_at, httpsOk: d.https_ok, liveAt: d.live_at, blockedReason: d.blocked_reason, createdAt: d.created_at,
  records: await dnsRecords(d.domain)
})
const domainsOf = (restaurantId: string) => q<DomainRow>('SELECT id, domain, status, last_error, last_check_at, checks, https_ok, live_at, blocked_reason, created_at FROM site_domains WHERE restaurant_id = $1 ORDER BY created_at', [restaurantId])

/** Which site a public request is for: the host it came to, or ?slug= on the BiteChez domain (preview links). */
async function siteOfRequest(req: FastifyRequest): Promise<HostSite> {
  const slug = (req.query as { slug?: string })?.slug ?? (req.body as { slug?: string } | undefined)?.slug
  const byHost = await siteForHost(req.hostname)
  if (byHost) return byHost
  if (slug && isAppHost(req.hostname)) return siteBySlug(String(slug).slice(0, 40))
  return null
}

// ------------------------------------------------------------------ prices, hours and order totals

const ItemZ = z.object({ id: z.string().min(1).max(80), variant: z.string().max(80).optional(), addOns: z.array(z.string().max(80)).max(20).default([]), qty: z.number().int().min(1).max(50), note: z.string().max(140).optional() })
type CartItem = z.infer<typeof ItemZ>

/** Works out the bill from the live menu. Prices from the browser are never trusted. */
export function priceCart(menu: Awaited<ReturnType<typeof publicMenu>>['menu'], items: CartItem[], gstRate: number, deliveryFee: number) {
  const lines = items.map((it) => {
    const m = menu.find((x) => x.id === it.id)
    if (!m) throw bad('Some items in your cart are no longer on the menu. Please refresh and try again.', 'item_gone')
    const v = it.variant ? m.variants.find((x) => x.id === it.variant || x.name === it.variant) : undefined
    if (it.variant && !v) throw bad(`Please choose the size for ${m.name} again.`, 'item_gone')
    if (!it.variant && m.variants.length) throw bad(`Please choose a size for ${m.name}.`, 'item_gone')
    const adds = [...new Set(it.addOns)].map((id) => m.addOns.find((a) => a.id === id || a.name === id)).filter((a): a is NonNullable<typeof a> => !!a)
    const unit = (v?.price ?? m.price) + adds.reduce((s, a) => s + a.price, 0)
    return { itemId: m.id, name: m.name, variant: v?.name, addOns: adds.map((a) => a.name), qty: it.qty, unit, amount: unit * it.qty, veg: m.veg, note: it.note?.trim() || undefined }
  })
  const subtotal = lines.reduce((s, l) => s + l.amount, 0)
  // Same arithmetic as the POS bill, with the delivery charge as a line, so the paid amount and the counter's bill match.
  const taxable = subtotal + deliveryFee
  const gst = Math.round(taxable * (gstRate / 100) * 100) / 100
  return { lines, subtotal, deliveryFee, gst, total: Math.round(taxable + gst) }
}

const code = () => Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[randomInt(32)]).join('')

/**
 * A website order turned paid (from the guest's browser, Cashfree's webhook or the sweeper, whichever comes first).
 * Sends it to the POS like a delivery-app order, already marked paid.
 */
export async function finalizeWebOrder(payId: string) {
  const o = await one<{ id: string; code: string; restaurant_id: string; outlet_id: string; mode: string; customer: { name: string; phone: string; address: string; landmark?: string }; items: ReturnType<typeof priceCart>['lines']; delivery_fee: number; total: number; note: string }>(
    "UPDATE site_orders SET status = 'paid', paid_at = now() WHERE bill_payment_id = $1 AND status = 'awaiting_payment' RETURNING id, code, restaurant_id, outlet_id, mode, customer, items, delivery_fee, total, note",
    [payId]
  )
  if (!o) return
  const pay = await one<{ provider: string; gateway_payment_id: string | null }>('SELECT provider, gateway_payment_id FROM bill_payments WHERE id = $1', [payId])
  const site = await siteRow(o.restaurant_id)
  const autoAccept = site ? readConfig(site.config).ordering.autoAccept : false
  const lines = o.items.map((l) => ({ name: l.variant ? `${l.name} (${l.variant})` : l.name, qty: l.qty, price: l.unit, itemId: l.itemId, variant: l.variant, note: [l.addOns.length ? `+ ${l.addOns.join(', ')}` : '', l.note ?? ''].filter(Boolean).join(' · ') || undefined }))
  if (o.delivery_fee > 0) lines.push({ name: 'Delivery charge', qty: 1, price: o.delivery_fee, itemId: 'delivery_fee', variant: undefined, note: undefined })
  const address = o.mode === 'delivery' ? [o.customer.address, o.customer.landmark].filter(Boolean).join(', ') : 'Pickup at the restaurant'
  await tx(async (c) => {
    const row = await one<{ id: string }>(
      `INSERT INTO channel_orders (outlet_id, restaurant_id, platform, ext_id, status, customer, items, total, raw) VALUES ($1,$2,'website',$3,$8,$4,$5,$6,$7)
       ON CONFLICT (outlet_id, platform, ext_id) DO NOTHING RETURNING id`,
      [o.outlet_id, o.restaurant_id, o.code, JSON.stringify({ name: o.customer.name, phone: o.customer.phone, address }), JSON.stringify(lines.map((l) => ({ name: l.name, qty: l.qty, price: l.price, itemId: l.itemId, note: l.note }))), o.total, JSON.stringify({ siteOrderId: o.id, mode: o.mode }), autoAccept ? 'accepted' : 'new'],
      c
    )
    if (!row) return
    await c.query('UPDATE site_orders SET channel_order_id = $2 WHERE id = $1', [o.id, row.id])
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [o.outlet_id])
    const ev = {
      type: 'online', ref: `web_${o.id.replace(/-/g, '').slice(0, 24)}`, channelOrderId: row.id, platform: 'website', platformName: 'Website', channel: o.mode === 'pickup' ? 'Takeaway' : 'Delivery', extId: o.code,
      name: o.customer.name, phone: o.customer.phone, address, note: [o.mode === 'pickup' ? 'PICKUP' : 'DELIVERY', o.note].filter(Boolean).join(' · '), payment: 'Paid online', total: o.total,
      paid: { amount: o.total, provider: pay?.provider ?? '', paymentId: pay?.gateway_payment_id ?? null }, mode: o.mode, lines, autoAccepted: autoAccept, at: Date.now()
    }
    await c.query(`INSERT INTO sync_docs (outlet_id, store, coll, doc_id, data, device) VALUES ($1,'qr','inbox',$2,$3,'website') ON CONFLICT DO NOTHING`, [o.outlet_id, ev.ref, JSON.stringify(ev)])
  })
  await publishLive(`siteorder:${o.id}`)
}

/** The POS moved an online order along: tell a website guest who is watching it. */
export async function siteOrderChanged(channelOrderId: string) {
  const s = await one<{ id: string }>('SELECT id FROM site_orders WHERE channel_order_id = $1', [channelOrderId])
  if (s) await publishLive(`siteorder:${s.id}`)
}

/** Payments nobody came back to confirm: ask the gateway, so a paid order never gets lost. */
export async function sweepWebOrders() {
  const rows = await q<{ bill_payment_id: string }>("SELECT bill_payment_id FROM site_orders WHERE status = 'awaiting_payment' AND bill_payment_id IS NOT NULL AND created_at < now() - interval '2 minutes' AND created_at > now() - interval '3 hours' LIMIT 50")
  for (const r of rows) await settleBill(r.bill_payment_id).catch(() => {})
  await q("UPDATE site_orders SET status = 'failed' WHERE status = 'awaiting_payment' AND created_at < now() - interval '3 hours'")
}

/** Every few minutes: check pending domains (newest often), re-check live ones hourly. */
let domainTimer: NodeJS.Timeout | null = null
export function startSiteJobs() {
  const run = async () => {
    const due = await q<{ id: string }>(
      `SELECT id FROM site_domains WHERE
         (status = 'pending' AND created_at > now() - interval '14 days' AND (last_check_at IS NULL OR last_check_at < now() - CASE WHEN created_at > now() - interval '1 day' THEN interval '4 minutes' ELSE interval '1 hour' END))
         OR (status = 'live' AND (last_check_at IS NULL OR last_check_at < now() - interval '1 hour'))
       ORDER BY last_check_at NULLS FIRST LIMIT 40`
    )
    for (const d of due) await verifyDomain(d.id).catch(() => {})
    await sweepWebOrders().catch(() => {})
  }
  domainTimer = setInterval(() => void run().catch((e) => console.error('[sites]', e.message)), 120_000)
  setTimeout(() => void run().catch(() => {}), 15_000)
}
export const stopSiteJobs = () => domainTimer && clearInterval(domainTimer)

// ------------------------------------------------------------------ routes

export default async function siteRoutes(app: FastifyInstance) {
  // ---------------------------------------------------------------- owner: More tools › Website
  const ownerOrManager = async (req: FastifyRequest) => {
    const u = await requireUser(req)
    if (u.role !== 'owner' && u.role !== 'manager') throw forbidden()
    return u
  }

  app.get('/api/me/site', async (req) => {
    const user = await requireUser(req)
    const s = await ensureSite(user.restaurantId)
    const [domains, outlets, bundle, key, allowed, ips] = await Promise.all([
      domainsOf(user.restaurantId), q<{ id: string; name: string }>('SELECT id, name FROM outlets WHERE restaurant_id = $1 ORDER BY created_at', [user.restaurantId]),
      siteBundle(user.restaurantId), googleKey(), customDomainAllowed(user.restaurantId), serverIps()
    ])
    const stats = await one<{ n: number; amount: number; running: number }>(
      `SELECT count(*)::int AS n, COALESCE(sum(s.total),0)::int AS amount,
         count(*) FILTER (WHERE COALESCE(c.status, 'new') IN ('new', 'accepted', 'preparing', 'ready', 'dispatched'))::int AS running
       FROM site_orders s LEFT JOIN channel_orders c ON c.id = s.channel_order_id
       WHERE s.restaurant_id = $1 AND s.status = 'paid' AND s.created_at > now() - interval '30 days'`,
      [user.restaurantId]
    )
    return {
      site: { slug: s.slug, url: siteUrl(s.slug), published: s.published, blocked: s.blocked, blockedReason: s.blocked_reason, outletId: s.outlet_id, placeId: s.place_id, config: readConfig(s.config), updatedAt: s.updated_at },
      domains: await Promise.all(domains.map(domainView)),
      outlets,
      preview: bundle,
      google: { enabled: !!key },
      customDomains: { allowed, max: MAX_DOMAINS, cname: cnameTarget(), ip: ips[0] ?? '', main: mainDomain() },
      stats: stats ?? { n: 0, amount: 0, running: 0 }
    }
  })

  app.put('/api/me/site', async (req) => {
    const user = await ownerOrManager(req)
    await requireModule(user.restaurantId, 'website')
    const b = parse(z.object({ config: SiteConfig, published: z.boolean().optional(), outletId: z.string().uuid().nullable().optional() }), req.body)
    const s = await ensureSite(user.restaurantId)
    if (b.outletId && !(await one('SELECT 1 FROM outlets WHERE id = $1 AND restaurant_id = $2', [b.outletId, user.restaurantId]))) throw notFound('Outlet not found')
    if (b.published && s.blocked) throw forbidden(s.blocked_reason || 'This website has been switched off by BiteChez. Contact support.', 'site_blocked')
    // The on/off switch and pause are changed live (PUT /api/me/site/ordering), so an older draft never undoes them.
    const stored = readConfig(s.config)
    b.config.ordering.enabled = stored.ordering.enabled
    b.config.ordering.pausedUntil = stored.ordering.pausedUntil
    await q('UPDATE restaurant_sites SET config = $2, published = COALESCE($3, published), outlet_id = COALESCE($4, outlet_id), updated_at = now() WHERE restaurant_id = $1', [user.restaurantId, JSON.stringify(b.config), b.published ?? null, b.outletId ?? null])
    if (b.published !== undefined && b.published !== s.published) await audit(null, { actorType: 'user', actorId: user.id, actorName: user.name, restaurantId: user.restaurantId, action: b.published ? 'site.publish' : 'site.unpublish', target: s.slug, ip: req.ip })
    await bustSite(user.restaurantId, b.outletId ?? s.outlet_id)
    return { ok: true }
  })

  app.get('/api/me/site/slug-check', async (req) => {
    const user = await requireUser(req)
    const { slug } = parse(z.object({ slug: z.string().max(60) }), req.query)
    const r = SlugZ.safeParse(slug)
    if (!r.success) return { ok: false, message: r.error.issues[0].message }
    const taken = await one<{ restaurant_id: string }>('SELECT restaurant_id FROM restaurant_sites WHERE lower(slug) = $1', [r.data])
    return taken && taken.restaurant_id !== user.restaurantId ? { ok: false, message: 'Someone already has this name' } : { ok: true, url: siteUrl(r.data) }
  })

  app.put('/api/me/site/slug', async (req) => {
    const user = await requireUser(req)
    await requireModule(user.restaurantId, 'website')
    if (user.role !== 'owner') throw forbidden('Only the owner can change the website address')
    const { slug } = parse(z.object({ slug: SlugZ }), req.body)
    await ensureSite(user.restaurantId)
    if (!(await allow(`siteslug:${user.restaurantId}`, 10, 86400))) throw tooMany('You changed the address many times today. Try again tomorrow.')
    try {
      await q('UPDATE restaurant_sites SET slug = $2, updated_at = now() WHERE restaurant_id = $1', [user.restaurantId, slug])
    } catch (e) {
      if ((e as { code?: string }).code === '23505') throw conflict('Someone already has this name')
      throw e
    }
    await bustHosts()
    return { ok: true, slug, url: siteUrl(slug) }
  })

  app.post('/api/me/site/domains', async (req) => {
    const user = await requireUser(req)
    await requireModule(user.restaurantId, 'website')
    if (user.role !== 'owner') throw forbidden('Only the owner can connect a domain')
    const b = parse(z.object({ domain: z.string().min(3).max(300) }), req.body)
    if (!(await customDomainAllowed(user.restaurantId))) throw forbidden('Your plan does not include a custom domain. Upgrade in More tools › Subscription.', 'plan')
    if (!(await allow(`sitedom:${user.restaurantId}`, 20, 86400))) throw tooMany()
    const domain = normDomain(b.domain)
    if (!domain) throw bad('Enter a domain like spicehub.in or order.spicehub.in')
    await ensureSite(user.restaurantId)
    const mine = await domainsOf(user.restaurantId)
    if (mine.some((d) => d.domain === domain)) throw conflict('This domain is already connected')
    if (mine.length >= MAX_DOMAINS) throw bad(`You can connect up to ${MAX_DOMAINS} domains. Remove one first.`)
    const other = await one<{ id: string; restaurant_id: string; status: string; created_at: Date }>('SELECT id, restaurant_id, status, created_at FROM site_domains WHERE lower(domain) = $1', [domain])
    if (other) {
      // A claim that never went live for a week can be taken over: DNS proves who really owns the domain.
      const stale = other.status === 'pending' && other.created_at.getTime() < Date.now() - 7 * 86400_000
      if (!stale) throw conflict(other.status === 'blocked' ? 'This domain cannot be used on BiteChez. Contact support.' : 'This domain is already connected to another restaurant on BiteChez. Contact support if it is yours.')
      await q('DELETE FROM site_domains WHERE id = $1', [other.id])
    }
    const d = await one<{ id: string }>('INSERT INTO site_domains (restaurant_id, domain) VALUES ($1,$2) RETURNING id', [user.restaurantId, domain])
    await audit(null, { actorType: 'user', actorId: user.id, actorName: user.name, restaurantId: user.restaurantId, action: 'site.domain.add', target: domain, ip: req.ip })
    await verifyDomain(d!.id).catch(() => null)
    const row = (await domainsOf(user.restaurantId)).find((x) => x.id === d!.id)!
    return domainView(row)
  })

  app.post('/api/me/site/domains/:id/check', async (req) => {
    const user = await requireUser(req)
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const d = await one<{ id: string }>('SELECT id FROM site_domains WHERE id = $1 AND restaurant_id = $2', [id, user.restaurantId])
    if (!d) throw notFound('Domain not found')
    if (!(await allow(`sitechk:${id}`, 30, 3600))) throw tooMany('Checked many times in the last hour. BiteChez keeps checking by itself every few minutes.')
    await verifyDomain(id)
    const row = (await domainsOf(user.restaurantId)).find((x) => x.id === id)!
    return domainView(row)
  })

  app.delete('/api/me/site/domains/:id', async (req) => {
    const user = await requireUser(req)
    if (user.role !== 'owner') throw forbidden('Only the owner can remove a domain')
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const d = await one<{ domain: string; status: string }>('SELECT domain, status FROM site_domains WHERE id = $1 AND restaurant_id = $2', [id, user.restaurantId])
    if (!d) throw notFound('Domain not found')
    if (d.status === 'blocked') throw forbidden('This domain was blocked by BiteChez. Contact support to remove it.')
    await q('DELETE FROM site_domains WHERE id = $1', [id])
    await audit(null, { actorType: 'user', actorId: user.id, actorName: user.name, restaurantId: user.restaurantId, action: 'site.domain.remove', target: d.domain, ip: req.ip })
    await bustHosts()
    return { ok: true }
  })

  app.get('/api/me/site/place-search', async (req) => {
    const user = await requireUser(req)
    const { q: query } = parse(z.object({ q: z.string().trim().min(3).max(160) }), req.query)
    if (!(await allow(`placesearch:${user.restaurantId}`, 40, 86400))) throw tooMany()
    try {
      const places = await placeSearch(query)
      if (!places) throw bad('Google reviews are not switched on yet. BiteChez support can turn them on.', 'google_off')
      return { places }
    } catch (e) {
      if (e instanceof Error && !(e as { status?: number }).status) throw bad(e.message, 'google_error')
      throw e
    }
  })

  app.put('/api/me/site/place', async (req) => {
    const user = await ownerOrManager(req)
    const { placeId } = parse(z.object({ placeId: z.string().trim().max(300).regex(/^[A-Za-z0-9_-]*$/) }), req.body)
    await ensureSite(user.restaurantId)
    await q('UPDATE restaurant_sites SET place_id = $2, updated_at = now() WHERE restaurant_id = $1', [user.restaurantId, placeId])
    const reviews = placeId ? await placeReviews(placeId).catch(() => null) : null
    return { ok: true, reviews }
  })

  // Every order placed on the website, including ones whose payment never finished, so the owner sees them all.
  // stage: paying (payment window open) · unpaid (payment failed or abandoned) · then the kitchen's status.
  const STAGE_SQL = `CASE WHEN s.status = 'failed' THEN 'unpaid'
    WHEN s.status = 'awaiting_payment' THEN (CASE WHEN s.created_at < now() - interval '30 minutes' THEN 'unpaid' ELSE 'paying' END)
    ELSE COALESCE(c.status, 'new') END`
  const VIEWS: Record<string, string[]> = {
    active: ['new', 'accepted', 'preparing', 'ready', 'dispatched'],
    done: ['delivered'],
    cancelled: ['rejected', 'cancelled'],
    unpaid: ['paying', 'unpaid']
  }
  app.get('/api/me/site/orders', async (req) => {
    const user = await requireUser(req)
    const f = parse(
      z.object({
        view: z.enum(['all', 'active', 'done', 'cancelled', 'unpaid']).default('all'),
        range: z.enum(['today', '7d', '30d', 'all']).default('30d'),
        q: z.string().trim().max(60).default(''),
        before: z.string().datetime({ offset: true }).optional()
      }),
      req.query
    )
    // "Today" is the restaurant's day in India, not the server's.
    const since =
      f.range === 'today' ? "date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'" : f.range === '7d' ? "now() - interval '7 days'" : f.range === '30d' ? "now() - interval '30 days'" : "'-infinity'::timestamptz"
    const term = f.q.replace(/[%_\\]/g, '')
    const digits = term.replace(/\D/g, '')
    const base = `FROM site_orders s LEFT JOIN channel_orders c ON c.id = s.channel_order_id LEFT JOIN outlets ol ON ol.id = s.outlet_id
      WHERE s.restaurant_id = $1 AND s.created_at >= ${since}
        AND ($2 = '' OR s.code ILIKE $2 || '%' OR s.customer->>'name' ILIKE '%' || $2 || '%' OR ($3 <> '' AND s.customer->>'phone' LIKE '%' || $3 || '%'))`
    const args = [user.restaurantId, term, digits.length >= 3 ? digits : '']
    const [rows, counts, summary] = await Promise.all([
      q(
        `SELECT * FROM (SELECT s.id, s.code, s.mode, s.customer, s.items, s.subtotal, s.delivery_fee, s.gst::float AS gst, s.total, s.note, s.status AS payment,
            s.created_at, s.paid_at, s.channel_order_id, c.status AS kitchen, c.updated_at, ol.name AS outlet, ${STAGE_SQL} AS stage ${base}) x
         WHERE ($4::text[] IS NULL OR x.stage = ANY($4)) AND ($5::timestamptz IS NULL OR x.created_at < $5)
         ORDER BY x.created_at DESC LIMIT 50`,
        [...args, f.view === 'all' ? null : VIEWS[f.view], f.before ?? null]
      ),
      q<{ stage: string; n: number }>(`SELECT ${STAGE_SQL} AS stage, count(*)::int AS n ${base} GROUP BY 1`, args),
      one<{ n: number; amount: number; today_n: number; today_amount: number }>(
        `SELECT count(*)::int AS n, COALESCE(sum(s.total), 0)::int AS amount,
           count(*) FILTER (WHERE s.created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')::int AS today_n,
           COALESCE(sum(s.total) FILTER (WHERE s.created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'), 0)::int AS today_amount
         FROM site_orders s LEFT JOIN channel_orders c ON c.id = s.channel_order_id
         WHERE s.restaurant_id = $1 AND s.status = 'paid' AND COALESCE(c.status, 'new') NOT IN ('rejected', 'cancelled') AND s.created_at >= ${since}`,
        [user.restaurantId]
      )
    ])
    const by = Object.fromEntries(counts.map((c) => [c.stage, c.n]))
    const sum = (k: string[]) => k.reduce((s, x) => s + (by[x] ?? 0), 0)
    return {
      orders: rows,
      counts: { all: counts.reduce((s, c) => s + c.n, 0), active: sum(VIEWS.active), done: sum(VIEWS.done), cancelled: sum(VIEWS.cancelled), unpaid: sum(VIEWS.unpaid), new: by.new ?? 0 },
      summary: { orders: summary?.n ?? 0, revenue: summary?.amount ?? 0, todayOrders: summary?.today_n ?? 0, todayRevenue: summary?.today_amount ?? 0 },
      more: rows.length === 50
    }
  })

  // ---------------------------------------------------------------- public: the site itself
  app.get('/api/site/ping', async () => ({ ok: true }))

  /** Caddy asks this before getting an HTTPS certificate for a new host (on-demand TLS). */
  app.get('/api/site/tls-ask', async (req, reply) => {
    const { domain } = parse(z.object({ domain: z.string().min(3).max(253) }), req.query)
    if (!(await allow(`tlsask:${req.ip}`, 300, 60))) return reply.code(429).send({ ok: false })
    return (await tlsAllowed(domain)) ? { ok: true } : reply.code(404).send({ ok: false })
  })

  app.get('/api/site/data', async (req) => {
    const hs = await siteOfRequest(req)
    if (!hs) throw notFound('No website here')
    const b = await siteBundle(hs.restaurantId)
    if (!b) throw notFound('No website here')
    return { ...b, canonical: hs.canonical }
  })

  const OrderBody = z.object({
    slug: z.string().max(60).optional(),
    mode: z.enum(['delivery', 'pickup']),
    items: z.array(ItemZ).min(1).max(60),
    customer: z.object({ name: z.string().trim().min(2, 'enter your name').max(80), phone: z.string().max(20), address: z.string().trim().max(400).default(''), landmark: z.string().trim().max(120).default('') }),
    note: z.string().trim().max(300).default('')
  })

  app.post('/api/site/order', async (req) => {
    if (!(await allow(`siteorder:ip:${req.ip}`, 15, 600))) throw tooMany()
    const hs = await siteOfRequest(req)
    if (!hs) throw notFound('No website here')
    const b = parse(OrderBody, req.body)
    const s = await siteRow(hs.restaurantId)
    if (!s || !s.published || s.blocked) throw forbidden('This restaurant is not taking orders on its website right now.', 'closed')
    const cfg = readConfig(s.config)
    const gate = await restaurantGate(hs.restaurantId)
    const outlet = await siteOutlet(hs.restaurantId, s.outlet_id)
    if (!gate || !accessState(gate).ok || !outlet || outlet.status !== 'active' || !cfg.ordering.enabled) throw forbidden('This restaurant is not taking online orders right now.', 'closed')
    const st = orderingState(cfg)
    if (st.reason === 'paused') throw forbidden(`Online orders are paused for a short while. Please try again after ${new Date(st.pausedUntil).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}.`, 'paused')
    if (st.reason === 'closed_hours') throw forbidden('We are not taking online orders right now. Please order during our ordering hours.', 'closed_hours')
    if ((b.mode === 'delivery' && !cfg.ordering.delivery) || (b.mode === 'pickup' && !cfg.ordering.pickup)) throw bad(b.mode === 'delivery' ? 'Delivery is not available. Choose pickup.' : 'Pickup is not available. Choose delivery.')
    const phone = normMobile(b.customer.phone)
    if (!phone) throw bad('Enter a 10-digit mobile number', 'invalid_phone')
    if (b.mode === 'delivery' && b.customer.address.length < 8) throw bad('Enter the full delivery address', 'invalid_address')
    const gw = await pickGateway(hs.restaurantId)
    // No cash on delivery: without an online payment account the site shows the menu only.
    if (!gw) throw forbidden('This restaurant is not taking online orders right now.', 'no_gateway')
    const { menu } = await publicMenu(outlet.id)
    const os = await outletSettings(outlet.id)
    const pre = priceCart(menu, b.items, os.gstRate, 0)
    if (cfg.ordering.minOrder && pre.subtotal < cfg.ordering.minOrder) throw bad(`The minimum order is ₹${cfg.ordering.minOrder}. Add ₹${cfg.ordering.minOrder - pre.subtotal} more.`, 'min_order')
    const fee = b.mode === 'delivery' && !(cfg.ordering.freeDeliveryAbove && pre.subtotal >= cfg.ordering.freeDeliveryAbove) ? cfg.ordering.deliveryFee : 0
    const t = priceCart(menu, b.items, os.gstRate, fee)
    if (t.total < 1) throw bad('Nothing to pay')
    const token = randomBytes(18).toString('base64url')
    const c = code()
    const { pay, order } = await tx(async (cl) => {
      const pay = await one<{ id: string }>("INSERT INTO bill_payments (restaurant_id, outlet_id, gateway_id, provider, order_ref, amount, source) VALUES ($1,$2,$3,$4,$5,$6,'web') RETURNING id", [hs.restaurantId, outlet.id, gw.id, gw.provider, `web:${c}`, t.total], cl)
      const order = await one<{ id: string }>(
        'INSERT INTO site_orders (code, restaurant_id, outlet_id, mode, customer, items, subtotal, delivery_fee, gst, total, note, bill_payment_id, token, host) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id',
        [c, hs.restaurantId, outlet.id, b.mode, JSON.stringify({ name: b.customer.name, phone, address: b.mode === 'delivery' ? b.customer.address : '', landmark: b.mode === 'delivery' ? b.customer.landmark : '' }), JSON.stringify(t.lines), t.subtotal, t.deliveryFee, t.gst, t.total, b.note, pay!.id, token, req.hostname.slice(0, 200)],
        cl
      )
      return { pay: pay!, order: order! }
    })
    const checkout = await createCheckout(gw, { payId: pay.id, amount: t.total, phone, name: b.customer.name, label: `Website order ${c}`, restaurantName: cfg.name || gate.name })
    return { orderId: order.id, code: c, token, total: t.total, checkout }
  })

  const findOrder = async (id: string, token: string) => {
    const o = await one<{ id: string; code: string; token: string; mode: string; customer: { name: string }; items: unknown; subtotal: number; delivery_fee: number; gst: number; total: number; status: string; created_at: Date; paid_at: Date | null; bill_payment_id: string | null; channel_order_id: string | null; restaurant_id: string; outlet_id: string }>('SELECT * FROM site_orders WHERE id = $1', [id])
    if (!o || !safeEqual(o.token, token)) throw notFound('Order not found')
    return o
  }

  app.post('/api/site/order/:id/verify', async (req) => {
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const b = parse(z.object({ token: z.string().min(10).max(60), payId: z.string().uuid().optional() }).passthrough(), req.body)
    if (!(await allow(`siteverify:ip:${req.ip}`, 60, 600))) throw tooMany()
    const o = await findOrder(id, b.token)
    if (!o.bill_payment_id) throw notFound('Payment not found')
    const r = await settleBill(o.bill_payment_id)
    return { status: r.status, amount: r.amount }
  })

  type FoundOrder = Awaited<ReturnType<typeof findOrder>>
  const trackView = async (o: FoundOrder) => {
    const fresh = await one<{ status: string; paid_at: Date | null; channel_order_id: string | null }>('SELECT status, paid_at, channel_order_id FROM site_orders WHERE id = $1', [o.id])
    const ch = fresh?.channel_order_id ? await one<{ status: string; updated_at: Date }>('SELECT status, updated_at FROM channel_orders WHERE id = $1', [fresh.channel_order_id]) : null
    return {
      id: o.id, code: o.code, mode: o.mode, name: o.customer.name, items: o.items, subtotal: o.subtotal, deliveryFee: o.delivery_fee, gst: Number(o.gst), total: o.total,
      payment: fresh?.status ?? o.status, kitchen: ch?.status ?? null, updatedAt: ch?.updated_at ?? fresh?.paid_at ?? o.created_at, createdAt: o.created_at
    }
  }

  app.get('/api/site/order/:id', async (req) => {
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const { t } = parse(z.object({ t: z.string().min(10).max(60) }), req.query)
    if (!(await allow(`sitetrack:ip:${req.ip}`, 240, 600))) throw tooMany()
    const o = await findOrder(id, t)
    // A guest who closed the payment window early: ask the gateway once in a while.
    if (o.status === 'awaiting_payment' && o.bill_payment_id && (await allow(`sitetrack:settle:${id}`, 1, 20))) {
      await settleBill(o.bill_payment_id).catch(() => {})
    }
    return trackView(o)
  })

  /** "My orders" on the website: the orders this browser placed here (each proven by its private token). */
  app.post('/api/site/orders/mine', async (req) => {
    if (!(await allow(`sitemine:ip:${req.ip}`, 120, 600))) throw tooMany()
    const hs = await siteOfRequest(req)
    if (!hs) throw notFound('No website here')
    const b = parse(z.object({ slug: z.string().max(60).optional(), orders: z.array(z.object({ id: z.string().uuid(), token: z.string().min(10).max(60) })).max(20) }), req.body)
    if (!b.orders.length) return { orders: [] }
    const rows = await q<{ id: string; token: string; code: string; mode: string; items: { name: string; variant?: string; qty: number }[]; total: number; payment: string; kitchen: string | null; created_at: Date; updated_at: Date | null; paid_at: Date | null }>(
      `SELECT s.id, s.token, s.code, s.mode, s.items, s.total, s.status AS payment, c.status AS kitchen, s.created_at, c.updated_at, s.paid_at
       FROM site_orders s LEFT JOIN channel_orders c ON c.id = s.channel_order_id
       WHERE s.id = ANY($1::uuid[]) AND s.restaurant_id = $2 ORDER BY s.created_at DESC`,
      [b.orders.map((o) => o.id), hs.restaurantId]
    )
    const tokens = new Map(b.orders.map((o) => [o.id, o.token]))
    return {
      orders: rows
        .filter((r) => safeEqual(r.token, tokens.get(r.id) ?? ''))
        .map((r) => ({
          id: r.id, code: r.code, mode: r.mode, total: r.total, payment: r.payment, kitchen: r.kitchen, createdAt: r.created_at, updatedAt: r.updated_at ?? r.paid_at ?? r.created_at,
          items: r.items.map((i) => ({ name: i.variant ? `${i.name} (${i.variant})` : i.name, qty: i.qty }))
        }))
    }
  })

  /** The same as above, pushed to the guest's browser the moment the restaurant changes it (Server-Sent Events). */
  app.get('/api/site/order/:id/live', async (req, reply) => {
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const { t } = parse(z.object({ t: z.string().min(10).max(60) }), req.query)
    if (!(await allow(`sitelive:ip:${req.ip}`, 60, 600))) throw tooMany()
    const o = await findOrder(id, t)
    reply.hijack()
    const res = reply.raw
    res.writeHead(200, { ...(reply.getHeaders() as Record<string, string>), 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })
    let closed = false
    let last = ''
    const send = async () => {
      if (closed) return
      try {
        const v = await trackView(o)
        const json = JSON.stringify(v)
        if (json === last || closed) return
        last = json
        res.write(`event: order\ndata: ${json}\n\n`)
      } catch {
        /* next change tries again */
      }
    }
    res.write('retry: 3000\n\n')
    await send()
    const off = onLive(`siteorder:${id}`, () => void send())
    // A comment line every 25 s keeps proxies from closing a quiet connection; a slow check covers missed events.
    const beat = setInterval(() => (closed ? undefined : (res.write(': ping\n\n'), void send())), 25_000)
    // Browsers reconnect by themselves; closing after a while frees connections from tabs left open.
    const stop = setTimeout(() => res.end(), 30 * 60_000)
    const forget = trackStream(() => res.end())
    const done = () => {
      if (closed) return
      closed = true
      off()
      forget()
      clearInterval(beat)
      clearTimeout(stop)
    }
    req.raw.on('close', done)
    res.on('close', done)
  })

  // ---------------------------------------------------------------- owner: switch website ordering on or off, or pause it
  const orderingView = async (restaurantId: string) => {
    const s = await ensureSite(restaurantId)
    const cfg = readConfig(s.config)
    const st = orderingState(cfg)
    const gw = await one('SELECT 1 FROM restaurant_gateways WHERE restaurant_id = $1 AND active LIMIT 1', [restaurantId])
    return {
      published: s.published && !s.blocked, url: siteUrl(s.slug), enabled: cfg.ordering.enabled, pausedUntil: st.pausedUntil, taking: st.taking && !!gw, reason: !gw ? 'no_gateway' : st.reason,
      autoAccept: cfg.ordering.autoAccept, customHours: cfg.ordering.customHours, hours: orderHours(cfg) ?? null
    }
  }
  app.get('/api/me/site/ordering', async (req) => {
    const user = await requireUser(req)
    return orderingView(user.restaurantId)
  })
  app.put('/api/me/site/ordering', async (req) => {
    const user = await ownerOrManager(req)
    const b = parse(z.object({ enabled: z.boolean().optional(), pauseMins: z.number().int().min(0).max(24 * 60).optional(), autoAccept: z.boolean().optional() }), req.body)
    const s = await ensureSite(user.restaurantId)
    const cfg = readConfig(s.config)
    if (b.enabled !== undefined) cfg.ordering.enabled = b.enabled
    if (b.enabled) cfg.ordering.pausedUntil = 0
    if (b.pauseMins !== undefined) cfg.ordering.pausedUntil = b.pauseMins ? Date.now() + b.pauseMins * 60_000 : 0
    if (b.autoAccept !== undefined) cfg.ordering.autoAccept = b.autoAccept
    await q('UPDATE restaurant_sites SET config = $2, updated_at = now() WHERE restaurant_id = $1', [user.restaurantId, JSON.stringify(cfg)])
    await audit(null, { actorType: 'user', actorId: user.id, actorName: user.name, restaurantId: user.restaurantId, action: 'site.ordering', target: s.slug, detail: b, ip: req.ip })
    await bustSite(user.restaurantId, s.outlet_id)
    return orderingView(user.restaurantId)
  })

  // ---------------------------------------------------------------- admin: Admin › Websites
  app.get('/api/admin/sites', async (req) => {
    await requireAdmin(req)
    const { search } = parse(z.object({ search: z.string().max(80).default('') }), req.query)
    const like = `%${search.toLowerCase()}%`
    const sites = await q(
      `SELECT s.restaurant_id, r.name AS restaurant, r.plan_id, r.status AS restaurant_status, s.slug, s.published, s.blocked, s.blocked_reason, s.updated_at,
         (s.place_id <> '') AS google,
         (SELECT count(*)::int FROM site_orders o WHERE o.restaurant_id = s.restaurant_id AND o.status = 'paid') AS orders,
         (SELECT COALESCE(sum(total),0)::int FROM site_orders o WHERE o.restaurant_id = s.restaurant_id AND o.status = 'paid') AS revenue
       FROM restaurant_sites s JOIN restaurants r ON r.id = s.restaurant_id
       WHERE $1 = '%%' OR lower(r.name) LIKE $1 OR lower(s.slug) LIKE $1 OR EXISTS (SELECT 1 FROM site_domains d WHERE d.restaurant_id = s.restaurant_id AND lower(d.domain) LIKE $1)
       ORDER BY s.updated_at DESC LIMIT 200`,
      [like]
    )
    const domains = await q('SELECT d.id, d.restaurant_id, d.domain, d.status, d.last_error, d.last_check_at, d.https_ok, d.live_at, d.blocked_reason, d.created_at, r.name AS restaurant FROM site_domains d JOIN restaurants r ON r.id = d.restaurant_id ORDER BY d.created_at DESC LIMIT 500')
    const counts = await one<{ sites: number; published: number; live: number; pending: number; orders: number; revenue: number }>(
      `SELECT (SELECT count(*)::int FROM restaurant_sites) AS sites, (SELECT count(*)::int FROM restaurant_sites WHERE published AND NOT blocked) AS published,
              (SELECT count(*)::int FROM site_domains WHERE status = 'live') AS live, (SELECT count(*)::int FROM site_domains WHERE status = 'pending') AS pending,
              (SELECT count(*)::int FROM site_orders WHERE status = 'paid' AND created_at > now() - interval '30 days') AS orders,
              (SELECT COALESCE(sum(total),0)::int FROM site_orders WHERE status = 'paid' AND created_at > now() - interval '30 days') AS revenue`
    )
    return { sites: sites.map((s) => ({ ...s, url: siteUrl(String(s.slug)) })), domains, counts }
  })

  app.post('/api/admin/sites/:restaurantId/block', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const { restaurantId } = parse(z.object({ restaurantId: z.string().uuid() }), req.params)
    const b = parse(z.object({ blocked: z.boolean(), reason: z.string().max(300).default('') }), req.body)
    const s = await one<{ slug: string }>('UPDATE restaurant_sites SET blocked = $2, blocked_reason = $3, updated_at = now() WHERE restaurant_id = $1 RETURNING slug', [restaurantId, b.blocked, b.blocked ? b.reason || null : null])
    if (!s) throw notFound('Site not found')
    await audit(null, { actorType: 'admin', actorId: a.id, actorName: a.name, restaurantId, action: b.blocked ? 'site.block' : 'site.unblock', target: s.slug, detail: { reason: b.reason }, ip: req.ip })
    await bustHosts()
    return { ok: true }
  })

  app.post('/api/admin/sites/domains/:id/block', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const b = parse(z.object({ blocked: z.boolean(), reason: z.string().max(300).default('') }), req.body)
    const d = await one<{ domain: string; restaurant_id: string }>(
      b.blocked ? "UPDATE site_domains SET status = 'blocked', blocked_reason = $2, https_ok = false WHERE id = $1 RETURNING domain, restaurant_id" : "UPDATE site_domains SET status = 'pending', blocked_reason = NULL, last_check_at = NULL WHERE id = $1 RETURNING domain, restaurant_id",
      b.blocked ? [id, b.reason || null] : [id]
    )
    if (!d) throw notFound('Domain not found')
    await audit(null, { actorType: 'admin', actorId: a.id, actorName: a.name, restaurantId: d.restaurant_id, action: b.blocked ? 'site.domain.block' : 'site.domain.unblock', target: d.domain, detail: { reason: b.reason }, ip: req.ip })
    await bustHosts()
    if (!b.blocked) await verifyDomain(id).catch(() => {})
    return { ok: true }
  })

  app.post('/api/admin/sites/domains/:id/check', async (req) => {
    await requireAdmin(req, 'support')
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const r = await verifyDomain(id)
    if (!r) throw notFound('Domain not found or blocked')
    return r
  })

  app.delete('/api/admin/sites/domains/:id', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const d = await one<{ domain: string; restaurant_id: string }>('DELETE FROM site_domains WHERE id = $1 RETURNING domain, restaurant_id', [id])
    if (!d) throw notFound('Domain not found')
    await audit(null, { actorType: 'admin', actorId: a.id, actorName: a.name, restaurantId: d.restaurant_id, action: 'site.domain.remove', target: d.domain, ip: req.ip })
    await bustHosts()
    return { ok: true }
  })

  app.get('/api/admin/sites/settings', async (req) => {
    await requireAdmin(req)
    const s = await sitesSettings()
    const key = await googleKey()
    return { googleKey: key ? mask(key) : '', googleFromEnv: !s.googleKeyEnc && !!key, serverIp: s.serverIp, detectedIps: await serverIps().catch(() => []), customDomainPlans: s.customDomainPlans, main: mainDomain(), cname: cnameTarget() }
  })

  app.put('/api/admin/sites/settings', async (req) => {
    const a = await requireAdmin(req, 'owner')
    const b = parse(z.object({ googleKey: z.string().trim().max(200).optional(), serverIp: z.string().trim().max(200).regex(/^[0-9a-fA-F.:, ]*$/).optional(), customDomainPlans: z.array(z.string().max(40)).max(20).nullable().optional() }), req.body)
    const s = await sitesSettings()
    const next = { ...s }
    if (b.googleKey !== undefined) next.googleKeyEnc = b.googleKey ? encryptKey(b.googleKey) : ''
    if (b.serverIp !== undefined) next.serverIp = b.serverIp
    if (b.customDomainPlans !== undefined) next.customDomainPlans = b.customDomainPlans
    await saveSitesSettings(next)
    await bust('c:sites:ips')
    await audit(null, { actorType: 'admin', actorId: a.id, actorName: a.name, action: 'sites.settings', detail: { googleKey: b.googleKey !== undefined ? (b.googleKey ? 'set' : 'cleared') : undefined, serverIp: b.serverIp, customDomainPlans: b.customDomainPlans }, ip: req.ip })
    return { ok: true }
  })
}
