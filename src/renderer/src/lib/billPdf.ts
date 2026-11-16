// A small PDF writer for guest bills: one receipt-sized page per bill, in Courier so columns line up.
// No library needed, and the file opens in any PDF viewer or prints like the counter's thermal bill.

export type PdfBill = {
  id: string
  bill_no: string
  channel?: string
  table_id?: string | null
  lines: { name: string; qty: number; price: number }[]
  subtotal: number
  discount: number
  tax: number
  total: number
  pay_mode?: string
  paid_at: string | number
}
export type PdfOutlet = { name: string; address?: string; phone?: string; gstin?: string; fssai?: string; legalName?: string }

const W = 48 // characters per line
const ascii = (s: string) => s.replace(/₹/g, 'Rs.').replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\x20-\x7e]/g, '?')
const esc = (s: string) => ascii(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
const money = (n: number) => (Math.round(n * 100) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const center = (s: string) => {
  const t = ascii(s).slice(0, W)
  return ' '.repeat(Math.max(0, Math.floor((W - t.length) / 2))) + t
}
const row = (l: string, r: string) => {
  const right = ascii(r)
  const left = ascii(l).slice(0, W - right.length - 1)
  return left + ' '.repeat(Math.max(1, W - left.length - right.length)) + right
}
const wrap = (s: string, w = W) => {
  const out: string[] = []
  let cur = ''
  for (const word of ascii(s).split(/\s+/)) {
    if ((cur + ' ' + word).trim().length > w) (cur && out.push(cur), (cur = word.slice(0, w)))
    else cur = (cur + ' ' + word).trim()
  }
  if (cur) out.push(cur)
  return out
}

type Line = { text: string; bold?: boolean }

function billLines(b: PdfBill, o: PdfOutlet, guest: { name: string; phone: string }): Line[] {
  const L: Line[] = []
  const rule = { text: '-'.repeat(W) }
  L.push({ text: center(o.name || 'Restaurant'), bold: true })
  if (o.legalName && o.legalName !== o.name) L.push({ text: center(o.legalName) })
  for (const a of wrap(o.address ?? '', W)) L.push({ text: center(a) })
  if (o.phone) L.push({ text: center(`Phone ${o.phone}`) })
  if (o.gstin) L.push({ text: center(`GSTIN ${o.gstin}`) })
  if (o.fssai) L.push({ text: center(`FSSAI ${o.fssai}`) })
  L.push(rule)
  L.push({ text: center('TAX INVOICE'), bold: true })
  L.push({ text: row(`Bill ${b.bill_no || b.id.slice(-6)}`, new Date(b.paid_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })) })
  L.push({ text: row(b.table_id ? `Table ${b.table_id}` : b.channel || '', b.pay_mode ? `Paid by ${b.pay_mode}` : '') })
  L.push({ text: row(`Guest ${guest.name || ''}`.trim(), `+91 ${guest.phone}`) })
  L.push(rule)
  L.push({ text: row('Item', 'Qty      Amount'), bold: true })
  for (const l of b.lines) {
    const amt = money(l.qty * l.price)
    const name = wrap(l.name, W - 18)
    L.push({ text: row(name[0] ?? '', `${String(l.qty).padStart(3)} ${amt.padStart(11)}`) })
    for (const more of name.slice(1)) L.push({ text: `  ${more}` })
  }
  L.push(rule)
  L.push({ text: row('Subtotal', money(b.subtotal)) })
  if (b.discount) L.push({ text: row('Discount', `-${money(b.discount)}`) })
  if (b.tax) {
    L.push({ text: row('CGST', money(b.tax / 2)) })
    L.push({ text: row('SGST', money(b.tax / 2)) })
  }
  L.push({ text: row('TOTAL (Rs.)', money(b.total)), bold: true })
  L.push(rule)
  L.push({ text: center('Thank you. Visit again!') })
  L.push({ text: center('Bill made with BiteChez POS') })
  return L
}

/** Builds a PDF with one page per bill. */
export function billsPdf(bills: PdfBill[], outlet: PdfOutlet, guest: { name: string; phone: string }): Blob {
  const objs: string[] = []
  const add = (s: string) => (objs.push(s), objs.length)
  const catalog = add('') // filled in at the end
  const pagesId = add('')
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>')
  const bold = add('<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>')
  const kids: number[] = []
  const size = 9
  const lh = 12
  const width = Math.ceil(W * size * 0.6 + 40)
  for (const b of bills) {
    const lines = billLines(b, outlet, guest)
    const height = lines.length * lh + 50
    let y = height - 30
    const body = lines.map((l) => {
      const s = `BT /${l.bold ? 'F2' : 'F1'} ${size} Tf 20 ${y} Td (${esc(l.text)}) Tj ET`
      y -= lh
      return s
    }).join('\n')
    const content = add(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`)
    kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 ${font} 0 R /F2 ${bold} 0 R >> >> /Contents ${content} 0 R >>`))
  }
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`
  objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`
  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  objs.forEach((o, i) => {
    offsets.push(out.length)
    out += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = out.length
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF`
  return new Blob([out], { type: 'application/pdf' })
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}
