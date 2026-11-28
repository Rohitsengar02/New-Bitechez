import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { q, one, tx } from '../db.js'
import { redis, keys, allow } from '../redis.js'
import { config } from '../config.js'
import { parse, bad, tooMany, conflict, unauthorized, forbidden, HttpError } from '../lib/http.js'
import { hashPassword, verifyPassword, normMobile, otpCode, newToken } from '../lib/security.js'
import { createSession, endSession, endAllSessions, requireUser, tokenOf } from '../lib/auth.js'
import { settings, planById, audit } from '../lib/platform.js'
import { getWa, enqueueWa, PLATFORM } from '../lib/wa.js'
import { bootstrap } from './me.js'
import { findTaken, wasDeleted, normGstin, normPan, normFssai, gstinOk, panOk, fssaiOk } from '../lib/identity.js'
import { assertCanSignIn, assertNotLocked, failedLogin, okLogin, loginEvent } from './control.js'

const Purpose = z.enum(['signup', 'login', 'reset'])

async function findUserByLogin(id: string) {
  const t = id.trim().toLowerCase()
  if (t.includes('@')) return one('SELECT * FROM users WHERE lower(email) = $1', [t])
  const m = normMobile(t)
  return m ? one('SELECT * FROM users WHERE mobile = $1', [m]) : undefined
}

/** Sends a 6-digit code on WhatsApp from the BiteChez number. */
async function sendOtp(req: FastifyRequest, purpose: z.infer<typeof Purpose>, mobile: string) {
  if (!(await allow(`otp:m:${mobile}`, 5, 3600)) || !(await allow(`otp:ip:${req.ip}`, 30, 3600))) throw tooMany()
  const code = otpCode()
  await redis.set(keys.otp(purpose, mobile), JSON.stringify({ code, tries: 0 }), 'EX', 600)
  const wa = await getWa(PLATFORM)
  if (wa?.status === 'ready') {
    await enqueueWa({ owner: PLATFORM, restaurantId: null, to: mobile, body: `${code} is your BiteChez code. It expires in 10 minutes. Do not share it with anyone.`, kind: 'otp' })
    return { sent: 'whatsapp' as const }
  }
  if (config.otpDevEcho) return { sent: 'dev' as const, devCode: code }
  await redis.del(keys.otp(purpose, mobile))
  throw new HttpError(503, 'otp_unavailable', 'Login codes are not available right now. Please use your password, or contact BiteChez support.')
}

async function verifyOtp(purpose: string, mobile: string, code: string) {
  const k = keys.otp(purpose, mobile)
  const raw = await redis.get(k)
  if (!raw) throw bad('This code has expired. Ask for a new one.', 'otp_expired')
  const v = JSON.parse(raw) as { code: string; tries: number }
  if (v.tries >= 5) {
    await redis.del(k)
    throw tooMany('Too many wrong codes. Ask for a new one.')
  }
  if (v.code !== code) {
    await redis.set(k, JSON.stringify({ ...v, tries: v.tries + 1 }), 'KEEPTTL')
    throw bad('That code is not right', 'otp_wrong')
  }
  await redis.del(k)
  const token = newToken()
  await redis.set(keys.otpToken(token), JSON.stringify({ purpose, mobile }), 'EX', 900)
  return token
}

async function useOtpToken(token: string | undefined, purpose: string): Promise<string | null> {
  if (!token) return null
  const raw = await redis.get(keys.otpToken(token))
  if (!raw) throw bad('Your verification expired. Please verify your mobile again.', 'otp_token_expired')
  const v = JSON.parse(raw) as { purpose: string; mobile: string }
  if (v.purpose !== purpose) throw bad('Verification does not match', 'otp_token_mismatch')
  await redis.del(keys.otpToken(token))
  return v.mobile
}

const passwordRule = z.string().min(8, 'at least 8 characters').max(200).refine((v) => /[a-z]/i.test(v) && /\d/.test(v), 'use letters and numbers')

