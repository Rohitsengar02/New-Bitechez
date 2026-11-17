import { createPortal } from 'react-dom'
import { animate, AnimatePresence, motion, useMotionValue, useTransform, type HTMLMotionProps } from 'motion/react'
import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/format'

export const spring = { type: 'spring', stiffness: 520, damping: 38, mass: 0.8 } as const
export const softSpring = { type: 'spring', stiffness: 300, damping: 30 } as const

type BtnTone = 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft' | 'dark'

const tones: Record<BtnTone, string> = {
  primary: 'bg-brand-500 text-white hover:bg-brand-600 shadow-(--shadow-glow) disabled:bg-brand-200 disabled:shadow-none',
  secondary: 'bg-white text-ink-800 ring-1 ring-ink-200 hover:bg-ink-50 hover:ring-ink-300 disabled:text-ink-300',
  ghost: 'text-ink-600 hover:bg-ink-100 hover:text-ink-900 disabled:text-ink-300',
  danger: 'bg-rose-50 text-rose-600 ring-1 ring-rose-100 hover:bg-rose-100',
  soft: 'bg-brand-50 text-brand-700 hover:bg-brand-100 disabled:text-brand-300',
  dark: 'bg-brand-900 text-white hover:bg-brand-800 disabled:bg-ink-300'
}

export function Button({
  tone = 'secondary',
  size = 'md',
  className,
  children,
  ...rest
}: HTMLMotionProps<'button'> & { tone?: BtnTone; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <motion.button
      whileTap={rest.disabled ? undefined : { scale: 0.96 }}
      transition={spring}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-xl font-semibold whitespace-nowrap transition-colors disabled:cursor-not-allowed',
        size === 'sm' && 'h-8 px-3 text-xs',
        size === 'md' && 'h-10 px-4 text-sm',
        size === 'lg' && 'h-12 px-5 text-[15px]',
        tones[tone],
        className
      )}
      {...rest}
    >
      {children}
    </motion.button>
  )
}

export function IconButton({ className, children, label, ...rest }: HTMLMotionProps<'button'> & { label: string }) {
  return (
    <motion.button
      whileTap={{ scale: 0.9 }}
      transition={spring}
      aria-label={label}
      title={label}
      className={cn('grid size-10 shrink-0 place-items-center rounded-xl text-ink-600 transition-colors hover:bg-ink-100 hover:text-ink-900', className)}
      {...rest}
    >
      {children}
    </motion.button>
  )
}

const badgeTones = {
  green: 'bg-brand-50 text-brand-700 ring-brand-100',
  amber: 'bg-saffron-50 text-saffron-600 ring-saffron-100',
  red: 'bg-rose-50 text-rose-600 ring-rose-100',
  blue: 'bg-white text-brand-700 ring-brand-200',
  violet: 'bg-ink-900 text-white ring-ink-900',
  gray: 'bg-ink-50 text-ink-600 ring-ink-100',
  dark: 'bg-ink-900 text-white ring-ink-900'
}
export type BadgeTone = keyof typeof badgeTones

