import { useEffect, useLayoutEffect, useRef } from 'react'
import gsap from 'gsap'
import { ChefHat, Check, QrCode, Store, Smartphone, Banknote, CreditCard, Globe, Wifi, Send, Printer, BellRing, TrendingUp } from 'lucide-react'
import { cn } from '@/lib/format'

// Small animated product scenes for the landing page. Every scene is plain markup driven by a GSAP
// timeline that loops while the scene is on screen and pauses when it is not.

const reduce = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

type Q = (s: string) => Element[]

function useLoop(build: (q: Q, tl: gsap.core.Timeline) => void, active: boolean, opts: { repeatDelay?: number } = {}) {
  const ref = useRef<HTMLDivElement>(null)
  const tl = useRef<gsap.core.Timeline | null>(null)
  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      const t = gsap.timeline({ paused: true, repeat: -1, repeatDelay: opts.repeatDelay ?? 1.4 })
      build(gsap.utils.selector(ref) as unknown as Q, t)
      tl.current = t
      if (reduce()) t.progress(0.8).pause()
    }, ref)
    return () => ctx.revert()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (reduce()) return
    if (active) tl.current?.play()
    else tl.current?.pause()
  }, [active])
  return ref
}

/** Counts a number shown in an element from one value to another inside a timeline. */
function countTo(tl: gsap.core.Timeline, el: Element | undefined, from: number, to: number, at: number | string, d = 0.5) {
  if (!el) return
  const o = { v: from }
  tl.to(o, { v: to, duration: d, ease: 'power2.out', onUpdate: () => void (el.textContent = `₹${Math.round(o.v).toLocaleString('en-IN')}`) }, at)
}

export const food = [
  { name: 'Paneer Tikka', price: 280, emoji: '🍢', hue: 28 },
  { name: 'Butter Chicken', price: 390, emoji: '🍗', hue: 14 },
  { name: 'Dal Makhani', price: 290, emoji: '🫘', hue: 8 },
  { name: 'Butter Naan', price: 60, emoji: '🫓', hue: 38 },
  { name: 'Mango Lassi', price: 140, emoji: '🥭', hue: 45 },
  { name: 'Gulab Jamun', price: 120, emoji: '🍮', hue: 20 }
]
const tint = (h: number) => ({ background: `radial-gradient(circle at 50% 60%, hsl(${h} 95% 90%), hsl(${h} 80% 96%))` })

function Frame({ children, className, bar = true, title }: { children: React.ReactNode; className?: string; bar?: boolean; title?: string }) {
  return (
    <div className={cn('relative overflow-hidden rounded-[22px] bg-white shadow-[0_40px_80px_-30px_rgb(11_77_49/0.45)] ring-1 ring-ink-900/10', className)}>
      {bar && (
        <div className="flex items-center gap-1.5 border-b border-ink-100 bg-ink-50/80 px-3 py-2">
          <span className="size-2 rounded-full bg-ink-300" /><span className="size-2 rounded-full bg-ink-200" /><span className="size-2 rounded-full bg-ink-200" />
          {title && <span className="ml-2 truncate text-[10px] font-semibold text-ink-400">{title}</span>}
        </div>
      )}
      {children}
    </div>
  )
}

// ---------------------------------------------------------------- 1. take the order

