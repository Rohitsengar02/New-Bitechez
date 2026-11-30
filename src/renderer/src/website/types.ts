// Restaurant websites: the data a site page gets, the owner's design settings, theme presets and colour helpers.
// Shared by the public site (site.html) and the editor in More tools › Website.

export const SECTION_KEYS = ['offers', 'menu', 'about', 'gallery', 'reviews', 'visit'] as const
export type SectionKey = (typeof SECTION_KEYS)[number]
export const SECTION_LABEL: Record<SectionKey, string> = { offers: 'Offers', menu: 'Menu & ordering', about: 'About us', gallery: 'Photo gallery', reviews: 'Google reviews', visit: 'Hours & location' }

export const HEADING_FONTS = ['Playfair Display', 'Fraunces', 'DM Serif Display', 'Cormorant Garamond', 'Marcellus', 'Abril Fatface', 'Poppins', 'Montserrat', 'Bricolage Grotesque', 'Space Grotesk', 'Syne', 'Outfit', 'Plus Jakarta Sans', 'Lobster', 'Pacifico', 'Yeseva One'] as const
export const BODY_FONTS = ['Inter', 'DM Sans', 'Manrope', 'Plus Jakarta Sans', 'Lato', 'Nunito', 'Work Sans', 'Poppins', 'Outfit', 'Source Sans 3', 'Karla', 'Mulish'] as const
export type HeadingFont = (typeof HEADING_FONTS)[number]
export type BodyFont = (typeof BODY_FONTS)[number]

export type Day = { closed: boolean; open: string; close: string }
export type Theme = {
  preset: string; primary: string; accent: string; background: string; text: string; mode: 'light' | 'dark'
  headingFont: HeadingFont; bodyFont: BodyFont; radius: 'sharp' | 'soft' | 'round'; hero: 'image' | 'split' | 'minimal'; buttons: 'solid' | 'pill' | 'outline'; menuLayout: 'grid' | 'list'
}
export const TEMPLATES = [
  { id: 'classic', name: 'Classic', note: 'Big photo, calm and elegant', preset: 'fresh' },
  { id: 'bold', name: 'Bold slider', note: 'Big uppercase type, a dish slider, sharp lines', preset: 'spice' },
  { id: 'market', name: 'Fresh market', note: 'Bright cards, quick add, table booking', preset: 'grill' },
  { id: 'cafe', name: 'Café', note: 'Green curves, round plates, healthy and calm', preset: 'garden' }
] as const
export type TemplateId = (typeof TEMPLATES)[number]['id']

export const HOME_BLOCKS = ['highlights', 'categories', 'featured', 'promos', 'about', 'stats', 'gallery', 'reviews', 'visit', 'cta'] as const
export type HomeBlock = (typeof HOME_BLOCKS)[number]
export const HOME_BLOCK_LABEL: Record<HomeBlock, string> = { highlights: 'Why choose us', categories: 'Categories', featured: 'Popular dishes', promos: 'Offers', about: 'About us', stats: 'Numbers', gallery: 'Photo gallery', reviews: 'Google reviews', visit: 'Hours & location', cta: 'Order banner' }
export const ICONS = ['truck', 'leaf', 'shield', 'clock', 'star', 'chef', 'heart', 'flame', 'gift', 'award', 'coffee', 'smile'] as const
export type IconKey = (typeof ICONS)[number]
export type Block = { on: boolean; title: string; sub: string }
export type Slide = { word: string; title: string; text: string; image: string; item: string; color: string }
export type Home = {
  hero: { kicker: string; title: string; text: string; image: string; badge: string; cta: string; cta2: 'call' | 'menu' | 'contact' | 'none'; search: boolean; slides: Slide[] }
  blocks: Record<HomeBlock, Block>
  order: HomeBlock[]
  featured: string[]
  highlights: { icon: IconKey; title: string; text: string }[]
  stats: { value: string; label: string }[]
  cta: { title: string; text: string; button: string }
}
/** The Classic template's own sections. Every empty text or photo falls back to the restaurant's real data. */
export type ClassicPoint = { icon: IconKey; title: string; text: string }
export type Classic = {
  offer: { title: string; text: string; image: string }
  s1: { on: boolean; kicker: string; title: string; text: string; button: string }
  s2: { on: boolean; kicker: string; title: string; text: string; source: 'dishes' | 'categories'; tags: string[] }
  s3: { on: boolean; kicker: string; title: string; text: string; image: string; badge: string; button: string; points: string[] }
  s4: { on: boolean; kicker: string; title: string; text: string; image: string; special: string }
  banner: { on: boolean; title: string; text: string; button: string; image: string }
  story: { kicker: string; title: string; text: string; image: string; image2: string; quote: string; quoteBy: string; values: ClassicPoint[] }
  shop: { title: string; text: string; image: string }
  contact: { title: string; text: string; image: string }
}
export const defaultClassic = (): Classic => ({
  offer: { title: '', text: '', image: '' },
  s1: { on: true, kicker: '', title: '', text: '', button: '' },
  s2: { on: true, kicker: '', title: '', text: '', source: 'dishes', tags: [] },
  s3: { on: true, kicker: '', title: '', text: '', image: '', badge: '', button: '', points: [] },
  s4: { on: true, kicker: '', title: '', text: '', image: '', special: '' },
  banner: { on: true, title: '', text: '', button: '', image: '' },
  story: { kicker: '', title: '', text: '', image: '', image2: '', quote: '', quoteBy: '', values: [] },
  shop: { title: '', text: '', image: '' },
  contact: { title: '', text: '', image: '' }
})

