import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { q, one } from '../db.js'
import { parse, forbidden, notFound, bad } from '../lib/http.js'
import { requireUser, type UserCtx } from '../lib/auth.js'
import { normMobile } from '../lib/security.js'
import { enqueueWa } from '../lib/wa.js'
import {
  TRIGGERS, REPORTS, flowsFor, bustFlows, fill, sampleVars, sampleOrder, billMedia, outletInfo, audience, runCampaign, buildReport, sendReport, reportSettings, defaultSchedules,
  type ReportKind
} from '../lib/flows.js'

// The owner's WhatsApp automation screens: flows, campaigns and reports.

const Media = z.object({ fileId: z.string().uuid(), kind: z.enum(['image', 'video', 'audio', 'document']), name: z.string().max(200).default(''), mime: z.string().max(120).default('') }).nullable()
const Trig = z.enum(Object.keys(TRIGGERS) as [keyof typeof TRIGGERS, ...(keyof typeof TRIGGERS)[]])
const FlowBody = z.object({
  name: z.string().trim().min(1).max(80),
  trigger: Trig,
  delayMin: z.number().int().min(0).max(7 * 24 * 60).default(0),
  message: z.string().max(4000).default(''),
  media: Media.default(null),
  attachBill: z.boolean().default(false),
  conditions: z.object({ minAmount: z.number().min(0).max(1e7).optional(), channels: z.array(z.string().max(30)).max(10).optional(), days: z.number().int().min(7).max(365).optional() }).default({}),
  enabled: z.boolean().default(true)
})
const Rk = z.enum(Object.keys(REPORTS) as [ReportKind, ...ReportKind[]])
const Schedule = z.object({ id: z.string().min(1).max(40), report: Rk, every: z.enum(['day', 'week', 'month']), at: z.string().regex(/^\d{2}:\d{2}$/), weekday: z.number().int().min(0).max(6).optional(), monthday: z.number().int().min(1).max(28).optional(), enabled: z.boolean() })
const AudienceZ = z.object({ segment: z.enum(['all', 'new', 'regular', 'loyal', 'inactive', 'custom']), phones: z.array(z.string().max(20)).max(5000).optional(), inactiveDays: z.number().int().min(7).max(365).optional() })

const canEdit = (u: UserCtx) => {
  if (u.role !== 'owner' && u.role !== 'manager') throw forbidden('Only the owner or a manager can change WhatsApp automations')
}
const out = (f: Awaited<ReturnType<typeof flowsFor>>[number]) => ({
  id: f.id, builtin: f.builtin, name: f.name, trigger: f.trigger, delayMin: f.delay_min, message: f.message, media: f.media, attachBill: f.attach_bill, conditions: f.conditions, enabled: f.enabled, sent: f.sent, updatedAt: f.updated_at
})
const firstOutlet = async (restaurantId: string) => (await one<{ id: string }>('SELECT id FROM outlets WHERE restaurant_id = $1 ORDER BY created_at LIMIT 1', [restaurantId]))?.id