export function OrderDemo({ active }: { active: boolean }) {
  const picks = [0, 3, 3, 4]
  const ref = useLoop((q, tl) => {
    const tiles = q('.tile'), rings = q('.ring'), lines = q('.ln'), tot = q('.tot')[0]
    tl.set(lines, { opacity: 0, x: 18 }).set(q('.q2'), { textContent: '×1' }).set(q('.p2'), { textContent: '₹60' }).set(q('.kot'), { scale: 1, backgroundColor: '#0fb866' }).set(q('.toast'), { y: 30, opacity: 0 }).set(tot, { textContent: '₹0' })
    let sum = 0
    const lineOf = [0, 1, 1, 2]
    picks.forEach((p, i) => {
      const at = 0.4 + i * 0.75
      tl.fromTo(rings[p], { scale: 0.3, opacity: 0.9 }, { scale: 1.6, opacity: 0, duration: 0.6, ease: 'power2.out' }, at)
      tl.to(tiles[p], { scale: 0.92, duration: 0.12, yoyo: true, repeat: 1, ease: 'power1.inOut' }, at)
      if (i === 2) tl.set(q('.q2'), { textContent: '×2' }, at + 0.15).set(q('.p2'), { textContent: '₹120' }, at + 0.15).fromTo(lines[1], { backgroundColor: '#d1fae0' }, { backgroundColor: 'rgba(255,255,255,0)', duration: 0.6 }, at + 0.15)
      else tl.to(lines[lineOf[i]], { opacity: 1, x: 0, duration: 0.4, ease: 'back.out(2)' }, at + 0.1)
      const before = sum
      sum += food[p].price
      countTo(tl, tot, before, sum, at + 0.1, 0.45)
    })
    tl.to(q('.kot'), { scale: 1.06, duration: 0.18, yoyo: true, repeat: 3 }, 3.7)
      .to(q('.kot'), { backgroundColor: '#0b4d31', duration: 0.2 }, 4.2)
      .to(q('.toast'), { y: 0, opacity: 1, duration: 0.45, ease: 'back.out(1.8)' }, 4.25)
      .to(q('.toast'), { y: 30, opacity: 0, duration: 0.35 }, 6)
      .to(lines, { opacity: 0, x: -10, duration: 0.3, stagger: 0.05 }, 6.1)
  }, active)
  return (
    <div ref={ref} className="relative mx-auto w-full max-w-[520px]">
      <Frame title="BiteChez POS · Table T4">
        <div className="grid grid-cols-[1fr_44%]">
          <div className="grid grid-cols-3 gap-2 p-3">
            {food.map((f) => (
              <div key={f.name} className="tile relative rounded-xl bg-white p-1.5 ring-1 ring-ink-100">
                <span className="ring pointer-events-none absolute inset-0 rounded-xl border-2 border-brand-400 opacity-0" />
                <div className="grid aspect-[4/3] place-items-center rounded-lg text-2xl sm:text-3xl" style={tint(f.hue)}>{f.emoji}</div>
                <div className="mt-1 truncate text-[10px] font-bold">{f.name}</div>
                <div className="text-[10px] font-bold text-brand-700">₹{f.price}</div>
              </div>
            ))}
          </div>
          <div className="flex flex-col border-l border-ink-100 p-3">
            <div className="text-[11px] font-extrabold">Current order</div>
            <div className="mt-2 flex-1 space-y-1.5">
              {[[food[0].name, '×1', 280], [food[3].name, '×1', 60], [food[4].name, '×1', 140]].map(([n, x, p], i) => (
                <div key={i} className="ln flex items-center gap-1.5 rounded-md px-1 py-0.5 text-[10.5px]">
                  <span className="size-1.5 rounded-full bg-brand-500" />
                  <span className="flex-1 truncate font-semibold">{n}</span>
                  <span className={cn('text-ink-400', i === 1 && 'q2')}>{x}</span>
                  <span className={cn('w-9 text-right font-bold', i === 1 && 'p2')}>₹{p}</span>
                </div>
              ))}
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-dashed border-ink-200 pt-2 text-[11px]"><span className="font-semibold text-ink-500">Total</span><span className="tot tabular text-base font-extrabold">₹0</span></div>
            <div className="kot mt-2 flex h-8 items-center justify-center gap-1.5 rounded-lg text-[11px] font-bold text-white"><ChefHat size={13} /> Send KOT</div>
          </div>
        </div>
      </Frame>
      <div className="toast absolute -bottom-5 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-2xl bg-ink-900 px-4 py-2.5 text-xs font-bold whitespace-nowrap text-white shadow-(--shadow-lift)"><Check size={15} className="text-brand-300" /> KOT #214 sent to Tandoor & Bar</div>
    </div>
  )
}

// ---------------------------------------------------------------- 2. kitchen