export function Badge({ tone = 'gray', children, className, dot }: { tone?: BadgeTone; children: ReactNode; className?: string; dot?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset whitespace-nowrap', badgeTones[tone], className)}>
      {dot && <span className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  )
}

export function VegDot({ veg, className }: { veg: boolean; className?: string }) {
  return (
    <span
      title={veg ? 'Veg' : 'Non-veg'}
      className={cn('grid size-3.5 shrink-0 place-items-center rounded-[3px] border-[1.5px]', veg ? 'border-brand-600' : 'border-rose-600', className)}
    >
      <span className={cn('size-1.5 rounded-full', veg ? 'bg-brand-600' : 'bg-rose-600')} />
    </span>
  )
}

/** Number that rolls smoothly to its new value. */
export function AnimatedNumber({ value, format = (n) => Math.round(n).toLocaleString('en-IN'), className }: { value: number; format?: (n: number) => string; className?: string }) {
  const mv = useMotionValue(value)
  const text = useTransform(mv, format)
  useEffect(() => {
    const c = animate(mv, value, { duration: 0.6, ease: [0.22, 1, 0.36, 1] })
    return c.stop
  }, [value, mv])
  return <motion.span className={cn('tabular', className)}>{text}</motion.span>
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  id,
  className,
  size = 'md'
}: {
  value: T
  options: { value: T; label: ReactNode; count?: number }[]
  onChange: (v: T) => void
  id: string
  className?: string
  size?: 'sm' | 'md'
}) {
  // On a narrow screen the tabs scroll sideways like a carousel, and the chosen one slides into view.
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current
    const btn = el?.querySelector<HTMLElement>('[data-active="true"]')
    if (!el || !btn || el.scrollWidth <= el.clientWidth) return
    const left = btn.offsetLeft - (el.clientWidth - btn.offsetWidth) / 2
    el.scrollTo({ left: Math.max(0, left), behavior: 'smooth' })
  }, [value])
  return (
    <div ref={box} className={cn('no-scrollbar inline-flex max-w-full snap-x snap-mandatory scroll-px-1 gap-1 overflow-x-auto overscroll-x-contain rounded-xl bg-ink-100/70 p-1', className)}>
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            data-active={active}
            onClick={() => onChange(o.value)}
            className={cn('relative shrink-0 snap-start rounded-lg font-semibold transition-colors', size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-1.5 text-[13px]', active ? 'text-ink-900' : 'text-ink-500 hover:text-ink-800')}
          >
            {active && <motion.span layoutId={`seg-${id}`} transition={spring} className="absolute inset-0 rounded-lg bg-white shadow-sm ring-1 ring-ink-100" />}
            <span className="relative flex items-center gap-1.5">
              {o.label}
              {o.count !== undefined && <span className={cn('tabular rounded-md px-1.5 text-[11px]', active ? 'bg-brand-50 text-brand-700' : 'bg-ink-200/70 text-ink-500')}>{o.count}</span>}
            </span>
          </button>
        )
      })}
    </div>
  )
}

export function StatCard({
  label,
  value,
  icon,
  tone = 'green',
  delta,
  format,
  index = 0,
  sub
}: {
  label: string
  value: number
  icon: ReactNode
  tone?: 'green' | 'amber' | 'blue' | 'red' | 'violet' | 'gray'
  delta?: number
  format?: (n: number) => string
  index?: number
  sub?: string
}) {
  // Brand-only palette: basil green, saffron, deep green, ink. Red is kept for real problems only.
  const t = {
    green: { icon: 'bg-brand-500 text-white shadow-(--shadow-glow)', blob: 'bg-brand-400/15', bar: 'from-brand-400 to-brand-600' },
    amber: { icon: 'bg-saffron-400 text-white shadow-[0_8px_20px_-6px_rgb(249_147_7/0.5)]', blob: 'bg-saffron-400/15', bar: 'from-saffron-400 to-saffron-500' },
    blue: { icon: 'bg-brand-900 text-brand-300', blob: 'bg-brand-800/10', bar: 'from-brand-700 to-brand-900' },
    violet: { icon: 'bg-brand-50 text-brand-700 ring-1 ring-brand-100', blob: 'bg-brand-200/25', bar: 'from-brand-200 to-brand-400' },
    red: { icon: 'bg-rose-500 text-white', blob: 'bg-rose-400/12', bar: 'from-rose-400 to-rose-500' },
    gray: { icon: 'bg-ink-900 text-white', blob: 'bg-ink-400/10', bar: 'from-ink-400 to-ink-700' }
  }[tone]
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...softSpring, delay: index * 0.03 }}
      whileHover={{ y: -2 }}
      className="card relative flex items-center gap-3 overflow-hidden p-3.5 sm:p-4"
    >
      <span aria-hidden className={cn('pointer-events-none absolute -top-8 -right-8 size-24 rounded-full', t.blob)} />
      <span aria-hidden className={cn('pointer-events-none absolute right-4 bottom-0 left-4 h-0.5 rounded-full bg-gradient-to-r opacity-70', t.bar)} />
      <div className={cn('relative grid size-10 shrink-0 place-items-center rounded-xl sm:size-11', t.icon)}>{icon}</div>
      <div className="relative min-w-0 flex-1">
        <div className="truncate text-xs font-semibold text-ink-500">{label}</div>
        <div className="flex flex-wrap items-baseline gap-x-2">
          <AnimatedNumber value={value} format={format} className="text-xl font-extrabold tracking-tight sm:text-[22px]" />
          {delta !== undefined && <span className={cn('text-[11px] font-bold', delta >= 0 ? 'text-brand-600' : 'text-rose-500')}>{delta >= 0 ? '▲' : '▼'} {Math.abs(delta)}%</span>}
        </div>
        {sub && <div className="truncate text-[11px] text-ink-400">{sub}</div>}
      </div>
    </motion.div>
  )
}