export type Offer = { title: string; text: string; code: string; image: string; color: string; cta: string }

export type SiteConfig = {
  name: string; tagline: string; about: string; logo: string; cover: string; gallery: string[]
  template: TemplateId
  home: Home
  pages: { reviews: boolean; contact: boolean; story: boolean }
  classic: Classic
  motion: { level: 'off' | 'subtle' | 'rich'; smooth: boolean }
  theme: Theme
  sections: Record<SectionKey, boolean>
  order: SectionKey[]
  announcement: { active: boolean; text: string }
  offers: Offer[]
  contact: { phone: string; whatsapp: string; email: string; address: string; instagram: string; facebook: string; youtube: string; mapsUrl: string }
  hours?: Day[]
  ordering: { enabled: boolean; delivery: boolean; pickup: boolean; minOrder: number; deliveryFee: number; freeDeliveryAbove: number; prepMins: number; area: string; pausedUntil: number; autoAccept: boolean; customHours: boolean; hours?: Day[] }
  seo: { title: string; description: string }
  reviews: { show: boolean }
}

export type SiteItem = { id: string; name: string; category: string; price: number; veg: boolean; emoji: string; image: string; description: string; hue: number; tag: string; variants: { id: string; name: string; price: number }[]; addOns: { id: string; name: string; price: number }[] }
export type SiteCategory = { id: string; name: string; emoji: string; sort: number }
export type Reviews = { rating: number; total: number; url: string; name: string; items: { author: string; photo: string; rating: number; when: string; text: string; link: string }[] }

export type SiteData = {
  slug: string
  published: boolean
  restaurant: { name: string; type: string; cuisines: string[]; city: string }
  config: SiteConfig
  outlet: { name: string; address: string; phone: string; gstRate: number; googleReviewUrl: string } | null
  ordering: { available: boolean; provider: string | null; reason: string | null; pausedUntil?: number }
  menu: SiteItem[]
  categories: SiteCategory[]
  reviews: Reviews | null
  canonical?: string
}

export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

// ------------------------------------------------------------------ theme presets

