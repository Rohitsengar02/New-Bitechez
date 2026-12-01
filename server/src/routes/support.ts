import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { q, one, tx } from '../db.js'
import { parse, bad, notFound } from '../lib/http.js'
import { requireUser, requireAdmin, type AdminCtx } from '../lib/auth.js'
import { audit, settings } from '../lib/platform.js'
import { getSetting, putSetting } from '../lib/kv.js'
import { allow } from '../redis.js'

// Contact & help. The BiteChez team writes the contact details and a tree of questions and answers in
// Admin › Contact. In the POS, the owner taps through those options (there is no typing) and can send
// a topic to the team as a query. The team replies from Admin, and the reply shows in the same chat.

export type Contact = {
  title: string; subtitle: string; phone: string; whatsapp: string; email: string; website: string
  address: string; hours: string; mapUrl: string; instagram: string; facebook: string; youtube: string; note: string
}
export const contactDefaults: Contact = {
  title: 'We are here to help', subtitle: 'Pick a topic below and get an answer right away, or send it to the BiteChez team.',
  phone: '', whatsapp: '', email: '', website: 'https://bitechez.com', address: '', hours: 'Mon to Sun, 9 AM to 10 PM',
  mapUrl: '', instagram: '', facebook: '', youtube: '', note: ''
}

// Download resources: the three fixed links (desktop app, Android app, documentation) plus any extra
// items the team adds (videos, price lists, drivers...). Links are usually Google Drive share links.
export type DlLink = { url: string; version: string; note: string }
export type DlExtra = { id: string; title: string; kind: 'desktop' | 'android' | 'docs' | 'video' | 'file' | 'link'; url: string; note: string }
export type Downloads = { desktop: DlLink; android: DlLink; docs: DlLink; extra: DlExtra[]; updatedAt: string | null }
const emptyLink: DlLink = { url: '', version: '', note: '' }
export const downloadsDefaults: Downloads = { desktop: emptyLink, android: emptyLink, docs: emptyLink, extra: [], updatedAt: null }

/** Contact details, filling empty phone and email from the platform support settings. */
export async function contactInfo(): Promise<Contact> {
  const [c, s] = await Promise.all([getSetting('contact', contactDefaults), settings()])
  return { ...c, phone: c.phone || s.supportPhone || '', email: c.email || s.supportEmail || '', whatsapp: c.whatsapp || c.phone || s.supportPhone || '' }
}
export const downloadLinks = () => getSetting('downloads', downloadsDefaults)

type Node = { id: string; parent_id: string | null; label: string; answer: string; icon: string; raise: boolean; sort: number; active: boolean }
const allQa = () => q<Node>('SELECT id, parent_id, label, answer, icon, raise, sort, active FROM support_qa ORDER BY sort, created_at')

type Msg = { id: string; query_id: string; author: 'user' | 'admin' | 'bot'; name: string; text: string; created_at: Date }
async function withMessages<T extends { id: string }>(rows: T[]) {
  if (!rows.length) return []
  const msgs = await q<Msg>('SELECT id, query_id, author, name, text, created_at FROM support_messages WHERE query_id = ANY($1) ORDER BY created_at', [rows.map((r) => r.id)])
  return rows.map((r) => ({ ...r, messages: msgs.filter((m) => m.query_id === r.id).map(({ query_id: _q, ...m }) => m) }))
}

// The owner's replies to the team are picked, never typed.
export const USER_REPLIES = {
  solved: { text: 'Thanks, that solved it.', status: 'closed' },
  not_solved: { text: 'This has not solved it yet. Please check again.', status: 'open' },
  call_me: { text: 'Please call me on my registered number.', status: 'open' },
  more_time: { text: 'I will try this and get back to you.', status: 'answered' }
} as const

const log = (a: AdminCtx, req: FastifyRequest, action: string, target?: string, detail?: Record<string, unknown>) =>
  audit(null, { actorType: 'admin', actorId: a.id, actorName: a.name, action, target, detail, ip: req.ip })