const RegisterBody = z.object({
  owner: z.object({ name: z.string().trim().min(2).max(80), mobile: z.string(), email: z.string().trim().toLowerCase().email().max(160) }),
  password: passwordRule,
  otpToken: z.string().optional(),
  restaurant: z.object({
    name: z.string().trim().min(2).max(120),
    type: z.string().max(40).default('Casual dining'),
    cuisines: z.array(z.string().max(40)).max(20).default([]),
    seats: z.coerce.number().int().min(0).max(5000).default(0),
    address: z.string().max(300).default(''),
    city: z.string().max(80).default(''),
    state: z.string().max(80).default(''),
    pincode: z.string().max(10).default('')
  }),
  business: z.object({
    gstRegistered: z.boolean().default(false), gstin: z.string().max(20).default(''), gstScheme: z.string().max(20).default('Regular'),
    fssai: z.string().max(20).default(''), pan: z.string().max(12).default(''), legalName: z.string().max(160).default(''), pricesIncludeTax: z.boolean().default(false)
  }).default({ gstRegistered: false, gstin: '', gstScheme: 'Regular', fssai: '', pan: '', legalName: '', pricesIncludeTax: false }),
  setup: z.object({
    services: z.array(z.string().max(40)).max(20).default([]), aggregators: z.array(z.string().max(40)).max(10).default([]),
    tables: z.coerce.number().int().min(0).max(500).default(0), outlets: z.coerce.number().int().min(1).max(100).default(1),
    billPrinter: z.boolean().default(false), kotPrinter: z.boolean().default(false)
  }).default({ services: [], aggregators: [], tables: 0, outlets: 1, billPrinter: false, kotPrinter: false }),
  plan: z.string().max(40).default('growth'),
  billing: z.enum(['monthly', 'yearly']).optional(), // ignored: every plan is sold yearly (12+ months)
  marketing: z.boolean().default(false)
})

