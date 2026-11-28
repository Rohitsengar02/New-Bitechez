import type pg from 'pg'
import { createHash } from 'node:crypto'
import { one } from '../db.js'

// One owner, one restaurant account: GSTIN, PAN, FSSAI, mobile and email can't be reused for a new sign-up,
// so nobody opens a second account for another free trial or one-month pass.

const B36 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'

export const normGstin = (v: string) => (v || '').toUpperCase().replace(/[^0-9A-Z]/g, '')
export const normPan = (v: string) => (v || '').toUpperCase().replace(/[^0-9A-Z]/g, '')
export const normFssai = (v: string) => (v || '').replace(/\D/g, '')

/** GSTIN: 2-digit state, PAN, entity number, Z, and a check character (mod 36). */
export function gstinOk(v: string) {
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v)) return false
  let sum = 0
  for (let i = 0; i < 14; i++) {
    const p = B36.indexOf(v[i]) * (i % 2 ? 2 : 1)
    sum += Math.floor(p / 36) + (p % 36)
  }
  return B36[(36 - (sum % 36)) % 36] === v[14]
}

/** PAN: 5 letters (the 4th is the holder type), 4 digits, 1 letter. */
export const panOk = (v: string) => /^[A-Z]{3}[PCHFATBLJGE][A-Z]\d{4}[A-Z]$/.test(v)
export const fssaiOk = (v: string) => /^[12]\d{13}$/.test(v)

/** Same rule as the SQL function bc_email_canon: Gmail ignores dots and +tags, other domains ignore +tags. */
export function canonEmail(e: string) {
  const [local = '', domain = ''] = e.trim().toLowerCase().split('@')
  const base = local.split('+')[0]
  return ['gmail.com', 'googlemail.com'].includes(domain) ? `${base.replace(/\./g, '')}@gmail.com` : `${base}@${domain}`
}

export type Identity = { mobile: string; email: string; gstin: string; pan: string; fssai: string }

const sha = (s: string) => createHash('sha256').update(s).digest('hex')
/** One-way hashes kept when an account is deleted. */
export const identityHashes = (i: Partial<Identity>) =>
  [i.mobile && `m:${i.mobile}`, i.email && `e:${canonEmail(i.email)}`, i.gstin && `g:${normGstin(i.gstin)}`, i.pan && `p:${normPan(i.pan)}`, i.fssai && `f:${normFssai(i.fssai)}`]
    .filter((x): x is string => !!x)
    .map(sha)

export type Taken = { field: 'mobile' | 'email' | 'gstin' | 'pan' | 'fssai'; code: string; message: string }

/** The first detail that already belongs to another restaurant, or null. `exceptRestaurant` skips the owner's own. */
export async function findTaken(i: Partial<Identity>, c?: pg.PoolClient, exceptRestaurant?: string): Promise<Taken | null> {
  const not = exceptRestaurant ?? '00000000-0000-0000-0000-000000000000'
  const hit = (sql: string, v: string) => one(`${sql} LIMIT 1`, [v, not], c)
  if (i.mobile && (await hit('SELECT 1 FROM users WHERE mobile = $1 AND restaurant_id <> $2', i.mobile)))
    return { field: 'mobile', code: 'mobile_taken', message: 'An account with this mobile number already exists. Log in instead.' }
  if (i.email && (await hit("SELECT 1 FROM users WHERE email <> '' AND bc_email_canon(email) = bc_email_canon($1) AND restaurant_id <> $2", i.email)))
    return { field: 'email', code: 'email_taken', message: 'An account with this email already exists. Log in instead.' }
  const gstin = normGstin(i.gstin ?? '')
  if (gstin && (await hit("SELECT 1 FROM restaurants WHERE coalesce(business->>'gstin','') <> '' AND upper(business->>'gstin') = $1 AND id <> $2", gstin)))
    return { field: 'gstin', code: 'gstin_taken', message: 'This GSTIN already has a BiteChez account. Log in to it, or contact BiteChez support.' }
  const pan = normPan(i.pan ?? '')
  if (pan && (await hit("SELECT 1 FROM restaurants WHERE ((coalesce(business->>'pan','') <> '' AND upper(business->>'pan') = $1) OR (coalesce(business->>'gstin','') <> '' AND substr(upper(business->>'gstin'), 3, 10) = $1)) AND id <> $2", pan)))
    return { field: 'pan', code: 'pan_taken', message: 'This PAN already has a BiteChez account. Log in to it, or contact BiteChez support.' }
  const fssai = normFssai(i.fssai ?? '')
  if (fssai && (await hit("SELECT 1 FROM restaurants WHERE coalesce(business->>'fssai','') <> '' AND business->>'fssai' = $1 AND id <> $2", fssai)))
    return { field: 'fssai', code: 'fssai_taken', message: 'This FSSAI number already has a BiteChez account. Log in to it, or contact BiteChez support.' }
  return null
}

/** True when any of these details belonged to an account that was deleted. */
export async function wasDeleted(i: Partial<Identity>, c?: pg.PoolClient) {
  const h = identityHashes(i)
  return h.length ? !!(await one('SELECT 1 FROM deleted_accounts WHERE ids_sha && $1::text[] LIMIT 1', [h], c)) : false
}
