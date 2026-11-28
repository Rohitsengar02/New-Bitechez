import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { q, one, tx } from '../db.js'
import { parse, forbidden, notFound, bad } from '../lib/http.js'
import { requireUser } from '../lib/auth.js'
import { assertRestaurantActive, restaurantGate, accessState } from '../lib/platform.js'
import { recordBills } from './loyalty.js'
import { onSync, bustOutlet } from '../lib/flows.js'
import { allow } from '../redis.js'

/** Keeps the device list for the Security Center fresh, and refuses devices the admin blocked. */
async function touchDevice(deviceId: string, restaurantId: string, outletId: string, ip: string, ua: string) {
  if (!deviceId) return
  const d = await one<{ status: string }>('SELECT status FROM devices WHERE id = $1', [deviceId])
  if (d?.status === 'blocked') throw forbidden('This device has been blocked by BiteChez. Contact support.', 'device_blocked')
  if (d && !(await allow(`dev:${deviceId}`, 1, 120))) return
  const platform = /Electron/.test(ua) ? 'desktop' : /Android|iPhone|iPad/.test(ua) ? 'mobile' : 'web'
  await q(
    `INSERT INTO devices (id, restaurant_id, outlet_id, platform, ip) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (id) DO UPDATE SET restaurant_id = EXCLUDED.restaurant_id, outlet_id = EXCLUDED.outlet_id, ip = EXCLUDED.ip, platform = CASE WHEN devices.platform = '' THEN EXCLUDED.platform ELSE devices.platform END, last_seen = now()`,
    [deviceId.slice(0, 80), restaurantId, outletId, platform, ip]
  )
}

// Offline-first sync. Each device keeps working without internet and pushes the records it changed;
// other devices of the same outlet pull everything newer than their last cursor.

const Name = z.string().regex(/^[a-z][a-zA-Z0-9_-]{0,39}$/)
const PushBody = z.object({
  deviceId: z.string().max(80).default(''),
  changes: z
    .array(z.object({ store: Name, coll: Name, id: z.string().min(1).max(120), data: z.unknown().optional(), deleted: z.boolean().default(false) }))
    .max(500)
})

async function outletFor(userRestaurant: string, outletId: string, write: boolean) {
  const o = await one<{ id: string; status: string; suspend_reason: string | null }>('SELECT id, status, suspend_reason FROM outlets WHERE id = $1 AND restaurant_id = $2', [outletId, userRestaurant])
  if (!o) throw notFound('Outlet not found')
  if (write) {
    await assertRestaurantActive(userRestaurant)
    if (o.status !== 'active') throw forbidden(o.suspend_reason || 'This outlet is suspended. Contact BiteChez support.', 'outlet_suspended')
  }
  return o
}

export default async function syncRoutes(app: FastifyInstance) {
  app.post('/api/sync/:outletId/push', { bodyLimit: 8 * 1024 * 1024 }, async (req) => {
    const user = await requireUser(req)
    const { outletId } = parse(z.object({ outletId: z.string().uuid() }), req.params)
    await outletFor(user.restaurantId, outletId, true)
    const b = parse(PushBody, req.body)
    await touchDevice(b.deviceId, user.restaurantId, outletId, req.ip, String(req.headers['user-agent'] ?? ''))
    if (!b.changes.length) return { rev: 0, applied: 0 }
    // The same record twice in one batch: keep the last write.
    b.changes = [...new Map(b.changes.map((x) => [`${x.store}/${x.coll}/${x.id}`, x])).values()]
    for (const c of b.changes) if (!c.deleted && JSON.stringify(c.data ?? null).length > 512 * 1024) throw bad(`Record ${c.coll}/${c.id} is too large`)
    // One writer per outlet at a time, so revisions commit in order and a puller never skips one.
    const rows = await tx(async (c) => {
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [outletId])
      return q<{ rev: number }>(
      `INSERT INTO sync_docs (outlet_id, store, coll, doc_id, data, deleted, device)
       SELECT $1, x.store, x.coll, x.id, CASE WHEN x.deleted THEN NULL ELSE x.data END, x.deleted, $3
       FROM jsonb_to_recordset($2::jsonb) AS x(store text, coll text, id text, data jsonb, deleted boolean)
       ON CONFLICT (outlet_id, store, coll, doc_id) DO UPDATE
         SET data = EXCLUDED.data, deleted = EXCLUDED.deleted, device = EXCLUDED.device, updated_at = now(), rev = nextval('sync_rev_seq')
       RETURNING rev`,
      [outletId, JSON.stringify(b.changes.map((x) => ({ store: x.store, coll: x.coll, id: x.id, data: x.data ?? null, deleted: x.deleted }))), b.deviceId],
      c
      )
    })
    // Paid bills with a guest's phone: copy them for the guest and add their points and stamps.
    const bills = b.changes.filter((x) => x.store === 'pos' && x.coll === 'orders' && !x.deleted)
    if (bills.length) await recordBills(user.restaurantId, outletId, bills.map((x) => ({ id: x.id, data: x.data }))).catch((e) => req.log.error(e))
    // WhatsApp automations: order received, ready, served, bill PDF. Runs after the reply so the counter never waits.
    if (b.changes.some((x) => x.store === 'ops' && x.coll === 'outlet')) bustOutlet(outletId)
    const changes = b.changes
    setImmediate(() => void onSync(user.restaurantId, outletId, changes).catch((e) => req.log.error(e)))
    return { rev: Math.max(...rows.map((r) => r.rev)), applied: rows.length }
  })

  app.get('/api/sync/:outletId/pull', async (req) => {
    const user = await requireUser(req)
    const { outletId } = parse(z.object({ outletId: z.string().uuid() }), req.params)
    const { since, limit } = parse(z.object({ since: z.coerce.number().int().min(0).default(0), limit: z.coerce.number().int().min(1).max(2000).default(1000) }), req.query)
    await outletFor(user.restaurantId, outletId, false)
    const docs = await q<{ store: string; coll: string; id: string; data: unknown; deleted: boolean; rev: number; device: string | null }>(
      'SELECT store, coll, doc_id AS id, data, deleted, rev, device FROM sync_docs WHERE outlet_id = $1 AND rev > $2 ORDER BY rev LIMIT $3',
      [outletId, since, limit]
    )
    // The access state rides along, so counters lock (or unlock) within one sync cycle when an admin changes the plan.
    const gate = await restaurantGate(user.restaurantId)
    const access = gate ? accessState(gate) : { ok: false, code: 'no_restaurant' }
    return { docs, rev: docs.length ? docs[docs.length - 1].rev : since, more: docs.length === limit, access: { ok: access.ok, code: access.code ?? null } }
  })
}
