import { useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { Receipt, FileSpreadsheet, FileText, Building2, Bike, Hash, CalendarRange, Ban, Search, Info, Landmark } from 'lucide-react'
import { usePos } from '@/store/pos'
import { useOps } from '@/store/ops'
import { useAccount } from '@/store/account'
import { Segmented, Button, SectionTitle, Badge, inputCls } from '@/components/ui'
import { cn, inr } from '@/lib/format'
import { gstReport, periodRange, STATES, stateOf, type GstReport as R } from '@/lib/gst'
import { downloadXlsx, downloadPdf, rs, type XCell } from '@/lib/exporters'
import { useShow } from '@/lib/access'
import { can } from '@/lib/roles'
import { staff } from '@/data/seed'

type Period = 'today' | 'yesterday' | 'week' | 'month' | 'lastmonth' | 'quarter' | 'fy' | 'lastfy' | 'custom'
type View = 'summary' | 'rates' | 'hsn' | 'b2b' | 'days' | 'bills'
const periods: { value: Period; label: string }[] = [
  { value: 'today', label: 'Today' }, { value: 'yesterday', label: 'Yesterday' }, { value: 'week', label: 'This week' }, { value: 'month', label: 'This month' },
  { value: 'lastmonth', label: 'Last month' }, { value: 'quarter', label: 'Quarter' }, { value: 'fy', label: 'This FY' }, { value: 'lastfy', label: 'Last FY' }, { value: 'custom', label: 'Custom' }
]
const n2 = (n: number) => Math.round(n * 100) / 100
const fmtDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })

