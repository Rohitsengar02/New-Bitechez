import { q, one, pool } from '../db.js'
import { redis, keys } from '../redis.js'
import { config } from '../config.js'
import { openwa, openwaConfigured, WEBHOOK_EVENTS, type WaStatus, type WaMedia } from './openwa.js'
import { r2Config, presignGet, publicUrl } from './r2.js'
import { HttpError, forbidden } from './http.js'
import { waQuota, ym, settings, restaurantGate, accessState } from './platform.js'
import { normMobile } from './security.js'

export type WaRow = { owner_key: string; restaurant_id: string | null; openwa_id: string | null; openwa_name: string; status: string; phone: string | null; push_name: string | null; connected_at: Date | null; updated_at: Date }

export const PLATFORM = 'platform'
const nameFor = (owner: string) => (owner === PLATFORM ? 'bitechez-platform' : `bitechez-${owner.replace(/-/g, '').slice(0, 20)}`)

export const getWa = (owner: string) => one<WaRow>('SELECT * FROM wa_sessions WHERE owner_key = $1', [owner])

/** Creates (once) and starts the OpenWA session for a restaurant or the platform, then returns its row. */
export async function connectWa(owner: string, restaurantId: string | null, retried = false): Promise<WaRow> {
  if (!openwaConfigured()) throw new HttpError(503, 'wa_not_configured', 'WhatsApp is not set up on the server yet. Ask BiteChez support.')
  let row = await getWa(owner)
  const name = nameFor(owner)
  if (!row?.openwa_id) {
    let s
    try {
      s = await openwa.create(name)
    } catch (e) {
      if ((e as HttpError).extra?.gatewayStatus !== 409) throw e
      s = (await openwa.list()).find((x) => x.name === name)
      if (!s) throw e
    }
    if (config.openwa.webhookSecret) await openwa.addWebhook(s.id, `${config.openwa.callbackUrl}/api/wa/webhook`, config.openwa.webhookSecret).catch((e) => console.warn('[wa] webhook setup failed', (e as Error).message))
    row = await one<WaRow>(
      `INSERT INTO wa_sessions (owner_key, restaurant_id, openwa_id, openwa_name, status) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (owner_key) DO UPDATE SET openwa_id = EXCLUDED.openwa_id, openwa_name = EXCLUDED.openwa_name, status = EXCLUDED.status, updated_at = now() RETURNING *`,
      [owner, restaurantId, s.id, name, s.status]
    )
  }
  const cur = await openwa.get(row!.openwa_id!).catch(async (e) => {
    // OpenWA lost the session (for example its data volume was reset): forget it and create a fresh one.
    if ((e as HttpError).code === 'wa_not_found' && !retried) {
      await q('UPDATE wa_sessions SET openwa_id = NULL WHERE owner_key = $1', [owner])
      return 'recreate' as const
    }
    return null
  })
  if (cur === 'recreate') return connectWa(owner, restaurantId, true)
  if (!cur || ['created', 'disconnected', 'failed'].includes(cur.status)) await openwa.start(row!.openwa_id!).catch((e) => console.warn('[wa] start', (e as Error).message))
  return (await refreshWa(owner)) ?? row!
}

/** Pulls the live status from OpenWA into our table. */
export async function refreshWa(owner: string): Promise<WaRow | undefined> {
  const row = await getWa(owner)
  if (!row?.openwa_id || !openwaConfigured()) return row
  try {
    const s = await openwa.get(row.openwa_id)
    void ensureWebhook(row.openwa_id)
    return await setWaStatus(owner, s.status, s.phone, s.pushName)
  } catch (e) {
    if ((e as HttpError).code === 'wa_not_found') {
      await q('UPDATE wa_sessions SET openwa_id = NULL, status = $2, updated_at = now() WHERE owner_key = $1', [owner, 'disconnected'])
      return getWa(owner)
    }
    return row
  }
}

const hooked = new Set<string>()
/** Sessions linked before inbound messages were used get the newer event list (the owner's "hi" menu needs message.received). */
export async function ensureWebhook(openwaId: string) {
  if (hooked.has(openwaId) || !config.openwa.webhookSecret) return
  hooked.add(openwaId)
  try {
    const url = `${config.openwa.callbackUrl}/api/wa/webhook`
    const hooks = await openwa.webhooks(openwaId)
    const mine = hooks.find((h) => h.url === url)
    if (!mine) await openwa.addWebhook(openwaId, url, config.openwa.webhookSecret)
    else if (WEBHOOK_EVENTS.some((e) => !mine.events.includes(e) && !mine.events.includes('*'))) await openwa.updateWebhook(openwaId, mine.id, WEBHOOK_EVENTS)
  } catch (e) {
    hooked.delete(openwaId)
    console.warn('[wa] webhook check failed', (e as Error).message)
  }
}

