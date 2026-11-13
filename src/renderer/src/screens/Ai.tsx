import { useMemo } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { CartesianGrid, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis, Cell } from 'recharts'
import { Sparkles, Star, Puzzle, Tractor, Dog, PackageSearch, ShieldAlert, TrendingUp, ArrowRight, Info, CheckCircle2 } from 'lucide-react'
import { usePos, totals } from '@/store/pos'
import { useOps, plateCost } from '@/store/ops'
import { Page, Segmented, Badge, Button, SectionTitle, Empty } from '@/components/ui'
import { inr, cn } from '@/lib/format'
import { useTab } from '@/lib/useTab'

type Tab = 'menu' | 'stock' | 'alerts'
type Quad = 'Star' | 'Plowhorse' | 'Puzzle' | 'Dog'
const DAY = 86400000

const quad: Record<Quad, { icon: typeof Star; color: string; cls: string; tip: string }> = {
  Star: { icon: Star, color: '#0fb866', cls: 'bg-brand-50 text-brand-700', tip: 'Sells a lot and earns well. Keep it visible and keep the quality steady.' },
  Plowhorse: { icon: Tractor, color: '#38bdf8', cls: 'bg-sky-50 text-sky-700', tip: 'Popular but thin margin. Try a small price rise or a cheaper garnish.' },
  Puzzle: { icon: Puzzle, color: '#a78bfa', cls: 'bg-violet-50 text-violet-700', tip: 'Good margin, few orders. Move it up the menu or have captains suggest it.' },
  Dog: { icon: Dog, color: '#f43f5e', cls: 'bg-rose-50 text-rose-600', tip: 'Low sales and low margin. Rework the recipe or take it off the menu.' }
}

