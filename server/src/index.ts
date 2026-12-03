import Fastify from 'fastify'
import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import fastifyStatic from '@fastify/static'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { config } from './config.js'
import { pool, migrate, q, one } from './db.js'
import { redis, allow } from './redis.js'
import { sendError } from './lib/http.js'
import { hashPassword } from './lib/security.js'
import { startWaWorker, stopWaWorker } from './lib/wa.js'
import publicRoutes from './routes/public.js'
import authRoutes from './routes/auth.js'
import meRoutes from './routes/me.js'
import syncRoutes from './routes/sync.js'
import waRoutes from './routes/wa.js'
import waFlowRoutes from './routes/waflows.js'
import { startFlowJobs, stopFlowJobs } from './lib/flows.js'
import billingRoutes from './routes/billing.js'
import adminRoutes from './routes/admin.js'
import mediaRoutes from './routes/media.js'
import payRoutes from './routes/pay.js'
import gameRoutes from './routes/games.js'
import loyaltyRoutes from './routes/loyalty.js'
import storeRoutes from './routes/store.js'
import channelRoutes from './routes/channels.js'
import controlRoutes, { guard } from './routes/control.js'
import fileRoutes from './routes/files.js'
import releaseRoutes from './routes/releases.js'
import subsRoutes, { subscriptionJobs } from './routes/subs.js'
import supportRoutes from './routes/support.js'
import fieldRoutes from './routes/field.js'
import { seedFieldAdmin, startFieldJobs, stopFieldJobs } from './lib/field.js'
import siteRoutes, { startSiteJobs, stopSiteJobs } from './routes/sites.js'
import { siteForHost, siteBySlug, siteBundle, renderSiteHtml, siteCsp, inlineScriptHashes, isAppHost, mainDomain, sitePage, sitePages } from './lib/sites.js'
import { initR2, setCors } from './lib/r2.js'
import { stopLive } from './lib/live.js'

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
      // Same-origin requests, the desktop app (file:// sends "null"), the Android app and listed origins are allowed.
      if (!origin || origin === 'null' || origin === 'https://localhost' || origin === 'capacitor://localhost' || config.corsOrigins.includes(origin) || (!config.production && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))) cb(null, true)
      else cb(null, false)
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Guest-Phone', 'X-Guest-Token'],
    maxAge: 86400
  })

  app.setErrorHandler((e, _req, reply) => sendError(reply, e))

  // A ceiling for every API call per IP, on top of the tighter limits on login, OTP, QR and payments.
  // Counters behind one shared restaurant connection stay well under it.
  app.addHook('onRequest', async (req, reply) => {
    if (!req.url.startsWith('/api/') || req.url.startsWith('/api/health') || req.url.startsWith('/api/media/')) return
    if (!(await allow(`api:ip:${req.ip}`, 900, 60))) return reply.code(429).header('Retry-After', '60').send({ error: 'rate_limited', message: 'Too many requests. Please wait a minute.' })
  })
  app.addHook('onSend', async (req, reply, payload) => {
    // API answers carry personal and business data: never cache them in shared caches.
    if (req.url.startsWith('/api/') && !req.url.startsWith('/api/media/') && !req.url.startsWith('/api/public/') && !reply.hasHeader('Cache-Control')) reply.header('Cache-Control', 'no-store')
    return payload
  })

  // Blocked IPs, the kill switch and maintenance, before any route runs.
  app.addHook('onRequest', guard)

  await app.register(publicRoutes)
  await app.register(authRoutes)
  await app.register(meRoutes)
  await app.register(syncRoutes)
  await app.register(waRoutes)
  await app.register(waFlowRoutes)
  await app.register(billingRoutes)
  await app.register(adminRoutes)
  await app.register(mediaRoutes)
  await app.register(payRoutes)
  await app.register(gameRoutes)
  await app.register(loyaltyRoutes)
  await app.register(storeRoutes)
  await app.register(channelRoutes)
  await app.register(controlRoutes)
  await app.register(fileRoutes)
  await app.register(releaseRoutes)
  await app.register(subsRoutes)
  await app.register(supportRoutes)
  await app.register(siteRoutes)
  await app.register(fieldRoutes)

  // The built web app (landing page, POS, guest QR, admin) on the same domain.
  const web = config.webDir ? resolve(config.webDir) : ''
  if (web && existsSync(web)) {
    // Hashed files under /assets never change, so browsers keep them a year. index.html is always re-checked,
    // so a new deploy reaches every counter on its next load.
    const cache = (res: unknown, path: string) => (res as { header(k: string, v: string): void }).header('Cache-Control', /[\/]assets[\/]/.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache')
    // BiteChez Field (the sales team's visit app) at field.<domain>. Its /api calls go to this same server.
    const fieldWeb = config.fieldWebDir ? resolve(config.fieldWebDir) : ''
    if (fieldWeb && existsSync(resolve(fieldWeb, 'index.html'))) {
      const fieldCsp = [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob: https:",
        "font-src 'self' data:",
        "connect-src 'self'",
        "manifest-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "frame-ancestors 'none'",
        'upgrade-insecure-requests'
      ].join('; ')
      app.addHook('onRequest', async (req, reply) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') return
        if (req.hostname.toLowerCase().replace(/:\d+$/, '') !== `field.${mainDomain()}`) return
        const raw = req.url.split('?')[0]
        if (raw.startsWith('/api/')) return
        let path = raw
        try {
          path = decodeURIComponent(raw)
        } catch {
          /* keep it as sent */
        }
        reply.header('Content-Security-Policy', fieldCsp).header('Permissions-Policy', 'geolocation=(self), camera=(), microphone=()')
        if (path === '/robots.txt') return reply.type('text/plain').send('User-agent: *\nDisallow: /\n')
        const rel = path.replace(/^\/+/, '')
        const file = rel && !rel.includes('..') ? resolve(fieldWeb, rel) : ''
        if (file && file.startsWith(fieldWeb + '/') && existsSync(file) && statSync(file).isFile()) {
          return reply.header('Cache-Control', rel.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache').sendFile(rel, fieldWeb)
        }
        return reply.header('Cache-Control', 'no-cache').sendFile('index.html', fieldWeb)
      })
    }
    // Restaurant websites: <slug>.bitechez.com, a restaurant's own domain, or bitechez.com/s/<slug> (preview link).
    // Their pages come from site.html with the restaurant's title, social preview and data already inside.
    app.addHook('onRequest', async (req, reply) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return
      const path = req.url.split('?')[0]
      if (path.startsWith('/api/') || path.startsWith('/assets/')) return
      const appHost = isAppHost(req.hostname)
      const pm = appHost ? path.match(/^\/s\/([a-z0-9-]{3,40})(\/[a-z]*)?\/?$/) : null
      const preview = pm?.[1]
      if (appHost && !preview) return
      const hs = preview ? await siteBySlug(preview) : await siteForHost(req.hostname)
      if (!hs) {
        if (/\.[a-z0-9]{2,5}$/i.test(path)) return
        return reply.code(404).header('Cache-Control', 'no-store').type('text/html').send(notConnected(req.hostname))
      }
      if (!preview && req.hostname.startsWith('www.') && hs.canonical.startsWith('https://') && !hs.canonical.includes('://www.')) return reply.redirect(`${hs.canonical}${req.url}`, 301)
      if (path === '/robots.txt') return reply.type('text/plain').send(`User-agent: *\nAllow: /\nSitemap: ${hs.canonical}/sitemap.xml\n`)
      if (path === '/sitemap.xml') {
        const sb = await siteBundle(hs.restaurantId)
        const urls = (sb ? sitePages(sb.config) : ['']).map((p) => `<url><loc>${hs.canonical}/${p}</loc><changefreq>${p === 'menu' || p === '' ? 'daily' : 'weekly'}</changefreq></url>`).join('')
        return reply.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>\n`)
      }
      if (/\.[a-z0-9]{2,5}$/i.test(path) && path !== '/index.html') return
      const page = sitePage(preview ? (pm?.[2] ?? '') : path === '/index.html' ? '' : path)
      const canonical = preview ? `${config.publicUrl}/s/${hs.slug}` : hs.canonical
      const b = await siteBundle(hs.restaurantId)
      if (page === null || (b && !sitePages(b.config).includes(page))) return reply.redirect(preview ? `/s/${hs.slug}` : '/', 302)
      const html = renderSiteHtml(b ? { ...b, canonical } : null, canonical, page)
      if (!html) return
      return reply.header('Content-Security-Policy', siteCsp()).header('Cache-Control', 'no-cache').type('text/html').send(html)
    })
    await app.register(fastifyStatic, { root: web, cacheControl: false, setHeaders: cache, redirect: true })
    // Content Security Policy for the web app. Inline scripts in index.html (the preloader) are allowed by hash only.
    const html = existsSync(resolve(web, 'index.html')) ? readFileSync(resolve(web, 'index.html'), 'utf8') : ''
    const hashes = inlineScriptHashes(html)
    const csp = [
      "default-src 'self'",
      `script-src 'self' ${hashes.join(' ')} https://*.cashfree.com https://*.razorpay.com`,
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data: https://fonts.gstatic.com https://*.razorpay.com https://*.cashfree.com",
      "connect-src 'self' https://*.cashfree.com https://*.razorpay.com https://qr.cyberlim.com https://*.r2.cloudflarestorage.com",
      "media-src 'self' blob: https:",
      'frame-src https://*.cashfree.com https://*.razorpay.com',
      "worker-src 'self' blob:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self' https://*.cashfree.com https://*.razorpay.com",
      "frame-ancestors 'none'",
      'upgrade-insecure-requests'
    ].join('; ')
    app.addHook('onSend', async (req, reply, payload) => {
      if (!req.url.startsWith('/api/') && !reply.hasHeader('Content-Security-Policy')) {
        reply.header('Content-Security-Policy', config.production ? csp : csp.replace('; upgrade-insecure-requests', ''))
        reply.header('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=(self "https://*.cashfree.com" "https://*.razorpay.com")')
      }
      return payload
    })
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/')) return reply.code(404).send({ error: 'not_found', message: 'No such API route' })
      if ((req.method !== 'GET' && req.method !== 'HEAD') || req.url.startsWith('/assets/')) return reply.code(404).send({ error: 'not_found', message: 'Not found' })
      // The app routes with #/, so any other path is a missing page: answer 404 (no soft-404s for Google) but still show the app.
      const path = req.url.split('?')[0]
      if (path !== '/' && path !== '/index.html') reply.code(404).header('X-Robots-Tag', 'noindex')
      return reply.header('Cache-Control', 'no-cache').sendFile('index.html')
    })
  } else {
    app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: 'not_found', message: 'No such API route' }))
  }
  return app
}

