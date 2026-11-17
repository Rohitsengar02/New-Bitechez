import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { cn } from '@/lib/format'

// The dashboard's top-right card: greeting, live clock and a slow, quiet scene that follows the
// time of day (morning sun, afternoon, evening glow, night sky) with a cup of chai steaming.

type Phase = 'morning' | 'afternoon' | 'evening' | 'night'
const phaseOf = (h: number): Phase => (h >= 5 && h < 12 ? 'morning' : h >= 12 && h < 17 ? 'afternoon' : h >= 17 && h < 20 ? 'evening' : 'night')

const SKY: Record<Phase, { bg: string; text: string; sub: string; blobA: string; blobB: string; hillA: string; hillB: string; orb: string; glow: string; chip: string }> = {
  morning: { bg: 'from-[#f2fdf6] via-[#fffaf0] to-[#fff1d6]', text: 'text-ink-900', sub: 'text-ink-500', blobA: 'bg-saffron-100', blobB: 'bg-brand-100', hillA: '#bff3d6', hillB: '#8fe6b8', orb: '#ffc65c', glow: 'rgba(255,190,80,0.45)', chip: 'bg-white/70 text-ink-700 ring-black/5' },
  afternoon: { bg: 'from-[#ecfdf3] via-[#f6fffa] to-[#e3f8ff]', text: 'text-ink-900', sub: 'text-ink-500', blobA: 'bg-brand-100', blobB: 'bg-[#d8f1ff]', hillA: '#b8f0d1', hillB: '#6ce6a5', orb: '#ffd36e', glow: 'rgba(255,205,90,0.4)', chip: 'bg-white/70 text-ink-700 ring-black/5' },
  evening: { bg: 'from-[#fff3df] via-[#ffe6c4] to-[#fcd2b0]', text: 'text-ink-900', sub: 'text-ink-600', blobA: 'bg-saffron-100', blobB: 'bg-[#ffd9c2]', hillA: '#f7c99a', hillB: '#0b5e39', orb: '#ff9f43', glow: 'rgba(255,140,60,0.45)', chip: 'bg-white/60 text-ink-800 ring-black/5' },
  night: { bg: 'from-[#0b3b26] via-[#0b4d31] to-[#123f30]', text: 'text-white', sub: 'text-brand-200/80', blobA: 'bg-brand-500/25', blobB: 'bg-[#1c6b8a]/30', hillA: '#0e5a39', hillB: '#083321', orb: '#f3f6e6', glow: 'rgba(230,245,220,0.35)', chip: 'bg-white/10 text-brand-50 ring-white/10' }
}
const HELLO: Record<Phase, string> = { morning: 'Good morning', afternoon: 'Good afternoon', evening: 'Good evening', night: 'Good night' }

