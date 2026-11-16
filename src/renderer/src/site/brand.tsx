import { goTo } from '@/lib/route'
import { cn } from '@/lib/format'

export function BrandMark({ className, light, onClick }: { className?: string; light?: boolean; onClick?: () => void }) {
  return (
    <button onClick={onClick ?? (() => goTo('/'))} className={cn('flex items-center gap-2.5', className)} aria-label="BiteChez home">
      <span className="relative grid size-9 place-items-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 shadow-(--shadow-glow)">
        <svg viewBox="0 0 24 24" className="size-5 text-white" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 4v7a3 3 0 0 0 3 3v6" />
          <path d="M9 4v4M12 4v7a3 3 0 0 1-3 3" />
          <path d="M18 20V4c-2 1-3 3.5-3 7h3" />
        </svg>
        <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-saffron-400 ring-2 ring-white" />
      </span>
      <span className={cn('text-lg font-extrabold tracking-tight', light ? 'text-white' : 'text-ink-900')}>
        Bite<span className={light ? 'text-brand-200' : 'text-brand-600'}>Chez</span>
      </span>
    </button>
  )
}