/** Centered dialog on desktop, bottom sheet on phones. */
export function Modal({ open, onClose, title, children, wide, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, onClose])
  // Rendered on <body>: pages animate with transforms, which would otherwise trap the dialog under the phone's bottom bar.
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center pb-(--osk-h,0px) sm:items-center sm:p-6 sm:pb-[max(1.5rem,var(--osk-h,0px))]">
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-ink-900/40 backdrop-blur-[2px]" onClick={onClose} />
          <motion.div
            role="dialog"
            initial={{ opacity: 0, y: 40, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 30, scale: 0.98 }}
            transition={softSpring}
            className={cn('relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl', wide ? 'sm:max-w-2xl' : 'sm:max-w-md')}
          >
            <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-ink-200 sm:hidden" />
            <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3">
              <div className="text-base font-bold">{title}</div>
              <IconButton label="Close" onClick={onClose} className="size-8">
                <X size={18} />
              </IconButton>
            </div>
            <div className="scroll-thin overflow-y-auto px-5 pb-5">{children}</div>
            {footer && <div className="border-t border-ink-100 bg-ink-50/60 px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  )
}

/** Slide-over detail panel used on tablet/phone where the side column is hidden. */
export function Drawer({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-ink-900/30" onClick={onClose} />
          <motion.div initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={softSpring} className="relative flex h-full w-full max-w-md flex-col bg-ink-50 shadow-2xl">
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  )
}

export function Empty({ icon, title, body, action }: { icon: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center justify-center gap-2 py-10 text-center">
      <motion.div animate={{ y: [0, -5, 0] }} transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }} className="grid size-14 place-items-center rounded-2xl bg-brand-50 text-brand-500">
        {icon}
      </motion.div>
      <div className="mt-1 font-bold text-ink-800">{title}</div>
      {body && <div className="max-w-60 text-xs text-ink-400">{body}</div>}
      {action}
    </motion.div>
  )
}

export function SectionTitle({ icon, children, right }: { icon?: ReactNode; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <div className="flex items-center gap-2 text-[15px] font-bold text-ink-900">
        {icon && <span className="text-brand-500">{icon}</span>}
        {children}
      </div>
      {right}
    </div>
  )
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className={cn('relative h-6 w-11 shrink-0 rounded-full transition-colors', on ? 'bg-brand-500' : 'bg-ink-200')}>
      <motion.span layout transition={spring} className={cn('absolute top-0.5 size-5 rounded-full bg-white shadow', on ? 'right-0.5' : 'left-0.5')} />
    </button>
  )
}

/** A labelled input. Use `group` for a set of buttons, so tapping the label does not press the first one. */
export function Field({ label, children, hint, group }: { label: string; children: ReactNode; hint?: string; group?: boolean }) {
  const Tag = group ? 'div' : 'label'
  return (
    <Tag className="block" {...(group ? { role: 'group', 'aria-label': label } : {})}>
      <span className="mb-1 block text-xs font-semibold text-ink-500">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-ink-400">{hint}</span>}
    </Tag>
  )
}

export const inputCls = 'h-10 w-full rounded-xl bg-white px-3 text-sm ring-1 ring-ink-200 outline-none transition placeholder:text-ink-300 focus:ring-2 focus:ring-brand-400'

export function Avatar({ name, className }: { name: string; className?: string }) {
  const initials = name.split(' ').map((p) => p[0]).slice(0, 2).join('')
  const styles = ['bg-brand-100 text-brand-800', 'bg-saffron-100 text-saffron-600', 'bg-brand-900 text-brand-200', 'bg-brand-500 text-white']
  const k = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % styles.length
  return (
    <span className={cn('grid size-9 shrink-0 place-items-center rounded-full text-xs font-bold', styles[k], className)}>
      {initials}
    </span>
  )
}

/** Screen wrapper: page header plus padded scroll body. */
export function Page({ title, actions, toolbar, children, className }: { title: string; subtitle?: string; actions?: ReactNode; toolbar?: ReactNode; children: ReactNode; className?: string }) {
  // No visible page heading: the active tab already says where you are. One toolbar row holds
  // the page's filters on the left and its actions on the right, so every page lines up the same.
  return (
    <div className={cn('scroll-thin h-full overflow-y-auto px-3 pt-3 pb-[calc(var(--bb-h)+1.5rem)] sm:px-4 sm:pt-4 lg:pb-4', className)}>
      <h1 className="sr-only">{title}</h1>
      {(toolbar || actions) && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {toolbar && <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2">{toolbar}</div>}
          {actions && <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </div>
  )
}
