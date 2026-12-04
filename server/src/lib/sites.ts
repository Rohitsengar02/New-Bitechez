import { Resolver } from 'node:dns/promises'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { q, one } from '../db.js'
import { cached, bust, redis } from '../redis.js'
import { config } from '../config.js'
import { getSetting, putSetting } from './kv.js'
import { decrypt, encrypt } from './gateways.js'
import { restaurantGate, accessState } from './platform.js'

// Restaurant websites: the shared pieces used by the site routes, the TLS gate and the HTML renderer.

// ------------------------------------------------------------------ configuration the owner edits

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/)
const url = z.string().trim().max(600).refine((v) => v === '' || /^(https?:\/\/|\/api\/)/.test(v), 'must be a link').default('')
const text = (n: number) => z.string().max(n).default('')
const Day = z.object({ closed: z.boolean().default(false), open: z.string().regex(/^\d{2}:\d{2}$/).default('11:00'), close: z.string().regex(/^\d{2}:\d{2}$/).default('23:00') })

export const SECTION_KEYS = ['offers', 'menu', 'about', 'gallery', 'reviews', 'visit'] as const
export const HEADING_FONTS = ['Playfair Display', 'Fraunces', 'DM Serif Display', 'Cormorant Garamond', 'Marcellus', 'Abril Fatface', 'Poppins', 'Montserrat', 'Bricolage Grotesque', 'Space Grotesk', 'Syne', 'Outfit', 'Plus Jakarta Sans', 'Lobster', 'Pacifico', 'Yeseva One'] as const
export const BODY_FONTS = ['Inter', 'DM Sans', 'Manrope', 'Plus Jakarta Sans', 'Lato', 'Nunito', 'Work Sans', 'Poppins', 'Outfit', 'Source Sans 3', 'Karla', 'Mulish'] as const

