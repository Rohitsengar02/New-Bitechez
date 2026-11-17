// A small PDF writer for bills and owner reports sent on WhatsApp. Courier, so columns line up,
// and no library: the file opens in any PDF viewer and on every phone.

export type PdfLine = { text: string; bold?: boolean }

const ascii = (s: string) => s.replace(/₹/g, 'Rs.').replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/•/g, '*').replace(/[^\x20-\x7e]/g, '?')
const esc = (s: string) => ascii(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')

export const money = (n: number) => (Math.round(n * 100) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const rupees = (n: number) => 'Rs. ' + Math.round(n).toLocaleString('en-IN')

/** Text helpers for a fixed number of characters per line. */
export function cols(W: number) {
  const center = (s: string) => {
    const t = ascii(s).slice(0, W)
    return ' '.repeat(Math.max(0, Math.floor((W - t.length) / 2))) + t
  }
  const row = (l: string, r: string) => {
    const right = ascii(r)
    const left = ascii(l).slice(0, Math.max(0, W - right.length - 1))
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
  /** A table row: each cell padded to its width; negative width aligns right. */
  const table = (cells: (string | number)[], widths: number[]) =>
    cells.map((c, i) => {
      const w = Math.abs(widths[i])
      const t = ascii(String(c)).slice(0, w)
      return widths[i] < 0 ? t.padStart(w) : t.padEnd(w)
    }).join(' ')
  return { center, row, wrap, table, rule: (ch = '-') => ({ text: ch.repeat(W) }) }
}

/**
 * Builds a PDF. Each document is one or more pages; a document longer than `pageLines`
 * flows onto further pages. `receipt` pages are as tall as their content (one page per bill).
 */
export function textPdf(docs: PdfLine[][], o: { chars: number; receipt?: boolean; pageLines?: number; footer?: string }): Buffer {
  const objs: string[] = []
  const add = (s: string) => (objs.push(s), objs.length)
  const catalog = add('')
  const pagesId = add('')
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>')
  const bold = add('<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>')
  const kids: number[] = []
  const size = 9
  const lh = 12
  const width = Math.ceil(o.chars * size * 0.6 + 48)
  const per = o.pageLines ?? 62
  for (const doc of docs) {
    const pages: PdfLine[][] = []
    if (o.receipt) pages.push(doc)
    else for (let i = 0; i < doc.length || i === 0; i += per) pages.push(doc.slice(i, i + per))
    pages.forEach((lines, pi) => {
      const height = o.receipt ? lines.length * lh + 56 : per * lh + 80
      let y = height - 32
      const parts = lines.map((l) => {
        const s = `BT /${l.bold ? 'F2' : 'F1'} ${size} Tf 24 ${y} Td (${esc(l.text)}) Tj ET`
        y -= lh
        return s
      })
      if (!o.receipt && pages.length > 1) parts.push(`BT /F1 7 Tf 24 20 Td (${esc(`${o.footer ?? ''}  Page ${pi + 1} of ${pages.length}`.trim())}) Tj ET`)
      const body = parts.join('\n')
      const content = add(`<< /Length ${Buffer.byteLength(body, 'latin1')} >>\nstream\n${body}\nendstream`)
      kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 ${font} 0 R /F2 ${bold} 0 R >> >> /Contents ${content} 0 R >>`))
    })
  }
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`
  objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`
  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  objs.forEach((ob, i) => {
    offsets.push(Buffer.byteLength(out, 'latin1'))
    out += `${i + 1} 0 obj\n${ob}\nendobj\n`
  })
  const xref = Buffer.byteLength(out, 'latin1')
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((x) => `${String(x).padStart(10, '0')} 00000 n \n`).join('')}`
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF`
  return Buffer.from(out, 'latin1')
}