export type Preset = { id: string; name: string; note: string; primary: string; accent: string; background: string; text: string; mode: 'light' | 'dark'; headingFont: HeadingFont; bodyFont: BodyFont }
export const PRESETS: Preset[] = [
  { id: 'fresh', name: 'Fresh basil', note: 'Green and saffron, calm and fresh', primary: '#15803d', accent: '#f59e0b', background: '#fbfaf5', text: '#14231a', mode: 'light', headingFont: 'Fraunces', bodyFont: 'DM Sans' },
  { id: 'spice', name: 'Spice studio', note: 'Bold orange and lime, modern and loud', primary: '#ea580c', accent: '#bef264', background: '#f6f4ef', text: '#111111', mode: 'light', headingFont: 'Bricolage Grotesque', bodyFont: 'Inter' },
  { id: 'grill', name: 'Grill house', note: 'Sunny yellow, bright and friendly', primary: '#f5b301', accent: '#e23d28', background: '#ffffff', text: '#161616', mode: 'light', headingFont: 'Poppins', bodyFont: 'Poppins' },
  { id: 'garden', name: 'Garden green', note: 'Deep green on cream, healthy food', primary: '#1f6b37', accent: '#e4572e', background: '#fcf9f3', text: '#1b2a1f', mode: 'light', headingFont: 'DM Serif Display', bodyFont: 'Poppins' },
  { id: 'saffron', name: 'Saffron spice', note: 'Warm and appetising', primary: '#c2410c', accent: '#eab308', background: '#fff8f1', text: '#2b1a10', mode: 'light', headingFont: 'Playfair Display', bodyFont: 'Manrope' },
  { id: 'royal', name: 'Royal maroon', note: 'Fine dining, maroon and gold', primary: '#7f1d1d', accent: '#c99a2e', background: '#fdf8f2', text: '#2a1414', mode: 'light', headingFont: 'Cormorant Garamond', bodyFont: 'Lato' },
  { id: 'coastal', name: 'Coastal teal', note: 'Seafood and breezy cafés', primary: '#0f766e', accent: '#f97316', background: '#f4fbfa', text: '#0f2a2a', mode: 'light', headingFont: 'DM Serif Display', bodyFont: 'Nunito' },
  { id: 'mocha', name: 'Café mocha', note: 'Coffee, bakes and brunch', primary: '#6b4423', accent: '#d4a373', background: '#faf6f0', text: '#2b1d12', mode: 'light', headingFont: 'Marcellus', bodyFont: 'Karla' },
  { id: 'blush', name: 'Rose bakery', note: 'Desserts and patisserie', primary: '#be185d', accent: '#f59e0b', background: '#fff7fa', text: '#3a1424', mode: 'light', headingFont: 'Yeseva One', bodyFont: 'Mulish' },
  { id: 'olive', name: 'Olive & terracotta', note: 'Earthy, Mediterranean', primary: '#4d5d2a', accent: '#c2410c', background: '#f7f5ec', text: '#1f2414', mode: 'light', headingFont: 'Fraunces', bodyFont: 'Work Sans' },
  { id: 'mint', name: 'Mint café', note: 'Light, young, healthy', primary: '#059669', accent: '#fb7185', background: '#f3fbf7', text: '#0b2a1f', mode: 'light', headingFont: 'Outfit', bodyFont: 'Plus Jakarta Sans' },
  { id: 'mono', name: 'Modern mono', note: 'Clean black and white, one red accent', primary: '#111827', accent: '#ef4444', background: '#ffffff', text: '#111827', mode: 'light', headingFont: 'Space Grotesk', bodyFont: 'Inter' },
  { id: 'midnight', name: 'Midnight lounge', note: 'Dark, amber glow, bars and lounges', primary: '#f59e0b', accent: '#f43f5e', background: '#0f0f12', text: '#f5f5f4', mode: 'dark', headingFont: 'Syne', bodyFont: 'Inter' },
  { id: 'neon', name: 'Street neon', note: 'Dark and loud, burgers and shakes', primary: '#a3e635', accent: '#f472b6', background: '#101010', text: '#fafafa', mode: 'dark', headingFont: 'Bricolage Grotesque', bodyFont: 'Outfit' },
  { id: 'ocean', name: 'Deep ocean', note: 'Dark blue with a golden accent', primary: '#38bdf8', accent: '#fbbf24', background: '#0b1220', text: '#e2e8f0', mode: 'dark', headingFont: 'Montserrat', bodyFont: 'DM Sans' }
]

export function defaultConfig(name = ''): SiteConfig {
  const p = PRESETS[0]
  return {
    name, tagline: '', about: '', logo: '', cover: '', gallery: [],
    template: 'classic',
    home: defaultHome(),
    pages: { reviews: true, contact: true, story: true },
    classic: defaultClassic(),
    motion: { level: 'rich', smooth: true },
    theme: { preset: p.id, primary: p.primary, accent: p.accent, background: p.background, text: p.text, mode: p.mode, headingFont: p.headingFont, bodyFont: p.bodyFont, radius: 'round', hero: 'image', buttons: 'pill', menuLayout: 'grid' },
    sections: { offers: true, menu: true, about: true, gallery: true, reviews: true, visit: true },
    order: [...SECTION_KEYS],
    announcement: { active: false, text: '' },
    offers: [],
    contact: { phone: '', whatsapp: '', email: '', address: '', instagram: '', facebook: '', youtube: '', mapsUrl: '' },
    hours: Array.from({ length: 7 }, () => ({ closed: false, open: '11:00', close: '23:00' })),
    ordering: { enabled: true, delivery: true, pickup: true, minOrder: 0, deliveryFee: 0, freeDeliveryAbove: 0, prepMins: 30, area: '', pausedUntil: 0, autoAccept: false, customHours: false },
    seo: { title: '', description: '' },
    reviews: { show: true }
  }
}

