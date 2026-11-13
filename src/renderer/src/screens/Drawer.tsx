import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Wallet, ArrowDownLeft, ArrowUpRight, Unlock, Calculator, IndianRupee, Banknote } from 'lucide-react'
import { usePos, currentStaff } from '@/store/pos'
import { useOps, type DrawerEvent } from '@/store/ops'
import { Page, StatCard, Badge, Button, Modal, Field, inputCls, SectionTitle, Empty } from '@/components/ui'
import { inr, clock, cn } from '@/lib/format'
import { can } from '@/lib/roles'

const notes = [500, 200, 100, 50, 20, 10, 5, 2, 1]
const sign: Record<DrawerEvent['kind'], number> = { open: 0, 'no sale': 0, 'cash sale': 1, float: 1, payout: -1 }
const tone: Record<DrawerEvent['kind'], 'green' | 'red' | 'blue' | 'gray' | 'amber'> = { 'cash sale': 'green', float: 'blue', payout: 'red', open: 'gray', 'no sale': 'amber' }

export default function Drawer() {
  const { drawer, drawerEvent } = useOps()
  const pos = usePos()
  const me = currentStaff()
  const [act, setAct] = useState<null | 'payout' | 'float' | 'no sale'>(null)
  const [amt, setAmt] = useState('')
  const [note, setNote] = useState('')
  const [count, setCount] = useState(false)
  const [qty, setQty] = useState<Record<number, string>>({})

  const start = new Date().setHours(0, 0, 0, 0)
  const today = drawer.filter((d) => d.at >= start)
  const sum = (k: DrawerEvent['kind']) => today.filter((d) => d.kind === k).reduce((a, d) => a + d.amount, 0)
  const expected = today.reduce((a, d) => a + sign[d.kind] * d.amount, 0)
  const counted = notes.reduce((a, n) => a + n * (Number(qty[n]) || 0), 0)

  const submit = async () => {
    const amount = Math.round(Number(amt) || 0)
    if (act !== 'no sale' && amount <= 0) return
    if (act === 'payout' && !can(me.role, 'cash.move')) {
      const ok = await pos.requestApproval('cash.move', `Pay out ${inr(amount)}${note ? ` (${note})` : ''}`)
      if (!ok) return
    }
    drawerEvent({ kind: act!, amount: act === 'no sale' ? 0 : amount, by: me.name, note: note || undefined })
    pos.log(act === 'no sale' ? 'Drawer opened (no sale)' : act === 'payout' ? 'Cash payout' : 'Float added', `${act === 'no sale' ? '' : inr(amount)} ${note}`.trim())
    if (act !== 'no sale') pos.cashMove(pos.shifts.find((s) => !s.end)?.id ?? '', act === 'payout' ? 'out' : 'in', amount)
    pos.toast({ title: act === 'no sale' ? 'Drawer opened' : act === 'payout' ? 'Payout recorded' : 'Float added', body: act === 'no sale' ? 'Logged as no sale' : inr(amount), tone: 'success' })
    setAct(null), setAmt(''), setNote('')
  }

  const saveCount = () => {
    const diff = counted - expected
    pos.log('Drawer count', `Counted ${inr(counted)}, expected ${inr(expected)}, ${diff === 0 ? 'no difference' : `${diff > 0 ? 'over' : 'short'} ${inr(Math.abs(diff))}`}`)
    pos.toast({ title: diff === 0 ? 'Drawer matches' : diff > 0 ? `Over by ${inr(diff)}` : `Short by ${inr(-diff)}`, body: `Counted ${inr(counted)}`, tone: diff === 0 ? 'success' : 'warn' })
    setCount(false), setQty({})
  }

  return (
    <Page
      title="Cash drawer"
      subtitle="Every drawer open, cash sale, payout and float is logged with who did it. Count the drawer any time to see if it is short or over."
      actions={<Button tone="primary" onClick={() => setCount(true)}><Calculator size={16} /> Count drawer</Button>}
    >
      <div className="mb-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard index={0} label="Expected cash" value={expected} format={(n) => inr(Math.round(n))} icon={<Wallet size={20} />} />
        <StatCard index={1} label="Cash sales today" value={sum('cash sale')} format={(n) => inr(Math.round(n))} icon={<IndianRupee size={20} />} tone="blue" />
        <StatCard index={2} label="Payouts today" value={sum('payout')} format={(n) => inr(Math.round(n))} icon={<ArrowUpRight size={20} />} tone="red" />
        <StatCard index={3} label="No-sale opens" value={today.filter((d) => d.kind === 'no sale').length} icon={<Unlock size={20} />} tone="amber" sub="Watch this number" />
      </div>

      <div className="mb-5 grid grid-cols-3 gap-2.5">
        {([['payout', 'Pay out', ArrowUpRight, 'text-rose-500 bg-rose-50'], ['float', 'Add float', ArrowDownLeft, 'text-brand-600 bg-brand-50'], ['no sale', 'No sale', Unlock, 'text-saffron-600 bg-saffron-50']] as const).map(([k, label, Icon, cls], i) => (
          <motion.button key={k} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} whileHover={{ y: -3 }} whileTap={{ scale: 0.97 }} onClick={() => setAct(k)} className="card flex flex-col items-center gap-2 p-4 text-center sm:flex-row sm:text-left">
            <span className={cn('grid size-11 place-items-center rounded-xl', cls)}><Icon size={20} /></span>
            <span className="text-sm font-bold">{label}</span>
          </motion.button>
        ))}
      </div>

      <div className="card p-4">
        <SectionTitle icon={<Banknote size={16} />}>Today's drawer log</SectionTitle>
        {today.length === 0 ? (
          <Empty icon={<Wallet size={22} />} title="Nothing yet today" body="Cash sales and payouts appear here as they happen." />
        ) : (
          <ul className="divide-y divide-ink-100">
            <AnimatePresence initial={false}>
              {[...today].reverse().map((d) => (
                <motion.li key={d.id} layout initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} className="flex items-center gap-3 py-2.5">
                  <span className="w-16 shrink-0 text-xs text-ink-400 tabular">{clock(d.at)}</span>
                  <Badge tone={tone[d.kind]}>{d.kind}</Badge>
                  <span className="min-w-0 flex-1 truncate text-sm text-ink-600">{d.note ?? ''} <span className="text-ink-400">· {d.by}</span></span>
                  <span className={cn('font-bold tabular', sign[d.kind] > 0 ? 'text-brand-600' : sign[d.kind] < 0 ? 'text-rose-500' : 'text-ink-300')}>
                    {sign[d.kind] === 0 ? '–' : `${sign[d.kind] > 0 ? '+' : '−'}${inr(d.amount)}`}
                  </span>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
      </div>

      <Modal
        open={!!act}
        onClose={() => setAct(null)}
        title={act === 'payout' ? 'Pay out cash' : act === 'float' ? 'Add float' : 'Open drawer without a sale'}
        footer={<Button tone="primary" className="w-full" onClick={submit}>{act === 'no sale' ? 'Open drawer' : 'Save'}</Button>}
      >
        <div className="space-y-3">
          {act !== 'no sale' && (
            <Field label="Amount (₹)">
              <input autoFocus inputMode="numeric" value={amt} onChange={(e) => setAmt(e.target.value.replace(/\D/g, ''))} className={cn(inputCls, 'h-12 text-lg font-bold')} placeholder="0" />
            </Field>
          )}
          <Field label={act === 'no sale' ? 'Reason' : 'Note'}>
            <input value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} placeholder={act === 'payout' ? 'e.g. Vegetable vendor' : act === 'float' ? 'e.g. Change from bank' : 'e.g. Change for customer'} />
          </Field>
          {act === 'payout' && !can(me.role, 'cash.move') && <p className="text-xs text-saffron-600">A manager PIN is needed for payouts on your role.</p>}
        </div>
      </Modal>

      <Modal open={count} onClose={() => setCount(false)} title="Count the drawer" footer={<Button tone="primary" className="w-full" onClick={saveCount}>Save count</Button>}>
        <div className="grid grid-cols-3 gap-2">
          {notes.map((n) => (
            <label key={n} className="rounded-xl bg-ink-50 p-2">
              <span className="block text-xs font-bold text-ink-500">₹{n} ×</span>
              <input inputMode="numeric" value={qty[n] ?? ''} onChange={(e) => setQty({ ...qty, [n]: e.target.value.replace(/\D/g, '') })} className="mt-1 h-9 w-full rounded-lg bg-white px-2 text-sm font-bold ring-1 ring-ink-200 outline-none focus:ring-2 focus:ring-brand-400" placeholder="0" />
            </label>
          ))}
        </div>
        <div className="mt-4 space-y-1.5 rounded-xl bg-ink-50 p-3 text-sm">
          <div className="flex justify-between"><span className="text-ink-500">Counted</span><span className="font-bold tabular">{inr(counted)}</span></div>
          <div className="flex justify-between"><span className="text-ink-500">Expected</span><span className="font-bold tabular">{inr(expected)}</span></div>
          <div className={cn('flex justify-between border-t border-ink-200 pt-1.5 font-bold', counted - expected === 0 ? 'text-brand-600' : 'text-rose-500')}>
            <span>Difference</span><span className="tabular">{counted - expected >= 0 ? '+' : '−'}{inr(Math.abs(counted - expected))}</span>
          </div>
        </div>
      </Modal>
    </Page>
  )
}
