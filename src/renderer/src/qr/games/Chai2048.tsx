import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { sfx, buzz, useBus, useSwipe, type GameProps, type Key } from './kit'

// Chai 2048: slide to merge the same treats. Chai → cookie → croissant … up to the crown.

const STEPS: Record<number, [string, string]> = {
  2: ['☕', '#fff7e6'], 4: ['🍪', '#ffedc2'], 8: ['🥐', '#ffd98a'], 16: ['🍩', '#ffc067'], 32: ['🧁', '#ffa84d'], 64: ['🍰', '#ff8f6b'],
  128: ['🍕', '#b9f0d2'], 256: ['🍔', '#7fe0ae'], 512: ['🍱', '#31d17f'], 1024: ['🎂', '#0fb866'], 2048: ['👑', '#ffd23f']
}
type Tile = { id: number; v: number; r: number; c: number; merged?: boolean; fresh?: boolean }
let uid = 1

function addRandom(tiles: Tile[]): Tile[] {
  const free: [number, number][] = []
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) if (!tiles.some((t) => t.r === r && t.c === c)) free.push([r, c])
  if (!free.length) return tiles
  const [r, c] = free[Math.floor(Math.random() * free.length)]
  return [...tiles, { id: uid++, v: Math.random() < 0.9 ? 2 : 4, r, c, fresh: true }]
}

function slide(tiles: Tile[], dir: Key): { tiles: Tile[]; gained: number; moved: boolean } {
  const vertical = dir === 'up' || dir === 'down'
  const rev = dir === 'right' || dir === 'down'
  let gained = 0
  let moved = false
  const out: Tile[] = []
  for (let line = 0; line < 4; line++) {
    const row = tiles.filter((t) => (vertical ? t.c === line : t.r === line)).sort((a, b) => (vertical ? a.r - b.r : a.c - b.c))
    if (rev) row.reverse()
    let pos = 0
    let last: Tile | null = null
    for (const t of row) {
      if (last && last.v === t.v && !last.merged) {
        last.v *= 2
        last.merged = true
        gained += last.v
        moved = true
        continue
      }
      const idx = rev ? 3 - pos : pos
      const nt: Tile = { ...t, merged: false, fresh: false, r: vertical ? idx : t.r, c: vertical ? t.c : idx }
      if (nt.r !== t.r || nt.c !== t.c) moved = true
      out.push(nt)
      last = nt
      pos++
    }
  }
  return { tiles: out, gained, moved }
}

const stuck = (tiles: Tile[]) => tiles.length === 16 && (['up', 'down', 'left', 'right'] as Key[]).every((d) => !slide(tiles.map((t) => ({ ...t })), d).moved)

export default function Chai2048({ bus, onScore, onOver }: GameProps) {
  const [tiles, setTiles] = useState<Tile[]>(() => addRandom(addRandom([])))
  const [score, setScore] = useState(0)
  const [pop, setPop] = useState<{ n: number; k: number } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const over = useRef(false)
  useSwipe(box, bus)
  useEffect(() => onScore(score), [score, onScore])

  useBus(bus, (k, down) => {
    if (!down || over.current || k === 'a' || k === 'b') return
    const r = slide(tiles.map((t) => ({ ...t })), k)
    if (!r.moved) return
    const next = addRandom(r.tiles)
    setTiles(next)
    if (r.gained) {
      setScore((s) => s + r.gained)
      setPop({ n: r.gained, k: Date.now() })
      r.gained >= 64 ? sfx.good() : sfx.tap()
      buzz(10)
    }
    if (stuck(next)) {
      over.current = true
      sfx.bad()
      setTimeout(() => onOver(score + r.gained), 700)
    }
  })

  return (
    <div ref={box} className="relative flex h-full touch-none flex-col p-3 select-none">
      <div className="mb-2 flex justify-between text-[11px] font-bold tracking-wider text-white/60 uppercase"><span>Swipe to merge</span><span className="relative">Best tile {STEPS[Math.max(...tiles.map((t) => t.v))]?.[0]}
        <AnimatePresence>{pop && <motion.b key={pop.k} initial={{ opacity: 1, y: 0 }} animate={{ opacity: 0, y: -18 }} exit={{ opacity: 0 }} transition={{ duration: 0.7 }} className="absolute -top-1 right-0 text-saffron-300">+{pop.n}</motion.b>}</AnimatePresence></span></div>
      <div className="relative aspect-square w-full rounded-2xl bg-black/30 p-[2%] shadow-[inset_0_2px_12px_rgb(0_0_0/0.5)]">
        <div className="grid h-full grid-cols-4 grid-rows-4 gap-[2%]">{Array.from({ length: 16 }, (_, i) => <div key={i} className="rounded-xl bg-white/[0.06]" />)}</div>
        {tiles.map((t) => (
          <motion.div
            key={t.id}
            initial={t.fresh ? { scale: 0 } : false}
            animate={{ left: `${2 + t.c * 24.5}%`, top: `${2 + t.r * 24.5}%`, scale: t.merged ? [1.18, 1] : 1 }}
            transition={{ type: 'spring', stiffness: 520, damping: 34 }}
            className="absolute grid h-[22.5%] w-[22.5%] place-items-center rounded-xl shadow-[inset_0_-4px_0_rgb(0_0_0/0.12),0_6px_14px_-8px_rgb(0_0_0/0.7)]"
            style={{ background: STEPS[t.v]?.[1] ?? '#ffd23f' }}
          >
            <span className="text-[clamp(18px,6.5vw,30px)] leading-none">{STEPS[t.v]?.[0] ?? '⭐'}</span>
            <span className="absolute right-1.5 bottom-1 text-[9px] font-black text-ink-900/45">{t.v}</span>
          </motion.div>
        ))}
      </div>
    </div>
  )
}