export function KitchenDemo({ active }: { active: boolean }) {
  const ref = useLoop((q, tl) => {
    const card = q('.tk')[0] as HTMLElement
    const col = q('.col')[0] as HTMLElement
    const step = () => (col?.offsetWidth ?? 120) + 8
    tl.set(card, { x: 0, y: -40, opacity: 0, backgroundColor: '#ffffff' })
      .set(q('.timer'), { scaleX: 0 })
      .set(q('.done'), { scale: 0 })
      .set(q('.slip'), { y: '-100%' })
      .to(q('.slip'), { y: '0%', duration: 0.8, ease: 'power1.inOut' }, 0.2)
      .to(card, { y: 0, opacity: 1, duration: 0.5, ease: 'back.out(1.7)' }, 0.9)
      .to(q('.newdot'), { scale: 1.6, opacity: 0, duration: 0.6, repeat: 1 }, 0.9)
      .to(card, { x: step, duration: 0.7, ease: 'power3.inOut' }, 2)
      .to(card, { backgroundColor: '#fff8eb', duration: 0.3 }, 2.4)
      .to(q('.timer'), { scaleX: 1, duration: 1.6, ease: 'none' }, 2.6)
      .to(card, { x: () => step() * 2, duration: 0.7, ease: 'power3.inOut' }, 4.3)
      .to(card, { backgroundColor: '#ecfdf3', duration: 0.3 }, 4.7)
      .to(q('.done'), { scale: 1, duration: 0.4, ease: 'back.out(2.5)' }, 4.8)
      .to(card, { opacity: 0, y: 20, duration: 0.4 }, 6.4)
      .to(q('.slip'), { y: '-100%', duration: 0.01 }, 6.8)
  }, active)
  const cols = [['New', 'bg-rose-400'], ['Cooking', 'bg-saffron-400'], ['Ready', 'bg-brand-500']] as const
  return (
    <div ref={ref} className="relative mx-auto w-full max-w-[520px]">
      <div className="absolute -top-14 left-4 z-10 w-28 sm:-left-6">
        <div className="relative h-9 rounded-xl bg-ink-900 shadow-(--shadow-lift)"><span className="absolute top-3 right-3 left-3 h-1 rounded bg-black" /><span className="absolute right-2.5 bottom-2 size-1.5 rounded-full bg-brand-400" /></div>
        <div className="mx-3 h-16 overflow-hidden">
          <div className="slip rounded-b-md bg-white px-2 py-1.5 text-[8px] leading-tight text-ink-600 shadow ring-1 ring-ink-100">
            <div className="font-extrabold text-ink-900">KOT #214 · T4</div>
            <div>1× Paneer Tikka</div><div>2× Butter Naan</div>
          </div>
        </div>
      </div>
      <Frame title="Kitchen display · Tandoor">
        <div className="relative grid grid-cols-3 gap-2 p-3 pt-4">
          {cols.map(([l, c], i) => (
            <div key={l} className="col min-h-48 rounded-xl bg-ink-50 p-2">
              <div className="mb-2 flex items-center gap-1.5 text-[10px] font-extrabold text-ink-600"><span className={cn('relative size-2 rounded-full', c)}>{i === 0 && <span className={cn('newdot absolute inset-0 rounded-full', c)} />}</span>{l}</div>
              {i === 1 && <Ticket name="KOT #212 · T2" items={['1× Dal Makhani']} tone="saffron" />}
              {i === 2 && <Ticket name="KOT #209 · Takeaway" items={['2× Mango Lassi']} tone="brand" />}
            </div>
          ))}
          <div className="tk absolute top-11 left-5 w-[calc((100%-2.5rem)/3-4px)] rounded-lg bg-white p-2 shadow-(--shadow-lift) ring-1 ring-ink-100" style={{ left: 20 }}>
            <div className="flex items-center justify-between text-[10px] font-extrabold">KOT #214 · T4 <span className="done grid size-4 place-items-center rounded-full bg-brand-500 text-white"><Check size={10} /></span></div>
            <div className="mt-1 text-[9.5px] text-ink-500">1× Paneer Tikka<br />2× Butter Naan</div>
            <div className="mt-1.5 h-1 overflow-hidden rounded bg-ink-100"><div className="timer h-full origin-left rounded bg-saffron-400" /></div>
          </div>
        </div>
      </Frame>
    </div>
  )
}

function Ticket({ name, items, tone }: { name: string; items: string[]; tone: 'saffron' | 'brand' }) {
  return (
    <div className={cn('mb-1.5 rounded-lg p-2 ring-1', tone === 'saffron' ? 'bg-saffron-50 ring-saffron-100' : 'bg-brand-50 ring-brand-100')}>
      <div className="text-[10px] font-extrabold">{name}</div>
      <div className="text-[9.5px] text-ink-500">{items.join(', ')}</div>
    </div>
  )
}

// ---------------------------------------------------------------- 3. QR ordering from the table

