import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { Volume2, VolumeX } from 'lucide-react'
import { buzz, isMuted, setMuted, type Bus, type Key } from './kit'

// The handheld console every game runs inside: screen with a glass bezel, D-pad, A and B buttons.

function Pad({ bus, k, className, children }: { bus: Bus; k: Key; className?: string; children?: React.ReactNode }) {
  const [on, setOn] = useState(false)
  const down = (e: React.PointerEvent) => {
    e.preventDefault()
    ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
    setOn(true)
    buzz(6)
    bus.emit(k, true)
  }
  const up = () => {
    if (!on) return
    setOn(false)
    bus.emit(k, false)
  }
  return (
    <button onPointerDown={down} onPointerUp={up} onPointerCancel={up} onPointerLeave={up} onContextMenu={(e) => e.preventDefault()} aria-label={k} className={`${className ?? ''} touch-none transition-transform select-none ${on ? 'translate-y-[2px] brightness-90' : ''}`}>
      {children}
    </button>
  )
}

export function Console({ bus, title, score, accent, children, hint }: { bus: Bus; title: string; score: number; accent: [string, string]; children: React.ReactNode; hint: string }) {
  const [mute, setMute] = useState(isMuted())
  useEffect(() => {
    const m: Record<string, Key> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', ' ': 'a', Enter: 'a', z: 'a', x: 'b' }
    const d = (e: KeyboardEvent) => m[e.key] && !e.repeat && (e.preventDefault(), bus.emit(m[e.key], true))
    const u = (e: KeyboardEvent) => m[e.key] && bus.emit(m[e.key], false)
    window.addEventListener('keydown', d)
    window.addEventListener('keyup', u)
    return () => (window.removeEventListener('keydown', d), window.removeEventListener('keyup', u))
  }, [bus])

  return (
    <motion.div initial={{ y: 40, opacity: 0, rotateX: 18 }} animate={{ y: 0, opacity: 1, rotateX: 0 }} transition={{ type: 'spring', stiffness: 160, damping: 20 }} className="mx-auto w-full max-w-[400px] [perspective:1200px]">
      <div className="relative rounded-[34px] p-3.5 pb-5 shadow-[0_30px_60px_-20px_rgb(0_0_0/0.8),inset_0_2px_0_rgb(255_255_255/0.25),inset_0_-8px_0_rgb(0_0_0/0.35)]" style={{ background: `linear-gradient(160deg, ${accent[0]}, ${accent[1]})` }}>
        <div className="pointer-events-none absolute inset-0 rounded-[34px] bg-[radial-gradient(circle_at_20%_0%,rgb(255_255_255/0.25),transparent_45%)]" />
        {/* screen */}
        <div className="relative rounded-[22px] bg-[#0b0f0e] p-2.5 shadow-[inset_0_4px_12px_rgb(0_0_0/0.9)]">
          <div className="mb-1.5 flex items-center justify-between px-1 text-[10px] font-extrabold tracking-[0.18em] text-white/50 uppercase">
            <span className="flex items-center gap-1.5"><span className="size-1.5 animate-pulse rounded-full bg-brand-400 shadow-[0_0_8px_#31d17f]" />{title}</span>
            <span className="tabular-nums text-saffron-300">{String(score).padStart(5, '0')}</span>
          </div>
          <div className="relative aspect-square overflow-hidden rounded-[14px] bg-gradient-to-b from-[#132b22] to-[#0a1712]">
            {children}
            <div className="pointer-events-none absolute inset-0 rounded-[14px] bg-[linear-gradient(115deg,rgb(255_255_255/0.08)_0%,transparent_35%)]" />
          </div>
        </div>
        <div className="mt-2 flex items-center justify-between px-2">
          <span className="text-[11px] font-black tracking-[0.2em] text-white/70 italic">BiteChez<span className="text-saffron-300">·</span>GAME</span>
          <button onClick={() => (setMuted(!mute), setMute(!mute))} className="grid size-7 place-items-center rounded-full bg-black/20 text-white/70" aria-label={mute ? 'Sound on' : 'Sound off'}>{mute ? <VolumeX size={14} /> : <Volume2 size={14} />}</button>
        </div>
        {/* controls */}
        <div className="mt-3 flex items-center justify-between px-2">
          <div className="relative size-[118px]">
            <div className="absolute inset-0 m-auto size-[38px] rounded-md bg-[#1d2321]" />
            <Pad bus={bus} k="up" className="absolute top-0 left-1/2 h-[42px] w-[38px] -translate-x-1/2 rounded-t-lg bg-[#1d2321] shadow-[inset_0_-3px_0_rgb(0_0_0/0.5),inset_0_2px_0_rgb(255_255_255/0.08)]"><span className="mx-auto block size-0 border-x-[6px] border-b-[8px] border-x-transparent border-b-white/40" /></Pad>
            <Pad bus={bus} k="down" className="absolute bottom-0 left-1/2 h-[42px] w-[38px] -translate-x-1/2 rounded-b-lg bg-[#1d2321] shadow-[inset_0_-3px_0_rgb(0_0_0/0.5)]"><span className="mx-auto block size-0 border-x-[6px] border-t-[8px] border-x-transparent border-t-white/40" /></Pad>
            <Pad bus={bus} k="left" className="absolute top-1/2 left-0 h-[38px] w-[42px] -translate-y-1/2 rounded-l-lg bg-[#1d2321] shadow-[inset_0_-3px_0_rgb(0_0_0/0.5)]"><span className="mx-auto block size-0 border-y-[6px] border-r-[8px] border-y-transparent border-r-white/40" /></Pad>
            <Pad bus={bus} k="right" className="absolute top-1/2 right-0 h-[38px] w-[42px] -translate-y-1/2 rounded-r-lg bg-[#1d2321] shadow-[inset_0_-3px_0_rgb(0_0_0/0.5)]"><span className="mx-auto block size-0 border-y-[6px] border-l-[8px] border-y-transparent border-l-white/40" /></Pad>
          </div>
          <div className="text-center text-[10px] leading-tight font-semibold text-white/55 max-[360px]:hidden">{hint}</div>
          <div className="relative h-[100px] w-[118px] -rotate-[22deg]">
            <Pad bus={bus} k="b" className="absolute bottom-1 left-0 grid size-[50px] place-items-center rounded-full bg-gradient-to-b from-brand-300 to-brand-600 text-lg font-black text-white shadow-[0_5px_0_#065f3a,0_8px_14px_rgb(0_0_0/0.4)]">B</Pad>
            <Pad bus={bus} k="a" className="absolute top-1 right-0 grid size-[54px] place-items-center rounded-full bg-gradient-to-b from-saffron-300 to-saffron-500 text-lg font-black text-ink-900 shadow-[0_5px_0_#a35f00,0_8px_14px_rgb(0_0_0/0.4)]">A</Pad>
          </div>
        </div>
      </div>
    </motion.div>
  )
}
