import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { sfx, buzz, useBus, useSwipe, type GameProps } from './kit'

// Slide Puzzle: put the 8 thali tiles back in order. Tap a tile next to the gap, swipe, or use the D-pad.

const N = 3
const PALETTE = ['#31d17f', '#14c27a', '#0fb866', '#ffb02e', '#ff9a3c', '#ff7a59', '#7c6cff', '#40b4ff']
const ICONS = ['🍛', '🍚', '🫓', '🥗', '🍢', '🥘', '🍮', '🥭']
export const slideScore = (moves: number, secs: number) => Math.max(150, Math.round(1500 - moves * 8 - secs * 4))

function scrambled(): number[] {
  // Random legal moves from the solved board, so it is always solvable.
  let b = [1, 2, 3, 4, 5, 6, 7, 8, 0]
  let prev = -1
  for (let i = 0; i < 120; i++) {
    const z = b.indexOf(0)
    const opts = [z - 3, z + 3, z % 3 ? z - 1 : -1, z % 3 < 2 ? z + 1 : -1].filter((x) => x >= 0 && x < 9 && x !== prev)
    const m = opts[Math.floor(Math.random() * opts.length)]
    ;[b[z], b[m]] = [b[m], b[z]]
    prev = z
  }
  if (b.every((v, i) => v === (i + 1) % 9)) b = scrambled()
  return b
}

export default function Slide({ bus, onScore, onOver }: GameProps) {
  const [board, setBoard] = useState(scrambled)
  const [moves, setMoves] = useState(0)
  const start = useRef(performance.now())
  const done = useRef(false)
  const box = useRef<HTMLDivElement>(null)
  useSwipe(box, bus)
  const right = board.filter((v, i) => v && v === i + 1).length
  useEffect(() => onScore(right * 50), [right, onScore])

  const move = (i: number) => {
    if (done.current) return
    const z = board.indexOf(0)
    const ok = (Math.abs(i - z) === 3) || (Math.abs(i - z) === 1 && Math.floor(i / 3) === Math.floor(z / 3))
    if (!ok) return
    const b = [...board]
    ;[b[z], b[i]] = [b[i], b[z]]
    const m = moves + 1
    setBoard(b)
    setMoves(m)
    sfx.tap()
    buzz(8)
    if (b.every((v, k) => v === (k + 1) % 9)) {
      done.current = true
      sfx.win()
      setTimeout(() => onOver(slideScore(m, (performance.now() - start.current) / 1000)), 700)
    }
  }

  // The D-pad slides the tile that sits on that side of the gap into it.
  useBus(bus, (k, down) => {
    if (!down) return
    const z = board.indexOf(0)
    const t = k === 'up' ? z + 3 : k === 'down' ? z - 3 : k === 'left' ? (z % 3 < 2 ? z + 1 : -1) : k === 'right' ? (z % 3 ? z - 1 : -1) : -1
    if (t >= 0 && t < 9) move(t)
  })

  return (
    <div ref={box} className="flex h-full touch-none flex-col p-3 select-none">
      <div className="mb-2 flex justify-between text-[11px] font-bold tracking-wider text-white/60 uppercase"><span>{right}/8 in place</span><span>Moves {moves}</span></div>
      <div className="relative aspect-square w-full rounded-2xl bg-black/30 shadow-[inset_0_2px_12px_rgb(0_0_0/0.5)]">
        {board.map((v, i) =>
          v ? (
            <motion.button
              key={v}
              layout
              onClick={() => move(i)}
              transition={{ type: 'spring', stiffness: 560, damping: 36 }}
              className="absolute grid place-items-center rounded-2xl text-white shadow-[inset_0_-5px_0_rgb(0_0_0/0.18),inset_0_2px_0_rgb(255_255_255/0.35),0_8px_16px_-8px_rgb(0_0_0/0.8)]"
              style={{ width: `${100 / N - 3}%`, height: `${100 / N - 3}%`, left: `${(i % N) * (100 / N) + 1.5}%`, top: `${Math.floor(i / N) * (100 / N) + 1.5}%`, background: `linear-gradient(145deg, ${PALETTE[v - 1]}, ${PALETTE[v - 1]}cc)` }}
              aria-label={`Tile ${v}`}
            >
              <span className="text-[clamp(26px,9vw,40px)] leading-none drop-shadow">{ICONS[v - 1]}</span>
              <span className="absolute top-1.5 left-2 text-sm font-black text-white/90">{v}</span>
              {v === i + 1 && <span className="absolute right-2 bottom-1.5 size-2 rounded-full bg-white shadow-[0_0_8px_white]" />}
            </motion.button>
          ) : null
        )}
      </div>
    </div>
  )
}
