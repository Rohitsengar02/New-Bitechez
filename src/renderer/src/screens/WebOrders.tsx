import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Bike, Store, Search, RefreshCw, Loader2, Phone, MapPin, Check, ChefHat, PackageCheck, Flame, CreditCard, PartyPopper, X, Receipt, Clock,
  IndianRupee, ShoppingBag, AlertCircle, MessageCircle, StickyNote, ChevronDown, Globe, ArrowLeft
} from 'lucide-react'
import { useAccount } from '@/store/account'
import { usePos } from '@/store/pos'
import { api, errMsg } from '@/lib/api'
import { useMedia } from '@/lib/useNow'
import { Button, Badge, Segmented, StatCard, Drawer, Empty, inputCls, type BadgeTone } from '@/components/ui'
import { inr, cn, ago } from '@/lib/format'

// More tools › Website › Orders. Every order placed on the restaurant's website, paid or not, with the guest,
// the items, the payment and where the kitchen has got to. New orders are accepted in the POS popup as before;
// from here the team marks them ready, out for delivery and delivered, and the guest's tracking page follows live.

type Line = { name: string; variant?: string; addOns?: string[]; qty: number; unit?: number; amount: number; note?: string; veg?: boolean }
export type WebOrder = {
  id: string; code: string; mode: 'delivery' | 'pickup'
  customer: { name: string; phone: string; address?: string; landmark?: string }
  items: Line[]; subtotal: number; delivery_fee: number; gst: number; total: number; note: string
  payment: 'awaiting_payment' | 'paid' | 'failed'; stage: string; kitchen: string | null; channel_order_id: string | null
  created_at: string; paid_at: string | null; updated_at: string | null; outlet: string | null
}
type View = 'all' | 'active' | 'done' | 'cancelled' | 'unpaid'
type Range = 'today' | '7d' | '30d' | 'all'
type Resp = { orders: WebOrder[]; counts: Record<View | 'new', number>; summary: { orders: number; revenue: number; todayOrders: number; todayRevenue: number }; more: boolean }

export const STAGE: Record<string, { label: string; tone: BadgeTone }> = {
  paying: { label: 'Paying now', tone: 'gray' },
  unpaid: { label: 'Not paid', tone: 'red' },
  new: { label: 'New', tone: 'amber' },
  accepted: { label: 'Accepted', tone: 'blue' },
  preparing: { label: 'Preparing', tone: 'blue' },
  ready: { label: 'Food ready', tone: 'violet' },
  dispatched: { label: 'Out for delivery', tone: 'green' },
  delivered: { label: 'Delivered', tone: 'green' },
  rejected: { label: 'Rejected', tone: 'gray' },
  cancelled: { label: 'Cancelled', tone: 'gray' }
}
const stageOf = (o: WebOrder) => STAGE[o.stage] ?? { label: o.stage, tone: 'gray' as BadgeTone }
const doneLabel = (o: WebOrder) => (o.mode === 'pickup' && o.stage === 'delivered' ? 'Picked up' : stageOf(o).label)

const RANGES: [Range, string][] = [['today', 'Today'], ['7d', '7 days'], ['30d', '30 days'], ['all', 'All time']]
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
const itemsLine = (o: WebOrder) => o.items.map((i) => `${i.qty}× ${i.name}${i.variant ? ` (${i.variant})` : ''}`).join(', ')