export const TEMPLATES = ['classic', 'bold', 'market', 'cafe'] as const
export const HOME_BLOCKS = ['highlights', 'categories', 'featured', 'promos', 'about', 'stats', 'gallery', 'reviews', 'visit', 'cta'] as const
export const ICONS = ['truck', 'leaf', 'shield', 'clock', 'star', 'chef', 'heart', 'flame', 'gift', 'award', 'coffee', 'smile'] as const
const hexOr = z.string().regex(/^(#[0-9a-fA-F]{6})?$/).default('')
const Block = z.object({ on: z.boolean().default(true), title: text(80), sub: text(200) })
const Slide = z.object({ word: text(14), title: text(80), text: text(240), image: url, item: text(64), color: hexOr })

const Point = z.object({ icon: z.enum(ICONS).default('star'), title: text(40), text: text(140) })
const Classic = z.object({
  offer: z.object({ title: text(30), text: text(80), image: url }).prefault({}),
  s1: z.object({ on: z.boolean().default(true), kicker: text(40), title: text(90), text: text(240), button: text(30) }).prefault({}),
  s2: z.object({ on: z.boolean().default(true), kicker: text(40), title: text(90), text: text(240), source: z.enum(['dishes', 'categories']).default('dishes'), tags: z.array(text(24)).max(4).default([]) }).prefault({}),
  s3: z.object({ on: z.boolean().default(true), kicker: text(40), title: text(90), text: text(800), image: url, badge: text(60), button: text(30), points: z.array(text(60)).max(5).default([]) }).prefault({}),
  s4: z.object({ on: z.boolean().default(true), kicker: text(40), title: text(90), text: text(400), image: url, special: text(64) }).prefault({}),
  banner: z.object({ on: z.boolean().default(true), title: text(90), text: text(200), button: text(30), image: url }).prefault({}),
  story: z.object({ kicker: text(40), title: text(90), text: text(3000), image: url, image2: url, quote: text(240), quoteBy: text(60), values: z.array(Point).max(4).default([]) }).prefault({}),
  shop: z.object({ title: text(90), text: text(240), image: url }).prefault({}),
  contact: z.object({ title: text(90), text: text(240), image: url }).prefault({})
})

export const SiteConfig = z.object({
  template: z.enum(TEMPLATES).default('classic'),
  home: z.object({
    hero: z.object({ kicker: text(60), title: text(90), text: text(260), image: url, badge: text(30), cta: text(30), cta2: z.enum(['call', 'menu', 'contact', 'none']).default('call'), search: z.boolean().default(true), slides: z.array(Slide).max(6).default([]) }).prefault({}),
    blocks: z.object(Object.fromEntries(HOME_BLOCKS.map((k) => [k, Block.prefault({})])) as Record<(typeof HOME_BLOCKS)[number], z.ZodPrefault<typeof Block>>).prefault({}),
    order: z.array(z.enum(HOME_BLOCKS)).max(HOME_BLOCKS.length).default([...HOME_BLOCKS]),
    featured: z.array(z.string().max(64)).max(12).default([]),
    highlights: z.array(z.object({ icon: z.enum(ICONS).default('star'), title: text(40), text: text(90) })).max(4).default([]),
    stats: z.array(z.object({ value: text(12), label: text(40) })).max(4).default([]),
    cta: z.object({ title: text(90), text: text(200), button: text(30) }).prefault({})
  }).prefault({}),
  pages: z.object({ reviews: z.boolean().default(true), contact: z.boolean().default(true), story: z.boolean().default(true) }).prefault({}),
  classic: Classic.prefault({}),
  motion: z.object({ level: z.enum(['off', 'subtle', 'rich']).default('rich'), smooth: z.boolean().default(true) }).prefault({}),
  name: text(80),
  tagline: text(160),
  about: text(2000),
  logo: url,
  cover: url,
  gallery: z.array(url).max(24).default([]),
  theme: z.object({
    preset: text(40),
    primary: hex.default('#16a34a'),
    accent: hex.default('#f59e0b'),
    background: hex.default('#fbfaf5'),
    text: hex.default('#14231a'),
    mode: z.enum(['light', 'dark']).default('light'),
    headingFont: z.enum(HEADING_FONTS).default('Fraunces'),
    bodyFont: z.enum(BODY_FONTS).default('DM Sans'),
    radius: z.enum(['sharp', 'soft', 'round']).default('round'),
    hero: z.enum(['image', 'split', 'minimal']).default('image'),
    buttons: z.enum(['solid', 'pill', 'outline']).default('pill'),
    menuLayout: z.enum(['grid', 'list']).default('grid')
  }).prefault({}),
  sections: z.object(Object.fromEntries(SECTION_KEYS.map((k) => [k, z.boolean().default(true)])) as Record<(typeof SECTION_KEYS)[number], z.ZodDefault<z.ZodBoolean>>).prefault({}),
  order: z.array(z.enum(SECTION_KEYS)).max(SECTION_KEYS.length).default([...SECTION_KEYS]),
  announcement: z.object({ active: z.boolean().default(false), text: text(160) }).prefault({}),
  offers: z.array(z.object({ title: z.string().max(60), text: text(160), code: text(24), image: url, color: hexOr, cta: text(30) })).max(6).default([]),
  contact: z.object({ phone: text(20), whatsapp: text(20), email: text(120), address: text(300), instagram: url, facebook: url, youtube: url, mapsUrl: url }).prefault({}),
  hours: z.array(Day).length(7).optional(),
  ordering: z.object({
    enabled: z.boolean().default(true),
    delivery: z.boolean().default(true),
    pickup: z.boolean().default(true),
    minOrder: z.number().int().min(0).max(100000).default(0),
    deliveryFee: z.number().int().min(0).max(5000).default(0),
    freeDeliveryAbove: z.number().int().min(0).max(100000).default(0),
    prepMins: z.number().int().min(5).max(180).default(30),
    area: text(200),
    /** Epoch ms. New orders are paused until then (0 = not paused). Changed live from the POS. */
    pausedUntil: z.number().int().min(0).default(0),
    /** Paid website orders go straight to the kitchen without the Accept / Reject popup. */
    autoAccept: z.boolean().default(false),
    /** Take orders only in these hours instead of the opening hours. */
    customHours: z.boolean().default(false),
    hours: z.array(Day).length(7).optional()
  }).prefault({}),
  seo: z.object({ title: text(70), description: text(170) }).prefault({}),
  reviews: z.object({ show: z.boolean().default(true) }).prefault({})
})
export type SiteConfig = z.infer<typeof SiteConfig>
export const defaultConfig = (): SiteConfig => SiteConfig.parse({})
export const readConfig = (raw: unknown): SiteConfig => {
  const r = SiteConfig.safeParse(raw ?? {})
  return r.success ? r.data : defaultConfig()
}

// ------------------------------------------------------------------ ordering hours and the owner's switch

/** Minutes since midnight and weekday (Monday = 0) in India. */
function istNow(at = Date.now()) {
  const d = new Date(at + 5.5 * 3600_000)
  return { day: (d.getUTCDay() + 6) % 7, mins: d.getUTCHours() * 60 + d.getUTCMinutes() }
}
const toMins = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5))
type Hours = SiteConfig['hours']
/** Open right now by the hours the owner set (a closing time before opening time runs past midnight). */
export function openNow(hours: Hours, at = Date.now()) {
  if (!hours) return true
  const { day, mins } = istNow(at)
  const inDay = (i: number, m: number, overnightPart: boolean) => {
    const h = hours[i]
    if (h.closed) return false
    const o = toMins(h.open), c = toMins(h.close)
    if (o === c) return !overnightPart
    if (c > o) return !overnightPart && m >= o && m < c
    return overnightPart ? m < c : m >= o
  }
  return inDay(day, mins, false) || inDay((day + 6) % 7, mins, true)
}

/** The hours online orders are taken in: the ordering hours when the owner set their own, else the opening hours. */
export const orderHours = (cfg: SiteConfig): Hours => (cfg.ordering.customHours && cfg.ordering.hours ? cfg.ordering.hours : cfg.hours)

