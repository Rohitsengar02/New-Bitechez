import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { q, one } from '../db.js'
import { parse, bad, notFound, conflict } from '../lib/http.js'
import { requireAdmin, requireUser, tokenOf } from '../lib/auth.js'
import { audit } from '../lib/platform.js'
import { r2Config, presignGet } from '../lib/r2.js'

// Desktop POS releases. The admin uploads the Windows installer to R2, writes the notes and publishes.
// Each desktop app asks the server what to install (its outlet decides targeting), downloads in the
// background through electron-updater's "generic" feed, checks the SHA-512, backs up and installs.

export const semver = (v: string) => v.replace(/^v/, '').split(/[.+-]/).slice(0, 3).map((x) => Number.parseInt(x, 10) || 0)
export const cmpVer = (a: string, b: string) => {
  const x = semver(a)
  const y = semver(b)
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1
  return 0
}

type Rel = {
  id: string; version: string; title: string; notes: string; features: string[]; fixes: string[]; file_id: string | null; file_name: string; bytes: string; sha512: string
  mandatory: boolean; enforce_at: Date | null; min_version: string | null; release_at: Date | null; target: 'all' | 'selected'; outlets: string[]; status: string; created_at: Date; updated_at: Date; created_by: string | null
}

/** The release this outlet should be on right now, newest first; rolled-back versions are skipped. */
async function offerFor(outletId: string | null) {
  const rows = await q<Rel & { key: string | null }>(
    `SELECT r.*, f.key FROM app_releases r LEFT JOIN files f ON f.id = r.file_id
     WHERE r.status = 'live' AND (r.release_at IS NULL OR r.release_at <= now())
       AND (r.target = 'all' OR ($1::uuid IS NOT NULL AND $1::uuid = ANY(r.outlets)))`,
    [outletId]
  )
  return rows.sort((a, b) => cmpVer(b.version, a.version))[0] ?? null
}

const Body = z.object({
  version: z.string().trim().regex(/^\d+\.\d+\.\d+$/, 'Use a version like 1.0.5'),
  title: z.string().trim().min(2).max(120),
  notes: z.string().max(4000).default(''),
  features: z.array(z.string().trim().min(1).max(200)).max(30).default([]),
  fixes: z.array(z.string().trim().min(1).max(200)).max(30).default([]),
  fileId: z.string().uuid().nullable().default(null),
  sha512: z.string().max(200).default(''),
  mandatory: z.boolean().default(false),
  enforceAt: z.string().datetime().nullable().default(null),
  minVersion: z.string().regex(/^\d+\.\d+\.\d+$/).nullable().or(z.literal('')).default(null),
  releaseAt: z.string().datetime().nullable().default(null),
  target: z.enum(['all', 'selected']).default('all'),
  outlets: z.array(z.string().uuid()).max(2000).default([])
})

const out = (r: Rel) => ({
  id: r.id, version: r.version, title: r.title, notes: r.notes, features: r.features, fixes: r.fixes, fileId: r.file_id, fileName: r.file_name, bytes: Number(r.bytes), sha512: r.sha512,
  mandatory: r.mandatory, enforceAt: r.enforce_at, minVersion: r.min_version, releaseAt: r.release_at, target: r.target, outlets: r.outlets, status: r.status, createdAt: r.created_at, updatedAt: r.updated_at, createdBy: r.created_by
})

async function optionalUser(req: FastifyRequest) {
  if (!tokenOf(req)) return null
  return requireUser(req).catch(() => null)
}

