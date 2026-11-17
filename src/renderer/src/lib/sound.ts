import orderUrl from '@/assets/sounds/new-order.mp3'
import { useOps } from '@/store/ops'

// The restaurant's alert sound: new KOTs (from the POS or a QR order) and new table requests.
let audio: HTMLAudioElement | null = null
let last = 0

function fallback() {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new AC()
    ;[740, 988].forEach((f, i) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      const t = ctx.currentTime + i * 0.12
      o.frequency.value = f
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(0.12, t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35)
      o.connect(g).connect(ctx.destination)
      o.start(t)
      o.stop(t + 0.4)
    })
    setTimeout(() => ctx.close(), 1200)
  } catch {
    /* no audio */
  }
}

/** Plays the alert once. Calls within a second of each other play one sound, so a burst of KOTs is one ding. */
export function playAlert(force = false) {
  if (!force && !useOps.getState().prefs.sound) return
  const now = Date.now()
  if (!force && now - last < 1000) return
  last = now
  try {
    audio ??= new Audio(orderUrl)
    audio.currentTime = 0
    audio.volume = 1
    void audio.play().catch(fallback)
  } catch {
    fallback()
  }
}
