import { useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { ChevronLeft, ChevronRight, Download, FileText, IndianRupee, Plus, Settings2, Trash2, Wallet, CheckCircle2, HandCoins, Undo2, Users } from 'lucide-react'
import { usePos } from '@/store/pos'
import { useOps, localDay, type PayEntry, type Payslip } from '@/store/ops'
import { staff } from '@/data/seed'
import { useDirectory, type StaffMember } from '@/store/directory'
import { useAccount } from '@/store/account'
import { StatCard, Badge, Button, Avatar, SectionTitle, Modal, Field, inputCls, Segmented } from '@/components/ui'
import { cn, inr } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { monthKey, monthLabel, shiftMonth, monthSummary, hm, type MonthSummary, type HrData } from '@/lib/payroll'
import { downloadXlsx, downloadPdf, rs } from '@/lib/exporters'

const payLabel = (m: StaffMember) => (m.hr?.amount ? `${inr(m.hr.amount)} / ${m.hr.payType === 'monthly' ? 'month' : m.hr.payType === 'daily' ? 'day' : 'hour'}` : 'Pay not set')

/** Month-wise salary: attendance → payable days → pay, minus advances, plus bonus and overtime. */
export function Payroll() {
  const now = useNow(60000)
  const ops = useOps()
  const dir = useDirectory((s) => s.staff)
  const [month, setMonth] = useState(monthKey())
  const [open, setOpen] = useState<string | null>(null)
  const [rules, setRules] = useState(false)
  const team: StaffMember[] = useMemo(() => (dir.length ? dir.filter((m) => m.active) : staff.map((s) => ({ ...s, pinHash: '', active: true, createdAt: 0 }))), [dir])
  const data: HrData = { attendance: ops.attendance, dayMarks: ops.dayMarks, holidays: ops.holidays, policy: ops.hrPolicy }
  const rows = team.map((m) => ({ m, sum: monthSummary(m.id, month, m.hr, data, ops.ledger, now), slip: ops.payslips.find((p) => p.id === `${m.id}_${month}`) }))
  const total = rows.reduce((t, r) => t + (r.slip?.net ?? r.sum.net), 0)
  const paid = rows.filter((r) => r.slip).reduce((t, r) => t + r.slip!.net, 0)
  const advances = rows.reduce((t, r) => t + r.sum.advances, 0)
  const restaurant = useAccount((s) => s.account?.restaurant.name) ?? ops.outlet.name

  const exportXlsx = () =>
    downloadXlsx(`bitechez-salary-${month}`, [
      {
        name: 'Salary',
        title: `${restaurant} · Salary sheet · ${monthLabel(month)}`,
        rows: [
          ['Staff', 'Role', 'Pay type', 'Rate', 'Present', 'Half days', 'Paid leave', 'Unpaid/absent', 'Week off/holiday', 'Payable days', 'Hours', 'OT hours', 'Late', 'Base', 'Overtime', 'Bonus', 'Deductions', 'Advances', 'Net pay', 'Status', 'Paid on', 'Mode'],
          ...rows.map(({ m, sum, slip }) => [m.name, m.role, m.hr?.payType ?? '', m.hr?.amount ?? 0, sum.present, sum.half, sum.leave, sum.unpaid + sum.absent, sum.off, sum.payable, Math.round(sum.hours * 10) / 10, Math.round(sum.otHours * 10) / 10, sum.late, slip?.base ?? sum.base, slip?.ot ?? sum.ot, slip?.bonus ?? sum.bonus, slip?.deductions ?? sum.deductions, slip?.advances ?? sum.advances, slip?.net ?? sum.net, slip ? 'Paid' : 'Due', slip ? new Date(slip.paidAt).toLocaleDateString('en-IN') : '', slip?.mode ?? '']),
          ['Total', '', '', null, null, null, null, null, null, null, null, null, null, null, null, null, null, advances, total, '', '', '']
        ],
        widths: [22, 10, 9, 10, 8, 8, 8, 10, 10, 10, 8, 8, 6, 10, 10, 9, 10, 10, 11, 7, 11, 7]
      },
      {
        name: 'Advances & bonus',
        rows: [['Date', 'Staff', 'Type', 'Amount', 'Note', 'By'], ...ops.ledger.filter((e) => e.date.startsWith(month)).map((e) => [e.date, team.find((t) => t.id === e.staffId)?.name ?? e.staffId, e.kind, e.amount, e.note ?? '', e.by])],
        widths: [12, 22, 12, 10, 30, 16]
      }
    ])

  const sel = rows.find((r) => r.m.id === open)
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5">
          <Button size="sm" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month"><ChevronLeft size={14} /></Button>
          <span className="min-w-32 text-center text-sm font-extrabold">{monthLabel(month)}</span>
          <Button size="sm" disabled={month >= monthKey()} onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month"><ChevronRight size={14} /></Button>
        </div>
        <div className="ml-auto flex gap-2">
          <Button size="sm" onClick={() => setRules(true)}><Settings2 size={14} /> Rules</Button>
          <Button size="sm" onClick={() => void exportXlsx()}><Download size={14} /> Excel</Button>
        </div>
      </div>
      <div className="mb-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard index={0} label="Salary this month" value={total} format={(n) => inr(Math.round(n))} icon={<Wallet size={20} />} />
        <StatCard index={1} label="Paid" value={paid} format={(n) => inr(Math.round(n))} icon={<CheckCircle2 size={20} />} tone="blue" />
        <StatCard index={2} label="Still to pay" value={Math.max(0, total - paid)} format={(n) => inr(Math.round(n))} icon={<IndianRupee size={20} />} tone="amber" />
        <StatCard index={3} label="Advances given" value={advances} format={(n) => inr(Math.round(n))} icon={<HandCoins size={20} />} tone="violet" />
      </div>
      {month === monthKey() && <p className="mb-3 rounded-xl bg-saffron-50 px-3 py-2 text-xs text-saffron-700 ring-1 ring-saffron-100">This month is still running: pay is worked out up to today. Absences are counted only for days already gone.</p>}
      <div className="card overflow-hidden">
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[860px] text-[13px]">
            <thead className="text-[11px] font-bold tracking-wide text-ink-400 uppercase">
              <tr>
                {['Staff', 'Days', 'Hours', 'Base', 'OT', 'Bonus', 'Advance / ded.', 'Net pay', ''].map((h, i) => <th key={h + i} className={cn('px-3 py-2.5', i === 0 ? 'text-left' : 'text-right')}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ m, sum, slip }, i) => (
                <motion.tr key={m.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(i, 10) * 0.03 }} onClick={() => setOpen(m.id)} className="cursor-pointer border-t border-ink-50 hover:bg-ink-50/60">
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={m.name} />
                      <div className="min-w-0"><div className="truncate font-semibold">{m.name}</div><div className="text-[11px] text-ink-400">{payLabel(m)}</div></div>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right tabular"><b>{sum.payable}</b><span className="text-ink-400">/{ops.hrPolicy.monthDays || sum.inMonth}</span>{sum.absent + sum.unpaid > 0 && <div className="text-[11px] text-rose-600">{sum.absent + sum.unpaid} absent</div>}</td>
                  <td className="px-3 py-2.5 text-right tabular">{Math.round(sum.hours)}h{sum.late ? <div className="text-[11px] text-rose-600">{sum.late} late</div> : null}</td>
                  <td className="px-3 py-2.5 text-right tabular">{inr(slip?.base ?? sum.base)}</td>
                  <td className="px-3 py-2.5 text-right tabular">{(slip?.ot ?? sum.ot) ? inr(slip?.ot ?? sum.ot) : '—'}</td>
                  <td className="px-3 py-2.5 text-right tabular text-brand-700">{(slip?.bonus ?? sum.bonus) ? `+${inr(slip?.bonus ?? sum.bonus)}` : '—'}</td>
                  <td className="px-3 py-2.5 text-right tabular text-rose-600">{(slip ? slip.advances + slip.deductions : sum.advances + sum.deductions) ? `-${inr(slip ? slip.advances + slip.deductions : sum.advances + sum.deductions)}` : '—'}</td>
                  <td className="px-3 py-2.5 text-right text-[14px] font-extrabold tabular">{inr(slip?.net ?? sum.net)}</td>
                  <td className="px-3 py-2.5 text-right">{slip ? <Badge tone="green" dot>Paid</Badge> : <Badge tone="amber">Due</Badge>}</td>
                </motion.tr>
              ))}
              {!rows.length && <tr><td colSpan={9} className="p-6 text-center text-ink-400"><Users className="mx-auto mb-2" size={22} />Add team members on the Team tab.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      {sel && <SalaryDetail m={sel.m} month={month} sum={sel.sum} slip={sel.slip} restaurant={restaurant} onClose={() => setOpen(null)} />}
      {rules && <Rules onClose={() => setRules(false)} />}
    </div>
  )
}

