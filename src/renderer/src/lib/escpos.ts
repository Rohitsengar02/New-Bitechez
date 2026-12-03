import QRCode from 'qrcode'

// Receipts for 58 mm and 80 mm thermal printers (Epson, TVS, Everycom, Rugtek, Xprinter, built-in POS printers and other
// ESC/POS models). A receipt is first laid out on a character grid (the Doc below), then turned into:
//   - ESC/POS text: fastest, works on every printer. ASCII only, so the rupee sign becomes "Rs" and Hindi is dropped.
//   - an image: the same grid drawn on a canvas at the printer's own dot width, then sent as a raster.
//     Prints the logo, Hindi and any other script, and looks the same on every printer.
// Installed printers and the print dialog get that same image scaled to the paper, so every bill keeps one proportion.

export type Paper = 58 | 80
export type Font = 'a' | 'b'
export type Align = 'left' | 'center' | 'right'

export const colsFor = (paper: Paper, font: Font = 'a') => (paper === 58 ? (font === 'a' ? 32 : 42) : font === 'a' ? 48 : 64)
/** Printable dots across the paper (203 dpi printers: 384 on 58 mm, 576 on 80 mm). */
export const dotsFor = (paper: Paper, cols: number, font: Font = 'a') => Math.min(paper === 58 ? 384 : 576, cols * (font === 'a' ? 12 : 9))
/** 203 dpi printers put 8 dots in a millimetre. */
export const DOTS_PER_MM = 8

export const ascii = (s: string) =>
  s
    .replace(/₹/g, 'Rs ')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/×/g, 'x')
    .replace(/·/g, '-')
    .normalize('NFKD')
    .replace(/[^\x20-\x7e\n]/g, '')

export function wrap(s: string, width: number) {
  const words = s.split(/\s+/)
  const lines: string[] = []
  let cur = ''
  for (let w of words) {
    while ([...w].length > width) {
      if (cur) (lines.push(cur), (cur = ''))
      lines.push([...w].slice(0, width).join(''))
      w = [...w].slice(width).join('')
    }
    if (!cur) cur = w
    else if ([...cur].length + 1 + [...w].length <= width) cur += ' ' + w
    else (lines.push(cur), (cur = w))
  }
  if (cur || !lines.length) lines.push(cur)
  return lines
}

export const toB64 = (b: Uint8Array) => {
  let s = ''
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
  return btoa(s)
}

// ---------- the layout grid ----------

export type Cell = { s: string; w: number; align?: Align }
export type Row =
  | { t: 'text'; s: string; align: Align; bold?: boolean; w?: 1 | 2; h?: 1 | 2 }
  | { t: 'cells'; cells: Cell[]; bold?: boolean; h?: 1 | 2 }
  | { t: 'rule'; ch: string }
  | { t: 'qr'; data: string }
  | { t: 'logo' }
  | { t: 'gap' }

type TextOpt = { align?: Align; bold?: boolean; w?: 1 | 2; h?: 1 | 2 }

export class Doc {
  rows: Row[] = []
  /** Blank characters on each side of every line (the layout's side padding). cols is the width inside it. */
  pad = 0
  constructor(public cols: number) {}
  text(s: string, o: TextOpt = {}) {
    const width = Math.floor(this.cols / (o.w ?? 1))
    for (const part of String(s).split('\n')) for (const line of wrap(part, width)) this.rows.push({ t: 'text', s: line, align: o.align ?? 'left', bold: o.bold, w: o.w, h: o.h })
    return this
  }
  center(s: string, o: TextOpt = {}) {
    return this.text(s, { ...o, align: 'center' })
  }
  /** Left text and right text on one line; the left side wraps when it is long. */
  pair(left: string, right: string, o: { bold?: boolean; h?: 1 | 2 } = {}) {
    const rw = Math.min(this.cols - 4, [...right].length)
    const lw = this.cols - rw
    const parts = wrap(left, Math.max(4, lw - 1))
    parts.forEach((p, i) =>
      this.rows.push(i === parts.length - 1 ? { t: 'cells', cells: [{ s: p, w: lw }, { s: right, w: rw, align: 'right' }], ...o } : { t: 'cells', cells: [{ s: p, w: this.cols }], ...o })
    )
    return this
  }
  cells(cells: Cell[], o: { bold?: boolean; h?: 1 | 2 } = {}) {
    this.rows.push({ t: 'cells', cells, ...o })
    return this
  }
  rule(ch = '-') {
    this.rows.push({ t: 'rule', ch })
    return this
  }
  qr(data: string) {
    if (data) this.rows.push({ t: 'qr', data })
    return this
  }
  logo() {
    this.rows.push({ t: 'logo' })
    return this
  }
  gap() {
    this.rows.push({ t: 'gap' })
    return this
  }
}

