import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ShoppingBag, Power, Zap, Clock, CheckCircle2, Bike, Store, QrCode, UtensilsCrossed, Plus, Receipt } from 'lucide-react'
import { usePos, totals, type Channel, type Order } from '@/store/pos'
import { Page, Segmented, Badge, Button, Toggle, StatCard, Empty, softSpring } from '@/components/ui'
import { inr, ago, cn } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { useAccount } from '@/store/account'
import { SettleSheet } from '@/components/SettleSheet'

const chMeta: Record<Channel, { color: string; bg: string; icon: typeof Store }> = {
  'Dine In': { color: '#0fb866', bg: 'bg-brand-50', icon: UtensilsCrossed },
  Takeaway: { color: '#0b4d31', bg: 'bg-brand-50', icon: ShoppingBag },
  Delivery: { color: '#3b4643', bg: 'bg-ink-100', icon: Bike },
  Swiggy: { color: '#f97316', bg: 'bg-saffron-50', icon: Bike },
  Zomato: { color: '#e11d48', bg: 'bg-rose-50', icon: Bike },
  QR: { color: '#ffb02e', bg: 'bg-saffron-50', icon: QrCode }
}

function stageOf(o: Order, kots: ReturnType<typeof usePos.getState>['kots']) {
  if (o.status === 'paid') return 'Completed'
  const ks = kots.filter((k) => k.orderId === o.id)
  if (ks.length && ks.every((k) => k.status === 'served')) return 'Served'
  if (ks.length && ks.every((k) => k.status === 'ready' || k.status === 'served')) return 'Ready'
  if (ks.some((k) => k.status === 'preparing')) return 'Preparing'
  return 'Accepted'
}

