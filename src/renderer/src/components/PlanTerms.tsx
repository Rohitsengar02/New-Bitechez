import { useState } from 'react'
import { motion } from 'motion/react'
import { Check, X, Info, Gift, CalendarCheck } from 'lucide-react'
import { MODULES, moduleInfo, type Module } from '@/lib/modules'
import { usePlanTerms, useAccount } from '@/store/account'
import { cn } from '@/lib/format'

// Plan length picker and feature list, shared by registration, the landing page, Subscription and the
// "choose a plan" gate. Plans are sold for 12 months or more; "Monthly" shows the monthly price but
// still selects 12 months, as the BiteChez admin set. The one-month pass (1 month, once, before the first paid plan)
// shows first when the admin has it on and the restaurant has not used it.

export const termLabel = (m: number) => (m % 12 === 0 ? `${m / 12} year${m === 12 ? '' : 's'}` : `${m} month${m === 1 ? '' : 's'}`)

/** Whether the one-month pass can be offered here: on in the admin panel, and unused by the signed-in restaurant. */
export function useOneMonth() {
  const terms = usePlanTerms()
  const acct = useAccount((s) => s.account)
  return !!terms.oneMonth?.enabled && (terms.oneMonth.price ?? 0) > 0 && (acct ? !!acct.oneMonth?.available : true)
}

/** `compact` keeps the small chip layout at every screen width, for narrow cards and popups. */
export function TermPicker({ value, onChange, dark, compact, className }: { value: number; onChange: (m: number) => void; dark?: boolean; compact?: boolean; className?: string }) {
  const terms = usePlanTerms()
  const oneMonth = useOneMonth()
  const [monthly, setMonthly] = useState(false)
  const opts = terms.months
  const chip = (active: boolean) =>
    cn(
      'relative flex h-12 min-w-0 flex-1 flex-col items-center justify-center rounded-xl px-1 text-[12.5px] font-extrabold whitespace-nowrap transition',
      !compact && 'sm:min-w-[4.5rem] sm:flex-none sm:px-3 sm:text-sm',
      active ? (dark ? 'text-ink-900' : 'text-white') : dark ? 'text-white/80 hover:text-white' : 'text-ink-600 hover:text-ink-900'
    )
  return (
    <div className={className}>
      <div className={cn('flex justify-center gap-0.5 rounded-2xl p-1 ring-1', !compact && 'sm:gap-1', dark ? 'bg-white/10 ring-white/15' : 'bg-ink-50 ring-ink-100')}>
        {oneMonth && (
          <button type="button" onClick={() => (setMonthly(false), onChange(1))} className={chip(value === 1)}>
            {value === 1 && <motion.span layoutId="term-pill" className={cn('absolute inset-0 rounded-xl', dark ? 'bg-saffron-400' : 'bg-brand-600')} />}
            <span className="relative">1 mo{!compact && <span className="hidden sm:inline">nth</span>}</span>
            <span className="relative text-[10px] font-semibold opacity-75">one time</span>
          </button>
        )}
        <button type="button" onClick={() => (setMonthly(true), onChange(opts[0] ?? 12))} className={chip(monthly && value === (opts[0] ?? 12))}>
          {monthly && value === (opts[0] ?? 12) && <motion.span layoutId="term-pill" className={cn('absolute inset-0 rounded-xl', dark ? 'bg-saffron-400' : 'bg-brand-600')} />}
          <span className="relative">Monthly</span>
          <span className={cn('relative text-[10px] font-semibold opacity-75')}>billed yearly</span>
        </button>
        {opts.map((m) => {
          const active = value === m && !(monthly && m === opts[0])
          const pct = Number(terms.discounts?.[String(m)] ?? 0)
          return (
            <button type="button" key={m} onClick={() => (setMonthly(false), onChange(m))} className={chip(active)}>
              {active && <motion.span layoutId="term-pill" className={cn('absolute inset-0 rounded-xl', dark ? 'bg-saffron-400' : 'bg-brand-600')} />}
              <span className="relative">{m}{compact ? ' mo' : <><span className="hidden sm:inline"> months</span><span className="sm:hidden"> mo</span></>}</span>
              <span className="relative text-[10px] font-semibold opacity-75">{pct > 0 ? `save ${pct}%` : termLabel(m)}</span>
            </button>
          )
        })}
      </div>
      {value === 1 && oneMonth && (
        <div className={cn('mt-2 flex items-start justify-center gap-1.5 text-center text-xs font-semibold', dark ? 'text-saffron-200' : 'text-saffron-700')}>
          <Info size={13} className="mt-0.5 shrink-0" /> One month for ₹{(terms.oneMonth?.price ?? 0).toLocaleString('en-IN')} + GST, once per restaurant. After it, plans start at {opts[0] ?? 12} months.
        </div>
      )}
      {monthly && value === (opts[0] ?? 12) && (
        <div className={cn('mt-2 flex items-start justify-center gap-1.5 text-center text-xs font-semibold', dark ? 'text-saffron-200' : 'text-saffron-700')}>
          <Info size={13} className="mt-0.5 shrink-0" /> Plans start at {opts[0] ?? 12} months. You see the monthly price, billed for {opts[0] ?? 12} months.
        </div>
      )}
    </div>
  )
}