const padCell = (c: Cell, text: string) => {
  const chars = [...text].slice(0, c.w)
  const room = c.w - chars.length
  const s = chars.join('')
  if (c.align === 'right') return ' '.repeat(room) + s
  if (c.align === 'center') return ' '.repeat(Math.floor(room / 2)) + s + ' '.repeat(Math.ceil(room / 2))
  return s + ' '.repeat(room)
}

/** Plain text lines of a doc (for searching, tests and a text preview). */
export function docLines(d: Doc) {
  const out: string[] = []
  for (const r of d.rows) {
    const p = ' '.repeat(d.pad)
    if (r.t === 'text') {
      const w = Math.floor(d.cols / (r.w ?? 1))
      out.push((p + padCell({ s: r.s, w, align: r.align }, r.s)).trimEnd())
    } else if (r.t === 'cells') out.push((p + r.cells.map((c) => padCell(c, c.s)).join('')).trimEnd())
    else if (r.t === 'rule') out.push(p + r.ch.repeat(d.cols))
    else if (r.t === 'qr') out.push('[QR]'.padStart(Math.floor(d.cols / 2) + 2))
    else if (r.t === 'logo') out.push('[LOGO]'.padStart(Math.floor(d.cols / 2) + 3))
    else out.push('')
  }
  return out
}

// ---------- logo ----------

/** A logo turned into printer dots once, when it is uploaded: 1 bit per dot, rows padded to whole bytes. */
export interface LogoBits { w: number; h: number; bits: string; dataUrl: string }

export async function makeLogo(file: Blob, maxW = 320, maxH = 160): Promise<LogoBits> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image()
      i.onload = () => res(i)
      i.onerror = () => rej(new Error('That file is not an image'))
      i.src = url
    })
    const scale = Math.min(1, maxW / img.width, maxH / img.height)
    const w = Math.max(8, Math.round(img.width * scale))
    const h = Math.max(8, Math.round(img.height * scale))
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const g = c.getContext('2d')!
    g.fillStyle = '#fff'
    g.fillRect(0, 0, w, h)
    g.drawImage(img, 0, 0, w, h)
    const bytes = rasterOf(g.getImageData(0, 0, w, h))
    return { w, h, bits: toB64(bytes), dataUrl: c.toDataURL('image/png') }
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Black and white dots from image data, using simple error diffusion so photos and gradients stay readable. */
function rasterOf(img: ImageData) {
  const { width: w, height: h, data } = img
  const lum = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) {
    const a = data[i * 4 + 3] / 255
    lum[i] = 255 - a * (255 - (data[i * 4] * 0.299 + data[i * 4 + 1] * 0.587 + data[i * 4 + 2] * 0.114))
  }
  const bw = Math.ceil(w / 8)
  const out = new Uint8Array(bw * h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      const old = lum[i]
      const black = old < 128
      if (black) out[y * bw + (x >> 3)] |= 0x80 >> (x & 7)
      const err = old - (black ? 0 : 255)
      if (x + 1 < w) lum[i + 1] += (err * 7) / 16
      if (y + 1 < h) {
        if (x > 0) lum[i + w - 1] += (err * 3) / 16
        lum[i + w] += (err * 5) / 16
        if (x + 1 < w) lum[i + w + 1] += err / 16
      }
    }
  return out
}

/** Hard threshold for text images: crisp edges, no dither noise. */
function thresholdOf(img: ImageData) {
  const { width: w, height: h, data } = img
  const bw = Math.ceil(w / 8)
  const out = new Uint8Array(bw * h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      if (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114 < 150) out[y * bw + (x >> 3)] |= 0x80 >> (x & 7)
    }
  return out
}

