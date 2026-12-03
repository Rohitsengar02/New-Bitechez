import { useMemo, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  ShoppingBag, Power, Zap, Clock, CheckCircle2, Bike, Store, QrCode, UtensilsCrossed, Plus, Receipt, Search, X, Printer, Ban, MessageCircle, ChefHat,
  Armchair, User, Phone, MapPin, StickyNote, CreditCard, Copy, Trash2, CalendarDays, ArrowRight, Undo2, Sun, Wallet, Hourglass
} from 'lucide-react'
import { usePos, totals, canAddItems, orderLabel, type Channel, type Order, type PayMode, type Kot } from '@/store/pos'
import { Show } from '@/lib/access'
import { Page, Segmented, Badge, Button, Toggle, StatCard, Empty, Modal, softSpring, inputCls } from '@/components/ui'
import { inr, ago, clock, cn } from '@/lib/format'
import { useNow, useMedia } from '@/lib/useNow'
import { useAccount } from '@/store/account'
import { useTab } from '@/lib/useTab'
import { SettleSheet } from '@/components/SettleSheet'
import { printBill, printKots } from '@/lib/printing'
import { OrderPrintStatus } from '@/components/PrintLog'

const chMeta: Record<Channel, { color: string; bg: string; icon: typeof Store }> = {
  'Dine In': { color: '#0fb866', bg: 'bg-brand-50', icon: UtensilsCrossed },
  Takeaway: { color: '#0b4d31', bg: 'bg-brand-50', icon: ShoppingBag },
  Delivery: { color: '#3b4643', bg: 'bg-ink-100', icon: Bike },
  Swiggy: { color: '#f97316', bg: 'bg-saffron-50', icon: Bike },
  Zomato: { color: '#e11d48', bg: 'bg-rose-50', icon: Bike },
  QR: { color: '#ffb02e', bg: 'bg-saffron-50', icon: QrCode }
}
const ONLINE: Channel[] = ['Swiggy', 'Zomato', 'Delivery', 'QR']

type Stage = 'Accepted' | 'Preparing' | 'Ready' | 'Served' | 'Completed' | 'Cancelled'
function stageOf(o: Order, kots: Kot[]): Stage {
  if (o.status === 'paid') return 'Completed'
  if (o.status === 'cancelled') return 'Cancelled'
  const ks = kots.filter((k) => k.orderId === o.id)
  if (ks.length && ks.every((k) => k.status === 'served')) return 'Served'
  if (ks.length && ks.every((k) => k.status === 'ready' || k.status === 'served')) return 'Ready'
  if (ks.some((k) => k.status === 'preparing')) return 'Preparing'
  return 'Accepted'
}
const stageTone = (s: Stage) => (s === 'Ready' ? 'green' : s === 'Preparing' ? 'amber' : s === 'Completed' ? 'gray' : s === 'Served' ? 'violet' : s === 'Cancelled' ? 'red' : 'blue') as 'green'
const totalOf = (o: Order) => o.bill?.total ?? totals(o.lines, o.discountPct).total
const titleOf = (o: Order) => (o.tableId ? `Table ${o.tableId}` : `#${o.no}`)
const dayStart = (offset = 0) => new Date().setHours(0, 0, 0, 0) - offset * 86400000
const dateOf = (ts: number) => new Date(ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: new Date(ts).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })

type View = 'today' | 'live' | 'all'
type When = 'today' | 'yesterday' | '7d' | '30d' | 'all'
type Status = 'all' | 'open' | 'paid' | 'cancelled'
type Ch = 'all' | 'dine' | 'take' | 'online'