/** Features the plan includes (older plans without a list include everything). */
export const planModules = (p: { limits?: { modules?: string[] } } | null | undefined): Module[] =>
  Array.isArray(p?.limits?.modules) ? MODULES.filter((m) => p!.limits!.modules!.includes(m)) : [...MODULES]

/** Included features with a tick; with `all`, the missing ones too, crossed out. */
export function PlanFeatures({ plan, all, max, className, dark }: { plan: { limits?: { modules?: string[] } }; all?: boolean; max?: number; className?: string; dark?: boolean }) {
  const on = new Set(planModules(plan))
  const list = (all ? [...MODULES] : MODULES.filter((m) => on.has(m))).slice(0, max ?? 99)
  return (
    <ul className={cn('space-y-1.5 text-[13px]', dark ? 'text-white/85' : 'text-ink-600', className)}>
      {list.map((m) => (
        <li key={m} className={cn('flex gap-1.5', !on.has(m) && 'opacity-45')}>
          {on.has(m) ? <Check size={14} className={cn('mt-0.5 shrink-0', dark ? 'text-saffron-300' : 'text-brand-500')} /> : <X size={14} className="mt-0.5 shrink-0" />}
          <span className={cn(!on.has(m) && 'line-through')}>{moduleInfo[m].label}</span>
        </li>
      ))}
    </ul>
  )
}

/**
 * How a new restaurant starts: the free trial, or the one-month plan (paid once, then 12+ months).
 * Shown on the landing page and the sign-up plan step when the one-month plan is on.
 */
export function StartChoice({ value, onPick, trialDays, dark, className }: { value?: 'trial' | 'month'; onPick: (v: 'trial' | 'month') => void; trialDays: number; dark?: boolean; className?: string }) {
  const terms = usePlanTerms()
  const price = terms.oneMonth?.price ?? 0
  const opts = [
    { v: 'trial' as const, Icon: Gift, title: `${trialDays}-day free trial`, price: '₹0', note: 'Every feature of your plan. No payment needed to start.', tag: 'Free' },
    { v: 'month' as const, Icon: CalendarCheck, title: '1-month plan', price: `₹${price.toLocaleString('en-IN')}`, note: `One month on any plan, + GST. One time only, then plans start at ${terms.months[0] ?? 12} months.`, tag: 'One time' }
  ]
  return (
    <div className={cn('grid gap-3 sm:grid-cols-2', className)}>
      {opts.map(({ v, Icon, title, price: pr, note, tag }) => {
        const on = value === v
        return (
          <motion.button
            key={v}
            type="button"
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => onPick(v)}
            className={cn(
              'relative flex w-full items-start gap-3 rounded-2xl p-4 text-left ring-1 transition',
              dark ? (on ? 'bg-white/15 ring-2 ring-saffron-300' : 'bg-white/5 ring-white/15 hover:bg-white/10') : on ? 'bg-brand-50 ring-2 ring-brand-400' : 'bg-white ring-ink-200 hover:ring-ink-300'
            )}
          >
            <span className={cn('grid size-11 shrink-0 place-items-center rounded-xl', v === 'trial' ? 'bg-brand-100 text-brand-700' : 'bg-saffron-100 text-saffron-700')}><Icon size={21} /></span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className={cn('text-[15px] font-extrabold', dark ? 'text-white' : 'text-ink-900')}>{title}</span>
                <span className={cn('rounded-md px-1.5 py-0.5 text-[10px] font-extrabold', v === 'trial' ? 'bg-brand-100 text-brand-700' : 'bg-saffron-100 text-saffron-700')}>{tag}</span>
              </span>
              <span className={cn('mt-0.5 block text-2xl font-extrabold tracking-tight', dark ? 'text-white' : 'text-ink-900')}>{pr}</span>
              <span className={cn('mt-0.5 block text-xs', dark ? 'text-white/70' : 'text-ink-500')}>{note}</span>
            </span>
            {value !== undefined && (
              <span className={cn('mt-1 grid size-5 shrink-0 place-items-center rounded-full ring-2', on ? 'bg-brand-500 ring-brand-500' : dark ? 'ring-white/40' : 'ring-ink-300')}>{on && <span className="size-2 rounded-full bg-white" />}</span>
            )}
          </motion.button>
        )
      })}
    </div>
  )
}