export function CalmCard({ name, kots, className }: { name?: string; kots: number; className?: string }) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15000)
    return () => clearInterval(t)
  }, [])
  const phase = phaseOf(now.getHours())
  const s = SKY[phase]
  const first = name?.split(' ')[0]
  const time = now.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })
  const [hm, ap] = time.split(/\s/)
  const busy = kots >= 8 ? 'Busy kitchen' : kots > 0 ? 'Kitchen flowing' : 'Kitchen calm'

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className={cn('card relative isolate overflow-hidden bg-gradient-to-br p-4', s.bg, className)}
      aria-label={`${HELLO[phase]}. ${time}.`}
    >
      {/* soft drifting light */}
      <span aria-hidden className={cn('calm-blob-a pointer-events-none absolute -top-10 -left-8 -z-10 size-40 rounded-full blur-2xl', s.blobA)} />
      <span aria-hidden className={cn('calm-blob-b pointer-events-none absolute -right-10 -bottom-12 -z-10 size-44 rounded-full blur-2xl', s.blobB)} />

      <svg aria-hidden className="pointer-events-none absolute inset-0 -z-10 h-full w-full" viewBox="0 0 400 200" preserveAspectRatio="xMidYMax slice">
        <defs>
          <radialGradient id="calm-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={s.glow} />
            <stop offset="100%" stopColor="rgba(255,255,255,0)" />
          </radialGradient>
        </defs>
        {/* stars at night */}
        {phase === 'night' &&
          [[40, 30], [90, 18], [150, 42], [215, 22], [262, 50], [300, 16], [350, 36], [120, 70], [380, 74], [190, 62]].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={i % 3 ? 1.1 : 1.6} fill="#fff" className="calm-twinkle" style={{ animationDelay: `${(i * 0.7) % 4}s` }} />
          ))}
        {/* sun or moon, slowly floating */}
        <g className="calm-float">
          <circle cx="318" cy="58" r="46" fill="url(#calm-glow)" className="calm-pulse" />
          <circle cx="318" cy="58" r="17" fill={s.orb} />
          {phase === 'night' && <circle cx="326" cy="52" r="15" fill="#0b4d31" />}
        </g>
        {/* drifting clouds in the day */}
        {phase !== 'night' && (
          <g fill="#fff" opacity="0.75" className="calm-cloud">
            <ellipse cx="120" cy="40" rx="26" ry="8" />
            <ellipse cx="136" cy="34" rx="16" ry="9" />
            <ellipse cx="250" cy="70" rx="20" ry="6" opacity="0.7" />
          </g>
        )}
        {/* two layers of rolling hills, swaying slowly */}
        <g className="calm-wave-slow">
          <path d="M-200 160 C -140 130, -60 130, 0 152 S 140 175, 200 150 S 340 128, 400 152 S 540 175, 600 150 V 220 H -200 Z" fill={s.hillA} opacity="0.85" />
        </g>
        <g className="calm-wave">
          <path d="M-200 178 C -130 158, -70 166, 0 176 S 130 190, 200 174 S 330 160, 400 176 S 530 190, 600 174 V 220 H -200 Z" fill={s.hillB} opacity="0.9" />
        </g>
        {/* chai cup with rising steam */}
        <g transform="translate(330 128)">
          <path className="calm-steam" d="M8 0 C 2 -8, 14 -14, 8 -24 S 12 -38, 8 -44" fill="none" stroke={phase === 'night' ? '#e7f7ee' : '#ffffff'} strokeWidth="2.6" strokeLinecap="round" />
          <path className="calm-steam" style={{ animationDelay: '1.3s' }} d="M18 0 C 12 -9, 24 -15, 18 -25 S 22 -38, 18 -46" fill="none" stroke={phase === 'night' ? '#e7f7ee' : '#ffffff'} strokeWidth="2.6" strokeLinecap="round" />
          <path className="calm-steam" style={{ animationDelay: '2.6s' }} d="M28 0 C 22 -8, 34 -14, 28 -24 S 32 -36, 28 -42" fill="none" stroke={phase === 'night' ? '#e7f7ee' : '#ffffff'} strokeWidth="2.6" strokeLinecap="round" />
          <ellipse cx="18" cy="40" rx="27" ry="5" fill="rgba(0,0,0,0.12)" />
          <path d="M-2 4 H 38 L 33 36 C 32 40, 4 40, 3 36 Z" fill="#c8693a" />
          <path d="M-2 4 H 38 L 37 10 H -1 Z" fill="#a9532a" />
          <ellipse cx="18" cy="4" rx="20" ry="4" fill="#d9a066" />
          <path d="M4 18 H 32" stroke="#e48b55" strokeWidth="2" opacity="0.7" />
        </g>
      </svg>

      <div className={cn('relative flex h-full min-h-24 flex-col', s.text)}>
        <div className="text-[15px] font-bold">{HELLO[phase]}{first ? `, ${first}` : ''}</div>
        <div className="mt-0.5 flex items-baseline gap-1">
          <span className="text-[30px] leading-none font-extrabold tracking-tight tabular">{hm}</span>
          <span className={cn('text-xs font-bold uppercase', s.sub)}>{ap}</span>
        </div>
        <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-2">
          <span className={cn('rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 backdrop-blur', s.chip)}>{now.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
          <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 backdrop-blur', s.chip)}>
            <span className={cn('size-1.5 rounded-full', kots >= 8 ? 'bg-saffron-500' : 'bg-brand-500', 'calm-breathe')} />
            {busy}{kots > 0 ? ` · ${kots} KOT${kots === 1 ? '' : 's'}` : ''}
          </span>
        </div>
      </div>
    </motion.div>
  )
}
