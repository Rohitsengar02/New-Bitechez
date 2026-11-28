import type { Attendance, DayMark, DayStatus, Holiday, HrPolicy, PayEntry } from '@/store/ops'
import { localDay } from '@/store/ops'
import { defaultHr, type HrProfile } from '@/store/directory'

// Attendance and salary maths. Everything is worked out from the punches (clock in/out), the days
// marked by hand, the holiday list and each person's pay settings, so it also works offline.

export const statusLabel: Record<DayStatus, string> = { P: 'Present', A: 'Absent', H: 'Half day', L: 'Paid leave', U: 'Unpaid leave', WO: 'Week off', HO: 'Holiday' }
export const statusTone: Record<DayStatus, string> = {
  P: 'bg-brand-500 text-white',
  H: 'bg-brand-100 text-brand-800',
  L: 'bg-saffron-100 text-saffron-700',
  U: 'bg-ink-200 text-ink-700',
  A: 'bg-rose-100 text-rose-700',
  WO: 'bg-ink-100 text-ink-500',
  HO: 'bg-violet-100 text-violet-700'
}

export const monthKey = (t: number | Date = Date.now()) => localDay(t).slice(0, 7)
export const monthDates = (month: string) => {
  const [y, m] = month.split('-').map(Number)
  const n = new Date(y, m, 0).getDate()
  return Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)
}
export const monthLabel = (month: string) => new Date(`${month}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
export const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split('-').map(Number)
  return monthKey(new Date(y, m - 1 + by, 1))
}

const mins = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}
export const shiftHours = (hr: HrProfile) => {
  const d = mins(hr.shiftEnd) - mins(hr.shiftStart)
  return (d > 0 ? d : d + 1440) / 60
}

export interface DayInfo { date: string; status: DayStatus | null; hours: number; late: boolean; otHours: number; manual: boolean; punches: Attendance[]; note?: string }

export interface HrData { attendance: Attendance[]; dayMarks: DayMark[]; holidays: Holiday[]; policy: HrPolicy }

export function dayInfo(staffId: string, date: string, hr: HrProfile = defaultHr(), d: HrData, now = Date.now()): DayInfo {
  const punches = d.attendance.filter((a) => a.staffId === staffId && a.date === date).sort((a, b) => a.in - b.in)
  const hours = punches.reduce((t, a) => t + Math.max(0, (a.out ?? (date === localDay(now) ? now : a.in)) - a.in), 0) / 3600000
  const mark = d.dayMarks.find((m) => m.staffId === staffId && m.date === date)
  const first = punches[0]?.in
  const late = !!first && (() => {
    const dt = new Date(first)
    return dt.getHours() * 60 + dt.getMinutes() > mins(hr.shiftStart) + d.policy.lateGraceMins
  })()
  const otHours = hr.otRate > 0 ? Math.max(0, hours - shiftHours(hr)) : 0
  const base = { date, hours, late, otHours, punches }
  if (mark) return { ...base, status: mark.status, manual: true, note: mark.note }
  if (punches.length) {
    const open = punches.some((p) => !p.out)
    const status: DayStatus = open || hours >= d.policy.fullDayHours * 0.75 ? 'P' : 'H'
    return { ...base, status, manual: false }
  }
  const dow = new Date(`${date}T00:00:00`).getDay()
  if (d.holidays.some((h) => h.date === date)) return { ...base, status: 'HO', manual: false }
  if (hr.weeklyOff === dow) return { ...base, status: 'WO', manual: false }
  if (date >= localDay(now)) return { ...base, status: null, manual: false } // today (not in yet) or a future day
  return { ...base, status: 'A', manual: false }
}

export interface MonthSummary {
  days: DayInfo[]
  present: number; half: number; leave: number; unpaid: number; absent: number; off: number
  payable: number; inMonth: number; hours: number; otHours: number; late: number
  base: number; ot: number; bonus: number; deductions: number; advances: number; net: number
  entries: PayEntry[]
}

export function monthSummary(staffId: string, month: string, hr: HrProfile | undefined, d: HrData, ledger: PayEntry[], now = Date.now()): MonthSummary {
  const p = hr ?? defaultHr()
  const days = monthDates(month).map((date) => dayInfo(staffId, date, p, d, now))
  const c = (s: DayStatus) => days.filter((x) => x.status === s).length
  const present = c('P'), half = c('H'), leaveRaw = c('L'), unpaidRaw = c('U'), absent = c('A'), off = c('WO') + c('HO')
  // Paid leaves above the monthly allowance are unpaid.
  const leave = Math.min(leaveRaw, p.paidLeaves)
  const unpaid = unpaidRaw + (leaveRaw - leave)
  const inMonth = days.length
  const worked = present + half * 0.5 + leave
  const basis = d.policy.monthDays || inMonth
  const payable = d.policy.monthDays ? Math.min(basis, worked) : Math.min(inMonth, worked + off)
  const hours = days.reduce((t, x) => t + x.hours, 0)
  const otHours = days.reduce((t, x) => t + x.otHours, 0)
  const late = days.filter((x) => x.late).length
  const round = (n: number) => Math.round(n)
  const base = round(p.payType === 'monthly' ? (p.amount / basis) * payable : p.payType === 'daily' ? p.amount * (worked + c('HO')) : p.amount * hours)
  const ot = round(otHours * p.otRate)
  const entries = ledger.filter((e) => e.staffId === staffId && e.date.startsWith(month))
  const sum = (k: PayEntry['kind']) => entries.filter((e) => e.kind === k).reduce((t, e) => t + e.amount, 0)
  const bonus = sum('bonus'), deductions = sum('deduction'), advances = sum('advance')
  return { days, present, half, leave, unpaid, absent, off, payable, inMonth, hours, otHours, late, base, ot, bonus, deductions, advances, net: base + ot + bonus - deductions - advances, entries }
}

export const hm = (h: number) => `${Math.floor(h)}h ${String(Math.round((h % 1) * 60)).padStart(2, '0')}m`
