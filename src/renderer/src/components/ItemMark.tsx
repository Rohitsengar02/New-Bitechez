import { LayoutGrid, Heart, Drumstick, Soup, Wheat, CookingPot, CupSoda, IceCreamCone, type LucideIcon } from 'lucide-react'
import type { CategoryId, MenuItem } from '@/data/seed'
import { cn } from '@/lib/format'

// Dishes are marked by their billing short code, set like a keycap. It is the same code the
// cashier types, so the mark teaches the shortcut. Veg / non-veg keeps its legal dot.

const catIcons: Record<CategoryId | 'all' | 'fav', LucideIcon> = {
  all: LayoutGrid,
  fav: Heart,
  starters: Drumstick,
  mains: Soup,
  breads: Wheat,
  rice: CookingPot,
  beverages: CupSoda,
  desserts: IceCreamCone
}

export function CatIcon({ id, size = 16, className }: { id: string; size?: number; className?: string }) {
  const I = catIcons[id as CategoryId] ?? LayoutGrid
  return <I size={size} strokeWidth={1.75} className={className} />
}

export function ItemMark({ item, size = 'md', className }: { item: Pick<MenuItem, 'code' | 'veg' | 'category'>; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  return (
    <span
      className={cn(
        'relative grid shrink-0 place-items-center rounded-lg bg-ink-50 font-mono font-medium text-ink-700 ring-1 ring-ink-900/8',
        size === 'sm' && 'size-9 text-[11px]',
        size === 'md' && 'size-10 text-xs',
        size === 'lg' && 'size-full rounded-xl text-2xl',
        className
      )}
    >
      {item.code || '—'}
      <span className={cn('absolute top-1.5 left-1.5 size-1.5 rounded-full', item.veg ? 'bg-brand-600' : 'bg-rose-600')} aria-label={item.veg ? 'Veg' : 'Non-veg'} />
    </span>
  )
}