export default async function releaseRoutes(app: FastifyInstance) {
  // ------------------------------------------------------------ admin
  app.get('/api/admin/releases', async (req) => {
    await requireAdmin(req, 'support')
    const rows = await q<Rel>('SELECT * FROM app_releases ORDER BY created_at DESC LIMIT 100')
    const versions = await q<{ v: string; n: number }>("SELECT COALESCE(app_version, 'unknown') AS v, count(*)::int AS n FROM devices WHERE last_seen > now() - interval '30 days' GROUP BY 1 ORDER BY 2 DESC")
    const statuses = await q<{ s: string; n: number }>("SELECT update_status AS s, count(*)::int AS n FROM devices WHERE update_status IS NOT NULL AND last_seen > now() - interval '7 days' GROUP BY 1")
    const failed = await q("SELECT d.id, d.name, d.app_version, d.update_version, d.update_error, d.last_seen, r.name AS restaurant FROM devices d LEFT JOIN restaurants r ON r.id = d.restaurant_id WHERE d.update_status = 'failed' ORDER BY d.last_seen DESC LIMIT 20")
    return { releases: rows.map(out), versions, statuses, failed, storage: !!r2Config() }
  })

  app.post('/api/admin/releases', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const b = parse(Body, req.body)
    if (await one('SELECT 1 FROM app_releases WHERE version = $1', [b.version])) throw conflict(`Version ${b.version} already exists`)
    let fileName = ''
    let bytes = 0
    if (b.fileId) {
      const f = await one<{ name: string; bytes: string; kind: string }>("SELECT name, bytes, kind FROM files WHERE id = $1 AND scope = 'platform' AND status = 'ready'", [b.fileId])
      if (!f) throw bad('Upload the installer first')
      if (f.kind !== 'installer') throw bad('Pick the Windows installer (.exe)')
      fileName = f.name
      bytes = Number(f.bytes)
    }
    const r = await one<Rel>(
      `INSERT INTO app_releases (version, title, notes, features, fixes, file_id, file_name, bytes, sha512, mandatory, enforce_at, min_version, release_at, target, outlets, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING *`,
      [b.version, b.title, b.notes, JSON.stringify(b.features), JSON.stringify(b.fixes), b.fileId, fileName, bytes, b.sha512, b.mandatory, b.enforceAt, b.minVersion || null, b.releaseAt, b.target, b.outlets, a.name]
    )
    await audit(null, { actorType: 'admin', actorId: a.id, actorName: a.name, action: 'release.create', target: b.version, ip: req.ip })
    return out(r!)
  })

  app.patch('/api/admin/releases/:id', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const b = parse(Body.partial(), req.body)
    const cur = await one<Rel>('SELECT * FROM app_releases WHERE id = $1', [id])
    if (!cur) throw notFound('Release not found')
    let fileName = cur.file_name
    let bytes = Number(cur.bytes)
    if (b.fileId && b.fileId !== cur.file_id) {
      const f = await one<{ name: string; bytes: string; kind: string }>("SELECT name, bytes, kind FROM files WHERE id = $1 AND scope = 'platform' AND status = 'ready'", [b.fileId])
      if (!f || f.kind !== 'installer') throw bad('Pick the Windows installer (.exe)')
      fileName = f.name
      bytes = Number(f.bytes)
    }
    const r = await one<Rel>(
      `UPDATE app_releases SET title = COALESCE($2, title), notes = COALESCE($3, notes), features = COALESCE($4, features), fixes = COALESCE($5, fixes),
        file_id = COALESCE($6, file_id), file_name = $7, bytes = $8, sha512 = COALESCE($9, sha512), mandatory = COALESCE($10, mandatory),
        enforce_at = CASE WHEN $11::boolean THEN $12::timestamptz ELSE enforce_at END, min_version = CASE WHEN $13::boolean THEN $14 ELSE min_version END,
        release_at = CASE WHEN $15::boolean THEN $16::timestamptz ELSE release_at END, target = COALESCE($17, target), outlets = COALESCE($18, outlets), updated_at = now()
       WHERE id = $1 RETURNING *`,
      [id, b.title ?? null, b.notes ?? null, b.features ? JSON.stringify(b.features) : null, b.fixes ? JSON.stringify(b.fixes) : null, b.fileId ?? null, fileName, bytes, b.sha512 ?? null, b.mandatory ?? null,
        b.enforceAt !== undefined, b.enforceAt ?? null, b.minVersion !== undefined, b.minVersion || null, b.releaseAt !== undefined, b.releaseAt ?? null, b.target ?? null, b.outlets ?? null]
    )
    await audit(null, { actorType: 'admin', actorId: a.id, actorName: a.name, action: 'release.edit', target: cur.version, ip: req.ip })
    return out(r!)
  })

  app.post('/api/admin/releases/:id/status', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const { status } = parse(z.object({ status: z.enum(['live', 'paused', 'rolled_back', 'draft']) }), req.body)
    const cur = await one<Rel>('SELECT * FROM app_releases WHERE id = $1', [id])
    if (!cur) throw notFound('Release not found')
    if (status === 'live' && (!cur.file_id || !cur.sha512)) throw bad('Upload the installer before publishing')
    await q('UPDATE app_releases SET status = $2, updated_at = now() WHERE id = $1', [id, status])
    await audit(null, { actorType: 'admin', actorId: a.id, actorName: a.name, action: `release.${status}`, target: cur.version, ip: req.ip })
    return { ok: true }
  })

  app.delete('/api/admin/releases/:id', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const r = await one<{ version: string }>("DELETE FROM app_releases WHERE id = $1 AND status IN ('draft','paused') RETURNING version", [id])
    if (!r) throw bad('Only drafts and paused releases can be deleted. Roll back a live one instead.')
    await audit(null, { actorType: 'admin', actorId: a.id, actorName: a.name, action: 'release.delete', target: r.version, ip: req.ip })
    return { ok: true }
  })

  // ------------------------------------------------------------ desktop app
  /** What the update popup shows. `rollback` means the installed version was withdrawn. */
  app.get('/api/desktop/update', async (req) => {
    const f = parse(z.object({ version: z.string().max(20), outlet: z.string().uuid().optional() }), req.query)
    const r = await offerFor(f.outlet ?? null)
    if (!r) return { available: false }
    const newer = cmpVer(r.version, f.version) > 0
    const withdrawn = cmpVer(r.version, f.version) < 0 && !!(await one("SELECT 1 FROM app_releases WHERE version = $1 AND status = 'rolled_back'", [f.version]))
    if (!newer && !withdrawn) return { available: false, latest: r.version }
    const forced = (r.min_version && cmpVer(f.version, r.min_version) < 0) || (r.mandatory && (!r.enforce_at || r.enforce_at.getTime() <= Date.now()))
    return {
      available: true, rollback: withdrawn, version: r.version, title: r.title, notes: r.notes, features: r.features, fixes: r.fixes, bytes: Number(r.bytes),
      mandatory: r.mandatory, enforceAt: r.enforce_at, forced: !!forced || withdrawn, releasedAt: r.release_at ?? r.updated_at
    }
  })

  /** electron-updater "generic" feed. The download address is signed for 6 hours. */
  app.get('/api/desktop/feed/:outlet/latest.yml', async (req, reply) => {
    const { outlet } = parse(z.object({ outlet: z.string().max(40) }), req.params)
    const r = await offerFor(/^[0-9a-f-]{36}$/i.test(outlet) ? outlet : null)
    const c = r2Config()
    if (!r || !r.key || !c) return reply.code(404).send('no release')
    const url = presignGet(c, r.key, 6 * 3600).url
    const yml = [
      `version: ${r.version}`,
      'files:',
      `  - url: ${JSON.stringify(url)}`,
      `    sha512: ${r.sha512}`,
      `    size: ${Number(r.bytes)}`,
      `path: ${JSON.stringify(url)}`,
      `sha512: ${r.sha512}`,
      `releaseDate: '${(r.release_at ?? r.updated_at).toISOString()}'`,
      ''
    ].join('\n')
    return reply.header('Content-Type', 'text/yaml; charset=utf-8').header('Cache-Control', 'no-store').send(yml)
  })

  /** Each desktop app reports its version and update progress, so the admin sees who is behind or stuck. */
  app.post('/api/desktop/report', async (req) => {
    const b = parse(
      z.object({
        deviceId: z.string().min(8).max(80), name: z.string().max(80).default(''), platform: z.string().max(20).default(''), version: z.string().max(20),
        outletId: z.string().uuid().optional(), status: z.enum(['idle', 'checking', 'none', 'downloading', 'ready', 'installing', 'installed', 'failed']).optional(),
        target: z.string().max(20).optional(), error: z.string().max(300).optional()
      }),
      req.body
    )
    const user = await optionalUser(req)
    await q(
      `INSERT INTO devices (id, restaurant_id, outlet_id, name, platform, app_version, update_status, update_version, update_error, ip)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT (id) DO UPDATE SET restaurant_id = COALESCE(EXCLUDED.restaurant_id, devices.restaurant_id), outlet_id = COALESCE(EXCLUDED.outlet_id, devices.outlet_id),
         name = CASE WHEN EXCLUDED.name <> '' THEN EXCLUDED.name ELSE devices.name END, platform = EXCLUDED.platform, app_version = EXCLUDED.app_version,
         update_status = COALESCE(EXCLUDED.update_status, devices.update_status), update_version = COALESCE(EXCLUDED.update_version, devices.update_version),
         update_error = EXCLUDED.update_error, ip = EXCLUDED.ip, last_seen = now()`,
      [b.deviceId, user?.restaurantId ?? null, b.outletId ?? null, b.name, b.platform, b.version, b.status ?? null, b.target ?? null, b.error ?? null, req.ip]
    )
    const d = await one<{ status: string }>('SELECT status FROM devices WHERE id = $1', [b.deviceId])
    return { ok: true, blocked: d?.status === 'blocked' }
  })
}
