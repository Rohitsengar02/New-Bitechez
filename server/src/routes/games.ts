import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { q, one, tx } from '../db.js'
import { allow } from '../redis.js'
import { parse, bad, forbidden, notFound, tooMany } from '../lib/http.js'
import { requireUser } from '../lib/auth.js'
import { hmac, normMobile, safeEqual } from '../lib/security.js'
import { config } from '../config.js'
import { outletOpen } from './public.js'
import { requireModule } from '../lib/platform.js'

// Game Zone. A guest who ordered from a table QR plays mini games while the food is cooked and earns
// points that are spent as a discount at that restaurant. Everything that decides points runs here:
// the browser only reports a score, which is checked against how long the play really took.

/** Per game: points = score / div (capped), and the most score a real player can make per second. */
export const GAMES: Record<string, { div: number; cap: number; minSec: number; rate: number }> = {
  memory: { div: 50, cap: 20, minSec: 8, rate: 220 },
  chai2048: { div: 150, cap: 25, minSec: 10, rate: 320 },
  slide: { div: 75, cap: 20, minSec: 8, rate: 260 },
  snake: { div: 10, cap: 25, minSec: 3, rate: 14 },
  catch: { div: 20, cap: 20, minSec: 3, rate: 30 },
  whack: { div: 20, cap: 15, minSec: 10, rate: 45 },
  samosa: { div: 1, cap: 20, minSec: 2, rate: 1.4 },
  chef: { div: 1, cap: 20, minSec: 2, rate: 1 }
}
const GameId = z.enum(Object.keys(GAMES) as [string, ...string[]])

export type GameSettings = { on: boolean; pointsPerRupee: number; maxEarnPerOrder: number; maxRedeemPerBill: number; minRedeem: number }
const DEFAULTS: GameSettings = { on: true, pointsPerRupee: 10, maxEarnPerOrder: 150, maxRedeemPerBill: 100, minRedeem: 100 }
const DAILY_CAP = 400
const PLAYS_PER_ORDER = 60
const ORDER_WINDOW_MS = 4 * 3600_000

const clampInt = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d
}

/** The owner's Game Zone settings, kept with the outlet's settings in the POS. */
async function gameSettings(outletId: string): Promise<GameSettings> {
  const row = await one<{ data: { gameZone?: Partial<GameSettings> } }>("SELECT data FROM sync_docs WHERE outlet_id = $1 AND store = 'ops' AND coll = 'outlet' AND NOT deleted LIMIT 1", [outletId])
  const g = row?.data?.gameZone ?? {}
  return {
    on: g.on !== false,
    pointsPerRupee: clampInt(g.pointsPerRupee, 1, 100, DEFAULTS.pointsPerRupee),
    maxEarnPerOrder: clampInt(g.maxEarnPerOrder, 10, 1000, DEFAULTS.maxEarnPerOrder),
    maxRedeemPerBill: clampInt(g.maxRedeemPerBill, 10, 5000, DEFAULTS.maxRedeemPerBill),
    minRedeem: clampInt(g.minRedeem, 10, 10000, DEFAULTS.minRedeem)
  }
}

const tokenFor = (restaurantId: string, phone: string) => hmac(config.appSecret, `gamezone|${restaurantId}|${phone}`).slice(0, 40)

type OrderDoc = { table: string; phone?: string; name?: string; at?: number; type: string }
type Stage = 'received' | 'preparing' | 'ready' | 'served' | 'paid' | null

/** The guest's order from this table QR, and how far the kitchen has got with it. */
async function findOrder(outletId: string, ref: string, phone: string) {
  const row = await one<{ data: OrderDoc; created: Date }>(
    "SELECT data, updated_at AS created FROM sync_docs WHERE outlet_id = $1 AND store = 'qr' AND coll = 'inbox' AND doc_id = $2 AND NOT deleted",
    [outletId, ref]
  )
  if (!row || row.data?.type !== 'order') throw notFound('We could not find this order. Order from the menu first.')
  if (normMobile(row.data.phone ?? '') !== phone) throw forbidden('This order was placed from another number.', 'not_your_order')
  const placed = Number(row.data.at) || row.created.getTime()
  if (Date.now() - placed > ORDER_WINDOW_MS) throw forbidden('This order is too old for the Game Zone.', 'order_old')
  const map = await one<{ data: Record<string, Stage> }>("SELECT data FROM sync_docs WHERE outlet_id = $1 AND store = 'qr' AND coll = 'status' AND doc_id = 'map'", [outletId])
  const stage = (map?.data?.[ref] ?? null) as Stage
  return { table: String(row.data.table ?? ''), name: String(row.data.name ?? ''), stage, canPlay: stage === null || stage === 'received' || stage === 'preparing' }
}

