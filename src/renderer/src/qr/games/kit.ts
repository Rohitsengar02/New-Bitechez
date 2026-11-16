import { useEffect, useRef } from 'react'

// Shared bits for the Game Zone games: console buttons, canvas setup, game loop, sound and haptics.

export type Key = 'up' | 'down' | 'left' | 'right' | 'a' | 'b'

/** The console's D-pad and buttons, plus the keyboard and swipes, as one stream of key presses. */
export class Bus {
  private fns = new Set<(k: Key, down: boolean) => void>()
  on(fn: (k: Key, down: boolean) => void) {
    this.fns.add(fn)
    return () => void this.fns.delete(fn)
  }
  emit(k: Key, down = true) {
    for (const f of this.fns) f(k, down)
  }
}

export type GameProps = {
  bus: Bus
  /** Live score while playing. */
  onScore: (score: number) => void
  /** The game ended by itself (lost, solved or time up). */
  onOver: (score: number) => void
}

export type GameInfo = { id: string; name: string; tag: string; kind: 'Puzzle' | 'Arcade' | 'Reflex' | 'Memory'; how: string; from: string; to: string; icon: string }

export function useBus(bus: Bus, fn: (k: Key, down: boolean) => void) {
  const ref = useRef(fn)
  ref.current = fn
  useEffect(() => bus.on((k, d) => ref.current(k, d)), [bus])
}

/** Swipes on an element become D-pad presses. */
export function useSwipe(el: React.RefObject<HTMLElement | null>, bus: Bus) {
  useEffect(() => {
    const n = el.current
    if (!n) return
    let x = 0
    let y = 0
    const s = (e: TouchEvent) => ((x = e.touches[0].clientX), (y = e.touches[0].clientY))
    const end = (e: TouchEvent) => {
      const dx = e.changedTouches[0].clientX - x
      const dy = e.changedTouches[0].clientY - y
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return
      bus.emit(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up')
    }
    n.addEventListener('touchstart', s, { passive: true })
    n.addEventListener('touchend', end, { passive: true })
    return () => (n.removeEventListener('touchstart', s), n.removeEventListener('touchend', end))
  }, [el, bus])
}

/** A crisp canvas at the device's pixel ratio. Draw in CSS pixels. */
export function useCanvas(size: number) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    const r = Math.min(3, window.devicePixelRatio || 1)
    c.width = size * r
    c.height = size * r
    c.getContext('2d')!.setTransform(r, 0, 0, r, 0, 0)
  }, [size])
  return ref
}

/** requestAnimationFrame loop with the time step in seconds (capped so a background tab never jumps). */
export function useLoop(fn: (dt: number, t: number) => void, on = true) {
  const ref = useRef(fn)
  ref.current = fn
  useEffect(() => {
    if (!on) return
    let id = 0
    let last = performance.now()
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      ref.current(dt, now / 1000)
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [on])
}

export const rand = (a: number, b: number) => a + Math.random() * (b - a)
export const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)]
export const shuffle = <T,>(a: T[]) => {
  const r = [...a]
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[r[i], r[j]] = [r[j], r[i]]
  }
  return r
}

export const FOOD = ['🍕', '🍔', '🍟', '🌮', '🍩', '🧁', '🍦', '🥐', '🍜', '🍣', '🥟', '🍪', '🍰', '🥤', '☕', '🍓'] as const

let ctx: AudioContext | null = null
let muted = (() => {
  try {
    return localStorage.getItem('bc-gz-mute') === '1'
  } catch {
    return false
  }
})()
export const isMuted = () => muted
export function setMuted(v: boolean) {
  muted = v
  try {
    localStorage.setItem('bc-gz-mute', v ? '1' : '0')
  } catch {
    /* ignore */
  }
}

/** A short arcade blip. */
export function beep(freq = 660, ms = 70, type: OscillatorType = 'square', vol = 0.04) {
  if (muted) return
  try {
    ctx ??= new AudioContext()
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = type
    o.frequency.value = freq
    g.gain.setValueAtTime(vol, ctx.currentTime)
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + ms / 1000)
    o.connect(g).connect(ctx.destination)
    o.start()
    o.stop(ctx.currentTime + ms / 1000)
  } catch {
    /* no audio */
  }
}
export const sfx = {
  tap: () => beep(520, 40, 'triangle'),
  good: () => (beep(660, 60), setTimeout(() => beep(990, 80), 60)),
  bad: () => beep(140, 180, 'sawtooth', 0.05),
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 110, 'square'), i * 90))
}
export const buzz = (ms = 15) => {
  try {
    navigator.vibrate?.(ms)
  } catch {
    /* ignore */
  }
}

/** Emoji drawn once to an offscreen canvas, so canvas games stay fast. */
const sprites = new Map<string, HTMLCanvasElement>()
export function sprite(emoji: string, px: number) {
  const k = `${emoji}@${px}`
  let c = sprites.get(k)
  if (c) return c
  c = document.createElement('canvas')
  const r = Math.min(3, window.devicePixelRatio || 1)
  c.width = c.height = Math.ceil(px * 1.3 * r)
  const g = c.getContext('2d')!
  g.scale(r, r)
  g.font = `${px}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(emoji, (px * 1.3) / 2, (px * 1.3) / 2 + px * 0.06)
  sprites.set(k, c)
  return c
}
export function drawSprite(g: CanvasRenderingContext2D, emoji: string, x: number, y: number, px: number, rot = 0) {
  const s = sprite(emoji, px)
  const w = px * 1.3
  g.save()
  g.translate(x, y)
  if (rot) g.rotate(rot)
  g.drawImage(s, -w / 2, -w / 2, w, w)
  g.restore()
}

/** Little bursts of sparkles for hits and catches. */
export type Particle = { x: number; y: number; vx: number; vy: number; life: number; c: string; r: number }
export function burst(list: Particle[], x: number, y: number, colors: string[], n = 14) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2
    const v = rand(60, 220)
    list.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.4, 0.8), c: pick(colors), r: rand(1.5, 3.5) })
  }
}
export function stepParticles(g: CanvasRenderingContext2D, list: Particle[], dt: number) {
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i]
    p.life -= dt
    if (p.life <= 0) {
      list.splice(i, 1)
      continue
    }
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.vy += 300 * dt
    g.globalAlpha = Math.min(1, p.life * 2)
    g.fillStyle = p.c
    g.beginPath()
    g.arc(p.x, p.y, p.r, 0, Math.PI * 2)
    g.fill()
  }
  g.globalAlpha = 1
}
