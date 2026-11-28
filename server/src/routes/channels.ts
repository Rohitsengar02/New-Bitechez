import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { randomBytes } from 'node:crypto'
import { q, one, tx } from '../db.js'
import { allow } from '../redis.js'
import { parse, bad, notFound, tooMany, forbidden } from '../lib/http.js'
import { requireUser } from '../lib/auth.js'
import { normMobile, safeEqual } from '../lib/security.js'
import { encrypt, decrypt, mask } from '../lib/gateways.js'
import { config } from '../config.js'
import { siteOrderChanged } from './sites.js'
import { requireModule } from '../lib/platform.js'

// Online ordering platforms. Swiggy and Zomato do not offer an open API: orders reach a POS through their
// partner integration or through a middleware such as UrbanPiper. Either way they POST each order to this
// outlet's private webhook URL; the order lands on the POS like a QR order (KOT printed, bill opened).

export const PLATFORMS = {
  swiggy: { name: 'Swiggy', channel: 'Swiggy' },
  zomato: { name: 'Zomato', channel: 'Zomato' },
  magicpin: { name: 'magicpin', channel: 'Delivery' },
  ondc: { name: 'ONDC', channel: 'Delivery' },
  urbanpiper: { name: 'UrbanPiper', channel: 'Delivery' },
  website: { name: 'Own website', channel: 'Delivery' },
  custom: { name: 'Other app', channel: 'Delivery' }
} as const
type PlatformId = keyof typeof PLATFORMS
const Platform = z.enum(Object.keys(PLATFORMS) as [PlatformId, ...PlatformId[]])
const STATUSES = ['new', 'accepted', 'preparing', 'ready', 'dispatched', 'delivered', 'rejected', 'cancelled'] as const
/** Order of the steps: an automatic update from the POS only ever moves an order forward. */
const RANK: Record<string, number> = { new: 0, accepted: 1, preparing: 2, ready: 3, dispatched: 4, delivered: 5, rejected: 9, cancelled: 9 }

type Link = { outlet_id: string; restaurant_id: string; platform: PlatformId; enabled: boolean; store_id: string; api_key_enc: string | null; api_user: string; hook_secret: string; auto_accept: boolean; prep_minutes: number; orders_count: number; last_order_at: Date | null; last_error: string | null }

const hookUrl = (l: Pick<Link, 'platform' | 'outlet_id' | 'hook_secret'>) => `${config.publicUrl}/api/hooks/orders/${l.platform}/${l.outlet_id}/${l.hook_secret}`
const view = (l: Link) => ({
  platform: l.platform, name: PLATFORMS[l.platform].name, enabled: l.enabled, storeId: l.store_id, apiUser: l.api_user, apiKey: l.api_key_enc ? mask(safeDecrypt(l.api_key_enc)) : '',
  webhookUrl: hookUrl(l), autoAccept: l.auto_accept, prepMinutes: l.prep_minutes, ordersCount: l.orders_count, lastOrderAt: l.last_order_at, lastError: l.last_error
})
const safeDecrypt = (s: string) => {
  try {
    return decrypt(s)
  } catch {
    return ''
  }
}

type NormItem = { name: string; qty: number; price: number; itemId?: string; note?: string }
type NormOrder = { extId: string; platform: PlatformId; customer: { name: string; phone: string; address: string }; items: NormItem[]; total: number; note: string; payment: string }

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const str = (v: unknown, n = 200) => String(v ?? '').slice(0, n)