export function Phone({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('relative rounded-[34px] bg-ink-900 p-[7px] shadow-[0_40px_70px_-25px_rgb(11_77_49/0.55)]', className)}>
      <div className="relative h-full overflow-hidden rounded-[28px] bg-white">
        <div className="absolute top-1.5 left-1/2 z-20 h-4 w-16 -translate-x-1/2 rounded-full bg-ink-900" />
        {children}
      </div>
    </div>
  )
}

function QrGlyph({ className }: { className?: string }) {
  const on = [0, 1, 2, 4, 6, 7, 8, 9, 11, 13, 15, 17, 18, 19, 20, 22, 24, 25, 28, 30, 33, 36, 37, 38, 40, 42, 43, 44, 46, 48]
  return (
    <div className={cn('grid grid-cols-7 gap-[2px] rounded-lg bg-white p-1.5', className)}>
      {Array.from({ length: 49 }).map((_, i) => <span key={i} className={cn('aspect-square rounded-[1.5px]', on.includes(i) ? 'bg-ink-900' : '')} />)}
    </div>
  )
}

export function QrDemo({ active }: { active: boolean }) {
  const ref = useLoop((q, tl) => {
    tl.set(q('.screens'), { xPercent: 0 })
      .set(q('.scan'), { y: 0 })
      .set(q('.bar'), { y: 70 })
      .set(q('.ok'), { scale: 0, opacity: 0 })
      .set(q('.cnt'), { textContent: '0' })
      .set(q('.plus'), { backgroundColor: '#0fb866' })
      .to(q('.scan'), { y: 110, duration: 0.7, yoyo: true, repeat: 1, ease: 'sine.inOut' }, 0.2)
      .to(q('.frame'), { borderColor: '#31d17f', scale: 1.04, duration: 0.25 }, 1.5)
      .to(q('.screens'), { xPercent: -50, duration: 0.6, ease: 'power3.inOut' }, 1.9)
      .to(q('.plus')[0], { scale: 0.8, yoyo: true, repeat: 1, duration: 0.12, backgroundColor: '#0b4d31' }, 2.9)
      .set(q('.cnt'), { textContent: '1' }, 3)
      .to(q('.bar'), { y: 0, duration: 0.45, ease: 'back.out(1.6)' }, 3)
      .to(q('.plus')[1], { scale: 0.8, yoyo: true, repeat: 1, duration: 0.12, backgroundColor: '#0b4d31' }, 3.6)
      .set(q('.cnt'), { textContent: '2' }, 3.7)
      .to(q('.bar'), { scale: 0.96, yoyo: true, repeat: 1, duration: 0.12 }, 4.4)
      .to(q('.ok'), { scale: 1, opacity: 1, duration: 0.5, ease: 'back.out(2)' }, 4.6)
      .to(q('.frame'), { borderColor: 'rgba(255,255,255,0.7)', scale: 1, duration: 0.2 }, 4.6)
      .to(q('.ok'), { opacity: 0, duration: 0.3 }, 6.4)
  }, active)
  return (
    <div ref={ref} className="relative mx-auto flex w-full max-w-[520px] items-end justify-center gap-6 sm:gap-10">
      <div className="mb-6 hidden flex-col items-center sm:flex">
        <div className="relative w-32 rounded-2xl bg-gradient-to-b from-brand-500 to-brand-700 p-3 text-center text-white shadow-(--shadow-lift)">
          <div className="text-[10px] font-bold tracking-wider text-white/80 uppercase">Scan to order</div>
          <QrGlyph className="mx-auto mt-2 w-24" />
          <div className="mt-2 text-sm font-extrabold">Table T7</div>
        </div>
        <div className="h-3 w-24 rounded-b-xl bg-brand-900/20" />
      </div>
      <Phone className="h-[360px] w-[184px]">
        <div className="screens flex h-full w-[200%]">
          <div className="relative h-full w-1/2 bg-ink-900">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,#1f2d29,#0b100f)]" />
            <div className="frame absolute top-24 left-1/2 size-28 -translate-x-1/2 rounded-2xl border-2 border-white/70">
              <QrGlyph className="m-2 opacity-90" />
              <div className="scan absolute inset-x-1 top-1 h-0.5 rounded bg-brand-400 shadow-[0_0_12px_#31d17f]" />
            </div>
            <div className="absolute bottom-10 w-full text-center text-[11px] font-semibold text-white/80">Point at the table QR</div>
          </div>
          <div className="relative h-full w-1/2 bg-ink-50">
            <div className="bg-gradient-to-br from-brand-500 to-brand-700 px-3 pt-7 pb-3 text-white">
              <div className="text-[9px] font-semibold text-white/75">Spice Yard · Table T7</div>
              <div className="text-[13px] font-extrabold">What would you like?</div>
            </div>
            <div className="space-y-1.5 p-2">
              {[food[1], food[3], food[4]].map((f, i) => (
                <div key={f.name} className="flex items-center gap-2 rounded-xl bg-white p-1.5 ring-1 ring-ink-100">
                  <span className="grid size-9 place-items-center rounded-lg text-lg" style={tint(f.hue)}>{f.emoji}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-[10px] font-bold">{f.name}</span><span className="text-[9.5px] font-bold text-brand-700">₹{f.price}</span></span>
                  {i < 2 && <span className="plus grid size-6 place-items-center rounded-lg text-sm font-bold text-white">+</span>}
                </div>
              ))}
            </div>
            <div className="bar absolute inset-x-2 bottom-3 flex items-center justify-between rounded-xl bg-ink-900 px-3 py-2 text-[10px] font-bold text-white">
              <span><span className="cnt">0</span> items · ₹450</span><span className="flex items-center gap-1 text-brand-300"><Send size={11} /> Place order</span>
            </div>
            <div className="ok absolute inset-0 grid place-items-center bg-white/90">
              <div className="text-center">
                <span className="mx-auto grid size-14 place-items-center rounded-full bg-brand-500 text-white shadow-(--shadow-glow)"><Check size={28} /></span>
                <div className="mt-2 text-xs font-extrabold">Sent to the kitchen</div>
                <div className="text-[10px] text-ink-500">We’ll bring it to T7</div>
              </div>
            </div>
          </div>
        </div>
      </Phone>
    </div>
  )
}

