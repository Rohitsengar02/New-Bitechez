import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { sfx, buzz, useBus, pick, type GameProps } from './kit'

// Kitchen Pest Patrol: 30 seconds to bop the bugs popping out of the pots. Don't bop the chef!

const ROUND = 30
type Pop = { id: number; hole: number; kind: 'bug' | 'gold' | 'chef'; until: number }
const BUGS = ['🪳', '🐭', '🪰']
let uid = 1

export default function Whack({ bus, onScore, onOver }: GameProps) {
  const [pops, setPops] = useState<Pop[]>([])
  const [score, setScore] = useState(0)
  const [left, setLeft] = useState(ROUND)
  const [hits, setHits] = useState<{ id: number; hole: number; txt: string; good: boolean }[]>([])
  const [cursor, setCursor] = useState(4)
  const start = useRef(performance.now())
  const ended = useRef(false)
  const scoreRef = useRef(0)
  const look = useRef<Record<number, string>>({})

  useEffect(() => onScore(score), [score, onScore])

  useEffect(() => {
    const t = setInterval(() => {
      const el = (performance.now() - start.current) / 1000
      const rem = Math.max(0, ROUND - el)
      setLeft(Math.ceil(rem))
      if (rem <= 0 && !ended.current) {
        ended.current = true
        sfx.win()
        setPops([])
        setTimeout(() => onOver(scoreRef.current), 700)
        return
      }
      const now = performance.now()
      setPops((ps) => {
        const alive = ps.filter((p) => p.until > now)
        const want = 1 + Math.floor(el / 8)
        if (alive.length < want && Math.random() < 0.55) {
          const free = [...Array(9).keys()].filter((h) => !alive.some((p) => p.hole === h))
          const hole = pick(free)
          const r = Math.random()
          const kind: Pop['kind'] = r < 0.14 ? 'chef' : r < 0.24 ? 'gold' : 'bug'
          const id = uid++
          look.current[id] = kind === 'bug' ? pick(BUGS) : kind === 'gold' ? '🌟' : '👨‍🍳'
          alive.push({ id, hole, kind, until: now + Math.max(650, 1300 - el * 22) })
        }
        return alive
      })
    }, 120)
    return () => clearInterval(t)
  }, [onOver])

  const bop = (hole: number) => {
    if (ended.current) return
    const p = pops.find((x) => x.hole === hole)
    if (!p) return
    setPops((ps) => ps.filter((x) => x.id !== p.id))
    const add = p.kind === 'bug' ? 10 : p.kind === 'gold' ? 30 : -20
    scoreRef.current = Math.max(0, scoreRef.current + add)
    setScore(scoreRef.current)
    setHits((h) => [...h.slice(-6), { id: p.id, hole, txt: add > 0 ? `+${add}` : `${add}`, good: add > 0 }])
    if (add > 0) (sfx.good(), buzz(12))
    else (sfx.bad(), buzz(90))
  }

  useBus(bus, (k, down) => {
    if (!down) return
    if (k === 'left') setCursor((c) => (c % 3 ? c - 1 : c))
    if (k === 'right') setCursor((c) => (c % 3 < 2 ? c + 1 : c))
    if (k === 'up') setCursor((c) => (c >= 3 ? c - 3 : c))
    if (k === 'down') setCursor((c) => (c < 6 ? c + 3 : c))
    if (k === 'a') bop(cursor)
  })

  return (
    <div className="flex h-full flex-col p-3 select-none">
      <div className="mb-2 flex items-center gap-2 text-[11px] font-bold tracking-wider text-white/60 uppercase">
        <span>Time</span>
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10"><motion.div animate={{ width: `${(left / ROUND) * 100}%` }} className={`h-full rounded-full ${left <= 5 ? 'bg-rose-400' : 'bg-saffron-300'}`} /></div>
        <span className="w-6 text-right text-white">{left}</span>
      </div>
      <div className="grid flex-1 grid-cols-3 gap-2.5 rounded-2xl bg-[radial-gradient(circle_at_50%_30%,#3b2a1a,#1d140c)] p-3">
        {Array.from({ length: 9 }, (_, i) => {
          const p = pops.find((x) => x.hole === i)
          return (
            <button key={i} onPointerDown={() => (setCursor(i), bop(i))} className={`relative overflow-hidden rounded-2xl ${cursor === i ? 'ring-2 ring-saffron-300' : ''}`} aria-label={`Pot ${i + 1}`}>
              <AnimatePresence>
                {p && (
                  <motion.span key={p.id} initial={{ y: '90%' }} animate={{ y: '8%' }} exit={{ y: '95%', transition: { duration: 0.12 } }} transition={{ type: 'spring', stiffness: 520, damping: 22 }} className={`absolute inset-x-0 top-0 grid place-items-center text-[clamp(28px,9vw,42px)] ${p.kind === 'gold' ? 'drop-shadow-[0_0_10px_#ffd23f]' : ''}`}>
                    {look.current[p.id]}
                  </motion.span>
                )}
              </AnimatePresence>
              <span className="absolute inset-x-[6%] bottom-[6%] h-[42%] rounded-[50%/40%] bg-gradient-to-b from-[#9aa5ab] to-[#4b5559] shadow-[inset_0_6px_0_rgb(255_255_255/0.35),0_6px_10px_rgb(0_0_0/0.5)]" />
              <span className="absolute inset-x-[14%] bottom-[34%] h-[12%] rounded-[50%] bg-[#1b1f21]" />
              <AnimatePresence>
                {hits.filter((h) => h.hole === i).slice(-1).map((h) => (
                  <motion.b key={h.id} initial={{ opacity: 1, y: 0, scale: 0.8 }} animate={{ opacity: 0, y: -26, scale: 1.2 }} transition={{ duration: 0.6 }} className={`absolute inset-x-0 top-1 text-center text-base font-black ${h.good ? 'text-saffron-300' : 'text-rose-400'}`}>{h.txt}</motion.b>
                ))}
              </AnimatePresence>
            </button>
          )
        })}
      </div>
      <div className="mt-2 text-center text-[11px] font-semibold text-white/50">🪳 +10 · 🌟 +30 · 👨‍🍳 −20</div>
    </div>
  )
}
