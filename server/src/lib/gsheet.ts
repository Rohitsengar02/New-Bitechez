import { createSign } from 'node:crypto'

// Google Sheets through a service account: a signed JWT is swapped for an access token, then the
// Sheets v4 REST API appends or rewrites rows. No Google SDK needed.

export type ServiceAccount = { client_email: string; private_key: string; token_uri?: string }

const SHEETS = () => (process.env.GSHEET_API_URL || 'https://sheets.googleapis.com').replace(/\/$/, '')
const tokens = new Map<string, { token: string; exp: number }>()

export function parseServiceAccount(json: string): ServiceAccount {
  let o: Partial<ServiceAccount>
  try {
    o = JSON.parse(json)
  } catch {
    throw new Error('The key file is not valid JSON. Paste the whole .json file you downloaded from Google Cloud.')
  }
  if (!o.client_email || !o.private_key || !o.private_key.includes('PRIVATE KEY')) throw new Error('This is not a service account key. It needs client_email and private_key.')
  return { client_email: o.client_email, private_key: o.private_key, token_uri: o.token_uri }
}

const b64 = (v: string | Buffer) => Buffer.from(v).toString('base64url')

async function accessToken(sa: ServiceAccount): Promise<string> {
  const hit = tokens.get(sa.client_email)
  if (hit && hit.exp > Date.now() + 60_000) return hit.token
  const uri = process.env.GOOGLE_TOKEN_URL || sa.token_uri || 'https://oauth2.googleapis.com/token'
  const now = Math.floor(Date.now() / 1000)
  const head = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claim = b64(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/spreadsheets', aud: uri, iat: now, exp: now + 3600 }))
  const sig = createSign('RSA-SHA256').update(`${head}.${claim}`).sign(sa.private_key)
  const r = await fetch(uri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claim}.${b64(sig)}` }),
    signal: AbortSignal.timeout(15_000)
  })
  const d = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string }
  if (!r.ok || !d.access_token) throw new Error(`Google sign-in failed: ${d.error_description ?? r.status}`)
  tokens.set(sa.client_email, { token: d.access_token, exp: Date.now() + (d.expires_in ?? 3600) * 1000 })
  return d.access_token
}

async function call<T = any>(sa: ServiceAccount, method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(`${SHEETS()}${path}`, {
    method,
    headers: { Authorization: `Bearer ${await accessToken(sa)}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000)
  })
  const d = (await r.json().catch(() => ({}))) as { error?: { message?: string; status?: string } }
  if (!r.ok) {
    if (r.status === 403 || r.status === 404) throw new Error(`Google Sheets refused (${r.status}). Share the sheet with ${sa.client_email} as Editor. ${d.error?.message ?? ''}`.trim())
    throw new Error(`Google Sheets error ${r.status}: ${d.error?.message ?? 'unknown'}`)
  }
  return d as T
}

/** The spreadsheet id from a full Google Sheets link, or the id itself. */
export function sheetIdFrom(v: string): string | null {
  const m = v.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/) ?? v.trim().match(/^([a-zA-Z0-9_-]{20,})$/)
  return m ? m[1] : null
}

const range = (tab: string, a1: string) => encodeURIComponent(`'${tab.replace(/'/g, "''")}'!${a1}`)
export const colName = (n: number) => {
  let s = ''
  for (let i = n; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s
  return s
}

/** Makes sure the tab exists and row 1 holds the headers. Returns the spreadsheet title. */
export async function prepareSheet(sa: ServiceAccount, id: string, tab: string, headers: string[]): Promise<string> {
  const meta = await call<{ properties: { title: string }; sheets: { properties: { title: string } }[] }>(sa, 'GET', `/v4/spreadsheets/${id}?fields=properties.title,sheets.properties.title`)
  if (!meta.sheets.some((s) => s.properties.title === tab)) await call(sa, 'POST', `/v4/spreadsheets/${id}:batchUpdate`, { requests: [{ addSheet: { properties: { title: tab, gridProperties: { frozenRowCount: 1 } } } }] })
  await call(sa, 'PUT', `/v4/spreadsheets/${id}/values/${range(tab, `A1:${colName(headers.length)}1`)}?valueInputOption=RAW`, { values: [headers] })
  return meta.properties.title
}

/** Appends one row and returns its row number. */
export async function appendRow(sa: ServiceAccount, id: string, tab: string, row: (string | number)[]): Promise<number> {
  const d = await call<{ updates?: { updatedRange?: string } }>(sa, 'POST', `/v4/spreadsheets/${id}/values/${range(tab, 'A1')}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`, { values: [row] })
  const m = d.updates?.updatedRange?.match(/![A-Z]+(\d+)/)
  return m ? Number(m[1]) : 0
}

export async function writeRow(sa: ServiceAccount, id: string, tab: string, rowNo: number, row: (string | number)[]) {
  await call(sa, 'PUT', `/v4/spreadsheets/${id}/values/${range(tab, `A${rowNo}:${colName(row.length)}${rowNo}`)}?valueInputOption=USER_ENTERED`, { values: [row] })
}

/** Reads column A (visit ids) so rows can be matched after a manual edit or a full resync. */
export async function readIds(sa: ServiceAccount, id: string, tab: string): Promise<string[]> {
  const d = await call<{ values?: string[][] }>(sa, 'GET', `/v4/spreadsheets/${id}/values/${range(tab, 'A:A')}`)
  return (d.values ?? []).map((r) => r[0] ?? '')
}
