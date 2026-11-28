import { useState } from 'react'
import { Show } from '@/lib/access'
import { motion } from 'motion/react'
import { Clock4, PlayCircle, StopCircle, Users, ArrowDownCircle, ArrowUpCircle, FileBarChart, Wallet, History, Lock } from 'lucide-react'
import { usePos } from '@/store/pos'
import { Page, StatCard, Badge, Button, Modal, Field, inputCls, SectionTitle, Avatar, AnimatedNumber, Segmented } from '@/components/ui'
import { inr, clock, cn } from '@/lib/format'
import { useNow } from '@/lib/useNow'

export default function Shifts() {
  const { shifts, openShift, closeShift, cashMove, toast } = usePos()
  const now = useNow(30000)
  const active = shifts.filter((s) => !s.end)
  const closed = shifts.filter((s) => s.end)
  const cur = active[0]
  const [cashModal, setCashModal] = useState<'in' | 'out' | null>(null)
  const [amount, setAmount] = useState('')
  const [closeModal, setCloseModal] = useState(false)
  const [counted, setCounted] = useState('')
  const [openModal, setOpenModal] = useState(false)
  const [opening, setOpening] = useState('5000')

  const hours = cur ? (now - cur.start) / 3600000 : 0
  const pct = Math.min(1, hours / 8)
  const expected = cur ? cur.openingCash + cur.cashIn - cur.cashOut : 0
  const today = active.reduce((a, s) => ({ open: a.open + s.openingCash, in: a.in + s.cashIn, out: a.out + s.cashOut, sales: a.sales + s.sales }), { open: 0, in: 0, out: 0, sales: 0 })

  return (
    <Page
      title="Shift management"
      subtitle="Open and close shifts, record cash in and out, and run the day-close Z-report."
      actions={
        <>
          <Show id="shifts.dayclose"><Button onClick={() => toast({ title: 'Z-report generated', body: 'Sent to the owner on WhatsApp', tone: 'success' })}><FileBarChart size={16} /> Day close</Button></Show>
          <Show id="shifts.open"><Button tone="primary" onClick={() => setOpenModal(true)}><PlayCircle size={16} /> Open shift</Button></Show>
        </>
      }
    >
      <div className="mb-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard index={0} label="Total shifts" value={shifts.length} icon={<Clock4 size={20} />} tone="gray" />
        <StatCard index={1} label="Active" value={active.length} icon={<PlayCircle size={20} />} />
        <StatCard index={2} label="Closed" value={closed.length} icon={<StopCircle size={20} />} tone="blue" />
        <StatCard index={3} label="Staff on duty" value={active.length + 3} icon={<Users size={20} />} tone="violet" sub="incl. kitchen and captains" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        {cur ? (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="card relative overflow-hidden p-5">
            <div className="absolute -top-16 -right-16 size-56 rounded-full bg-brand-50" />
            <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
              <div className="relative mx-auto size-36 shrink-0 sm:mx-0">
                <svg viewBox="0 0 120 120" className="size-full -rotate-90">
                  <circle cx="60" cy="60" r="52" stroke="#e9edeb" strokeWidth="10" fill="none" />
                  <motion.circle cx="60" cy="60" r="52" stroke="url(#shiftGrad)" strokeWidth="10" fill="none" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: pct }} transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }} />
                  <defs>
                    <linearGradient id="shiftGrad"><stop offset="0%" stopColor="#31d17f" /><stop offset="100%" stopColor="#059652" /></linearGradient>
                  </defs>
                </svg>
                <div className="absolute inset-0 grid place-items-center text-center">
                  <div>
                    <div className="text-2xl font-extrabold tabular">{Math.floor(hours)}h {Math.round((hours % 1) * 60)}m</div>
                    <div className="text-[11px] text-ink-400">of 8h shift</div>
                  </div>
                </div>
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <Avatar name={cur.staff} />
                  <div>
                    <div className="font-bold">{cur.staff}</div>
                    <div className="text-xs text-ink-400">{cur.role} · started {clock(cur.start)}</div>
                  </div>
                  <Badge tone="green" dot className="ml-auto">Live</Badge>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2">
                  <div className="rounded-xl bg-ink-50 p-2.5"><div className="text-[11px] text-ink-400">Sales</div><AnimatedNumber value={cur.sales} format={(n) => inr(Math.round(n))} className="font-extrabold" /></div>
                  <div className="rounded-xl bg-ink-50 p-2.5"><div className="text-[11px] text-ink-400">Orders</div><div className="font-extrabold tabular">{cur.orders}</div></div>
                  <div className="rounded-xl bg-ink-50 p-2.5"><div className="text-[11px] text-ink-400">Drawer</div><AnimatedNumber value={expected} format={(n) => inr(Math.round(n))} className="font-extrabold" /></div>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <Show id="shifts.cash"><Button size="sm" onClick={() => setCashModal('in')}><ArrowDownCircle size={14} className="text-brand-600" /> Cash in</Button></Show>
                  <Show id="shifts.cash"><Button size="sm" onClick={() => setCashModal('out')}><ArrowUpCircle size={14} className="text-rose-500" /> Cash out</Button></Show>
                  <Button size="sm" onClick={() => toast({ title: 'Shift report ready', body: `${cur.staff} · ${cur.orders} orders`, tone: 'info' })}><FileBarChart size={14} /> Report</Button>
                  <Button size="sm" tone="dark" onClick={() => setCloseModal(true)}><StopCircle size={14} /> Close</Button>
                </div>
              </div>
            </div>
          </motion.div>
        ) : (
          <div className="card grid place-items-center p-10 text-center text-sm text-ink-500">No active shift. Open one to start billing.</div>
        )}

        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }} className="card p-5">
          <SectionTitle icon={<Wallet size={18} />}>Today's cash summary</SectionTitle>
          {[
            ['Opening cash', today.open, 'text-ink-700'],
            ['Cash in', today.in, 'text-brand-600'],
            ['Cash out', -today.out, 'text-rose-500']
          ].map(([l, v, c]) => (
            <div key={l as string} className="flex justify-between border-b border-dashed border-ink-100 py-2.5 text-sm">
              <span className="text-ink-500">{l}</span>
              <span className={cn('font-bold tabular', c as string)}>{(v as number) < 0 ? '-' : ''}{inr(Math.abs(v as number))}</span>
            </div>
          ))}
          <div className="mt-3 flex items-center justify-between rounded-2xl bg-ink-900 p-4 text-white">
            <span className="text-sm text-ink-300">Net cash in drawers</span>
            <AnimatedNumber value={today.open + today.in - today.out} format={(n) => inr(Math.round(n))} className="text-2xl font-extrabold" />
          </div>
          <div className="mt-3 text-xs text-ink-400">Total sales across active shifts: <b className="text-ink-700">{inr(today.sales)}</b></div>
        </motion.div>
      </div>

      <div className="card mt-4 overflow-hidden">
        <div className="p-4 pb-0"><SectionTitle icon={<History size={18} />}>Shift history</SectionTitle></div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-[13px]">
            <thead className="text-[11px] font-bold tracking-wide text-ink-400 uppercase">
              <tr>{['Staff', 'Start', 'End', 'Opening', 'Cash in', 'Cash out', 'Sales', 'Status'].map((h) => <th key={h} className="px-4 py-2">{h}</th>)}</tr>
            </thead>
            <tbody>
              {shifts.map((s, i) => (
                <motion.tr key={s.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.03 }} className="border-t border-ink-100 hover:bg-ink-50/60">
                  <td className="px-4 py-2.5"><span className="flex items-center gap-2"><Avatar name={s.staff} className="size-7 text-[10px]" /><span className="font-semibold">{s.staff}</span></span></td>
                  <td className="px-4 py-2.5 text-ink-500">{new Date(s.start).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}, {clock(s.start)}</td>
                  <td className="px-4 py-2.5 text-ink-500">{s.end ? clock(s.end) : '—'}</td>
                  <td className="px-4 py-2.5 tabular">{inr(s.openingCash)}</td>
                  <td className="px-4 py-2.5 text-brand-600 tabular">+{inr(s.cashIn)}</td>
                  <td className="px-4 py-2.5 text-rose-500 tabular">-{inr(s.cashOut)}</td>
                  <td className="px-4 py-2.5 font-bold tabular">{inr(s.sales)}</td>
                  <td className="px-4 py-2.5">{s.end ? <Badge>Closed</Badge> : <Badge tone="green" dot>Active</Badge>}</td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={!!cashModal} onClose={() => setCashModal(null)} title={cashModal === 'in' ? 'Cash in' : 'Cash out'}>
        <Field label="Amount (₹)"><input autoFocus className={cn(inputCls, 'h-12 text-lg font-bold')} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} /></Field>
        <Field label="Reason"><input className={cn(inputCls, 'mt-1')} placeholder={cashModal === 'in' ? 'Change float top-up' : 'Vegetable vendor payment'} /></Field>
        <Button tone="primary" className="mt-4 w-full" disabled={!amount || !cur} onClick={() => (cashMove(cur!.id, cashModal!, Number(amount)), setAmount(''), setCashModal(null), toast({ title: `Cash ${cashModal} recorded`, body: inr(Number(amount)), tone: 'success' }))}>Record</Button>
      </Modal>

      <Modal open={closeModal} onClose={() => setCloseModal(false)} title="Close shift · blind count">
        <p className="mb-3 flex items-start gap-2 rounded-xl bg-saffron-50 p-3 text-xs text-saffron-600"><Lock size={14} className="mt-0.5 shrink-0" /> Count the drawer before you see the expected amount. The difference is logged in the audit trail.</p>
        <Field label="Cash counted (₹)"><input autoFocus className={cn(inputCls, 'h-12 text-lg font-bold')} inputMode="numeric" value={counted} onChange={(e) => setCounted(e.target.value.replace(/\D/g, ''))} /></Field>
        {counted && (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="mt-3 grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-xl bg-ink-50 p-3"><div className="text-xs text-ink-400">Expected</div><div className="font-bold tabular">{inr(expected)}</div></div>
            <div className={cn('rounded-xl p-3', Number(counted) - expected === 0 ? 'bg-brand-50 text-brand-700' : 'bg-rose-50 text-rose-600')}><div className="text-xs opacity-70">Difference</div><div className="font-bold tabular">{inr(Number(counted) - expected)}</div></div>
          </motion.div>
        )}
        <Button tone="dark" className="mt-4 w-full" disabled={!counted} onClick={async () => { setCloseModal(false); const by = await usePos.getState().requestApproval('shift.close', `Close ${cur!.staff}'s shift · counted ${inr(Number(counted))}, expected ${inr(expected)}`); if (!by) return; usePos.getState().log('Blind count', `${cur!.staff}: counted ${inr(Number(counted))}, expected ${inr(expected)}, diff ${inr(Number(counted) - expected)}`); closeShift(cur!.id); setCounted(''); toast({ title: 'Shift closed', body: 'Report sent to the owner on WhatsApp', tone: 'success' }) }}>Close shift</Button>
      </Modal>

      <Modal open={openModal} onClose={() => setOpenModal(false)} title="Open a new shift">
        <Field label="Opening cash (₹)"><input className={cn(inputCls, 'h-12 text-lg font-bold')} inputMode="numeric" value={opening} onChange={(e) => setOpening(e.target.value.replace(/\D/g, ''))} /></Field>
        <div className="mt-3"><Segmented id="open-role" value="Cashier" onChange={() => {}} options={[{ value: 'Cashier', label: 'Cashier' }, { value: 'Manager', label: 'Manager' }]} /></div>
        <Button tone="primary" className="mt-4 w-full" onClick={() => (openShift('Rohit Sengar', 'Owner', Number(opening)), setOpenModal(false), toast({ title: 'Shift opened', tone: 'success' }))}><PlayCircle size={16} /> Start shift</Button>
      </Modal>
    </Page>
  )
}