export function defaultHome(): Home {
  return {
    hero: { kicker: '', title: '', text: '', image: '', badge: '', cta: '', cta2: 'call', search: true, slides: [] },
    blocks: Object.fromEntries(HOME_BLOCKS.map((k) => [k, { on: true, title: '', sub: '' }])) as Record<HomeBlock, Block>,
    order: [...HOME_BLOCKS],
    featured: [], highlights: [], stats: [], cta: { title: '', text: '', button: '' }
  }
}

/** Fills in anything an older saved site does not have yet, so every part of the site can rely on it. */
export function normalizeConfig(c: SiteConfig): SiteConfig {
  const d = defaultConfig(c.name)
  const h = { ...d.home, ...(c.home ?? {}) }
  const order = (h.order ?? []).filter((k) => (HOME_BLOCKS as readonly string[]).includes(k))
  return {
    ...d, ...c,
    template: (TEMPLATES.some((x) => x.id === c.template) ? c.template : 'classic') as TemplateId,
    home: {
      ...h,
      hero: { ...d.home.hero, ...(h.hero ?? {}), slides: h.hero?.slides ?? [] },
      blocks: Object.fromEntries(HOME_BLOCKS.map((k) => [k, { ...d.home.blocks[k], ...(h.blocks?.[k] ?? {}) }])) as Record<HomeBlock, Block>,
      order: [...order, ...HOME_BLOCKS.filter((k) => !order.includes(k))]
    },
    pages: { ...d.pages, ...(c.pages ?? {}) },
    classic: Object.fromEntries(Object.entries(d.classic).map(([k, v]) => [k, { ...v, ...((c.classic as Record<string, object> | undefined)?.[k] ?? {}) }])) as Classic,
    ordering: { ...d.ordering, ...(c.ordering ?? {}) },
    motion: { ...d.motion, ...(c.motion ?? {}) },
    offers: (c.offers ?? []).map((o) => ({ ...o, image: o.image ?? '', color: o.color ?? '', cta: o.cta ?? '' }))
  }
}

// ------------------------------------------------------------------ colour helpers

export function hexToHsl(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  let h = 0, s = 0
  const l = (max + min) / 2
  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
    h *= 60
  }
  return [h, s * 100, l * 100]
}
export function hslToHex(h: number, s: number, l: number) {
  h = ((h % 360) + 360) % 360
  s /= 100
  l /= 100
  const k = (n: number) => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))))
  return `#${[f(0), f(8), f(4)].map((x) => x.toString(16).padStart(2, '0')).join('')}`
}
const lum = (hex: string) => {
  const n = parseInt(hex.slice(1), 16)
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const x = v / 255
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
export const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}
/** White or near-black text, whichever reads better on this colour. */
export const onColor = (bg: string) => (contrast(bg, '#ffffff') >= contrast(bg, '#111111') ? '#ffffff' : '#111111')

export type Harmony = 'complementary' | 'analogous' | 'triadic' | 'split'
export const HARMONIES: { id: Harmony; name: string; note: string }[] = [
  { id: 'complementary', name: 'Complementary', note: 'Opposite on the colour wheel: bold contrast' },
  { id: 'analogous', name: 'Analogous', note: 'Next door on the wheel: soft and calm' },
  { id: 'triadic', name: 'Triadic', note: 'A third of the way round: lively' },
  { id: 'split', name: 'Split complementary', note: 'Contrast that is easier on the eye' }
]
/** An accent colour that sits well with the main colour, by a classic colour-wheel rule. */
export function harmonyAccent(primary: string, h: Harmony) {
  const [hue, s, l] = hexToHsl(primary)
  const shift = h === 'complementary' ? 180 : h === 'analogous' ? 35 : h === 'triadic' ? 120 : 150
  return hslToHex(hue + shift, Math.min(90, Math.max(55, s)), Math.min(60, Math.max(45, l)))
}
/** A matching page background and text colour for the main colour. */
export function harmonySurface(primary: string, mode: 'light' | 'dark') {
  const [hue] = hexToHsl(primary)
  return mode === 'dark' ? { background: hslToHex(hue, 18, 7), text: hslToHex(hue, 10, 94) } : { background: hslToHex(hue, 40, 98), text: hslToHex(hue, 35, 11) }
}

export const fontHref = (t: Pick<Theme, 'headingFont' | 'bodyFont'>) =>
  `https://fonts.googleapis.com/css2?${[...new Set([t.headingFont, t.bodyFont])].map((f) => `family=${f.replace(/ /g, '+')}:wght@400;500;600;700`).join('&')}&display=swap`