export const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

/** GS v 0 raster, sent in bands so small printer buffers keep up. */
function rasterCmd(bits: Uint8Array, w: number, h: number) {
  const bw = Math.ceil(w / 8)
  const out: number[] = []
  for (let y0 = 0; y0 < h; y0 += 128) {
    const rows = Math.min(128, h - y0)
    out.push(0x1d, 0x76, 0x30, 0x00, bw & 0xff, bw >> 8, rows & 0xff, rows >> 8)
    for (let i = y0 * bw; i < (y0 + rows) * bw; i++) out.push(bits[i])
  }
  return out
}

// ---------- ESC/POS text output ----------

export interface OutOpts { paper: Paper; font?: Font; cols?: number; cut?: boolean; drawer?: boolean; beep?: boolean; logo?: LogoBits | null; /** Blank space on each side, in mm, for installed printers and the print dialog. */ side?: number }

const tail = (o: OutOpts, out: number[]) => {
  if (o.drawer) out.push(0x1b, 0x70, 0x00, 0x19, 0xfa)
  if (o.cut !== false) out.push(0x1b, 0x64, 3, 0x1d, 0x56, 0x42, 0x00)
  else out.push(0x1b, 0x64, 4)
}

export function toEscpos(d: Doc, o: OutOpts) {
  const out: number[] = [0x1b, 0x40, 0x1b, 0x4d, o.font === 'b' ? 1 : 0]
  if (d.pad > 0) {
    // Side padding: left margin (GS L) and print area width (GS W) in dots, so centring stays right.
    const cd = o.font === 'b' ? 9 : 12
    const left = d.pad * cd
    const width = d.cols * cd
    out.push(0x1d, 0x4c, left & 0xff, left >> 8, 0x1d, 0x57, width & 0xff, width >> 8)
  }
  if (o.beep) out.push(0x1b, 0x42, 0x02, 0x02)
  const txt = (s: string) => {
    for (const ch of ascii(s)) out.push(ch.charCodeAt(0))
  }
  const align = (a: Align) => out.push(0x1b, 0x61, a === 'left' ? 0 : a === 'center' ? 1 : 2)
  const style = (bold?: boolean, w: 1 | 2 = 1, h: 1 | 2 = 1) => out.push(0x1b, 0x45, bold ? 1 : 0, 0x1d, 0x21, ((w - 1) << 4) | (h - 1))
  for (const r of d.rows) {
    if (r.t === 'text') {
      align(r.align)
      style(r.bold, r.w, r.h)
      txt(r.s)
    } else if (r.t === 'cells') {
      align('left')
      style(r.bold, 1, r.h)
      // Pad on the ASCII form so the right column stays lined up after symbols are replaced.
      txt(r.cells.map((c) => padCell(c, ascii(c.s))).join(''))
    } else if (r.t === 'rule') {
      align('left')
      style(false)
      txt(r.ch.repeat(d.cols))
    } else if (r.t === 'qr') {
      align('center')
      const data = Array.from(new TextEncoder().encode(r.data))
      const len = data.length + 3
      const size = o.paper === 58 ? 4 : 6
      out.push(0x1d, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00, 0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, size, 0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31)
      out.push(0x1d, 0x28, 0x6b, len & 0xff, len >> 8, 0x31, 0x50, 0x30, ...data, 0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30)
    } else if (r.t === 'logo') {
      if (!o.logo) continue
      align('center')
      out.push(...rasterCmd(fromB64(o.logo.bits), o.logo.w, o.logo.h))
    }
    out.push(0x0a)
  }
  style(false)
  align('left')
  tail(o, out)
  return new Uint8Array(out)
}

// ---------- image output ----------

const FONT = '"Consolas","Courier New","Nirmala UI","Mangal","Noto Sans Devanagari",monospace'