export default function Ai() {
  const [tab, setTab] = useTab<Tab>('ai', 'menu')
  const { orders, menu, go } = usePos()
  const { recipes, rawMaterials, drawer } = useOps()

  const data = useMemo(() => {
    const now = Date.now()
    const paid30 = orders.filter((o) => o.status === 'paid' && (o.paidAt ?? 0) > now - 30 * DAY)
    const paid7 = paid30.filter((o) => (o.paidAt ?? 0) > now - 7 * DAY)

    // menu engineering (Kasavana & Smith): popularity vs contribution margin
    const sold = new Map<string, number>()
    for (const o of paid30) for (const l of o.lines) sold.set(l.itemId, (sold.get(l.itemId) ?? 0) + l.qty)
    const items = menu.map((m) => {
      const cost = plateCost(m.id, recipes, rawMaterials)
      return { id: m.id, name: m.name, emoji: m.emoji, price: m.price, cost, margin: m.price - cost, qty: sold.get(m.id) ?? 0, costPct: m.price ? (cost / m.price) * 100 : 0 }
    })
    const totalQty = items.reduce((a, i) => a + i.qty, 0)
    const popLine = (totalQty / Math.max(items.length, 1)) * 0.7
    const marginLine = totalQty ? items.reduce((a, i) => a + i.margin * i.qty, 0) / totalQty : 0
    const ranked = items.map((i) => ({ ...i, quad: (i.qty >= popLine ? (i.margin >= marginLine ? 'Star' : 'Plowhorse') : i.margin >= marginLine ? 'Puzzle' : 'Dog') as Quad }))

    // raw-material forecast from the last 7 days of sales x recipes
    const use = new Map<string, number>()
    for (const o of paid7) for (const l of o.lines) for (const r of recipes[l.itemId] ?? []) use.set(r.rmId, (use.get(r.rmId) ?? 0) + r.qty * l.qty)
    const days = Math.max(1, Math.min(7, (now - Math.min(...paid7.map((o) => o.paidAt ?? now), now)) / DAY))
    const stock = rawMaterials
      .map((r) => {
        const daily = (use.get(r.id) ?? 0) / days
        const cover = daily > 0 ? r.stock / daily : Infinity
        const order = daily > 0 ? Math.max(0, Math.ceil((daily * 3 + r.min - r.stock) * 10) / 10) : 0
        return { ...r, daily, cover, order }
      })
      .sort((a, b) => a.cover - b.cover)

    // anomalies: compare each staff member against the team
    const alerts: { tone: 'red' | 'amber'; title: string; body: string }[] = []
    const byStaff = new Map<string, { bills: number; disc: number; voids: number; cancels: number }>()
    const bump = (n: string, k: 'bills' | 'disc' | 'voids' | 'cancels', v = 1) => {
      const x = byStaff.get(n) ?? { bills: 0, disc: 0, voids: 0, cancels: 0 }
      x[k] += v
      byStaff.set(n, x)
    }
    for (const o of orders.filter((o) => o.createdAt > now - 7 * DAY)) {
      if (o.status === 'paid') bump(o.staff, 'bills')
      if (o.status === 'paid' && o.discountPct > 10) bump(o.staff, 'disc')
      if (o.status === 'cancelled') bump(o.staff, 'cancels')
      for (const v of o.voids ?? []) bump(v.by, 'voids', v.qty)
    }
    for (const [n, x] of byStaff) {
      if (x.voids >= 3) alerts.push({ tone: 'red', title: `${n}: ${x.voids} items voided this week`, body: 'Voids after the KOT is sent are the most common way stock goes missing. Check the reasons in the audit log.' })
      if (x.cancels >= 2) alerts.push({ tone: 'amber', title: `${n}: ${x.cancels} orders cancelled this week`, body: 'Compare against tables that were actually served.' })
      if (x.bills >= 5 && x.disc / x.bills > 0.2) alerts.push({ tone: 'amber', title: `${n}: big discounts on ${Math.round((x.disc / x.bills) * 100)}% of bills`, body: 'Discounts above 10% need a manager PIN; see who approved them in Reports.' })
    }
    const noSale = drawer.filter((d) => d.kind === 'no sale' && d.at > now - DAY).length
    if (noSale >= 3) alerts.push({ tone: 'red', title: `Drawer opened ${noSale} times without a sale today`, body: 'Count the drawer now and compare it with the expected cash.' })
    const highCost = ranked.filter((i) => i.costPct > 38 && i.cost > 0)
    if (highCost.length) alerts.push({ tone: 'amber', title: `${highCost.length} dish${highCost.length > 1 ? 'es' : ''} above 38% food cost`, body: highCost.slice(0, 4).map((i) => `${i.name} ${Math.round(i.costPct)}%`).join(', ') })

    // summary
    const start = new Date().setHours(0, 0, 0, 0)
    const today = orders.filter((o) => o.status === 'paid' && (o.paidAt ?? 0) >= start)
    const sales = today.reduce((a, o) => a + totals(o.lines, o.discountPct).total, 0)
    const avgDay = paid7.reduce((a, o) => a + totals(o.lines, o.discountPct).total, 0) / days
    const top = ranked.filter((i) => i.quad === 'Star').sort((a, b) => b.qty - a.qty)[0]
    const short = stock.filter((s) => s.cover < 2)
    return { ranked, popLine, marginLine, stock, alerts, sales, avgDay, top, short, bills: today.length }
  }, [orders, menu, recipes, rawMaterials, drawer])

  const pace = data.avgDay ? Math.round((data.sales / data.avgDay) * 100) : 0
  const counts = (Object.keys(quad) as Quad[]).map((q) => ({ q, n: data.ranked.filter((i) => i.quad === q).length }))

  return (
    <Page title="AI insights" subtitle="Worked out on this terminal from your own sales, recipes and stock. Nothing is sent anywhere.">
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="relative mb-5 overflow-hidden rounded-3xl bg-ink-900 p-5 text-white sm:p-6">
        <motion.div aria-hidden className="absolute -top-20 -right-16 size-64 rounded-full bg-brand-500/30 blur-3xl" animate={{ scale: [1, 1.15, 1] }} transition={{ duration: 6, repeat: Infinity }} />
        <div className="relative">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-brand-300"><Sparkles size={16} /> Today so far</div>
          <p className="max-w-3xl text-[15px] leading-relaxed text-ink-100 sm:text-base">
            {data.bills} bills for <b className="text-white">{inr(data.sales)}</b>, which is {pace}% of an average full day.{' '}
            {data.top && <>Your best performer is <b className="text-white">{data.top.emoji} {data.top.name}</b> with {data.top.qty} sold this month. </>}
            {data.short.length ? <>{data.short.length} raw material{data.short.length > 1 ? 's' : ''} will run out within 2 days: <b className="text-saffron-300">{data.short.slice(0, 3).map((s) => s.name).join(', ')}</b>. </> : 'Stock is fine for the next two days. '}
            {data.alerts.length ? `${data.alerts.length} thing${data.alerts.length > 1 ? 's' : ''} need a look.` : 'No unusual activity.'}
          </p>
        </div>
      </motion.div>

      <Segmented id="ai-tab" className="mb-4" value={tab} onChange={setTab} options={[
        { value: 'menu', label: <><TrendingUp size={14} /> Menu engineering</> },
        { value: 'stock', label: <><PackageSearch size={14} /> Stock forecast</>, count: data.short.length || undefined },
        { value: 'alerts', label: <><ShieldAlert size={14} /> Unusual activity</>, count: data.alerts.length || undefined }
      ]} />

      <AnimatePresence mode="wait">
        <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
          {tab === 'menu' && (
            <>
              <div className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
                {counts.map(({ q, n }, i) => {
                  const Q = quad[q]
                  return (
                    <motion.div key={q} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} className="card p-4">
                      <div className="flex items-center gap-2">
                        <span className={cn('grid size-9 place-items-center rounded-xl', Q.cls)}><Q.icon size={18} /></span>
                        <span className="font-bold">{q}s</span>
                        <span className="ml-auto text-xl font-extrabold tabular">{n}</span>
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-ink-500">{Q.tip}</p>
                    </motion.div>
                  )
                })}
              </div>
              <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
                <div className="card p-4">
                  <SectionTitle icon={<TrendingUp size={16} />}>Popularity vs margin (last 30 days)</SectionTitle>
                  <div className="h-80">
                    <ResponsiveContainer>
                      <ScatterChart margin={{ left: -8, right: 12, top: 10, bottom: 4 }}>
                        <CartesianGrid stroke="#e9edeb" strokeDasharray="4 4" />
                        <XAxis type="number" dataKey="qty" name="Sold" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#8a9893' }} />
                        <YAxis type="number" dataKey="margin" name="Margin" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#8a9893' }} tickFormatter={(v) => `₹${v}`} />
                        <ZAxis range={[90, 90]} />
                        <ReferenceLine x={data.popLine} stroke="#cbd5d1" strokeDasharray="5 5" />
                        <ReferenceLine y={data.marginLine} stroke="#cbd5d1" strokeDasharray="5 5" />
                        <Tooltip
                          cursor={{ strokeDasharray: '4 4' }}
                          content={({ active, payload }) => {
                            const p = active && payload?.[0]?.payload as (typeof data.ranked)[number] | undefined
                            if (!p) return null
                            return (
                              <div className="rounded-xl bg-ink-900 px-3 py-2 text-xs text-white shadow-xl">
                                <div className="font-bold">{p.emoji} {p.name}</div>
                                <div>{p.qty} sold · margin {inr(p.margin)} · {p.quad}</div>
                              </div>
                            )
                          }}
                        />
                        <Scatter data={data.ranked} animationDuration={700}>
                          {data.ranked.map((i) => <Cell key={i.id} fill={quad[i.quad].color} />)}
                        </Scatter>
                      </ScatterChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                <div className="card p-4">
                  <SectionTitle icon={<Sparkles size={16} />} right={<Button size="sm" tone="ghost" onClick={() => go('inventory', 'recipes')}>Recipes <ArrowRight size={14} /></Button>}>Every dish</SectionTitle>
                  <ul className="scroll-thin max-h-80 divide-y divide-ink-100 overflow-y-auto pr-1">
                    {[...data.ranked].sort((a, b) => b.qty - a.qty).map((i) => {
                      const Q = quad[i.quad]
                      return (
                        <li key={i.id} className="flex items-center gap-3 py-2">
                          <span className="text-lg">{i.emoji}</span>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-semibold">{i.name}</div>
                            <div className="text-[11px] text-ink-400">{i.qty} sold · food cost {i.cost ? `${Math.round(i.costPct)}%` : 'no recipe'}</div>
                          </div>
                          <span className={cn('inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold', Q.cls)}><Q.icon size={12} /> {i.quad}</span>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              </div>
            </>
          )}

          {tab === 'stock' && (
            <div className="card p-4">
              <SectionTitle icon={<PackageSearch size={16} />} right={<Button size="sm" tone="soft" onClick={() => go('inventory', 'purchases')}>Create purchase order <ArrowRight size={14} /></Button>}>How long stock will last</SectionTitle>
              <p className="mb-3 flex items-center gap-1.5 text-xs text-ink-400"><Info size={13} /> Based on the last 7 days of sales multiplied by each dish's recipe. Suggested order covers 3 days plus the minimum level.</p>
              <div className="scroll-thin overflow-x-auto">
                <table className="w-full min-w-[620px] text-sm">
                  <thead>
                    <tr className="text-left text-xs text-ink-400">
                      <th className="py-2 font-semibold">Material</th>
                      <th className="py-2 text-right font-semibold">In stock</th>
                      <th className="py-2 text-right font-semibold">Used / day</th>
                      <th className="py-2 font-semibold">Lasts</th>
                      <th className="py-2 text-right font-semibold">Suggested order</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.stock.map((r) => {
                      const pct = r.cover === Infinity ? 100 : Math.min(100, (r.cover / 7) * 100)
                      return (
                        <tr key={r.id} className="border-t border-ink-100">
                          <td className="py-2.5 font-semibold">{r.name}</td>
                          <td className="py-2.5 text-right tabular">{r.stock} {r.unit}</td>
                          <td className="py-2.5 text-right tabular text-ink-500">{r.daily ? `${r.daily.toFixed(r.daily < 1 ? 2 : 1)} ${r.unit}` : '–'}</td>
                          <td className="w-44 py-2.5">
                            <div className="flex items-center gap-2">
                              <div className="h-2 flex-1 overflow-hidden rounded-full bg-ink-100">
                                <motion.div initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.6 }} className={cn('h-full rounded-full', r.cover < 2 ? 'bg-rose-500' : r.cover < 4 ? 'bg-saffron-400' : 'bg-brand-500')} />
                              </div>
                              <span className={cn('w-14 text-right text-xs font-bold tabular', r.cover < 2 && 'text-rose-500')}>{r.cover === Infinity ? 'n/a' : `${r.cover.toFixed(1)}d`}</span>
                            </div>
                          </td>
                          <td className="py-2.5 text-right">{r.order > 0 ? <Badge tone={r.cover < 2 ? 'red' : 'amber'}>{r.order} {r.unit}</Badge> : <span className="text-xs text-ink-300">–</span>}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'alerts' && (
            data.alerts.length === 0 ? (
              <div className="card"><Empty icon={<CheckCircle2 size={22} />} title="Nothing unusual this week" body="Voids, cancels, big discounts, drawer opens and food cost are all within normal range." /></div>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {data.alerts.map((a, i) => (
                  <motion.div key={a.title} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} className={cn('card flex gap-3 p-4 ring-1', a.tone === 'red' ? 'ring-rose-100' : 'ring-saffron-100')}>
                    <span className={cn('grid size-10 shrink-0 place-items-center rounded-xl', a.tone === 'red' ? 'bg-rose-50 text-rose-500' : 'bg-saffron-50 text-saffron-600')}><ShieldAlert size={19} /></span>
                    <div className="min-w-0">
                      <div className="font-bold">{a.title}</div>
                      <p className="mt-0.5 text-sm text-ink-500">{a.body}</p>
                    </div>
                  </motion.div>
                ))}
                <Button className="md:col-span-2" onClick={() => go('audit')}>Open audit log <ArrowRight size={15} /></Button>
              </div>
            )
          )}
        </motion.div>
      </AnimatePresence>
    </Page>
  )
}
