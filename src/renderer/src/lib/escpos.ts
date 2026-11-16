// Small ESC/POS encoder for 58 mm and 80 mm thermal printers (Epson, TVS, Everycom, Rugtek, Xprinter and other
// ESC/POS compatible models). Text is sent as plain ASCII: the rupee sign becomes "Rs" and other symbols are dropped.

export type Paper = 58 | 80
export const colsFor = (paper: Paper, font: 'a' | 'b' = 'a') => (paper === 58 ? (font === 'a' ? 32 : 42) : font === 'a' ? 48 : 64)

const ascii = (s: string) =>
  s
    .replace(/₹/g, 'Rs ')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/×/g, 'x')
    .replace(/·/g, '-')
    .normalize('NFKD')
    .replace(/[^\x20-\x7e\n]/g, '')

export class Esc {
  private out: number[] = []
  constructor(public paper: Paper = 80) {
    this.raw(0x1b, 0x40) // initialise
  }
  get cols() {
    return colsFor(this.paper)
  }
  raw(...b: number[]) {
    this.out.push(...b)
    return this
  }
  text(s: string) {
    for (const ch of ascii(s)) this.out.push(ch.charCodeAt(0))
    return this
  }
  line(s = '') {
    return this.text(s).raw(0x0a)
  }
  align(a: 'left' | 'center' | 'right') {
    return this.raw(0x1b, 0x61, a === 'left' ? 0 : a === 'center' ? 1 : 2)
  }
  bold(on = true) {
    return this.raw(0x1b, 0x45, on ? 1 : 0)
  }
  /** 1 = normal, 2 = double width and height. */
  size(w: 1 | 2, h: 1 | 2 = w) {
    return this.raw(0x1d, 0x21, ((w - 1) << 4) | (h - 1))
  }
  rule(ch = '-') {
    return this.line(ch.repeat(this.cols))
  }
  /** Left text and right text on one line, wrapping the left side when it is long. */
  pair(left: string, right: string, width = this.cols) {
    const l = ascii(left)
    const r = ascii(right)
    const room = Math.max(4, width - r.length - 1)
    const parts = wrap(l, room)
    parts.forEach((p, i) => this.line(i === parts.length - 1 ? p.padEnd(width - r.length) + r : p))
    return this
  }
  wrapLine(s: string) {
    for (const p of wrap(ascii(s), this.cols)) this.line(p)
    return this
  }
  feed(n = 1) {
    return this.raw(0x1b, 0x64, n)
  }
  cut() {
    return this.feed(3).raw(0x1d, 0x56, 0x42, 0x00)
  }
  /** Kicks the cash drawer on pin 2. */
  drawer() {
    return this.raw(0x1b, 0x70, 0x00, 0x19, 0xfa)
  }
  beep() {
    return this.raw(0x1b, 0x42, 0x02, 0x02)
  }
  qr(data: string, size = 6) {
    const d = Array.from(new TextEncoder().encode(data))
    const len = d.length + 3
    return this.raw(0x1d, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00)
      .raw(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, size)
      .raw(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31)
      .raw(0x1d, 0x28, 0x6b, len & 0xff, len >> 8, 0x31, 0x50, 0x30, ...d)
      .raw(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30)
  }
  bytes() {
    return new Uint8Array(this.out)
  }
}