/** Whether the website takes orders right now by the owner's switch, pause and hours. */
export function orderingState(cfg: SiteConfig, at = Date.now()): { taking: boolean; reason: 'off' | 'paused' | 'closed_hours' | null; pausedUntil: number } {
  const pausedUntil = cfg.ordering.pausedUntil > at ? cfg.ordering.pausedUntil : 0
  if (!cfg.ordering.enabled) return { taking: false, reason: 'off', pausedUntil: 0 }
  if (pausedUntil) return { taking: false, reason: 'paused', pausedUntil }
  if (!openNow(orderHours(cfg), at)) return { taking: false, reason: 'closed_hours', pausedUntil: 0 }
  return { taking: true, reason: null, pausedUntil: 0 }
}

// ------------------------------------------------------------------ platform settings (admin)

export type SitesSettings = { googleKeyEnc: string; serverIp: string; customDomainPlans: string[] | null }
const sitesDefaults: SitesSettings = { googleKeyEnc: '', serverIp: '', customDomainPlans: null }
export const sitesSettings = () => getSetting<SitesSettings>('sites', sitesDefaults)
export const saveSitesSettings = (s: SitesSettings) => putSetting('sites', s)
export async function googleKey() {
  const s = await sitesSettings()
  if (s.googleKeyEnc) {
    try {
      return decrypt(s.googleKeyEnc)
    } catch {
      /* fall back to env */
    }
  }
  return process.env.GOOGLE_PLACES_API_KEY ?? ''
}
export const encryptKey = encrypt

/** The main domain, like bitechez.com. Restaurant sites live under it at <slug>.bitechez.com. */
export const mainDomain = () => (process.env.SITES_DOMAIN || (() => { try { return new URL(config.publicUrl).hostname } catch { return 'localhost' } })()).replace(/^www\./, '').toLowerCase()
export const cnameTarget = () => `sites.${mainDomain()}`
export const siteUrl = (slug: string) => {
  const d = mainDomain()
  return d === 'localhost' || /^\d/.test(d) ? `${config.publicUrl}/s/${slug}` : `https://${slug}.${d}`
}

// ------------------------------------------------------------------ slugs and domains

export const RESERVED = new Set(['www', 'pos', 'api', 'app', 'admin', 'sites', 'site', 'mail', 'smtp', 'ftp', 'cdn', 'static', 'assets', 'media', 'help', 'support', 'blog', 'docs', 'status', 'dev', 'test', 'staging', 'bitechez', 'dashboard', 'login', 'register', 'shop', 'store', 'ns1', 'ns2', 'webmail', 'cpanel', 'wa', 'whatsapp', 'openwa', 'm', 'field', 'mcp', 'instagram'])
export const slugify = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '') || 'restaurant'
export const SlugZ = z.string().trim().toLowerCase().regex(/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/, 'use 3 to 40 letters, numbers and dashes').refine((s) => !RESERVED.has(s), 'this name is reserved')