const notConnected = (host: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Website coming soon</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,sans-serif;background:#fbfaf5;color:#14231a;text-align:center;padding:24px}h1{font-size:22px;margin:0 0 8px}p{color:#5b6b60;margin:0;max-width:420px;line-height:1.5}</style></head><body><main><h1>This website is almost ready</h1><p>${host.replace(/[^a-z0-9.-]/gi, '')} is being connected. If you own it, finish the setup in BiteChez under More tools &rsaquo; Website.</p></main></body></html>`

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
  await subscriptionJobs().catch((e) => console.error('[subs]', e.message))
}

async function main() {
  await migrate()
  await seedAdmin()
  await seedFieldAdmin().catch((e) => console.error('[field] admin seed', e.message))
  const r2 = await initR2().catch((e) => { console.error('[r2]', e.message); return null })
  if (r2) void setCors(r2, ['*']).catch((e) => console.warn('[r2] CORS not set:', e.message))
  // If Cloudflare could not be reached at boot, keep trying so uploads come back without a restart.
  const r2Retry = r2 || !process.env.R2_ACCESS_KEY_ID ? null : setInterval(() => void initR2().then((c) => { if (c) { clearInterval(r2Retry!); void setCors(c, ['*']).catch(() => {}) } }).catch(() => {}), 300_000)
  const app = await buildApp()
  await app.listen({ port: config.port, host: config.host })
  console.log(`[api] BiteChez API listening on ${config.port}`)
  startWaWorker()
  startFlowJobs()
  startSiteJobs()
  startFieldJobs()
  void housekeeping().catch(() => {})
  const hk = setInterval(() => void housekeeping().catch((e) => console.error('[hk]', e.message)), 3600_000)

  const shutdown = async (sig: string) => {
    console.log(`[api] ${sig}: shutting down`)
    clearInterval(hk)
    stopWaWorker()
    stopFlowJobs()
    stopSiteJobs()
    stopFieldJobs()
    await stopLive()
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
