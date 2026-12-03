import { q, one } from '../db.js'
import { encrypt, decrypt } from './gateways.js'
import { enqueueWa } from './wa.js'
import { normMobile, hashPassword, sha256 } from './security.js'
import { config } from '../config.js'
import type { WaMedia } from './openwa.js'
import { parseServiceAccount, prepareSheet, appendRow, writeRow, readIds, type ServiceAccount } from './gsheet.js'

// BiteChez Field: settings, the WhatsApp intro after a visit, and the Google Sheet mirror.

export const FIELD_WA = 'field'

export type FieldConfig = {
  wa: { enabled: boolean; toOwner: boolean; toContact: boolean; toExtra: boolean; template: string; notifyNumbers: string[]; notifyEnabled: boolean; withImage: boolean; imageHash?: string | null; imageMime?: string | null }
  sheet: { enabled: boolean; spreadsheetId: string; tab: string; title?: string; clientEmail?: string; lastSyncAt?: string; lastError?: string | null }
  /** New sign-ups wait for an admin to approve them (anyone can install the app). */
  team: { approveSignups: boolean; dailyTarget: number }
}

export const DEFAULT_TEMPLATE = `Namaste {owner} 🙏

Thank you for your time today at *{restaurant}*. This is {agent} from *BiteChez*.

BiteChez is a complete restaurant POS: fast billing, KOT, tables, online orders, WhatsApp bills, inventory and daily reports, on desktop and Android.

See it here: https://bitechez.com
Call or WhatsApp me on {agent_mobile} for a free demo.`

const defaults = (): FieldConfig => ({
  wa: { enabled: true, toOwner: true, toContact: true, toExtra: false, template: DEFAULT_TEMPLATE, notifyNumbers: [], notifyEnabled: false, withImage: true },
  sheet: { enabled: false, spreadsheetId: '', tab: 'Visits' },
  team: { approveSignups: true, dailyTarget: 8 }
})

export async function fieldConfig(): Promise<FieldConfig & { hasKey: boolean }> {
  const r = await one<{ data: Partial<FieldConfig>; sa_enc: string | null }>('SELECT data, sa_enc FROM field_config WHERE id = 1')
  const d = defaults()
  return { wa: { ...d.wa, ...(r?.data.wa ?? {}) }, sheet: { ...d.sheet, ...(r?.data.sheet ?? {}) }, team: { ...d.team, ...(r?.data.team ?? {}) }, hasKey: !!r?.sa_enc }
}

export async function saveFieldConfig(patch: { wa?: Partial<FieldConfig['wa']>; sheet?: Partial<FieldConfig['sheet']>; team?: Partial<FieldConfig['team']> }, serviceAccountJson?: string | null) {
  const cur = await fieldConfig()
  const next: FieldConfig = { wa: { ...cur.wa, ...(patch.wa ?? {}) }, sheet: { ...cur.sheet, ...(patch.sheet ?? {}) }, team: { ...cur.team, ...(patch.team ?? {}) } }
  let saEnc: string | null | undefined
  if (serviceAccountJson === null) {
    saEnc = null
    next.sheet.clientEmail = undefined
    next.sheet.enabled = false
  } else if (serviceAccountJson) {
    const sa = parseServiceAccount(serviceAccountJson)
    saEnc = encrypt(JSON.stringify(sa))
    next.sheet.clientEmail = sa.client_email
  }
  await q(
    `UPDATE field_config SET data = $1, sa_enc = CASE WHEN $2::boolean THEN $3 ELSE sa_enc END, updated_at = now() WHERE id = 1`,
    [JSON.stringify(next), saEnc !== undefined, saEnc ?? null]
  )
  return fieldConfig()
}

async function serviceAccount(): Promise<ServiceAccount | null> {
  const r = await one<{ sa_enc: string | null }>('SELECT sa_enc FROM field_config WHERE id = 1')
  return r?.sa_enc ? (JSON.parse(decrypt(r.sa_enc)) as ServiceAccount) : null
}