/** Cleans what an owner types ("https://www.SpiceHub.in/menu") into a bare host ("spicehub.in"). */
export function normDomain(input: string): string | null {
  let d = input.trim().toLowerCase()
  d = d.replace(/^[a-z]+:\/\//, '').split(/[/?#]/)[0].replace(/:\d+$/, '').replace(/\.$/, '')
  if (d.startsWith('www.')) d = d.slice(4)
  if (d.length > 253 || !/^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(d)) return null
  const m = mainDomain()
  if (d === m || d.endsWith(`.${m}`)) return null
  return d
}

const SECOND_LEVEL = new Set(['co.in', 'net.in', 'org.in', 'firm.in', 'gen.in', 'ind.in', 'ac.in', 'edu.in', 'res.in', 'gov.in', 'co.uk', 'org.uk', 'me.uk', 'com.au', 'net.au', 'co.nz', 'com.sg', 'com.my', 'co.za', 'com.br', 'ae.org', 'co.ae', 'com.np', 'com.bd', 'com.pk', 'com.lk'])
/** True for "spicehub.in" or "spicehub.co.in"; false for "order.spicehub.in". */
export function isApex(domain: string) {
  const parts = domain.split('.')
  if (parts.length <= 2) return true
  return parts.length === 3 && SECOND_LEVEL.has(parts.slice(1).join('.'))
}

/** The DNS records the owner adds at their domain provider. */
export async function dnsRecords(domain: string) {
  const ips = await serverIps()
  const ip = ips[0] ?? 'your server IP'
  if (isApex(domain))
    return [
      { type: 'A', name: '@', value: ip, note: 'Points your domain to BiteChez' },
      { type: 'CNAME', name: 'www', value: domain, note: 'So www works too' }
    ]
  const sub = domain.split('.')[0]
  return [{ type: 'CNAME', name: sub, value: cnameTarget(), note: `Or an A record for ${sub} with value ${ip}` }]
}

// ------------------------------------------------------------------ DNS checks

const resolver = new Resolver({ timeout: 4000, tries: 2 })
resolver.setServers((process.env.SITES_DNS_SERVERS || '1.1.1.1,8.8.8.8').split(',').map((s) => s.trim()).filter(Boolean))

/** For tests only: SITES_TEST_DNS='{"spice.test":["1.2.3.4"]}' answers lookups without the internet. */
const fakeDns = (): Record<string, string[]> | null => {
  if (config.production || !process.env.SITES_TEST_DNS) return null
  try {
    return JSON.parse(process.env.SITES_TEST_DNS)
  } catch {
    return null
  }
}

async function lookup4(host: string): Promise<string[]> {
  const f = fakeDns()
  if (f) return f[host] ?? []
  return resolver.resolve4(host).catch(() => [])
}
async function lookup6(host: string): Promise<string[]> {
  if (fakeDns()) return []
  return resolver.resolve6(host).catch(() => [])
}

/** This server's public addresses: set in Admin › Websites, SITES_IP, or looked up from the main domain. */
export async function serverIps(): Promise<string[]> {
  const s = await sitesSettings()
  const fixed = (s.serverIp || process.env.SITES_IP || '').split(',').map((x) => x.trim()).filter(Boolean)
  if (fixed.length) return fixed
  return cached('c:sites:ips', 600, async () => lookup4(mainDomain()))
}

export type DnsResult = { ok: boolean; found: string[]; error?: string }
/** Checks a domain points at this server. Also rejects a stray IPv6 record, which would break HTTPS. */
export async function checkDns(domain: string): Promise<DnsResult> {
  const [ips, found, v6] = await Promise.all([serverIps(), lookup4(domain), lookup6(domain)])
  if (!ips.length) return { ok: false, found, error: 'BiteChez could not work out its own server address. The team has been told.' }
  if (!found.length) return { ok: false, found, error: 'No DNS record found yet. Add the record below; it can take from a few minutes to a few hours to show up.' }
  if (!found.some((x) => ips.includes(x))) return { ok: false, found, error: `Your domain points to ${found.join(', ')}, not to BiteChez (${ips[0]}). Change the record to the value below.` }
  if (found.some((x) => !ips.includes(x))) return { ok: false, found, error: `Your domain has extra records (${found.filter((x) => !ips.includes(x)).join(', ')}). Delete every other A record so only BiteChez is left.` }
  if (v6.length) return { ok: false, found, error: `Your domain also has an AAAA (IPv6) record (${v6[0]}). Delete it, or secure HTTPS cannot be set up.` }
  return { ok: true, found }
}

/** Runs a DNS check and saves the result. Turns the domain live the first time it passes. */
export async function verifyDomain(id: string) {
  const d = await one<{ id: string; domain: string; status: string; restaurant_id: string }>('SELECT id, domain, status, restaurant_id FROM site_domains WHERE id = $1', [id])
  if (!d || d.status === 'blocked') return null
  const r = await checkDns(d.domain)
  if (r.ok) {
    await q("UPDATE site_domains SET status = 'live', live_at = COALESCE(live_at, now()), last_error = NULL, last_check_at = now(), checks = checks + 1 WHERE id = $1", [id])
    if (d.status !== 'live') void warmHttps(d.domain, id)
  } else {
    // A live domain whose record was removed goes back to waiting, so HTTPS is never issued for someone else's server.
    await q("UPDATE site_domains SET status = 'pending', last_error = $2, last_check_at = now(), checks = checks + 1, https_ok = false WHERE id = $1", [id, r.error ?? 'Not pointing to BiteChez'])
  }
  await bustHosts()
  return r
}

/** The first HTTPS visit makes Caddy fetch the certificate. Do it now so the owner's first visit is instant. */
async function warmHttps(domain: string, id: string) {
  for (const wait of [3000, 15000, 60000]) {
    await new Promise((r) => setTimeout(r, wait))
    const ok = await fetch(`https://${domain}/api/site/ping`, { signal: AbortSignal.timeout(20000) }).then((r) => r.ok).catch(() => false)
    if (ok) {
      await q('UPDATE site_domains SET https_ok = true WHERE id = $1', [id]).catch(() => {})
      return
    }
  }
}

// ------------------------------------------------------------------ which site a host is

export type HostSite = { restaurantId: string; slug: string; canonical: string } | null
const HOST_TTL = 60
export const bustHosts = async () => {
  try {
    const ks = await redis.keys('c:sitehost:*')
    if (ks.length) await redis.del(...ks)
  } catch {
    /* ignore */
  }
}

/** True for the BiteChez app itself (bitechez.com, www, pos, localhost, a bare IP). */
export function isAppHost(host: string) {
  const h = host.toLowerCase().replace(/:\d+$/, '')
  const m = mainDomain()
  if (!h || !h.includes('.') || h === '127.0.0.1' || /^\d+\.\d+\.\d+\.\d+$/.test(h) || h.startsWith('[')) return true
  return h === m || h === `www.${m}` || h === `pos.${m}` || h === `api.${m}` || h === `admin.${m}` || h === `app.${m}` || h === cnameTarget()
}

/** The restaurant site served at a host: <slug>.bitechez.com, or a live custom domain (with or without www). */
export async function siteForHost(host: string): Promise<HostSite> {
  const h = host.toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '')
  if (isAppHost(h)) return null
  return cached(`c:sitehost:${h}`, HOST_TTL, async () => {
    const m = mainDomain()
    if (h.endsWith(`.${m}`)) {
      const slug = h.slice(0, -(m.length + 1))
      if (slug.includes('.') || RESERVED.has(slug)) return null
      const s = await one<{ restaurant_id: string; slug: string }>('SELECT restaurant_id, slug FROM restaurant_sites WHERE lower(slug) = $1', [slug])
      if (!s) return null
      const custom = await one<{ domain: string }>("SELECT domain FROM site_domains WHERE restaurant_id = $1 AND status = 'live' ORDER BY live_at LIMIT 1", [s.restaurant_id])
      return { restaurantId: s.restaurant_id, slug: s.slug, canonical: custom ? `https://${custom.domain}` : siteUrl(s.slug) }
    }
    const bare = h.startsWith('www.') ? h.slice(4) : h
    const d = await one<{ restaurant_id: string; domain: string }>("SELECT restaurant_id, domain FROM site_domains WHERE lower(domain) = $1 AND status = 'live'", [bare])
    if (!d) return null
    const s = await one<{ slug: string }>('SELECT slug FROM restaurant_sites WHERE restaurant_id = $1', [d.restaurant_id])
    return s ? { restaurantId: d.restaurant_id, slug: s.slug, canonical: `https://${d.domain}` } : null
  })
}