// ---------------------------------------------------------------- 4. get paid

export function PayDemo({ active }: { active: boolean }) {
  const ref = useLoop((q, tl) => {
    const modes = q('.mode') as HTMLElement[]
    const pos = (i: number) => (modes[i]?.offsetLeft ?? 0) - (modes[0]?.offsetLeft ?? 0)
    tl.set(q('.hl'), { x: 0 })
      .set(q('.sheet'), { yPercent: 110 })
      .set(q('.spin'), { opacity: 0, rotate: 0 })
      .set(q('.tick'), { strokeDashoffset: 30 })
      .set(q('.okc'), { scale: 0 })
      .set(q('.rcpt'), { yPercent: -100 })
      .to(q('.hl'), { x: () => pos(1), duration: 0.35, ease: 'power3.inOut' }, 0.5)
      .to(q('.hl'), { x: () => pos(2), duration: 0.35, ease: 'power3.inOut' }, 1.1)
      .to(q('.hl'), { x: () => pos(3), duration: 0.35, ease: 'power3.inOut' }, 1.7)
      .to(q('.sheet'), { yPercent: 0, duration: 0.55, ease: 'power3.out' }, 2.3)
      .to(q('.paybtn'), { scale: 0.95, yoyo: true, repeat: 1, duration: 0.12 }, 3.2)
      .to(q('.spin'), { opacity: 1, duration: 0.2 }, 3.4)
      .to(q('.spin'), { rotate: 720, duration: 1.1, ease: 'none' }, 3.4)
      .to(q('.spin'), { opacity: 0, duration: 0.15 }, 4.4)
      .to(q('.okc'), { scale: 1, duration: 0.45, ease: 'back.out(2.2)' }, 4.5)
      .to(q('.tick'), { strokeDashoffset: 0, duration: 0.4, ease: 'power2.out' }, 4.75)
      .to(q('.rcpt'), { yPercent: 0, duration: 1, ease: 'power1.inOut' }, 5)
      .to(q('.sheet'), { yPercent: 110, duration: 0.4 }, 6.6)
  }, active)
  const modes = [['UPI', Smartphone], ['Cash', Banknote], ['Card', CreditCard], ['Online', Globe]] as const
  return (
    <div ref={ref} className="relative mx-auto w-full max-w-[460px]">
      <Frame bar={false} className="p-4">
        <div className="rounded-2xl bg-ink-900 p-4 text-white">
          <div className="text-[11px] text-ink-300">Amount due · Table T4</div>
          <div className="text-3xl font-extrabold tracking-tight">₹567</div>
        </div>
        <div className="relative mt-3 grid grid-cols-4 gap-2">
          <span className="hl absolute top-0 left-0 h-full w-[calc((100%-1.5rem)/4)] rounded-xl bg-brand-50 ring-2 ring-brand-400" />
          {modes.map(([m, I]) => (
            <div key={m} className="mode relative flex flex-col items-center gap-1 rounded-xl py-2.5 text-[11px] font-bold text-ink-600 ring-1 ring-ink-100"><I size={18} className="text-brand-600" />{m}</div>
          ))}
        </div>
        <div className="mt-3 h-24 overflow-hidden rounded-xl bg-ink-50 px-3">
          <div className="rcpt mx-auto w-40 rounded-b-lg bg-white px-2.5 py-2 font-mono text-[8.5px] leading-snug text-ink-600 shadow ring-1 ring-ink-100">
            <div className="text-center font-sans text-[10px] font-extrabold text-ink-900">Spice Yard</div>
            <div className="flex justify-between"><span>Paneer Tikka</span><span>280</span></div>
            <div className="flex justify-between"><span>2× Butter Naan</span><span>120</span></div>
            <div className="flex justify-between font-bold text-ink-900"><span>TOTAL</span><span>₹567</span></div>
            <div>Paid: Online</div>
          </div>
        </div>
        <div className="sheet absolute inset-x-3 bottom-3 rounded-2xl bg-white p-4 shadow-[0_-20px_40px_-20px_rgb(0_0_0/0.25)] ring-1 ring-ink-100">
          <div className="flex items-center justify-between">
            <div className="text-sm font-extrabold">Pay ₹567</div>
            <div className="flex gap-1.5"><span className="rounded-md bg-[#5b3cc4] px-1.5 py-0.5 text-[9px] font-black text-white">Cashfree</span><span className="rounded-md bg-[#2b84ea] px-1.5 py-0.5 text-[9px] font-black text-white">Razorpay</span></div>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-1.5 text-[9.5px] font-semibold text-ink-500">{['UPI QR', 'Cards', 'Wallets'].map((x) => <span key={x} className="rounded-lg bg-ink-50 py-1.5 text-center">{x}</span>)}</div>
          <div className="paybtn relative mt-3 flex h-9 items-center justify-center rounded-xl bg-brand-500 text-xs font-bold text-white">
            Pay securely
            <span className="spin absolute right-3 size-4 rounded-full border-2 border-white/40 border-t-white" />
          </div>
          <div className="okc absolute inset-0 grid place-items-center rounded-2xl bg-white">
            <div className="text-center">
              <svg viewBox="0 0 52 52" className="mx-auto size-14"><circle cx="26" cy="26" r="24" fill="#0fb866" /><path className="tick" d="M15 27l7 7 15-16" fill="none" stroke="#fff" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="30" /></svg>
              <div className="mt-1.5 text-sm font-extrabold">Paid · bill closed</div>
              <div className="text-[10px] text-ink-500">Every counter updated</div>
            </div>
          </div>
        </div>
      </Frame>
    </div>
  )
}