async function guestContext(outletId: string, phoneRaw: string, token?: string) {
  const o = await outletOpen(outletId)
  await requireModule(o.restaurant_id, 'games')
  const s = await gameSettings(outletId)
  if (!s.on) throw forbidden('The Game Zone is switched off at this restaurant.', 'games_off')
  const phone = normMobile(phoneRaw)
  if (!phone) throw bad('Enter a valid mobile number')
  if (token !== undefined && !safeEqual(token, tokenFor(o.restaurant_id, phone))) throw forbidden('Please open the Game Zone again.', 'bad_token')
  return { o, s, phone }
}

const wallet = (restaurantId: string, phone: string) =>
  one<{ points: number; lifetime: number; best: Record<string, number> }>('SELECT points, lifetime, best FROM game_wallets WHERE restaurant_id = $1 AND phone = $2', [restaurantId, phone]).then((w) => w ?? { points: 0, lifetime: 0, best: {} })

const earnedForOrder = (outletId: string, ref: string) => one<{ n: number; plays: number }>('SELECT COALESCE(sum(points),0)::int AS n, count(*)::int AS plays FROM game_plays WHERE outlet_id = $1 AND order_ref = $2', [outletId, ref])

const P = z.object({ outletId: z.string().uuid() })
const Ref = z.string().regex(/^[A-Za-z0-9_-]{4,60}$/)