export async function siteBySlug(slug: string): Promise<HostSite> {
  const s = await one<{ restaurant_id: string; slug: string }>('SELECT restaurant_id, slug FROM restaurant_sites WHERE lower(slug) = $1', [slug.toLowerCase()])
  if (!s) return null
  const custom = await one<{ domain: string }>("SELECT domain FROM site_domains WHERE restaurant_id = $1 AND status = 'live' ORDER BY live_at LIMIT 1", [s.restaurant_id])
  return { restaurantId: s.restaurant_id, slug: s.slug, canonical: custom ? `https://${custom.domain}` : siteUrl(s.slug) }
}

/**
 * Caddy asks before issuing a certificate for a host it has never seen. Only BiteChez subdomains of
 * existing sites and custom domains that point here get one, so nobody can make us request certificates at will.
 */
export async function tlsAllowed(host: string): Promise<boolean> {
  const h = host.toLowerCase().replace(/\.$/, '')
  const m = mainDomain()
  if (h === m || h === `www.${m}` || h === `pos.${m}` || h === `field.${m}` || h === cnameTarget()) return true
  if (h.endsWith(`.${m}`)) return !!(await siteForHost(h))
  const bare = h.startsWith('www.') ? h.slice(4) : h
  const d = await one<{ id: string; status: string }>('SELECT id, status FROM site_domains WHERE lower(domain) = $1', [bare])
  if (!d || d.status === 'blocked') return false
  if (d.status === 'live') return true
  // Pending: the owner may be visiting right after adding the record. Check now (at most once a minute).
  try {
    if ((await redis.set(`sites:ask:${d.id}`, '1', 'EX', 60, 'NX')) !== 'OK') return false
  } catch {
    /* no cache: check anyway */
  }
  return !!(await verifyDomain(d.id))?.ok
}

// ------------------------------------------------------------------ data for the public site

export type SiteRow = { restaurant_id: string; slug: string; outlet_id: string | null; published: boolean; blocked: boolean; blocked_reason: string | null; config: unknown; place_id: string; updated_at: Date }
export const siteRow = (restaurantId: string) => one<SiteRow>('SELECT restaurant_id, slug, outlet_id, published, blocked, blocked_reason, config, place_id, updated_at FROM restaurant_sites WHERE restaurant_id = $1', [restaurantId])

export async function siteOutlet(restaurantId: string, outletId: string | null) {
  const o = outletId ? await one<{ id: string; name: string; area: string; address: string; phone: string; status: string }>('SELECT id, name, area, address, phone, status FROM outlets WHERE id = $1 AND restaurant_id = $2', [outletId, restaurantId]) : undefined
  return o ?? (await one<{ id: string; name: string; area: string; address: string; phone: string; status: string }>('SELECT id, name, area, address, phone, status FROM outlets WHERE restaurant_id = $1 ORDER BY created_at LIMIT 1', [restaurantId]))
}

type MenuDoc = { id: string; name: string; category: string; price: number; veg?: boolean; emoji?: string; image?: string; description?: string; hue?: number; tag?: string; variants?: { id: string; name: string; price: number }[]; addOns?: { id: string; name: string; price: number }[]; available?: boolean; prepMins?: number; soldBy?: 'kg' | 'L' }
export type PublicItem = { id: string; name: string; category: string; price: number; veg: boolean; emoji: string; image: string; description: string; hue: number; tag: string; variants: { id: string; name: string; price: number }[]; addOns: { id: string; name: string; price: number }[] }
export type PublicCategory = { id: string; name: string; emoji: string; sort: number }

const titleCase = (s: string) => s.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
const DEFAULT_CATS: Record<string, [string, string, number]> = { starters: ['Starters', '🍢', 1], mains: ['Main Course', '🍛', 2], breads: ['Tandoori Breads', '🫓', 3], rice: ['Rice & Biryani', '🍚', 4], beverages: ['Beverages', '🥤', 5], desserts: ['Desserts', '🍨', 6] }