// ------------------------------------------------------------------ the picture sent with the WhatsApp intro

const MAX_IMAGE = 1_500_000
function sniffImage(buf: Buffer): string | null {
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg'
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  return null
}

/** Saves (or with null removes) the picture. Its address changes with its content, so WhatsApp never gets an old copy. */
export async function saveWaImage(base64: string | null) {
  if (base64 === null) {
    await q('UPDATE field_config SET wa_image = NULL, wa_image_mime = NULL WHERE id = 1')
    return saveFieldConfig({ wa: { imageHash: null, imageMime: null } })
  }
  const buf = Buffer.from(base64.replace(/^data:[^,]*,/, ''), 'base64')
  if (buf.length > MAX_IMAGE) throw new Error('This picture is too large. Use one under 1.5 MB.')
  const mime = sniffImage(buf)
  if (!mime) throw new Error('Upload a JPG, PNG or WebP picture.')
  await q('UPDATE field_config SET wa_image = $1, wa_image_mime = $2 WHERE id = 1', [buf, mime])
  return saveFieldConfig({ wa: { imageHash: sha256(buf.toString('base64')).slice(0, 16), imageMime: mime } })
}

export async function waImage(): Promise<{ data: Buffer; mime: string } | null> {
  const r = await one<{ wa_image: Buffer | null; wa_image_mime: string | null }>('SELECT wa_image, wa_image_mime FROM field_config WHERE id = 1')
  return r?.wa_image && r.wa_image_mime ? { data: r.wa_image, mime: r.wa_image_mime } : null
}

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
/** The picture as WhatsApp media (OpenWA downloads it from this server), or null when there is none. */
export function waImageMedia(c: FieldConfig['wa']): WaMedia | null {
  if (!c.imageHash || !c.imageMime) return null
  return { kind: 'image', url: `${config.publicUrl.replace(/\/$/, '')}/api/field/wa/image/${c.imageHash}.${EXT[c.imageMime] ?? 'jpg'}`, mime: c.imageMime }
}

/** First boot (and every boot): FIELD_ADMIN_EMAIL / FIELD_ADMIN_PASSWORD becomes a Field admin if it does not exist yet. */
export async function seedFieldAdmin() {
  const email = (process.env.FIELD_ADMIN_EMAIL ?? '').trim().toLowerCase()
  const pw = process.env.FIELD_ADMIN_PASSWORD ?? ''
  if (!email || !pw) return
  const row = await one<{ id: string; role: string }>('SELECT id, role FROM field_agents WHERE lower(email) = $1', [email])
  if (row) {
    if (row.role !== 'admin') await q("UPDATE field_agents SET role = 'admin', status = 'active' WHERE id = $1", [row.id])
    return
  }
  await q("INSERT INTO field_agents (name, email, password_hash, role, status) VALUES ($1, $2, $3, 'admin', 'active')", ['Admin', email, await hashPassword(pw)])
  console.log(`[field] Created Field admin ${email}`)
}

// ------------------------------------------------------------------ visits

export type VisitRow = {
  id: string; client_id: string; agent_id: string; agent_name?: string; agent_mobile?: string | null
  resto_name: string; business_type: string | null; owner_name: string | null; owner_mobile: string | null
  contact_name: string | null; contact_mobile: string | null; contact_role: string | null; extra_numbers: string[]
  email: string | null; city: string | null; address: string | null; outlets: number | null
  billing_software: string | null; has_subscription: boolean | null; subscription_plan: string | null; subscription_cost: number | null; subscription_renewal: string | null
  interest: string | null; status: string; follow_up_at: string | null; notes: string | null
  lat: number | null; lng: number | null; accuracy: number | null; located_at: Date | null
  wa_requested: boolean; visited_at: Date; created_at: Date; updated_at: Date
}