// ---------------------------------------------------------------- 5. every outlet

const outletsDemo = [
  { name: 'Spice Yard', area: 'Koramangala', sales: 48920, bars: [40, 62, 48, 80, 66, 92, 74] },
  { name: 'Spice Yard', area: 'Indiranagar', sales: 36410, bars: [30, 44, 58, 52, 70, 64, 60] },
  { name: 'Spice Yard Express', area: 'HSR Layout', sales: 22780, bars: [22, 30, 26, 48, 40, 52, 46] }
]

export function OutletsDemo({ active }: { active: boolean }) {
  const ref = useLoop((q, tl) => {
    const rows = q('.orow') as HTMLElement[]
    const bars = q('.b') as HTMLElement[]
    const num = q('.num')[0]
    const name = q('.oname')[0]
    let prev = 0
    tl.set(q('.ohl'), { y: 0 })
    outletsDemo.forEach((o, i) => {
      const at = i * 2
      tl.to(q('.ohl'), { y: () => (rows[i]?.offsetTop ?? 0) - (rows[0]?.offsetTop ?? 0), duration: 0.45, ease: 'power3.inOut' }, at + 0.2)
        .set(name, { textContent: `${o.name} · ${o.area}` }, at + 0.35)
        .to(bars, { height: (k: number) => `${o.bars[k]}%`, duration: 0.7, ease: 'power3.out', stagger: 0.04 }, at + 0.35)
      countTo(tl, num, prev, o.sales, at + 0.35, 0.8)
      prev = o.sales
    })
    tl.to({}, { duration: 0.6 })
  }, active, { repeatDelay: 0.4 })
  return (
    <div ref={ref} className="relative mx-auto w-full max-w-[540px]">
      <Frame title="BiteChez · All outlets">
        <div className="grid grid-cols-[42%_1fr]">
          <div className="relative border-r border-ink-100 p-2.5">
            <div className="mb-1.5 px-1 text-[9px] font-extrabold tracking-wider text-ink-400 uppercase">Your outlets</div>
            <div className="relative">
              <span className="ohl absolute inset-x-0 top-0 h-[46px] rounded-xl bg-brand-50 ring-1 ring-brand-200" />
              {outletsDemo.map((o, i) => (
                <div key={i} className="orow relative flex h-[46px] items-center gap-2 px-1.5">
                  <span className="grid size-7 place-items-center rounded-lg bg-white text-brand-600 ring-1 ring-ink-100"><Store size={13} /></span>
                  <span className="min-w-0 flex-1 leading-tight"><span className="block truncate text-[10.5px] font-bold">{o.name}</span><span className="block truncate text-[9px] text-ink-400">{o.area}</span></span>
                </div>
              ))}
            </div>
            <div className="mt-2 flex items-center gap-1 rounded-lg bg-ink-50 px-2 py-1.5 text-[9px] font-semibold text-ink-500"><Wifi size={10} className="text-brand-500" /> All counters synced</div>
          </div>
          <div className="p-3">
            <div className="oname truncate text-[10px] font-semibold text-ink-500">{outletsDemo[0].name} · {outletsDemo[0].area}</div>
            <div className="flex items-end gap-2"><span className="num text-2xl font-extrabold tracking-tight">₹0</span><span className="mb-1 flex items-center gap-0.5 text-[10px] font-bold text-brand-600"><TrendingUp size={11} /> today</span></div>
            <div className="mt-3 flex h-28 items-end gap-1.5">
              {Array.from({ length: 7 }).map((_, i) => <span key={i} className={cn('b flex-1 rounded-t-md', i === 5 ? 'bg-brand-500' : 'bg-brand-200')} style={{ height: '10%' }} />)}
            </div>
            <div className="mt-1 flex justify-between text-[8.5px] font-semibold text-ink-400">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} className="flex-1 text-center">{d}</span>)}</div>
          </div>
        </div>
      </Frame>
    </div>
  )
}