export async function setWaStatus(owner: string, status: string, phone?: string | null, pushName?: string | null) {
  return one<WaRow>(
    `UPDATE wa_sessions SET status = $2, phone = COALESCE($3, phone), push_name = COALESCE($4, push_name),
       connected_at = CASE WHEN $2 = 'ready' AND connected_at IS NULL THEN now() ELSE connected_at END, updated_at = now()
     WHERE owner_key = $1 RETURNING *`,
    [owner, status, phone ?? null, pushName ?? null]
  )
}

export async function waQr(owner: string): Promise<{ qr: string | null; status: string }> {
  const row = await getWa(owner)
  if (!row?.openwa_id) return { qr: null, status: row?.status ?? 'not_connected' }
  const r = await openwa.qr(row.openwa_id).catch(() => ({ qrCode: null, status: row.status as WaStatus }))
  if (r.status && r.status !== row.status) await setWaStatus(owner, r.status)
  return { qr: r.qrCode, status: r.status ?? row.status }
}

export async function disconnectWa(owner: string) {
  const row = await getWa(owner)
  if (row?.openwa_id) await openwa.logout(row.openwa_id).catch(() => {})
  await q("UPDATE wa_sessions SET status = 'disconnected', phone = NULL, push_name = NULL, connected_at = NULL, updated_at = now() WHERE owner_key = $1", [owner])
}

const bumpUsed = (owner: string, by: number) => redis.incrby(keys.waUsed(owner, ym()), by).then((n) => (n === by ? redis.expire(keys.waUsed(owner, ym()), 40 * 86400) : 0)).catch(() => {})

/**
 * Puts a message in the send queue. Restaurant messages count against the monthly plan quota.
 * A `ref` makes the call idempotent (the same bill is never sent twice).
 */
export async function enqueueWa(m: { owner: string; restaurantId: string | null; outletId?: string | null; to: string; body: string; kind: string; ref?: string | null; sendAfter?: Date; media?: WaMedia | null }) {
  const phone = normMobile(m.to)
  if (!phone) throw new HttpError(400, 'bad_phone', 'Enter a valid 10-digit mobile number')
  const body = m.body.trim().slice(0, 4000)
  if (!body && !m.media) throw new HttpError(400, 'empty', 'Message is empty')
  if (m.restaurantId) {
    const r = await restaurantGate(m.restaurantId)
    if (!r || !accessState(r).ok) throw forbidden('WhatsApp is paused while the account is not active', 'account_inactive')
    const { limit, used } = await waQuota(m.restaurantId)
    if (used >= limit) throw forbidden(limit === 0 ? 'Your plan does not include WhatsApp messages. Upgrade to send them.' : `You have used all ${limit} WhatsApp messages for this month.`, 'wa_quota', { limit, used })
  }
  const row = await one<{ id: number; status: string }>(
    `INSERT INTO wa_messages (owner_key, restaurant_id, outlet_id, to_phone, body, kind, ref, send_after, media) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     ON CONFLICT (owner_key, ref) WHERE ref IS NOT NULL DO NOTHING RETURNING id, status`,
    [m.owner, m.restaurantId, m.outletId ?? null, phone, body, m.kind, m.ref ?? null, m.sendAfter ?? new Date(), m.media ? JSON.stringify(m.media) : null]
  )
  if (!row) return { id: null, duplicate: true }
  await bumpUsed(m.owner, 1)
  return { id: row.id, duplicate: false }
}

// ------------------------------------------------------------------ worker

let running = false
let timer: NodeJS.Timeout | undefined

/** Sends queued messages with human-like gaps per number, so WhatsApp is less likely to flag it. */
export function startWaWorker() {
  if (timer) return
  timer = setInterval(() => void tick().catch((e) => console.error('[wa] worker', e.message)), 1500)
}
export function stopWaWorker() {
  if (timer) clearInterval(timer)
  timer = undefined
}

async function tick() {
  if (running || !openwaConfigured()) return
  running = true
  try {
    const pacing = (await settings()).waPacing ?? { minGapSec: 4, maxGapSec: 9, dailyCapNewNumber: 200 }
    const c = await pool.connect()
    let batch: Msg[] = []
    try {
      await c.query('BEGIN')
      const due = (
        await c.query(
          `SELECT id, owner_key, to_phone, body, attempts, kind, media FROM wa_messages
           WHERE status = 'queued' AND send_after <= now() ORDER BY send_after, id FOR UPDATE SKIP LOCKED LIMIT 100`
        )
      ).rows as typeof batch
      // One message per number per tick: the rest wait for their gap.
      const seen = new Set<string>()
      batch = due.filter((m) => (seen.has(m.owner_key) ? false : (seen.add(m.owner_key), true)))
      if (batch.length) await c.query("UPDATE wa_messages SET status = 'sending', attempts = attempts + 1 WHERE id = ANY($1)", [batch.map((b) => b.id)])
      await c.query('COMMIT')
    } catch (e) {
      await c.query('ROLLBACK').catch(() => {})
      throw e
    } finally {
      c.release()
    }
    await Promise.all(batch.map((m) => sendOne(m, pacing)))
  } finally {
    running = false
  }
}