/** Reads the common payload shapes: UrbanPiper's order webhook, and BiteChez's simple format (documented on the setup screen). */
function normalise(platform: PlatformId, body: any): NormOrder | null {
  // UrbanPiper: { order: { details: { id, order_total, channel, instructions }, items: [...], payment: [...] }, customer: { name, phone, address } }
  if (body?.order?.details) {
    const d = body.order.details
    const ch = str(d.channel, 30).toLowerCase()
    const items: NormItem[] = (body.order.items ?? []).map((i: any) => ({
      name: str(i.title ?? i.name, 120), qty: Math.max(1, Math.round(num(i.quantity ?? i.qty))), price: Math.round(num(i.price)), itemId: str(i.merchant_id ?? i.id, 60) || undefined,
      note: [...(i.options_to_add ?? []).map((o: any) => str(o.title, 40)), str(i.instructions, 80)].filter(Boolean).join(', ') || undefined
    }))
    const a = body.customer?.address ?? {}
    return {
      extId: str(d.id ?? d.ext_platforms?.[0]?.id, 60), platform: (ch in PLATFORMS ? ch : platform) as PlatformId,
      customer: { name: str(body.customer?.name, 80), phone: str(body.customer?.phone, 20), address: [a.line_1, a.line_2, a.sub_locality, a.city, a.pin].filter(Boolean).map((x: unknown) => str(x, 80)).join(', ') },
      items, total: Math.round(num(d.order_total ?? d.order_subtotal)), note: str(d.instructions, 300), payment: str(body.order.payment?.[0]?.option ?? '', 30)
    }
  }
  // BiteChez format: { id, customer: { name, phone, address }, items: [{ id?, name, qty, price, note? }], total, note, payment }
  if (body?.id && Array.isArray(body.items)) {
    return {
      extId: str(body.id, 60), platform,
      customer: { name: str(body.customer?.name, 80), phone: str(body.customer?.phone, 20), address: str(body.customer?.address, 300) },
      items: body.items.map((i: any) => ({ name: str(i.name, 120), qty: Math.max(1, Math.round(num(i.qty ?? i.quantity))), price: Math.round(num(i.price)), itemId: str(i.id, 60) || undefined, note: str(i.note, 120) || undefined })),
      total: Math.round(num(body.total)), note: str(body.note, 300), payment: str(body.payment, 30)
    }
  }
  return null
}

async function deliver(link: Link, o: NormOrder, raw: unknown, test = false) {
  if (!o.extId || !o.items.length || o.items.length > 100 || o.items.some((i) => !i.name)) throw bad('Order needs an id and at least one item with a name')
  const total = o.total || o.items.reduce((a, i) => a + i.qty * i.price, 0)
  return tx(async (c) => {
    const row = await one<{ id: string }>(
      `INSERT INTO channel_orders (outlet_id, restaurant_id, platform, ext_id, status, customer, items, total, raw) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (outlet_id, platform, ext_id) DO NOTHING RETURNING id`,
      [link.outlet_id, link.restaurant_id, o.platform, o.extId, link.auto_accept ? 'accepted' : 'new', JSON.stringify(o.customer), JSON.stringify(o.items), total, JSON.stringify(raw ?? null)],
      c
    )
    if (!row) return { duplicate: true }
    await q('UPDATE channel_links SET orders_count = orders_count + 1, last_order_at = now(), last_error = NULL WHERE outlet_id = $1 AND platform = $2', [link.outlet_id, link.platform], c)
    const p = PLATFORMS[o.platform] ?? PLATFORMS[link.platform]
    const ev = {
      type: 'online', ref: `ch_${row.id.replace(/-/g, '').slice(0, 24)}`, channelOrderId: row.id, platform: o.platform, platformName: p.name, channel: p.channel, extId: o.extId,
      name: o.customer.name, phone: normMobile(o.customer.phone) ?? '', address: o.customer.address, note: o.note, payment: o.payment, total, test, autoAccepted: link.auto_accept,
      lines: o.items.map((i) => ({ name: i.name, qty: i.qty, price: i.price, itemId: i.itemId, note: i.note })), at: Date.now()
    }
    await q(`INSERT INTO sync_docs (outlet_id, store, coll, doc_id, data, device) VALUES ($1,'qr','inbox',$2,$3,'channel') ON CONFLICT DO NOTHING`, [link.outlet_id, ev.ref, JSON.stringify(ev)], c)
    return { id: row.id }
  })
}

/** Tells UrbanPiper the new status when the outlet uses it and saved its API key. Other platforms are updated on their own tablet. */
async function pushStatus(link: Link, extId: string, status: string) {
  if (link.platform !== 'urbanpiper' && !link.api_key_enc) return { pushed: false }
  const key = link.api_key_enc ? safeDecrypt(link.api_key_enc) : ''
  if (!key || !link.api_user) return { pushed: false }
  const map: Record<string, string> = { accepted: 'Acknowledged', ready: 'Food Ready', dispatched: 'Dispatched', delivered: 'Completed', rejected: 'Cancelled', cancelled: 'Cancelled' }
  if (!map[status]) return { pushed: false }
  const r = await fetch(`${process.env.URBANPIPER_URL || 'https://api.urbanpiper.com'}/external/api/v1/orders/${encodeURIComponent(extId)}/status/`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', authorization: `apikey ${link.api_user}:${key}` },
    body: JSON.stringify({ new_status: map[status], message: `Updated from BiteChez POS` }),
    signal: AbortSignal.timeout(15_000)
  }).catch(() => null)
  if (!r?.ok) {
    await q('UPDATE channel_links SET last_error = $3 WHERE outlet_id = $1 AND platform = $2', [link.outlet_id, link.platform, `Status update failed (${r?.status ?? 'no connection'})`])
    return { pushed: false, error: true }
  }
  return { pushed: true }
}

