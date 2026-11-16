import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { q, one } from '../db.js'
import { allow } from '../redis.js'
import { parse, bad, notFound, tooMany, HttpError } from '../lib/http.js'
import { requireUser, requireAdmin } from '../lib/auth.js'
import { assertRestaurantActive, audit } from '../lib/platform.js'
import { r2Config, r2Status, presignPut, presignGet, headObject, deleteObject, publicUrl } from '../lib/r2.js'

// Media library on Cloudflare R2. The browser asks for an upload address, sends the file straight to R2,
// then confirms. Restaurants see their own files; the BiteChez admin has a platform library
// (store product photos, desktop installers).

const KINDS: { kind: string; mimes: RegExp; exts: RegExp; max: number }[] = [
  { kind: 'image', mimes: /^image\/(jpeg|png|webp|gif|avif|svg\+xml)$/, exts: /\.(jpe?g|png|webp|gif|avif|svg)$/i, max: 15 * 1024 * 1024 },
  { kind: 'video', mimes: /^video\/(mp4|webm|quicktime)$/, exts: /\.(mp4|webm|mov)$/i, max: 300 * 1024 * 1024 },
  { kind: 'pdf', mimes: /^application\/pdf$/, exts: /\.pdf$/i, max: 50 * 1024 * 1024 },
  { kind: 'sheet', mimes: /^(text\/csv|application\/vnd\.ms-excel|application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet|application\/vnd\.oasis\.opendocument\.spreadsheet)$/, exts: /\.(csv|xlsx?|ods)$/i, max: 50 * 1024 * 1024 },
  { kind: 'doc', mimes: /^(text\/plain|application\/msword|application\/vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|presentationml\.presentation)|application\/json)$/, exts: /\.(txt|docx?|pptx|json)$/i, max: 50 * 1024 * 1024 },
  { kind: 'xml', mimes: /^(application|text)\/xml$/, exts: /\.xml$/i, max: 20 * 1024 * 1024 },
  { kind: 'audio', mimes: /^audio\/(mpeg|wav|ogg|mp4|webm)$/, exts: /\.(mp3|wav|ogg|m4a)$/i, max: 50 * 1024 * 1024 },
  { kind: 'installer', mimes: /^(application\/(x-msdownload|vnd\.microsoft\.portable-executable|x-msdos-program|octet-stream|x-ms-installer|x-apple-diskimage))$/, exts: /\.(exe|msi|dmg|blockmap|yml)$/i, max: 600 * 1024 * 1024 }
]
const kindOf = (name: string, mime: string, allowInstaller: boolean) => {
  for (const k of KINDS) {
    if (k.kind === 'installer' && !allowInstaller) continue
    if (k.exts.test(name) && (k.mimes.test(mime) || mime === 'application/octet-stream' || mime === '')) return k
  }
  return null
}
const RESTAURANT_QUOTA = 5 * 1024 * 1024 * 1024 // 5 GB per restaurant

const safeName = (n: string) => n.replace(/[^\w.\- ]+/g, '').replace(/\s+/g, '-').slice(-80) || 'file'
const UploadBody = z.object({ name: z.string().trim().min(1).max(200), mime: z.string().max(120).default(''), size: z.number().int().min(1), folder: z.string().trim().max(60).default('') })

type FileRow = { id: string; key: string; name: string; mime: string; bytes: string; kind: string; folder: string; status: string; created_at: Date; restaurant_id: string | null; scope: string }
export const fileUrl = (f: { id: string; key: string }) => {
  const c = r2Config()
  return (c && publicUrl(c, f.key)) || `/api/files/${f.id}/raw`
}
const out = (f: FileRow) => ({ id: f.id, name: f.name, mime: f.mime, bytes: Number(f.bytes), kind: f.kind, folder: f.folder, status: f.status, createdAt: f.created_at, url: fileUrl(f) })

function needR2() {
  const c = r2Config()
  if (!c) throw new HttpError(503, 'storage_off', 'File storage is not set up yet. Add the Cloudflare R2 settings on the server.')
  return c
}