/** Draws the doc at the printer's own dot width. Hindi, symbols and the logo all print as they look here. */
export function toCanvas(d: Doc, o: OutOpts) {
  const font = o.font ?? 'a'
  const full = dotsFor(o.paper, d.cols + d.pad * 2, font)
  const cell = full / (d.cols + d.pad * 2)
  const dots = Math.round(cell * d.cols)
  const offX = Math.round(cell * d.pad)
  const px = cell / 0.56
  const lineH = Math.round(px * 1.22)
  const heights = d.rows.map((r) => {
    if (r.t === 'text') return lineH * (r.h ?? 1)
    if (r.t === 'cells') return lineH * (r.h ?? 1)
    if (r.t === 'rule') return Math.round(lineH * 0.8)
    if (r.t === 'gap') return Math.round(lineH * 0.6)
    if (r.t === 'logo') return o.logo ? Math.min(o.logo.h, 400) + 8 : 0
    return Math.round(dots * 0.42) + 10
  })
  const H = Math.max(40, heights.reduce((a, b) => a + b, 0) + lineH)
  const c = document.createElement('canvas')
  c.width = full
  c.height = H
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'
  g.fillRect(0, 0, full, H)
  g.translate(offX, 0)
  g.fillStyle = '#000'
  g.textBaseline = 'middle'
  let y = 0
  const draw = (s: string, x: number, mid: number, bold: boolean | undefined, sx: number, sy: number, align: Align, max: number) => {
    g.save()
    g.translate(x, mid)
    g.scale(sx, sy)
    g.font = `${bold ? 700 : 500} ${px}px ${FONT}`
    g.textAlign = align
    g.fillText(s, 0, 0, max / sx)
    g.restore()
  }
  d.rows.forEach((r, i) => {
    const h = heights[i]
    const mid = y + h / 2
    if (r.t === 'text') {
      const sx = r.w ?? 1
      const sy = r.h ?? 1
      const x = r.align === 'left' ? 0 : r.align === 'right' ? dots : dots / 2
      draw(r.s, x, mid, r.bold, sx, sy, r.align, dots)
    } else if (r.t === 'cells') {
      let x = 0
      for (const cl of r.cells) {
        const w = cl.w * cell
        const a = cl.align ?? 'left'
        draw(cl.s, a === 'left' ? x : a === 'right' ? x + w : x + w / 2, mid, r.bold, 1, r.h ?? 1, a, w - (a === 'left' ? cell * 0.5 : 0))
        x += w
      }
    } else if (r.t === 'rule') {
      if (r.ch === '=') (g.fillRect(0, mid - 3, dots, 2), g.fillRect(0, mid + 1, dots, 2))
      else if (r.ch === '.') for (let x = 0; x < dots; x += 8) g.fillRect(x, mid - 1, 3, 2)
      else if (r.ch === '-') for (let x = 0; x < dots; x += 10) g.fillRect(x, mid - 1, 6, 2)
      else g.fillRect(0, mid - 1, dots, 2)
    } else if (r.t === 'qr') {
      try {
        const q = QRCode.create(r.data, { errorCorrectionLevel: 'M' })
        const n = q.modules.size
        const m = Math.max(2, Math.floor((dots * 0.42) / n))
        const x0 = Math.round((dots - n * m) / 2)
        const y0 = Math.round(mid - (n * m) / 2)
        for (let yy = 0; yy < n; yy++) for (let xx = 0; xx < n; xx++) if (q.modules.get(yy, xx)) g.fillRect(x0 + xx * m, y0 + yy * m, m, m)
      } catch {
        /* text too long for a QR code */
      }
    } else if (r.t === 'logo' && o.logo) {
      const L = o.logo
      const bits = fromB64(L.bits)
      const bw = Math.ceil(L.w / 8)
      const img = g.createImageData(L.w, L.h)
      for (let yy = 0; yy < L.h; yy++)
        for (let xx = 0; xx < L.w; xx++) {
          const on = bits[yy * bw + (xx >> 3)] & (0x80 >> (xx & 7))
          const k = (yy * L.w + xx) * 4
          img.data[k] = img.data[k + 1] = img.data[k + 2] = on ? 0 : 255
          img.data[k + 3] = 255
        }
      g.putImageData(img, offX + Math.round((dots - L.w) / 2), y + 4)
    }
    y += h
  })
  return c
}