export default function Orders() {
  const { orders, kots, storeOnline, setStoreOnline, injectOnlineOrder, settleOrder, toast } = usePos()
  const [paying, setPaying] = useState<string | null>(null)
  const payingOrder = orders.find((o) => o.id === paying && o.status === 'open')
  const demo = useAccount((s) => s.demo)
  const [ch, setCh] = useState<'all' | 'online' | 'dine' | 'take'>('all')
  const [view, setView] = useState<'live' | 'done'>('live')
  const [autoAccept, setAutoAccept] = useState(true)
  useNow(30000)

  const list = useMemo(() => {
    const start = new Date().setHours(0, 0, 0, 0)
    return orders
      .filter((o) => (view === 'live' ? o.status === 'open' : o.status === 'paid' && (o.paidAt ?? 0) >= start))
      .filter((o) => ch === 'all' || (ch === 'online' ? ['Swiggy', 'Zomato', 'Delivery', 'QR'].includes(o.channel) : ch === 'dine' ? o.channel === 'Dine In' : o.channel === 'Takeaway'))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 60)
  }, [orders, ch, view])

  const live = orders.filter((o) => o.status === 'open')
  const online = live.filter((o) => ['Swiggy', 'Zomato', 'Delivery', 'QR'].includes(o.channel))

  return (
    <Page
      title="Orders"
      subtitle="Dine-in, takeaway, Swiggy, Zomato, QR and website orders in one queue, colour-coded by channel."
      toolbar={<><Segmented id="ord-view" value={view} onChange={setView} options={[{ value: 'live', label: 'Live', count: live.length }, { value: 'done', label: 'Completed today' }]} /><Segmented id="ord-ch" value={ch} onChange={setCh} options={[{ value: 'all', label: 'All' }, { value: 'online', label: 'Online' }, { value: 'dine', label: 'Dine-in' }, { value: 'take', label: 'Takeaway' }]} /></>}
      actions={
        <>
          {demo && <Button onClick={() => injectOnlineOrder(Math.random() > 0.5 ? 'Swiggy' : 'Zomato')}><Plus size={16} /> Simulate online order</Button>}
          <motion.button
            whileTap={{ scale: 0.96 }}
            onClick={() => (setStoreOnline(!storeOnline), toast({ title: storeOnline ? 'Store paused on all apps' : 'Store is live on all apps', body: 'Swiggy, Zomato, ONDC and website', tone: storeOnline ? 'warn' : 'success' }))}
            className={cn('flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-bold text-white transition-colors', storeOnline ? 'bg-brand-500 shadow-(--shadow-glow)' : 'bg-rose-500')}
          >
            <Power size={16} /> {storeOnline ? 'Store online' : 'Store paused'}
          </motion.button>
        </>
      }
    >
      <div className="mb-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard index={0} label="Live orders" value={live.length} icon={<Receipt size={20} />} />
        <StatCard index={1} label="Online orders" value={online.length} icon={<Bike size={20} />} tone="amber" />
        <StatCard index={2} label="Ready to hand over" value={live.filter((o) => stageOf(o, kots) === 'Ready').length} icon={<CheckCircle2 size={20} />} tone="blue" />
        <div className="card flex items-center gap-3 p-4">
          <span className="grid size-11 place-items-center rounded-xl bg-saffron-400 text-white"><Zap size={20} /></span>
          <div className="flex-1">
            <div className="text-xs font-medium text-ink-500">Auto-accept + auto-KOT</div>
            <div className="text-sm font-bold">{autoAccept ? 'On' : 'Off'}</div>
          </div>
          <Toggle on={autoAccept} onChange={setAutoAccept} />
        </div>
      </div>

      <motion.div layout className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
        <AnimatePresence mode="popLayout">
          {list.map((o) => {
            const M = chMeta[o.channel]
            const stage = stageOf(o, kots)
            const t = totals(o.lines, o.discountPct)
            return (
              <motion.div layout key={o.id} initial={{ opacity: 0, y: -12, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} transition={softSpring} className="card relative overflow-hidden p-4 pl-5">
                <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: M.color }} />
                <div className="flex items-start gap-3">
                  <span className={cn('grid size-11 shrink-0 place-items-center rounded-xl', M.bg)} style={{ color: M.color }}><M.icon size={20} /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold">{o.tableId ? `Table ${o.tableId}` : `#${o.no}`}</span>
                      <span className="text-xs font-semibold" style={{ color: M.color }}>{o.channel}</span>
                      <Badge tone={stage === 'Ready' ? 'green' : stage === 'Preparing' ? 'amber' : stage === 'Completed' ? 'gray' : stage === 'Served' ? 'violet' : 'blue'} className="ml-auto">{stage}</Badge>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1 text-[11px] text-ink-400"><Clock size={11} />{ago(o.createdAt)}{o.customer && ` · ${o.customer}`}{o.billNo && ` · ${o.billNo}`}</div>
                  </div>
                </div>
                <div className="mt-3 line-clamp-2 text-[13px] text-ink-600">{o.lines.map((l) => `${l.qty}× ${l.name}`).join(', ')}</div>
                <div className="mt-3 flex items-center justify-between border-t border-ink-100 pt-3">
                  <span className="text-lg font-extrabold tabular">{inr(t.total)}</span>
                  {o.status === 'open' && (
                    <div className="flex gap-2">
                      {['Swiggy', 'Zomato', 'Delivery'].includes(o.channel) && stage === 'Ready' && <Button size="sm" tone="soft" onClick={() => toast({ title: 'Rider handover sent', body: `${o.channel} notified for #${o.no}`, tone: 'success' })}><Bike size={13} /> Handover</Button>}
                      {['Swiggy', 'Zomato'].includes(o.channel) ? (
                        <Button size="sm" tone="primary" onClick={() => settleOrder(o.id, 'UPI')}><CheckCircle2 size={13} /> Complete</Button>
                      ) : (
                        <Button size="sm" tone="primary" onClick={() => setPaying(o.id)}><CheckCircle2 size={13} /> Pay</Button>
                      )}
                    </div>
                  )}
                  {o.status === 'paid' && <Badge tone="blue">{o.payMode}</Badge>}
                </div>
              </motion.div>
            )
          })}
        </AnimatePresence>
      </motion.div>
      {list.length === 0 && <Empty icon={<ShoppingBag size={26} />} title="No orders here" body="New orders from every channel appear here instantly." />}
      <SettleSheet open={!!payingOrder} order={payingOrder} onClose={() => setPaying(null)} title={payingOrder ? (payingOrder.tableId ? `Settle Table ${payingOrder.tableId}` : `Settle order #${payingOrder.no}`) : 'Settle'} />
    </Page>
  )
}
