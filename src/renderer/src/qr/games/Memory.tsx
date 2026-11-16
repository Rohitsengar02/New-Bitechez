import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { FOOD, shuffle, sfx, buzz, useBus, type GameProps } from './kit'

// Memory Match: flip two cards, find all 8 food pairs. Fewer moves and less time score more.

type Card = { id: number; face: string; open: boolean; done: boolean }
const deal = (): Card[] => shuffle(shuffle([...FOOD]).slice(0, 8).flatMap((f) => [f, f])).map((face, id) => ({ id, face, open: false, done: false }))
export const memoryScore = (moves: number, secs: number) => Math.max(100, Math.round(1000 - Math.max(0, moves - 8) * 25 - secs * 4))

export default function Memory({ bus, onScore, onOver }: GameProps) {
  const [cards, setCards] = useState(deal)
  const [moves, setMoves] = useState(0)
  const [cursor, setCursor] = useState(0)
  const busy = useRef(false)
  const start = useRef(performance.now())
  const pairs = cards.filter((c) => c.done).length / 2

  useEffect(() => onScore(pairs * 100), [pairs, onScore])

  const flip = (i: number) => {
    if (busy.current) return
    const c = cards[i]
    if (!c || c.open || c.done) return
    sfx.tap()
    const next = cards.map((x, j) => (j === i ? { ...x, open: true } : x))
    const open = next.filter((x) => x.open && !x.done)
    setCards(next)
    if (open.length < 2) return
    const m = moves + 1
    setMoves(m)
    busy.current = true
    const [a, b] = open
    if (a.face === b.face) {
      setTimeout(() => {
        sfx.good()
        buzz(20)
        const done = next.map((x) => (x.id === a.id || x.id === b.id ? { ...x, done: true, open: false } : x))
        setCards(done)
        busy.current = false
        if (done.every((x) => x.done)) {
          sfx.win()
          setTimeout(() => onOver(memoryScore(m, (performance.now() - start.current) / 1000)), 600)
        }
      }, 320)
    } else {
      setTimeout(() => {
        sfx.bad()
        setCards((cs) => cs.map((x) => (x.id === a.id || x.id === b.id ? { ...x, open: false } : x)))
        busy.current = false
      }, 700)
    }
  }

  useBus(bus, (k, down) => {
    if (!down) return
    if (k === 'left') setCursor((c) => (c % 4 ? c - 1 : c))
    if (k === 'right') setCursor((c) => (c % 4 < 3 ? c + 1 : c))
    if (k === 'up') setCursor((c) => (c >= 4 ? c - 4 : c))
    if (k === 'down') setCursor((c) => (c < 12 ? c + 4 : c))
    if (k === 'a') flip(cursor)
  })

  return (
    <div className="flex h-full flex-col p-3">
      <div className="mb-2 flex justify-between text-[11px] font-bold tracking-wider text-white/60 uppercase"><span>Pairs {pairs}/8</span><span>Moves {moves}</span></div>
      <div className="grid flex-1 grid-cols-4 gap-2 [perspective:800px]">
        {cards.map((c, i) => (
          <button key={c.id} onClick={() => (setCursor(i), flip(i))} className={`relative rounded-xl outline-none ${cursor === i ? 'ring-2 ring-saffron-300 ring-offset-2 ring-offset-transparent' : ''}`} aria-label={c.open || c.done ? c.face : 'Hidden card'}>
            <motion.div animate={{ rotateY: c.open || c.done ? 180 : 0, scale: c.done ? 0.92 : 1 }} transition={{ type: 'spring', stiffness: 320, damping: 24 }} className="absolute inset-0 [transform-style:preserve-3d]">
              <span className="absolute inset-0 grid place-items-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-700 shadow-[inset_0_-4px_0_rgb(0_0_0/0.2),0_6px_14px_-6px_rgb(0_0_0/0.6)] [backface-visibility:hidden]">
                <span className="grid size-7 place-items-center rounded-full bg-white/15 text-sm font-black text-white/80">?</span>
              </span>
              <span className={`absolute inset-0 grid place-items-center rounded-xl text-[clamp(22px,7vw,34px)] [backface-visibility:hidden] [transform:rotateY(180deg)] ${c.done ? 'bg-saffron-100 shadow-[0_0_18px_rgb(255_176_46/0.6)]' : 'bg-white shadow-[inset_0_-4px_0_rgb(0_0_0/0.08)]'}`}>{c.face}</span>
            </motion.div>
          </button>
        ))}
      </div>
    </div>
  )
}
