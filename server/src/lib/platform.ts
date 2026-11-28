import { q, one, type Q } from '../db.js'
import { cached, bust, keys, redis } from '../redis.js'
import { forbidden } from './http.js'
import { modulesOf, type Module } from './modules.js'

export type Limits = {
  outlets: number | null
  counters: number | null
  staff: number | null
  waMessages: number
  qrOrdering: boolean
  aggregators: boolean
  inventory: boolean
  crm: boolean
  kds: boolean
  ai: boolean
}
export type Plan = {
  id: string; name: string; blurb: string; tag: string | null; price_monthly: number; price_yearly: number; currency: string
  features: string[]; limits: Limits; is_public: boolean; archived: boolean; sort: number
}

export const allPlans = () => cached<Plan[]>(keys.plans, 300, () => q<Plan>('SELECT id, name, blurb, tag, price_monthly, price_yearly, currency, features, limits, is_public, archived, sort FROM plans ORDER BY sort, price_monthly'))
export const planById = async (id: string) => (await allPlans()).find((p) => p.id === id)
export const bustPlans = () => bust(keys.plans)

export type Settings = {
  trialDays: number; signupEnabled: boolean; defaultPlan: string; supportPhone: string; supportEmail: string
  announcement: { text: string; tone: 'info' | 'warn' | 'success'; active: boolean }
  waPacing: { minGapSec: number; maxGapSec: number; dailyCapNewNumber: number }
  gstOnSubscription: number
  planTerms?: PlanTerms
  subscriptionCashfree?: { appId: string; secretEnc: string; env: 'production' | 'sandbox'; savedAt?: string; savedBy?: string }
}
export const settings = () => cached<Settings>(keys.settings, 300, async () => Object.fromEntries((await q<{ key: string; value: unknown }>('SELECT key, value FROM platform_settings')).map((r) => [r.key, r.value])) as Settings)
export const bustSettings = () => bust(keys.settings)

/**
 * Months a plan can be bought for (12 minimum), an optional extra discount in % per term, and the one-month pass:
 * 1 month at a flat price, once per restaurant, before its first paid plan.
 */
export type OneMonth = { enabled: boolean; price: number }
export type PlanTerms = { months: number[]; discounts: Record<string, number>; oneMonth: OneMonth }
export const defaultTerms: PlanTerms = { months: [12, 24, 36, 48], discounts: { '12': 0, '24': 0, '36': 0, '48': 0 }, oneMonth: { enabled: true, price: 600 } }
export const planTerms = async (): Promise<PlanTerms> => {
  const t = (await settings()).planTerms as Partial<PlanTerms> | undefined
  const months = (t?.months ?? defaultTerms.months).filter((m) => Number.isInteger(m) && m >= 12 && m <= 120).sort((a, b) => a - b)
  const om = t?.oneMonth
  const oneMonth = om ? { enabled: !!om.enabled, price: Math.max(0, Math.round(Number(om.price) || 0)) } : { enabled: false, price: defaultTerms.oneMonth.price }
  return { months: months.length ? months : defaultTerms.months, discounts: { ...defaultTerms.discounts, ...(t?.discounts ?? {}) }, oneMonth }
}

/** Whether this restaurant can still buy the one-month pass: switched on, never paid before, not a repeat sign-up. */
export async function oneMonthOffer(restaurantId: string, c?: Q): Promise<{ available: boolean; price: number }> {
  const { oneMonth } = await planTerms()
  if (!oneMonth.enabled || oneMonth.price <= 0) return { available: false, price: oneMonth.price }
  const r = await one<{ ok: boolean }>(
    "SELECT NOT repeat_signup AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.restaurant_id = r.id AND p.status IN ('paid','refunded')) AS ok FROM restaurants r WHERE r.id = $1",
    [restaurantId],
    c
  )
  return { available: !!r?.ok, price: oneMonth.price }
}