const fill = (t: string, v: VisitRow) =>
  t
    .replace(/\{owner\}/g, v.owner_name?.trim() || 'Sir/Madam')
    .replace(/\{restaurant\}/g, v.resto_name)
    .replace(/\{agent\}/g, v.agent_name ?? 'our team')
    .replace(/\{agent_mobile\}/g, v.agent_mobile ? `+91 ${v.agent_mobile}` : 'https://bitechez.com')
    .replace(/\{city\}/g, v.city ?? '')

/** Queues the intro message to the owner (and the other numbers the settings allow), plus the team alert. */
export async function sendVisitWhatsApp(v: VisitRow, opts: { resend?: boolean } = {}) {
  const c = (await fieldConfig()).wa
  const out: { to: string; queued: boolean; error?: string }[] = []
  if (!c.enabled && !opts.resend) return out
  const nums = new Set<string>()
  const add = (n: string | null | undefined) => {
    const m = n ? normMobile(n) : null
    if (m) nums.add(m)
  }
  if (c.toOwner) add(v.owner_mobile)
  if (c.toContact) add(v.contact_mobile)
  if (c.toExtra) v.extra_numbers.forEach(add)
  if (!nums.size) add(v.owner_mobile ?? v.contact_mobile)
  const stamp = opts.resend ? `:${Date.now()}` : ''
  const media = c.withImage ? waImageMedia(c) : null
  for (const to of nums) {
    try {
      const r = await enqueueWa({ owner: FIELD_WA, restaurantId: null, to, body: fill(c.template, v), kind: 'field', ref: `fv:${v.id}:${to}${stamp}`, media })
      out.push({ to, queued: !r.duplicate })
    } catch (e) {
      out.push({ to, queued: false, error: (e as Error).message })
    }
  }
  if (c.notifyEnabled && !opts.resend) {
    const map = v.lat != null && v.lng != null ? `\n📍 https://maps.google.com/?q=${v.lat},${v.lng}` : ''
    const body = `🆕 New visit by ${v.agent_name ?? 'team'}\n*${v.resto_name}*${v.city ? `, ${v.city}` : ''}\nOwner: ${v.owner_name ?? '—'} ${v.owner_mobile ? `(+91 ${v.owner_mobile})` : ''}\nBilling: ${v.billing_software ?? '—'}${v.interest ? `\nInterest: ${v.interest}` : ''}${v.notes ? `\nNotes: ${v.notes.slice(0, 300)}` : ''}${map}`
    for (const n of c.notifyNumbers) {
      const to = normMobile(n)
      if (to) await enqueueWa({ owner: FIELD_WA, restaurantId: null, to, body, kind: 'field_alert', ref: `fa:${v.id}:${to}` }).catch(() => {})
    }
  }
  return out
}

// ------------------------------------------------------------------ Google Sheet mirror

export const SHEET_HEADERS = [
  'Visit ID', 'Date', 'Time', 'Team member', 'Team mobile', 'Restaurant', 'Type', 'Owner name', 'Owner mobile', 'Contact person', 'Contact role', 'Contact mobile',
  'Other numbers', 'Email', 'City', 'Address', 'Outlets', 'Billing software', 'Had subscription', 'Plan', 'Cost (₹)', 'Renewal', 'Interest', 'Status', 'Follow-up',
  'Notes', 'Latitude', 'Longitude', 'Map', 'WhatsApp sent', 'Updated'
]

const ist = (d: Date | null) => (d ? new Date(d.getTime() + 5.5 * 3600_000).toISOString() : '')
const label = (s: string | null) => (s ? s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) : '')
// A leading +, = or - would be read as a formula by USER_ENTERED.
const txt = (v: string | null | undefined) => (v ? (/^[=+\-@]/.test(v) ? `'${v}` : v) : '')