export default function WebOrders() {
  const a = useAccount((s) => s.account)!
  const toast = usePos((s) => s.toast)
  const go = usePos((s) => s.go)
  const wide = useMedia('(min-width: 1280px)')
  const [view, setView] = useState<View>('all')
  const [range, setRange] = useState<Range>('30d')
  const [term, setTerm] = useState('')
  const [query, setQuery] = useState('')
  const [data, setData] = useState<Resp | null>(null)
  const [busy, setBusy] = useState(false)
  const [moreBusy, setMoreBusy] = useState(false)
  const [err, setErr] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const seq = useRef(0)

  // Search waits for a short pause in typing.
  useEffect(() => {
    const t = setTimeout(() => setQuery(term.trim()), 300)
    return () => clearTimeout(t)
  }, [term])

  const path = useCallback((before?: string) => `/api/me/site/orders?${new URLSearchParams({ view, range, q: query, ...(before ? { before } : {}) })}`, [view, range, query])

  const load = useCallback(
    async (quiet = false) => {
      const n = ++seq.current
      if (!quiet) setBusy(true)
      try {
        const r = await api<Resp>('GET', path(), { token: a.token })
        if (n !== seq.current) return
        // A quiet refresh keeps the older pages the owner already scrolled to.
        setData((d) => {
          if (!quiet || !d) return r
          const last = r.orders[r.orders.length - 1]?.created_at ?? ''
          const tail = r.more ? d.orders.filter((x) => x.created_at < last && !r.orders.some((y) => y.id === x.id)) : []
          return { ...r, orders: [...r.orders, ...tail], more: tail.length ? d.more : r.more }
        })
        setErr('')
      } catch (e) {
        if (n === seq.current) setErr(errMsg(e))
      } finally {
        if (n === seq.current) setBusy(false)
      }
    },
    [path, a.token]
  )
  useEffect(() => void load(), [load])
  // Stays current while open: new orders, payments and the kitchen's progress show up by themselves.
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === 'visible' && void load(true), 15_000)
    return () => clearInterval(t)
  }, [load])

  const loadMore = async () => {
    const last = data?.orders[data.orders.length - 1]
    if (!last) return
    setMoreBusy(true)
    try {
      const r = await api<Resp>('GET', path(last.created_at), { token: a.token })
      setData((d) => (d ? { ...d, orders: [...d.orders, ...r.orders.filter((x) => !d.orders.some((y) => y.id === x.id))], more: r.more } : d))
    } catch (e) {
      toast({ title: errMsg(e), tone: 'warn' })
    } finally {
      setMoreBusy(false)
    }
  }

  const orders = data?.orders ?? []
  const open = orders.find((o) => o.id === openId) ?? null
  // On a big screen the first order is shown beside the list straight away.
  const shown = wide ? (open ?? orders[0] ?? null) : open

  const move = async (o: WebOrder, to: string) => {
    if (!o.channel_order_id) return
    try {
      await api('POST', `/api/me/channels/orders/${o.channel_order_id}/status`, { token: a.token, body: { status: to } })
      setData((d) => (d ? { ...d, orders: d.orders.map((x) => (x.id === o.id ? { ...x, stage: to, kitchen: to, updated_at: new Date().toISOString() } : x)) } : d))
      toast({ title: `Order ${o.code}: ${to === 'delivered' && o.mode === 'pickup' ? 'Picked up' : STAGE[to]?.label ?? to}`, body: 'The guest sees it on their tracking page now.', tone: 'success' })
      void load(true)
    } catch (e) {
      toast({ title: errMsg(e), tone: 'warn' })
    }
  }

  const c = data?.counts
  const s = data?.summary
  const rangeName = RANGES.find((r) => r[0] === range)![1].toLowerCase()

  return (
    <div className="flex flex-col gap-3 xl:h-[calc(100%-3.25rem)]">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard index={0} label="Orders today" value={s?.todayOrders ?? 0} icon={<ShoppingBag size={19} />} sub="Paid website orders" />
        <StatCard index={1} label="Sales today" value={s?.todayRevenue ?? 0} format={(n) => inr(Math.round(n))} icon={<IndianRupee size={19} />} tone="amber" sub="Paid online" />
        <StatCard index={2} label="Running now" value={c?.active ?? 0} icon={<Flame size={19} />} tone="blue" sub={c?.new ? `${c.new} waiting to be accepted` : 'In the kitchen or on the way'} />
        <StatCard index={3} label={range === 'all' ? 'Sales, all time' : range === 'today' ? 'Sales today' : `Sales, last ${rangeName}`} value={s?.revenue ?? 0} format={(n) => inr(Math.round(n))} icon={<Receipt size={19} />} tone="violet" sub={`${s?.orders ?? 0} paid orders`} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Segmented<View>
          id="weborders-view"
          size="sm"
          value={view}
          onChange={(v) => (setView(v), setOpenId(null))}
          options={[
            { value: 'all', label: 'All', count: c?.all },
            { value: 'active', label: 'Running', count: c?.active },
            { value: 'done', label: 'Delivered', count: c?.done },
            { value: 'cancelled', label: 'Rejected', count: c?.cancelled },
            { value: 'unpaid', label: 'Not paid', count: c?.unpaid }
          ]}
        />
        <Segmented<Range> id="weborders-range" size="sm" value={range} onChange={(v) => (setRange(v), setOpenId(null))} options={RANGES.map(([value, label]) => ({ value, label }))} />
        <div className="relative order-last w-full min-w-0 sm:order-none sm:w-auto sm:max-w-72 sm:flex-1">
          <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-400" />
          <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Name, phone or order no." className={cn(inputCls, 'h-9 pl-9')} aria-label="Search website orders" />
          {term && <button onClick={() => setTerm('')} className="absolute top-1/2 right-2 grid size-6 -translate-y-1/2 place-items-center rounded-full text-ink-400 hover:bg-ink-100" aria-label="Clear search"><X size={14} /></button>}
        </div>
        <Button size="sm" onClick={() => load()} disabled={busy} className="ml-auto"><RefreshCw size={14} className={cn(busy && 'animate-spin')} /> Refresh</Button>
      </div>

      <div className="grid min-h-0 flex-1 gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(380px,440px)]">
        <div className="card scroll-thin min-h-0 overflow-hidden xl:overflow-y-auto">
          {!data ? (
            err ? <div className="flex items-center gap-3 p-6 text-sm text-rose-700"><AlertCircle size={18} /> {err} <Button size="sm" onClick={() => load()}>Try again</Button></div> : <div className="grid h-64 place-items-center"><Loader2 className="animate-spin text-brand-500" /></div>
          ) : !orders.length ? (
            <Empty
              icon={<Globe size={24} />}
              title={query ? 'No orders match your search' : view === 'all' ? `No website orders ${range === 'all' ? 'yet' : rangeName === 'today' ? 'today' : `in the last ${rangeName}`}` : 'Nothing here'}
              body={query || view !== 'all' ? 'Try another filter or a longer date range.' : 'Share your website link on WhatsApp, Instagram and Google to get your first order.'}
              action={range !== 'all' && !query ? <Button size="sm" className="mt-2" onClick={() => setRange('all')}>Show all time</Button> : undefined}
            />
          ) : (
            <>
              <div className="sticky top-0 z-[1] hidden grid-cols-[minmax(0,1.4fr)_minmax(0,2fr)_90px_110px_120px] gap-3 border-b border-ink-100 bg-white/95 px-4 py-2 text-[11px] font-semibold tracking-wide text-ink-400 uppercase backdrop-blur md:grid">
                <span>Guest</span><span>Items</span><span>Time</span><span className="text-right">Total</span><span className="text-right">Status</span>
              </div>
              <ul className="divide-y divide-ink-100">
                <AnimatePresence initial={false}>
                  {orders.map((o, i) => (
                    <Row key={o.id} o={o} i={i} active={shown?.id === o.id} onOpen={() => setOpenId(o.id)} />
                  ))}
                </AnimatePresence>
              </ul>
              {data.more && (
                <div className="p-3 text-center">
                  <Button size="sm" onClick={loadMore} disabled={moreBusy}>{moreBusy ? <Loader2 size={14} className="animate-spin" /> : <ChevronDown size={14} />} Show older orders</Button>
                </div>
              )}
            </>
          )}
        </div>

        {wide && (
          <div className="card scroll-thin hidden min-h-0 overflow-y-auto xl:block">
            {shown ? <Detail key={shown.id} o={shown} onMove={move} onPos={() => go('pos')} /> : <Empty icon={<Receipt size={24} />} title="Pick an order" body="Its items, the guest and the payment show here." />}
          </div>
        )}
      </div>

      {!wide && (
        <Drawer open={!!open} onClose={() => setOpenId(null)}>
          {open && (
            <>
              <div className="flex items-center gap-2 border-b border-ink-100 bg-white px-3 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))]">
                <button onClick={() => setOpenId(null)} className="grid size-9 place-items-center rounded-full hover:bg-ink-100" aria-label="Back"><ArrowLeft size={18} /></button>
                <div className="text-sm font-bold">Order {open.code}</div>
              </div>
              <div className="scroll-thin flex-1 overflow-y-auto bg-white pb-[max(1rem,env(safe-area-inset-bottom))]">
                <Detail o={open} onMove={move} onPos={() => (setOpenId(null), go('pos'))} />
              </div>
            </>
          )}
        </Drawer>
      )}
    </div>
  )
}