const str = (n: number) => z.string().trim().max(n).default('')
const ContactBody = z.object({
  title: str(80), subtitle: str(240), phone: str(30), whatsapp: str(30), email: str(120), website: str(200),
  address: str(300), hours: str(120), mapUrl: str(400), instagram: str(200), facebook: str(200), youtube: str(200), note: str(500)
})
const link = z.string().trim().max(600).refine((v) => !v || /^https:\/\/\S+$/i.test(v), 'Use a full https:// link').default('')
const DlLinkBody = z.object({ url: link, version: str(20), note: str(200) })
const DownloadsBody = z.object({
  desktop: DlLinkBody,
  android: DlLinkBody,
  docs: DlLinkBody.default({ url: '', version: '', note: '' }),
  extra: z.array(z.object({
    id: z.string().trim().min(1).max(40),
    title: z.string().trim().min(1, 'Give every resource a name').max(80),
    kind: z.enum(['desktop', 'android', 'docs', 'video', 'file', 'link']).default('link'),
    url: link.refine((v) => !!v, 'Every resource needs a link'),
    note: str(200)
  })).max(30).default([])
})
const QaBody = z.object({
  parentId: z.string().uuid().nullable().default(null),
  label: z.string().trim().min(2).max(120),
  answer: z.string().trim().max(2000).default(''),
  icon: z.string().trim().max(8).default(''),
  raise: z.boolean().default(true),
  sort: z.number().int().min(0).max(9999).default(0),
  active: z.boolean().default(true)
})

