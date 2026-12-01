import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { q, one } from '../db.js'
import { allow } from '../redis.js'
import { parse, bad, notFound, tooMany } from '../lib/http.js'
import { requireUser } from '../lib/auth.js'
import { assertRestaurantActive } from '../lib/platform.js'
import { fetchRemoteImage, RemoteImageError } from '../lib/remoteImage.js'

// Menu photos. The app shrinks each photo before upload (about 800 px, WebP or JPEG), so they stay small.

const MAX_BYTES = 1_500_000
const MAX_PER_RESTAURANT = 3000

/** Checks the file really is the image type it claims, by its first bytes. */
function sniff(buf: Buffer): string | null {
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg'
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  return null
}

export default async function mediaRoutes(app: FastifyInstance) {
  app.post('/api/media', { bodyLimit: 3 * 1024 * 1024 }, async (req) => {
    const user = await requireUser(req)
    await assertRestaurantActive(user.restaurantId)
    if (!(await allow(`media:${user.restaurantId}`, 120, 3600))) throw tooMany('Too many photos uploaded in the last hour. Try again later.')
    const b = parse(z.object({ data: z.string().min(10).max(2_100_000) }), req.body)
    const buf = Buffer.from(b.data.replace(/^data:[^,]*,/, ''), 'base64')
    if (buf.length > MAX_BYTES) throw bad('This photo is too large. Use one under 1.5 MB.')
    const mime = sniff(buf)
    if (!mime) throw bad('Upload a JPG, PNG or WebP photo.')
    const n = await one<{ n: number }>('SELECT count(*)::int AS n FROM media WHERE restaurant_id = $1', [user.restaurantId])
    if ((n?.n ?? 0) >= MAX_PER_RESTAURANT) throw bad('Photo limit reached for this restaurant.')
    const row = await one<{ id: string }>('INSERT INTO media (restaurant_id, mime, bytes, data, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING id', [user.restaurantId, mime, buf.length, buf, user.id])
    return { id: row!.id, url: `/api/media/${row!.id}` }
  })

  // Menu import: fetches a dish photo from a link in the imported file and hands the bytes back, so the app
  // can shrink it and save it to the restaurant's own storage. The browser cannot fetch other sites itself.
  app.post('/api/menu/photo-from-link', async (req, reply) => {
    const user = await requireUser(req)
    await assertRestaurantActive(user.restaurantId)
    if (!(await allow(`photolink:${user.restaurantId}`, 1500, 3600))) throw tooMany('Too many photos copied in the last hour. Try again later.')
    const b = parse(z.object({ url: z.string().trim().url().max(2000) }), req.body)
    try {
      const img = await fetchRemoteImage(b.url)
      return reply.header('Content-Type', img.mime).header('Cache-Control', 'no-store').header('X-Content-Type-Options', 'nosniff').send(img.body)
    } catch (e) {
      if (e instanceof RemoteImageError) throw bad(e.message, 'photo_link')
      throw e
    }
  })

  // Public, so guest QR menus can show the photos. Ids are random UUIDs and files never change.
  app.get('/api/media/:id', async (req, reply) => {
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const row = (await q<{ mime: string; data: Buffer }>('SELECT mime, data FROM media WHERE id = $1', [id]))[0]
    if (!row) throw notFound('Photo not found')
    return reply.header('Content-Type', row.mime).header('Cache-Control', 'public, max-age=31536000, immutable').header('X-Content-Type-Options', 'nosniff').send(row.data)
  })
}