function ModeIcon({ o, className }: { o: WebOrder; className?: string }) {
  return (
    <span className={cn('grid shrink-0 place-items-center rounded-xl', o.mode === 'pickup' ? 'bg-saffron-50 text-saffron-600' : 'bg-brand-50 text-brand-700', className)}>
      {o.mode === 'pickup' ? <Store size={15} /> : <Bike size={15} />}
    </span>
  )
}

function Row({ o, i, active, onOpen }: { o: WebOrder; i: number; active: boolean; onOpen: () => void }) {
  const st = stageOf(o)
  const fresh = o.stage === 'new'
  return (
    <motion.li layout="position" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18, delay: Math.min(i, 12) * 0.015 }}>
      <button
        onClick={onOpen}
        className={cn(
          'relative grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-left transition-colors md:grid-cols-[minmax(0,1.4fr)_minmax(0,2fr)_90px_110px_120px]',
          active ? 'bg-brand-50/60' : 'hover:bg-ink-50'
        )}
      >
        {active && <motion.span layoutId="weborder-active" className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-brand-500" />}
        <div className="flex min-w-0 items-center gap-3 max-md:contents">
          <ModeIcon o={o} className="size-9" />
          <div className="min-w-0 max-md:hidden">
            <div className="flex items-center gap-1.5 truncate text-sm font-bold">{o.customer.name || 'Guest'}{fresh && <span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-saffron-400 opacity-70" /><span className="relative inline-flex size-2 rounded-full bg-saffron-500" /></span>}</div>
            <div className="font-mono text-[11px] text-ink-400">{o.code}{o.outlet ? <span className="font-sans"> · {o.outlet}</span> : null}</div>
          </div>
        </div>
        {/* phones: one compact block */}
        <div className="min-w-0 md:hidden">
          <div className="flex items-center gap-1.5 truncate text-sm font-bold">{o.customer.name || 'Guest'}<span className="font-mono text-[11px] font-normal text-ink-400">{o.code}</span>{fresh && <span className="size-2 shrink-0 animate-pulse rounded-full bg-saffron-500" />}</div>
          <div className="truncate text-xs text-ink-500">{itemsLine(o)}</div>
          <div className="text-[11px] text-ink-400">{ago(new Date(o.created_at).getTime())} · {o.mode === 'pickup' ? 'Pickup' : 'Delivery'}</div>
        </div>
        <div className="flex flex-col items-end gap-1 md:hidden">
          <span className="text-sm font-bold tabular-nums">{inr(o.total)}</span>
          <Badge tone={st.tone} dot={fresh}>{doneLabel(o)}</Badge>
        </div>
        {/* tablets and desktops: table columns */}
        <div className="truncate text-xs text-ink-500 max-md:hidden">{itemsLine(o)}</div>
        <div className="text-xs text-ink-500 max-md:hidden" title={when(o.created_at)}>{ago(new Date(o.created_at).getTime())}</div>
        <div className="text-right text-sm font-bold tabular-nums max-md:hidden">{inr(o.total)}</div>
        <div className="text-right max-md:hidden"><Badge tone={st.tone} dot={fresh}>{doneLabel(o)}</Badge></div>
      </button>
    </motion.li>
  )
}