/** Items sold by weight (price per kg / L) are offered online in fixed weights, the same ones as the QR menu (src/renderer/src/lib/weight.ts). */
function weightSizes(perUnit: number, u: 'kg' | 'L') {
  const small = u === 'L' ? 'ml' : 'g'
  return [0.1, 0.25, 0.5, 0.75, 1].map((w) => {
    const name = w < 1 ? `${Math.round(w * 1000)} ${small}` : `${w} ${u}`
    return { id: name, name, price: Math.round(perUnit * w) }
  })
}

/** The outlet's live menu from the POS, without stock counts or anything internal. */
export async function publicMenu(outletId: string) {
  return cached(`c:sitemenu:${outletId}`, 30, async () => {
    const items = await q<{ data: MenuDoc }>("SELECT data FROM sync_docs WHERE outlet_id = $1 AND store = 'pos' AND coll = 'menu' AND NOT deleted", [outletId])
    const cats = await q<{ data: PublicCategory }>("SELECT data FROM sync_docs WHERE outlet_id = $1 AND store = 'pos' AND coll = 'categories' AND NOT deleted", [outletId])
    const menu: PublicItem[] = items
      .map((r) => r.data)
      .filter((m) => m && m.id && m.name && m.available !== false && Number(m.price) >= 0)
      .map((m) => ({
        id: String(m.id), name: String(m.name).slice(0, 120), category: String(m.category ?? 'other'), price: Math.round(Number(m.price) || 0), veg: m.veg !== false, emoji: String(m.emoji ?? '🍽️').slice(0, 8),
        image: typeof m.image === 'string' && !m.image.startsWith('data:') ? m.image : '', description: String(m.description ?? '').slice(0, 300), hue: Number(m.hue) || 30, tag: String(m.tag ?? ''),
        variants: (m.soldBy && !m.variants?.length ? weightSizes(Number(m.price) || 0, m.soldBy) : (m.variants ?? []).filter((v) => v && v.name).map((v) => ({ id: String(v.id ?? v.name), name: String(v.name), price: Math.round(Number(v.price) || 0) }))),
        addOns: (m.addOns ?? []).filter((a) => a && a.name).map((a) => ({ id: String(a.id ?? a.name), name: String(a.name), price: Math.round(Number(a.price) || 0) }))
      }))
    const byId = new Map<string, PublicCategory>(cats.map((c) => c.data).filter((c) => c && c.id).map((c) => [String(c.id), { id: String(c.id), name: String(c.name ?? c.id), emoji: String(c.emoji ?? ''), sort: Number(c.sort) || 0 }]))
    for (const m of menu)
      if (!byId.has(m.category)) {
        const d = DEFAULT_CATS[m.category]
        byId.set(m.category, { id: m.category, name: d?.[0] ?? titleCase(m.category), emoji: d?.[1] ?? '🍽️', sort: d?.[2] ?? 99 })
      }
    const used = new Set(menu.map((m) => m.category))
    const categories = [...byId.values()].filter((c) => used.has(c.id)).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name))
    return { menu, categories }
  })
}

/** The outlet's own settings from the POS (name, address, GST rate, Google review link). */
export async function outletSettings(outletId: string) {
  const row = await one<{ data: Record<string, unknown> }>("SELECT data FROM sync_docs WHERE outlet_id = $1 AND store = 'ops' AND coll = 'outlet' AND NOT deleted LIMIT 1", [outletId])
  const d = (row?.data ?? {}) as { name?: string; address?: string; phone?: string; gstRate?: number; googleReviewUrl?: string; gstin?: string }
  return { name: d.name ?? '', address: d.address ?? '', phone: d.phone ?? '', gstRate: Number.isFinite(Number(d.gstRate)) ? Number(d.gstRate) : 5, googleReviewUrl: d.googleReviewUrl ?? '' }
}

// ------------------------------------------------------------------ Google reviews (Places API)

export type Reviews = { rating: number; total: number; url: string; name: string; items: { author: string; photo: string; rating: number; when: string; text: string; link: string }[] }

export async function placeSearch(query: string) {
  const key = await googleKey()
  if (!key) return null
  const r = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.rating,places.userRatingCount' },
    body: JSON.stringify({ textQuery: query, regionCode: 'IN', languageCode: 'en' }),
    signal: AbortSignal.timeout(10000)
  }).catch(() => null)
  if (!r) throw new Error('Could not reach Google. Try again in a minute.')
  const body = (await r.json().catch(() => ({}))) as any
  if (!r.ok) throw new Error(body?.error?.message ?? `Google answered ${r.status}`)
  return ((body.places ?? []) as any[]).slice(0, 8).map((p) => ({ id: String(p.id), name: String(p.displayName?.text ?? ''), address: String(p.formattedAddress ?? ''), rating: Number(p.rating) || 0, total: Number(p.userRatingCount) || 0 }))
}