async function startUpload(scope: 'restaurant' | 'platform', restaurantId: string | null, by: string, b: z.infer<typeof UploadBody>, allowInstaller: boolean) {
  const c = needR2()
  const k = kindOf(b.name, b.mime, allowInstaller)
  if (!k) throw bad('This file type is not supported. Use images, videos, PDF, spreadsheets, documents or XML.')
  if (b.size > k.max) throw bad(`This ${k.kind} is too large. The limit is ${Math.round(k.max / 1024 / 1024)} MB.`)
  if (restaurantId) {
    const used = await one<{ n: string }>("SELECT COALESCE(sum(bytes),0) AS n FROM files WHERE restaurant_id = $1 AND status = 'ready'", [restaurantId])
    if (Number(used?.n ?? 0) + b.size > RESTAURANT_QUOTA) throw bad('Your media library is full (5 GB). Delete some files first.')
  }
  const mime = k.mimes.test(b.mime) ? b.mime : k.kind === 'installer' ? 'application/octet-stream' : b.mime || 'application/octet-stream'
  const id = randomUUID()
  const key = `${scope === 'platform' ? 'platform' : `r/${restaurantId}`}/${k.kind}/${id}/${safeName(b.name)}`
  await q('INSERT INTO files (id, scope, restaurant_id, key, name, mime, bytes, kind, folder, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [id, scope, restaurantId, key, b.name.slice(0, 200), mime, b.size, k.kind, b.folder, by])
  const put = presignPut(c, key, mime, 3600)
  return { id, uploadUrl: put.url, headers: put.headers, url: publicUrl(c, key) ?? `/api/files/${id}/raw` }
}

async function finishUpload(id: string, where: string, args: unknown[]) {
  const c = needR2()
  const f = await one<FileRow>(`SELECT * FROM files WHERE id = $1 AND ${where}`, [id, ...args])
  if (!f) throw notFound('File not found')
  const h = await headObject(c, f.key)
  if (!h) throw bad('The upload did not finish. Try again.')
  if (Math.abs(h.size - Number(f.bytes)) > 0 && h.size > 0) await q('UPDATE files SET bytes = $2 WHERE id = $1', [id, h.size])
  await q("UPDATE files SET status = 'ready' WHERE id = $1", [id])
  return out({ ...f, status: 'ready', bytes: String(h.size || f.bytes) })
}

async function list(where: string, args: unknown[], f: { kind?: string; q?: string; folder?: string; page: number }) {
  const conds = [where, "status = 'ready'"]
  const a = [...args]
  if (f.kind) (a.push(f.kind), conds.push(`kind = $${a.length}`))
  if (f.folder) (a.push(f.folder), conds.push(`folder = $${a.length}`))
  if (f.q) (a.push(`%${f.q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`), conds.push(`name ILIKE $${a.length}`))
  const rows = await q<FileRow>(`SELECT * FROM files WHERE ${conds.join(' AND ')} ORDER BY created_at DESC LIMIT 60 OFFSET ${(f.page - 1) * 60}`, a)
  const stats = await q<{ kind: string; n: number; bytes: string }>(`SELECT kind, count(*)::int AS n, COALESCE(sum(bytes),0) AS bytes FROM files WHERE ${where} AND status = 'ready' GROUP BY kind`, args)
  const folders = await q<{ folder: string }>(`SELECT DISTINCT folder FROM files WHERE ${where} AND status = 'ready' AND folder <> '' ORDER BY folder`, args)
  return { rows: rows.map(out), stats: stats.map((s) => ({ kind: s.kind, n: s.n, bytes: Number(s.bytes) })), folders: folders.map((x) => x.folder), storage: r2Status().ready }
}

async function remove(id: string, where: string, args: unknown[]) {
  const f = await one<FileRow>(`DELETE FROM files WHERE id = $1 AND ${where} RETURNING *`, [id, ...args])
  if (!f) throw notFound('File not found')
  const c = r2Config()
  if (c) await deleteObject(c, f.key).catch(() => {})
  return f
}

const ListQ = z.object({ kind: z.string().max(20).optional(), q: z.string().max(80).optional(), folder: z.string().max(60).optional(), page: z.coerce.number().int().min(1).default(1) })

export default async function fileRoutes(app: FastifyInstance) {
  // ------------------------------------------------------------ restaurant library
  app.get('/api/files', async (req) => {
    const user = await requireUser(req)
    return list('restaurant_id = $1', [user.restaurantId], parse(ListQ, req.query))
  })
  app.post('/api/files/upload', async (req) => {
    const user = await requireUser(req)
    await assertRestaurantActive(user.restaurantId)
    if (!(await allow(`files:${user.restaurantId}`, 300, 3600))) throw tooMany('Too many uploads in the last hour. Try again later.')
    return startUpload('restaurant', user.restaurantId, user.name, parse(UploadBody, req.body), false)
  })
  app.post('/api/files/:id/complete', async (req) => {
    const user = await requireUser(req)
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    return finishUpload(id, 'restaurant_id = $2', [user.restaurantId])
  })
  app.patch('/api/files/:id', async (req) => {
    const user = await requireUser(req)
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const b = parse(z.object({ name: z.string().trim().min(1).max(200).optional(), folder: z.string().trim().max(60).optional() }), req.body)
    await q('UPDATE files SET name = COALESCE($3, name), folder = COALESCE($4, folder) WHERE id = $1 AND restaurant_id = $2', [id, user.restaurantId, b.name ?? null, b.folder ?? null])
    return { ok: true }
  })
  app.delete('/api/files/:id', async (req) => {
    const user = await requireUser(req)
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    await remove(id, 'restaurant_id = $2', [user.restaurantId])
    return { ok: true }
  })
  // Files stay reachable without a public R2 domain: a short redirect to a signed address.
  app.get('/api/files/:id/raw', async (req, reply) => {
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const f = await one<FileRow>("SELECT * FROM files WHERE id = $1 AND status = 'ready' AND kind <> 'installer'", [id])
    if (!f) throw notFound('File not found')
    const c = needR2()
    return reply.header('Cache-Control', 'private, max-age=600').redirect(presignGet(c, f.key, 3600).url, 302)
  })

  // ------------------------------------------------------------ BiteChez admin library
  app.get('/api/admin/files', async (req) => {
    await requireAdmin(req, 'support')
    return list("scope = 'platform'", [], parse(ListQ, req.query))
  })
  app.get('/api/admin/storage', async (req) => {
    await requireAdmin(req, 'support')
    const t = await one<{ n: number; bytes: string; r: number }>("SELECT count(*)::int AS n, COALESCE(sum(bytes),0) AS bytes, count(DISTINCT restaurant_id)::int AS r FROM files WHERE status = 'ready'")
    const top = await q<{ name: string; bytes: string; n: number }>("SELECT r.name, sum(f.bytes) AS bytes, count(*)::int AS n FROM files f JOIN restaurants r ON r.id = f.restaurant_id WHERE f.status = 'ready' GROUP BY r.name ORDER BY 2 DESC LIMIT 8")
    return { ...r2Status(), files: t?.n ?? 0, bytes: Number(t?.bytes ?? 0), restaurants: t?.r ?? 0, top: top.map((x) => ({ ...x, bytes: Number(x.bytes) })) }
  })
  app.post('/api/admin/files/upload', async (req) => {
    const a = await requireAdmin(req, 'manager')
    return startUpload('platform', null, a.name, parse(UploadBody, req.body), true)
  })
  app.post('/api/admin/files/:id/complete', async (req) => {
    await requireAdmin(req, 'manager')
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    return finishUpload(id, "scope = 'platform' AND $2::int = 1", [1])
  })
  app.delete('/api/admin/files/:id', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const f = await remove(id, "scope = 'platform' AND $2::int = 1", [1])
    await audit(null, { actorType: 'admin', actorId: a.id, actorName: a.name, action: 'file.delete', target: f.name, ip: req.ip })
    return { ok: true }
  })
}
