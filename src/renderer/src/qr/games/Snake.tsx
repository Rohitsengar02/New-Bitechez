import { useEffect, useRef } from 'react'
import { useBus, useCanvas, useLoop, useSwipe, drawSprite, burst, stepParticles, sfx, buzz, pick, type GameProps, type Particle } from './kit'

// Noodle Snake: steer the glowing noodle to eat dishes. It gets faster with every bite.

const S = 320
const N = 16
const C = S / N
type P = { x: number; y: number }
const DISHES = ['🍕', '🍔', '🍩', '🌮', '🍣', '🥟', '🍓', '🧁']

export default function Snake({ bus, onScore, onOver }: GameProps) {
  const canvas = useCanvas(S)
  const box = useRef<HTMLDivElement>(null)
  useSwipe(box, bus)
  const st = useRef({ body: [{ x: 8, y: 8 }, { x: 7, y: 8 }, { x: 6, y: 8 }] as P[], dir: { x: 1, y: 0 }, queue: [] as P[], food: { x: 12, y: 8 } as P, dish: '🍕', acc: 0, speed: 7, score: 0, dead: false, parts: [] as Particle[], t: 0, flash: 0 })

  const place = () => {
    const s = st.current
    let f: P
    do f = { x: Math.floor(Math.random() * N), y: Math.floor(Math.random() * N) }
    while (s.body.some((b) => b.x === f.x && b.y === f.y))
    s.food = f
    s.dish = pick(DISHES)
  }
  useEffect(place, [])

  useBus(bus, (k, down) => {
    if (!down) return
    const d = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } }[k as 'up']
    if (!d) return
    const s = st.current
    const last = s.queue[s.queue.length - 1] ?? s.dir
    if (last.x + d.x === 0 && last.y + d.y === 0) return
    if (s.queue.length < 3) s.queue.push(d)
  })

  useLoop((dt, t) => {
    const s = st.current
    const g = canvas.current?.getContext('2d')
    if (!g) return
    s.t = t
    if (!s.dead) {
      s.acc += dt
      const stepT = 1 / s.speed
      while (s.acc >= stepT) {
        s.acc -= stepT
        if (s.queue.length) s.dir = s.queue.shift()!
        const h = { x: s.body[0].x + s.dir.x, y: s.body[0].y + s.dir.y }
        if (h.x < 0 || h.y < 0 || h.x >= N || h.y >= N || s.body.some((b) => b.x === h.x && b.y === h.y)) {
          s.dead = true
          s.flash = 1
          sfx.bad()
          buzz(150)
          setTimeout(() => onOver(s.score), 900)
          break
        }
        s.body.unshift(h)
        if (h.x === s.food.x && h.y === s.food.y) {
          s.score += 10
          s.speed = Math.min(15, s.speed + 0.35)
          burst(s.parts, h.x * C + C / 2, h.y * C + C / 2, ['#ffd23f', '#31d17f', '#fff'])
          sfx.good()
          buzz(15)
          onScore(s.score)
          place()
        } else s.body.pop()
      }
    }
    // board
    const bg = g.createLinearGradient(0, 0, S, S)
    bg.addColorStop(0, '#0b2a1f')
    bg.addColorStop(1, '#071a14')
    g.fillStyle = bg
    g.fillRect(0, 0, S, S)
    g.fillStyle = 'rgba(255,255,255,0.035)'
    for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) if ((x + y) % 2) g.fillRect(x * C, y * C, C, C)
    // food with a pulse
    const pulse = 1 + Math.sin(t * 6) * 0.08
    g.shadowColor = '#ffd23f'
    g.shadowBlur = 16
    drawSprite(g, s.dish, s.food.x * C + C / 2, s.food.y * C + C / 2, C * 0.9 * pulse)
    // noodle
    g.shadowColor = '#31d17f'
    g.shadowBlur = 14
    g.lineCap = 'round'
    g.lineJoin = 'round'
    for (let pass = 0; pass < 2; pass++) {
      g.strokeStyle = pass ? '#7ff0b3' : '#0fb866'
      g.lineWidth = pass ? C * 0.32 : C * 0.78
      g.beginPath()
      s.body.forEach((b, i) => (i ? g.lineTo(b.x * C + C / 2, b.y * C + C / 2) : g.moveTo(b.x * C + C / 2, b.y * C + C / 2)))
      g.stroke()
    }
    g.shadowBlur = 0
    // eyes
    const h = s.body[0]
    const ex = h.x * C + C / 2
    const ey = h.y * C + C / 2
    for (const side of [-1, 1]) {
      const ox = s.dir.y * side * C * 0.2 + s.dir.x * C * 0.12
      const oy = s.dir.x * side * C * 0.2 + s.dir.y * C * 0.12
      g.fillStyle = '#fff'
      g.beginPath()
      g.arc(ex + ox, ey + oy, C * 0.14, 0, 7)
      g.fill()
      g.fillStyle = '#0b2a1f'
      g.beginPath()
      g.arc(ex + ox + s.dir.x * 1.5, ey + oy + s.dir.y * 1.5, C * 0.07, 0, 7)
      g.fill()
    }
    stepParticles(g, s.parts, dt)
    if (s.flash > 0) {
      g.fillStyle = `rgba(255,80,80,${s.flash * 0.35})`
      g.fillRect(0, 0, S, S)
      s.flash = Math.max(0, s.flash - dt * 1.5)
    }
  })

  return (
    <div ref={box} className="h-full touch-none p-2">
      <canvas ref={canvas} className="aspect-square w-full rounded-xl" style={{ imageRendering: 'auto' }} />
    </div>
  )
}