/** Loads the theme's Google fonts once (used by the editor preview; the live site has them in its HTML). */
export function ensureFonts(t: Pick<Theme, 'headingFont' | 'bodyFont'>) {
  if (typeof document === 'undefined') return
  const href = fontHref(t)
  if (document.querySelector(`link[data-site-font="${href}"]`)) return
  const l = document.createElement('link')
  l.rel = 'stylesheet'
  l.href = href
  l.dataset.siteFont = href
  document.head.appendChild(l)
}

/** CSS variables for a theme. Every colour on the site comes from these. */
export function themeVars(t: Theme): Record<string, string> {
  const dark = t.mode === 'dark'
  const mix = (c: string, pct: number, with_ = dark ? '#000000' : '#ffffff') => `color-mix(in srgb, ${c} ${pct}%, ${with_})`
  return {
    '--bz-bg': t.background,
    '--bz-fg': t.text,
    '--bz-p': t.primary,
    '--bz-p-fg': onColor(t.primary),
    '--bz-a': t.accent,
    '--bz-a-fg': onColor(t.accent),
    '--bz-muted': `color-mix(in srgb, ${t.text} 62%, ${t.background})`,
    '--bz-faint': `color-mix(in srgb, ${t.text} 40%, ${t.background})`,
    '--bz-line': `color-mix(in srgb, ${t.text} 11%, ${t.background})`,
    '--bz-card': dark ? `color-mix(in srgb, ${t.text} 6%, ${t.background})` : mix(t.background, 55),
    '--bz-soft': `color-mix(in srgb, ${t.primary} ${dark ? 16 : 9}%, ${t.background})`,
    '--bz-soft-a': `color-mix(in srgb, ${t.accent} ${dark ? 18 : 14}%, ${t.background})`,
    '--bz-r': t.radius === 'sharp' ? '4px' : t.radius === 'soft' ? '12px' : '22px',
    '--bz-r-sm': t.radius === 'sharp' ? '3px' : t.radius === 'soft' ? '8px' : '14px',
    '--bz-btn-r': t.buttons === 'pill' ? '999px' : t.radius === 'sharp' ? '4px' : t.radius === 'soft' ? '10px' : '16px',
    '--bz-fh': `'${t.headingFont}', Georgia, serif`,
    '--bz-fb': `'${t.bodyFont}', system-ui, sans-serif`
  }
}

export const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`

/** Open right now, by the hours the owner set (India time). A close time before the open time runs past midnight. */
export function openState(hours: Day[] | undefined, at = new Date()): { open: boolean; label: string } {
  if (!hours) return { open: true, label: 'Open today' }
  const ist = new Date(at.getTime() + (at.getTimezoneOffset() + 330) * 60_000)
  const day = (ist.getDay() + 6) % 7
  const mins = ist.getHours() * 60 + ist.getMinutes()
  const m = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5))
  const fmt = (s: string) => {
    const h = Number(s.slice(0, 2)), mm = s.slice(3, 5)
    return `${((h + 11) % 12) + 1}${mm !== '00' ? ':' + mm : ''} ${h < 12 ? 'AM' : 'PM'}`
  }
  const t = hours[day], y = hours[(day + 6) % 7]
  if (!y.closed && m(y.close) < m(y.open) && mins < m(y.close)) return { open: true, label: `Open till ${fmt(y.close)}` }
  if (!t.closed) {
    const o = m(t.open), c = m(t.close)
    if (o === c) return { open: true, label: 'Open 24 hours' }
    if (mins >= o && (c > o ? mins < c : true)) return { open: true, label: `Open till ${fmt(t.close)}` }
    if (mins < o) return { open: false, label: `Opens at ${fmt(t.open)}` }
  }
  for (let i = 1; i <= 7; i++) {
    const d = hours[(day + i) % 7]
    if (!d.closed) return { open: false, label: `Opens ${i === 1 ? 'tomorrow' : DAY_NAMES[(day + i) % 7]} at ${fmt(d.open)}` }
  }
  return { open: false, label: 'Closed' }
}
/** The hours online orders are taken in: the owner's ordering hours, or else the opening hours. */
export const orderHours = (c: SiteConfig) => (c.ordering.customHours && c.ordering.hours ? c.ordering.hours : c.hours)

export const fmtTime = (s: string) => {
  const h = Number(s.slice(0, 2)), mm = s.slice(3, 5)
  return `${((h + 11) % 12) + 1}${mm !== '00' ? ':' + mm : ''} ${h < 12 ? 'AM' : 'PM'}`
}