export default function Orders() {
  const { orders, kots, storeOnline, setStoreOnline, injectOnlineOrder, settleOrder, toast, openOrder } = usePos()
  const demo = useAccount((s) => s.demo)
  const [view, setView] = useTab<View>('orders', 'today')
  const [ch, setCh] = useState<Ch>('all')
  const [when, setWhen] = useState<When>('7d')
  const [status, setStatus] = useState<Status>('all')
  const [pay, setPay] = useState<PayMode | 'all'>('all')
  const [q, setQ] = useState('')
  const [limit, setLimit] = useState(40)
  const [openId, setOpenId] = useState<string | null>(null)
  const [paying, setPaying] = useState<string | null>(null)
  const [autoAccept, setAutoAccept] = useState(true)
  useNow(30000)

  const list = useMemo(() => {
    const from = view === 'today' ? dayStart() : { today: dayStart(), yesterday: dayStart(1), '7d': dayStart(6), '30d': dayStart(29), all: 0 }[when]
    const to = view === 'all' && when === 'yesterday' ? dayStart() : Infinity
    const s = q.trim().toLowerCase()
    return orders
      .filter((o) => {
        if (view === 'live') return o.status === 'open'
        // Today: every order placed or paid today, open ones included.
        const t = view === 'today' ? Math.max(o.paidAt ?? 0, o.createdAt) : o.paidAt ?? o.createdAt
        if (t < from || t >= to) return false
        if (status !== 'all' && o.status !== status) return false
        if (pay !== 'all' && o.payMode !== pay) return false
        return true
      })
      .filter((o) => ch === 'all' || (ch === 'online' ? ONLINE.includes(o.channel) : ch === 'dine' ? o.channel === 'Dine In' : o.channel === 'Takeaway'))
      .filter((o) => !s || [o.billNo, `#${o.no}`, o.tableId, o.customer, o.phone, o.channel, o.online?.extId, ...o.lines.map((l) => l.name)].some((x) => x && String(x).toLowerCase().includes(s)))
      // Today lists open orders first (newest on top), then the day's bills.
      .sort((a, b) => (view === 'today' ? Number(b.status === 'open') - Number(a.status === 'open') : 0) || (b.paidAt ?? b.createdAt) - (a.paidAt ?? a.createdAt))
  }, [orders, view, ch, when, status, pay, q])

  const shown = list.slice(0, limit)
  const live = orders.filter((o) => o.status === 'open')
  const online = live.filter((o) => ONLINE.includes(o.channel))
  const paidInList = list.filter((o) => o.status === 'paid')
  const listTotal = paidInList.reduce((s, o) => s + totalOf(o), 0)
  const todayAll = useMemo(() => orders.filter((o) => Math.max(o.paidAt ?? 0, o.createdAt) >= dayStart()), [orders])
  const todayPaid = todayAll.filter((o) => o.status === 'paid')
  const todaySales = todayPaid.reduce((s, o) => s + totalOf(o), 0)
  const todayOpen = todayAll.filter((o) => o.status === 'open')
  const addable = todayOpen.filter(canAddItems)
  const addItems = (o: Order) => (openOrder(o.id), toast({ title: `Adding to ${orderLabel(o)}`, body: 'Pick items, then press KOT. A new KOT prints for the added items.', tone: 'info' }))
  const selected = orders.find((o) => o.id === openId) ?? null
  const payingOrder = orders.find((o) => o.id === paying && o.status === 'open')

  // Group history by day so a long list reads like a register.
  const groups = useMemo(() => {
    if (view !== 'all') return [{ day: '', items: shown }]
    const g: { day: string; items: Order[] }[] = []
    for (const o of shown) {
      const t = o.paidAt ?? o.createdAt
      const d = t >= dayStart() ? 'Today' : t >= dayStart(1) ? 'Yesterday' : new Date(t).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
      if (g[g.length - 1]?.day !== d) g.push({ day: d, items: [] })
      g[g.length - 1].items.push(o)
    }
    return g
  }, [shown, view])

  return (
    <Page
      title="Orders"
      toolbar={
        <>
          <Segmented id="ord-view" value={view} onChange={(v) => (setView(v), setLimit(40))} options={[{ value: 'today', label: 'Today', count: todayAll.length }, { value: 'live', label: 'Live', count: live.length }, { value: 'all', label: 'All orders' }]} />
          <Segmented id="ord-ch" value={ch} onChange={setCh} options={[{ value: 'all', label: 'All' }, { value: 'dine', label: 'Dine-in' }, { value: 'take', label: 'Takeaway' }, { value: 'online', label: 'Online' }]} />
        </>
      }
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
      {view === 'live' ? (
        <div className="mb-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
          <StatCard index={0} label="Live orders" value={live.length} icon={<Receipt size={20} />} />
          <StatCard index={1} label="Online orders" value={online.length} icon={<Bike size={20} />} tone="amber" />
          <StatCard index={2} label="Ready to hand over" value={live.filter((o) => stageOf(o, kots) === 'Ready').length} icon={<CheckCircle2 size={20} />} tone="blue" />
          <div className="card flex items-center gap-3 p-3.5 sm:p-4">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-saffron-400 text-white sm:size-11"><Zap size={20} /></span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-medium text-ink-500">Auto-accept + KOT</div>
              <div className="text-sm font-bold">{autoAccept ? 'On' : 'Off'}</div>
            </div>
            <Toggle on={autoAccept} onChange={setAutoAccept} />
          </div>
        </div>
      ) : (
        <>
        {view === 'today' && (
          <div className="mb-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
            <StatCard index={0} label="Orders today" value={todayAll.length} icon={<Sun size={20} />} />
            <StatCard index={1} label="Sales today" value={Math.round(todaySales)} format={(n) => inr(Math.round(n))} icon={<Wallet size={20} />} tone="amber" />
            <StatCard index={2} label="Open, not settled" value={todayOpen.length} icon={<Hourglass size={20} />} tone="blue" />
            <StatCard index={3} label="Takeaway & delivery open" value={addable.length} icon={<ShoppingBag size={20} />} />
          </div>
        )}
        <div className="card mb-3 p-3">
          <div className="flex flex-col gap-2 md:flex-row md:items-center">
            <label className="relative min-w-0 flex-1">
              <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-400" />
              <input value={q} onChange={(e) => (setQ(e.target.value), setLimit(40))} placeholder="Bill no, table, customer, phone or item" className={cn(inputCls, 'pl-9')} enterKeyHint="search" />
              {q && <button aria-label="Clear search" onClick={() => setQ('')} className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-lg text-ink-400 hover:bg-ink-100"><X size={14} /></button>}
            </label>
            <div className={cn('grid gap-2 md:flex', view === 'all' ? 'grid-cols-3' : 'grid-cols-2')}>
              {view === 'all' && (
                <select value={when} onChange={(e) => (setWhen(e.target.value as When), setLimit(40))} className={cn(inputCls, 'md:w-36')} aria-label="Date">
                  <option value="today">Today</option>
                  <option value="yesterday">Yesterday</option>
                  <option value="7d">Last 7 days</option>
                  <option value="30d">Last 30 days</option>
                  <option value="all">All time</option>
                </select>
              )}
              {(
                <select value={status} onChange={(e) => setStatus(e.target.value as Status)} className={cn(inputCls, 'md:w-32')} aria-label="Status">
                  <option value="all">Any status</option>
                  <option value="open">Open</option>
                  <option value="paid">Paid</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              )}
              <select value={pay} onChange={(e) => setPay(e.target.value as PayMode | 'all')} className={cn(inputCls, 'md:w-32')} aria-label="Payment">
                <option value="all">Any payment</option>
                {(['Cash', 'UPI', 'Card', 'Online'] as PayMode[]).map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-500">
            <span><b className="text-ink-800 tabular">{list.length}</b> orders</span>
            <span><b className="text-ink-800 tabular">{paidInList.length}</b> paid · <b className="text-ink-800 tabular">{inr(Math.round(listTotal))}</b></span>
            {list.some((o) => o.status === 'open') && <span><b className="text-ink-800 tabular">{list.filter((o) => o.status === 'open').length}</b> open</span>}
            {list.some((o) => o.status === 'cancelled') && <span className="text-rose-500">{list.filter((o) => o.status === 'cancelled').length} cancelled</span>}
          </div>
        </div>
        </>
      )}

      {groups.map((g) => (
        <div key={g.day || 'live'} className="mb-4">
          {g.day && <div className="mb-2 flex items-center gap-2 px-1 text-xs font-bold text-ink-500"><CalendarDays size={13} />{g.day}<span className="h-px flex-1 bg-ink-100" /><span className="tabular">{inr(Math.round(g.items.filter((o) => o.status === 'paid').reduce((s, o) => s + totalOf(o), 0)))}</span></div>}
          <motion.div layout className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
            <AnimatePresence mode="popLayout">
              {g.items.map((o) => {
                const M = chMeta[o.channel] ?? chMeta['Dine In']
                const stage = stageOf(o, kots)
                return (
                  <motion.div
                    layout
                    key={o.id}
                    initial={{ opacity: 0, y: -8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    transition={softSpring}
                    role="button"
                    tabIndex={0}
                    onClick={() => setOpenId(o.id)}
                    onKeyDown={(e) => e.key === 'Enter' && setOpenId(o.id)}
                    className={cn('card relative cursor-pointer overflow-hidden p-4 pl-5 transition-shadow hover:shadow-(--shadow-lift)', o.status === 'cancelled' && 'opacity-70')}
                  >
                    <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: M.color }} />
                    <div className="flex items-start gap-3">
                      <span className={cn('grid size-11 shrink-0 place-items-center rounded-xl', M.bg)} style={{ color: M.color }}><M.icon size={20} /></span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate font-extrabold">{titleOf(o)}</span>
                          <span className="shrink-0 text-xs font-semibold" style={{ color: M.color }}>{o.channel}</span>
                          <Badge tone={stageTone(stage)} className="ml-auto shrink-0">{stage}</Badge>
                        </div>
                        <div className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-ink-400">
                          <Clock size={11} className="shrink-0" />
                          {o.status === 'open' ? `${clock(o.createdAt)} · ${ago(o.createdAt)}` : view === 'today' ? clock(o.paidAt ?? o.createdAt) : `${dateOf(o.paidAt ?? o.createdAt)}, ${clock(o.paidAt ?? o.createdAt)}`}
                          {o.customer && ` · ${o.customer}`}
                          {!o.tableId && o.phone && ` · ${o.phone}`}
                          {o.billNo && ` · ${o.billNo}`}
                        </div>
                      </div>
                    </div>
                    <div className="mt-3 line-clamp-2 text-[13px] text-ink-600">{o.lines.map((l) => `${l.qty}× ${l.name}`).join(', ') || <span className="text-ink-400">No items</span>}</div>
                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-ink-100 pt-3">
                      <span className="text-lg font-extrabold tabular">{inr(Math.round(totalOf(o)))}</span>
                      <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                        {o.status === 'open' && ['Swiggy', 'Zomato', 'Delivery'].includes(o.channel) && stage === 'Ready' && (
                          <Button size="sm" tone="soft" onClick={() => toast({ title: 'Rider handover sent', body: `${o.channel} notified for #${o.no}`, tone: 'success' })}><Bike size={13} /> Handover</Button>
                        )}
                        {canAddItems(o) && (
                          <Show id="orders.addItems"><Button size="sm" tone="soft" onClick={() => addItems(o)}><Plus size={13} /> Add items</Button></Show>
                        )}
                        {o.status === 'open' && (['Swiggy', 'Zomato'].includes(o.channel) ? (
                          <Button size="sm" tone="primary" onClick={() => settleOrder(o.id, 'UPI')}><CheckCircle2 size={13} /> Complete</Button>
                        ) : (
                          <Button size="sm" tone="primary" onClick={() => setPaying(o.id)}><CheckCircle2 size={13} /> Pay</Button>
                        ))}
                        {o.status === 'paid' && <Badge tone="blue">{o.payMode}</Badge>}
                        <span className="grid size-8 place-items-center rounded-lg text-ink-400"><ArrowRight size={15} /></span>
                      </div>
                    </div>
                  </motion.div>
                )
              })}
            </AnimatePresence>
          </motion.div>
        </div>
      ))}
      {list.length > shown.length && (
        <div className="flex justify-center"><Button onClick={() => setLimit(limit + 40)}>Show more ({list.length - shown.length} left)</Button></div>
      )}
      {list.length === 0 && (
        <Empty icon={<ShoppingBag size={26} />} title="No orders here" body={view === 'live' ? 'New orders from every channel appear here instantly.' : 'Try another date, status or search.'} />
      )}

      <OrderDetail order={selected} onClose={() => setOpenId(null)} onPay={(id) => setPaying(id)} onAddItems={addItems} />
      <SettleSheet open={!!payingOrder} order={payingOrder} onClose={() => setPaying(null)} title={payingOrder ? (payingOrder.tableId ? `Settle Table ${payingOrder.tableId}` : `Settle order #${payingOrder.no}`) : 'Settle'} />
    </Page>
  )
}

// ------------------------------------------------------------------ order detail

function Row({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 py-1.5 text-[13px]">
      <span className="mt-0.5 text-ink-400">{icon}</span>
      <span className="w-20 shrink-0 text-ink-500">{label}</span>
      <span className="min-w-0 flex-1 font-semibold break-words text-ink-800">{children}</span>
    </div>
  )
}

function OrderDetail({ order: o, onClose, onPay, onAddItems }: { order: Order | null; onClose: () => void; onPay: (id: string) => void; onAddItems: (o: Order) => void }) {
  const { kots, openTable, go, print, requestApproval, cancelOrder, voidLine, settleOrder, toast } = usePos()
  const wide = useMedia('(min-width: 768px)')
  const [voidT, setVoidT] = useState<{ key: string; name: string; qty: number; max: number } | 'order' | 'refund' | null>(null)
  const [reason, setReason] = useState('')
  const open = !!o

  const body = o && (() => {
    const M = chMeta[o.channel] ?? chMeta['Dine In']
    const stage = stageOf(o, kots)
    const t = totals(o.lines, o.discountPct)
    const bill = o.bill ?? { subtotal: t.subtotal, discount: t.discount, gst: t.gst, total: t.total }
    const ks = kots.filter((k) => k.orderId === o.id).sort((a, b) => a.createdAt - b.createdAt)
    const isOnline = ['Swiggy', 'Zomato'].includes(o.channel)
    const billText = [`${o.billNo ?? `Order #${o.no}`} · ${o.channel}${o.tableId ? ` · Table ${o.tableId}` : ''}`, ...o.lines.map((l) => `${l.qty} x ${l.name}  ${inr(l.unitPrice * l.qty)}`), `Total ${inr(Math.round(bill.total))}`].join('\n')
    const waTo = (o.phone ?? '').replace(/\D/g, '').slice(-10)
    const reprintKots = async () => {
      if (!ks.length) return toast({ title: 'No KOTs for this order yet', tone: 'info' })
      const by = await requestApproval('reprint', `Reprint KOTs for ${titleOf(o)}`)
      if (!by) return
      const r = await printKots(ks, { reprint: true })
      // No KOT printer set up: fall back to the print dialog.
      if (!r) print({ kind: 'kot', kotId: ks[ks.length - 1].id })
      else toast({ title: 'KOTs sent to the printer', tone: 'success' })
    }
    const reprintBill = async () => {
      if (o.status === 'paid') {
        const by = await requestApproval('reprint', `Reprint bill ${o.billNo ?? `#${o.no}`}`)
        if (!by) return
      }
      print({ kind: 'bill', orderId: o.id, order: o })
    }
    return (
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex items-start gap-3 border-b border-ink-100 p-4">
          <span className={cn('grid size-11 shrink-0 place-items-center rounded-xl', M.bg)} style={{ color: M.color }}><M.icon size={20} /></span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-lg font-extrabold">{titleOf(o)}</span>
              <Badge tone={stageTone(stage)}>{stage}</Badge>
            </div>
            <div className="text-xs text-ink-400">{o.channel}{o.billNo && ` · ${o.billNo}`}{o.no != null && ` · Order #${o.no}`}</div>
            <OrderPrintStatus orderId={o.id} />
          </div>
          <button aria-label="Close" onClick={onClose} className="grid size-9 shrink-0 place-items-center rounded-xl text-ink-500 hover:bg-ink-100"><X size={18} /></button>
        </div>

        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-4">
          <div className="rounded-2xl bg-ink-50 px-3 py-1.5">
            <Row icon={<Clock size={14} />} label="Placed">{dateOf(o.createdAt)}, {clock(o.createdAt)}</Row>
            {o.paidAt && <Row icon={<CheckCircle2 size={14} />} label="Paid">{dateOf(o.paidAt)}, {clock(o.paidAt)}{o.payMode && ` · ${o.payMode}`}</Row>}
            {o.tableId && <Row icon={<Armchair size={14} />} label="Table">{o.tableId} · {o.guests} guest{o.guests === 1 ? '' : 's'}</Row>}
            {(o.customer || o.phone) && <Row icon={<User size={14} />} label="Customer">{o.customer || 'Guest'}{o.phone && <span className="ml-1 text-ink-500">· {o.phone}</span>}</Row>}
            {o.staff && <Row icon={<User size={14} />} label="Staff">{o.staff}</Row>}
            {o.online && <Row icon={<Bike size={14} />} label={o.online.platform}>{o.online.extId}{o.online.payment && ` · ${o.online.payment}`}</Row>}
            {o.online?.address && <Row icon={<MapPin size={14} />} label="Address">{o.online.address}</Row>}
            {o.online?.note && <Row icon={<StickyNote size={14} />} label="Note">{o.online.note}</Row>}
            {o.cancelReason && <Row icon={<Ban size={14} />} label="Cancelled"><span className="text-rose-600">{o.cancelReason}</span></Row>}
          </div>

          <div className="mt-4 mb-1.5 text-xs font-bold tracking-wide text-ink-400 uppercase">Items</div>
          <div className="divide-y divide-ink-100">
            {o.lines.map((l) => (
              <div key={l.key} className="flex items-start gap-2.5 py-2.5">
                <span className="grid h-6 min-w-6 place-items-center rounded-md bg-ink-100 px-1 text-xs font-extrabold tabular">{l.qty}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] font-semibold">{l.name}{l.variant && <span className="text-ink-500"> · {l.variant}</span>}</div>
                  {(l.addOns.length > 0 || l.note) && <div className="text-[11.5px] text-ink-400">{[...l.addOns, l.note].filter(Boolean).join(' · ')}</div>}
                  <div className="text-[11px] text-ink-400 tabular">{inr(l.unitPrice)} each</div>
                </div>
                <span className="text-sm font-bold tabular">{inr(l.unitPrice * l.qty)}</span>
                {o.status === 'open' && (
                  <button aria-label={`Void ${l.name}`} title="Void item" onClick={() => (setReason(''), setVoidT({ key: l.key, name: l.name, qty: 1, max: l.qty }))} className="grid size-7 shrink-0 place-items-center rounded-lg text-ink-300 hover:bg-rose-50 hover:text-rose-500"><Trash2 size={14} /></button>
                )}
              </div>
            ))}
          </div>
          {!!o.voids?.length && (
            <div className="mt-2 rounded-xl bg-rose-50/70 p-2.5 text-[12px] text-rose-700 ring-1 ring-rose-100">
              <div className="mb-1 font-bold">Voided</div>
              {o.voids.map((v, i) => <div key={i}>{v.qty}× {v.name} · {v.reason} · {v.by}, {clock(v.at)}</div>)}
            </div>
          )}

          <div className="mt-3 space-y-1 rounded-2xl bg-ink-50 p-3 text-[13px]">
            <div className="flex justify-between text-ink-500"><span>Subtotal</span><span className="tabular">{inr(bill.subtotal, 2)}</span></div>
            {bill.discount > 0 && <div className="flex justify-between text-brand-700"><span>Discount{o.discountPct ? ` (${o.discountPct}%)` : ''}</span><span className="tabular">− {inr(bill.discount, 2)}</span></div>}
            <div className="flex justify-between text-ink-500"><span>GST</span><span className="tabular">{inr(bill.gst, 2)}</span></div>
            <div className="flex justify-between border-t border-ink-200 pt-1.5 text-base font-extrabold"><span>Total</span><span className="tabular">{inr(Math.round(bill.total))}</span></div>
          </div>

          {ks.length > 0 && (
            <>
              <div className="mt-4 mb-1.5 text-xs font-bold tracking-wide text-ink-400 uppercase">Kitchen</div>
              <div className="space-y-1.5">
                {ks.map((k) => (
                  <div key={k.id} className="flex items-center gap-2.5 rounded-xl p-2 ring-1 ring-ink-100">
                    <span className="grid size-8 place-items-center rounded-lg bg-brand-50 text-brand-700"><ChefHat size={15} /></span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-semibold">KOT #{k.no} · {k.station}{k.addOn && <span className="ml-1.5 rounded-full bg-saffron-50 px-1.5 py-0.5 text-[10px] font-bold text-saffron-600">Added</span>}</div>
                      <div className="truncate text-[11px] text-ink-400">{k.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}</div>
                    </div>
                    <Badge tone={k.status === 'ready' ? 'green' : k.status === 'preparing' ? 'amber' : k.status === 'served' ? 'gray' : 'blue'}>{k.status}</Badge>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="border-t border-ink-100 bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {o.status === 'open' && (
            <div className="mb-2 grid grid-cols-2 gap-2">
              {isOnline ? (
                <Button tone="primary" className="col-span-2" onClick={() => (settleOrder(o.id, 'UPI'), toast({ title: `${titleOf(o)} completed`, tone: 'success' }))}><CheckCircle2 size={16} /> Complete order</Button>
              ) : (
                <Show id="orders.pay"><Button tone="primary" className="col-span-2" onClick={() => onPay(o.id)}><CreditCard size={16} /> Settle & pay {inr(Math.round(bill.total))}</Button></Show>
              )}
              {o.tableId ? (
                <Button onClick={() => (openTable(o.tableId!), go('pos'), onClose())}><Plus size={15} /> Add items</Button>
              ) : canAddItems(o) ? (
                <Show id="orders.addItems"><Button onClick={() => (onAddItems(o), onClose())}><Plus size={15} /> Add items</Button></Show>
              ) : (
                <Button onClick={() => (go('kitchen'), onClose())}><ChefHat size={15} /> Kitchen</Button>
              )}
              <Button onClick={reprintBill}><Printer size={15} /> Pre-bill</Button>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Show id="orders.reprint">{o.status !== 'open' && <Button onClick={reprintBill}><Printer size={15} /> {o.status === 'paid' ? 'Reprint bill' : o.paidAt ? 'Refund slip' : 'Print'}</Button>}</Show>
            <Show id="orders.reprintKot"><Button onClick={reprintKots} disabled={!ks.length}><ChefHat size={15} /> Reprint KOT</Button></Show>
            {waTo.length === 10 ? (
              <Show id="orders.share"><Button onClick={() => window.open(`https://wa.me/91${waTo}?text=${encodeURIComponent(billText)}`, '_blank')}><MessageCircle size={15} /> WhatsApp</Button></Show>
            ) : (
              <Show id="orders.share"><Button onClick={() => (navigator.clipboard?.writeText(billText), toast({ title: 'Bill copied', tone: 'success' }))}><Copy size={15} /> Copy bill</Button></Show>
            )}
            {o.phone && waTo.length === 10 && <Button onClick={() => window.open(`tel:${o.phone}`)}><Phone size={15} /> Call</Button>}
            <Show id="orders.refund">{o.status === 'paid' && <Button tone="danger" onClick={() => (setReason(''), setVoidT('refund'))}><Undo2 size={15} /> Refund</Button>}</Show>
            <Show id="orders.cancel">{o.status === 'open' && <Button tone="danger" className={cn(!(o.phone && waTo.length === 10) && 'col-span-2')} onClick={() => (setReason(''), setVoidT('order'))}><Ban size={15} /> Cancel order</Button>}</Show>
          </div>
        </div>
      </div>
    )
  })()

  return (
    <>
      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-50 flex items-end justify-end md:items-stretch">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-ink-900/35" onClick={onClose} />
            <motion.div
              initial={wide ? { x: '100%' } : { y: '100%' }}
              animate={wide ? { x: 0 } : { y: 0 }}
              exit={wide ? { x: '100%' } : { y: '100%' }}
              transition={softSpring}
              className="relative flex h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl md:h-full md:max-w-md md:rounded-none"
            >
              {!wide && <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-ink-200" />}
              {body}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <Modal open={!!voidT && !!o} onClose={() => setVoidT(null)} title={voidT === 'order' ? `Cancel ${o ? titleOf(o) : 'order'}` : voidT === 'refund' ? `Refund ${o?.billNo ?? (o ? titleOf(o) : 'bill')}` : `Void ${voidT?.name ?? ''}`}>
        {voidT && voidT !== 'order' && voidT !== 'refund' && voidT.max > 1 && (
          <div className="mb-3 flex items-center gap-3">
            <span className="text-sm text-ink-500">Quantity</span>
            <Button size="sm" onClick={() => setVoidT({ ...voidT, qty: Math.max(1, voidT.qty - 1) })}>−</Button>
            <span className="w-6 text-center font-bold tabular">{voidT.qty}</span>
            <Button size="sm" onClick={() => setVoidT({ ...voidT, qty: Math.min(voidT.max, voidT.qty + 1) })}>+</Button>
          </div>
        )}
        <div className="mb-2 text-xs font-semibold text-ink-500">Reason (required, saved in the audit log)</div>
        <div className="mb-2 flex flex-wrap gap-1.5">
          {['Customer changed mind', 'Wrong item punched', 'Quality issue', 'Long wait', 'Duplicate order'].map((r) => (
            <button key={r} onClick={() => setReason(r)} className={cn('rounded-full px-3 py-1.5 text-xs font-semibold ring-1 transition', reason === r ? 'bg-rose-50 text-rose-600 ring-rose-200' : 'text-ink-600 ring-ink-200 hover:bg-ink-50')}>{r}</button>
          ))}
        </div>
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Or type a reason" className="h-10 w-full rounded-xl px-3 text-sm ring-1 ring-ink-200 outline-none focus:ring-2 focus:ring-rose-300" />
        <Button
          tone="danger"
          className="mt-4 w-full"
          disabled={!reason.trim()}
          onClick={async () => {
            if (!o || !voidT) return
            const v = voidT
            setVoidT(null)
            const by = await requestApproval(v === 'refund' ? 'refund' : v === 'order' ? 'cancel' : 'void', v === 'refund' ? `Refund bill ${o.billNo ?? titleOf(o)} (${inr(Math.round(totalOf(o)))}) · ${reason}` : v === 'order' ? `Cancel ${titleOf(o)} order (${inr(Math.round(totalOf(o)))}) · ${reason}` : `Void ${v.qty}× ${v.name} on ${titleOf(o)} · ${reason}`)
            if (!by) return
            if (v === 'refund') {
              // The refund is saved first; the refund slip is a separate print job that may fail and be retried.
              cancelOrder(o.id, reason, by)
              const done = usePos.getState().orders.find((x) => x.id === o.id)
              if (done && !(await printBill(done))) print({ kind: 'bill', orderId: o.id, order: done })
              onClose()
            } else if (v === 'order') (cancelOrder(o.id, reason, by), onClose())
            else voidLine(o.id, v.key, v.qty, reason, by)
          }}
        >
          <Ban size={16} /> {voidT === 'order' ? 'Cancel order' : voidT === 'refund' ? 'Refund and print slip' : 'Void item'}
        </Button>
      </Modal>
    </>
  )
}