export function wrap(s: string, width: number) {
  const words = s.split(/\s+/)
  const lines: string[] = []
  let cur = ''
  for (let w of words) {
    while (w.length > width) {
      if (cur) (lines.push(cur), (cur = ''))
      lines.push(w.slice(0, width))
      w = w.slice(width)
    }
    if (!cur) cur = w
    else if (cur.length + 1 + w.length <= width) cur += ' ' + w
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

// ---------- receipt layouts ----------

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
}
export interface ReceiptKot { no: number; station: string; label: string; channel: string; at: number; items: { name: string; qty: number; note?: string }[]; note?: string; reprint?: boolean }

const money = (n: number) => n.toFixed(2)

export function billBytes(b: ReceiptBill, o: ReceiptOutlet, opt: { paper: Paper; cut?: boolean; drawer?: boolean }) {
  const e = new Esc(opt.paper)
  const when = new Date(b.at)
  e.align('center').bold().size(2).line(o.name || 'BiteChez').size(1).bold(false)
  if (o.address) e.wrapLine(o.address)
  if (o.phone) e.line(`Ph ${o.phone}`)
  if (o.gstin) e.line(`GSTIN ${o.gstin}`)
  if (o.fssai) e.line(`FSSAI ${o.fssai}`)
  e.bold().line(b.draft ? 'PRE-BILL (NOT PAID)' : 'TAX INVOICE').bold(false)
  e.align('left').rule()
  e.pair(`Bill ${b.billNo ?? 'DRAFT'}`, b.label)
  e.pair(when.toLocaleDateString('en-IN'), when.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }))
  if (b.customer || b.phone) e.pair('Customer', [b.customer, b.phone].filter(Boolean).join(' '))
  if (b.staff) e.pair('Served by', b.staff)
  e.rule()
  const w = e.cols
  const amtW = 10
  const qtyW = 4
  e.bold().line('Item'.padEnd(w - amtW - qtyW) + 'Qty'.padStart(qtyW) + 'Amount'.padStart(amtW)).bold(false)
  for (const l of b.lines) {
    const name = wrap(l.name, w - amtW - qtyW - 1)
    name.forEach((n, i) =>
      e.line(i === 0 ? n.padEnd(w - amtW - qtyW) + String(l.qty).padStart(qtyW) + money(l.qty * l.price).padStart(amtW) : n)
    )
    if (l.qty > 1) e.line(`  @ ${money(l.price)}`)
  }
  e.rule()
  e.pair('Subtotal', money(b.subtotal))
  if (b.discount > 0) e.pair(b.discountLabel || 'Discount', '-' + money(b.discount))
  if (b.gst > 0) {
    const half = b.gst / 2
    const r = (o.gstRate ?? 5) / 2
    e.pair(`CGST @${r}%`, money(half))
    e.pair(`SGST @${r}%`, money(half))
  }
  e.rule('=')
  e.bold().size(1, 2).pair('TOTAL', `Rs ${money(b.total)}`).size(1).bold(false)
  if (b.payMode) e.pair('Paid by', b.payMode)
  e.rule()
  e.align('center')
  if (b.qr) e.qr(b.qr, opt.paper === 58 ? 4 : 6).line()
  e.wrapLine(o.footer || 'Thank you, visit again!')
  e.line('Powered by BiteChez')
  if (opt.drawer) e.drawer()
  if (opt.cut !== false) e.cut()
  else e.feed(4)
  return e.bytes()
}

export function kotBytes(k: ReceiptKot, opt: { paper: Paper; cut?: boolean; beep?: boolean }) {
  const e = new Esc(opt.paper)
  if (opt.beep) e.beep()
  e.align('center').bold().size(2).line(`KOT #${k.no}`).size(1)
  e.line(k.station.toUpperCase()).bold(false)
  if (k.reprint) e.line('** REPRINT **')
  e.size(2, 2).bold().line(k.label).size(1).bold(false)
  e.line(`${new Date(k.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} - ${k.channel}`)
  e.align('left').rule()
  for (const it of k.items) {
    e.bold().size(1, 2).wrapLine(`${it.qty} x ${it.name}`).size(1).bold(false)
    if (it.note) e.wrapLine(`   >> ${it.note}`)
  }
  if (k.note) e.rule().bold().wrapLine(`NOTE: ${k.note}`).bold(false)
  e.rule()
  if (opt.cut !== false) e.cut()
  else e.feed(4)
  return e.bytes()
}

export function testBytes(name: string, paper: Paper, how: string) {
  const e = new Esc(paper)
  e.align('center').bold().size(2).line('BiteChez').size(1).line('Printer test').bold(false)
  e.rule().align('left')
  e.pair('Printer', name)
  e.pair('Connection', how)
  e.pair('Paper', `${paper} mm (${colsFor(paper)} columns)`)
  e.pair('Time', new Date().toLocaleString('en-IN'))
  e.rule()
  e.line('Normal text 0123456789')
  e.bold().line('Bold text').bold(false)
  e.size(2).line('Large').size(1)
  e.align('center').qr('https://bitechez.com', paper === 58 ? 4 : 5).line().line('If you can read this, printing works.')
  return e.cut().bytes()
}

/** The same receipt as plain HTML, for printers installed in Windows/macOS and the browser print dialog. */
export function receiptHtml(lines: string[], paper: Paper) {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  return `<!doctype html><meta charset="utf-8"><style>@page{size:${paper}mm auto;margin:0}body{margin:0;padding:2mm 3mm;font:${paper === 58 ? 10 : 11.5}px/1.35 'Courier New',monospace;color:#000;white-space:pre}</style><body>${lines.map(esc).join('\n')}</body>`
}

/** Turns ESC/POS bytes back into plain text lines (used for the HTML fallback and the on-screen preview). */
export function previewLines(bytes: Uint8Array) {
  const out: string[] = []
  let cur = ''
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i]
    if (b === 0x1b || b === 0x1d) {
      const c = bytes[i + 1]
      if (b === 0x1d && c === 0x28) {
        const len = bytes[i + 3] | (bytes[i + 4] << 8)
        i += 4 + len
        continue
      }
      if (b === 0x1b && c === 0x70) (i += 4)
      else if (b === 0x1d && c === 0x56) (i += 3)
      else if (b === 0x1b && c === 0x42) (i += 3)
      else if (b === 0x1b && c === 0x40) (i += 1)
      else i += 2
      continue
    }
    if (b === 0x0a) (out.push(cur), (cur = ''))
    else if (b >= 0x20 && b < 0x7f) cur += String.fromCharCode(b)
  }
  if (cur) out.push(cur)
  return out
}