const NEXT: Record<string, { to: string; label: string; icon: typeof Check }[]> = {
  accepted: [{ to: 'ready', label: 'Food ready', icon: ChefHat }],
  preparing: [{ to: 'ready', label: 'Food ready', icon: ChefHat }],
  ready: [{ to: 'dispatched', label: 'Out for delivery', icon: Bike }],
  dispatched: [{ to: 'delivered', label: 'Delivered', icon: Check }]
}

function Detail({ o, onMove, onPos }: { o: WebOrder; onMove: (o: WebOrder, to: string) => Promise<void>; onPos: () => void }) {
  const [busy, setBusy] = useState('')
  const pickup = o.mode === 'pickup'
  const st = stageOf(o)
  const steps = useMemo(
    () => [
      { key: 'paid', label: 'Paid online', icon: CreditCard },
      { key: 'accepted', label: 'Accepted', icon: Check },
      { key: 'preparing', label: 'Preparing', icon: Flame },
      { key: 'ready', label: pickup ? 'Ready for pickup' : 'Packed', icon: ChefHat },
      ...(pickup ? [] : [{ key: 'dispatched', label: 'Out for delivery', icon: Bike }]),
      { key: 'delivered', label: pickup ? 'Picked up' : 'Delivered', icon: PartyPopper }
    ],
    [pickup]
  )
  const rank: Record<string, number> = { new: 0, accepted: 1, preparing: 2, ready: 3, dispatched: pickup ? 3 : 4, delivered: pickup ? 4 : 5 }
  const at = o.payment !== 'paid' ? -1 : rank[o.stage] ?? 0
  const stopped = o.stage === 'rejected' || o.stage === 'cancelled' || o.stage === 'unpaid'
  const next = pickup && o.stage === 'ready' ? [{ to: 'delivered', label: 'Picked up', icon: PackageCheck }] : NEXT[o.stage] ?? []
  const phone = o.customer.phone?.replace(/\D/g, '').slice(-10)
  const address = [o.customer.address, o.customer.landmark].filter(Boolean).join(', ')

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className="space-y-4 p-4">
      <div className="flex items-start gap-3">
        <ModeIcon o={o} className="size-11" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2"><span className="text-base font-extrabold">Order {o.code}</span><Badge tone={st.tone} dot={o.stage === 'new'}>{doneLabel(o)}</Badge></div>
          <div className="text-xs text-ink-500">{pickup ? 'Pickup' : 'Delivery'} · {when(o.created_at)}{o.outlet ? ` · ${o.outlet}` : ''}</div>
        </div>
        <div className="text-right"><div className="text-lg font-extrabold tabular-nums">{inr(o.total)}</div><div className={cn('text-[11px] font-semibold', o.payment === 'paid' ? 'text-brand-600' : 'text-rose-600')}>{o.payment === 'paid' ? 'Paid online' : o.stage === 'paying' ? 'Payment pending' : 'Not paid'}</div></div>
      </div>

      {o.stage === 'new' && (
        <div className="flex items-start gap-3 rounded-2xl bg-saffron-50 p-3 text-xs text-saffron-700 ring-1 ring-saffron-100">
          <Clock size={16} className="mt-0.5 shrink-0" />
          <div className="flex-1">Waiting for you to accept. Accept or reject it in the order popup on the POS, so its KOT goes to the kitchen.</div>
          <Button size="sm" onClick={onPos}>Open POS</Button>
        </div>
      )}
      {o.stage === 'unpaid' && <Note tone="red" icon={<AlertCircle size={16} />}>The guest did not finish paying, so this order never reached your kitchen. Nothing to do.</Note>}
      {o.stage === 'paying' && <Note tone="gray" icon={<Loader2 size={16} className="animate-spin" />}>The guest is paying right now. It comes to your POS the moment the payment goes through.</Note>}
      {o.stage === 'rejected' && <Note tone="gray" icon={<X size={16} />}>You rejected this order. Refund the guest from your payment gateway dashboard if you have not already.</Note>}

      {!stopped && o.payment === 'paid' && (
        <ol className="flex items-start justify-between gap-1 rounded-2xl bg-ink-50 p-3">
          {steps.map((s, i) => {
            const done = i <= at
            return (
              <li key={s.key} className="relative flex flex-1 flex-col items-center gap-1 text-center">
                {i > 0 && <span className={cn('absolute top-4 right-1/2 h-0.5 w-full -translate-y-1/2', i <= at ? 'bg-brand-500' : 'bg-ink-200')} />}
                <motion.span initial={false} animate={{ scale: done ? 1 : 0.9 }} className={cn('relative grid size-8 place-items-center rounded-full', done ? 'bg-brand-500 text-white' : i === at + 1 ? 'bg-white text-brand-600 ring-2 ring-brand-300' : 'bg-white text-ink-300 ring-1 ring-ink-200')}>
                  <s.icon size={14} />
                </motion.span>
                <span className={cn('text-[10px] leading-tight font-semibold', done ? 'text-ink-800' : 'text-ink-400')}>{s.label}</span>
              </li>
            )
          })}
        </ol>
      )}

      {next.length > 0 && o.channel_order_id && (
        <div className="flex gap-2">
          {next.map((n) => (
            <Button
              key={n.to}
              tone="primary"
              className="flex-1"
              disabled={!!busy}
              onClick={async () => {
                setBusy(n.to)
                await onMove(o, n.to)
                setBusy('')
              }}
            >
              {busy === n.to ? <Loader2 size={15} className="animate-spin" /> : <n.icon size={15} />} {n.label}
            </Button>
          ))}
        </div>
      )}

      <section className="rounded-2xl p-3 ring-1 ring-ink-100">
        <div className="mb-2 text-[11px] font-semibold tracking-wide text-ink-400 uppercase">Guest</div>
        <div className="text-sm font-bold">{o.customer.name || 'Guest'}</div>
        {phone && (
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-600">
            <span className="tabular-nums">+91 {phone}</span>
            <a href={`tel:+91${phone}`} className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-100"><Phone size={12} /> Call</a>
            <a href={`https://wa.me/91${phone}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-100"><MessageCircle size={12} /> WhatsApp</a>
          </div>
        )}
        {!pickup && address && (
          <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`} target="_blank" rel="noreferrer" className="mt-2 flex items-start gap-2 rounded-xl bg-ink-50 p-2.5 text-xs text-ink-600 hover:bg-ink-100">
            <MapPin size={14} className="mt-0.5 shrink-0 text-brand-600" /> <span>{address}</span>
          </a>
        )}
        {o.note && <div className="mt-2 flex items-start gap-2 rounded-xl bg-saffron-50 p-2.5 text-xs text-saffron-700"><StickyNote size={14} className="mt-0.5 shrink-0" /> {o.note}</div>}
      </section>

      <section className="rounded-2xl p-3 ring-1 ring-ink-100">
        <div className="mb-2 text-[11px] font-semibold tracking-wide text-ink-400 uppercase">Items</div>
        <div className="space-y-2">
          {o.items.map((l, i) => (
            <div key={i} className="flex items-start gap-2 text-sm">
              <span className="grid h-6 min-w-6 place-items-center rounded-md bg-ink-100 px-1 text-xs font-bold tabular-nums">{l.qty}</span>
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{l.name}{l.variant ? <span className="font-normal text-ink-500"> ({l.variant})</span> : null}</div>
                {!!l.addOns?.length && <div className="text-xs text-ink-500">+ {l.addOns.join(', ')}</div>}
                {l.note && <div className="text-xs text-saffron-700">{l.note}</div>}
              </div>
              <span className="tabular-nums">{inr(l.amount)}</span>
            </div>
          ))}
        </div>
        <div className="mt-3 space-y-1 border-t border-dashed border-ink-200 pt-2 text-xs text-ink-500">
          <div className="flex justify-between"><span>Items</span><span className="tabular-nums">{inr(o.subtotal)}</span></div>
          {o.delivery_fee > 0 && <div className="flex justify-between"><span>Delivery</span><span className="tabular-nums">{inr(o.delivery_fee)}</span></div>}
          <div className="flex justify-between"><span>GST</span><span className="tabular-nums">₹{Number(o.gst).toFixed(2)}</span></div>
          <div className="flex justify-between pt-1 text-sm font-extrabold text-ink-900"><span>{o.payment === 'paid' ? 'Paid online' : 'Total'}</span><span className="tabular-nums">{inr(o.total)}</span></div>
        </div>
      </section>

      <div className="space-y-1 text-[11px] text-ink-400">
        <div>Placed {when(o.created_at)}</div>
        {o.paid_at && <div>Paid {when(o.paid_at)}</div>}
        {o.updated_at && o.stage !== 'new' && o.payment === 'paid' && <div>Last update {when(o.updated_at)}</div>}
      </div>
    </motion.div>
  )
}

function Note({ tone, icon, children }: { tone: 'red' | 'gray'; icon: React.ReactNode; children: React.ReactNode }) {
  return <div className={cn('flex items-start gap-3 rounded-2xl p-3 text-xs ring-1', tone === 'red' ? 'bg-rose-50 text-rose-700 ring-rose-100' : 'bg-ink-50 text-ink-600 ring-ink-100')}><span className="mt-0.5 shrink-0">{icon}</span><div>{children}</div></div>
}
