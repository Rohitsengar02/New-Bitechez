import { createHash, createHmac } from 'node:crypto'

// Cloudflare R2 through its S3 API, signed with AWS Signature V4 (region "auto").
// Files go straight from the browser to R2 with a short-lived signed URL, so large files
// (videos, the desktop installer) never pass through the BiteChez server.

export interface R2Config { accountId: string; accessKeyId: string; secret: string; endpoint: string; bucket: string; publicBase: string }

let cached: R2Config | null = null
let note = 'not set up'

/** Storage settings, once initR2() has run. Null when R2 is not set up. */
export function r2Config(): R2Config | null {
  return cached
}
export const r2Status = () => ({ ready: !!cached, note, bucket: cached?.bucket ?? null, publicBase: cached?.publicBase ?? null })

/**
 * Reads the R2 settings from the environment. R2 accepts either the S3 key pair or a Cloudflare
 * API token: for a token (starts with cfat_), the access key id is the token's id and the secret is
 * the SHA-256 of the token, so the id is looked up once from Cloudflare.
 */
export async function initR2() {
  const e = process.env
  let accessKeyId = (e.R2_ACCESS_KEY_ID ?? '').trim()
  let secret = (e.R2_SECRET_ACCESS_KEY ?? '').trim()
  const bucket = (e.R2_BUCKET_NAME ?? '').trim()
  const accountId = (e.R2_ACCOUNT_ID ?? '').trim()
  if (!accessKeyId || !bucket || !(e.R2_ENDPOINT || accountId)) {
    cached = null
    note = 'not set up'
    return null
  }
  if (accessKeyId.startsWith('cfat_') || accessKeyId.length !== 32) {
    const token = accessKeyId
    // Account-owned tokens verify under the account, user tokens under /user. Try both.
    const urls = [
      ...(accountId ? [`https://api.cloudflare.com/client/v4/accounts/${accountId}/tokens/verify`] : []),
      'https://api.cloudflare.com/client/v4/user/tokens/verify'
    ]
    const errors: string[] = []
    for (const url of urls) {
      try {
        const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) })
        const j = (await r.json().catch(() => ({}))) as { success?: boolean; result?: { id?: string; status?: string }; errors?: { message?: string }[] }
        if (j.success && j.result?.id) {
          accessKeyId = j.result.id
          break
        }
        errors.push(`${r.status} ${j.errors?.map((e) => e.message).join('; ') || 'not accepted'}`)
      } catch (err) {
        errors.push((err as Error).message)
      }
    }
    if (accessKeyId === token) {
      cached = null
      note = `Cloudflare token could not be checked (${errors.join(' / ')}). Put the 32-character Access Key ID from R2 > Manage API tokens in R2_ACCESS_KEY_ID instead.`
      console.error('[r2]', note)
      return null
    }
    // For a token, R2's secret is the SHA-256 of the token, unless the secret was given as well.
    if (!secret) secret = createHash('sha256').update(token).digest('hex')
  }
  if (!secret) {
    cached = null
    note = 'R2_SECRET_ACCESS_KEY is missing'
    return null
  }
  const endpoint = (e.R2_ENDPOINT || `https://${accountId}.r2.cloudflarestorage.com`).replace(/\/+$/, '')
  cached = { accountId, accessKeyId, secret, endpoint, bucket, publicBase: (e.R2_PUBLIC_DOMAIN ?? '').replace(/\/+$/, '') }
  note = 'ready'
  return cached
}

const sha256 = (d: string | Buffer) => createHash('sha256').update(d).digest('hex')
const hmac = (k: Buffer | string, d: string) => createHmac('sha256', k).update(d).digest()
// S3 path encoding: keep / between segments, encode everything else.
const encKey = (key: string) => key.split('/').map((p) => encodeURIComponent(p).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())).join('/')
const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())

function stamp(d = new Date()) {
  const iso = d.toISOString().replace(/[:-]|\.\d{3}/g, '')
  return { amz: iso, day: iso.slice(0, 8) }
}
function signingKey(c: R2Config, day: string) {
  return hmac(hmac(hmac(hmac('AWS4' + c.secret, day), 'auto'), 's3'), 'aws4_request')
}

/** A URL the browser can PUT the file to, valid for `expires` seconds. */
export function presignPut(c: R2Config, key: string, contentType: string, expires = 900) {
  return presign(c, 'PUT', key, expires, { 'content-type': contentType })
}
export function presignGet(c: R2Config, key: string, expires = 3600, downloadName?: string) {
  return presign(c, 'GET', key, expires, {}, downloadName ? { 'response-content-disposition': `attachment; filename="${downloadName.replace(/["\\]/g, '')}"` } : {})
}