/** The doc as one raster image for the printer. */
export function toRaster(d: Doc, o: OutOpts) {
  const c = toCanvas(d, o)
  const bits = thresholdOf(c.getContext('2d')!.getImageData(0, 0, c.width, c.height))
  const out: number[] = [0x1b, 0x40]
  if (o.beep) out.push(0x1b, 0x42, 0x02, 0x02)
  out.push(0x1b, 0x61, 0x01, ...rasterCmd(bits, c.width, c.height))
  tail(o, out)
  return new Uint8Array(out)
}

/** A page with the receipt image at the paper's printable width, for installed printers and the print dialog. */
export function receiptPage(d: Doc, o: OutOpts) {
  const c = toCanvas(d, o)
  // Keep clear of the paper edges: thermal drivers can't print the outer few mm and would cut the bill there.
  const side = Math.max(0, Math.min(12, o.side ?? (o.paper === 58 ? 3 : 5)))
  const wMm = Math.min(c.width / DOTS_PER_MM, o.paper - side * 2)
  const imgH = (c.height / c.width) * wMm
  // A page shorter than it is wide is printed sideways (landscape), so the page is never shorter than the paper is wide.
  const hMm = Math.max(Math.ceil(imgH + 6), o.paper + 2)
  const html = `<!doctype html><meta charset="utf-8"><style>@page{size:${o.paper}mm ${hMm}mm;margin:0}html,body{margin:0;padding:0;background:#fff}img{display:block;margin:2mm auto 0;width:${wMm.toFixed(2)}mm;height:auto}</style><body><img src="${c.toDataURL('image/png')}"></body>`
  return { html, heightMm: hMm }
}

// ---------- templates ----------

export type BillStyle = 'classic' | 'compact' | 'modern' | 'minimal'
export interface ReceiptTemplate {
  style: BillStyle
  logo: boolean
  address: boolean
  phone: boolean
  gstin: boolean
  fssai: boolean
  customer: boolean
  staff: boolean
  rate: boolean
  taxBreakup: boolean
  qr: boolean
  qrText: string
  powered: boolean
  header: string
  footer: string
  kotSize: 'normal' | 'large'
  kotPrices: boolean
  /** Layout: blank characters on each side, blank lines above and below, and text sizes. */
  padding?: number
  topSpace?: number
  bottomSpace?: number
  nameSize?: 'normal' | 'large'
  itemSize?: 'normal' | 'large'
}
export const defaultTemplate: ReceiptTemplate = {
  style: 'classic',
  logo: true,
  address: true,
  phone: true,
  gstin: true,
  fssai: true,
  customer: true,
  staff: true,
  rate: false,
  taxBreakup: true,
  qr: false,
  qrText: '',
  powered: true,
  header: '',
  footer: '',
  kotSize: 'large',
  kotPrices: false,
  padding: 0,
  topSpace: 0,
  bottomSpace: 1,
  nameSize: 'large',
  itemSize: 'normal'
}

/** A doc with the template's side padding; returns it with the width left for text. */
function padded(cols: number, t: ReceiptTemplate) {
  const pad = Math.max(0, Math.min(6, Math.round(t.padding ?? 0), Math.floor((cols - 24) / 2)))
  const d = new Doc(cols - pad * 2)
  d.pad = pad
  for (let i = 0; i < Math.min(4, t.topSpace ?? 0); i++) d.gap()
  return { d, cols: cols - pad * 2 }
}
const endSpace = (d: Doc, t: ReceiptTemplate) => {
  for (let i = 0; i < Math.min(6, t.bottomSpace ?? 0); i++) d.gap()
}

export interface ReceiptOutlet { name: string; address?: string; phone?: string; gstin?: string; fssai?: string; footer?: string; gstRate?: number }
export interface ReceiptBill {
  billNo?: string
  label: string
  at: number
  terminal?: string
  customer?: string
  phone?: string
  staff?: string
  lines: { name: string; qty: number; price: number }[]
  subtotal: number
  discount: number
  discountLabel?: string
  gst: number
  total: number
  payMode?: string
  draft?: boolean
  qr?: string
  /** Printed in a box at the top, for copies, cancelled and refunded bills. */
  mark?: string
  /** Tax lines (CGST/SGST per rate, or IGST). Without them one GST line at the outlet rate is printed. */
  taxes?: { label: string; amount: number; rate: number }[]
  /** Business guest on a B2B tax invoice. */
  buyer?: { gstin: string; name: string }
}
export interface ReceiptKot { no: number | string; station: string; /** Several stations on one ticket: items listed under each station. */ groups?: { station: string; items: ReceiptKot['items'] }[]; label: string; channel: string; at: number; items: { name: string; qty: number; note?: string; price?: number }[]; note?: string; reprint?: boolean; /** Guest on a takeaway or delivery order. */ customer?: string; phone?: string; /** More items for an order already in the kitchen. */ addOn?: boolean }

