import type { ReactNode, ButtonHTMLAttributes, InputHTMLAttributes } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { ChevronLeft, Loader2 } from 'lucide-react'
import { useApp } from '../lib/store'

export const cn = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')
export const spring = { type: 'spring', stiffness: 520, damping: 38, mass: 0.8 } as const

export function Logo({ sub = 'FIELD' }: { sub?: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="relative grid size-9 place-items-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 shadow-(--shadow-glow)">
        <svg viewBox="0 0 24 24" className="size-5 text-white" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 4v7a3 3 0 0 0 3 3v6" />
          <path d="M9 4v4M12 4v7a3 3 0 0 1-3 3" />
          <path d="M18 20V4c-2 1-3 3.5-3 7h3" />
        </svg>
        <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-saffron-400 ring-2 ring-white" />
      </div>
      <div className="leading-none">
        <div className="text-[19px] font-extrabold tracking-tight">Bite<span className="text-brand-500">Chez</span></div>
        <div className="mt-0.5 text-[10px] font-bold tracking-[0.18em] text-ink-400">{sub}</div>
      </div>
    </div>
  )
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'primary' | 'soft' | 'ghost' | 'danger' | 'dark'; size?: 'sm' | 'md' | 'lg'; busy?: boolean }
export function Button({ tone = 'soft', size = 'md', busy, className, children, disabled, ...rest }: BtnProps) {
  return (
    <button
      {...rest}
      disabled={disabled || busy}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-xl font-bold transition active:scale-[0.97] disabled:opacity-50 disabled:active:scale-100',
        size === 'sm' ? 'h-9 px-3 text-xs' : size === 'lg' ? 'h-13 px-5 text-base' : 'h-11 px-4 text-sm',
        tone === 'primary' && 'bg-brand-500 text-white shadow-(--shadow-glow) hover:bg-brand-600',
        tone === 'soft' && 'bg-white text-ink-800 ring-1 ring-ink-200 hover:bg-ink-50',
        tone === 'ghost' && 'text-ink-600 hover:bg-ink-100',
        tone === 'danger' && 'bg-rose-50 text-rose-600 ring-1 ring-rose-100',
        tone === 'dark' && 'bg-ink-900 text-white',
        className
      )}
    >
      {busy && <Loader2 size={16} className="animate-spin" />}
      {children}
    </button>
  )
}

export const inputCls = 'h-12 w-full rounded-xl bg-white px-3.5 text-[15px] ring-1 ring-ink-200 outline-none transition placeholder:text-ink-300 focus:ring-2 focus:ring-brand-400'

export function Field({ label, hint, children, required }: { label: string; hint?: ReactNode; children: ReactNode; required?: boolean }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-bold text-ink-600">{label}{required && <span className="text-saffron-600"> *</span>}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-ink-400">{hint}</span>}
    </label>
  )
}

export function Input(p: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cn(inputCls, p.className)} />
}

export function Chips<T extends string>({ options, value, onChange, labels, render }: { options: readonly T[]; value: T | null | undefined; onChange: (v: T | null) => void; labels?: Partial<Record<T, string>>; render?: (v: T, on: boolean) => string }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = o === value
        return (
          <button key={o} type="button" onClick={() => onChange(on ? null : o)} className={cn('rounded-full px-3.5 py-2 text-[13px] font-bold ring-1 transition active:scale-95', render ? render(o, on) : on ? 'bg-brand-500 text-white ring-brand-500' : 'bg-white text-ink-600 ring-ink-200')}>
            {labels?.[o] ?? o}
          </button>
        )
      })}
    </div>
  )
}

export function Toggle({ on, onChange, label, sub }: { on: boolean; onChange: (v: boolean) => void; label: string; sub?: string }) {
  return (
    <button type="button" onClick={() => onChange(!on)} className="flex w-full items-center gap-3 text-left">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-bold">{label}</div>
        {sub && <div className="text-xs text-ink-400">{sub}</div>}
      </div>
      <span className={cn('relative h-7 w-12 shrink-0 rounded-full transition-colors', on ? 'bg-brand-500' : 'bg-ink-200')}>
        <motion.span layout transition={spring} className={cn('absolute top-1 size-5 rounded-full bg-white shadow', on ? 'right-1' : 'left-1')} />
      </span>
    </button>
  )
}

export function Pill({ className, children }: { className?: string; children: ReactNode }) {
  return <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ring-1', className)}>{children}</span>
}

export function Spinner({ className }: { className?: string }) {
  return <div className={cn('grid place-items-center py-16', className)}><Loader2 className="animate-spin text-brand-500" /></div>
}

export function Empty({ icon, title, body, action }: { icon: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <div className="grid size-16 place-items-center rounded-3xl bg-brand-50 text-brand-500">{icon}</div>
      <div className="mt-3 text-base font-extrabold">{title}</div>
      {body && <p className="mt-1 max-w-xs text-sm text-ink-500">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

/** Header for pushed screens (a form, a detail page): back button plus title. */
export function TopBar({ title, right }: { title: string; right?: ReactNode }) {
  const back = useApp((s) => s.back)
  return (
    <div className="pt-safe sticky top-0 z-30 border-b border-ink-100 bg-white/95 backdrop-blur">
      <div className="flex h-14 items-center gap-1 px-2">
        <button onClick={back} className="grid size-11 place-items-center rounded-xl text-ink-700 active:bg-ink-100" aria-label="Back"><ChevronLeft size={24} /></button>
        <div className="min-w-0 flex-1 truncate text-[17px] font-extrabold">{title}</div>
        {right}
      </div>
    </div>
  )
}

export function ErrorBox({ msg, retry }: { msg: string; retry?: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-rose-50 p-3.5 text-sm text-rose-700 ring-1 ring-rose-100">
      <span className="flex-1">{msg}</span>
      {retry && <button onClick={retry} className="font-bold underline">Retry</button>}
    </div>
  )
}

export function Toast() {
  const t = useApp((s) => s.toast)
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[1000] flex justify-center px-4">
      <AnimatePresence>
        {t && (
          <motion.div initial={{ opacity: 0, y: 14, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8 }} className={cn('rounded-2xl px-4 py-3 text-sm font-semibold text-white shadow-xl', t.tone === 'ok' ? 'bg-ink-900' : 'bg-rose-600')}>
            {t.text}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[900] flex items-end justify-center">
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="absolute inset-0 bg-ink-900/40" />
          <motion.div initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', stiffness: 380, damping: 36 }} className="pb-safe relative max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white px-5 pt-3">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-ink-200" />
            <div className="mb-3 text-lg font-extrabold">{title}</div>
            <div className="pb-5">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

export const when = (v: string | number | null | undefined, time = true) =>
  v ? new Date(v).toLocaleString('en-IN', { day: 'numeric', month: 'short', ...(time ? { hour: 'numeric', minute: '2-digit' } : { year: 'numeric' }) }) : '—'
export const ago = (v: string | number | null | undefined) => {
  if (!v) return 'never'
  const s = (Date.now() - new Date(v).getTime()) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return `${Math.floor(s / 86400)} d ago`
}
export const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('')