// ---------------------------------------------------------------- hero: the counter in 3D

export function HeroTerminal() {
  const ref = useLoop((q, tl) => {
    const lines = q('.hl-line'), tot = q('.htot')[0], tiles = q('.htile')
    tl.set(lines, { opacity: 0, x: 14 }).set(q('.hpay'), { backgroundColor: '#0fb866' }).set(q('.hpaytxt'), { textContent: 'Pay  F10' })
    const seq = [0, 1, 3, 4]
    let sum = 0
    seq.forEach((p, i) => {
      const at = 0.5 + i * 0.8
      tl.to(tiles[p], { scale: 0.9, duration: 0.12, yoyo: true, repeat: 1 }, at).to(lines[i], { opacity: 1, x: 0, duration: 0.35, ease: 'back.out(2)' }, at + 0.1)
      const b = sum
      sum += food[p].price
      countTo(tl, tot, Math.round(b * 1.05), Math.round(sum * 1.05), at + 0.1, 0.4)
    })
    tl.to(q('.hpay'), { backgroundColor: '#0b4d31', duration: 0.3 }, 4.2).set(q('.hpaytxt'), { textContent: 'Paid · UPI' }, 4.3).to(lines, { opacity: 0, duration: 0.3, stagger: 0.04 }, 6.2)
  }, true, { repeatDelay: 0.6 })
  return (
    <div ref={ref} className="grid h-full grid-cols-[1fr_40%] bg-white">
      <div className="grid grid-cols-3 content-start gap-1.5 p-2.5">
        {food.map((f) => (
          <div key={f.name} className="htile rounded-lg bg-white p-1 ring-1 ring-ink-100">
            <div className="grid aspect-[4/3] place-items-center rounded-md text-xl sm:text-2xl" style={tint(f.hue)}>{f.emoji}</div>
            <div className="mt-0.5 truncate text-[8.5px] font-bold sm:text-[9.5px]">{f.name}</div>
            <div className="text-[8.5px] font-bold text-brand-700">₹{f.price}</div>
          </div>
        ))}
      </div>
      <div className="flex flex-col border-l border-ink-100 p-2.5">
        <div className="flex items-center justify-between text-[9.5px] font-extrabold">Table T4 <span className="rounded bg-brand-50 px-1 text-[8px] text-brand-700">Dine in</span></div>
        <div className="mt-1.5 flex-1 space-y-1">
          {[0, 1, 3, 4].map((p) => (
            <div key={p} className="hl-line flex items-center gap-1 text-[9px]"><span className="size-1 rounded-full bg-brand-500" /><span className="flex-1 truncate font-semibold">{food[p].name}</span><span className="font-bold">₹{food[p].price}</span></div>
          ))}
        </div>
        <div className="flex justify-between border-t border-dashed border-ink-200 pt-1 text-[9px] text-ink-500"><span>Total incl. GST</span><span className="htot font-extrabold text-ink-900">₹0</span></div>
        <div className="hpay mt-1.5 flex h-6 items-center justify-center rounded-md text-[9px] font-bold text-white"><span className="hpaytxt">Pay  F10</span></div>
      </div>
    </div>
  )
}

