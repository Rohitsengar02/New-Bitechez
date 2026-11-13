import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Armchair, Users, Clock, Plus, ArrowRightLeft, Merge, Sparkles, CalendarCheck, CreditCard, QrCode, ChefHat, X, Banknote, Smartphone, CircleDot, Ban, Printer, Trash2 } from 'lucide-react'
import { usePos, totals, tableState, type PayMode } from '@/store/pos'
import { floors, type TableStatus } from '@/data/seed'
import { Page, Segmented, Badge, Button, Modal, Drawer, Empty, VegDot, softSpring, spring } from '@/components/ui'
import { inr, mins, cn } from '@/lib/format'
import { useNow, useMedia } from '@/lib/useNow'
import { TableQrModal } from '@/components/TableQr'

const statusStyle: Record<TableStatus, { card: string; dot: string; label: string; tone: 'green' | 'amber' | 'violet' | 'blue' }> = {
  available: { card: 'bg-white ring-ink-100', dot: 'bg-brand-500', label: 'Available', tone: 'green' },
  occupied: { card: 'bg-gradient-to-br from-saffron-50 to-white ring-saffron-100', dot: 'bg-saffron-500', label: 'Occupied', tone: 'amber' },
  reserved: { card: 'bg-gradient-to-br from-violet-50 to-white ring-violet-100', dot: 'bg-violet-500', label: 'Reserved', tone: 'violet' },
  cleaning: { card: 'bg-gradient-to-br from-sky-50 to-white ring-sky-100', dot: 'bg-sky-500', label: 'Cleaning', tone: 'blue' }
}

function Chairs({ seats, active }: { seats: number; active: boolean }) {
  const top = Math.ceil(seats / 2)
  const bottom = Math.floor(seats / 2)
  const chair = cn('h-1.5 w-4 rounded-full transition-colors', active ? 'bg-saffron-300' : 'bg-ink-200')
  return (
    <>
      <div className="absolute -top-0.5 inset-x-0 flex justify-center gap-1.5">{Array.from({ length: top }, (_, i) => <span key={i} className={chair} />)}</div>
      <div className="absolute -bottom-0.5 inset-x-0 flex justify-center gap-1.5">{Array.from({ length: bottom }, (_, i) => <span key={i} className={chair} />)}</div>
    </>
  )
}

