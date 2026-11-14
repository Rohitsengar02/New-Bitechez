import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Armchair, Users, Clock, Plus, Pencil, LayoutGrid, Check, ArrowRightLeft, Merge, Sparkles, CalendarCheck, CreditCard, QrCode, ChefHat, X, Banknote, Smartphone, CircleDot, Ban, Printer, Trash2 } from 'lucide-react'
import { usePos, totals, tableState, floorNames, type PayMode } from '@/store/pos'
import { TableEditor, FloorEditor } from './TablesManage'
import type { DiningTable, Floor } from '@/data/seed'
import { type TableStatus } from '@/data/seed'
import { Page, Segmented, Badge, Button, Modal, Drawer, Empty, VegDot, softSpring, spring } from '@/components/ui'
import { inr, mins, cn } from '@/lib/format'
import { useNow, useMedia } from '@/lib/useNow'
import { TableQrModal } from '@/components/TableQr'
import { TableArt } from '@/components/TableArt'

const statusStyle: Record<TableStatus, { card: string; dot: string; label: string; tone: 'green' | 'amber' | 'violet' | 'blue' }> = {
  available: { card: 'bg-gradient-to-b from-brand-50/70 to-white', dot: 'bg-brand-500', label: 'Available', tone: 'green' },
  occupied: { card: 'bg-gradient-to-b from-saffron-50 to-white', dot: 'bg-saffron-500', label: 'Occupied', tone: 'amber' },
  reserved: { card: 'bg-gradient-to-b from-ink-50 to-white', dot: 'bg-ink-500', label: 'Reserved', tone: 'violet' },
  cleaning: { card: 'bg-gradient-to-b from-brand-50 to-white', dot: 'bg-brand-500', label: 'Cleaning', tone: 'blue' }
}