const money = (n: number) => n.toFixed(2)

export function billDoc(b: ReceiptBill, o: ReceiptOutlet, t: ReceiptTemplate, fullCols: number, hasLogo: boolean) {
  const { d, cols } = padded(fullCols, t)
  const bigName = (t.nameSize ?? 'large') === 'large'
  const ih: 1 | 2 = t.itemSize === 'large' ? 2 : 1
  const when = new Date(b.at)
  const date = when.toLocaleDateString('en-IN')
  const time = when.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
  const s = t.style
  const title = b.draft ? 'PRE-BILL (NOT PAID)' : o.gstin ? 'TAX INVOICE' : 'BILL'

  if (t.logo && hasLogo) d.logo()
  if (s === 'minimal' || s === 'compact' || !bigName) d.center(o.name || 'BiteChez', { bold: true, h: s === 'compact' && bigName ? 2 : 1 })
  else d.center(o.name || 'BiteChez', { bold: true, w: 2, h: 2 })
  if (t.header) d.center(t.header)
  if (s === 'compact') {
    const info = [t.address && o.address, t.phone && o.phone && `Ph ${o.phone}`].filter(Boolean).join(' | ')
    if (info) d.center(info)
    const ids = [t.gstin && o.gstin && `GSTIN ${o.gstin}`, t.fssai && o.fssai && `FSSAI ${o.fssai}`].filter(Boolean).join(' ')
    if (ids) d.center(ids)
  } else if (s !== 'minimal') {
    if (t.address && o.address) d.center(o.address)
    if (t.phone && o.phone) d.center(`Ph ${o.phone}`)
    if (t.gstin && o.gstin) d.center(`GSTIN ${o.gstin}`)
    if (t.fssai && o.fssai) d.center(`FSSAI ${o.fssai}`)
  }
  if (b.mark) d.rule('=').center(`*** ${b.mark} ***`, { bold: true }).rule('=')
  if (s === 'modern') d.gap().center(title, { bold: true }).rule('=')
  else if (s !== 'minimal') d.center(title, { bold: true }).rule()
  else d.rule()

  if (s === 'compact' || s === 'minimal') {
    if (cols >= 42) d.pair(`#${b.billNo ?? 'DRAFT'}  ${b.label}`, `${date} ${time}`)
    else d.pair(`#${b.billNo ?? 'DRAFT'}`, b.label).pair(date, time)
  } else {
    d.pair(`Bill: ${b.billNo ?? 'DRAFT'}`, b.label)
    d.pair(date, time)
  }
  if (t.customer && (b.customer || b.phone)) d.pair(s === 'minimal' ? 'Guest' : 'Customer', [b.customer, b.phone].filter(Boolean).join(' '))
  if (b.buyer) {
    d.pair('Buyer', b.buyer.name)
    d.pair('Buyer GSTIN', b.buyer.gstin)
  }
  if (t.staff && b.staff && s !== 'minimal') d.pair(s === 'compact' ? 'By' : 'Served by', b.staff)
  d.rule(s === 'modern' ? '.' : '-')

  // Items: columns sized from the paper so 58 mm and 80 mm keep the same look.
  const amtW = cols >= 42 ? 10 : 9
  const qtyW = cols >= 42 ? 5 : 4
  // A rate column only fits from about 40 characters; narrower paper shows the rate under the item instead.
  const rateW = t.rate && s !== 'minimal' && cols >= 40 ? 9 : 0
  const nameW = cols - amtW - qtyW - rateW
  if (s === 'minimal') {
    for (const l of b.lines) d.pair(`${l.qty} x ${l.name}`, money(l.qty * l.price), { h: ih })
  } else {
    d.cells([{ s: 'Item', w: nameW }, { s: 'Qty', w: qtyW, align: 'right' }, ...(rateW ? [{ s: 'Rate', w: rateW, align: 'right' as Align }] : []), { s: 'Amount', w: amtW, align: 'right' }], { bold: true })
    if (s === 'modern') d.rule('.')
    for (const l of b.lines) {
      const name = wrap(l.name, nameW - 1)
      d.cells([{ s: name[0], w: nameW }, { s: String(l.qty), w: qtyW, align: 'right' }, ...(rateW ? [{ s: money(l.price), w: rateW, align: 'right' as Align }] : []), { s: money(l.qty * l.price), w: amtW, align: 'right' }], { h: ih })
      for (const more of name.slice(1)) d.cells([{ s: ' ' + more, w: cols }], { h: ih })
      if (!rateW && l.qty > 1 && (s === 'classic' || t.rate)) d.cells([{ s: `  @ ${money(l.price)}`, w: cols }])
    }
  }
  d.rule(s === 'modern' ? '.' : '-')
  const items = b.lines.reduce((a, l) => a + l.qty, 0)
  d.pair(s === 'minimal' ? 'Subtotal' : `Subtotal (${items} item${items === 1 ? '' : 's'})`, money(b.subtotal))
  if (b.discount > 0) d.pair(b.discountLabel || 'Discount', '-' + money(b.discount))
  if (b.gst > 0) {
    const rates = [...new Set((b.taxes ?? []).map((x) => x.rate))]
    const rate = rates.length === 1 ? rates[0] : o.gstRate ?? 5
    // A B2B bill (or one with several GST rates) always shows the full breakup.
    if (b.taxes?.length && (b.buyer || rates.length > 1 || (t.taxBreakup && s !== 'minimal'))) for (const x of b.taxes) d.pair(x.label, money(x.amount))
    else if (t.taxBreakup && s !== 'minimal') {
      d.pair(`CGST @${rate / 2}%`, money(b.gst / 2))
      d.pair(`SGST @${rate / 2}%`, money(b.gst / 2))
    } else d.pair(rates.length > 1 ? 'GST' : `GST @${rate}%`, money(b.gst))
  }
  d.rule(s === 'minimal' ? '-' : '=')
  if (s === 'modern') d.center(`TOTAL  Rs ${money(b.total)}`, { bold: true, w: 2, h: 2 })
  else d.pair('TOTAL', `Rs ${money(b.total)}`, { bold: true, h: s === 'minimal' ? 1 : 2 })
  if (b.payMode) d.pair('Paid by', b.payMode)
  d.rule(s === 'modern' ? '=' : '-')
  const qr = b.qr || (t.qr ? t.qrText : '')
  if (qr) d.qr(qr)
  d.center(t.footer || o.footer || 'Thank you, visit again!', { bold: s === 'modern' })
  if (t.powered) d.center('Powered by BiteChez')
  endSpace(d, t)
  return d
}

