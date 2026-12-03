// Reads a menu from a file or pasted text and turns it into menu items.
// Works with CSV, TSV, Excel (.xlsx/.xlsm), JSON and plain text (one dish per line, like a menu copied from WhatsApp).
import type { MenuItem, Category, Variant, AddOn } from '@/data/seed'

export type Grid = string[][]
export interface SheetIn { name: string; rows: Grid }

export const ACCEPT = '.csv,.tsv,.txt,.xlsx,.xlsm,.json,.xls,.ods,text/csv,text/plain,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
export const FORMATS = ['CSV', 'Excel .xlsx', 'TSV', 'JSON', 'Text', 'Paste']

// ---------- reading ----------

const cell = (v: unknown) => (v == null ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v)).trim()

/** CSV/TSV with quotes, commas inside quotes and line breaks inside quotes. The delimiter is detected. */
export function parseDelimited(text: string, delim?: string): Grid {
  text = text.replace(/^\uFEFF/, '')
  if (!delim) {
    const head = text.split(/\r?\n/).slice(0, 5).join('\n')
    const count = (d: string) => head.split(d).length - 1
    delim = ['\t', ',', ';', '|'].sort((a, b) => count(b) - count(a))[0]
    if (!count(delim)) delim = ','
  }
  const rows: Grid = []
  let row: string[] = []
  let cur = ''
  let q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) {
      if (c === '"' && text[i + 1] === '"') (cur += '"'), i++
      else if (c === '"') q = false
      else cur += c
    } else if (c === '"' && !cur.trim()) q = true
    else if (c === delim) row.push(cur.trim()), (cur = '')
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cur.trim())
      rows.push(row)
      row = []
      cur = ''
    } else cur += c
  }
  if (cur || row.length) row.push(cur.trim()), rows.push(row)
  return rows.filter((r) => r.some((x) => x))
}

const looksDelimited = (text: string) => {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 8)
  if (lines.length < 2) return /[,\t;|]/.test(lines[0] ?? '') && lines[0].split(/[,\t;|]/).length > 2
  for (const d of ['\t', ',', ';', '|']) {
    const n = lines.map((l) => l.split(d).length)
    if (n[0] > 1 && n.filter((x) => x === n[0]).length >= Math.ceil(lines.length * 0.7)) return true
  }
  return false
}

function fromJson(text: string): SheetIn[] {
  const data = JSON.parse(text)
  const toRows = (list: Record<string, unknown>[], extra?: Record<string, string>): Grid => {
    const keys = [...new Set(list.flatMap((o) => Object.keys(o)))].filter((k) => typeof list[0]?.[k] !== 'object' || k === 'variants' || k === 'addOns')
    const head = [...keys, ...Object.keys(extra ?? {})]
    return [head, ...list.map((o) => [...keys.map((k) => fmtJson(o[k])), ...Object.values(extra ?? {})])]
  }
  // { menu: [...] } or { items: [...] }
  const arr = Array.isArray(data) ? data : data.items ?? data.menu ?? data.dishes ?? null
  if (Array.isArray(arr)) {
    // [{ name: 'Starters', items: [...] }] — categories with their dishes
    if (arr.length && Array.isArray(arr[0]?.items)) {
      const rows: Record<string, unknown>[] = arr.flatMap((c: { name?: string; category?: string; items: Record<string, unknown>[] }) => c.items.map((it) => ({ category: c.name ?? c.category, ...it })))
      return [{ name: 'JSON', rows: toRows(rows) }]
    }
    return [{ name: 'JSON', rows: toRows(arr) }]
  }
  if (Array.isArray(data.categories)) return fromJson(JSON.stringify(data.categories))
  // { Starters: [...], Mains: [...] }
  const rows = Object.entries(data).flatMap(([cat, list]) => (Array.isArray(list) ? (list as Record<string, unknown>[]).map((it) => ({ category: cat, ...it })) : []))
  if (rows.length) return [{ name: 'JSON', rows: toRows(rows) }]
  throw new Error('This JSON file has no list of dishes in it')
}
const fmtJson = (v: unknown): string => {
  if (v == null) return ''
  if (Array.isArray(v)) return v.map((x) => (typeof x === 'object' && x ? `${(x as { name?: string }).name ?? ''}:${(x as { price?: number }).price ?? ''}` : String(x))).join('|')
  return String(v)
}

