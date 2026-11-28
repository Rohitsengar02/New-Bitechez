import { downloadBlob } from './billPdf'

// Excel and PDF downloads for reports, GST returns, attendance and payslips. The libraries load only
// when someone downloads, so they never slow down the POS.

export type XCell = string | number | null
export interface XSheet { name: string; rows: XCell[][]; widths?: number[]; title?: string }

const safe = (s: string) => s.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31)

/** One .xlsx file with a sheet per table. The first row of each sheet is the bold header. */
export async function downloadXlsx(fileName: string, sheets: XSheet[]) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  const data = sheets.map((s) => {
    const rows = s.rows.map((r, i) =>
      r.map((v) => {
        if (i === 0) return { value: v ?? '', fontWeight: 'bold' as const, backgroundColor: '#E8F7EF' }
        if (typeof v === 'number') return { value: v, type: Number, format: Number.isInteger(v) ? '#,##0' : '#,##0.00' }
        return { value: v ?? '' }
      })
    )
    if (s.title) rows.unshift([{ value: s.title, fontWeight: 'bold' as const, backgroundColor: '#FFFFFF' }])
    return { data: rows, sheet: safe(s.name), columns: (s.widths ?? s.rows[0]?.map(() => 16) ?? []).map((width) => ({ width })), stickyRowsCount: s.title ? 2 : 1 }
  })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const blob = await writeXlsxFile(data as any).toBlob()
  downloadBlob(blob, fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`)
}

export interface PdfTable { title?: string; head: string[]; body: XCell[][]; foot?: XCell[]; numeric?: number[] }
export interface PdfDoc {
  fileName: string
  title: string
  subtitle?: string
  /** Lines under the title: business name, GSTIN, period… */
  meta?: string[]
  /** Big figures at the top. */
  stats?: [string, string][]
  tables: PdfTable[]
  note?: string
  landscape?: boolean
}

// The PDF fonts have no rupee sign, so amounts use "Rs." there.
const pdfText = (v: XCell) => (v === null ? '' : String(v).replace(/₹/g, 'Rs. ').replace(/[–—]/g, '-').replace(/[^\x20-\x7e\n]/g, ''))

export async function downloadPdf(d: PdfDoc) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const doc = new jsPDF({ orientation: d.landscape ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' })
  const W = doc.internal.pageSize.getWidth()
  const M = 36
  // Header band in BiteChez green.
  doc.setFillColor(5, 150, 82)
  doc.rect(0, 0, W, 64, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(18)
  doc.text(pdfText(d.title), M, 30)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  if (d.subtitle) doc.text(pdfText(d.subtitle), M, 48)
  doc.setFont('helvetica', 'bold')
  doc.text('BiteChez POS', W - M, 30, { align: 'right' })
  doc.setTextColor(30, 41, 37)
  let y = 84
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.5)
  for (const line of d.meta ?? []) {
    doc.text(pdfText(line), M, y)
    y += 13
  }
  if (d.stats?.length) {
    y += 6
    const n = d.stats.length
    const gap = 8
    const w = (W - M * 2 - gap * (n - 1)) / n
    d.stats.forEach(([label, value], i) => {
      const x = M + i * (w + gap)
      doc.setFillColor(240, 247, 243)
      doc.roundedRect(x, y, w, 44, 6, 6, 'F')
      doc.setFontSize(8)
      doc.setTextColor(110, 125, 119)
      doc.text(pdfText(label), x + 8, y + 15)
      doc.setFontSize(12.5)
      doc.setFont('helvetica', 'bold')
      doc.setTextColor(30, 41, 37)
      doc.text(pdfText(value), x + 8, y + 33)
      doc.setFont('helvetica', 'normal')
    })
    y += 60
  }
  for (const t of d.tables) {
    if (t.title) {
      if (y > doc.internal.pageSize.getHeight() - 80) (doc.addPage(), (y = 40))
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(11)
      doc.text(pdfText(t.title), M, y + 4)
      doc.setFont('helvetica', 'normal')
      y += 12
    }
    const num = new Set(t.numeric ?? [])
    autoTable(doc, {
      startY: y,
      margin: { left: M, right: M },
      head: [t.head.map(pdfText)],
      body: t.body.map((r) => r.map(pdfText)),
      foot: t.foot ? [t.foot.map(pdfText)] : undefined,
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 4, lineColor: [226, 232, 229], lineWidth: 0.5, textColor: [30, 41, 37] },
      headStyles: { fillColor: [5, 150, 82], textColor: [255, 255, 255], fontStyle: 'bold' },
      footStyles: { fillColor: [240, 247, 243], textColor: [30, 41, 37], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [250, 252, 251] },
      columnStyles: Object.fromEntries([...num].map((i) => [i, { halign: 'right' as const }])),
      didParseCell: (c) => {
        if (num.has(c.column.index)) c.cell.styles.halign = 'right'
      }
    })
    y = ((doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY ?? y) + 22
  }
  if (d.note) {
    doc.setFontSize(8)
    doc.setTextColor(110, 125, 119)
    doc.text(doc.splitTextToSize(pdfText(d.note), W - M * 2), M, Math.min(y, doc.internal.pageSize.getHeight() - 40))
  }
  const pages = doc.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i)
    doc.setFontSize(7.5)
    doc.setTextColor(140, 150, 146)
    const H = doc.internal.pageSize.getHeight()
    doc.text(`Generated ${new Date().toLocaleString('en-IN')} · BiteChez POS`.replace(/·/g, '-'), M, H - 18)
    doc.text(`Page ${i} of ${pages}`, W - M, H - 18, { align: 'right' })
  }
  downloadBlob(doc.output('blob'), d.fileName.endsWith('.pdf') ? d.fileName : `${d.fileName}.pdf`)
}

export const money2 = (n: number) => Math.round(n * 100) / 100
export const rs = (n: number, dec = 2) => `₹${n.toLocaleString('en-IN', { minimumFractionDigits: dec, maximumFractionDigits: dec })}`
