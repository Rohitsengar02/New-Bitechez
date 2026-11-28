import { useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { CalendarCheck, ChevronLeft, ChevronRight, Download, LogIn, LogOut, Timer, Users, UserX, AlarmClock, CalendarDays, Plus, Trash2 } from 'lucide-react'
import { usePos } from '@/store/pos'
import { useOps, localDay, type DayStatus, type Attendance } from '@/store/ops'
import { staff } from '@/data/seed'
import { useDirectory } from '@/store/directory'
import { StatCard, Badge, Button, Avatar, SectionTitle, Modal, Field, inputCls } from '@/components/ui'
import { clock, cn } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { can } from '@/lib/roles'
import { useShow } from '@/lib/access'
import { dayInfo, monthDates, monthKey, monthLabel, shiftMonth, statusLabel, statusTone, hm, type HrData } from '@/lib/payroll'
import { downloadXlsx } from '@/lib/exporters'

const statuses: DayStatus[] = ['P', 'H', 'L', 'U', 'A', 'WO', 'HO']

/** Today's punches, the month register (tap a day to correct it) and holidays. */
export function AttendanceBoard() {
  const now = useNow(30000)
  const ops = useOps()
  const dir = useDirectory((s) => s.staff)
  const { toast, log, staffId } = usePos()
  const me = staff.find((s) => s.id === staffId)
  const othersOk = useShow('staff.attendance')
  const [month, setMonth] = useState(monthKey())
  const [cell, setCell] = useState<{ staffId: string; date: string } | null>(null)
  const [holidays, setHolidays] = useState(false)
  const today = localDay(now)
  const team = useMemo(() => (dir.length ? dir.filter((m) => m.active && !m.suspended) : staff.map((s) => ({ ...s, hr: undefined }))), [dir])
  const visible = othersOk ? team : team.filter((m) => m.id === staffId)
  const data: HrData = { attendance: ops.attendance, dayMarks: ops.dayMarks, holidays: ops.holidays, policy: ops.hrPolicy }

  const rows = visible.map((s) => {
    const d = dayInfo(s.id, today, s.hr, data, now)
    const open = d.punches.find((a) => !a.out)
    return { s, d, open }
  })
  const onDuty = rows.filter((r) => r.open).length
  const dates = monthDates(month)

  /** Anyone can clock themselves in or out. Doing it for someone else needs the attendance permission. */
  const toggle = async (id: string, name: string, isIn: boolean) => {
    if (id !== staffId && !(await usePos.getState().requestApproval('attendance.edit', `Clock ${isIn ? 'out' : 'in'} ${name}`))) return
    if (isIn) ops.clockOut(id)
    else ops.clockIn(id)
    log(isIn ? 'Clock out' : 'Clock in', name, name)
    toast({ title: `${name} clocked ${isIn ? 'out' : 'in'}`, body: clock(Date.now()), tone: 'success' })
  }

  const exportMonth = () =>
    downloadXlsx(`bitechez-attendance-${month}`, [
      {
        name: 'Register',
        title: `Attendance register · ${monthLabel(month)}`,
        rows: [
          ['Staff', 'Role', ...dates.map((d) => Number(d.slice(8))), 'Present', 'Half', 'Leave', 'Absent', 'Off', 'Late', 'Hours'],
          ...visible.map((s) => {
            const ds = dates.map((d) => dayInfo(s.id, d, s.hr, data, now))
            const c = (x: DayStatus) => ds.filter((d) => d.status === x).length
            return [s.name, s.role, ...ds.map((d) => d.status ?? ''), c('P'), c('H'), c('L'), c('A') + c('U'), c('WO') + c('HO'), ds.filter((d) => d.late).length, Math.round(ds.reduce((t, d) => t + d.hours, 0) * 10) / 10]
          })
        ],
        widths: [22, 10, ...dates.map(() => 4.5), 8, 6, 6, 7, 5, 5, 7]
      },
      {
        name: 'Punches',
        rows: [
          ['Date', 'Staff', 'In', 'Out', 'Hours', 'Edited by'],
          ...ops.attendance.filter((a) => a.date.startsWith(month) && visible.some((v) => v.id === a.staffId)).sort((a, b) => a.in - b.in).map((a) => [a.date, visible.find((v) => v.id === a.staffId)?.name ?? a.staffId, clock(a.in), a.out ? clock(a.out) : 'on duty', Math.round(((a.out ?? now) - a.in) / 36000) / 100, a.editedBy ?? ''])
        ],
        widths: [12, 22, 10, 10, 8, 16]
      }
    ])

  return (
    <div>
      <div className="mb-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard index={0} label="On duty now" value={onDuty} icon={<Users size={20} />} />
        <StatCard index={1} label="Not in yet" value={rows.filter((r) => !r.d.punches.length && r.d.status === null).length} icon={<UserX size={20} />} tone="amber" />
        <StatCard index={2} label="Late today" value={rows.filter((r) => r.d.late).length} icon={<AlarmClock size={20} />} tone="red" />
        <StatCard index={3} label="Hours today (team)" value={rows.reduce((t, r) => t + r.d.hours, 0)} format={(n) => n.toFixed(1)} icon={<Timer size={20} />} tone="blue" />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map(({ s, d, open }, i) => (
          <motion.div key={s.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 9) * 0.04 }} className="card flex items-center gap-3 p-4">
            <div className="relative">
              <Avatar name={s.name} />
              <span className={cn('absolute -right-0.5 -bottom-0.5 size-3.5 rounded-full ring-2 ring-white', open ? 'bg-brand-500' : 'bg-ink-300')}>
                {open && <span className="absolute inset-0 animate-ping rounded-full bg-brand-400 opacity-60" />}
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 truncate font-bold">{s.name}<Badge tone="gray">{s.role}</Badge>{d.late && <Badge tone="red">Late</Badge>}</div>
              <div className="text-xs text-ink-500">
                {open ? <>In since {clock(open.in)} · <span className="font-semibold text-brand-600">{hm(d.hours)}</span></> : d.punches.length ? <>Off · {hm(d.hours)} today</> : d.status ? statusLabel[d.status] : 'Not clocked in today'}
              </div>
            </div>
            <Button size="sm" tone={open ? 'secondary' : 'primary'} onClick={() => void toggle(s.id, s.name, !!open)}>
              {open ? <><LogOut size={14} /> Out</> : <><LogIn size={14} /> In</>}
            </Button>
          </motion.div>
        ))}
      </div>

      <div className="card mt-5 p-4">
        <SectionTitle
          icon={<CalendarCheck size={16} />}
          right={
            <div className="flex items-center gap-1.5">
              <Button size="sm" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month"><ChevronLeft size={14} /></Button>
              <span className="min-w-28 text-center text-[13px] font-bold">{monthLabel(month)}</span>
              <Button size="sm" disabled={month >= monthKey()} onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month"><ChevronRight size={14} /></Button>
              <Button size="sm" onClick={() => setHolidays(true)}><CalendarDays size={13} /> <span className="hidden sm:inline">Holidays</span></Button>
              <Button size="sm" onClick={() => void exportMonth()}><Download size={13} /> Excel</Button>
            </div>
          }
        >
          Monthly register
        </SectionTitle>
        <div className="mb-2 flex flex-wrap gap-1.5 text-[11px]">
          {statuses.map((s) => <span key={s} className={cn('rounded-md px-1.5 py-0.5 font-bold', statusTone[s])}>{s} <span className="font-medium">{statusLabel[s]}</span></span>)}
          <span className="rounded-md px-1.5 py-0.5 font-bold ring-1 ring-rose-300 text-rose-600">• late</span>
        </div>
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[900px] border-separate border-spacing-0.5 text-xs">
            <thead>
              <tr className="text-ink-400">
                <th className="sticky left-0 z-10 bg-white py-1.5 pr-2 text-left font-semibold">Staff</th>
                {dates.map((d) => {
                  const dt = new Date(`${d}T00:00:00`)
                  return <th key={d} className={cn('w-7 py-1 text-center font-semibold', d === today && 'text-brand-600')}><div className="text-[9px] font-medium">{dt.toLocaleDateString('en-IN', { weekday: 'narrow' })}</div>{dt.getDate()}</th>
                })}
                <th className="px-1 text-right font-semibold">P</th>
                <th className="px-1 text-right font-semibold">A</th>
                <th className="px-1 text-right font-semibold">Hrs</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((s) => {
                const ds = dates.map((d) => dayInfo(s.id, d, s.hr, data, now))
                return (
                  <tr key={s.id}>
                    <td className="sticky left-0 z-10 max-w-36 truncate bg-white py-1 pr-2 font-semibold">{s.name}</td>
                    {ds.map((d) => (
                      <td key={d.date} className="p-0">
                        <button onClick={() => setCell({ staffId: s.id, date: d.date })} className={cn('relative grid h-7 w-full min-w-7 place-items-center rounded-md text-[10.5px] font-bold transition hover:ring-2 hover:ring-brand-300', d.status ? statusTone[d.status] : 'bg-ink-50 text-ink-300', d.manual && 'ring-1 ring-ink-400/40')} title={`${d.date}: ${d.status ? statusLabel[d.status] : 'No record'}${d.hours ? ` · ${hm(d.hours)}` : ''}${d.late ? ' · late' : ''}`}>
                          {d.status ?? '·'}
                          {d.late && <span className="absolute top-0.5 right-0.5 size-1.5 rounded-full bg-rose-500" />}
                        </button>
                      </td>
                    ))}
                    <td className="px-1 text-right font-bold tabular">{ds.filter((d) => d.status === 'P').length + ds.filter((d) => d.status === 'H').length / 2}</td>
                    <td className="px-1 text-right font-bold text-rose-600 tabular">{ds.filter((d) => d.status === 'A' || d.status === 'U').length}</td>
                    <td className="px-1 text-right font-bold tabular">{Math.round(ds.reduce((t, d) => t + d.hours, 0))}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
      {cell && <DayEditor {...cell} name={team.find((t) => t.id === cell.staffId)?.name ?? ''} hr={team.find((t) => t.id === cell.staffId)?.hr} canEdit={!!me && can(me, 'attendance.edit')} onClose={() => setCell(null)} />}
      {holidays && <Holidays onClose={() => setHolidays(false)} />}
    </div>
  )
}

const toTime = (t: number) => new Date(t).toTimeString().slice(0, 5)
const fromTime = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00`).getTime()

function DayEditor({ staffId, date, name, hr, canEdit, onClose }: { staffId: string; date: string; name: string; hr?: import('@/store/directory').HrProfile; canEdit: boolean; onClose: () => void }) {
  const ops = useOps()
  const { log, toast } = usePos()
  const me = usePos((s) => staff.find((x) => x.id === s.staffId)?.name ?? '')
  const d = dayInfo(staffId, date, hr, { attendance: ops.attendance, dayMarks: ops.dayMarks, holidays: ops.holidays, policy: ops.hrPolicy })
  const [punches, setPunches] = useState(d.punches.map((p) => ({ id: p.id, in: toTime(p.in), out: p.out ? toTime(p.out) : '' })))
  const [status, setStatus] = useState<DayStatus | ''>(d.manual ? d.status ?? '' : '')
  const [note, setNote] = useState(d.note ?? '')
  const [err, setErr] = useState('')
  const save = async () => {
    for (const p of punches) {
      if (!p.in) return setErr('Every punch needs an in time.')
      if (p.out && p.out <= p.in) return setErr('Out time must be after in time.')
    }
    if (!(await usePos.getState().requestApproval('attendance.edit', `Correct ${name}'s attendance for ${date}`))) return
    const keep = new Set(punches.map((p) => p.id))
    for (const p of d.punches) if (!keep.has(p.id)) ops.removePunch(p.id)
    for (const p of punches) {
      const old = ops.attendance.find((a) => a.id === p.id)
      const next: Attendance = { id: p.id, staffId, date, in: fromTime(date, p.in), out: p.out ? fromTime(date, p.out) : undefined, editedBy: me }
      if (!old || old.in !== next.in || old.out !== next.out) ops.upsertPunch(next)
    }
    ops.markDay(staffId, date, status || null, me, note.trim() || undefined)
    log('Attendance corrected', `${name} · ${date} · ${status ? statusLabel[status] : 'auto'} · ${punches.length} punches`)
    toast({ title: 'Attendance saved', tone: 'success' })
    onClose()
  }
  return (
    <Modal open onClose={onClose} title={`${name} · ${new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}`} footer={canEdit ? <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button tone="primary" onClick={() => void save()}>Save</Button></div> : undefined}>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <span className={cn('rounded-md px-2 py-0.5 text-xs font-bold', d.status ? statusTone[d.status] : 'bg-ink-100 text-ink-400')}>{d.status ? statusLabel[d.status] : 'No record'}</span>
        <span className="text-ink-500">{hm(d.hours)} worked{d.late ? ' · late' : ''}{d.otHours ? ` · ${hm(d.otHours)} overtime` : ''}</span>
      </div>
      {!canEdit && <p className="mb-3 rounded-xl bg-ink-50 p-3 text-xs text-ink-500">You can see this day. Corrections need the "Mark & correct attendance" permission.</p>}
      <fieldset disabled={!canEdit} className="space-y-3">
        <Field group label="Mark the day (leave empty to work it out from punches)">
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => setStatus('')} className={cn('rounded-lg px-2.5 py-1.5 text-xs font-bold ring-1', status === '' ? 'bg-ink-900 text-white ring-ink-900' : 'ring-ink-200')}>Auto</button>
            {statuses.map((s) => <button key={s} type="button" onClick={() => setStatus(s)} className={cn('rounded-lg px-2.5 py-1.5 text-xs font-bold ring-1', status === s ? 'ring-2 ring-brand-500 ' + statusTone[s] : 'ring-ink-200')}>{statusLabel[s]}</button>)}
          </div>
        </Field>
        <div>
          <div className="mb-1 flex items-center justify-between text-xs font-semibold text-ink-500">Punches <button type="button" onClick={() => setPunches([...punches, { id: `at_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, in: hr?.shiftStart ?? '10:00', out: hr?.shiftEnd ?? '' }])} className="flex items-center gap-1 font-bold text-brand-600"><Plus size={12} /> Add</button></div>
          {punches.map((p, i) => (
            <div key={p.id} className="mb-1.5 flex items-center gap-2">
              <input type="time" value={p.in} onChange={(e) => setPunches(punches.map((x, j) => (j === i ? { ...x, in: e.target.value } : x)))} className={cn(inputCls, 'h-9')} aria-label="In" />
              <span className="text-ink-300">→</span>
              <input type="time" value={p.out} onChange={(e) => setPunches(punches.map((x, j) => (j === i ? { ...x, out: e.target.value } : x)))} className={cn(inputCls, 'h-9')} aria-label="Out" />
              <button type="button" onClick={() => setPunches(punches.filter((_, j) => j !== i))} className="grid size-9 shrink-0 place-items-center rounded-lg text-ink-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Remove punch"><Trash2 size={14} /></button>
            </div>
          ))}
          {!punches.length && <p className="text-xs text-ink-400">No punches this day.</p>}
        </div>
        <Field label="Note"><input value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} placeholder="Sick leave, came late due to rain…" /></Field>
      </fieldset>
      {err && <div className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-600">{err}</div>}
    </Modal>
  )
}

function Holidays({ onClose }: { onClose: () => void }) {
  const ops = useOps()
  const [date, setDate] = useState('')
  const [name, setName] = useState('')
  const list = [...ops.holidays].sort((a, b) => a.date.localeCompare(b.date))
  const add = async () => {
    if (!date || !name.trim()) return
    if (!(await usePos.getState().requestApproval('attendance.edit', `Add holiday ${name} on ${date}`))) return
    ops.setHolidays([...ops.holidays.filter((h) => h.date !== date), { id: date, date, name: name.trim() }])
    setDate('')
    setName('')
  }
  return (
    <Modal open onClose={onClose} title="Holidays">
      <p className="mb-3 text-xs text-ink-500">Holidays count as paid days for everyone and are skipped when marking absences.</p>
      <div className="mb-3 flex gap-2">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={cn(inputCls, 'w-40')} aria-label="Date" />
        <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} placeholder="Diwali" aria-label="Name" />
        <Button tone="primary" disabled={!date || !name.trim()} onClick={() => void add()}><Plus size={14} /></Button>
      </div>
      {list.map((h) => (
        <div key={h.id} className="flex items-center justify-between border-t border-ink-50 py-2 text-sm">
          <span><b>{h.name}</b> <span className="text-ink-400">· {new Date(`${h.date}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span></span>
          <button onClick={async () => { if (await usePos.getState().requestApproval('attendance.edit', `Remove holiday ${h.name}`)) ops.setHolidays(ops.holidays.filter((x) => x.id !== h.id)) }} className="grid size-8 place-items-center rounded-lg text-ink-400 hover:bg-rose-50 hover:text-rose-600" aria-label={`Remove ${h.name}`}><Trash2 size={14} /></button>
        </div>
      ))}
      {!list.length && <p className="text-sm text-ink-400">No holidays added yet.</p>}
    </Modal>
  )
}