/** Free text: "Paneer Tikka 280", "Dal Makhani - 180/280", "Butter Naan ₹60". A line with no price starts a new category. */
export function parseLooseText(text: string): SheetIn {
  const rows: Grid = [['Category', 'Name', 'Price', 'Variants', 'Veg']]
  let cat = ''
  for (let line of text.split(/\r?\n/)) {
    line = line.replace(/^[\s•*\-–·>#\d.)]+(?=\D)/, '').trim()
    if (!line) continue
    const m = line.match(/^(.*?)[\s:.\-–—|]*(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)(?:\s*[/|]\s*(?:₹|rs\.?)?\s*(\d+(?:\.\d+)?))?(?:\s*[/|]\s*(?:₹|rs\.?)?\s*(\d+(?:\.\d+)?))?\s*(?:\/-|-|rs\.?|₹)?\s*$/i)
    if (!m || !m[1].trim() || /^\d+$/.test(m[1].trim())) {
      // A heading like "STARTERS" or "Main Course:"
      if (line.length <= 40 && !/\d{3,}/.test(line)) cat = line.replace(/[:\-–—*]+$/, '').trim()
      continue
    }
    const name = m[1].replace(/[.\s:\-–—|]+$/, '').trim()
    const prices = [m[2], m[3], m[4]].filter(Boolean).map(Number)
    const veg = /\bnon[- ]?veg|chicken|mutton|fish|prawn|egg|keema|lamb|meat/i.test(name) ? 'Non-veg' : ''
    if (prices.length === 1) rows.push([cat, name, String(prices[0]), '', veg])
    else rows.push([cat, name, String(prices[0]), prices.length === 2 ? `Half:${prices[0]}|Full:${prices[1]}` : `Small:${prices[0]}|Medium:${prices[1]}|Large:${prices[2]}`, veg])
  }
  return { name: 'Text', rows }
}

export async function readMenuFile(file: File): Promise<SheetIn[]> {
  const ext = (file.name.split('.').pop() ?? '').toLowerCase()
  if (file.size > 15 * 1024 * 1024) throw new Error('This file is over 15 MB. Split it into smaller files.')
  if (ext === 'xls' || ext === 'ods' || ext === 'numbers')
    throw new Error(`.${ext} is an older spreadsheet format. In Excel, Google Sheets or LibreOffice choose File › Save as › Excel (.xlsx) or CSV, then upload that.`)
  if (ext === 'xlsx' || ext === 'xlsm' || file.type.includes('spreadsheetml')) {
    const { default: readXlsxFile } = await import('read-excel-file/browser')
    const sheets = await readXlsxFile(file)
    return sheets.map((s) => ({ name: s.sheet, rows: s.data.map((r) => r.map(cell)).filter((r) => r.some((x) => x)) })).filter((s) => s.rows.length)
  }
  if (ext === 'pdf' || file.type.startsWith('image/'))
    throw new Error('Photos and PDFs of a printed menu can’t be read yet. Type or paste the menu as text, or use the CSV/Excel template.')
  const text = await file.text()
  if (ext === 'json' || /^\s*[[{]/.test(text)) return fromJson(text)
  if (ext === 'tsv') return [{ name: file.name, rows: parseDelimited(text, '\t') }]
  if (ext === 'csv' || looksDelimited(text)) return [{ name: file.name, rows: parseDelimited(text) }]
  return [parseLooseText(text)]
}

export function readPasted(text: string): SheetIn[] {
  if (/^\s*[[{]/.test(text)) return fromJson(text)
  if (looksDelimited(text)) return [{ name: 'Pasted', rows: parseDelimited(text) }]
  return [parseLooseText(text)]
}

// ---------- columns ----------

export type Field = 'name' | 'category' | 'price' | 'half' | 'full' | 'variants' | 'addOns' | 'veg' | 'code' | 'description' | 'tag' | 'prepMins' | 'stock' | 'available' | 'image' | 'station' | 'gstRate' | 'hsn'
export const FIELDS: { key: Field; label: string; hint?: string }[] = [
  { key: 'name', label: 'Item name' },
  { key: 'category', label: 'Category' },
  { key: 'price', label: 'Price' },
  { key: 'half', label: 'Half price' },
  { key: 'full', label: 'Full price' },
  { key: 'variants', label: 'Variations', hint: 'Half:180|Full:280' },
  { key: 'addOns', label: 'Add-ons', hint: 'Extra cheese:30|Butter:20' },
  { key: 'veg', label: 'Veg / Non-veg' },
  { key: 'code', label: 'Short code' },
  { key: 'description', label: 'Description' },
  { key: 'tag', label: 'Tag' },
  { key: 'prepMins', label: 'Prep time (min)' },
  { key: 'stock', label: 'Stock' },
  { key: 'available', label: 'Available' },
  { key: 'image', label: 'Photo URL' },
  { key: 'station', label: 'Kitchen station' },
  { key: 'gstRate', label: 'GST rate %' },
  { key: 'hsn', label: 'HSN / SAC' }
]
const ALIASES: Record<Field, RegExp> = {
  name: /^(item|items|item ?name|dish|dish ?name|name|product|product ?name|menu ?item|title|particulars)$/i,
  category: /^(category|categories|cat|section|group|menu ?section|course|type of dish|department)$/i,
  price: /^(price|rate|mrp|amount|cost|selling ?price|sp|price ?\(?(₹|rs|inr)?\)?|base ?price|full ?plate ?price)$/i,
  half: /^(half|half ?price|half ?plate|half ?rate|small|regular)$/i,
  full: /^(full|full ?price|full ?plate|full ?rate|large)$/i,
  variants: /^(variants?|variations?|sizes?|portions?|options?)$/i,
  addOns: /^(add[- ]?ons?|extras?|toppings?|modifiers?)$/i,
  veg: /^(veg|veg ?\/? ?non[- ]?veg|veg ?type|food ?type|is ?veg|vegetarian|diet|type)$/i,
  code: /^(code|item ?code|short ?code|sku|plu|id)$/i,
  description: /^(description|desc|details|about|notes?)$/i,
  tag: /^(tag|tags|badge|label)$/i,
  prepMins: /^(prep|prep ?time|prep ?mins?|preparation ?time|cooking ?time|time)( ?\(?(mins?|minutes)\)?)?$/i,
  stock: /^(stock|qty|quantity|inventory)$/i,
  available: /^(available|availability|active|in ?stock|status|on)$/i,
  image: /^(image|photo|picture|image ?url|image ?link|photo ?url|photo ?link|img|img ?url)$/i,
  station: /^(station|kitchen|kitchen ?station|printer)$/i,
  gstRate: /^(gst|gst ?rate|gst ?%|gst ?rate ?%|tax|tax ?rate|tax ?%)$/i,
  hsn: /^(hsn|hsn ?code|sac|hsn ?\/ ?sac|sac ?code)$/i
}
const norm = (s: string) => s.toLowerCase().replace(/[_*]/g, ' ').replace(/\s+/g, ' ').trim()

export type Mapping = Partial<Record<Field, number>>

/** Finds the header row (in the first 10 rows) and which column holds which field. */
export function detectColumns(rows: Grid): { headerRow: number; map: Mapping } {
  let best = { headerRow: -1, map: {} as Mapping, score: 0 }
  for (let r = 0; r < Math.min(10, rows.length); r++) {
    const map: Mapping = {}
    rows[r].forEach((h, i) => {
      const n = norm(h)
      if (!n) return
      for (const f of Object.keys(ALIASES) as Field[]) if (map[f] === undefined && ALIASES[f].test(n)) return void (map[f] = i)
    })
    const score = Object.keys(map).length + (map.name !== undefined ? 2 : 0)
    if (score > best.score) best = { headerRow: r, map, score }
  }
  if (best.map.name !== undefined && best.score >= 3) return { headerRow: best.headerRow, map: best.map }
  // No header: the column with the most words is the name, the most numeric one is the price.
  const body = rows.slice(0, 30)
  const width = Math.max(...body.map((r) => r.length))
  const numeric = (i: number) => body.filter((r) => /^\s*(₹|rs\.?)?\s*\d+(\.\d+)?\s*$/i.test(r[i] ?? '')).length
  const wordy = (i: number) => body.filter((r) => /[a-z\u0900-\u097f]{3,}/i.test(r[i] ?? '')).length
  const cols = [...Array(width).keys()]
  const name = cols.sort((a, b) => wordy(b) - wordy(a))[0]
  const price = [...Array(width).keys()].filter((i) => i !== name).sort((a, b) => numeric(b) - numeric(a))[0]
  const map: Mapping = { name }
  if (price !== undefined && numeric(price) > 0) map.price = price
  return { headerRow: -1, map }
}

// ---------- building items ----------

export interface Draft {
  row: number
  sheet: string
  name: string
  category: string
  price: number
  variants?: Variant[]
  addOns?: AddOn[]
  veg: boolean
  code: string
  description?: string
  tag?: MenuItem['tag']
  prepMins?: number
  stock?: number
  available?: boolean
  image?: string
  station?: string
  gstRate?: number
  hsn?: string
  problem?: string
  matchId?: string
  include: boolean
}

const money = (s: string) => {
  const n = Number(String(s ?? '').replace(/[₹,\s]|rs\.?|inr|\/-/gi, ''))
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0
}
const pairs = (s: string, prefix: string, free = false): Variant[] =>
  String(s ?? '')
    .split(/[|;\n]|,(?=\s*[^\d\s])/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p, i) => {
      const m = p.match(/^(.*?)\s*[:=\-–@]?\s*(?:₹|rs\.?)?\s*(\d+(?:\.\d+)?)\s*$/i)
      return { id: `${prefix}${i + 1}`, name: (m ? m[1] : p).replace(/[:=\-–@]+$/, '').trim(), price: m ? Number(m[2]) : free ? 0 : -1 }
    })
    // Add-ons can be free ("No onion:0"); a variation always has a price.
    .filter((v) => v.name && (free ? v.price >= 0 : v.price > 0))
const isVeg = (s: string, name: string) => {
  const v = norm(s ?? '')
  if (/non|nv\b|^n$|^no$|^false$|^0$|egg|meat|chicken/.test(v)) return false
  if (/^(veg|v|yes|y|true|1|vegetarian|pure veg|jain)$/.test(v)) return true
  return !/\b(chicken|mutton|fish|prawns?|egg|keema|lamb|meat|tangdi|seekh kebab|murgh|gosht|crab)\b/i.test(name)
}
const yes = (s: string, dflt: boolean) => {
  const v = norm(s ?? '')
  if (!v) return dflt
  return !/^(no|n|false|0|off|inactive|out of stock|unavailable|hidden)$/.test(v)
}
const TAGS: Record<string, MenuItem['tag']> = { bestseller: 'Bestseller', 'best seller': 'Bestseller', popular: 'Popular', new: 'New', 'chef special': 'Chef special', "chef's special": 'Chef special', special: 'Chef special' }

export function buildDrafts(sheet: SheetIn, headerRow: number, map: Mapping, opts: { useSheetAsCategory: boolean; defaultCategory: string }, menu: MenuItem[]): Draft[] {
  const get = (r: string[], f: Field) => (map[f] === undefined ? '' : (r[map[f]!] ?? '').trim())
  const out: Draft[] = []
  let lastCat = ''
  sheet.rows.forEach((r, i) => {
    if (i <= headerRow) return
    const name = get(r, 'name').replace(/\s+/g, ' ')
    if (!name) return
    let category = get(r, 'category')
    const hasPrice = map.price !== undefined || map.half !== undefined || map.full !== undefined || map.variants !== undefined
    // A row with only a name and nothing else, inside a sheet with prices, is a category heading.
    if (hasPrice && !get(r, 'price') && !get(r, 'half') && !get(r, 'full') && !get(r, 'variants') && r.filter((x) => x?.trim()).length === 1 && name.length <= 40) {
      lastCat = name
      return
    }
    category = category || lastCat || (opts.useSheetAsCategory ? sheet.name : '') || opts.defaultCategory
    if (category === category.toUpperCase() && /[A-Z]{3}/.test(category)) category = category.toLowerCase().replace(/(^|[\s/&-])([a-z])/g, (_, a, b) => a + b.toUpperCase())
    let variants = pairs(get(r, 'variants'), 'v')
    const half = money(get(r, 'half'))
    const full = money(get(r, 'full'))
    if (!variants.length && half && full) variants = [{ id: 'half', name: 'Half', price: half }, { id: 'full', name: 'Full', price: full }]
    let price = money(get(r, 'price')) || full || half
    if (variants.length) price = Math.min(...variants.map((v) => v.price))
    const addOns = pairs(get(r, 'addOns'), 'a', true)
    const tag = TAGS[norm(get(r, 'tag'))]
    const prep = Number(get(r, 'prepMins'))
    const stock = Number(get(r, 'stock'))
    const img = get(r, 'image')
    const code = get(r, 'code').toUpperCase().slice(0, 8)
    const gst = Number(get(r, 'gstRate').replace('%', ''))
    const match = menu.find((m) => (code && m.code === code) || m.name.toLowerCase() === name.toLowerCase())
    out.push({
      row: i + 1,
      sheet: sheet.name,
      name: name.slice(0, 80),
      category: category.slice(0, 40),
      price,
      variants: variants.length ? variants : undefined,
      addOns: addOns.length ? addOns : undefined,
      veg: isVeg(get(r, 'veg'), name),
      code,
      description: get(r, 'description').slice(0, 300) || undefined,
      tag,
      prepMins: Number.isFinite(prep) && prep > 0 ? Math.min(180, Math.round(prep)) : undefined,
      stock: get(r, 'stock') && Number.isFinite(stock) ? Math.max(0, Math.round(stock)) : undefined,
      available: map.available !== undefined ? yes(get(r, 'available'), true) : undefined,
      image: /^https?:\/\//i.test(img) ? img : undefined,
      station: get(r, 'station') || undefined,
      gstRate: get(r, 'gstRate') && Number.isFinite(gst) && gst >= 0 && gst <= 40 ? gst : undefined,
      hsn: get(r, 'hsn').replace(/\D/g, '').slice(0, 8) || undefined,
      problem: !price ? 'No price' : name.length < 2 ? 'Name too short' : !category ? 'No category' : undefined,
      matchId: match?.id,
      include: true
    })
  })
  // Same dish twice in the file: keep the last one.
  const seen = new Map<string, number>()
  out.forEach((d, i) => {
    const k = d.name.toLowerCase()
    if (seen.has(k)) out[seen.get(k)!].include = false
    seen.set(k, i)
  })
  return out
}

const CAT_EMOJI: [RegExp, string][] = [
  [/start|appet|snack|chaat|tikka|kebab/i, '🍢'], [/main|curry|gravy|sabzi/i, '🍛'], [/bread|roti|naan|paratha/i, '🫓'], [/rice|biryani|pulao/i, '🍚'],
  [/noodle|chinese|chow|momo/i, '🍜'], [/pizza/i, '🍕'], [/burger/i, '🍔'], [/salad/i, '🥗'], [/sandwich|wrap|roll/i, '🥪'], [/pasta/i, '🍝'],
  [/soup/i, '🥘'], [/tea|chai|coffee/i, '☕'], [/mocktail|shake|juice|cooler|beverage|drink/i, '🥤'], [/beer|bar|cocktail/i, '🍺'],
  [/dessert|sweet|ice ?cream|kulfi/i, '🍨'], [/cake|bakery|pastr/i, '🍰'], [/breakfast|egg/i, '🍳'], [/thali|combo|meal/i, '🍱']
]
export const emojiFor = (name: string) => CAT_EMOJI.find(([r]) => r.test(name))?.[1] ?? '🍽️'
export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9\u0900-\u097f]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'cat'

/** Works out which categories are new and the final items to add or update. */
export function planImport(drafts: Draft[], categories: Category[], menu: MenuItem[], updateExisting: boolean) {
  const list = drafts.filter((d) => d.include && !d.problem && (updateExisting || !d.matchId))
  const catByName = new Map(categories.map((c) => [c.name.toLowerCase(), c]))
  const newCats: Category[] = []
  const usedIds = new Set(categories.map((c) => c.id))
  const station = (s?: string) => (s && /^(main|tandoor|bar|beverage|dessert)$/i.test(s) ? ((s[0].toUpperCase() + s.slice(1).toLowerCase()) as Category['station']) : undefined)
  for (const d of list) {
    const k = d.category.toLowerCase()
    if (catByName.has(k)) continue
    let id = slug(d.category)
    while (usedIds.has(id)) id += '-2'
    usedIds.add(id)
    const c: Category = { id, name: d.category, emoji: emojiFor(d.category), station: station(d.station) ?? (/cocktail|\bbar\b|beer|wine|whisky|liquor|spirits/i.test(d.category) ? 'Bar' : /drink|beverage|tea|coffee|shake|juice|mocktail|lassi|soda/i.test(d.category) ? 'Beverage' : /dessert|sweet|ice/i.test(d.category) ? 'Dessert' : /tandoor|bread|naan|roti|kebab|tikka/i.test(d.category) ? 'Tandoor' : 'Main') }
    catByName.set(k, c)
    newCats.push(c)
  }
  const codes = new Set(menu.map((m) => m.code))
  const autoCode = (name: string) => {
    const base = name.split(/\s+/).map((w) => w[0]).join('').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) || 'IT'
    let c = base
    let n = 2
    while (codes.has(c)) c = base + n++
    codes.add(c)
    return c
  }
  const adds: MenuItem[] = []
  const updates: { id: string; patch: Partial<MenuItem> }[] = []
  for (const d of list) {
    const cat = catByName.get(d.category.toLowerCase())!
    const common: Partial<MenuItem> = {
      name: d.name,
      category: cat.id,
      price: d.price,
      veg: d.veg,
      ...(d.variants ? { variants: d.variants } : {}),
      ...(d.addOns ? { addOns: d.addOns } : {}),
      ...(d.description ? { description: d.description } : {}),
      ...(d.tag ? { tag: d.tag } : {}),
      ...(d.prepMins ? { prepMins: d.prepMins } : {}),
      ...(d.stock !== undefined ? { stock: d.stock } : {}),
      ...(d.available !== undefined ? { available: d.available } : {}),
      ...(d.image ? { image: d.image } : {}),
      ...(d.gstRate !== undefined ? { gstRate: d.gstRate } : {}),
      ...(d.hsn ? { hsn: d.hsn } : {})
    }
    if (d.matchId) updates.push({ id: d.matchId, patch: common })
    else {
      const code = d.code && !codes.has(d.code) ? (codes.add(d.code), d.code) : autoCode(d.name)
      adds.push({ id: 'm_' + Math.random().toString(36).slice(2, 10), code, emoji: emojiFor(d.category + ' ' + d.name), hue: [...d.name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 17), stock: 100, available: true, prepMins: 10, ...common } as MenuItem)
    }
  }
  return { newCats, adds, updates }
}

/** A ready-to-fill CSV that opens in Excel and Google Sheets. */
export function templateCsv() {
  const rows = [
    ['Category', 'Item name', 'Price', 'Half price', 'Full price', 'Veg / Non-veg', 'Short code', 'Description', 'Add-ons', 'Tag', 'Prep time (min)'],
    ['Starters', 'Paneer Tikka', '280', '', '', 'Veg', 'PT', 'Smoky cottage cheese from the tandoor', 'Extra mint chutney:20', 'Bestseller', '15'],
    ['Starters', 'Chicken Seekh Kebab', '340', '', '', 'Non-veg', 'CSK', '', '', '', '18'],
    ['Main Course', 'Dal Makhani', '', '180', '280', 'Veg', 'DM', 'Black lentils slow cooked overnight', 'Extra butter:30', 'Popular', '12'],
    ['Breads', 'Butter Naan', '60', '', '', 'Veg', 'BN', '', '', '', '6'],
    ['Beverages', 'Masala Chai', '40', '', '', 'Veg', 'MC', '', '', '', '5']
  ]
  return '\uFEFF' + rows.map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\r\n')
}

// ---------- full menu export and import ----------

/** The complete-menu file: every category and item with all its fields, so it can be imported back as is. */
export interface MenuFile {
  kind: 'bitechez-menu'
  version: 1
  exportedAt: string
  outlet?: string
  categories: Category[]
  items: (Omit<MenuItem, 'category'> & { category: string; categoryName: string })[]
}

/** A photo address that works anywhere: relative server paths become full links. */
export const absoluteImage = (src: string | undefined, base: string) => {
  if (!src) return undefined
  if (src.startsWith('/')) return (base || (typeof location !== 'undefined' ? location.origin : '')) + src
  return src
}

const byCategory = (categories: Category[], menu: MenuItem[]) => {
  const order = [...categories].sort((a, b) => (a.sort ?? 999) - (b.sort ?? 999))
  const known = new Set(order.map((c) => c.id))
  return [...order.flatMap((c) => menu.filter((m) => m.category === c.id)), ...menu.filter((m) => !known.has(m.category))]
}

export function buildMenuFile(categories: Category[], menu: MenuItem[], o: { outlet?: string; base: string }): MenuFile {
  const cats = [...categories].sort((a, b) => (a.sort ?? 999) - (b.sort ?? 999))
  const name = new Map(cats.map((c) => [c.id, c.name]))
  return {
    kind: 'bitechez-menu',
    version: 1,
    exportedAt: new Date().toISOString(),
    outlet: o.outlet,
    categories: cats.map((c, i) => ({ id: c.id, name: c.name, emoji: c.emoji, ...(c.station ? { station: c.station } : {}), sort: c.sort ?? i + 1 })),
    items: byCategory(categories, menu).map((m) => ({ ...m, categoryName: name.get(m.category) ?? 'Other', image: absoluteImage(m.image, o.base) }))
  }
}

const pairText = (l?: { name: string; price: number }[]) => (l ?? []).map((v) => `${v.name.replace(/[:|]/g, ' ')}:${v.price}`).join('|')

/** The same menu as one spreadsheet. Its headings are the ones the importer reads, so it imports straight back. */
export function menuSheetRows(categories: Category[], menu: MenuItem[], base: string): (string | number | null)[][] {
  const cat = new Map(categories.map((c) => [c.id, c]))
  const head = ['Category', 'Item name', 'Price', 'Variations', 'Add-ons', 'Veg / Non-veg', 'Short code', 'Description', 'Tag', 'Prep time (min)', 'Stock', 'Available', 'Photo URL', 'Kitchen station', 'GST rate %', 'HSN / SAC']
  return [
    head,
    ...byCategory(categories, menu).map((m) => {
      const c = cat.get(m.category)
      const img = absoluteImage(m.image, base)
      return [
        c?.name ?? 'Other', m.name, m.price, pairText(m.variants), pairText(m.addOns), m.veg ? 'Veg' : 'Non-veg', m.code, m.description ?? '', m.tag ?? '',
        m.prepMins ?? null, m.stock ?? null, m.available === false ? 'No' : 'Yes',
        // A photo kept only on this device (data: address) is too big for a spreadsheet cell.
        img && /^https?:\/\//i.test(img) ? img : '',
        c?.station ?? '', m.gstRate ?? null, m.hsn ?? ''
      ]
    })
  ]
}

export function parseMenuFile(text: string): MenuFile | null {
  if (!/^\s*\{/.test(text) || !text.includes('bitechez-menu')) return null
  let d: MenuFile
  try {
    d = JSON.parse(text.replace(/^﻿/, ''))
  } catch {
    return null
  }
  if (d?.kind !== 'bitechez-menu' || !Array.isArray(d.items) || !Array.isArray(d.categories)) return null
  if (d.version > 1) throw new Error('This menu file was made by a newer BiteChez. Update the app, then import it again.')
  return d
}

/** Reads any menu file: a complete BiteChez menu file, or a sheet/text/JSON from anywhere else. */
export async function readAnyMenu(file: File): Promise<{ menuFile: MenuFile } | { sheets: SheetIn[] }> {
  const ext = (file.name.split('.').pop() ?? '').toLowerCase()
  if (ext === 'json' && file.size <= 40 * 1024 * 1024) {
    const f = parseMenuFile(await file.text())
    if (f) return { menuFile: f }
  }
  return { sheets: await readMenuFile(file) }
}

const STATIONS = ['Tandoor', 'Main', 'Bar', 'Beverage', 'Dessert']
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : d)

/** What importing a complete menu file adds and changes. Categories match by name and items by short code or name. */
export function planMenuFile(f: MenuFile, categories: Category[], menu: MenuItem[], updateExisting: boolean) {
  const catByName = new Map(categories.map((c) => [c.name.toLowerCase(), c]))
  const usedIds = new Set(categories.map((c) => c.id))
  const fileCat = new Map(f.categories.map((c) => [c.id, c]))
  const newCats: Category[] = []
  const catFor = (it: MenuFile['items'][number]) => {
    const src = fileCat.get(it.category)
    const nm = String(src?.name ?? it.categoryName ?? 'Other').trim().slice(0, 40) || 'Other'
    const have = catByName.get(nm.toLowerCase())
    if (have) return have
    let id = slug(nm)
    while (usedIds.has(id)) id += '-2'
    usedIds.add(id)
    const c: Category = { id, name: nm, emoji: src?.emoji || emojiFor(nm), ...(src?.station && STATIONS.includes(src.station) ? { station: src.station } : {}) }
    catByName.set(nm.toLowerCase(), c)
    newCats.push(c)
    return c
  }
  // Every category in the file, in the file's order, even one with no dishes yet.
  for (const c of [...f.categories].sort((a, b) => (a.sort ?? 999) - (b.sort ?? 999))) catFor({ category: c.id } as MenuFile['items'][number])

  const codes = new Set(menu.map((m) => m.code))
  const seen = new Set<string>()
  const adds: MenuItem[] = []
  const updates: { id: string; patch: Partial<MenuItem> }[] = []
  let skipped = 0
  for (const it of f.items) {
    const name = String(it.name ?? '').trim().slice(0, 80)
    const price = Math.max(0, num(it.price, 0))
    if (name.length < 2 || seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    const cat = catFor(it)
    const code = String(it.code ?? '').toUpperCase().replace(/\s+/g, '').slice(0, 8)
    const match = menu.find((m) => (code && m.code === code && m.name.toLowerCase() === name.toLowerCase()) || m.name.toLowerCase() === name.toLowerCase())
    const list = <T extends { name: string; price: number }>(l?: T[], p = 'v') =>
      Array.isArray(l) ? l.filter((v) => v && v.name && num(v.price, -1) >= 0).map((v, i) => ({ id: String((v as { id?: string }).id ?? `${p}${i + 1}`), name: String(v.name).slice(0, 40), price: num(v.price, 0) })) : undefined
    const variants = list(it.variants)
    const addOns = list(it.addOns, 'a')
    const fields: Partial<MenuItem> = {
      name,
      category: cat.id,
      price,
      veg: it.veg !== false,
      ...(variants?.length ? { variants } : {}),
      ...(addOns?.length ? { addOns } : {}),
      ...(it.description ? { description: String(it.description).slice(0, 300) } : {}),
      ...(it.tag && ['Bestseller', 'Popular', 'New', 'Chef special'].includes(it.tag) ? { tag: it.tag } : {}),
      ...(it.image && /^(https?:|data:image\/)/i.test(it.image) ? { image: it.image } : {}),
      ...(it.emoji ? { emoji: String(it.emoji).slice(0, 8) } : {}),
      prepMins: Math.min(180, Math.max(1, Math.round(num(it.prepMins, 10)))),
      stock: Math.max(0, Math.round(num(it.stock, 100))),
      available: it.available !== false,
      ...(it.gstRate !== undefined && num(it.gstRate, -1) >= 0 ? { gstRate: num(it.gstRate, 0) } : {}),
      ...(it.hsn ? { hsn: String(it.hsn).replace(/\D/g, '').slice(0, 8) } : {}),
      ...(it.soldBy === 'kg' || it.soldBy === 'L' ? { soldBy: it.soldBy as 'kg' | 'L' } : {})
    }
    if (match) {
      if (updateExisting) updates.push({ id: match.id, patch: fields })
      else skipped++
      continue
    }
    let c = code && !codes.has(code) ? code : ''
    if (!c) {
      const base = name.split(/\s+/).map((w) => w[0]).join('').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) || 'IT'
      c = base
      let n = 2
      while (codes.has(c)) c = base + n++
    }
    codes.add(c)
    adds.push({ id: 'm_' + Math.random().toString(36).slice(2, 10), code: c, emoji: emojiFor(cat.name + ' ' + name), hue: num(it.hue, [...name].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 17)), ...fields } as MenuItem)
  }
  return { newCats, adds, updates, skipped }
}

/** Photos that point somewhere other than this restaurant's own storage, to copy in after an import. */
export function photosToCopy(adds: MenuItem[], updates: { id: string; patch: Partial<MenuItem> }[], ownHosts: string[]) {
  const own = (u: string) => {
    if (u.startsWith('data:')) return false
    try {
      const h = new URL(u).hostname
      return ownHosts.includes(h) || /(^|\.)bitechez\.com$/.test(h) || /\.r2\.dev$|\.r2\.cloudflarestorage\.com$/.test(h)
    } catch {
      return true
    }
  }
  return [...adds.map((a) => ({ id: a.id, name: a.name, url: a.image })), ...updates.map((u) => ({ id: u.id, name: u.patch.name ?? '', url: u.patch.image }))]
    .filter((x): x is { id: string; name: string; url: string } => !!x.url && /^(https?:|data:image\/)/i.test(x.url) && !own(x.url))
}