export default async function waFlowRoutes(app: FastifyInstance) {
  app.get('/api/wa/flows', async (req) => {
    const user = await requireUser(req)
    const oid = await firstOutlet(user.restaurantId)
    const info = oid ? await outletInfo(oid) : undefined
    return { flows: (await flowsFor(user.restaurantId)).map(out), triggers: TRIGGERS, sample: sampleVars(info), reviewUrl: info?.reviewUrl ?? '' }
  })

  app.post('/api/wa/flows', async (req) => {
    const user = await requireUser(req)
    canEdit(user)
    const b = parse(FlowBody, req.body)
    if (!b.message.trim() && !b.media && !b.attachBill) throw bad('Write a message or add a photo, video or PDF')
    const n = await one<{ n: number }>('SELECT count(*)::int AS n FROM wa_flows WHERE restaurant_id = $1', [user.restaurantId])
    if ((n?.n ?? 0) >= 60) throw bad('You can have up to 60 automations')
    const f = await one(
      'INSERT INTO wa_flows (restaurant_id, name, trigger, delay_min, message, media, attach_bill, conditions, enabled) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',
      [user.restaurantId, b.name, b.trigger, b.delayMin, b.message, b.media ? JSON.stringify(b.media) : null, b.attachBill, JSON.stringify(b.conditions), b.enabled]
    )
    bustFlows(user.restaurantId)
    return { id: f!.id }
  })

  app.put('/api/wa/flows/:id', async (req) => {
    const user = await requireUser(req)
    canEdit(user)
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const b = parse(FlowBody.partial(), req.body)
    const r = await one(
      `UPDATE wa_flows SET name = COALESCE($3, name), trigger = COALESCE($4, trigger), delay_min = COALESCE($5, delay_min), message = COALESCE($6, message),
         media = CASE WHEN $7::boolean THEN $8::jsonb ELSE media END, attach_bill = COALESCE($9, attach_bill), conditions = COALESCE($10, conditions), enabled = COALESCE($11, enabled), updated_at = now()
       WHERE id = $1 AND restaurant_id = $2 RETURNING id`,
      [id, user.restaurantId, b.name ?? null, b.trigger ?? null, b.delayMin ?? null, b.message ?? null, b.media !== undefined, b.media ? JSON.stringify(b.media) : null, b.attachBill ?? null, b.conditions ? JSON.stringify(b.conditions) : null, b.enabled ?? null]
    )
    if (!r) throw notFound('Automation not found')
    bustFlows(user.restaurantId)
    return { ok: true }
  })

  app.delete('/api/wa/flows/:id', async (req) => {
    const user = await requireUser(req)
    canEdit(user)
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    // Starter automations are switched off rather than deleted, so they are not seeded again.
    await q('UPDATE wa_flows SET enabled = false WHERE id = $1 AND restaurant_id = $2 AND builtin IS NOT NULL', [id, user.restaurantId])
    await q('DELETE FROM wa_flows WHERE id = $1 AND restaurant_id = $2 AND builtin IS NULL', [id, user.restaurantId])
    bustFlows(user.restaurantId)
    return { ok: true }
  })

  /** Sends the automation once with sample details, so the owner sees it on their own phone. */
  app.post('/api/wa/flows/:id/test', async (req) => {
    const user = await requireUser(req)
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const { to } = parse(z.object({ to: z.string().max(20) }), req.body)
    const f = (await flowsFor(user.restaurantId)).find((x) => x.id === id)
    if (!f) throw notFound('Automation not found')
    const oid = await firstOutlet(user.restaurantId)
    const info = oid ? await outletInfo(oid) : undefined
    const body = fill(f.message, sampleVars(info))
    const bill = f.attach_bill && info ? billMedia(sampleOrder, info) : null
    await enqueueWa({ owner: user.restaurantId, restaurantId: user.restaurantId, to, body, kind: 'test', media: f.media ?? bill })
    if (f.media && bill) await enqueueWa({ owner: user.restaurantId, restaurantId: user.restaurantId, to, body: '', kind: 'test', media: bill })
    return { ok: true }
  })

  // ------------------------------------------------------------ campaigns
  app.get('/api/wa/campaigns', async (req) => {
    const user = await requireUser(req)
    return {
      campaigns: await q(
        `SELECT c.id, c.name, c.message, c.media, c.audience, c.status, c.scheduled_at AS "scheduledAt", c.total, c.queued, c.created_at AS "createdAt",
           (SELECT count(*)::int FROM wa_messages m WHERE m.owner_key = c.restaurant_id::text AND m.ref LIKE 'camp:' || c.id || ':%' AND m.status = 'sent') AS delivered,
           (SELECT count(*)::int FROM wa_messages m WHERE m.owner_key = c.restaurant_id::text AND m.ref LIKE 'camp:' || c.id || ':%' AND m.status = 'failed') AS failed
         FROM wa_campaigns c WHERE c.restaurant_id = $1 ORDER BY c.created_at DESC LIMIT 50`,
        [user.restaurantId]
      )
    }
  })

  app.post('/api/wa/audience', async (req) => {
    const user = await requireUser(req)
    const a = parse(AudienceZ, req.body)
    const list = await audience(user.restaurantId, a)
    return { count: list.length, sample: list.slice(0, 5).map((g) => ({ name: g.name, phone: `${g.phone.slice(0, 2)}••••${g.phone.slice(-4)}` })) }
  })

  app.post('/api/wa/campaigns', async (req) => {
    const user = await requireUser(req)
    canEdit(user)
    const b = parse(z.object({ name: z.string().trim().min(1).max(80), message: z.string().max(3800).default(''), media: Media.default(null), audience: AudienceZ, sendAt: z.number().optional() }), req.body)
    if (!b.message.trim() && !b.media) throw bad('Write a message or add a photo, video or PDF')
    const when = b.sendAt && b.sendAt > Date.now() + 60_000 ? new Date(b.sendAt) : new Date()
    const c = await one<{ id: string }>(
      "INSERT INTO wa_campaigns (restaurant_id, name, message, media, audience, status, scheduled_at) VALUES ($1,$2,$3,$4,$5,'scheduled',$6) RETURNING *",
      [user.restaurantId, b.name, b.message, b.media ? JSON.stringify(b.media) : null, JSON.stringify(b.audience), when]
    )
    // Send now: queue straight away instead of waiting for the next minute.
    if (when.getTime() <= Date.now()) await runCampaign(c as never)
    return { id: c!.id }
  })

  app.post('/api/wa/campaigns/:id/cancel', async (req) => {
    const user = await requireUser(req)
    canEdit(user)
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    await q("UPDATE wa_campaigns SET status = 'cancelled' WHERE id = $1 AND restaurant_id = $2 AND status = 'scheduled'", [id, user.restaurantId])
    // Messages still waiting in the queue are dropped too.
    await q("UPDATE wa_messages SET status = 'skipped', error = 'Campaign cancelled' WHERE owner_key = $1 AND ref LIKE 'camp:' || $2 || ':%' AND status = 'queued'", [user.restaurantId, id])
    return { ok: true }
  })

  // ------------------------------------------------------------ reports
  app.get('/api/wa/reports', async (req) => {
    const user = await requireUser(req)
    const s = await reportSettings(user.restaurantId)
    return { phone: s.phone, extraPhones: s.extra_phones, schedules: s.schedules?.length ? s.schedules : defaultSchedules(), botEnabled: s.bot_enabled, lastSent: s.last_sent, reports: REPORTS, ownerMobile: user.mobile }
  })

  app.put('/api/wa/reports', async (req) => {
    const user = await requireUser(req)
    if (user.role !== 'owner') throw forbidden('Only the owner can change where reports go')
    const b = parse(z.object({ phone: z.string().max(20), extraPhones: z.array(z.string().max(20)).max(3).default([]), schedules: z.array(Schedule).max(10), botEnabled: z.boolean() }), req.body)
    const phone = b.phone ? normMobile(b.phone) : ''
    if (b.phone && !phone) throw bad('Enter a valid 10-digit mobile number')
    const extra = b.extraPhones.map((p) => normMobile(p)).filter((p): p is string => !!p && p !== phone)
    await q(
      `INSERT INTO wa_report_settings (restaurant_id, phone, extra_phones, schedules, bot_enabled) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (restaurant_id) DO UPDATE SET phone = EXCLUDED.phone, extra_phones = EXCLUDED.extra_phones, schedules = EXCLUDED.schedules, bot_enabled = EXCLUDED.bot_enabled, updated_at = now()`,
      [user.restaurantId, phone, extra, JSON.stringify(b.schedules), b.botEnabled]
    )
    return { ok: true }
  })

  /** Sends a report now to the report number (or a number given). */
  app.post('/api/wa/reports/send', async (req) => {
    const user = await requireUser(req)
    const b = parse(z.object({ report: Rk, to: z.string().max(20).optional() }), req.body)
    const s = await reportSettings(user.restaurantId)
    const to = b.to || s.phone || user.mobile
    if (!normMobile(to)) throw bad('Set the number that gets reports first')
    await sendReport(user.restaurantId, to, b.report, null)
    return { ok: true }
  })

  /** The same PDF, to open or download in the app. */
  app.get('/api/wa/reports/pdf', async (req, reply) => {
    const user = await requireUser(req)
    const { report } = parse(z.object({ report: Rk }), req.query)
    const r = await buildReport(user.restaurantId, report)
    return reply.header('Content-Type', 'application/pdf').header('Content-Disposition', `inline; filename="${r.filename}"`).send(r.pdf)
  })
}