/** A refund slip for a paid bill that was cancelled: what was refunded, how much, why. */
export function refundDoc(b: ReceiptBill & { reason?: string; refundAt?: number }, o: ReceiptOutlet, t: ReceiptTemplate, fullCols: number, hasLogo: boolean) {
  const { d, cols } = padded(fullCols, t)
  const fmt = (ms: number) => {
    const w = new Date(ms)
    return `${w.toLocaleDateString('en-IN')} ${w.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`
  }
  if (t.logo && hasLogo) d.logo()
  d.center(o.name || 'BiteChez', { bold: true, h: 2 })
  if (t.address && o.address) d.center(o.address)
  if (t.phone && o.phone) d.center(`Ph ${o.phone}`)
  if (t.gstin && o.gstin) d.center(`GSTIN ${o.gstin}`)
  d.rule('=').center('REFUND RECEIPT', { bold: true, w: 2, h: 2 }).rule('=')
  d.pair('Against bill', b.billNo ?? '-')
  d.pair('Order', b.label)
  d.pair('Billed', fmt(b.at))
  d.pair('Refunded', fmt(b.refundAt ?? Date.now()))
  if (b.customer || b.phone) d.pair('Customer', [b.customer, b.phone].filter(Boolean).join(' '))
  if (b.staff) d.pair('By', b.staff)
  d.rule()
  const amtW = cols >= 42 ? 10 : 9
  const qtyW = cols >= 42 ? 5 : 4
  const nameW = cols - amtW - qtyW
  d.cells([{ s: 'Item', w: nameW }, { s: 'Qty', w: qtyW, align: 'right' }, { s: 'Amount', w: amtW, align: 'right' }], { bold: true })
  for (const l of b.lines) {
    const name = wrap(l.name, nameW - 1)
    d.cells([{ s: name[0], w: nameW }, { s: String(l.qty), w: qtyW, align: 'right' }, { s: money(l.qty * l.price), w: amtW, align: 'right' }])
    for (const more of name.slice(1)) d.cells([{ s: ' ' + more, w: cols }])
  }
  d.rule()
  if (b.discount > 0) d.pair(b.discountLabel || 'Discount', '-' + money(b.discount))
  if (b.gst > 0) {
    if (b.taxes?.length) for (const x of b.taxes) d.pair(x.label, money(x.amount))
    else d.pair(`GST @${o.gstRate ?? 5}%`, money(b.gst))
  }
  d.rule('=')
  d.pair('REFUNDED', `Rs ${money(b.total)}`, { bold: true, h: 2 })
  if (b.payMode) d.pair('Paid by', b.payMode)
  if (b.reason) d.rule().text(`Reason: ${b.reason}`)
  d.rule()
  d.gap().gap().text('Customer signature: ' + '_'.repeat(Math.max(4, cols - 20)))
  endSpace(d, t)
  return d
}

