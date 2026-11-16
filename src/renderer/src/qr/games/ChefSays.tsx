import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { beep, buzz, sfx, useBus, type GameProps, type Key } from './kit'

// Chef Says: watch the chef's order of dishes, then tap them back. One more dish every round.

const PADS = [
  { icon: '🍅', color: '#ff5d5d', glow: '#ff9a9a', tone: 330, key: 'up' as Key },
  { icon: '🥬', color: '#21c26f', glow: '#7ff0b3', tone: 392, key: 'right' as Key },
  { icon: '🧀', color: '#ffb02e', glow: '#ffe08a', tone: 494, key: 'down' as Key },
  { icon: '🫐', color: '#5b7cff', glow: '#a7b8ff', tone: 587, key: 'left' as Key }
]

export default function ChefSays({ bus, onScore, onOver }: GameProps) {
  const [seq, setSeq] = useState<number[]>([])
  const [lit, setLit] = useState<number | null>(null)
  const [turn, setTurn] = useState<'watch' | 'play' | 'over'>('watch')
  const [step, setStep] = useState(0)
  const timers = useRef<number[]>([])
  const rounds = Math.max(0, seq.length - 1)
  useEffect(() => onScore(rounds), [rounds, onScore])

  const flash = (i: number, ms = 360) => {
    setLit(i)
    beep(PADS[i].tone, ms * 0.8, 'triangle', 0.06)
    timers.current.push(window.setTimeout(() => setLit(null), ms))
  }

  const play = (s: number[]) => {
    setTurn('watch')
    const gap = Math.max(260, 620 - s.length * 25)
    s.forEach((p, k) => timers.current.push(window.setTimeout(() => flash(p, gap * 0.7), 700 + k * gap)))
    timers.current.push(window.setTimeout(() => (setTurn('play'), setStep(0)), 700 + s.length * gap))
  }

  useEffect(() => {
    const s = [Math.floor(Math.random() * 4)]
    setSeq(s)
    play(s)
    return () => timers.current.forEach(clearTimeout)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const press = (i: number) => {
    if (turn !== 'play') return
    flash(i, 220)
    buzz(10)
    if (seq[step] !== i) {
      setTurn('over')
      sfx.bad()
      buzz(120)
      setTimeout(() => onOver(rounds), 800)
      return
    }
    if (step + 1 === seq.length) {
      const next = [...seq, Math.floor(Math.random() * 4)]
      setSeq(next)
      setTimeout(() => sfx.good(), 200)
      play(next)
    } else setStep(step + 1)
  }

  useBus(bus, (k, down) => {
    if (!down) return
    const i = PADS.findIndex((p) => p.key === k)
    if (i >= 0) press(i)
  })

  return (
    <div className="flex h-full flex-col items-center justify-center p-3 select-none">
      <div className="mb-3 text-center">
        <div className="text-[11px] font-bold tracking-wider text-white/60 uppercase">Round {seq.length}</div>
        <div className="text-sm font-extrabold text-white">{turn === 'watch' ? 'Watch the chef…' : turn === 'play' ? `Your turn · ${step}/${seq.length}` : 'Oops, wrong dish!'}</div>
      </div>
      <div className="relative grid aspect-square w-[86%] grid-cols-2 gap-3 rounded-full p-3" style={{ background: 'radial-gradient(circle, rgb(255 255 255/0.08), rgb(0 0 0/0.35))' }}>
        {PADS.map((p, i) => (
          <motion.button
            key={i}
            onPointerDown={() => press(i)}
            animate={{ scale: lit === i ? 0.94 : 1, filter: lit === i ? 'brightness(1.35)' : 'brightness(0.8)' }}
            transition={{ duration: 0.12 }}
            className={['rounded-tl-full', 'rounded-tr-full', 'rounded-br-full', 'rounded-bl-full'][i] + ' relative grid place-items-center'}
            style={{ order: [0, 1, 3, 2][i], background: `radial-gradient(circle at 50% 40%, ${p.glow}, ${p.color})`, boxShadow: lit === i ? `0 0 34px ${p.glow}, inset 0 -6px 0 rgb(0 0 0/0.2)` : 'inset 0 -6px 0 rgb(0 0 0/0.25)' }}
            aria-label={`Pad ${i + 1}`}
          >
            <span className="text-[clamp(28px,10vw,44px)]">{p.icon}</span>
          </motion.button>
        ))}
        <div className="pointer-events-none absolute top-1/2 left-1/2 grid size-[30%] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-ink-900 text-2xl shadow-[0_0_0_6px_rgb(255_255_255/0.08)]">👨‍🍳</div>
      </div>
    </div>
  )
}