export default async function channelRoutes(app: FastifyInstance) {
  const outletOf = async (restaurantId: string, outletId: string) => {
    const o = await one<{ id: string }>('SELECT id FROM outlets WHERE id = $1 AND restaurant_id = $2', [outletId, restaurantId])
    if (!o) throw notFound('Outlet not found')
    return o.id
  }

  app.get('/api/me/channels', async (req) => {
    const user = await requireUser(req)
    const { outletId } = parse(z.object({ outletId: z.string().uuid() }), req.query)
    await outletOf(user.restaurantId, outletId)
    const links = await q<Link>('SELECT * FROM channel_links WHERE outlet_id = $1', [outletId])
    const orders = await q('SELECT id, platform, ext_id, status, customer, items, total, created_at, updated_at FROM channel_orders WHERE outlet_id = $1 ORDER BY created_at DESC LIMIT 60', [outletId])
    const today = await q<{ platform: string; n: number; amount: number }>("SELECT platform, count(*)::int AS n, COALESCE(sum(total),0)::int AS amount FROM channel_orders WHERE outlet_id = $1 AND created_at > date_trunc('day', now()) AND status NOT IN ('rejected','cancelled') GROUP BY 1", [outletId])
    return { platforms: Object.entries(PLATFORMS).map(([id, p]) => ({ id, ...p })), links: links.map(view), orders, today }
  })

  app.put('/api/me/channels/:platform', async (req) => {
    const user = await requireUser(req)
    await requireModule(user.restaurantId, 'online')
    if (user.role !== 'owner' && user.role !== 'manager') throw forbidden()
    const { platform } = parse(z.object({ platform: Platform }), req.params)
    const b = parse(
      z.object({ outletId: z.string().uuid(), enabled: z.boolean(), storeId: z.string().trim().max(80).default(''), apiUser: z.string().trim().max(120).default(''), apiKey: z.string().trim().max(300).optional(), autoAccept: z.boolean().default(false), prepMinutes: z.number().int().min(5).max(120).default(20) }),
      req.body
    )
    const outletId = await outletOf(user.restaurantId, b.outletId)
    const keyEnc = b.apiKey ? encrypt(b.apiKey) : null
    const l = await one<Link>(
      `INSERT INTO channel_links (outlet_id, restaurant_id, platform, enabled, store_id, api_user, api_key_enc, hook_secret, auto_accept, prep_minutes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT (outlet_id, platform) DO UPDATE SET enabled = $4, store_id = $5, api_user = $6, api_key_enc = COALESCE($7, channel_links.api_key_enc), auto_accept = $9, prep_minutes = $10, updated_at = now()
       RETURNING *`,
      [outletId, user.restaurantId, platform, b.enabled, b.storeId, b.apiUser, keyEnc, randomBytes(18).toString('base64url'), b.autoAccept, b.prepMinutes]
    )
    return view(l!)
  })

  app.post('/api/me/channels/:platform/rotate', async (req) => {
    const user = await requireUser(req)
    const { platform } = parse(z.object({ platform: Platform }), req.params)
    const { outletId } = parse(z.object({ outletId: z.string().uuid() }), req.body)
    await outletOf(user.restaurantId, outletId)
    const l = await one<Link>('UPDATE channel_links SET hook_secret = $3, updated_at = now() WHERE outlet_id = $1 AND platform = $2 RETURNING *', [outletId, platform, randomBytes(18).toString('base64url')])
    if (!l) throw notFound('Set up this platform first')
    return view(l)
  })

  app.delete('/api/me/channels/:platform', async (req) => {
    const user = await requireUser(req)
    const { platform } = parse(z.object({ platform: Platform }), req.params)
    const { outletId } = parse(z.object({ outletId: z.string().uuid() }), req.query)
    await outletOf(user.restaurantId, outletId)
    await q('DELETE FROM channel_links WHERE outlet_id = $1 AND platform = $2', [outletId, platform])
    return { ok: true }
  })

  /** Sends a sample order through the same path a real one takes, so the owner sees it arrive on the POS. */
  app.post('/api/me/channels/:platform/test', async (req) => {
    const user = await requireUser(req)
    const { platform } = parse(z.object({ platform: Platform }), req.params)
    const b = parse(z.object({ outletId: z.string().uuid(), items: z.array(z.object({ name: z.string().max(120), qty: z.number().int().min(1).max(20), price: z.number().int().min(0), id: z.string().max(60).optional() })).min(1).max(10) }), req.body)
    await outletOf(user.restaurantId, b.outletId)
    if (!(await allow(`ch:test:${b.outletId}`, 20, 3600))) throw tooMany()
    const l = await one<Link>('SELECT * FROM channel_links WHERE outlet_id = $1 AND platform = $2', [b.outletId, platform])
    if (!l) throw notFound('Set up this platform first')
    const order: NormOrder = { extId: `TEST-${Date.now().toString(36).toUpperCase()}`, platform, customer: { name: 'Test customer', phone: '', address: 'Test order from BiteChez' }, items: b.items.map((i) => ({ name: i.name, qty: i.qty, price: i.price, itemId: i.id })), total: 0, note: 'Test order. Do not cook.', payment: 'prepaid' }
    return deliver(l, order, { test: true }, true)
  })

  app.post('/api/me/channels/orders/:id/status', async (req) => {
    const user = await requireUser(req)
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const b = parse(z.object({ status: z.enum(STATUSES), auto: z.boolean().optional() }), req.body)
    const cur = await one<{ status: string }>('SELECT status FROM channel_orders WHERE id = $1 AND restaurant_id = $2', [id, user.restaurantId])
    if (!cur) throw notFound('Order not found')
    // Several counters report the kitchen's progress: a late or repeated report never moves an order back.
    if (b.auto && (RANK[b.status] ?? 0) <= (RANK[cur.status] ?? 0)) return { ok: true, skipped: true }
    const o = await one<{ outlet_id: string; platform: PlatformId; ext_id: string }>('UPDATE channel_orders SET status = $3, updated_at = now() WHERE id = $1 AND restaurant_id = $2 RETURNING outlet_id, platform, ext_id', [id, user.restaurantId, b.status])
    if (!o) throw notFound('Order not found')
    if (o.platform === 'website') await siteOrderChanged(id)
    const l = await one<Link>("SELECT * FROM channel_links WHERE outlet_id = $1 AND (platform = $2 OR platform = 'urbanpiper') ORDER BY (platform = 'urbanpiper') DESC LIMIT 1", [o.outlet_id, o.platform])
    const pushed = l ? await pushStatus(l, o.ext_id, b.status) : { pushed: false }
    return { ok: true, ...pushed }
  })

  // ---------------------------------------------------------------- incoming orders (public, secret URL)
  app.post('/api/hooks/orders/:platform/:outletId/:secret', { bodyLimit: 512 * 1024 }, async (req) => {
    const p = parse(z.object({ platform: Platform, outletId: z.string().uuid(), secret: z.string().min(10).max(80) }), req.params)
    if (!(await allow(`ch:hook:${p.outletId}`, 600, 3600))) throw tooMany()
    const l = await one<Link>('SELECT * FROM channel_links WHERE outlet_id = $1 AND platform = $2', [p.outletId, p.platform])
    if (!l || !safeEqual(l.hook_secret, p.secret)) throw notFound('Unknown webhook')
    if (!l.enabled) throw forbidden('This platform is switched off in BiteChez', 'channel_off')
    const body = req.body as any
    // Status updates from the platform (for example a cancelled order) carry no items.
    const st = body?.order_status ?? body?.new_state ?? body?.status
    const sid = str(body?.order_id ?? body?.id ?? body?.order?.details?.id, 60)
    if (st && sid && !body?.items && !body?.order?.items) {
      const s = String(st).toLowerCase()
      const status = s.includes('cancel') ? 'cancelled' : s.includes('deliver') || s.includes('complete') ? 'delivered' : s.includes('dispatch') ? 'dispatched' : null
      if (status) await q('UPDATE channel_orders SET status = $4, updated_at = now() WHERE outlet_id = $1 AND platform = $2 AND ext_id = $3', [p.outletId, p.platform, sid, status])
      return { ok: true }
    }
    const o = normalise(p.platform, body)
    if (!o) {
      await q('UPDATE channel_links SET last_error = $3 WHERE outlet_id = $1 AND platform = $2', [p.outletId, p.platform, 'Received an order in a format BiteChez could not read'])
      throw bad('Unreadable order. Send { id, items: [{ name, qty, price }], customer, total }.')
    }
    const r = await deliver(l, o, body)
    return { ok: true, ...r }
  })
}
