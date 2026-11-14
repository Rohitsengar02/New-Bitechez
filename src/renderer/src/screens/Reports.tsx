import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, Cell } from 'recharts'
import { BarChart3, UtensilsCrossed, Receipt, Percent, Users, Building2, Download, IndianRupee, ShoppingBag, TrendingUp } from 'lucide-react'
import { usePos, totals, type Order } from '@/store/pos'
import { outlets } from '@/data/seed'
import { Page, Segmented, StatCard, Badge, Button, SectionTitle, Avatar, Empty } from '@/components/ui'
import { inr, compactInr, clock, cn } from '@/lib/format'
import { useTab } from '@/lib/useTab'
import { useAccount } from '@/store/account'

type Tab = 'sales' | 'items' | 'gst' | 'discounts' | 'staff' | 'outlets'
type Range = 'today' | 'yesterday' | 'all'

function csv(name: string, rows: (string | number)[][]) {
  const text = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }))
  a.download = `bitechez-${name}-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(a.href)
}

const Tip = ({ active, payload, label }: { active?: boolean; payload?: { value: number }[]; label?: string }) =>
  active && payload?.length ? <div className="rounded-xl bg-ink-900 px-3 py-2 text-xs text-white shadow-xl"><div className="text-ink-300">{label}</div><div className="font-bold">{inr(payload[0].value)}</div></div> : null

export default function Reports() {
  const [tab, setTab] = useTab<Tab>('reports', 'sales')
  const [range, setRange] = useState<Range>('today')
  const { orders, menu, audit, outletId } = usePos()
  const categories = usePos((s) => s.categories)
  const demo = useAccount((s) => s.demo)

  const paid = useMemo(() => {
    const t0 = new Date().setHours(0, 0, 0, 0)
    return orders.filter((o) => o.status === 'paid' && o.paidAt && (range === 'all' || (range === 'today' ? o.paidAt >= t0 : o.paidAt >= t0 - 86400000 && o.paidAt < t0)))
  }, [orders, range])

  const tot = (os: Order[]) => os.reduce((a, o) => a + totals(o.lines, o.discountPct).total, 0)
  const gross = tot(paid)
  const tax = paid.reduce((a, o) => a + totals(o.lines, o.discountPct).gst, 0)
  const disc = paid.reduce((a, o) => a + totals(o.lines, o.discountPct).discount, 0)

  const hourly = Array.from({ length: 14 }, (_, i) => {
    const h = i + 10
    return { h: h > 12 ? `${h - 12}p` : `${h}${h === 12 ? 'p' : 'a'}`, v: tot(paid.filter((o) => new Date(o.paidAt!).getHours() === h)) }
  })
  const byMode = (['UPI', 'Cash', 'Card', 'Online'] as const).map((m) => ({ m, v: tot(paid.filter((o) => o.payMode === m)), n: paid.filter((o) => o.payMode === m).length }))
  const byChannel = [...new Set(paid.map((o) => o.channel))].map((c) => ({ c, v: tot(paid.filter((o) => o.channel === c)), n: paid.filter((o) => o.channel === c).length })).sort((a, b) => b.v - a.v)

  const items = useMemo(() => {
    const map = new Map<string, { qty: number; rev: number }>()
    for (const o of paid) for (const l of o.lines) {
      const e = map.get(l.itemId) ?? { qty: 0, rev: 0 }
      map.set(l.itemId, { qty: e.qty + l.qty, rev: e.rev + l.qty * l.unitPrice })
    }
    return [...map].map(([id, v]) => ({ item: menu.find((m) => m.id === id)!, ...v })).filter((x) => x.item).sort((a, b) => b.rev - a.rev)
  }, [paid, menu])

  const staffRows = [...new Set(paid.map((o) => o.staff))].map((s) => ({ s, n: paid.filter((o) => o.staff === s).length, v: tot(paid.filter((o) => o.staff === s)) })).sort((a, b) => b.v - a.v)
  const voids = orders.flatMap((o) => (o.voids ?? []).map((v) => ({ ...v, where: o.tableId ? `Table ${o.tableId}` : `#${o.no}` })))
  const cancels = orders.filter((o) => o.status === 'cancelled')
  const discounted = paid.filter((o) => o.discountPct > 0)

  return (
    <Page toolbar={<Segmented id="rep-tab" value={tab} onChange={setTab} options={[
        { value: 'sales', label: <><BarChart3 size={14} /> Sales</> },
        { value: 'items', label: <><UtensilsCrossed size={14} /> Items</> },
        { value: 'gst', label: <><Receipt size={14} /> GST</> },
        { value: 'discounts', label: <><Percent size={14} /> Discounts & voids</> },
        { value: 'staff', label: <><Users size={14} /> Staff</> },
        { value: 'outlets', label: <><Building2 size={14} /> Outlets</> }
      ]} />}
      title="Reports"
      subtitle="Calculated on this terminal from the local database, so they work offline. Export any table to CSV for your accountant."
      actions={<Segmented id="rep-range" value={range} onChange={setRange} options={[{ value: 'today', label: 'Today' }, { value: 'yesterday', label: 'Yesterday' }, { value: 'all', label: 'All' }]} />}
    >
      <div className="mb-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard index={0} label="Net sales" value={gross} format={(n) => inr(Math.round(n))} icon={<IndianRupee size={20} />} />
        <StatCard index={1} label="Bills" value={paid.length} icon={<ShoppingBag size={20} />} tone="blue" />
        <StatCard index={2} label="Average bill" value={paid.length ? gross / paid.length : 0} format={(n) => inr(Math.round(n))} icon={<TrendingUp size={20} />} tone="violet" />
        <StatCard index={3} label="GST collected" value={tax} format={(n) => inr(Math.round(n))} icon={<Receipt size={20} />} tone="amber" />
      </div>

      <AnimatePresence mode="wait">
        <motion.div key={tab + range} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
          {tab === 'sales' && (
            <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
              <div className="card p-4">
                <SectionTitle icon={<BarChart3 size={18} />} right={<Button size="sm" onClick={() => csv('sales-by-hour', [['Hour', 'Sales'], ...hourly.map((h) => [h.h, h.v])])}><Download size={13} /> CSV</Button>}>Sales by hour</SectionTitle>
                <div className="h-64"><ResponsiveContainer><BarChart data={hourly} margin={{ left: -16, top: 8 }}><CartesianGrid vertical={false} stroke="#e9edeb" strokeDasharray="4 4" /><XAxis dataKey="h" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#8a9893' }} /><YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#8a9893' }} tickFormatter={compactInr} /><Tooltip content={<Tip />} cursor={{ fill: '#f4f6f5' }} /><Bar dataKey="v" radius={[6, 6, 6, 6]} animationDuration={700}>{hourly.map((h, i) => <Cell key={i} fill={h.v === Math.max(...hourly.map((x) => x.v)) ? '#059652' : '#6ce6a5'} />)}</Bar></BarChart></ResponsiveContainer></div>
              </div>
              <div className="space-y-4">
                <div className="card p-4">
                  <SectionTitle>Payment modes</SectionTitle>
                  {byMode.map((m) => <Row key={m.m} label={m.m} sub={`${m.n} bills`} value={m.v} total={gross} />)}
                </div>
                <div className="card p-4">
                  <SectionTitle>Channels</SectionTitle>
                  {byChannel.map((c) => <Row key={c.c} label={c.c} sub={`${c.n} bills`} value={c.v} total={gross} />)}
                </div>
              </div>
            </div>
          )}

          {tab === 'items' && (
            <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
              <div className="card overflow-hidden">
                <div className="flex items-center justify-between p-4 pb-2"><SectionTitle>Items sold</SectionTitle><Button size="sm" onClick={() => csv('items', [['Item', 'Qty', 'Revenue'], ...items.map((x) => [x.item.name, x.qty, x.rev])])}><Download size={13} /> CSV</Button></div>
                {items.map((x, i) => (
                  <div key={x.item.id} className="flex items-center gap-3 border-t border-ink-50 px-4 py-2.5 text-[13px]">
                    <span className="w-5 text-xs font-bold text-ink-300">{i + 1}</span><span className="text-lg">{x.item.emoji}</span>
                    <span className="flex-1 font-semibold">{x.item.name}</span>
                    <span className="w-16 text-right text-ink-500 tabular">{x.qty} sold</span>
                    <span className="w-20 text-right font-bold tabular">{inr(x.rev)}</span>
                  </div>
                ))}
                {!items.length && <Empty icon={<UtensilsCrossed size={24} />} title="No sales in this range" />}
              </div>
              <div className="card h-fit p-4">
                <SectionTitle>By category</SectionTitle>
                {categories.map((c) => {
                  const v = items.filter((x) => x.item.category === c.id).reduce((a, x) => a + x.rev, 0)
                  return <Row key={c.id} label={`${c.emoji} ${c.name}`} value={v} total={items.reduce((a, x) => a + x.rev, 0)} />
                })}
              </div>
            </div>
          )}

          {tab === 'gst' && (
            <div className="card overflow-hidden">
              <div className="flex items-center justify-between p-4 pb-2"><SectionTitle icon={<Receipt size={18} />}>GSTR-1 ready summary (B2C, 5%)</SectionTitle><Button size="sm" onClick={() => csv('gst', [['Bill', 'Date', 'Taxable', 'CGST', 'SGST', 'Total'], ...paid.map((o) => { const t = totals(o.lines, o.discountPct); return [o.billNo ?? '', new Date(o.paidAt!).toLocaleDateString('en-IN'), t.subtotal - t.discount, (t.gst / 2).toFixed(2), (t.gst / 2).toFixed(2), t.total] })])}><Download size={13} /> Export bills</Button></div>
              <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4">
                {[['Taxable value', gross - tax], ['CGST 2.5%', tax / 2], ['SGST 2.5%', tax / 2], ['Invoice value', gross]].map(([l, v]) => (
                  <div key={l as string} className="rounded-2xl bg-ink-50 p-3"><div className="text-xs text-ink-400">{l}</div><div className="text-lg font-extrabold tabular">{inr(Math.round(v as number))}</div></div>
                ))}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-[13px]"><thead className="text-[11px] font-bold tracking-wide text-ink-400 uppercase"><tr>{['Bill', 'Time', 'Taxable', 'CGST', 'SGST', 'Total'].map((h) => <th key={h} className="px-4 py-2 text-left">{h}</th>)}</tr></thead>
                  <tbody>{paid.slice(-40).reverse().map((o) => { const t = totals(o.lines, o.discountPct); return <tr key={o.id} className="border-t border-ink-50"><td className="px-4 py-2 font-semibold">{o.billNo}</td><td className="px-4 py-2 text-ink-500">{clock(o.paidAt!)}</td><td className="px-4 py-2 tabular">{inr(t.subtotal - t.discount, 2)}</td><td className="px-4 py-2 tabular">{inr(t.gst / 2, 2)}</td><td className="px-4 py-2 tabular">{inr(t.gst / 2, 2)}</td><td className="px-4 py-2 font-bold tabular">{inr(t.total)}</td></tr> })}</tbody>
                </table>
              </div>
              <p className="p-4 text-xs text-ink-400">B2B bills that need an e-invoice IRN are queued until the terminal is online, then registered with the GST portal.</p>
            </div>
          )}

          {tab === 'discounts' && (
            <div className="grid gap-4 xl:grid-cols-3">
              <div className="card p-4"><SectionTitle icon={<Percent size={18} />}>Discounts</SectionTitle><div className="mb-2 text-2xl font-extrabold tabular">{inr(disc)}</div>{discounted.map((o) => <div key={o.id} className="flex justify-between border-t border-ink-50 py-2 text-[13px]"><span>{o.billNo} · {o.discountPct}%</span><span className="font-semibold tabular">-{inr(totals(o.lines, o.discountPct).discount)}</span></div>)}{!discounted.length && <p className="text-sm text-ink-400">No discounts given.</p>}</div>
              <div className="card p-4"><SectionTitle>Voided items</SectionTitle>{voids.map((v, i) => <div key={i} className="border-t border-ink-50 py-2 text-[13px]"><div className="flex justify-between"><span className="font-semibold">{v.qty}× {v.name}</span><span className="text-xs text-ink-400">{v.where}</span></div><div className="text-xs text-ink-500">{v.reason} · approved by {v.by}</div></div>)}{!voids.length && <p className="text-sm text-ink-400">No voids.</p>}</div>
              <div className="card p-4"><SectionTitle>Cancelled orders</SectionTitle>{cancels.map((o) => <div key={o.id} className="border-t border-ink-50 py-2 text-[13px]"><div className="flex justify-between"><span className="font-semibold">{o.tableId ? `Table ${o.tableId}` : `#${o.no}`}</span><span className="tabular">{inr(totals(o.lines, o.discountPct).total)}</span></div><div className="text-xs text-ink-500">{o.cancelReason}</div></div>)}{!cancels.length && <p className="text-sm text-ink-400">No cancellations.</p>}<p className="mt-3 text-xs text-ink-400">{audit.filter((a) => a.action === 'Manager approval').length} manager approvals in the audit log.</p></div>
            </div>
          )}

          {tab === 'staff' && (
            <div className="card overflow-hidden">
              <div className="p-4 pb-2"><SectionTitle icon={<Users size={18} />}>Sales by staff</SectionTitle></div>
              {staffRows.map((r) => (
                <div key={r.s} className="flex items-center gap-3 border-t border-ink-50 px-4 py-3 text-[13px]">
                  <Avatar name={r.s} /><span className="flex-1 font-semibold">{r.s}</span>
                  <span className="text-ink-500">{r.n} bills</span><span className="w-24 text-right font-bold tabular">{inr(r.v)}</span>
                </div>
              ))}
            </div>
          )}

          {tab === 'outlets' && (
            <div>
              {demo && <div className="mb-3 rounded-xl bg-saffron-50 p-3 text-xs text-saffron-600 ring-1 ring-saffron-100">Live demo: only this outlet is live; the others show sample figures.</div>}
              <div className="grid gap-3 md:grid-cols-3">
                {outlets.map((o, i) => {
                  const live = demo ? i === 0 : o.id === outletId
                  const v = live ? gross : demo ? Math.round(gross * ([0, 0.82, 0.57][i] ?? 0.5)) : null
                  return (
                    <motion.div key={o.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06 }} className={cn('card p-4', live && 'ring-2 ring-brand-300')}>
                      <div className="flex items-center justify-between"><div className="font-bold">{o.name}</div>{live ? <Badge tone="green" dot>This outlet</Badge> : demo ? <Badge>Sample</Badge> : null}</div>
                      <div className="text-xs text-ink-400">{o.area}</div>
                      {v === null ? (
                        <div className="mt-3 text-xs text-ink-400">Switch to this outlet from the top bar to see its figures.</div>
                      ) : (
                        <>
                          <div className="mt-3 text-2xl font-extrabold tabular">{inr(v)}</div>
                          <div className="mt-2 h-2 overflow-hidden rounded-full bg-ink-100"><motion.div initial={{ width: 0 }} animate={{ width: `${(v / Math.max(gross, 1)) * 100}%` }} transition={{ duration: 0.8 }} className="h-full rounded-full bg-brand-500" /></div>
                        </>
                      )}
                    </motion.div>
                  )
                })}
              </div>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </Page>
  )
}

function Row({ label, sub, value, total }: { label: string; sub?: string; value: number; total: number }) {
  const pct = total ? (value / total) * 100 : 0
  return (
    <div className="py-1.5 text-[13px]">
      <div className="mb-1 flex justify-between"><span className="font-semibold">{label}{sub && <span className="ml-1.5 text-[11px] font-normal text-ink-400">{sub}</span>}</span><span className="font-bold tabular">{inr(value)}</span></div>
      <div className="h-1.5 overflow-hidden rounded-full bg-ink-100"><motion.div initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.7 }} className="h-full rounded-full bg-brand-500" /></div>
    </div>
  )
}
