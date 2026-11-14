import Fastify from 'fastify'
import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import fastifyStatic from '@fastify/static'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { config } from './config.js'
import { pool, migrate, q, one } from './db.js'
import { redis } from './redis.js'
import { sendError } from './lib/http.js'
import { hashPassword } from './lib/security.js'
import { startWaWorker, stopWaWorker } from './lib/wa.js'
import publicRoutes from './routes/public.js'
import authRoutes from './routes/auth.js'
import meRoutes from './routes/me.js'
import syncRoutes from './routes/sync.js'
import waRoutes from './routes/wa.js'
import billingRoutes from './routes/billing.js'
import adminRoutes from './routes/admin.js'
import mediaRoutes from './routes/media.js'
import payRoutes from './routes/pay.js'

export async function buildApp() {
  const app = Fastify({
    logger: { level: config.production ? 'info' : 'warn', redact: ['req.headers.authorization'] },
    trustProxy: true,
    bodyLimit: 2 * 1024 * 1024
  })

  // Keep the raw body: webhooks from OpenWA and Cashfree are signed over the exact bytes.
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    ;(req as unknown as { rawBody: string }).rawBody = body as string
    try {
      done(null, body ? JSON.parse(body as string) : {})
    } catch {
      done(Object.assign(new Error('Invalid JSON'), { statusCode: 400 }), undefined)
    }
  })

  await app.register(helmet, { contentSecurityPolicy: false, crossOriginEmbedderPolicy: false, crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }, crossOriginResourcePolicy: { policy: 'cross-origin' } })
  await app.register(cors, {
    origin: (origin, cb) => {
      // Same-origin requests, the desktop app (file:// sends "null") and listed origins are allowed.
      if (!origin || origin === 'null' || config.corsOrigins.includes(origin) || (!config.production && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))) cb(null, true)
      else cb(null, false)
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 86400
  })

  app.setErrorHandler((e, _req, reply) => sendError(reply, e))

  await app.register(publicRoutes)
  await app.register(authRoutes)
  await app.register(meRoutes)
  await app.register(syncRoutes)
  await app.register(waRoutes)
  await app.register(billingRoutes)
  await app.register(adminRoutes)
  await app.register(mediaRoutes)
  await app.register(payRoutes)

  // The built web app (landing page, POS, guest QR, admin) on the same domain.
  const web = config.webDir ? resolve(config.webDir) : ''
  if (web && existsSync(web)) {
    // Hashed files under /assets never change, so browsers keep them a year. index.html is always re-checked,
    // so a new deploy reaches every counter on its next load.
    const cache = (res: unknown, path: string) => (res as { header(k: string, v: string): void }).header('Cache-Control', /[\/]assets[\/]/.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache')
    await app.register(fastifyStatic, { root: web, cacheControl: false, setHeaders: cache })
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/')) return reply.code(404).send({ error: 'not_found', message: 'No such API route' })
      if ((req.method !== 'GET' && req.method !== 'HEAD') || req.url.startsWith('/assets/')) return reply.code(404).send({ error: 'not_found', message: 'Not found' })
      return reply.header('Cache-Control', 'no-cache').sendFile('index.html')
    })
  } else {
    app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: 'not_found', message: 'No such API route' }))
  }
  return app
}

/** First boot: create the owner admin from ADMIN_EMAIL / ADMIN_PASSWORD. */
async function seedAdmin() {
  const n = (await one<{ n: number }>('SELECT count(*)::int AS n FROM admins'))!.n
  if (n > 0) return
  if (!config.adminEmail || !config.adminPassword) {
    console.warn('[admin] No admin exists. Set ADMIN_EMAIL and ADMIN_PASSWORD and restart to create one.')
    return
  }
  if (config.adminPassword.length < 10) throw new Error('ADMIN_PASSWORD must be at least 10 characters')
  await q("INSERT INTO admins (name, email, password_hash, role) VALUES ('Owner', $1, $2, 'owner')", [config.adminEmail.toLowerCase(), await hashPassword(config.adminPassword)])
  console.log(`[admin] Created owner admin ${config.adminEmail}`)
}

/** Hourly housekeeping: flag lapsed plans and clear expired sessions. */
async function housekeeping() {
  await q("UPDATE restaurants SET status = 'past_due', updated_at = now() WHERE status = 'active' AND current_period_end IS NOT NULL AND current_period_end < now()")
  await q('DELETE FROM sessions WHERE expires_at < now()')
}

async function main() {
  await migrate()
  await seedAdmin()
  const app = await buildApp()
  await app.listen({ port: config.port, host: config.host })
  console.log(`[api] BiteChez API listening on ${config.port}`)
  startWaWorker()
  void housekeeping().catch(() => {})
  const hk = setInterval(() => void housekeeping().catch((e) => console.error('[hk]', e.message)), 3600_000)

  const shutdown = async (sig: string) => {
    console.log(`[api] ${sig}: shutting down`)
    clearInterval(hk)
    stopWaWorker()
    await app.close().catch(() => {})
    await pool.end().catch(() => {})
    redis.disconnect()
    process.exit(0)
  }
  process.on('SIGTERM', () => void shutdown('SIGTERM'))
  process.on('SIGINT', () => void shutdown('SIGINT'))
}

if (process.argv[1] && resolve(process.argv[1]).replace(/\.ts$/, '.js').endsWith('index.js')) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
