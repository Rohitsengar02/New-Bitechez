import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { q, one, tx } from '../db.js'
import { allow } from '../redis.js'
import { parse, bad, notFound, tooMany, forbidden } from '../lib/http.js'
import { requireUser, requireAdmin } from '../lib/auth.js'
import { audit, settings } from '../lib/platform.js'
import { normMobile } from '../lib/security.js'
import { config } from '../config.js'
import { cashfreeAccount } from '../lib/subpay.js'
import { cf, type CfOrder } from './billing.js'

// BiteChez supplies store: restaurants order packaging, paper rolls, printers and other supplies from
// More tools › Order supplies. The super admin manages categories, products, limits and orders.

export type StoreItem = { productId: string; name: string; unit: string; image: string | null; price: number; gstPct: number; qty: number; amount: number; gst: number }
const STATUSES = ['placed', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled'] as const

/** Store options set by the admin: delivery charge and the order total above which delivery is free. */
async function storeSettings() {
  const s = (await settings()) as unknown as { store?: { deliveryFee?: number; freeAbove?: number; cod?: boolean; note?: string } }
  return { deliveryFee: Math.max(0, Math.round(s.store?.deliveryFee ?? 80)), freeAbove: Math.max(0, Math.round(s.store?.freeAbove ?? 1500)), cod: s.store?.cod !== false, note: s.store?.note ?? '' }
}

/** Checks Cashfree for a store order paid online. Safe to call more than once. */
export async function settleStoreOrder(orderId: string) {
  const so = await one<{ id: string; total: number; payment_status: string }>('SELECT id, total, payment_status FROM store_orders WHERE gateway_order_id = $1', [orderId])
  if (!so) return { status: 'unknown' as const }
  if (so.payment_status === 'paid') return { status: 'paid' as const }
  const o = await cf<CfOrder>('GET', `/orders/${encodeURIComponent(orderId)}`)
  if (o.order_status === 'PAID' && Math.round(Number(o.order_amount)) === so.total) {
    await q(`UPDATE store_orders SET payment_status = 'paid', status = CASE WHEN status = 'placed' THEN 'confirmed' ELSE status END,
      history = history || $2::jsonb, updated_at = now() WHERE id = $1 AND payment_status <> 'paid'`, [so.id, JSON.stringify([{ at: new Date().toISOString(), status: 'confirmed', note: 'Paid online', by: 'Cashfree' }])])
    return { status: 'paid' as const }
  }
  if (o.order_status === 'EXPIRED' || o.order_status === 'TERMINATED') {
    await q("UPDATE store_orders SET payment_status = 'failed', updated_at = now() WHERE id = $1 AND payment_status = 'pending'", [so.id])
    return { status: 'failed' as const }
  }
  return { status: 'pending' as const }
}

const sniff = (buf: Buffer) =>
  buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP' ? 'image/webp'
    : buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff ? 'image/jpeg'
      : buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? 'image/png' : null

const Category = z.object({ name: z.string().trim().min(2).max(60), icon: z.string().max(30).default('package'), sort: z.number().int().min(0).max(9999).default(0), active: z.boolean().default(true) })
const Product = z
  .object({
    categoryId: z.string().uuid().nullable().default(null),
    name: z.string().trim().min(2).max(120),
    description: z.string().max(1000).default(''),
    unit: z.string().trim().min(1).max(30).default('piece'),
    price: z.number().int().min(0).max(10_000_000),
    mrp: z.number().int().min(0).max(10_000_000).nullable().default(null),
    gstPct: z.number().min(0).max(28).default(18),
    image: z.string().max(300).nullable().default(null),
    minQty: z.number().int().min(1).max(100000).default(1),
    maxQty: z.number().int().min(1).max(100000).default(100),
    step: z.number().int().min(1).max(10000).default(1),
    stock: z.number().int().min(0).max(10_000_000).nullable().default(null),
    active: z.boolean().default(true),
    featured: z.boolean().default(false),
    sort: z.number().int().min(0).max(9999).default(0)
  })
  .refine((p) => p.maxQty >= p.minQty, { message: 'Most per order must be at least the least per order', path: ['maxQty'] })

const productCols = `id, category_id AS "categoryId", name, description, unit, price, mrp, gst_pct::float AS "gstPct", image, min_qty AS "minQty", max_qty AS "maxQty", step, stock, active, featured, sort`

export default async function storeRoutes(app: FastifyInstance) {
  // ---------------------------------------------------------------- restaurant side
  app.get('/api/store/catalog', async (req) => {
    await requireUser(req)
    const [categories, products, s] = await Promise.all([
      q('SELECT id, name, icon, sort FROM store_categories WHERE active ORDER BY sort, name'),
      q(`SELECT ${productCols} FROM store_products WHERE active ORDER BY featured DESC, sort, name`),
      storeSettings()
    ])
    const pay = await cashfreeAccount()
    return { categories, products, delivery: { fee: s.deliveryFee, freeAbove: s.freeAbove }, cod: s.cod, online: pay.source !== 'none', note: s.note }
  })

  app.get('/api/store/orders', async (req) => {
    const user = await requireUser(req)
    return q('SELECT id, no, items, subtotal, gst, delivery, total, status, payment_method, payment_status, ship_name, ship_phone, ship_address, note, tracking, history, created_at FROM store_orders WHERE restaurant_id = $1 ORDER BY created_at DESC LIMIT 100', [user.restaurantId])
  })

  app.post('/api/store/orders', async (req) => {
    const user = await requireUser(req)
    if (user.role !== 'owner' && user.role !== 'manager') throw forbidden()
    if (!(await allow(`store:o:${user.restaurantId}`, 20, 3600))) throw tooMany()
    const b = parse(
      z.object({
        items: z.array(z.object({ productId: z.string().uuid(), qty: z.number().int().min(1).max(100000) })).min(1).max(60),
        outletId: z.string().uuid().optional(),
        ship: z.object({ name: z.string().trim().min(2).max(80), phone: z.string(), address: z.string().trim().min(10).max(400) }),
        note: z.string().max(400).default(''),
        payment: z.enum(['cod', 'online'])
      }),
      req.body
    )
    const phone = normMobile(b.ship.phone)
    if (!phone) throw bad('Enter a valid 10-digit mobile number for delivery')
    const s = await storeSettings()
    if (b.payment === 'cod' && !s.cod) throw bad('Pay online for supplies orders.')
    const outletId = b.outletId ? (await one<{ id: string }>('SELECT id FROM outlets WHERE id = $1 AND restaurant_id = $2', [b.outletId, user.restaurantId]))?.id ?? null : null
    const created = await tx(async (c) => {
      const items: StoreItem[] = []
      for (const it of b.items) {
        const p = await one<{ id: string; name: string; unit: string; image: string | null; price: number; gst_pct: string; min_qty: number; max_qty: number; step: number; stock: number | null; active: boolean }>(
          'SELECT id, name, unit, image, price, gst_pct, min_qty, max_qty, step, stock, active FROM store_products WHERE id = $1 FOR UPDATE',
          [it.productId],
          c
        )
        if (!p || !p.active) throw bad('A product in your cart is no longer available. Refresh the store.')
        if (it.qty < p.min_qty) throw bad(`${p.name}: order at least ${p.min_qty} ${p.unit}`)
        if (it.qty > p.max_qty) throw bad(`${p.name}: at most ${p.max_qty} ${p.unit} per order`)
        if ((it.qty - p.min_qty) % p.step) throw bad(`${p.name}: order in packs of ${p.step}`)
        if (p.stock !== null && p.stock < it.qty) throw bad(`${p.name}: only ${p.stock} left`)
        if (p.stock !== null) await q('UPDATE store_products SET stock = stock - $2 WHERE id = $1', [p.id, it.qty], c)
        const amount = p.price * it.qty
        const gstPct = Number(p.gst_pct)
        items.push({ productId: p.id, name: p.name, unit: p.unit, image: p.image, price: p.price, gstPct, qty: it.qty, amount, gst: Math.round((amount * gstPct) / 100) })
      }
      const subtotal = items.reduce((a, x) => a + x.amount, 0)
      const gst = items.reduce((a, x) => a + x.gst, 0)
      const delivery = s.freeAbove && subtotal >= s.freeAbove ? 0 : s.deliveryFee
      const total = subtotal + gst + delivery
      const hist = [{ at: new Date().toISOString(), status: 'placed', note: b.payment === 'cod' ? 'Pay on delivery' : 'Waiting for online payment', by: user.name }]
      return one<{ id: string; no: number; total: number }>(
        `INSERT INTO store_orders (restaurant_id, outlet_id, placed_by, placed_by_name, items, subtotal, gst, delivery, total, payment_method, ship_name, ship_phone, ship_address, note, history)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id, no, total`,
        [user.restaurantId, outletId, user.id, user.name, JSON.stringify(items), subtotal, gst, delivery, total, b.payment, b.ship.name, phone, b.ship.address, b.note, JSON.stringify(hist)],
        c
      )
    })
    await audit(null, { actorType: 'user', actorId: user.id, actorName: user.name, restaurantId: user.restaurantId, action: 'store.order', target: `#${created!.no}`, detail: { total: created!.total, payment: b.payment }, ip: req.ip })
    if (b.payment === 'cod') return { id: created!.id, no: created!.no, total: created!.total }
    const pay = await cashfreeAccount()
    const orderId = `so_${created!.id.replace(/-/g, '')}`
    const o = await cf<CfOrder>('POST', '/orders', {
      order_id: orderId,
      order_amount: created!.total,
      order_currency: 'INR',
      customer_details: { customer_id: `u_${user.id.replace(/-/g, '')}`, customer_name: user.name, customer_email: user.email || undefined, customer_phone: user.mobile },
      order_meta: { notify_url: `${config.publicUrl}/api/billing/webhook` },
      order_note: `BiteChez supplies order #${created!.no}`
    })
    await q('UPDATE store_orders SET gateway_order_id = $2 WHERE id = $1', [created!.id, o.order_id])
    return { id: created!.id, no: created!.no, total: created!.total, payment: { mode: pay.env, orderId: o.order_id, paymentSessionId: o.payment_session_id } }
  })

  app.post('/api/store/orders/:id/verify', async (req) => {
    const user = await requireUser(req)
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const so = await one<{ gateway_order_id: string | null }>('SELECT gateway_order_id FROM store_orders WHERE id = $1 AND restaurant_id = $2', [id, user.restaurantId])
    if (!so?.gateway_order_id) throw notFound('Order not found')
    return settleStoreOrder(so.gateway_order_id)
  })

  app.post('/api/store/orders/:id/cancel', async (req) => {
    const user = await requireUser(req)
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const r = await tx(async (c) => {
      const so = await one<{ items: StoreItem[]; payment_status: string }>("SELECT items, payment_status FROM store_orders WHERE id = $1 AND restaurant_id = $2 AND status = 'placed' FOR UPDATE", [id, user.restaurantId], c)
      if (!so) throw bad('This order is already being packed. Contact BiteChez support to change it.')
      for (const it of so.items) await q('UPDATE store_products SET stock = stock + $2 WHERE id = $1 AND stock IS NOT NULL', [it.productId, it.qty], c)
      await q(`UPDATE store_orders SET status = 'cancelled', history = history || $2::jsonb, updated_at = now() WHERE id = $1`, [id, JSON.stringify([{ at: new Date().toISOString(), status: 'cancelled', note: so.payment_status === 'paid' ? 'Cancelled by the restaurant. Refund due.' : 'Cancelled by the restaurant', by: user.name }])], c)
      return { ok: true }
    })
    return r
  })

  app.get('/api/store/media/:id', async (req, reply) => {
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const row = await one<{ mime: string; data: Buffer }>('SELECT mime, data FROM store_media WHERE id = $1', [id])
    if (!row) throw notFound('Photo not found')
    return reply.header('Content-Type', row.mime).header('Cache-Control', 'public, max-age=31536000, immutable').header('X-Content-Type-Options', 'nosniff').send(row.data)
  })

  // ---------------------------------------------------------------- admin side
  const log = (a: { id: string; name: string }, req: { ip: string }, action: string, target: string, detail?: Record<string, unknown>) =>
    audit(null, { actorType: 'admin', actorId: a.id, actorName: a.name, action, target, detail, ip: req.ip })

  app.get('/api/admin/store/summary', async (req) => {
    await requireAdmin(req)
    const s = await one(
      `SELECT count(*)::int AS orders,
              count(*) FILTER (WHERE status IN ('placed','confirmed','packed'))::int AS open,
              count(*) FILTER (WHERE status = 'shipped')::int AS shipped,
              COALESCE(sum(total) FILTER (WHERE status <> 'cancelled'),0)::bigint AS sales,
              COALESCE(sum(total) FILTER (WHERE status <> 'cancelled' AND created_at > date_trunc('month', now())),0)::bigint AS month
       FROM store_orders`
    )
    const p = await one(`SELECT count(*)::int AS products, count(*) FILTER (WHERE stock IS NOT NULL AND stock <= min_qty * 2)::int AS low FROM store_products WHERE active`)
    const top = await q(`SELECT i->>'name' AS name, sum((i->>'qty')::int)::int AS qty, sum((i->>'amount')::int)::int AS amount FROM store_orders, jsonb_array_elements(items) i WHERE status <> 'cancelled' GROUP BY 1 ORDER BY 3 DESC LIMIT 6`)
    return { ...s, ...p, top, settings: await storeSettings() }
  })

  app.put('/api/admin/store/settings', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const b = parse(z.object({ deliveryFee: z.number().int().min(0).max(10000), freeAbove: z.number().int().min(0).max(1_000_000), cod: z.boolean(), note: z.string().max(300).default('') }), req.body)
    await q("INSERT INTO platform_settings (key, value) VALUES ('store',$1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [JSON.stringify(b)])
    const { bustSettings } = await import('../lib/platform.js')
    await bustSettings()
    await log(a, req, 'store.settings', 'store', b)
    return storeSettings()
  })

  app.get('/api/admin/store/categories', async (req) => {
    await requireAdmin(req)
    return q('SELECT c.id, c.name, c.icon, c.sort, c.active, count(p.id)::int AS products FROM store_categories c LEFT JOIN store_products p ON p.category_id = c.id GROUP BY c.id ORDER BY c.sort, c.name')
  })
  app.post('/api/admin/store/categories', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const b = parse(Category, req.body)
    const r = await one('INSERT INTO store_categories (name, icon, sort, active) VALUES ($1,$2,$3,$4) RETURNING id', [b.name, b.icon, b.sort, b.active])
    await log(a, req, 'store.category.add', b.name)
    return r
  })
  app.put('/api/admin/store/categories/:id', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const b = parse(Category, req.body)
    await q('UPDATE store_categories SET name = $2, icon = $3, sort = $4, active = $5 WHERE id = $1', [id, b.name, b.icon, b.sort, b.active])
    await log(a, req, 'store.category.edit', b.name)
    return { ok: true }
  })
  app.delete('/api/admin/store/categories/:id', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const r = await one<{ name: string }>('DELETE FROM store_categories WHERE id = $1 RETURNING name', [id])
    if (r) await log(a, req, 'store.category.delete', r.name)
    return { ok: true }
  })

  app.get('/api/admin/store/products', async (req) => {
    await requireAdmin(req)
    return q(`SELECT ${productCols}, (SELECT COALESCE(sum((i->>'qty')::int),0)::int FROM store_orders o, jsonb_array_elements(o.items) i WHERE i->>'productId' = store_products.id::text AND o.status <> 'cancelled') AS sold FROM store_products ORDER BY sort, name`)
  })
  app.post('/api/admin/store/products', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const b = parse(Product, req.body)
    const r = await one(
      'INSERT INTO store_products (category_id, name, description, unit, price, mrp, gst_pct, image, min_qty, max_qty, step, stock, active, featured, sort) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id',
      [b.categoryId, b.name, b.description, b.unit, b.price, b.mrp, b.gstPct, b.image, b.minQty, b.maxQty, b.step, b.stock, b.active, b.featured, b.sort]
    )
    await log(a, req, 'store.product.add', b.name, { price: b.price })
    return r
  })
  app.put('/api/admin/store/products/:id', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const b = parse(Product, req.body)
    await q(
      'UPDATE store_products SET category_id=$2, name=$3, description=$4, unit=$5, price=$6, mrp=$7, gst_pct=$8, image=$9, min_qty=$10, max_qty=$11, step=$12, stock=$13, active=$14, featured=$15, sort=$16, updated_at=now() WHERE id=$1',
      [id, b.categoryId, b.name, b.description, b.unit, b.price, b.mrp, b.gstPct, b.image, b.minQty, b.maxQty, b.step, b.stock, b.active, b.featured, b.sort]
    )
    await log(a, req, 'store.product.edit', b.name, { price: b.price })
    return { ok: true }
  })
  app.delete('/api/admin/store/products/:id', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const r = await one<{ name: string }>('DELETE FROM store_products WHERE id = $1 RETURNING name', [id])
    if (r) await log(a, req, 'store.product.delete', r.name)
    return { ok: true }
  })
  app.post('/api/admin/store/media', { bodyLimit: 3 * 1024 * 1024 }, async (req) => {
    await requireAdmin(req, 'manager')
    const b = parse(z.object({ data: z.string().min(10).max(2_100_000) }), req.body)
    const buf = Buffer.from(b.data.replace(/^data:[^,]*,/, ''), 'base64')
    if (buf.length > 1_500_000) throw bad('This photo is too large. Use one under 1.5 MB.')
    const mime = sniff(buf)
    if (!mime) throw bad('Upload a JPG, PNG or WebP photo.')
    const r = await one<{ id: string }>('INSERT INTO store_media (mime, bytes, data) VALUES ($1,$2,$3) RETURNING id', [mime, buf.length, buf])
    return { id: r!.id, url: `/api/store/media/${r!.id}` }
  })

  app.get('/api/admin/store/orders', async (req) => {
    await requireAdmin(req)
    const f = parse(z.object({ status: z.enum(['all', ...STATUSES]).default('all'), q: z.string().max(80).default(''), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(5).max(100).default(25) }), req.query)
    const where: string[] = []
    const vals: unknown[] = []
    if (f.status !== 'all') (vals.push(f.status), where.push(`o.status = $${vals.length}`))
    if (f.q) (vals.push(`%${f.q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`), where.push(`(r.name ILIKE $${vals.length} OR o.ship_phone LIKE $${vals.length} OR o.no::text LIKE $${vals.length})`))
    const w = where.length ? `WHERE ${where.join(' AND ')}` : ''
    const total = (await one<{ n: number }>(`SELECT count(*)::int AS n FROM store_orders o JOIN restaurants r ON r.id = o.restaurant_id ${w}`, vals))!.n
    vals.push(f.pageSize, (f.page - 1) * f.pageSize)
    const rows = await q(
      `SELECT o.*, r.name AS restaurant, ol.name AS outlet FROM store_orders o JOIN restaurants r ON r.id = o.restaurant_id LEFT JOIN outlets ol ON ol.id = o.outlet_id ${w}
       ORDER BY o.created_at DESC LIMIT $${vals.length - 1} OFFSET $${vals.length}`,
      vals
    )
    return { total, page: f.page, pageSize: f.pageSize, rows }
  })

  app.post('/api/admin/store/orders/:id', async (req) => {
    const a = await requireAdmin(req, 'support')
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const b = parse(z.object({ status: z.enum(STATUSES).optional(), tracking: z.string().max(200).optional(), adminNote: z.string().max(500).optional(), paymentStatus: z.enum(['pending', 'paid', 'failed', 'refunded']).optional() }), req.body)
    return tx(async (c) => {
      const so = await one<{ status: string; no: number; items: StoreItem[] }>('SELECT status, no, items FROM store_orders WHERE id = $1 FOR UPDATE', [id], c)
      if (!so) throw notFound('Order not found')
      if (b.status === 'cancelled' && so.status !== 'cancelled') for (const it of so.items) await q('UPDATE store_products SET stock = stock + $2 WHERE id = $1 AND stock IS NOT NULL', [it.productId, it.qty], c)
      const hist = b.status && b.status !== so.status ? [{ at: new Date().toISOString(), status: b.status, note: b.adminNote ?? '', by: a.name }] : []
      await q(
        `UPDATE store_orders SET status = COALESCE($2, status), tracking = COALESCE($3, tracking), admin_note = COALESCE($4, admin_note), payment_status = COALESCE($5, payment_status),
           history = history || $6::jsonb, updated_at = now() WHERE id = $1`,
        [id, b.status ?? null, b.tracking ?? null, b.adminNote ?? null, b.paymentStatus ?? null, JSON.stringify(hist)],
        c
      )
      await log(a, req, 'store.order.update', `#${so.no}`, b)
      return { ok: true }
    })
  })
}