export default async function gameRoutes(app: FastifyInstance) {
  /** Opens the Game Zone for a guest's order: their wallet, the rules and whether they can still play. */
  app.post('/api/qr/:outletId/games/session', async (req) => {
    const { outletId } = parse(P, req.params)
    if (!(await allow(`gz:s:${req.ip}`, 60, 600))) throw tooMany()
    const b = parse(z.object({ phone: z.string().max(20), name: z.string().max(80).default(''), orderRef: Ref }), req.body)
    const { o, s, phone } = await guestContext(outletId, b.phone)
    const order = await findOrder(outletId, b.orderRef, phone)
    await q(
      `INSERT INTO game_wallets (restaurant_id, phone, name) VALUES ($1,$2,$3)
       ON CONFLICT (restaurant_id, phone) DO UPDATE SET name = CASE WHEN EXCLUDED.name <> '' THEN EXCLUDED.name ELSE game_wallets.name END`,
      [o.restaurant_id, phone, (b.name || order.name).slice(0, 80)]
    )
    const earned = await earnedForOrder(outletId, b.orderRef)
    const red = await one<{ amount: number }>('SELECT amount FROM game_redemptions WHERE outlet_id = $1 AND order_ref = $2', [outletId, b.orderRef])
    return {
      token: tokenFor(o.restaurant_id, phone),
      wallet: await wallet(o.restaurant_id, phone),
      settings: { pointsPerRupee: s.pointsPerRupee, minRedeem: s.minRedeem, maxRedeemPerBill: s.maxRedeemPerBill, maxEarnPerOrder: s.maxEarnPerOrder },
      order: { ref: b.orderRef, stage: order.stage, canPlay: order.canPlay, earned: earned?.n ?? 0, redeemed: red?.amount ?? 0 },
      games: Object.fromEntries(Object.entries(GAMES).map(([k, g]) => [k, { cap: g.cap }]))
    }
  })

  app.post('/api/qr/:outletId/games/start', async (req) => {
    const { outletId } = parse(P, req.params)
    if (!(await allow(`gz:p:${req.ip}`, 120, 600))) throw tooMany()
    const b = parse(z.object({ phone: z.string().max(20), token: z.string().max(80), orderRef: Ref, game: GameId }), req.body)
    const { o, phone } = await guestContext(outletId, b.phone, b.token)
    const order = await findOrder(outletId, b.orderRef, phone)
    if (!order.canPlay) throw forbidden('Your food is ready! The Game Zone opens again with your next order.', 'order_ready')
    const e = await earnedForOrder(outletId, b.orderRef)
    if ((e?.plays ?? 0) >= PLAYS_PER_ORDER) throw tooMany('That is a lot of games! Try again with your next order.')
    const row = await one<{ id: string }>('INSERT INTO game_plays (restaurant_id, outlet_id, phone, order_ref, game) VALUES ($1,$2,$3,$4,$5) RETURNING id', [o.restaurant_id, outletId, phone, b.orderRef, b.game])
    return { playId: row!.id }
  })

  app.post('/api/qr/:outletId/games/finish', async (req) => {
    const { outletId } = parse(P, req.params)
    if (!(await allow(`gz:p:${req.ip}`, 120, 600))) throw tooMany()
    const b = parse(z.object({ phone: z.string().max(20), token: z.string().max(80), playId: z.string().uuid(), score: z.number().int().min(0).max(1_000_000) }), req.body)
    const { o, s, phone } = await guestContext(outletId, b.phone, b.token)
    return tx(async (c) => {
      const play = await one<{ game: string; order_ref: string; started_at: Date; finished_at: Date | null }>('SELECT game, order_ref, started_at, finished_at FROM game_plays WHERE id = $1 AND outlet_id = $2 AND phone = $3 FOR UPDATE', [b.playId, outletId, phone], c)
      if (!play) throw notFound('Game not found')
      if (play.finished_at) throw bad('This game was already saved')
      const g = GAMES[play.game]
      const secs = (Date.now() - play.started_at.getTime()) / 1000
      let points = 0
      let note = ''
      let valid = true
      if (secs > 45 * 60) (note = 'This game took too long to count.'), (valid = false)
      else if (secs < g.minSec || b.score > g.rate * secs + g.div) (note = 'That score could not be checked, so it did not earn points.'), (valid = false)
      else {
        points = Math.min(g.cap, Math.floor(b.score / g.div))
        const order = await one<{ n: number }>('SELECT COALESCE(sum(points),0)::int AS n FROM game_plays WHERE outlet_id = $1 AND order_ref = $2', [outletId, play.order_ref], c)
        const today = await one<{ n: number }>("SELECT COALESCE(sum(points),0)::int AS n FROM game_plays WHERE restaurant_id = $1 AND phone = $2 AND started_at > now() - interval '24 hours'", [o.restaurant_id, phone], c)
        const left = Math.max(0, Math.min(s.maxEarnPerOrder - (order?.n ?? 0), DAILY_CAP - (today?.n ?? 0)))
        if (points > left) note = left ? 'You reached the points limit for this order.' : 'You have earned the most points for this order. Play just for fun!'
        points = Math.min(points, left)
      }
      await q('UPDATE game_plays SET finished_at = now(), score = $2, points = $3, valid = $4 WHERE id = $1', [b.playId, b.score, points, valid], c)
      const w = await one<{ points: number; lifetime: number; best: Record<string, number> }>(
        `UPDATE game_wallets SET points = points + $3, lifetime = lifetime + $3,
           best = CASE WHEN $6::boolean AND COALESCE((best->>$4::text)::int, -1) < $5::int THEN jsonb_set(best, ARRAY[$4::text], to_jsonb($5::int)) ELSE best END, updated_at = now()
         WHERE restaurant_id = $1 AND phone = $2 RETURNING points, lifetime, best`,
        [o.restaurant_id, phone, points, play.game, b.score, valid],
        c
      )
      const e = await one<{ n: number }>('SELECT COALESCE(sum(points),0)::int AS n FROM game_plays WHERE outlet_id = $1 AND order_ref = $2', [outletId, play.order_ref], c)
      return { points, note, wallet: w ?? { points: 0, lifetime: 0, best: {} }, earned: e?.n ?? 0 }
    })
  })

  /** Spend points as a discount on this table's bill. The counter adds it to the bill by itself. */
  app.post('/api/qr/:outletId/games/redeem', async (req) => {
    const { outletId } = parse(P, req.params)
    if (!(await allow(`gz:r:${req.ip}`, 20, 600))) throw tooMany()
    const b = parse(z.object({ phone: z.string().max(20), token: z.string().max(80), orderRef: Ref, points: z.number().int().min(1).max(1_000_000) }), req.body)
    const { o, s, phone } = await guestContext(outletId, b.phone, b.token)
    const order = await findOrder(outletId, b.orderRef, phone)
    if (order.stage === 'paid') throw forbidden('This bill is already paid.', 'paid')
    if (b.points < s.minRedeem) throw bad(`Use at least ${s.minRedeem} points.`)
    const amount = Math.min(s.maxRedeemPerBill, Math.floor(b.points / s.pointsPerRupee))
    if (amount < 1) throw bad('Not enough points for a discount yet.')
    const cost = amount * s.pointsPerRupee
    return tx(async (c) => {
      const done = await one('SELECT 1 FROM game_redemptions WHERE outlet_id = $1 AND order_ref = $2', [outletId, b.orderRef], c)
      if (done) throw bad('Points were already used on this order.')
      const w = await one<{ points: number }>('UPDATE game_wallets SET points = points - $3, updated_at = now() WHERE restaurant_id = $1 AND phone = $2 AND points >= $3 RETURNING points', [o.restaurant_id, phone, cost], c)
      if (!w) throw bad('You do not have enough points.')
      await q('INSERT INTO game_redemptions (restaurant_id, outlet_id, phone, order_ref, table_no, points, amount) VALUES ($1,$2,$3,$4,$5,$6,$7)', [o.restaurant_id, outletId, phone, b.orderRef, order.table, cost, amount], c)
      const ev = { type: 'reward', ref: `gz_${b.orderRef}`, orderRef: b.orderRef, table: order.table, amount, points: cost, name: order.name, phone, at: Date.now() }
      await q(
        `INSERT INTO sync_docs (outlet_id, store, coll, doc_id, data, device) VALUES ($1,'qr','inbox',$2,$3,'guest')
         ON CONFLICT (outlet_id, store, coll, doc_id) DO NOTHING`,
        [outletId, ev.ref, JSON.stringify(ev)],
        c
      )
      return { amount, points: cost, wallet: w.points }
    })
  })

  /** Today's best scores at this outlet. Names are shortened so guests stay private. */
  app.get('/api/qr/:outletId/games/board', async (req) => {
    const { outletId } = parse(P, req.params)
    const { game } = parse(z.object({ game: GameId }), req.query)
    if (!(await allow(`gz:b:${req.ip}`, 120, 600))) throw tooMany()
    const rows = await q<{ name: string; phone: string; score: number }>(
      `SELECT DISTINCT ON (p.phone) COALESCE(w.name,'') AS name, p.phone, p.score FROM game_plays p
       LEFT JOIN game_wallets w ON w.restaurant_id = p.restaurant_id AND w.phone = p.phone
       WHERE p.outlet_id = $1 AND p.game = $2 AND p.finished_at > now() - interval '24 hours' AND p.score > 0 AND p.valid
       ORDER BY p.phone, p.score DESC`,
      [outletId, game]
    )
    return rows
      .sort((a, b) => b.score - a.score)
      .slice(0, 10)
      .map((r) => ({ name: `${(r.name.split(' ')[0] || 'Guest').slice(0, 12)} ··${r.phone.slice(-2)}`, score: r.score }))
  })

  /** Owner view: how the Game Zone is doing. */
  app.get('/api/me/games/stats', async (req) => {
    const user = await requireUser(req)
    const rows = await one<{ plays: number; players: number; earned: number; redeemed: number; amount: number }>(
      `SELECT
        (SELECT count(*)::int FROM game_plays WHERE restaurant_id = $1 AND started_at > now() - interval '30 days') AS plays,
        (SELECT count(DISTINCT phone)::int FROM game_plays WHERE restaurant_id = $1 AND started_at > now() - interval '30 days') AS players,
        (SELECT COALESCE(sum(points),0)::int FROM game_plays WHERE restaurant_id = $1 AND started_at > now() - interval '30 days') AS earned,
        (SELECT COALESCE(sum(points),0)::int FROM game_redemptions WHERE restaurant_id = $1 AND created_at > now() - interval '30 days') AS redeemed,
        (SELECT COALESCE(sum(amount),0)::int FROM game_redemptions WHERE restaurant_id = $1 AND created_at > now() - interval '30 days') AS amount`,
      [user.restaurantId]
    )
    const games = await q<{ game: string; plays: number }>("SELECT game, count(*)::int AS plays FROM game_plays WHERE restaurant_id = $1 AND started_at > now() - interval '30 days' GROUP BY game ORDER BY plays DESC", [user.restaurantId])
    const top = await q<{ name: string; phone: string; points: number; lifetime: number }>('SELECT name, phone, points, lifetime FROM game_wallets WHERE restaurant_id = $1 ORDER BY lifetime DESC LIMIT 10', [user.restaurantId])
    return { ...rows, games, top }
  })
}
