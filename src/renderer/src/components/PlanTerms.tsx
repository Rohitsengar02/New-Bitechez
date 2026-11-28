import { useState } from 'react'
import { motion } from 'motion/react'
import { Check, X, Info } from 'lucide-react'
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
