import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { q, one } from '../db.js'
import { config } from '../config.js'
import { parse, forbidden, unauthorized } from '../lib/http.js'
import { requireUser } from '../lib/auth.js'
import { hmac, safeEqual } from '../lib/security.js'
import { waQuota, restaurantGate, planById, audit } from '../lib/platform.js'
import { connectWa, refreshWa, waQr, disconnectWa, enqueueWa, setWaStatus } from '../lib/wa.js'
import { openwaConfigured } from '../lib/openwa.js'
import { handleInbound } from '../lib/flows.js'
import { PLATFORM } from '../lib/wa.js'

export default async function waRoutes(app: FastifyInstance) {
  /** Status, linked number and this month's message usage. */
  app.get('/api/wa', async (req) => {
    const user = await requireUser(req)
    const row = await refreshWa(user.restaurantId)
    return { configured: openwaConfigured(), status: row?.status ?? 'not_connected', phone: row?.phone ?? null, name: row?.push_name ?? null, connectedAt: row?.connected_at ?? null, ...(await waQuota(user.restaurantId)) }
  })

  app.post('/api/wa/connect', async (req) => {
    const user = await requireUser(req)
    if (user.role !== 'owner') throw forbidden('Only the owner can link WhatsApp')
    const r = await restaurantGate(user.restaurantId)
    const plan = r ? await planById(r.plan_id) : undefined
    if ((r?.wa_quota_override ?? plan?.limits.waMessages ?? 0) <= 0) throw forbidden('Your plan does not include WhatsApp automation. Upgrade to link WhatsApp.', 'plan_limit')
    const row = await connectWa(user.restaurantId, user.restaurantId)
    await audit(null, { actorType: 'user', actorId: user.id, actorName: user.name, restaurantId: user.restaurantId, action: 'wa.connect', ip: req.ip })
    return { status: row.status, phone: row.phone }
  })

  /** QR code (PNG data URL) to scan from WhatsApp > Linked devices. Poll every few seconds until status is ready. */
  app.get('/api/wa/qr', async (req) => {
    const user = await requireUser(req)
    const r = await waQr(user.restaurantId)
    const row = r.status === 'ready' ? await refreshWa(user.restaurantId) : undefined
    return { ...r, phone: row?.phone ?? null }
  })

  app.post('/api/wa/disconnect', async (req) => {
    const user = await requireUser(req)
    if (user.role !== 'owner') throw forbidden('Only the owner can unlink WhatsApp')
    await disconnectWa(user.restaurantId)
    await audit(null, { actorType: 'user', actorId: user.id, actorName: user.name, restaurantId: user.restaurantId, action: 'wa.disconnect', ip: req.ip })
    return { ok: true }
  })

  /** Queue messages (bills, order ready, automations, campaigns). Each one counts against the monthly quota. */
  app.post('/api/wa/send', async (req) => {
    const user = await requireUser(req)
    const b = parse(
      z.object({
        outletId: z.string().uuid().optional(),
        messages: z.array(z.object({ to: z.string(), body: z.string().min(1).max(4000), kind: z.string().max(30).default('automation'), ref: z.string().max(120).optional(), sendAt: z.number().optional() })).min(1).max(200)
      }),
      req.body
    )
    const results = []
    for (const m of b.messages) {
      try {
        const r = await enqueueWa({ owner: user.restaurantId, restaurantId: user.restaurantId, outletId: b.outletId, to: m.to, body: m.body, kind: m.kind, ref: m.ref, sendAfter: m.sendAt ? new Date(m.sendAt) : undefined })
        results.push({ ref: m.ref ?? null, ok: true, id: r.id, duplicate: r.duplicate })
      } catch (e) {
        const err = e as { code?: string; message: string }
        results.push({ ref: m.ref ?? null, ok: false, error: err.code ?? 'error', message: err.message })
        if (err.code === 'wa_quota' || err.code === 'account_inactive') break
      }
    }
    return { results, ...(await waQuota(user.restaurantId)) }
  })

  app.get('/api/wa/messages', async (req) => {
    const user = await requireUser(req)
    const { limit, before, refs } = parse(z.object({ limit: z.coerce.number().int().min(1).max(200).default(50), before: z.coerce.number().optional(), refs: z.string().optional() }), req.query)
    if (refs) {
      const list = refs.split(',').slice(0, 200)
      return { messages: await q('SELECT id, to_phone, kind, ref, status, error, created_at, sent_at FROM wa_messages WHERE owner_key = $1 AND ref = ANY($2)', [user.restaurantId, list]) }
    }
    return {
      messages: await q(
        'SELECT id, to_phone, body, kind, ref, status, error, created_at, sent_at FROM wa_messages WHERE owner_key = $1 AND ($2::bigint IS NULL OR id < $2) ORDER BY id DESC LIMIT $3',
        [user.restaurantId, before ?? null, limit]
      )
    }
  })

  /** Events from OpenWA, signed with OPENWA_WEBHOOK_SECRET. */
  app.post('/api/wa/webhook', { bodyLimit: 12 * 1024 * 1024 }, async (req) => {
    const sig = String(req.headers['x-openwa-signature'] ?? '')
    const raw = (req as unknown as { rawBody?: string }).rawBody ?? ''
    if (!config.openwa.webhookSecret || !safeEqual(sig, `sha256=${hmac(config.openwa.webhookSecret, raw)}`)) throw unauthorized('Bad signature')
    const e = req.body as { event?: string; sessionId?: string; data?: Record<string, unknown> }
    const row = await one<{ owner_key: string }>('SELECT owner_key FROM wa_sessions WHERE openwa_id = $1', [e.sessionId])
    if (!row) return { ok: true }
    if (e.event === 'session.status' || e.event === 'session.authenticated' || e.event === 'session.disconnected') {
      const status = (e.data?.status as string) ?? (e.event === 'session.disconnected' ? 'disconnected' : e.event === 'session.authenticated' ? 'authenticating' : undefined)
      if (status) await setWaStatus(row.owner_key, status, (e.data?.phone as string) ?? null, (e.data?.pushName as string) ?? null)
      if (status === 'ready' || e.event === 'session.authenticated') void refreshWa(row.owner_key)
    }
    if (e.event === 'message.received' && row.owner_key !== PLATFORM && row.owner_key !== 'field' && e.sessionId)
      void handleInbound(row.owner_key, e.sessionId, e.data as Parameters<typeof handleInbound>[2]).catch((err) => req.log.warn(err))
    if (e.event === 'message.failed' && e.data?.messageId) await q("UPDATE wa_messages SET status = 'failed', error = $2 WHERE openwa_msg_id = $1", [e.data.messageId, String(e.data.error ?? 'Failed')])
    return { ok: true }
  })
}