export function GstReport() {
  const orders = usePos((s) => s.orders)
  const outlet = useOps((s) => s.outlet)
  const account = useAccount((s) => s.account)
  const staffId = usePos((s) => s.staffId)
  const me = staff.find((s) => s.id === staffId)
  const canExport = useShow('reports.export') && !!me && can(me, 'reports.export')
  const [period, setPeriod] = useState<Period>('month')
  const [custom, setCustom] = useState<[string, string]>(() => periodRange('month'))
  const [view, setView] = useState<View>('summary')
  const [q, setQ] = useState('')
  const [from, to] = period === 'custom' ? custom : periodRange(period)
  const gstin = (outlet.gstin || account?.business?.gstin || '').toUpperCase()
  const legal = account?.business?.legalName || account?.restaurant.name || outlet.name
  const r = useMemo(() => gstReport(orders, from, to, gstin), [orders, from, to, gstin])
  const st = stateOf(gstin)
  const label = from === to ? fmtDate(from) : `${fmtDate(from)} – ${fmtDate(to)}`
  const composition = account?.business?.gstScheme === 'Composition'

  const exportXlsx = async () => {
    if (!(await usePos.getState().requestApproval('reports.export', `Download GST report ${label}`))) return
    await downloadXlsx(`gst-${from}-to-${to}`, sheets(r, legal, gstin, label))
  }
  const exportPdf = async () => {
    if (!(await usePos.getState().requestApproval('reports.export', `Download GST report ${label}`))) return
    await downloadPdf(pdf(r, legal, gstin, label, outlet.address))
  }

  const bills = r.bills.filter((b) => !q || `${b.o.billNo} ${b.o.buyer?.gstin ?? ''} ${b.o.buyer?.name ?? ''} ${b.o.customer ?? ''}`.toLowerCase().includes(q.toLowerCase()))

  return (
    <div className="space-y-4">
      <div className="card p-3">
        <div className="flex flex-wrap items-center gap-2">
          <CalendarRange size={16} className="text-ink-400" />
          <select value={period} onChange={(e) => setPeriod(e.target.value as Period)} className={cn(inputCls, 'h-9 w-36')} aria-label="Period">
            {periods.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
          {period === 'custom' && (
            <>
              <input type="date" value={custom[0]} max={custom[1]} onChange={(e) => setCustom([e.target.value, custom[1]])} className={cn(inputCls, 'h-9 w-40')} aria-label="From" />
              <span className="text-ink-300">to</span>
              <input type="date" value={custom[1]} min={custom[0]} onChange={(e) => setCustom([custom[0], e.target.value])} className={cn(inputCls, 'h-9 w-40')} aria-label="To" />
            </>
          )}
          <span className="text-[13px] font-semibold text-ink-500">{label}</span>
          {canExport && (
            <div className="ml-auto flex gap-2">
              <Button size="sm" onClick={() => void exportXlsx()}><FileSpreadsheet size={14} /> Excel</Button>
              <Button size="sm" tone="primary" onClick={() => void exportPdf()}><FileText size={14} /> PDF</Button>
            </div>
          )}
        </div>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-ink-500">
          <span><b className="text-ink-700">{legal}</b></span>
          <span>GSTIN {gstin ? <b className="font-mono text-ink-700">{gstin}</b> : <span className="font-semibold text-saffron-600">not set (Settings › Outlet & bill)</span>}</span>
          {st && <span>State {st} · {STATES[st]}</span>}
          <span>Default rate {outlet.gstRate}%</span>
        </div>
      </div>

      {composition && <p className="flex gap-2 rounded-xl bg-saffron-50 p-3 text-xs text-saffron-700 ring-1 ring-saffron-100"><Info size={14} className="mt-0.5 shrink-0" />You are under the composition scheme: you cannot charge GST on bills and file CMP-08 on turnover instead. The turnover figures below still help with that.</p>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {([
          ['Taxable value', r.all.taxable],
          ['CGST', r.all.cgst],
          ['SGST / UTGST', r.all.sgst],
          ['IGST', r.all.igst],
          ['GST you pay', r.own.tax],
          ['Invoice value', r.all.total]
        ] as const).map(([l, v], i) => (
          <motion.div key={l} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }} className={cn('card p-3', l === 'GST you pay' && 'ring-2 ring-brand-300')}>
            <div className="text-[11px] font-semibold text-ink-400">{l}</div>
            <div className="mt-0.5 text-lg font-extrabold tabular">{inr(v, 2)}</div>
          </motion.div>
        ))}
      </div>

      <Segmented id="gst-view" value={view} onChange={setView} options={[
        { value: 'summary', label: <><Landmark size={14} /> GSTR-3B</> },
        { value: 'rates', label: <><Receipt size={14} /> Rate-wise</>, count: r.byRate.length },
        { value: 'hsn', label: <><Hash size={14} /> HSN / SAC</>, count: r.hsn.length },
        { value: 'b2b', label: <><Building2 size={14} /> B2B</>, count: r.bySupply.B2B.bills },
        { value: 'days', label: <><CalendarRange size={14} /> Day-wise</>, count: r.byDay.length },
        { value: 'bills', label: <><FileText size={14} /> Bills</>, count: r.bills.length }
      ]} />

      {view === 'summary' && (
        <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
          <div className="card overflow-hidden">
            <div className="p-4 pb-2"><SectionTitle icon={<Landmark size={18} />}>GSTR-3B · Table 3.1 outward supplies</SectionTitle></div>
            <Table
              head={['Nature of supply', 'Taxable', 'IGST', 'CGST', 'SGST']}
              rows={[
                ['(a) Outward taxable supplies (other than zero, nil, exempt)', n2(r.own.taxable - r.nil.taxable), r.own.igst, r.own.cgst, r.own.sgst],
                ['(c) Nil rated / exempted', r.nil.taxable, 0, 0, 0],
                ['3.1.1 (ii) Supplies through e-commerce operator, s.9(5)', r.bySupply.ECO.taxable, 0, 0, 0]
              ]}
              money={[1, 2, 3, 4]}
            />
            <p className="flex gap-2 p-4 pt-2 text-[11.5px] text-ink-400"><Bike size={14} className="mt-0.5 shrink-0" />Swiggy and Zomato orders are shown separately: the app collects and pays their 5% GST, so it is not added to your liability.</p>
          </div>
          <div className="space-y-4">
            <div className="card p-4">
              <SectionTitle icon={<Receipt size={18} />}>By type of supply</SectionTitle>
              {([['B2C (guests)', r.bySupply.B2C], ['B2B (with GSTIN)', r.bySupply.B2B], ['Swiggy / Zomato · s.9(5)', r.bySupply.ECO]] as const).map(([l, a]) => (
                <div key={l} className="flex items-center justify-between border-t border-ink-50 py-2 text-[13px] first:border-0">
                  <span className="font-semibold">{l} <span className="text-[11px] font-normal text-ink-400">· {a.bills} bills</span></span>
                  <span className="text-right tabular"><b>{inr(a.total, 2)}</b><span className="block text-[11px] text-ink-400">GST {inr(a.tax, 2)}</span></span>
                </div>
              ))}
            </div>
            <div className="card p-4">
              <SectionTitle icon={<FileText size={18} />}>Documents issued (GSTR-1 Table 13)</SectionTitle>
              {r.docs.map((d) => (
                <div key={d.series} className="border-t border-ink-50 py-2 text-[12.5px] first:border-0">
                  <div className="flex justify-between"><span className="font-mono font-semibold">{d.series}</span><span className="tabular">{d.total} bills{d.cancelled ? <span className="text-rose-600"> · {d.cancelled} cancelled</span> : null}</span></div>
                  <div className="text-[11px] text-ink-400">{d.from} → {d.to}</div>
                </div>
              ))}
              {!r.docs.length && <p className="text-sm text-ink-400">No bills in this period.</p>}
              {r.credit.length > 0 && (
                <div className="mt-2 flex items-center justify-between rounded-xl bg-rose-50 p-2.5 text-[12.5px] text-rose-700"><span className="flex items-center gap-1.5 font-semibold"><Ban size={13} /> {r.credit.length} refunded bills (credit notes)</span><span className="font-bold tabular">{inr(r.creditAgg.total, 2)}</span></div>
              )}
            </div>
          </div>
        </div>
      )}

      {view === 'rates' && (
        <div className="grid gap-4 xl:grid-cols-2">
          <div className="card overflow-hidden">
            <div className="p-4 pb-2"><SectionTitle>All bills by GST rate</SectionTitle></div>
            <Table head={['Rate', 'Bills', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total']} rows={r.byRate.map((x) => [`${x.rate}%`, x.bills, x.taxable, x.cgst, x.sgst, x.igst, x.total])} foot={['Total', r.all.bills, r.all.taxable, r.all.cgst, r.all.sgst, r.all.igst, r.all.total]} money={[2, 3, 4, 5, 6]} />
          </div>
          <div className="card overflow-hidden">
            <div className="p-4 pb-2"><SectionTitle>B2C small · GSTR-1 Table 7</SectionTitle></div>
            <Table head={['Place of supply', 'Rate', 'Taxable', 'CGST', 'SGST']} rows={r.b2csByRate.map((x) => [x.pos || '—', `${x.rate}%`, x.taxable, x.cgst, x.sgst])} money={[2, 3, 4]} />
            <div className="p-4 pt-2"><SectionTitle>By payment mode</SectionTitle></div>
            <Table head={['Mode', 'Bills', 'Taxable', 'GST', 'Total']} rows={r.byMode.map((x) => [x.mode, x.bills, x.taxable, x.tax, x.total])} money={[2, 3, 4]} />
          </div>
        </div>
      )}

      {view === 'hsn' && (
        <div className="card overflow-hidden">
          <div className="p-4 pb-2"><SectionTitle icon={<Hash size={18} />}>HSN / SAC summary · GSTR-1 Table 12</SectionTitle><p className="-mt-1 text-xs text-ink-400">Restaurant food is SAC 996331. Set a different HSN on an item (packaged water, aerated drinks…) in Item menu › Edit.</p></div>
          <Table head={['HSN / SAC', 'Rate', 'Quantity', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total tax']} rows={r.hsn.map((x) => [x.hsn, `${x.rate}%`, x.qty, x.taxable, x.cgst, x.sgst, x.igst, x.tax])} money={[3, 4, 5, 6, 7]} />
        </div>
      )}

      {view === 'b2b' && (
        <div className="card overflow-hidden">
          <div className="p-4 pb-2"><SectionTitle icon={<Building2 size={18} />}>B2B invoices · GSTR-1 Table 4</SectionTitle><p className="-mt-1 text-xs text-ink-400">Add the guest's GSTIN on the bill (POS › Customer › Business bill) to make a B2B tax invoice. A GSTIN from another state is billed with IGST.</p></div>
          <Table head={['Bill', 'Date', 'Buyer', 'GSTIN', 'Place of supply', 'Taxable', 'IGST', 'CGST', 'SGST', 'Invoice value']} rows={r.bills.filter((b) => b.supply === 'B2B').map((b) => [b.o.billNo ?? '', fmtDate(b.date), b.o.buyer?.name ?? '', b.o.buyer?.gstin ?? '', `${stateOf(b.o.buyer?.gstin)}-${STATES[stateOf(b.o.buyer?.gstin)] ?? ''}`, b.taxable, b.igst, b.cgst, b.sgst, b.total])} money={[5, 6, 7, 8, 9]} empty="No B2B bills in this period." />
        </div>
      )}

      {view === 'days' && (
        <div className="card overflow-hidden">
          <div className="p-4 pb-2"><SectionTitle icon={<CalendarRange size={18} />}>Day-wise GST</SectionTitle></div>
          <Table head={['Date', 'Bills', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total GST', 'Invoice value']} rows={r.byDay.map((x) => [fmtDate(x.date), x.bills, x.taxable, x.cgst, x.sgst, x.igst, x.tax, x.total])} foot={['Total', r.all.bills, r.all.taxable, r.all.cgst, r.all.sgst, r.all.igst, r.all.tax, r.all.total]} money={[2, 3, 4, 5, 6, 7]} />
        </div>
      )}

      {view === 'bills' && (
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 p-4 pb-2">
            <SectionTitle icon={<FileText size={18} />}>Bill register</SectionTitle>
            <div className="relative w-full sm:w-64"><Search size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Bill no., GSTIN or name" className={cn(inputCls, 'h-9 pl-8')} /></div>
          </div>
          <Table head={['Bill', 'Date', 'Type', 'Channel', 'Rates', 'Taxable', 'CGST', 'SGST', 'IGST', 'Round off', 'Total']} rows={bills.slice(-300).reverse().map((b) => [b.o.billNo ?? '', `${fmtDate(b.date)} ${new Date(b.o.paidAt!).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`, b.supply, b.o.channel, b.slabs.map((s) => `${s.rate}%`).join(', '), b.taxable, b.cgst, b.sgst, b.igst, b.roundOff, b.total])} money={[5, 6, 7, 8, 9, 10]} badge={2} />
          {bills.length > 300 && <p className="p-3 text-xs text-ink-400">Showing the latest 300. Download Excel for all {bills.length} bills.</p>}
        </div>
      )}
    </div>
  )
}

function Table({ head, rows, foot, money = [], empty = 'No bills in this period.', badge }: { head: string[]; rows: XCell[][]; foot?: XCell[]; money?: number[]; empty?: string; badge?: number }) {
  const m = new Set(money)
  const cell = (v: XCell, i: number) => (typeof v === 'number' && m.has(i) ? inr(v, 2) : v)
  return (
    <div className="scroll-thin overflow-x-auto">
      <table className="w-full min-w-[640px] text-[12.5px]">
        <thead className="text-[11px] font-bold tracking-wide text-ink-400 uppercase"><tr>{head.map((h, i) => <th key={h} className={cn('px-4 py-2', i === 0 ? 'text-left' : typeof rows[0]?.[i] === 'number' ? 'text-right' : 'text-left')}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, j) => (
            <tr key={j} className="border-t border-ink-50">
              {r.map((v, i) => <td key={i} className={cn('px-4 py-2', typeof v === 'number' ? 'text-right tabular' : '', i === 0 && 'font-semibold')}>{badge === i ? <Badge tone={v === 'ECO' ? 'amber' : v === 'B2B' ? 'blue' : 'gray'}>{v === 'ECO' ? 's.9(5)' : String(v)}</Badge> : cell(v, i)}</td>)}
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={head.length} className="px-4 py-6 text-center text-ink-400">{empty}</td></tr>}
        </tbody>
        {foot && rows.length > 0 && <tfoot><tr className="border-t-2 border-ink-100 bg-ink-50/60 font-bold">{foot.map((v, i) => <td key={i} className={cn('px-4 py-2', typeof v === 'number' && 'text-right tabular')}>{cell(v, i)}</td>)}</tr></tfoot>}
      </table>
    </div>
  )
}

// ---------- downloads ----------

function sheets(r: R, legal: string, gstin: string, label: string) {
  const t = `${legal} · GSTIN ${gstin || 'not set'} · ${label}`
  return [
    {
      name: 'Summary', title: `GST summary · ${t}`,
      rows: [
        ['Item', 'Bills', 'Taxable value', 'CGST', 'SGST/UTGST', 'IGST', 'Total GST', 'Invoice value'],
        ['All bills', r.all.bills, r.all.taxable, r.all.cgst, r.all.sgst, r.all.igst, r.all.tax, r.all.total],
        ['B2C', r.bySupply.B2C.bills, r.bySupply.B2C.taxable, r.bySupply.B2C.cgst, r.bySupply.B2C.sgst, r.bySupply.B2C.igst, r.bySupply.B2C.tax, r.bySupply.B2C.total],
        ['B2B', r.bySupply.B2B.bills, r.bySupply.B2B.taxable, r.bySupply.B2B.cgst, r.bySupply.B2B.sgst, r.bySupply.B2B.igst, r.bySupply.B2B.tax, r.bySupply.B2B.total],
        ['Swiggy/Zomato s.9(5) (paid by operator)', r.bySupply.ECO.bills, r.bySupply.ECO.taxable, r.bySupply.ECO.cgst, r.bySupply.ECO.sgst, r.bySupply.ECO.igst, r.bySupply.ECO.tax, r.bySupply.ECO.total],
        ['GST payable by you', r.own.bills, r.own.taxable, r.own.cgst, r.own.sgst, r.own.igst, r.own.tax, r.own.total],
        ['Refunded bills (credit notes)', r.creditAgg.bills, r.creditAgg.taxable, r.creditAgg.cgst, r.creditAgg.sgst, r.creditAgg.igst, r.creditAgg.tax, r.creditAgg.total]
      ],
      widths: [38, 8, 14, 12, 12, 12, 12, 14]
    },
    {
      name: 'GSTR-3B 3.1', title: `GSTR-3B Table 3.1 · ${t}`,
      rows: [
        ['Nature of supplies', 'Total taxable value', 'IGST', 'CGST', 'SGST/UTGST', 'Cess'],
        ['(a) Outward taxable supplies (other than zero rated, nil rated and exempted)', n2(r.own.taxable - r.nil.taxable), r.own.igst, r.own.cgst, r.own.sgst, 0],
        ['(b) Outward taxable supplies (zero rated)', 0, 0, 0, 0, 0],
        ['(c) Other outward supplies (nil rated, exempted)', r.nil.taxable, 0, 0, 0, 0],
        ['3.1.1 (ii) Supplies made through e-commerce operator u/s 9(5)', r.bySupply.ECO.taxable, 0, 0, 0, 0]
      ],
      widths: [62, 16, 12, 12, 12, 8]
    },
    { name: 'B2CS (Table 7)', rows: [['Place of supply', 'Rate', 'Taxable value', 'CGST', 'SGST', 'Cess', 'Type'], ...r.b2csByRate.map((x) => [x.pos, x.rate, x.taxable, x.cgst, x.sgst, 0, 'OE'])], widths: [24, 8, 14, 12, 12, 8, 6] },
    { name: 'B2B (Table 4)', rows: [['GSTIN of recipient', 'Receiver name', 'Invoice number', 'Invoice date', 'Invoice value', 'Place of supply', 'Reverse charge', 'Rate', 'Taxable value', 'IGST', 'CGST', 'SGST'], ...r.bills.filter((b) => b.supply === 'B2B').flatMap((b) => b.slabs.map((s) => { const inter = b.inter; return [b.o.buyer?.gstin ?? '', b.o.buyer?.name ?? '', b.o.billNo ?? '', b.date, b.total, `${stateOf(b.o.buyer?.gstin)}-${STATES[stateOf(b.o.buyer?.gstin)] ?? ''}`, 'N', s.rate, s.taxable, inter ? s.gst : 0, inter ? 0 : n2(s.gst / 2), inter ? 0 : n2(s.gst - n2(s.gst / 2))] }))], widths: [18, 22, 18, 12, 12, 20, 8, 6, 12, 10, 10, 10] },
    { name: 'HSN (Table 12)', rows: [['HSN/SAC', 'Description', 'UQC', 'Total quantity', 'Rate', 'Taxable value', 'IGST', 'CGST', 'SGST', 'Cess'], ...r.hsn.map((x) => [x.hsn, x.hsn === '996331' ? 'Restaurant service' : '', 'NOS', x.qty, x.rate, x.taxable, x.igst, x.cgst, x.sgst, 0])], widths: [10, 20, 6, 12, 6, 14, 10, 10, 10, 6] },
    { name: 'ECO 9(5)', rows: [['Bill', 'Date', 'Platform', 'Taxable value', 'GST (paid by platform)', 'Total'], ...r.bills.filter((b) => b.supply === 'ECO').map((b) => [b.o.billNo ?? '', b.date, b.o.channel, b.taxable, b.tax, b.total])], widths: [20, 12, 10, 14, 18, 12] },
    { name: 'Day-wise', rows: [['Date', 'Bills', 'Taxable value', 'CGST', 'SGST', 'IGST', 'Total GST', 'Invoice value'], ...r.byDay.map((x) => [x.date, x.bills, x.taxable, x.cgst, x.sgst, x.igst, x.tax, x.total])], widths: [12, 8, 14, 12, 12, 12, 12, 14] },
    { name: 'Rate-wise', rows: [['Rate', 'Bills', 'Taxable value', 'CGST', 'SGST', 'IGST', 'Total'], ...r.byRate.map((x) => [x.rate, x.bills, x.taxable, x.cgst, x.sgst, x.igst, x.total])], widths: [8, 8, 14, 12, 12, 12, 14] },
    { name: 'Credit notes', rows: [['Bill', 'Date', 'Reason', 'Taxable value', 'CGST', 'SGST', 'IGST', 'Total'], ...r.credit.map((b) => [b.o.billNo ?? '', b.date, b.o.cancelReason ?? '', b.taxable, b.cgst, b.sgst, b.igst, b.total])], widths: [20, 12, 30, 14, 12, 12, 12, 12] },
    { name: 'Documents (Table 13)', rows: [['Nature of document', 'Series', 'Sr. no. from', 'Sr. no. to', 'Total number', 'Cancelled'], ...r.docs.map((d) => ['Invoices for outward supply', d.series, d.from, d.to, d.total, d.cancelled])], widths: [28, 14, 22, 22, 12, 10] },
    { name: 'Bills', rows: [['Bill', 'Date', 'Time', 'Type', 'Channel', 'Payment', 'Buyer GSTIN', 'Rates', 'Taxable value', 'CGST', 'SGST', 'IGST', 'Round off', 'Total'], ...r.bills.map((b) => [b.o.billNo ?? '', b.date, new Date(b.o.paidAt!).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }), b.supply, b.o.channel, b.o.payMode ?? '', b.o.buyer?.gstin ?? '', b.slabs.map((s) => `${s.rate}%`).join(' '), b.taxable, b.cgst, b.sgst, b.igst, b.roundOff, b.total])], widths: [20, 12, 9, 6, 10, 9, 18, 10, 13, 11, 11, 11, 9, 11] }
  ]
}

function pdf(r: R, legal: string, gstin: string, label: string, address: string) {
  return {
    fileName: `gst-report-${r.from}-to-${r.to}`,
    title: 'GST Report',
    subtitle: `${legal} · ${label}`,
    landscape: true,
    meta: [`${legal}${address ? ` · ${address}` : ''}`, `GSTIN: ${gstin || 'not set'}${stateOf(gstin) ? ` · State: ${stateOf(gstin)}-${STATES[stateOf(gstin)] ?? ''}` : ''}`, `Period: ${label} · ${r.all.bills} bills`],
    stats: [['Taxable value', rs(r.all.taxable)], ['CGST', rs(r.all.cgst)], ['SGST', rs(r.all.sgst)], ['IGST', rs(r.all.igst)], ['GST payable by you', rs(r.own.tax)], ['Invoice value', rs(r.all.total)]] as [string, string][],
    tables: [
      { title: 'GSTR-3B Table 3.1', head: ['Nature of supplies', 'Taxable value', 'IGST', 'CGST', 'SGST'], body: [['(a) Outward taxable supplies', rs(n2(r.own.taxable - r.nil.taxable)), rs(r.own.igst), rs(r.own.cgst), rs(r.own.sgst)], ['(c) Nil rated / exempted', rs(r.nil.taxable), '-', '-', '-'], ['3.1.1 (ii) Through e-commerce operator u/s 9(5)', rs(r.bySupply.ECO.taxable), '-', '-', '-']], numeric: [1, 2, 3, 4] },
      { title: 'Rate-wise', head: ['Rate', 'Bills', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total'], body: r.byRate.map((x) => [`${x.rate}%`, x.bills, rs(x.taxable), rs(x.cgst), rs(x.sgst), rs(x.igst), rs(x.total)]), foot: ['Total', r.all.bills, rs(r.all.taxable), rs(r.all.cgst), rs(r.all.sgst), rs(r.all.igst), rs(r.all.total)], numeric: [1, 2, 3, 4, 5, 6] },
      { title: 'HSN / SAC summary', head: ['HSN/SAC', 'Rate', 'Qty', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total tax'], body: r.hsn.map((x) => [x.hsn, `${x.rate}%`, x.qty, rs(x.taxable), rs(x.cgst), rs(x.sgst), rs(x.igst), rs(x.tax)]), numeric: [2, 3, 4, 5, 6, 7] },
      ...(r.bySupply.B2B.bills ? [{ title: 'B2B invoices', head: ['Bill', 'Date', 'Buyer', 'GSTIN', 'Taxable', 'IGST', 'CGST', 'SGST', 'Total'], body: r.bills.filter((b) => b.supply === 'B2B').map((b) => [b.o.billNo ?? '', b.date, b.o.buyer?.name ?? '', b.o.buyer?.gstin ?? '', rs(b.taxable), rs(b.igst), rs(b.cgst), rs(b.sgst), rs(b.total)]), numeric: [4, 5, 6, 7, 8] }] : []),
      { title: 'Day-wise', head: ['Date', 'Bills', 'Taxable', 'CGST', 'SGST', 'IGST', 'GST', 'Invoice value'], body: r.byDay.map((x) => [x.date, x.bills, rs(x.taxable), rs(x.cgst), rs(x.sgst), rs(x.igst), rs(x.tax), rs(x.total)]), foot: ['Total', r.all.bills, rs(r.all.taxable), rs(r.all.cgst), rs(r.all.sgst), rs(r.all.igst), rs(r.all.tax), rs(r.all.total)], numeric: [1, 2, 3, 4, 5, 6, 7] },
      { title: 'Documents issued', head: ['Series', 'From', 'To', 'Total', 'Cancelled'], body: r.docs.map((d) => [d.series, d.from, d.to, d.total, d.cancelled]), numeric: [3, 4] }
    ],
    note: 'Swiggy and Zomato orders are supplies through an e-commerce operator under section 9(5) of the CGST Act: the operator pays that GST, so it is excluded from "GST payable by you". Figures come from bills settled on this outlet in BiteChez POS. Check with your accountant before filing.'
  }
}
