import { memo, useState } from 'react'
import type { MenuItem } from '@/data/seed'
import { mediaSrc } from '@/lib/media'
import { cn } from '@/lib/format'

/** A dish's photo, or its emoji on a soft tinted background when it has no photo. */
export const ItemPhoto = memo(function ItemPhoto({ item, className, emojiClass, rounded = 'rounded-xl', fill }: { item: Pick<MenuItem, 'emoji' | 'hue' | 'image' | 'name'>; className?: string; emojiClass?: string; rounded?: string; /** Cover the parent (which must be positioned). */ fill?: boolean }) {
  const [broken, setBroken] = useState(false)
  const src = !broken ? mediaSrc(item.image) : undefined
  return (
    <span className={cn(fill ? 'absolute inset-0' : 'relative', 'grid shrink-0 place-items-center overflow-hidden', rounded, className)} style={{ background: `radial-gradient(circle at 50% 60%, hsl(${item.hue} 95% 90%), hsl(${item.hue} 80% 96%))` }}>
      {src ? <img src={src} alt={item.name} loading="lazy" decoding="async" draggable={false} onError={() => setBroken(true)} className="absolute inset-0 size-full object-cover" /> : <span className={cn('select-none', emojiClass)}>{item.emoji}</span>}
    </span>
  )
})