type Msg = { id: number; owner_key: string; to_phone: string; body: string; attempts: number; kind: string; media: WaMedia | null }

/** Library files are sent by a direct address: the public R2 domain, or a signed link (OpenWA does not follow redirects). */
async function mediaFor(m: WaMedia): Promise<WaMedia> {
  if (m.base64 || !m.fileId) return m
  const f = await one<{ key: string; mime: string; name: string }>("SELECT key, mime, name FROM files WHERE id = $1 AND status = 'ready'", [m.fileId])
  const c = r2Config()
  if (!f || !c) throw new Error('The attached file was deleted from the media library')
  return { ...m, url: publicUrl(c, f.key) ?? presignGet(c, f.key, 3600).url, mime: m.mime || f.mime, name: m.name || f.name }
}

async function deliver(openwaId: string, m: Msg) {
  if (!m.media) return openwa.sendText(openwaId, m.to_phone, m.body)
  const media = await mediaFor(m.media)
  // A caption holds 1024 characters: a longer message goes first as text.
  if (m.body.length > 1024 || media.kind === 'audio') {
    if (m.body) await openwa.sendText(openwaId, m.to_phone, m.body)
    return openwa.sendMedia(openwaId, m.to_phone, media, '')
  }
  return openwa.sendMedia(openwaId, m.to_phone, media, m.body)
}

/** A number linked in the last 14 days is warming up: it sends at most dailyCapNewNumber messages a day (login codes excepted). */
const WARMUP_DAYS = 14

async function sendOne(m: Msg, pacing: { minGapSec: number; maxGapSec: number; dailyCapNewNumber?: number }) {
  const gateKey = `wa:next:${m.owner_key}`
  const next = Number((await redis.get(gateKey).catch(() => null)) ?? 0)
  if (next > Date.now()) {
    await q("UPDATE wa_messages SET status = 'queued', attempts = attempts - 1, send_after = to_timestamp($2 / 1000.0) WHERE id = $1", [m.id, next])
    return
  }
  const gap = (pacing.minGapSec + Math.random() * Math.max(0, pacing.maxGapSec - pacing.minGapSec)) * 1000
  await redis.set(gateKey, String(Date.now() + gap), 'PX', Math.ceil(gap) + 1000).catch(() => {})
  const wa = await getWa(m.owner_key)
  if (!wa?.openwa_id || wa.status !== 'ready') {
    // Hold messages for up to 30 minutes while the phone reconnects, then give up.
    if (m.attempts < 20) await q("UPDATE wa_messages SET status = 'queued', send_after = now() + interval '90 seconds', error = 'WhatsApp is not connected' WHERE id = $1", [m.id])
    else await fail(m, 'WhatsApp is not connected')
    return
  }
  const day = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10) // India date
  const dayKey = `wa:day:${m.owner_key}:${day}`
  const warming = !wa.connected_at || Date.now() - new Date(wa.connected_at).getTime() < WARMUP_DAYS * 86400_000
  if (warming && m.kind !== 'otp' && pacing.dailyCapNewNumber) {
    const sentToday = Number((await redis.get(dayKey).catch(() => null)) ?? 0)
    if (sentToday >= pacing.dailyCapNewNumber) {
      await q("UPDATE wa_messages SET status = 'queued', attempts = attempts - 1, send_after = now() + interval '1 hour', error = 'Daily limit for a newly linked number reached; sending continues later' WHERE id = $1", [m.id])
      return
    }
  }
  try {
    const r = await deliver(wa.openwa_id, m)
    await redis.multi().incr(dayKey).expire(dayKey, 2 * 86400).exec().catch(() => {})
    await q("UPDATE wa_messages SET status = 'sent', sent_at = now(), openwa_msg_id = $2, error = NULL, media = CASE WHEN media ? 'base64' THEN media - 'base64' ELSE media END WHERE id = $1", [m.id, r.messageId ?? null])
  } catch (e) {
    const err = (e as Error).message
    if (m.attempts < 3) await q("UPDATE wa_messages SET status = 'queued', send_after = now() + ($2 || ' seconds')::interval, error = $3 WHERE id = $1", [m.id, String(60 * m.attempts), err])
    else await fail(m, err)
  }
}

async function fail(m: { id: number; owner_key: string }, error: string) {
  await q("UPDATE wa_messages SET status = 'failed', error = $2 WHERE id = $1", [m.id, error.slice(0, 500)])
  await bumpUsed(m.owner_key, -1) // failed messages do not count against the quota
}