/** Real reviews from Google for the restaurant's place, kept a few hours so we stay well inside the free tier. */
export async function placeReviews(placeId: string): Promise<Reviews | null> {
  if (!placeId) return null
  return cached(`c:place:${placeId}`, 6 * 3600, async () => {
    const key = await googleKey()
    if (!key) return null
    const r = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?languageCode=en`, {
      headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'displayName,rating,userRatingCount,googleMapsUri,reviews' },
      signal: AbortSignal.timeout(10000)
    }).catch(() => null)
    if (!r?.ok) return null
    const p = (await r.json().catch(() => null)) as any
    if (!p) return null
    return {
      rating: Number(p.rating) || 0, total: Number(p.userRatingCount) || 0, url: String(p.googleMapsUri ?? ''), name: String(p.displayName?.text ?? ''),
      items: ((p.reviews ?? []) as any[]).filter((x) => x?.text?.text || x?.originalText?.text).map((x) => ({
        author: String(x.authorAttribution?.displayName ?? 'Google user'), photo: String(x.authorAttribution?.photoUri ?? ''), link: String(x.authorAttribution?.uri ?? ''),
        rating: Number(x.rating) || 0, when: String(x.relativePublishTimeDescription ?? ''), text: String(x.text?.text ?? x.originalText?.text ?? '').slice(0, 1200)
      }))
    }
  })
}

// ------------------------------------------------------------------ everything the site page needs

export async function siteBundle(restaurantId: string, opts: { draft?: SiteConfig } = {}) {
  const s = await siteRow(restaurantId)
  if (!s) return null
  const r = await one<{ name: string; type: string; cuisines: string[]; address: string; city: string; state: string; pincode: string }>('SELECT name, type, cuisines, address, city, state, pincode FROM restaurants WHERE id = $1', [restaurantId])
  if (!r) return null
  const cfg = opts.draft ?? readConfig(s.config)
  const outlet = await siteOutlet(restaurantId, s.outlet_id)
  const os = outlet ? await outletSettings(outlet.id) : null
  const { menu, categories } = outlet ? await publicMenu(outlet.id) : { menu: [], categories: [] }
  const gate = await restaurantGate(restaurantId)
  const gw = await one<{ provider: string }>('SELECT provider FROM restaurant_gateways WHERE restaurant_id = $1 AND active ORDER BY is_default DESC LIMIT 1', [restaurantId])
  const open = !!gate && accessState(gate).ok && outlet?.status === 'active'
  const reviews = cfg.reviews.show ? await placeReviews(s.place_id).catch(() => null) : null
  const address = cfg.contact.address || outlet?.address || os?.address || [r.address, r.city, r.state, r.pincode].filter(Boolean).join(', ')
  return {
    slug: s.slug,
    published: s.published && !s.blocked,
    restaurant: { name: cfg.name || r.name, type: r.type, cuisines: r.cuisines, city: r.city },
    config: cfg,
    outlet: outlet ? { name: outlet.name, address, phone: cfg.contact.phone || outlet.phone || os?.phone || '', gstRate: os?.gstRate ?? 5, googleReviewUrl: os?.googleReviewUrl ?? '' } : null,
    ordering: (() => {
      const st = orderingState(cfg)
      // closed_hours still lets guests fill the cart: the checkout shows when ordering opens.
      const live = st.taking || st.reason === 'closed_hours'
      return { available: open && live && !!gw && !!outlet && (cfg.ordering.delivery || cfg.ordering.pickup), provider: gw?.provider ?? null, reason: !open ? 'closed' : !gw ? 'no_gateway' : st.reason, pausedUntil: st.pausedUntil }
    })(),
    menu,
    categories,
    reviews,
    updatedAt: s.updated_at
  }
}
export type SiteBundle = NonNullable<Awaited<ReturnType<typeof siteBundle>>>

export const bustSite = async (restaurantId: string, outletId?: string | null) => {
  await bustHosts()
  if (outletId) await bust(`c:sitemenu:${outletId}`)
  void restaurantId
}

// ------------------------------------------------------------------ the HTML shell with SEO tags

let shell: string | null = null
const loadShell = () => {
  if (shell !== null && config.production) return shell
  const p = config.webDir ? resolve(config.webDir, 'site.html') : ''
  shell = p && existsSync(p) ? readFileSync(p, 'utf8') : ''
  return shell
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const jsonForHtml = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
const abs = (u: string, base: string) => (!u ? '' : u.startsWith('/') ? `${base}${u}` : u)
const fontHref = (c: SiteConfig) => `https://fonts.googleapis.com/css2?${[...new Set([c.theme.headingFont, c.theme.bodyFont])].map((f) => `family=${encodeURIComponent(f).replace(/%20/g, '+')}:wght@400;500;600;700`).join('&')}&display=swap`

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

/** The site page with its title, description, social preview, structured data and first data already inside. */
/** The pages a restaurant website has, by path. */
export const SITE_PAGES = ['menu', 'story', 'reviews', 'contact'] as const
export type SitePage = '' | (typeof SITE_PAGES)[number]
export const sitePage = (path: string): SitePage | null => {
  const p = path.replace(/^\/+|\/+$/g, '')
  return p === '' ? '' : (SITE_PAGES as readonly string[]).includes(p) ? (p as SitePage) : null
}
export const sitePages = (c: SiteConfig): SitePage[] => ['', 'menu', ...(c.pages.story ? (['story'] as const) : []), ...(c.pages.reviews ? (['reviews'] as const) : []), ...(c.pages.contact ? (['contact'] as const) : [])]

export function renderSiteHtml(b: (SiteBundle & { canonical?: string }) | null, canonical: string, page: SitePage = ''): string | null {
  const html = loadShell()
  if (!html) return null
  if (!b) return html.replace('</head>', '<meta name="robots" content="noindex" /></head>')
  const c = b.config
  const name = c.name || b.restaurant.name
  const city = b.restaurant.city
  const home = c.seo.title || `${name}${c.tagline ? ` | ${c.tagline}` : b.outlet?.address ? ` | ${city || 'Order online'}` : ''}`
  const title = page === 'menu' ? `${c.template === 'classic' || c.template === 'bold' ? 'Shop' : 'Menu'} | ${name}${b.ordering.available ? ' · Order online' : ''}` : page === 'story' ? `Our story | ${name}` : page === 'reviews' ? `Reviews | ${name}` : page === 'contact' ? `Contact & hours | ${name}` : home
  const desc =
    page === 'menu' ? `See the full menu of ${name}${city ? ` in ${city}` : ''} with prices${b.ordering.available ? ', and order online for delivery or pickup' : ''}.`
    : page === 'story' ? (c.classic.story.text || c.about || `The story of ${name}${city ? ` in ${city}` : ''}.`).slice(0, 160)
    : page === 'reviews' ? `What guests say about ${name}${b.reviews ? `: rated ${b.reviews.rating.toFixed(1)} from ${b.reviews.total} Google reviews` : ''}.`
    : page === 'contact' ? `Address, opening hours, phone and directions for ${name}${city ? ` in ${city}` : ''}.`
    : c.seo.description || c.tagline || `${name}: see the menu, order online and read reviews.${city ? ` ${city}.` : ''}`
  const url = `${canonical}/${page}`
  const image = abs(c.cover || c.gallery[0] || c.logo, canonical)
  const ld: Record<string, unknown> = {
    '@context': 'https://schema.org', '@type': 'Restaurant', name, url: canonical, description: desc,
    ...(image ? { image } : {}), ...(c.logo ? { logo: abs(c.logo, canonical) } : {}),
    ...(b.outlet?.phone ? { telephone: b.outlet.phone } : {}),
    ...(b.outlet?.address ? { address: { '@type': 'PostalAddress', streetAddress: b.outlet.address, addressLocality: b.restaurant.city || undefined, addressCountry: 'IN' } } : {}),
    ...(b.restaurant.cuisines?.length ? { servesCuisine: b.restaurant.cuisines } : {}),
    hasMenu: `${canonical}/menu`,
    acceptsReservations: false,
    ...(c.hours ? { openingHoursSpecification: c.hours.map((d, i) => (d.closed ? null : { '@type': 'OpeningHoursSpecification', dayOfWeek: DAYS[i], opens: d.open, closes: d.close })).filter(Boolean) } : {})
  }
  const head = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(desc)}" />`,
    `<link rel="canonical" href="${esc(url)}" />`,
    `<meta name="theme-color" content="${esc(c.theme.mode === 'dark' ? c.theme.background : c.theme.primary)}" />`,
    `<meta property="og:type" content="restaurant" />`,
    `<meta property="og:site_name" content="${esc(name)}" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(desc)}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    image ? `<meta property="og:image" content="${esc(image)}" />` : '',
    `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}" />`,
    c.logo ? `<link rel="icon" href="${esc(c.logo)}" />` : '<link rel="icon" href="/favicon.ico" />',
    c.logo ? `<link rel="apple-touch-icon" href="${esc(c.logo)}" />` : '',
    b.published ? '' : '<meta name="robots" content="noindex" />',
    '<link rel="preconnect" href="https://fonts.googleapis.com" />',
    '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />',
    `<link rel="stylesheet" href="${esc(fontHref(c))}" />`,
    `<script type="application/ld+json">${jsonForHtml(ld)}</script>`,
    `<script type="application/json" id="site-data">${jsonForHtml(b)}</script>`
  ].filter(Boolean).join('\n    ')
  return html.replace(/<title>[\s\S]*?<\/title>/, '').replace('</head>', `    ${head}\n  </head>`)
}

/** CSP hashes for the inline scripts in a built page (the old-browser loader scripts Vite adds). */
export const inlineScriptHashes = (html: string) =>
  [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`)

export const siteCsp = () => [
  "default-src 'self'",
  `script-src 'self' ${inlineScriptHashes(loadShell()).join(' ')} https://*.cashfree.com https://*.razorpay.com`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https://fonts.gstatic.com https://*.razorpay.com https://*.cashfree.com",
  "connect-src 'self' https://*.cashfree.com https://*.razorpay.com",
  "media-src 'self' blob: https:",
  'frame-src https://*.cashfree.com https://*.razorpay.com https://www.google.com https://maps.google.com',
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://*.cashfree.com https://*.razorpay.com",
  "frame-ancestors 'self'"
].join('; ')