function SalaryDetail({ m, month, sum, slip, restaurant, onClose }: { m: StaffMember; month: string; sum: MonthSummary; slip?: Payslip; restaurant: string; onClose: () => void }) {
  const ops = useOps()
  const { log, toast } = usePos()
  const me = usePos((s) => staff.find((x) => x.id === s.staffId)?.name ?? '')
  const [kind, setKind] = useState<PayEntry['kind']>('advance')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [mode, setMode] = useState<Payslip['mode']>(m.hr?.upi ? 'UPI' : 'Cash')
  const [ref, setRef] = useState('')
  const v = slip ?? { ...sum }
  const addEntry = async () => {
    const a = Math.round(Number(amount))
    if (!a || a <= 0) return
    if (!(await usePos.getState().requestApproval('staff.salary', `${kind === 'advance' ? 'Advance' : kind === 'bonus' ? 'Bonus' : 'Deduction'} of ${inr(a)} for ${m.name}`))) return
    const date = month === monthKey() ? localDay() : `${month}-${String(new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate()).padStart(2, '0')}`
    ops.addPayEntry({ staffId: m.id, date, kind, amount: a, note: note.trim() || undefined, by: me })
    log('Salary', `${kind} ${inr(a)} for ${m.name}${note ? ` (${note})` : ''}`)
    setAmount('')
    setNote('')
  }
  const markPaid = async () => {
    if (!(await usePos.getState().requestApproval('staff.salary', `Pay ${m.name} ${inr(sum.net)} for ${monthLabel(month)}`))) return
    const p: Payslip = {
      id: `${m.id}_${month}`, staffId: m.id, month,
      days: { present: sum.present, half: sum.half, leave: sum.leave, unpaid: sum.unpaid, absent: sum.absent, off: sum.off, payable: sum.payable, inMonth: sum.inMonth },
      hours: Math.round(sum.hours * 100) / 100, otHours: Math.round(sum.otHours * 100) / 100, late: sum.late,
      base: sum.base, ot: sum.ot, bonus: sum.bonus, deductions: sum.deductions, advances: sum.advances, net: sum.net,
      paidAt: Date.now(), mode, ref: ref.trim() || undefined, by: me
    }
    ops.savePayslip(p)
    log('Salary paid', `${m.name} · ${monthLabel(month)} · ${inr(p.net)} · ${mode}`)
    toast({ title: `${m.name.split(' ')[0]} paid ${inr(p.net)}`, body: 'Payslip saved. Download it below.', tone: 'success' })
  }
  const undo = async () => {
    if (!slip || !(await usePos.getState().requestApproval('staff.salary', `Undo ${m.name}'s salary payment for ${monthLabel(month)}`))) return
    ops.removePayslip(slip.id)
    log('Salary payment undone', `${m.name} · ${monthLabel(month)}`)
  }
  const payslipPdf = () =>
    downloadPdf({
      fileName: `payslip-${m.name.replace(/\s+/g, '-').toLowerCase()}-${month}`,
      title: 'Payslip',
      subtitle: `${restaurant} · ${monthLabel(month)}`,
      meta: [`Employee: ${m.name} (${m.hr?.designation || m.role})`, `Pay: ${payLabel(m)}${m.hr?.joined ? ` · Joined ${m.hr.joined}` : ''}`, slip ? `Paid on ${new Date(slip.paidAt).toLocaleDateString('en-IN')} by ${slip.mode}${slip.ref ? ` (ref ${slip.ref})` : ''}` : 'Status: not paid yet'],
      stats: [['Payable days', `${slip ? slip.days.payable : sum.payable} / ${ops.hrPolicy.monthDays || sum.inMonth}`], ['Hours', hm(v.hours)], ['Net pay', rs(v.net, 0)]],
      tables: [
        {
          title: 'Attendance',
          head: ['Present', 'Half days', 'Paid leave', 'Unpaid / absent', 'Week off / holiday', 'Late marks', 'Overtime'],
          body: [[sum.present, sum.half, sum.leave, sum.unpaid + sum.absent, sum.off, sum.late, hm(sum.otHours)]],
          numeric: [0, 1, 2, 3, 4, 5, 6]
        },
        {
          title: 'Earnings and deductions',
          head: ['Item', 'Amount'],
          body: [['Basic pay', rs(v.base)], ['Overtime', rs(v.ot)], ['Bonus', rs(v.bonus)], ['Deductions', `-${rs(v.deductions)}`], ['Advances recovered', `-${rs(v.advances)}`]],
          foot: ['Net pay', rs(v.net)],
          numeric: [1]
        },
        ...(sum.entries.length ? [{ title: 'Advances, bonus and deductions', head: ['Date', 'Type', 'Note', 'Amount'], body: sum.entries.map((e) => [e.date, e.kind, e.note ?? '', rs(e.amount)]), numeric: [3] }] : [])
      ],
      note: 'This payslip was generated by BiteChez POS from attendance recorded at the outlet.'
    })
  return (
    <Modal open onClose={onClose} wide title={`${m.name} · ${monthLabel(month)}`}>
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <div className="mb-3 grid grid-cols-3 gap-2 text-center">
            {[['Present', sum.present + sum.half / 2], ['Leave', sum.leave], ['Absent', sum.absent + sum.unpaid], ['Off days', sum.off], ['Late', sum.late], ['Overtime', hm(sum.otHours)]].map(([l, x]) => (
              <div key={l as string} className="rounded-xl bg-ink-50 p-2"><div className="text-[11px] text-ink-400">{l}</div><div className="font-extrabold tabular">{x}</div></div>
            ))}
          </div>
          <div className="space-y-1.5 rounded-2xl p-3 text-sm ring-1 ring-ink-100">
            {[['Basic pay', v.base, `${sum.payable} payable days`], ['Overtime', v.ot, `${hm(sum.otHours)} × ${inr(m.hr?.otRate ?? 0)}`], ['Bonus', v.bonus], ['Deductions', -v.deductions], ['Advances recovered', -v.advances]].map(([l, x, sub]) => (
              <div key={l as string} className="flex items-center justify-between"><span>{l}{sub ? <span className="ml-1.5 text-[11px] text-ink-400">{sub}</span> : null}</span><span className={cn('font-semibold tabular', (x as number) < 0 && 'text-rose-600')}>{(x as number) < 0 ? `-${inr(-(x as number))}` : inr(x as number)}</span></div>
            ))}
            <div className="flex items-center justify-between border-t border-ink-100 pt-2 text-base font-extrabold"><span>Net pay</span><span className="tabular">{inr(v.net)}</span></div>
          </div>
          {!m.hr?.amount && <p className="mt-2 rounded-xl bg-saffron-50 p-2.5 text-xs text-saffron-700">Set this person's salary in Team › Edit › Pay & shift.</p>}
        </div>
        <div className="space-y-3">
          <div className="rounded-2xl p-3 ring-1 ring-ink-100">
            <SectionTitle icon={<HandCoins size={16} />}>Advance, bonus or deduction</SectionTitle>
            <Segmented id="pe-kind" size="sm" value={kind} onChange={setKind} options={[{ value: 'advance', label: 'Advance' }, { value: 'bonus', label: 'Bonus' }, { value: 'deduction', label: 'Deduction' }]} />
            <div className="mt-2 flex gap-2">
              <input type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} className={cn(inputCls, 'w-28')} placeholder="₹" aria-label="Amount" />
              <input value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} placeholder="Note (optional)" aria-label="Note" />
              <Button tone="primary" disabled={!Number(amount)} onClick={() => void addEntry()}><Plus size={14} /></Button>
            </div>
            <div className="mt-2 max-h-36 overflow-y-auto">
              {sum.entries.map((e) => (
                <div key={e.id} className="flex items-center gap-2 border-t border-ink-50 py-1.5 text-[12.5px]">
                  <Badge tone={e.kind === 'bonus' ? 'green' : e.kind === 'advance' ? 'violet' : 'red'}>{e.kind}</Badge>
                  <span className="min-w-0 flex-1 truncate text-ink-500">{e.date.slice(8)} {monthLabel(month).split(' ')[0].slice(0, 3)}{e.note ? ` · ${e.note}` : ''}</span>
                  <span className="font-semibold tabular">{inr(e.amount)}</span>
                  {!slip && <button onClick={async () => { if (await usePos.getState().requestApproval('staff.salary', `Remove ${e.kind} of ${inr(e.amount)}`)) ops.removePayEntry(e.id) }} className="grid size-7 place-items-center rounded-md text-ink-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Remove"><Trash2 size={13} /></button>}
                </div>
              ))}
            </div>
          </div>
          {slip ? (
            <div className="rounded-2xl bg-brand-50 p-3 ring-1 ring-brand-100">
              <div className="flex items-center gap-2 font-bold text-brand-800"><CheckCircle2 size={16} /> Paid {inr(slip.net)} by {slip.mode}</div>
              <div className="text-xs text-brand-700">{new Date(slip.paidAt).toLocaleString('en-IN')} · by {slip.by}{slip.ref ? ` · ref ${slip.ref}` : ''}</div>
              <div className="mt-2 flex gap-2"><Button size="sm" tone="primary" onClick={() => void payslipPdf()}><FileText size={13} /> Payslip PDF</Button><Button size="sm" onClick={() => void undo()}><Undo2 size={13} /> Undo</Button></div>
            </div>
          ) : (
            <div className="rounded-2xl p-3 ring-1 ring-ink-100">
              <SectionTitle icon={<Wallet size={16} />}>Pay salary</SectionTitle>
              <Segmented id="slip-mode" size="sm" value={mode} onChange={setMode} options={[{ value: 'Cash', label: 'Cash' }, { value: 'UPI', label: 'UPI' }, { value: 'Bank', label: 'Bank' }]} />
              {mode !== 'Cash' && <input value={ref} onChange={(e) => setRef(e.target.value)} className={cn(inputCls, 'mt-2')} placeholder={mode === 'UPI' ? `UTR / ref${m.hr?.upi ? ` · ${m.hr.upi}` : ''}` : 'Transfer reference'} />}
              <div className="mt-2 flex gap-2">
                <Button tone="primary" className="flex-1" disabled={sum.net <= 0} onClick={() => void markPaid()}><CheckCircle2 size={15} /> Mark {inr(sum.net)} paid</Button>
                <Button onClick={() => void payslipPdf()} aria-label="Payslip PDF"><FileText size={15} /></Button>
              </div>
              <p className="mt-2 text-[11px] text-ink-400">Marking paid freezes this month's figures in a payslip. Undo it to recalculate.</p>
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}

function Rules({ onClose }: { onClose: () => void }) {
  const ops = useOps()
  const [p, setP] = useState(ops.hrPolicy)
  const save = async () => {
    if (!(await usePos.getState().requestApproval('staff.salary', 'Change salary rules'))) return
    ops.setHrPolicy(p)
    onClose()
  }
  return (
    <Modal open onClose={onClose} title="Salary & attendance rules" footer={<div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button tone="primary" onClick={() => void save()}>Save</Button></div>}>
      <div className="space-y-3">
        <Field label="Salary days in a month" hint="Monthly salary ÷ these days = pay per day. Calendar days counts week offs and holidays as paid.">
          <select value={p.monthDays} onChange={(e) => setP({ ...p, monthDays: Number(e.target.value) })} className={inputCls}>
            <option value={0}>Calendar days (28–31)</option>
            <option value={26}>26 working days</option>
            <option value={30}>30 days (fixed)</option>
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Full day (hours)" hint="Less than ¾ of this is a half day"><input type="number" min={1} max={16} value={p.fullDayHours} onChange={(e) => setP({ ...p, fullDayHours: Math.max(1, Math.min(16, Number(e.target.value))) })} className={inputCls} /></Field>
          <Field label="Late after (minutes)" hint="Grace after shift start"><input type="number" min={0} max={120} value={p.lateGraceMins} onChange={(e) => setP({ ...p, lateGraceMins: Math.max(0, Math.min(120, Number(e.target.value))) })} className={inputCls} /></Field>
        </div>
      </div>
    </Modal>
  )
}
