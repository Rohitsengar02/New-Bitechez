import { useRef } from 'react'
import { useBus, useCanvas, useLoop, drawSprite, burst, stepParticles, sfx, buzz, rand, type GameProps, type Particle } from './kit'

// Flying Momo: tap to flap the momo through the chopstick gaps.

const S = 320
type Pipe = { x: number; gap: number; passed: boolean }

export default function Momo({ bus, onScore, onOver }: GameProps) {
  const canvas = useCanvas(S)
  const st = useRef({ y: S / 2, vy: 0, started: false, dead: false, pipes: [] as Pipe[], spawn: 0, score: 0, parts: [] as Particle[], scroll: 0, t: 0 })

  const flap = () => {
    const s = st.current
    if (s.dead) return
    s.started = true
    s.vy = -260
    sfx.tap()
    burst(s.parts, 80, s.y + 10, ['#ffffff', '#ffe6b3'], 5)
  }
  useBus(bus, (k, down) => down && (k === 'a' || k === 'up' || k === 'b') && flap())

  useLoop((dt, t) => {
    const s = st.current
    const g = canvas.current?.getContext('2d')
    if (!g) return
    s.t = t
    const speed = 120 + Math.min(80, s.score * 4)
    if (s.started && !s.dead) {
      s.vy += 720 * dt
      s.y += s.vy * dt
      s.spawn -= dt
      if (s.spawn <= 0) {
        s.spawn = 1.55
        s.pipes.push({ x: S + 30, gap: rand(90, S - 120), passed: false })
      }
    } else if (!s.started) s.y = S / 2 + Math.sin(t * 3) * 8
    if (!s.dead) s.scroll += speed * dt
    // sky
    const bg = g.createLinearGradient(0, 0, 0, S)
    bg.addColorStop(0, '#ffcf7a')
    bg.addColorStop(0.55, '#ff9a6b')
    bg.addColorStop(1, '#c2577a')
    g.fillStyle = bg
    g.fillRect(0, 0, S, S)
    g.fillStyle = 'rgba(255,255,255,0.55)'
    g.beginPath()
    g.arc(250, 70, 26, 0, 7)
    g.fill()
    // far skyline
    g.fillStyle = 'rgba(80,30,70,0.35)'
    for (let i = 0; i < 12; i++) {
      const x = ((i * 48 - s.scroll * 0.25) % (S + 48) + S + 48) % (S + 48) - 24
      const h = 40 + ((i * 37) % 60)
      g.fillRect(x, S - 30 - h, 36, h)
    }
    const gapH = 108
    for (let i = s.pipes.length - 1; i >= 0; i--) {
      const p = s.pipes[i]
      if (s.started && !s.dead) p.x -= speed * dt
      if (p.x < -40) {
        s.pipes.splice(i, 1)
        continue
      }
      for (const [y0, y1] of [[0, p.gap - gapH / 2], [p.gap + gapH / 2, S - 30]]) {
        const grd = g.createLinearGradient(p.x - 18, 0, p.x + 18, 0)
        grd.addColorStop(0, '#6b3f1f')
        grd.addColorStop(0.5, '#c98a4b')
        grd.addColorStop(1, '#6b3f1f')
        g.fillStyle = grd
        g.fillRect(p.x - 16, y0, 32, y1 - y0)
        g.fillStyle = '#e8b06a'
        g.fillRect(p.x - 20, y0 === 0 ? y1 - 10 : y0, 40, 10)
      }
      if (!p.passed && p.x < 80) {
        p.passed = true
        s.score++
        onScore(s.score)
        sfx.good()
        buzz(8)
      }
      if (!s.dead && Math.abs(p.x - 80) < 30 && (s.y - 13 < p.gap - gapH / 2 || s.y + 13 > p.gap + gapH / 2)) die()
    }
    if (!s.dead && (s.y > S - 42 || s.y < -20)) die()
    // ground
    g.fillStyle = '#3f8f4f'
    g.fillRect(0, S - 30, S, 30)
    g.fillStyle = '#58b368'
    for (let i = 0; i < 20; i++) g.fillRect(((i * 22 - s.scroll) % (S + 22) + S + 22) % (S + 22) - 11, S - 30, 11, 6)
    // momo
    g.shadowColor = 'rgba(0,0,0,0.3)'
    g.shadowBlur = 8
    drawSprite(g, '🥟', 80, s.y, 34, Math.max(-0.5, Math.min(1.1, s.vy / 500)))
    g.shadowBlur = 0
    stepParticles(g, s.parts, dt)
    g.fillStyle = '#fff'
    g.strokeStyle = 'rgba(0,0,0,0.35)'
    g.lineWidth = 5
    g.font = '900 34px system-ui'
    g.textAlign = 'center'
    g.strokeText(String(s.score), S / 2, 52)
    g.fillText(String(s.score), S / 2, 52)
    if (!s.started) {
      g.font = '800 14px system-ui'
      g.lineWidth = 4
      g.strokeText('Tap or press A to fly', S / 2, S / 2 + 56)
      g.fillText('Tap or press A to fly', S / 2, S / 2 + 56)
    }

    function die() {
      s.dead = true
      sfx.bad()
      buzz(140)
      burst(s.parts, 80, s.y, ['#fff', '#ffd23f', '#ff7a59'], 24)
      setTimeout(() => onOver(s.score), 900)
    }
  })

  return (
    <div className="h-full touch-none p-2">
      <canvas ref={canvas} onPointerDown={flap} className="aspect-square w-full cursor-pointer rounded-xl" />
    </div>
  )
}