export function kotDoc(k: ReceiptKot, t: ReceiptTemplate, fullCols: number) {
  const { d } = padded(fullCols, t)
  const big = t.kotSize === 'large'
  d.center(`KOT #${k.no}`, { bold: true, w: 2, h: 2 })
  d.center(k.station.toUpperCase(), { bold: true })
  if (k.reprint) d.center('** REPRINT **', { bold: true })
  d.center(k.label, { bold: true, w: 2, h: 2 })
  if (k.addOn) d.center('++ ADDED ITEMS ++', { bold: true })
  if (k.customer || k.phone) d.center([k.customer, k.phone].filter(Boolean).join(' - '), { bold: true })
  d.center(`${new Date(k.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} - ${k.channel}`)
  d.rule()
  const line = (it: ReceiptKot['items'][number]) => {
    if (t.kotPrices && it.price != null) d.pair(`${it.qty} x ${it.name}`, money(it.qty * it.price), { bold: true, h: big ? 2 : 1 })
    else d.text(`${it.qty} x ${it.name}`, { bold: true, h: big ? 2 : 1 })
    if (it.note) d.text(`   >> ${it.note}`)
  }
  if (k.groups && k.groups.length > 1)
    k.groups.forEach((g, i) => {
      if (i) d.text('')
      d.text(`-- ${g.station.toUpperCase()} --`)
      g.items.forEach(line)
    })
  else k.items.forEach(line)
  const count = k.items.reduce((a, it) => a + it.qty, 0)
  if (k.items.length > 1) d.rule().pair('Items', String(count), { bold: true })
  if (k.note) d.rule().text(`NOTE: ${k.note}`, { bold: true })
  d.rule()
  endSpace(d, t)
  return d
}

export function testDoc(name: string, how: string, paper: Paper, cols: number, hasLogo: boolean) {
  const d = new Doc(cols)
  if (hasLogo) d.logo()
  d.center('BiteChez', { bold: true, w: 2, h: 2 }).center('Printer test', { bold: true }).rule()
  d.pair('Printer', name)
  d.pair('Connection', how)
  d.pair('Paper', `${paper} mm, ${cols} characters`)
  d.pair('Time', new Date().toLocaleString('en-IN'))
  d.rule()
  d.text('Normal text 0123456789')
  d.text('Bold text', { bold: true })
  d.text('Large', { w: 2, h: 2 })
  d.text('Hindi: धन्यवाद (prints in image mode)')
  d.rule()
  const ruler = '1234567890'.repeat(Math.ceil(cols / 10)).slice(0, cols)
  d.text(ruler)
  d.center('The line above should fill the paper exactly.')
  d.qr('https://bitechez.com')
  d.center('If you can read this, printing works.')
  return d
}