export default async function supportRoutes(app: FastifyInstance) {
  // Download links are public, so the website and the sign-in screen can show them too.
  app.get('/api/public/downloads', async () => downloadLinks())

  // ------------------------------------------------------------------ owner and staff (POS)
  app.get('/api/support', async (req) => {
    const u = await requireUser(req)
    const [contact, downloads, qa, queries] = await Promise.all([
      contactInfo(),
      downloadLinks(),
      allQa(),
      q<{ id: string; topic: string; path: string[]; status: string; user_unread: number; created_at: Date; updated_at: Date }>(
        'SELECT id, topic, path, status, user_unread, created_at, updated_at FROM support_queries WHERE restaurant_id = $1 ORDER BY updated_at DESC LIMIT 50',
        [u.restaurantId]
      )
    ])
    return { contact, downloads, qa: qa.filter((n) => n.active).map(({ active: _a, ...n }) => n), queries: await withMessages(queries) }
  })

  app.get('/api/support/unread', async (req) => {
    const u = await requireUser(req)
    const r = await one<{ n: string }>('SELECT COALESCE(SUM(user_unread),0) AS n FROM support_queries WHERE restaurant_id = $1', [u.restaurantId])
    return { unread: Number(r?.n ?? 0) }
  })

  /** Send a topic from the help chat to the BiteChez team. */
  app.post('/api/support/queries', async (req) => {
    const u = await requireUser(req)
    if (!(await allow(`supq:${u.restaurantId}`, 10, 3600))) throw bad('You have sent a lot of queries in the last hour. Please wait for a reply.', 'rate_limited')
    const b = parse(z.object({ qaId: z.string().uuid() }), req.body)
    const nodes = await allQa()
    const byId = new Map(nodes.map((n) => [n.id, n]))
    const node = byId.get(b.qaId)
    if (!node || !node.active) throw notFound('That topic is no longer available')
    const path: string[] = []
    for (let n: Node | undefined = node; n; n = n.parent_id ? byId.get(n.parent_id) : undefined) path.unshift(n.label)
    // One open query per topic: tapping the same topic again goes to the existing one.
    const open = await one<{ id: string }>("SELECT id FROM support_queries WHERE restaurant_id = $1 AND qa_id = $2 AND status <> 'closed'", [u.restaurantId, node.id])
    if (open) return { id: open.id, existing: true }
    const id = await tx(async (c) => {
      const row = await one<{ id: string }>(
        'INSERT INTO support_queries (restaurant_id, user_id, qa_id, topic, path) VALUES ($1,$2,$3,$4,$5) RETURNING id',
        [u.restaurantId, u.id, node.id, node.label, JSON.stringify(path)], c
      )
      await q('INSERT INTO support_messages (query_id, author, author_id, name, text) VALUES ($1,$2,$3,$4,$5)', [row!.id, 'user', u.id, u.name, `I need help with: ${path.join(' › ')}`], c)
      await q('INSERT INTO support_messages (query_id, author, name, text) VALUES ($1,$2,$3,$4)', [row!.id, 'bot', 'BiteChez', 'Thanks. Your query is with the BiteChez team. We will reply here, usually within a few hours.'], c)
      return row!.id
    })
    await audit(null, { actorType: 'user', actorId: u.id, actorName: u.name, restaurantId: u.restaurantId, action: 'support.query', target: id, detail: { topic: node.label } })
    return { id, existing: false }
  })

  /** A picked reply from the owner: solved, not solved, call me, or will try. */
  app.post('/api/support/queries/:id/reply', async (req) => {
    const u = await requireUser(req)
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const b = parse(z.object({ kind: z.enum(Object.keys(USER_REPLIES) as [keyof typeof USER_REPLIES]) }), req.body)
    const row = await one<{ id: string; status: string }>('SELECT id, status FROM support_queries WHERE id = $1 AND restaurant_id = $2', [id, u.restaurantId])
    if (!row) throw notFound('Query not found')
    const r = USER_REPLIES[b.kind]
    await q('INSERT INTO support_messages (query_id, author, author_id, name, text) VALUES ($1,$2,$3,$4,$5)', [id, 'user', u.id, u.name, r.text])
    await q('UPDATE support_queries SET status = $2, admin_unread = admin_unread + 1, user_unread = 0, updated_at = now() WHERE id = $1', [id, r.status])
    return { ok: true, status: r.status }
  })

  app.post('/api/support/queries/:id/seen', async (req) => {
    const u = await requireUser(req)
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    await q('UPDATE support_queries SET user_unread = 0 WHERE id = $1 AND restaurant_id = $2', [id, u.restaurantId])
    return { ok: true }
  })

  // ------------------------------------------------------------------ admin
  app.get('/api/admin/support', async (req) => {
    await requireAdmin(req, 'support')
    const f = parse(z.object({ status: z.enum(['all', 'open', 'answered', 'closed']).default('all') }), req.query)
    const [contact, downloads, qa, rows, counts] = await Promise.all([
      getSetting('contact', contactDefaults),
      downloadLinks(),
      allQa(),
      q<{ id: string; restaurant_id: string; restaurant: string; owner_mobile: string | null; user_name: string | null; topic: string; path: string[]; status: string; admin_unread: number; created_at: Date; updated_at: Date }>(
        `SELECT s.id, s.restaurant_id, r.name AS restaurant, u.mobile AS owner_mobile, u.name AS user_name, s.topic, s.path, s.status, s.admin_unread, s.created_at, s.updated_at
         FROM support_queries s JOIN restaurants r ON r.id = s.restaurant_id LEFT JOIN users u ON u.id = s.user_id
         WHERE ($1 = 'all' OR s.status = $1) ORDER BY (s.status = 'closed'), s.updated_at DESC LIMIT 200`,
        [f.status]
      ),
      q<{ status: string; n: string }>('SELECT status, count(*) AS n FROM support_queries GROUP BY status')
    ])
    return { contact, downloads, qa, queries: await withMessages(rows), counts: Object.fromEntries(counts.map((c) => [c.status, Number(c.n)])) }
  })

  app.put('/api/admin/support/contact', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const b = parse(ContactBody, req.body)
    await putSetting('contact', b)
    await log(a, req, 'support.contact')
    return { ok: true }
  })

  app.get('/api/admin/downloads', async (req) => {
    await requireAdmin(req, 'support')
    return downloadLinks()
  })

  app.put('/api/admin/downloads', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const b = parse(DownloadsBody, req.body)
    await putSetting('downloads', { ...b, updatedAt: new Date().toISOString() })
    await log(a, req, 'downloads.update', undefined, { desktop: b.desktop.version, android: b.android.version, docs: !!b.docs.url, extra: b.extra.length })
    return { ok: true }
  })

  app.post('/api/admin/support/qa', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const b = parse(QaBody, req.body)
    if (b.parentId && !(await one('SELECT 1 FROM support_qa WHERE id = $1', [b.parentId]))) throw notFound('Parent topic not found')
    const row = await one<{ id: string }>('INSERT INTO support_qa (parent_id, label, answer, icon, raise, sort, active) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id', [b.parentId, b.label, b.answer, b.icon, b.raise, b.sort, b.active])
    await log(a, req, 'support.qa.create', row!.id, { label: b.label })
    return { id: row!.id }
  })

  app.put('/api/admin/support/qa/:id', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const b = parse(QaBody, req.body)
    if (b.parentId === id) throw bad('A topic cannot be inside itself')
    if (b.parentId) {
      // Refuse moving a topic under one of its own answers, which would hide the whole branch.
      const loop = await one(`WITH RECURSIVE up AS (SELECT id, parent_id FROM support_qa WHERE id = $1 UNION ALL SELECT s.id, s.parent_id FROM support_qa s JOIN up ON s.id = up.parent_id) SELECT 1 FROM up WHERE id = $2`, [b.parentId, id])
      if (loop) throw bad('A topic cannot be moved under one of its own options')
    }
    const r = await one('UPDATE support_qa SET parent_id = $2, label = $3, answer = $4, icon = $5, raise = $6, sort = $7, active = $8, updated_at = now() WHERE id = $1 RETURNING id', [id, b.parentId, b.label, b.answer, b.icon, b.raise, b.sort, b.active])
    if (!r) throw notFound('Topic not found')
    await log(a, req, 'support.qa.update', id, { label: b.label })
    return { ok: true }
  })

  app.delete('/api/admin/support/qa/:id', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const r = await one<{ label: string }>('DELETE FROM support_qa WHERE id = $1 RETURNING label', [id])
    if (!r) throw notFound('Topic not found')
    await log(a, req, 'support.qa.delete', id, { label: r.label })
    return { ok: true }
  })

  app.post('/api/admin/support/queries/:id/reply', async (req) => {
    const a = await requireAdmin(req, 'support')
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const b = parse(z.object({ text: z.string().trim().min(1).max(2000), close: z.boolean().default(false) }), req.body)
    const row = await one('SELECT 1 FROM support_queries WHERE id = $1', [id])
    if (!row) throw notFound('Query not found')
    await q('INSERT INTO support_messages (query_id, author, author_id, name, text) VALUES ($1,$2,$3,$4,$5)', [id, 'admin', a.id, 'BiteChez team', b.text])
    await q('UPDATE support_queries SET status = $2, user_unread = user_unread + 1, admin_unread = 0, updated_at = now() WHERE id = $1', [id, b.close ? 'closed' : 'answered'])
    await log(a, req, 'support.reply', id)
    return { ok: true }
  })

  app.post('/api/admin/support/queries/:id/status', async (req) => {
    const a = await requireAdmin(req, 'support')
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const b = parse(z.object({ status: z.enum(['open', 'answered', 'closed']) }), req.body)
    const r = await one("UPDATE support_queries SET status = $2, admin_unread = 0, updated_at = now() WHERE id = $1 RETURNING id", [id, b.status])
    if (!r) throw notFound('Query not found')
    await log(a, req, 'support.status', id, { status: b.status })
    return { ok: true }
  })

  app.post('/api/admin/support/queries/:id/seen', async (req) => {
    await requireAdmin(req, 'support')
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    await q('UPDATE support_queries SET admin_unread = 0 WHERE id = $1', [id])
    return { ok: true }
  })
}