export default function Tables() {
  const { tables, orders, kots, openTable, settleOrder, setTableStatus, moveTable, mergeTables, requests, requestApproval, voidLine, cancelOrder, print } = usePos()
  const [voidT, setVoidT] = useState<{ key: string; name: string; qty: number; max: number } | 'order' | null>(null)
  const [reason, setReason] = useState('')
  const [qrOpen, setQrOpen] = useState(false)
  const floorList = usePos((s) => s.floors)
  const floors = useMemo(() => floorNames(floorList, tables), [floorList, tables])
  const [manage, setManage] = useState(false)
  const [editTable, setEditTable] = useState<DiningTable | 'new' | null>(null)
  const [editFloor, setEditFloor] = useState<Floor | 'new' | null>(null)
  const [floor, setFloor] = useState(floors[0] ?? '')
  useEffect(() => {
    if (floors.length && !floors.includes(floor)) setFloor(floors[0])
  }, [floors, floor])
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
        <Page title="Tables">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="no-scrollbar flex max-w-full gap-1.5 overflow-x-auto">
              {(['occupied', 'available', 'reserved', 'cleaning'] as TableStatus[]).map((s) => (
                <motion.button key={s} whileTap={{ scale: 0.96 }} onClick={() => setFilter(filter === s ? 'all' : s)} className={cn('flex h-10 shrink-0 items-center gap-2 rounded-xl bg-white px-3 text-[13px] font-semibold text-ink-600 shadow-(--shadow-card) ring-1 ring-ink-100 transition', filter === s && 'ring-2 ring-brand-400')}>
                  <span className={cn('size-2.5 rounded-full', statusStyle[s].dot)} />
                  {statusStyle[s].label}
                  <span className="font-extrabold text-ink-900 tabular">{count(s)}</span>
                </motion.button>
              ))}
            </div>
            <div className="ml-auto flex max-w-full items-center gap-2">
              {floors.length > 0 && <Segmented id="floor" value={floor} onChange={(f) => (setFloor(f), setSel(null))} options={floors.map((f) => ({ value: f, label: f, count: all.filter((t) => t.floor === f && t.status === 'occupied').length }))} />}
              {!manage && <Button onClick={() => setQrOpen(true)}><QrCode size={16} /> <span className="hidden sm:inline">QR codes</span></Button>}
              <Button tone={manage ? 'primary' : 'secondary'} aria-label={manage ? 'Done' : 'Edit layout'} onClick={() => (setManage(!manage), setSel(null), setMoveMode(null))}>{manage ? <><Check size={16} /> Done</> : <><LayoutGrid size={16} /> <span className="hidden sm:inline">Edit layout</span></>}</Button>
            </div>
          </div>

          {manage && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-2xl bg-brand-50/70 p-3 text-sm ring-1 ring-brand-100">
              <span className="mr-auto font-semibold text-brand-800">Tap a table to change its name, seats or shape.</span>
              {floor && <Button size="sm" onClick={() => setEditFloor(floorList.find((f) => f.name === floor) ?? { id: `virtual:${floor}`, name: floor, sort: floors.indexOf(floor) + 1 })}><Pencil size={14} /> Rename {floor}</Button>}
              <Button size="sm" onClick={() => setEditFloor('new')}><Plus size={14} /> Add floor</Button>
              <Button size="sm" tone="primary" disabled={!floors.length} onClick={() => setEditTable('new')}><Plus size={14} /> Add table</Button>
            </div>
          )}

          {!floors.length && (
            <div className="card"><Empty icon={<Armchair size={26} />} title="Set up your floor plan" body="Add a floor or area, then add your tables with their seats and shape." action={<Button tone="primary" onClick={() => (setManage(true), setEditFloor('new'))}><Plus size={16} /> Add first floor</Button>} /></div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            <AnimatePresence mode="popLayout" initial={false}>
              {list.map((t) => {
                const st = statusStyle[t.status]
                const m = t.order ? mins(now - t.order.createdAt) : 0
                const late = m >= 75 ? 'red' : m >= 45 ? 'amber' : null
                const value = t.order ? totals(t.order.lines).total : 0
                return (
                  <motion.button
                    layout
                    key={t.id}
                    initial={{ opacity: 0, scale: 0.94 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.92 }}
                    transition={softSpring}
                    whileHover={{ y: -3 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={() => (manage ? setEditTable(t) : moveMode && sel && sel !== t.id ? (moveMode === 'move' ? moveTable(sel, t.id) : mergeTables(sel, t.id), setMoveMode(null), setSel(t.id)) : setSel(t.id))}
                    className={cn('group relative flex flex-col overflow-hidden rounded-2xl bg-white text-left shadow-(--shadow-card) ring-1 ring-ink-100 transition-shadow hover:shadow-(--shadow-lift)', sel === t.id && !manage && 'ring-2 !ring-brand-500', moveMode && sel !== t.id && 'animate-pulse', manage && 'ring-2 ring-dashed !ring-brand-300')}
                  >
                    <div className={cn('relative h-28 px-2 pt-2 sm:h-32', st.card)}>
                      <div className="h-full transition-transform duration-300 group-hover:scale-[1.04]">
                        <TableArt seats={t.seats} status={t.status} guests={t.order?.guests} name={t.name} shape={t.shape} />
                      </div>
                      <span className="absolute top-2.5 right-2.5 flex size-2.5">
                        {t.status === 'occupied' && <span className={cn('absolute inline-flex size-full animate-ping rounded-full opacity-60', st.dot)} />}
                        <span className={cn('relative inline-flex size-2.5 rounded-full', st.dot)} />
                      </span>
                      {manage && <span className="absolute top-2 left-2 grid size-7 place-items-center rounded-full bg-white text-brand-600 shadow ring-1 ring-brand-200"><Pencil size={13} /></span>}
                      {qrTables.has(t.id) && !manage && (
                        <span className="absolute top-2 left-2 flex items-center gap-1 rounded-full bg-ink-900 px-2 py-0.5 text-[10px] font-bold text-white shadow-lg"><QrCode size={11} /> QR</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 px-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="text-[15px] leading-tight font-extrabold tracking-tight">{t.name}</div>
                        <div className="flex items-center gap-1 truncate text-[11px] text-ink-400">
                          <Users size={11} />
                          {t.order ? `${t.order.guests}/${t.seats}` : t.seats} · {t.status === 'reserved' ? <span className="truncate font-semibold text-ink-600">{t.reservedFor}</span> : st.label}
                        </div>
                      </div>
                      {t.order && (
                        <div className="text-right">
                          <div className="text-[14px] font-extrabold tabular">{inr(value)}</div>
                          <div className={cn('inline-flex items-center gap-0.5 text-[11px] font-bold tabular', late === 'red' ? 'text-rose-500' : late === 'amber' ? 'text-saffron-600' : 'text-ink-400')}><Clock size={10} /> {m}m</div>
                        </div>
                      )}
                    </div>
                    {t.order && (
                      <div className="h-1 bg-ink-100">
                        <div className={cn('h-full transition-[width] duration-700', late === 'red' ? 'bg-rose-500' : late === 'amber' ? 'bg-saffron-400' : 'bg-brand-500')} style={{ width: `${Math.min(100, (m / 90) * 100)}%` }} />
                      </div>
                    )}
                  </motion.button>
                )
              })}
              {manage && floor && (
                <motion.button layout key="__add" initial={{ opacity: 0 }} animate={{ opacity: 1 }} onClick={() => setEditTable('new')} className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-brand-200 bg-white/60 text-sm font-bold text-brand-600 hover:bg-brand-50">
                  <Plus size={22} /> Add table
                </motion.button>
              )}
            </AnimatePresence>
          </div>
          {!manage && floors.length > 0 && !list.length && filter === 'all' && (
            <div className="card mt-3"><Empty icon={<Armchair size={26} />} title={`No tables on ${floor} yet`} action={<Button tone="primary" onClick={() => (setManage(true), setEditTable('new'))}><Plus size={16} /> Add table</Button>} /></div>
          )}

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
            <motion.aside initial={{ width: 0, opacity: 0 }} animate={{ width: 380, opacity: 1 }} exit={{ width: 0, opacity: 0 }} transition={softSpring} className="shrink-0 overflow-hidden py-4 pr-4">
              <div className="card h-full w-[360px] overflow-hidden">{detail}</div>
            </motion.aside>
          )}
        </AnimatePresence>
      ) : (
        <Drawer open={!!selected && !moveMode} onClose={() => setSel(null)}>{detail}</Drawer>
      )}

      <TableEditor table={editTable} floor={floor} floors={floors} onClose={() => setEditTable(null)} />
      <FloorEditor floor={editFloor} onClose={() => setEditFloor(null)} onSaved={(n) => setFloor(n)} />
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
