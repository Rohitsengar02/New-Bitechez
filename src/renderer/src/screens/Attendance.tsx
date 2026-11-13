import { useMemo } from 'react'
import { motion } from 'motion/react'
import { CalendarCheck, LogIn, LogOut, Timer, Users, UserX } from 'lucide-react'
import { usePos } from '@/store/pos'
import { useOps } from '@/store/ops'
import { staff } from '@/data/seed'
import { Page, StatCard, Badge, Button, Avatar, SectionTitle } from '@/components/ui'
import { clock, cn } from '@/lib/format'
import { useNow } from '@/lib/useNow'

const hrs = (ms: number) => `${Math.floor(ms / 3600000)}h ${String(Math.floor((ms % 3600000) / 60000)).padStart(2, '0')}m`
const dayKey = (d: Date) => d.toISOString().slice(0, 10)

export default function Attendance() {
  const now = useNow(30000)
  const { attendance, clockIn, clockOut } = useOps()
  const { toast, log } = usePos()
  const today = dayKey(new Date())

  const rows = staff.map((s) => {
    const mine = attendance.filter((a) => a.staffId === s.id && a.date === today)
    const open = mine.find((a) => !a.out)
    const worked = mine.reduce((t, a) => t + ((a.out ?? now) - a.in), 0)
    return { s, open, worked, first: mine[0]?.in }
  })

  const week = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(now - (6 - i) * 86400000)
      return { key: dayKey(d), label: d.toLocaleDateString('en-IN', { weekday: 'short' }) }
    })
    return {
      days,
      grid: staff.map((s) => ({
        s,
        hours: days.map((d) => attendance.filter((a) => a.staffId === s.id && a.date === d.key).reduce((t, a) => t + ((a.out ?? now) - a.in), 0) / 3600000)
      }))
    }
  }, [attendance, now])

  const onDuty = rows.filter((r) => r.open).length
  const totalToday = rows.reduce((t, r) => t + r.worked, 0)

  const toggle = (id: string, name: string, isIn: boolean) => {
    if (isIn) clockOut(id)
    else clockIn(id)
    log(isIn ? 'Clock out' : 'Clock in', name, name)
    toast({ title: `${name} clocked ${isIn ? 'out' : 'in'}`, body: clock(Date.now()), tone: 'success' })
  }

  return (
    <Page title="Attendance" subtitle="Clock in and out with one tap. Hours are worked out on this terminal and kept in the local database.">
      <div className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard index={0} label="On duty now" value={onDuty} icon={<Users size={20} />} />
        <StatCard index={1} label="Not in yet" value={staff.length - rows.filter((r) => r.first).length} icon={<UserX size={20} />} tone="amber" />
        <StatCard index={2} label="Hours today (team)" value={totalToday / 3600000} format={(n) => n.toFixed(1)} icon={<Timer size={20} />} tone="blue" />
        <StatCard index={3} label="Hours this week" value={week.grid.reduce((t, g) => t + g.hours.reduce((a, b) => a + b, 0), 0)} format={(n) => n.toFixed(1)} icon={<CalendarCheck size={20} />} tone="violet" />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map(({ s, open, worked, first }, i) => (
          <motion.div key={s.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }} className="card flex items-center gap-3 p-4">
            <div className="relative">
              <Avatar name={s.name} />
              <span className={cn('absolute -right-0.5 -bottom-0.5 size-3.5 rounded-full ring-2 ring-white', open ? 'bg-brand-500' : 'bg-ink-300')}>
                {open && <span className="absolute inset-0 animate-ping rounded-full bg-brand-400 opacity-60" />}
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 font-bold">{s.name}<Badge tone="gray">{s.role}</Badge></div>
              <div className="text-xs text-ink-500">
                {open ? <>In since {clock(open.in)} · <span className="font-semibold text-brand-600">{hrs(worked)}</span></> : first ? <>Off · {hrs(worked)} today</> : 'Not clocked in today'}
              </div>
            </div>
            <Button size="sm" tone={open ? 'secondary' : 'primary'} onClick={() => toggle(s.id, s.name, !!open)}>
              {open ? <><LogOut size={14} /> Out</> : <><LogIn size={14} /> In</>}
            </Button>
          </motion.div>
        ))}
      </div>

      <div className="card mt-5 p-4">
        <SectionTitle icon={<CalendarCheck size={16} />}>Last 7 days</SectionTitle>
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="text-left text-xs text-ink-400">
                <th className="py-2 font-semibold">Staff</th>
                {week.days.map((d) => <th key={d.key} className="py-2 text-center font-semibold">{d.label}</th>)}
                <th className="py-2 text-right font-semibold">Total</th>
              </tr>
            </thead>
            <tbody>
              {week.grid.map(({ s, hours }) => (
                <tr key={s.id} className="border-t border-ink-100">
                  <td className="py-2.5 font-semibold">{s.name}</td>
                  {hours.map((h, i) => (
                    <td key={i} className="py-2.5 text-center">
                      <span className={cn('inline-grid h-7 min-w-11 place-items-center rounded-lg px-1.5 text-xs font-bold tabular', h === 0 ? 'text-ink-300' : h >= 8 ? 'bg-brand-500 text-white' : h >= 4 ? 'bg-brand-100 text-brand-700' : 'bg-brand-50 text-brand-600')}>
                        {h === 0 ? '–' : h.toFixed(1)}
                      </span>
                    </td>
                  ))}
                  <td className="py-2.5 text-right font-bold tabular">{hours.reduce((a, b) => a + b, 0).toFixed(1)}h</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Page>
  )
}
