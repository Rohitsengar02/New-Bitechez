import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ShoppingBag, ChefHat, ConciergeBell, X, ArrowRight, Bike, QrCode, PackageX } from 'lucide-react'
import { useOps } from '@/store/ops'
import { usePos, type Order, type Kot, type ScreenId } from '@/store/pos'
import { playAlert } from '@/lib/sound'
import { cn } from '@/lib/format'
import { spring } from './ui'

// Bottom-right cards for things that need the team: a new order from QR or an app, a new KOT, a table request.

type Alert = { id: number; kind: 'order' | 'kot' | 'request' | 'stock'; title: string; body: string; meta?: string; go: ScreenId; tab?: string; cta: string; icon: 'order' | 'online' | 'qr' | 'kot' | 'request' | 'stock' }
const LIFE = 8000
let seq = 0

const items = (ks: Kot[]) => ks.reduce((a, k) => a + k.items.reduce((b, i) => b + i.qty, 0), 0)
const where = (o?: Order, k?: Kot) => (o?.tableId ? `Table ${o.tableId}` : k?.label ?? (o ? `${o.channel} #${o.no}` : ''))

export function LiveAlerts() {
  const [list, setList] = useState<Alert[]>([])
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>())
  const dismiss = (id: number) => {
    clearTimeout(timers.current.get(id))
    timers.current.delete(id)
    setList((l) => l.filter((a) => a.id !== id))
  }

  useEffect(() => {
    const push = (a: Omit<Alert, 'id'>) => {
      const id = ++seq
      setList((l) => [...l.slice(-3), { ...a, id }])
      timers.current.set(id, setTimeout(() => dismiss(id), LIFE))
      playAlert()
    }
    // A raw material dropping below its minimum (after a sale, prep, wastage or a count) shows a card once.
    const unStock = useOps.subscribe((s, prev) => {
      if (s.rawMaterials === prev.rawMaterials || usePos.getState().locked) return
      const was = new Map(prev.rawMaterials.map((r) => [r.id, r.stock]))
      const crossed = s.rawMaterials.filter((r) => { const w = was.get(r.id); return w !== undefined && w >= r.min && r.stock < r.min })
      if (!crossed.length) return
      const q = (n: number) => Math.round(n * 100) / 100
      push({
        kind: 'stock',
        icon: 'stock',
        title: crossed.length === 1 ? `Low stock · ${crossed[0].name}` : `${crossed.length} items running low`,
        body: crossed.map((r) => (r.stock <= 0 ? `${r.name} is out` : `${r.name} ${q(r.stock)} ${r.unit} left (min ${q(r.min)})`)).join(' · '),
        go: 'inventory',
        tab: 'alerts',
        cta: 'Reorder'
      })
    })
    const s0 = usePos.getState()
    const seenO = new Set(s0.orders.map((o) => o.id))
    const seenK = new Set(s0.kots.map((k) => k.id))
    const seenR = new Set(s0.requests.map((r) => r.id))
    const unsub = usePos.subscribe((s, prev) => {
      if (s.locked && prev.locked) return
      const newOrders = s.orders !== prev.orders ? s.orders.filter((o) => !seenO.has(o.id)) : []
      const newKots = s.kots !== prev.kots ? s.kots.filter((k) => !seenK.has(k.id)) : []
      const newReqs = s.requests !== prev.requests ? s.requests.filter((r) => !seenR.has(r.id)) : []
      newOrders.forEach((o) => seenO.add(o.id))
      newKots.forEach((k) => seenK.add(k.id))
      newReqs.forEach((r) => seenR.add(r.id))
      const fresh = (t: number) => Date.now() - t < 60_000

      const used = new Set<string>()
      for (const o of newOrders) {
        if (!fresh(o.createdAt)) continue
        const ks = newKots.filter((k) => k.orderId === o.id)
        // Orders someone just accepted in the Accept / Reject popup: only their KOT is announced (below).
        const accepted = s.incoming.some((i) => (i.e.type === 'online' ? i.e.channelOrderId === o.online?.channelOrderId : ks.some((k) => k.qrRef === i.id)))
        const incoming = !accepted && (o.online || ['QR', 'Swiggy', 'Zomato'].includes(o.channel))
        if (!incoming) continue
        ks.forEach((k) => used.add(k.id))
        const n = items(ks) || o.lines.reduce((a, l) => a + l.qty, 0)
        push({
          kind: 'order',
          icon: o.online ? 'online' : 'qr',
          title: o.online ? `${o.online.test ? 'Test' : 'New'} ${o.channel} order` : `New QR order · ${where(o)}`,
          body: `${n} item${n === 1 ? '' : 's'}${o.customer ? ` for ${o.customer}` : ''}${ks.length ? ` · ${ks.length} KOT${ks.length > 1 ? 's' : ''} sent` : ''}`,
          meta: o.online ? `#${o.online.extId}` : undefined,
          go: o.online ? 'channels' : 'orders',
          cta: o.online ? 'Open' : 'View'
        })
      }
      const byOrder = new Map<string, Kot[]>()
      for (const k of newKots) if (!used.has(k.id) && fresh(k.createdAt)) byOrder.set(k.orderId, [...(byOrder.get(k.orderId) ?? []), k])
      for (const ks of byOrder.values()) {
        const o = s.orders.find((x) => x.id === ks[0].orderId)
        const n = items(ks)
        push({
          kind: 'kot',
          icon: 'kot',
          title: `${ks.length > 1 ? 'KOTs' : 'KOT'} ${ks.map((k) => `#${k.no}`).join(', ')} · ${where(o, ks[0])}`,
          body: `${n} item${n === 1 ? '' : 's'} to ${[...new Set(ks.map((k) => k.station))].join(', ')}`,
          go: 'kitchen',
          cta: 'Kitchen'
        })
      }
      for (const r of newReqs) {
        if (!fresh(r.createdAt)) continue
        push({ kind: 'request', icon: 'request', title: `Table ${r.table} · ${r.type}`, body: r.note, meta: r.source, go: 'requests', cta: 'Handle' })
      }
    })
    return () => (unsub(), unStock())
  }, [])

  const tone = {
    order: 'bg-brand-500 text-white',
    online: 'bg-saffron-400 text-ink-900',
    qr: 'bg-brand-500 text-white',
    kot: 'bg-brand-900 text-saffron-300',
    request: 'bg-saffron-50 text-saffron-700 ring-1 ring-saffron-200',
    stock: 'bg-rose-50 text-rose-600 ring-1 ring-rose-100'
  }
  const Icon = { order: ShoppingBag, online: Bike, qr: QrCode, kot: ChefHat, request: ConciergeBell, stock: PackageX }
  const bar = { order: 'bg-brand-500', kot: 'bg-brand-800', request: 'bg-saffron-400', stock: 'bg-rose-400' }

  return (
    <div className="pointer-events-none fixed right-3 bottom-[calc(var(--bb-h)+0.75rem)] left-3 z-[65] flex flex-col items-end gap-2 sm:left-auto lg:right-5 lg:bottom-5">
      <AnimatePresence initial={false}>
        {list.map((a) => {
          const I = Icon[a.icon]
          return (
            <motion.div
              key={a.id}
              layout
              initial={{ opacity: 0, x: 60, scale: 0.96 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 60, transition: { duration: 0.18 } }}
              transition={spring}
              drag="x"
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={{ left: 0, right: 0.6 }}
              onDragEnd={(_, i) => i.offset.x > 80 && dismiss(a.id)}
              className="pointer-events-auto relative w-full overflow-hidden rounded-2xl bg-white shadow-[0_18px_40px_-14px_rgb(11_61_42/0.35)] ring-1 ring-ink-100 sm:w-[360px]"
              role="status"
            >
              <div className="flex items-start gap-3 p-3.5 pr-10">
                <motion.span initial={{ rotate: -12, scale: 0.6 }} animate={{ rotate: 0, scale: 1 }} transition={{ ...spring, delay: 0.05 }} className={cn('relative grid size-11 shrink-0 place-items-center rounded-xl', tone[a.icon])}>
                  <I size={20} />
                  <span className="absolute -top-0.5 -right-0.5 flex size-3">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-saffron-400 opacity-70" />
                    <span className="relative inline-flex size-3 rounded-full bg-saffron-400 ring-2 ring-white" />
                  </span>
                </motion.span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-extrabold text-ink-900">{a.title}</span>
                  </div>
                  <div className="mt-0.5 line-clamp-2 text-xs text-ink-500">{a.body}</div>
                  <div className="mt-2 flex items-center gap-2">
                    <button onClick={() => (usePos.getState().go(a.go, a.tab), dismiss(a.id))} className="flex items-center gap-1 rounded-lg bg-brand-50 px-2.5 py-1 text-xs font-bold text-brand-700 ring-1 ring-brand-100 hover:bg-brand-100">
                      {a.cta} <ArrowRight size={12} />
                    </button>
                    <span className="text-[11px] text-ink-400">Just now{a.meta ? ` · ${a.meta}` : ''}</span>
                  </div>
                </div>
              </div>
              <button onClick={() => dismiss(a.id)} className="absolute top-2.5 right-2.5 grid size-7 place-items-center rounded-lg text-ink-400 hover:bg-ink-100" aria-label="Dismiss"><X size={15} /></button>
              <motion.span initial={{ scaleX: 1 }} animate={{ scaleX: 0 }} transition={{ duration: LIFE / 1000, ease: 'linear' }} className={cn('absolute bottom-0 left-0 h-[3px] w-full origin-left', bar[a.kind])} />
            </motion.div>
          )
        })}
      </AnimatePresence>
    </div>
  )
}