export default function Tables() {
  const { tables, orders, kots, openTable, settleOrder, setTableStatus, moveTable, mergeTables, requests, requestApproval, voidLine, cancelOrder, print } = usePos()
  const [voidT, setVoidT] = useState<{ key: string; name: string; qty: number; max: number } | 'order' | null>(null)
  const [reason, setReason] = useState('')
  const [qrOpen, setQrOpen] = useState(false)
  const [floor, setFloor] = useState(floors[0])
  const [filter, setFilter] = useState<TableStatus | 'all'>('all')
  const [sel, setSel] = useState<string | null>(null)
  const [moveMode, setMoveMode] = useState<'move' | 'merge' | null>(null)
  const [settle, setSettle] = useState(false)
  const now = useNow(15000)
  const wide = useMedia('(min-width: 1280px)')

  const all = useMemo(() => tableState(tables, orders), [tables, orders])
  const list = all.filter((t) => t.floor === floor && (filter === 'all' || t.status === filter))
  const count = (s: TableStatus) => all.filter((t) => t.floor === floor && t.status === s).length
  const selected = all.find((t) => t.id === sel)
  const qrTables = new Set(requests.filter((r) => r.source === 'QR' && r.status !== 'done').map((r) => r.table))

  const detail = selected && (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-ink-100 p-4">
        <span className={cn('grid size-12 place-items-center rounded-2xl text-lg font-extrabold', selected.status === 'occupied' ? 'bg-saffron-100 text-saffron-600' : 'bg-brand-50 text-brand-700')}>{selected.name}</span>
        <div className="flex-1">
          <div className="font-bold">Table {selected.name}</div>
          <div className="text-xs text-ink-400">{selected.floor} · {selected.seats} seats</div>
        </div>
        <Badge tone={statusStyle[selected.status].tone} dot>{statusStyle[selected.status].label}</Badge>
        <button onClick={() => setSel(null)} className="grid size-8 place-items-center rounded-lg text-ink-400 hover:bg-ink-100"><X size={17} /></button>
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-4">
        {selected.order ? (
          <>
            <div className="mb-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-ink-50 p-2.5"><div className="text-[11px] text-ink-400">Guests</div><div className="font-bold">{selected.order.guests}</div></div>
              <div className="rounded-xl bg-ink-50 p-2.5"><div className="text-[11px] text-ink-400">Seated</div><div className="font-bold tabular">{mins(now - selected.order.createdAt)}m</div></div>
              <div className="rounded-xl bg-ink-50 p-2.5"><div className="text-[11px] text-ink-400">KOTs</div><div className="font-bold">{kots.filter((k) => k.orderId === selected.order!.id).length}</div></div>
            </div>
            <div className="mb-1 text-[11px] font-bold tracking-wide text-ink-400 uppercase">Current order</div>
            {selected.order.lines.map((l) => (
              <div key={l.key} className="group flex items-center gap-2 border-b border-dashed border-ink-100 py-2 text-[13px]">
                <VegDot veg={l.veg} />
                <span className="flex-1 truncate font-medium">{l.name}</span>
                <span className="text-ink-400 tabular">×{l.qty}</span>
                <span className="w-16 text-right font-semibold tabular">{inr(l.unitPrice * l.qty)}</span>
                <button onClick={() => (setReason(''), setVoidT({ key: l.key, name: l.name, qty: 1, max: l.qty }))} title="Void item" className="grid size-7 place-items-center rounded-lg text-ink-300 transition hover:bg-rose-50 hover:text-rose-500"><Ban size={14} /></button>
              </div>
            ))}
            <div className="mt-3 space-y-1 text-[13px]">
              {(() => {
                const t = totals(selected.order!.lines, selected.order!.discountPct)
                return (
                  <>
                    <div className="flex justify-between text-ink-500"><span>Subtotal</span><span className="tabular">{inr(t.subtotal, 2)}</span></div>
                    <div className="flex justify-between text-ink-500"><span>GST 5%</span><span className="tabular">{inr(t.gst, 2)}</span></div>
                    <div className="flex justify-between rounded-xl bg-brand-50 px-3 py-2 text-base font-extrabold text-brand-700"><span>Total</span><span className="tabular">{inr(t.total)}</span></div>
                  </>
                )
              })()}
            </div>
          </>
        ) : selected.status === 'reserved' ? (
          <Empty icon={<CalendarCheck size={26} />} title="Reserved" body={selected.reservedFor} />
        ) : selected.status === 'cleaning' ? (
          <Empty icon={<Sparkles size={26} />} title="Being cleaned" body="Mark it ready once the table is reset." />
        ) : (
          <Empty icon={<Armchair size={26} />} title="Table is free" body="Start an order or hold it for a reservation." />
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 border-t border-ink-100 p-4">
        {selected.order ? (
          <>
            <Button tone="soft" onClick={() => openTable(selected.id)}><Plus size={16} /> Add items</Button>
            <Button tone="primary" onClick={() => setSettle(true)}><CreditCard size={16} /> Settle bill</Button>
            <Button onClick={() => setMoveMode('move')}><ArrowRightLeft size={16} /> Move</Button>
            <Button onClick={() => setMoveMode('merge')}><Merge size={16} /> Merge</Button>
            <Button onClick={() => print({ kind: 'bill', orderId: selected.order!.id, order: selected.order! })}><Printer size={16} /> Pre-bill</Button>
            <Button tone="danger" onClick={() => (setReason(''), setVoidT('order'))}><Trash2 size={16} /> Cancel</Button>
          </>
        ) : selected.status === 'cleaning' ? (
          <Button tone="primary" className="col-span-2" onClick={() => setTableStatus(selected.id, 'available')}><Sparkles size={16} /> Mark as ready</Button>
        ) : selected.status === 'reserved' ? (
          <>
            <Button tone="primary" onClick={() => (setTableStatus(selected.id, 'available'), openTable(selected.id))}><Users size={16} /> Seat guests</Button>
            <Button onClick={() => setTableStatus(selected.id, 'available')}><X size={16} /> Cancel</Button>
          </>
        ) : (
          <>
            <Button tone="primary" onClick={() => openTable(selected.id)}><Plus size={16} /> New order</Button>
            <Button onClick={() => setTableStatus(selected.id, 'reserved')}><CalendarCheck size={16} /> Reserve</Button>
          </>
        )}
      </div>
    </div>
  )

  return (
    <div className="flex h-full">
      <div className="min-w-0 flex-1">
        <Page
          title="Tables"
          subtitle="Tap a table to see its order. Timers turn amber after 45 minutes and red after 75."
          actions={<><Button onClick={() => setQrOpen(true)}><QrCode size={16} /> Table QR codes</Button><Segmented id="floor" value={floor} onChange={(f) => (setFloor(f), setSel(null))} options={floors.map((f) => ({ value: f, label: f, count: all.filter((t) => t.floor === f && t.status === 'occupied').length }))} /></>}
        >
          <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(['occupied', 'available', 'reserved', 'cleaning'] as TableStatus[]).map((s) => (
              <motion.button key={s} whileTap={{ scale: 0.97 }} onClick={() => setFilter(filter === s ? 'all' : s)} className={cn('card flex items-center gap-3 p-3 text-left transition', filter === s && 'ring-2 ring-brand-400')}>
                <span className={cn('size-3 rounded-full', statusStyle[s].dot)} />
                <span className="flex-1 text-[13px] font-semibold text-ink-600">{statusStyle[s].label}</span>
                <span className="text-xl font-extrabold tabular">{count(s)}</span>
              </motion.button>
            ))}
          </div>

          <motion.div layout className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 2xl:grid-cols-6">
            <AnimatePresence mode="popLayout">
              {list.map((t, i) => {
                const st = statusStyle[t.status]
                const m = t.order ? mins(now - t.order.createdAt) : 0
                const late = m >= 75 ? 'red' : m >= 45 ? 'amber' : null
                const value = t.order ? totals(t.order.lines).total : 0
                return (
                  <motion.button
                    layout
                    key={t.id}
                    initial={{ opacity: 0, scale: 0.92 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    transition={{ ...softSpring, delay: i * 0.02 }}
                    whileHover={{ y: -3 }}
                    whileTap={{ scale: 0.96 }}
                    onClick={() => (moveMode && sel && sel !== t.id ? (moveMode === 'move' ? moveTable(sel, t.id) : mergeTables(sel, t.id), setMoveMode(null), setSel(t.id)) : setSel(t.id))}
                    className={cn('relative rounded-2xl p-3.5 pt-4 text-left shadow-(--shadow-card) ring-1 transition-shadow hover:shadow-(--shadow-lift)', st.card, sel === t.id && 'ring-2 !ring-brand-500', moveMode && sel !== t.id && 'animate-pulse')}
                  >
                    <Chairs seats={t.seats} active={t.status === 'occupied'} />
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="text-xl font-extrabold tracking-tight">{t.name}</div>
                        <div className="flex items-center gap-1 text-[11px] text-ink-400"><Users size={11} />{t.order ? `${t.order.guests}/${t.seats}` : t.seats} seats</div>
                      </div>
                      <span className="relative mt-1 flex size-2.5">
                        {t.status === 'occupied' && <span className={cn('absolute inline-flex size-full animate-ping rounded-full opacity-60', st.dot)} />}
                        <span className={cn('relative inline-flex size-2.5 rounded-full', st.dot)} />
                      </span>
                    </div>
                    <div className="mt-3 min-h-[2.4rem]">
                      {t.order ? (
                        <div className="flex items-end justify-between gap-2">
                          <span className={cn('flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[11px] font-bold tabular', late === 'red' ? 'bg-rose-500 text-white' : late === 'amber' ? 'bg-saffron-400 text-ink-900' : 'bg-white/80 text-ink-600 ring-1 ring-ink-100')}>
                            <Clock size={11} /> {m}m
                          </span>
                          <span className="text-[15px] font-extrabold text-ink-800 tabular">{inr(value)}</span>
                        </div>
                      ) : t.status === 'reserved' ? (
                        <div className="truncate text-[11px] font-semibold text-violet-600">{t.reservedFor}</div>
                      ) : (
                        <div className="text-[11px] font-semibold text-ink-400">{st.label}</div>
                      )}
                    </div>
                    {qrTables.has(t.id) && (
                      <span className="absolute -top-2 -right-2 flex items-center gap-1 rounded-full bg-ink-900 px-2 py-0.5 text-[10px] font-bold text-white shadow-lg"><QrCode size={11} /> QR</span>
                    )}
                  </motion.button>
                )
              })}
            </AnimatePresence>
          </motion.div>

          <AnimatePresence>
            {moveMode && (
              <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} className="fixed inset-x-3 bottom-28 z-30 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-ink-900 p-3 pl-4 text-sm text-white shadow-2xl lg:bottom-6">
                <CircleDot size={18} className="text-saffron-400" />
                <span className="flex-1">Tap the table to {moveMode} {sel} {moveMode === 'move' ? 'to' : 'into'}</span>
                <Button size="sm" tone="secondary" onClick={() => setMoveMode(null)}>Cancel</Button>
              </motion.div>
            )}
          </AnimatePresence>
        </Page>
      </div>

      {wide ? (
        <AnimatePresence>
          {selected && (
            <motion.aside initial={{ width: 0, opacity: 0 }} animate={{ width: 380, opacity: 1 }} exit={{ width: 0, opacity: 0 }} transition={softSpring} className="shrink-0 overflow-hidden py-5 pr-5">
              <div className="card h-full w-[360px] overflow-hidden">{detail}</div>
            </motion.aside>
          )}
        </AnimatePresence>
      ) : (
        <Drawer open={!!selected && !moveMode} onClose={() => setSel(null)}>{detail}</Drawer>
      )}

      <TableQrModal open={qrOpen} onClose={() => setQrOpen(false)} tables={tables} />

      <Modal open={!!voidT && !!selected?.order} onClose={() => setVoidT(null)} title={voidT === 'order' ? `Cancel order on ${selected?.name}` : `Void ${voidT?.name ?? ''}`}>
        {voidT && voidT !== 'order' && voidT.max > 1 && (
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
            const o = selected!.order!
            const v = voidT!
            setVoidT(null)
            const by = await requestApproval(v === 'order' ? 'cancel' : 'void', v === 'order' ? `Cancel Table ${selected!.name} order (${inr(totals(o.lines).total)}) · ${reason}` : `Void ${v.qty}× ${v.name} on Table ${selected!.name} · ${reason}`)
            if (!by) return
            if (v === 'order') (cancelOrder(o.id, reason, by), setSel(null))
            else voidLine(o.id, v.key, v.qty, reason, by)
          }}
        >
          <Ban size={16} /> {voidT === 'order' ? 'Cancel order' : 'Void item'}
        </Button>
      </Modal>

      <Modal open={settle && !!selected?.order} onClose={() => setSettle(false)} title={`Settle Table ${selected?.name ?? ''}`}>
        {selected?.order && (
          <>
            <div className="mb-4 rounded-2xl bg-ink-900 p-4 text-white">
              <div className="text-xs text-ink-300">Amount due</div>
              <div className="text-3xl font-extrabold tabular">{inr(totals(selected.order.lines).total)}</div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {([['UPI', Smartphone], ['Cash', Banknote], ['Card', CreditCard]] as const).map(([m, Icon]) => (
                <motion.button key={m} whileTap={{ scale: 0.94 }} transition={spring} onClick={() => (settleOrder(selected.order!.id, m as PayMode), setSettle(false))} className="flex flex-col items-center gap-2 rounded-2xl p-4 ring-1 ring-ink-200 hover:bg-brand-50 hover:ring-brand-300">
                  <Icon size={24} className="text-brand-600" />
                  <span className="text-sm font-bold">{m}</span>
                </motion.button>
              ))}
            </div>
            <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-400"><ChefHat size={13} /> Ready KOTs for this table are marked served automatically.</p>
          </>
        )}
      </Modal>
    </div>
  )
}