export function sheetRow(v: VisitRow): (string | number)[] {
  const t = ist(v.visited_at)
  return [
    v.id, t.slice(0, 10), t.slice(11, 16), txt(v.agent_name), txt(v.agent_mobile), txt(v.resto_name), txt(v.business_type), txt(v.owner_name), txt(v.owner_mobile),
    txt(v.contact_name), txt(v.contact_role), txt(v.contact_mobile), txt(v.extra_numbers.join(', ')), txt(v.email), txt(v.city), txt(v.address), v.outlets ?? '',
    txt(v.billing_software), v.has_subscription == null ? '' : v.has_subscription ? 'Yes' : 'No', txt(v.subscription_plan), v.subscription_cost ?? '', txt(v.subscription_renewal),
    label(v.interest), label(v.status), v.follow_up_at ? String(v.follow_up_at).slice(0, 10) : '', txt(v.notes),
    v.lat ?? '', v.lng ?? '', v.lat != null && v.lng != null ? `https://maps.google.com/?q=${v.lat},${v.lng}` : '', v.wa_requested ? 'Yes' : 'No', ist(v.updated_at).slice(0, 16).replace('T', ' ')
  ]
}

// follow_up_at as text: a date column would come back as a Date at the server's midnight.
export const VISIT_SELECT = `SELECT v.*, v.follow_up_at::text AS follow_up_at, a.name AS agent_name, a.mobile AS agent_mobile FROM field_visits v JOIN field_agents a ON a.id = v.agent_id`

let syncing = false
let timer: NodeJS.Timeout | undefined
let kickTimer: NodeJS.Timeout | undefined

/** Pushes changed visits to the sheet. Matches rows by the visit id in column A, so sorting the sheet is safe. */
export async function syncSheet(opts: { all?: boolean } = {}): Promise<{ synced: number; error?: string }> {
  if (syncing) return { synced: 0, error: 'A sync is already running' }
  const cfg = await fieldConfig()
  if (!cfg.sheet.enabled || !cfg.sheet.spreadsheetId) return { synced: 0 }
  const sa = await serviceAccount()
  if (!sa) return { synced: 0, error: 'No Google service account key saved' }
  syncing = true
  let synced = 0
  try {
    if (opts.all) await q('UPDATE field_visits SET sheet_dirty = true')
    const { spreadsheetId: id, tab } = cfg.sheet
    for (let round = 0; round < (opts.all ? 200 : 1); round++) {
      const rows = await q<VisitRow>(`${VISIT_SELECT} WHERE v.sheet_dirty ORDER BY v.created_at LIMIT 100`)
      if (!rows.length) break
      const title = await prepareSheet(sa, id, tab, SHEET_HEADERS)
      const ids = await readIds(sa, id, tab)
      const at = new Map(ids.map((v, i) => [v, i + 1]))
      for (const v of rows) {
        const row = sheetRow(v)
        const n = at.get(v.id)
        if (n) await writeRow(sa, id, tab, n, row)
        else at.set(v.id, await appendRow(sa, id, tab, row))
        await q('UPDATE field_visits SET sheet_dirty = (updated_at > $2), sheet_row = $3, sheet_error = NULL WHERE id = $1', [v.id, v.updated_at, at.get(v.id) ?? null])
        synced++
      }
      cfg.sheet.title = title
    }
    await saveFieldConfig({ sheet: { title: cfg.sheet.title, lastSyncAt: new Date().toISOString(), lastError: null } })
    return { synced }
  } catch (e) {
    const err = (e as Error).message.slice(0, 400)
    await saveFieldConfig({ sheet: { lastError: err } }).catch(() => {})
    return { synced, error: err }
  } finally {
    syncing = false
  }
}

/** A visit changed: sync within a couple of seconds (several saves in a row share one sync). */
export function kickSheet() {
  if (kickTimer) return
  kickTimer = setTimeout(() => {
    kickTimer = undefined
    void syncSheet().catch((e) => console.warn('[field] sheet', (e as Error).message))
  }, 1500)
}

export function startFieldJobs() {
  if (timer) return
  // Retries anything that failed (Google down, sheet not shared yet). Routes live in the cache and expire by themselves.
  timer = setInterval(() => void syncSheet().catch(() => {}), 60_000)
}
export function stopFieldJobs() {
  if (timer) clearInterval(timer)
  if (kickTimer) clearTimeout(kickTimer)
  timer = kickTimer = undefined
}
