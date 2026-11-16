import { useRef } from 'react'
import { useBus, useCanvas, useLoop, drawSprite, burst, stepParticles, sfx, buzz, pick, rand, type GameProps, type Particle } from './kit'

// Plate Catch: slide the plate to catch falling food. Dodge the hot chillies, you have 3 hearts.

const S = 320
const GOOD = ['🍕', '🍔', '🍩', '🧁', '🍓', '🥐', '🍪', '🍦']
type Drop = { x: number; y: number; vy: number; e: string; bad: boolean; rot: number; vr: number }

export default function Catch({ bus, onScore, onOver }: GameProps) {
  const canvas = useCanvas(S)
  const st = useRef({ x: S / 2, target: S / 2, drops: [] as Drop[], spawn: 0, score: 0, lives: 3, dead: false, held: 0, parts: [] as Particle[], shake: 0, t: 0, combo: 0, pops: [] as { x: number; y: number; txt: string; life: number }[] })

  useBus(bus, (k, down) => {
    const s = st.current
    if (k === 'left') s.held = down ? -1 : s.held === -1 ? 0 : s.held
    if (k === 'right') s.held = down ? 1 : s.held === 1 ? 0 : s.held
  })

  const pointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    st.current.target = ((e.clientX - r.left) / r.width) * S
  }

  useLoop((dt, t) => {
    const s = st.current
    const g = canvas.current?.getContext('2d')
    if (!g) return
    s.t = t
    if (s.held) s.target = Math.max(30, Math.min(S - 30, s.x + s.held * 400 * dt * 2))
    s.x += (s.target - s.x) * Math.min(1, dt * 14)
    s.x = Math.max(30, Math.min(S - 30, s.x))
    const level = 1 + s.score / 300
    if (!s.dead) {
      s.spawn -= dt
      if (s.spawn <= 0) {
        s.spawn = Math.max(0.32, 0.9 - s.score / 1500)
        const bad = Math.random() < Math.min(0.32, 0.12 + s.score / 3000)
        s.drops.push({ x: rand(22, S - 22), y: -20, vy: rand(90, 140) * level, e: bad ? '🌶️' : pick(GOOD), bad, rot: 0, vr: rand(-3, 3) })
      }
    }
    // background: café counter at night
    const bg = g.createLinearGradient(0, 0, 0, S)
    bg.addColorStop(0, '#1b1440')
    bg.addColorStop(0.6, '#2a1b5c')
    bg.addColorStop(1, '#3d2470')
    g.fillStyle = bg
    g.fillRect(0, 0, S, S)
    for (let i = 0; i < 26; i++) {
      g.fillStyle = `rgba(255,255,255,${0.15 + 0.15 * Math.sin(t * 2 + i)})`
      g.fillRect((i * 97) % S, (i * 53) % (S * 0.55), 2, 2)
    }
    g.fillStyle = '#5b3a1e'
    g.fillRect(0, S - 26, S, 26)
    g.fillStyle = '#7a4f2a'
    g.fillRect(0, S - 26, S, 5)

    const shake = s.shake > 0 ? rand(-3, 3) * s.shake : 0
    s.shake = Math.max(0, s.shake - dt * 3)
    g.save()
    g.translate(shake, 0)
    for (let i = s.drops.length - 1; i >= 0; i--) {
      const d = s.drops[i]
      d.y += d.vy * dt
      d.rot += d.vr * dt
      const py = S - 52
      if (!s.dead && d.y > py - 14 && d.y < py + 12 && Math.abs(d.x - s.x) < 40) {
        s.drops.splice(i, 1)
        if (d.bad) {
          s.lives--
          s.combo = 0
          s.shake = 1
          sfx.bad()
          buzz(120)
          burst(s.parts, d.x, py, ['#ff4d4d', '#ff9a3c'], 20)
          if (s.lives <= 0) {
            s.dead = true
            setTimeout(() => onOver(s.score), 900)
          }
        } else {
          s.combo++
          const add = 10 + (s.combo >= 5 ? 5 : 0)
          s.score += add
          onScore(s.score)
          sfx.good()
          buzz(10)
          burst(s.parts, d.x, py, ['#ffd23f', '#7ff0b3', '#fff'])
          s.pops.push({ x: d.x, y: py - 20, txt: `+${add}`, life: 0.8 })
        }
        continue
      }
      if (d.y > S + 20) {
        s.drops.splice(i, 1)
        if (!d.bad) s.combo = 0
        continue
      }
      g.shadowColor = d.bad ? '#ff4d4d' : '#ffd23f'
      g.shadowBlur = d.bad ? 18 : 10
      drawSprite(g, d.e, d.x, d.y, 30, d.rot)
    }
    g.shadowBlur = 0
    // plate
    const py = S - 44
    g.fillStyle = 'rgba(0,0,0,0.35)'
    g.beginPath()
    g.ellipse(s.x, py + 14, 44, 7, 0, 0, 7)
    g.fill()
    const plate = g.createRadialGradient(s.x, py - 4, 4, s.x, py, 46)
    plate.addColorStop(0, '#ffffff')
    plate.addColorStop(0.7, '#e9eef0')
    plate.addColorStop(1, '#b9c4c8')
    g.fillStyle = plate
    g.beginPath()
    g.ellipse(s.x, py, 42, 11, 0, 0, 7)
    g.fill()
    g.strokeStyle = '#0fb866'
    g.lineWidth = 2
    g.beginPath()
    g.ellipse(s.x, py, 32, 7, 0, 0, 7)
    g.stroke()
    g.restore()
    stepParticles(g, s.parts, dt)
    for (let i = s.pops.length - 1; i >= 0; i--) {
      const p = s.pops[i]
      p.life -= dt
      p.y -= 40 * dt
      if (p.life <= 0) {
        s.pops.splice(i, 1)
        continue
      }
      g.globalAlpha = Math.min(1, p.life * 2)
      g.fillStyle = '#ffd23f'
      g.font = '800 15px system-ui'
      g.textAlign = 'center'
      g.fillText(p.txt, p.x, p.y)
      g.globalAlpha = 1
    }
    // hearts + combo
    g.font = '16px system-ui'
    g.textAlign = 'left'
    for (let i = 0; i < 3; i++) drawSprite(g, i < s.lives ? '❤️' : '🖤', 16 + i * 22, 18, 16)
    if (s.combo >= 5) {
      g.fillStyle = '#ffd23f'
      g.font = '800 12px system-ui'
      g.textAlign = 'right'
      g.fillText(`COMBO ×${s.combo}`, S - 10, 22)
    }
  })

  return (
    <div className="h-full touch-none p-2">
      <canvas ref={canvas} onPointerMove={pointer} onPointerDown={pointer} className="aspect-square w-full rounded-xl" />
    </div>
  )
}
