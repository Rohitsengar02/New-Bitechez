import { scrypt, randomBytes, timingSafeEqual, createHash, createHmac, randomInt } from 'node:crypto'
import { promisify } from 'node:util'
import { config } from '../config.js'

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>
const PARAMS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }

/** scrypt with a per-password salt and the app secret as pepper. Format: scrypt$N$salt$hash */
export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16)
  const key = await scryptAsync(pw + config.appSecret, salt, 32, PARAMS)
  return `scrypt$${PARAMS.N}$${salt.toString('base64')}$${key.toString('base64')}`
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [algo, n, s, h] = stored.split('$')
  if (algo !== 'scrypt' || !s || !h) return false
  const key = await scryptAsync(pw + config.appSecret, Buffer.from(s, 'base64'), 32, { ...PARAMS, N: Number(n) })
  const want = Buffer.from(h, 'base64')
  return want.length === key.length && timingSafeEqual(want, key)
}

export const newToken = () => randomBytes(32).toString('base64url')
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')
export const hmac = (secret: string, body: string | Buffer) => createHmac('sha256', secret).update(body).digest('hex')
export const otpCode = () => String(randomInt(100000, 1000000))

export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

/** Indian mobile number: last 10 digits starting 6-9. */
export function normMobile(v: string): string | null {
  const d = String(v ?? '').replace(/\D/g, '').slice(-10)
  return /^[6-9]\d{9}$/.test(d) ? d : null
}