/** Refuses a cloud feature the restaurant's plan does not include (the POS hides it too). */
export async function requireModule(restaurantId: string, mod: Module) {
  const r = await restaurantGate(restaurantId)
  const plan = r ? await planById(r.plan_id) : undefined
  if (!modulesOf(plan).includes(mod)) throw forbidden(`Your ${plan?.name ?? ''} plan does not include this feature. Upgrade from More tools › Subscription.`, 'plan_feature')
}

export type RestaurantRow = {
  id: string; name: string; status: string; suspend_reason: string | null; plan_id: string; billing_cycle: string
  trial_ends_at: Date | null; current_period_end: Date | null; wa_quota_override: number | null
}

/** Status, plan and expiry of a restaurant, cached briefly because every sync call checks it. */
export const restaurantGate = (id: string) =>
  cached<RestaurantRow | null>(keys.restaurant(id), 60, async () => (await one<RestaurantRow>('SELECT id, name, status, suspend_reason, plan_id, billing_cycle, trial_ends_at, current_period_end, wa_quota_override FROM restaurants WHERE id = $1', [id])) ?? null)
export const bustRestaurant = (id: string) => bust(keys.restaurant(id))

/** True when the restaurant may use the POS right now. Trials and paid periods expire on their own. */
export function accessState(r: RestaurantRow): { ok: boolean; reason?: string; code?: string } {
  const now = Date.now()
  if (r.status === 'suspended') return { ok: false, code: 'suspended', reason: r.suspend_reason || 'This account is suspended. Contact BiteChez support.' }
  if (r.status === 'cancelled') return { ok: false, code: 'cancelled', reason: 'This account is closed.' }
  if (r.status === 'trial' && r.trial_ends_at && new Date(r.trial_ends_at).getTime() < now) return { ok: false, code: 'trial_ended', reason: 'Your free trial has ended. Choose a plan to keep billing.' }
  if ((r.status === 'active' || r.status === 'past_due') && r.current_period_end && new Date(r.current_period_end).getTime() + 3 * 86400_000 < now)
    return { ok: false, code: 'payment_due', reason: 'Your plan has expired. Renew it to keep billing.' }
  return { ok: true }
}

export async function assertRestaurantActive(id: string) {
  const r = await restaurantGate(id)
  if (!r) throw forbidden('Restaurant not found', 'no_restaurant')
  const a = accessState(r)
  if (!a.ok) throw forbidden(a.reason, a.code)
  return r
}

export const ym = (d = new Date()) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`

/** WhatsApp messages allowed this month: the admin override, otherwise the plan limit. */
export async function waQuota(restaurantId: string) {
  const r = await restaurantGate(restaurantId)
  if (!r) return { limit: 0, used: 0 }
  const plan = await planById(r.plan_id)
  const limit = r.wa_quota_override ?? plan?.limits.waMessages ?? 0
  const used = await waUsed(restaurantId)
  return { limit, used }
}

export async function waUsed(ownerKey: string) {
  const k = keys.waUsed(ownerKey, ym())
  try {
    const v = await redis.get(k)
    if (v !== null) return Number(v)
  } catch {
    /* fall back */
  }
  const row = await one<{ n: number }>("SELECT count(*)::int AS n FROM wa_messages WHERE owner_key = $1 AND status IN ('queued','sending','sent') AND created_at >= date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'", [ownerKey])
  const n = row?.n ?? 0
  try {
    await redis.set(k, n, 'EX', 40 * 86400)
  } catch {
    /* ignore */
  }
  return n
}

export async function audit(c: Q | null, a: { actorType: 'admin' | 'user' | 'system'; actorId?: string; actorName?: string; restaurantId?: string | null; action: string; target?: string; detail?: Record<string, unknown>; ip?: string }) {
  await q(
    'INSERT INTO audit_log (actor_type, actor_id, actor_name, restaurant_id, action, target, detail, ip) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
    [a.actorType, a.actorId ?? null, a.actorName ?? null, a.restaurantId ?? null, a.action, a.target ?? null, JSON.stringify(a.detail ?? {}), a.ip ?? null],
    c ?? undefined
  )
}