function presign(c: R2Config, method: string, key: string, expires: number, signedHeaders: Record<string, string>, extraQuery: Record<string, string> = {}) {
  const u = new URL(c.endpoint)
  const host = u.host
  const { amz, day } = stamp()
  const scope = `${day}/auto/s3/aws4_request`
  const headers: Record<string, string> = { host, ...signedHeaders }
  const names = Object.keys(headers).map((h) => h.toLowerCase()).sort()
  const query: Record<string, string> = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${c.accessKeyId}/${scope}`,
    'X-Amz-Date': amz,
    'X-Amz-Expires': String(expires),
    'X-Amz-SignedHeaders': names.join(';'),
    ...extraQuery
  }
  const qs = Object.keys(query).sort().map((k) => `${enc(k)}=${enc(query[k])}`).join('&')
  const path = `/${c.bucket}/${encKey(key)}`
  const canonical = [method, path, qs, names.map((n) => `${n}:${String(headers[n] ?? headers[Object.keys(headers).find((h) => h.toLowerCase() === n)!]).trim()}\n`).join(''), names.join(';'), 'UNSIGNED-PAYLOAD'].join('\n')
  const toSign = ['AWS4-HMAC-SHA256', amz, scope, sha256(canonical)].join('\n')
  const sig = createHmac('sha256', signingKey(c, day)).update(toSign).digest('hex')
  return { url: `${c.endpoint}${path}?${qs}&X-Amz-Signature=${sig}`, headers: signedHeaders }
}

/** A signed request made by the server itself (HEAD, DELETE, small PUTs, bucket settings). */
export async function r2Request(c: R2Config, method: string, key: string, opts: { body?: Buffer | string; query?: string; contentType?: string } = {}) {
  const u = new URL(c.endpoint)
  const { amz, day } = stamp()
  const scope = `${day}/auto/s3/aws4_request`
  const body = opts.body ?? ''
  const payloadHash = sha256(typeof body === 'string' ? Buffer.from(body) : body)
  const headers: Record<string, string> = { host: u.host, 'x-amz-content-sha256': payloadHash, 'x-amz-date': amz }
  if (opts.contentType) headers['content-type'] = opts.contentType
  if (opts.query === 'cors') headers['content-md5'] = createHash('md5').update(body).digest('base64')
  const names = Object.keys(headers).sort()
  const path = key ? `/${c.bucket}/${encKey(key)}` : `/${c.bucket}`
  const qs = opts.query ? (opts.query.includes('=') ? opts.query : `${enc(opts.query)}=`) : ''
  const canonical = [method, path, qs, names.map((n) => `${n}:${headers[n].trim()}\n`).join(''), names.join(';'), payloadHash].join('\n')
  const toSign = ['AWS4-HMAC-SHA256', amz, scope, sha256(canonical)].join('\n')
  const sig = createHmac('sha256', signingKey(c, day)).update(toSign).digest('hex')
  const auth = `AWS4-HMAC-SHA256 Credential=${c.accessKeyId}/${scope}, SignedHeaders=${names.join(';')}, Signature=${sig}`
  const { host: _h, ...send } = headers
  return fetch(`${c.endpoint}${path}${qs ? '?' + qs : ''}`, { method, headers: { ...send, Authorization: auth }, body: method === 'GET' || method === 'HEAD' ? undefined : (body as BodyInit) })
}

export async function headObject(c: R2Config, key: string) {
  const r = await r2Request(c, 'HEAD', key)
  if (r.status === 404) return null
  if (!r.ok) throw new Error(`Storage answered ${r.status}`)
  return { size: Number(r.headers.get('content-length') ?? 0), type: r.headers.get('content-type') ?? '' }
}

export async function deleteObject(c: R2Config, key: string) {
  const r = await r2Request(c, 'DELETE', key)
  if (!r.ok && r.status !== 404) throw new Error(`Storage answered ${r.status}`)
}

export async function putObject(c: R2Config, key: string, body: Buffer, contentType: string) {
  const r = await r2Request(c, 'PUT', key, { body, contentType })
  if (!r.ok) throw new Error(`Storage answered ${r.status}: ${(await r.text()).slice(0, 200)}`)
}

/** Lets browsers on these sites upload straight to the bucket. */
export async function setCors(c: R2Config, origins: string[]) {
  const xml = `<?xml version="1.0" encoding="UTF-8"?><CORSConfiguration><CORSRule>${origins.map((o) => `<AllowedOrigin>${o}</AllowedOrigin>`).join('')}<AllowedMethod>PUT</AllowedMethod><AllowedMethod>GET</AllowedMethod><AllowedMethod>HEAD</AllowedMethod><AllowedHeader>*</AllowedHeader><ExposeHeader>ETag</ExposeHeader><MaxAgeSeconds>3600</MaxAgeSeconds></CORSRule></CORSConfiguration>`
  const r = await r2Request(c, 'PUT', '', { body: xml, query: 'cors', contentType: 'application/xml' })
  if (!r.ok) throw new Error(`Storage answered ${r.status}: ${(await r.text()).slice(0, 300)}`)
}

export const publicUrl = (c: R2Config, key: string) => (c.publicBase ? `${c.publicBase}/${encKey(key)}` : null)