export function HeroPhone() {
  return (
    <div className="h-full bg-ink-50">
      <div className="bg-gradient-to-br from-brand-500 to-brand-700 px-2.5 pt-6 pb-2.5 text-white">
        <div className="text-[8px] font-semibold text-white/75">Table T7 · QR menu</div>
        <div className="text-[11px] font-extrabold">Order from your table</div>
      </div>
      <div className="space-y-1 p-1.5">
        {[food[0], food[2], food[5]].map((f) => (
          <div key={f.name} className="flex items-center gap-1.5 rounded-lg bg-white p-1 ring-1 ring-ink-100">
            <span className="grid size-7 place-items-center rounded-md text-sm" style={tint(f.hue)}>{f.emoji}</span>
            <span className="min-w-0 flex-1"><span className="block truncate text-[8.5px] font-bold">{f.name}</span><span className="text-[8px] font-bold text-brand-700">₹{f.price}</span></span>
            <span className="grid size-4 place-items-center rounded bg-brand-500 text-[10px] font-bold text-white">+</span>
          </div>
        ))}
      </div>
      <div className="mx-1.5 mt-1 flex items-center justify-between rounded-lg bg-ink-900 px-2 py-1.5 text-[8px] font-bold text-white"><span>2 items · ₹410</span><span className="text-brand-300">Order</span></div>
    </div>
  )
}

export function HeroPrinter() {
  return (
    <div className="relative w-28">
      <div className="relative z-10 h-12 rounded-2xl bg-gradient-to-b from-ink-700 to-ink-900 shadow-[0_20px_30px_-12px_rgb(0_0_0/0.45)]">
        <span className="absolute top-3.5 right-4 left-4 h-1.5 rounded bg-black/70" />
        <span className="absolute right-3 bottom-3 size-1.5 rounded-full bg-brand-400 shadow-[0_0_6px_#31d17f]" />
        <Printer size={12} className="absolute bottom-2.5 left-3 text-white/40" />
      </div>
      <div className="-mt-1 mx-4 h-24 overflow-hidden">
        <div className="rounded-b-md bg-white px-2 py-1.5 font-mono text-[7.5px] leading-snug text-ink-600 shadow-md ring-1 ring-ink-100" style={{ animation: 'lp-print 3.2s cubic-bezier(0.45,0,0.2,1) infinite' }}>
          <div className="text-center font-sans text-[8px] font-extrabold text-ink-900">KOT #214</div>
          <div>1× Paneer Tikka</div>
          <div>2× Butter Naan</div>
          <div>1× Mango Lassi</div>
          <div className="mt-0.5 border-t border-dashed border-ink-300 pt-0.5 font-bold text-ink-900">Table T4 · 8:42 pm</div>
        </div>
      </div>
    </div>
  )
}

export function Bell() {
  return <span className="grid size-9 place-items-center rounded-xl bg-saffron-50 text-saffron-600"><BellRing size={17} /></span>
}

export { QrGlyph, Frame, QrCode, ChefHat }