export default async function authRoutes(app: FastifyInstance) {
  app.post('/api/auth/otp/send', async (req) => {
    const b = parse(z.object({ mobile: z.string(), purpose: Purpose }), req.body)
    const mobile = normMobile(b.mobile)
    if (!mobile) throw bad('Enter a valid 10-digit mobile number', 'bad_mobile')
    const exists = await one('SELECT 1 FROM users WHERE mobile = $1', [mobile])
    if (b.purpose === 'signup' && exists) throw conflict('An account with this mobile number already exists. Log in instead.', 'mobile_taken')
    if (b.purpose !== 'signup' && !exists) throw bad('No account uses this number', 'no_account')
    return sendOtp(req, b.purpose, mobile)
  })

  app.post('/api/auth/otp/verify', async (req) => {
    const b = parse(z.object({ mobile: z.string(), purpose: Purpose, code: z.string().regex(/^\d{6}$/, 'enter the 6-digit code') }), req.body)
    const mobile = normMobile(b.mobile)
    if (!mobile) throw bad('Enter a valid 10-digit mobile number', 'bad_mobile')
    return { otpToken: await verifyOtp(b.purpose, mobile, b.code) }
  })

  /** Tells sign-up early when a detail already has an account, so the owner can fix it on that step. */
  app.post('/api/auth/check', async (req) => {
    if (!(await allow(`regchk:ip:${req.ip}`, 60, 3600))) throw tooMany()
    const b = parse(z.object({ email: z.string().trim().toLowerCase().email().max(160).optional(), gstin: z.string().max(20).optional(), pan: z.string().max(12).optional(), fssai: z.string().max(20).optional() }), req.body)
    const t = await findTaken(b)
    return t ? { ok: false, field: t.field, code: t.code, message: t.message } : { ok: true }
  })

  /** Whether sign-up can verify mobiles right now (the BiteChez WhatsApp number is linked). */
  app.get('/api/auth/otp/available', async () => ({ available: (await getWa(PLATFORM))?.status === 'ready' || config.otpDevEcho }))

  app.post('/api/auth/register', async (req, reply) => {
    if (!(await allow(`reg:ip:${req.ip}`, 10, 3600))) throw tooMany()
    const s = await settings()
    if (!s.signupEnabled) throw forbidden('New sign-ups are paused. Please contact BiteChez.', 'signup_closed')
    const b = parse(RegisterBody, req.body)
    const mobile = normMobile(b.owner.mobile)
    if (!mobile) throw bad('Enter a valid 10-digit mobile number', 'bad_mobile')
    // Business details: real formats (GSTIN check digit, PAN shape, FSSAI 14 digits) and never used by another restaurant.
    const gstin = b.business.gstRegistered ? normGstin(b.business.gstin) : ''
    const pan = normPan(b.business.pan) || (gstin ? gstin.slice(2, 12) : '')
    const fssai = normFssai(b.business.fssai)
    if (b.business.gstRegistered && !gstinOk(gstin)) throw bad('This GSTIN is not valid. Check it against your GST certificate.', 'bad_gstin')
    if (!panOk(pan)) throw bad('Enter a valid PAN, like ABCDE1234F.', 'bad_pan')
    if (gstin && gstin.slice(2, 12) !== pan) throw bad('The PAN does not match the PAN inside your GSTIN.', 'pan_mismatch')
    if (!fssaiOk(fssai)) throw bad('Enter your 14-digit FSSAI licence or registration number.', 'bad_fssai')
    const ids = { mobile, email: b.owner.email, gstin, pan, fssai }
    const taken = await findTaken(ids)
    if (taken) throw conflict(taken.message, taken.code)
    const verified = await useOtpToken(b.otpToken, 'signup')
    if (verified && verified !== mobile) throw bad('The verified number does not match', 'otp_token_mismatch')
    const otpReady = (await getWa(PLATFORM))?.status === 'ready'
    if (otpReady && !verified) throw bad('Please verify your mobile number first', 'mobile_unverified')
    const plan = (await planById(b.plan.toLowerCase())) ?? (await planById(s.defaultPlan))
    if (!plan || plan.archived) throw bad('That plan is not available', 'bad_plan')
    const outletCount = Math.max(1, Math.min(b.setup.outlets, plan.limits.outlets ?? b.setup.outlets))
    const passwordHash = await hashPassword(b.password)

    const out = await tx(async (c) => {
      // Checked again inside the transaction, under a lock, so two sign-ups at once can't both get through.
      await q("SELECT pg_advisory_xact_lock(hashtext('bitechez-signup'))", [], c)
      const again = await findTaken(ids, c)
      if (again) throw conflict(again.message, again.code)
      // Details of a deleted account: the account opens, but with no free trial and no one-month pass.
      const repeat = await wasDeleted(ids, c)
      const r = await one<{ id: string }>(
        `INSERT INTO restaurants (name, type, cuisines, seats, address, city, state, pincode, business, setup, status, plan_id, billing_cycle, trial_ends_at, marketing, repeat_signup)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'trial',$11,$12, now() + ($13 || ' days')::interval, $14, $15) RETURNING id`,
        [b.restaurant.name, b.restaurant.type, b.restaurant.cuisines, b.restaurant.seats, b.restaurant.address, b.restaurant.city, b.restaurant.state, b.restaurant.pincode,
          JSON.stringify({ ...b.business, gstin, pan, fssai }), JSON.stringify({ ...b.setup, outlets: outletCount }), plan.id, 'yearly', repeat ? '-1' : String(s.trialDays), b.marketing, repeat],
        c
      )
      for (let i = 0; i < outletCount; i++)
        await q('INSERT INTO outlets (restaurant_id, name, area) VALUES ($1,$2,$3)', [r!.id, b.restaurant.name, i === 0 ? b.restaurant.city : `Outlet ${i + 1}`], c)
      const u = await one<{ id: string }>(
        "INSERT INTO users (restaurant_id, name, email, mobile, password_hash, role, mobile_verified) VALUES ($1,$2,$3,$4,$5,'owner',$6) RETURNING id",
        [r!.id, b.owner.name, b.owner.email, mobile, passwordHash, !!verified],
        c
      )
      await audit(c, { actorType: 'user', actorId: u!.id, actorName: b.owner.name, restaurantId: r!.id, action: 'restaurant.signup', target: b.restaurant.name, detail: { plan: plan.id, outlets: outletCount, repeat }, ip: req.ip })
      return { userId: u!.id }
    })
    const sess = await createSession('user', out.userId, req)
    reply.code(201)
    return { token: sess.token, expiresAt: sess.expiresAt, ...(await bootstrap(out.userId)) }
  })

  app.post('/api/auth/login', async (req) => {
    const b = parse(z.object({ id: z.string().min(3).max(160), password: z.string().min(1).max(200) }), req.body)
    const key = b.id.trim().toLowerCase()
    if (!(await allow(`login:id:${key}`, 10, 900)) || !(await allow(`login:ip:${req.ip}`, 50, 900))) throw tooMany()
    const u = await findUserByLogin(b.id)
    if (!u) {
      await loginEvent({ kind: 'user', who: key, ok: false, reason: 'no account', req })
      throw new HttpError(404, 'no_account', 'No account found with that email or mobile')
    }
    await assertNotLocked(u as { id: string; locked_until?: Date | null })
    if (!(await verifyPassword(b.password, u.password_hash))) {
      await failedLogin(u.id)
      await loginEvent({ kind: 'user', who: key, subjectId: u.id, restaurantId: u.restaurant_id, ok: false, reason: 'wrong password', req })
      throw unauthorized('Wrong password')
    }
    if (u.status !== 'active') throw forbidden('This login has been disabled. Contact BiteChez support.', 'user_disabled')
    if (u.must_reset_password) throw forbidden('For your security, set a new password before signing in. Use “Forgot password” to get a code on WhatsApp.', 'must_reset')
    await assertCanSignIn(u.restaurant_id)
    await okLogin(u.id)
    await loginEvent({ kind: 'user', who: key, subjectId: u.id, restaurantId: u.restaurant_id, ok: true, req })
    await q('UPDATE users SET last_login_at = now() WHERE id = $1', [u.id])
    const sess = await createSession('user', u.id, req)
    return { token: sess.token, expiresAt: sess.expiresAt, ...(await bootstrap(u.id)) }
  })

  app.post('/api/auth/login-otp', async (req) => {
    const b = parse(z.object({ otpToken: z.string() }), req.body)
    const mobile = await useOtpToken(b.otpToken, 'login')
    const u = await one('SELECT * FROM users WHERE mobile = $1', [mobile])
    if (!u) throw new HttpError(404, 'no_account', 'No account uses this number')
    if (u.status !== 'active') throw forbidden('This login has been disabled. Contact BiteChez support.', 'user_disabled')
    if (u.must_reset_password) throw forbidden('For your security, set a new password before signing in. Use “Forgot password” to get a code on WhatsApp.', 'must_reset')
    await assertCanSignIn(u.restaurant_id)
    await okLogin(u.id)
    await loginEvent({ kind: 'user', who: mobile ?? '', subjectId: u.id, restaurantId: u.restaurant_id, ok: true, reason: 'otp', req })
    await q('UPDATE users SET last_login_at = now(), mobile_verified = true WHERE id = $1', [u.id])
    const sess = await createSession('user', u.id, req)
    return { token: sess.token, expiresAt: sess.expiresAt, ...(await bootstrap(u.id)) }
  })

  app.post('/api/auth/reset', async (req) => {
    const b = parse(z.object({ otpToken: z.string(), password: passwordRule }), req.body)
    const mobile = await useOtpToken(b.otpToken, 'reset')
    const u = await one<{ id: string; restaurant_id: string; name: string }>('SELECT id, restaurant_id, name FROM users WHERE mobile = $1', [mobile])
    if (!u) throw new HttpError(404, 'no_account', 'No account uses this number')
    await q('UPDATE users SET password_hash = $2, mobile_verified = true, must_reset_password = false, locked_until = NULL, failed_logins = 0 WHERE id = $1', [u.id, await hashPassword(b.password)])
    await endAllSessions(u.id)
    await audit(null, { actorType: 'user', actorId: u.id, actorName: u.name, restaurantId: u.restaurant_id, action: 'user.password_reset', ip: req.ip })
    return { ok: true }
  })

  app.post('/api/auth/change-password', async (req) => {
    const user = await requireUser(req)
    const b = parse(z.object({ current: z.string(), password: passwordRule }), req.body)
    const u = await one<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [user.id])
    if (!u || !(await verifyPassword(b.current, u.password_hash))) throw unauthorized('Current password is wrong')
    await q('UPDATE users SET password_hash = $2, must_reset_password = false WHERE id = $1', [user.id, await hashPassword(b.password)])
    return { ok: true }
  })

  app.post('/api/auth/logout', async (req) => {
    const t = tokenOf(req)
    if (t) await endSession(t)
    return { ok: true }
  })
}
