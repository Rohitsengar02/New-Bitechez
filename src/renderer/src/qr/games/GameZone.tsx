import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, animate } from 'motion/react'
import { X, Coins, Trophy, Gamepad2, ChefHat, Sparkles, Loader2, RotateCcw, LayoutGrid, Flag, Gift, Lock, CheckCircle2, ArrowLeft } from 'lucide-react'
import { Bus, sfx, type GameInfo, type GameProps, type Key } from './kit'
import { gz, live, GzError, type Session } from './api'

// Game Zone: opens on the guest's QR page once they order, and stays open until the food is ready.

export const GAMES: (GameInfo & { C: React.LazyExoticComponent<(p: GameProps) => React.ReactElement> })[] = [
  { id: 'catch', name: 'Plate Catch', tag: 'Catch the food, dodge the chillies', kind: 'Arcade', how: 'Drag or ◀ ▶', from: '#7c4dff', to: '#3d2470', icon: '🍽️', C: lazy(() => import('./Catch')) },
  { id: 'snake', name: 'Noodle Snake', tag: 'Eat dishes, grow longer', kind: 'Arcade', how: 'Swipe or D-pad', from: '#14c27a', to: '#0b3d2a', icon: '🍜', C: lazy(() => import('./Snake')) },
  { id: 'samosa', name: 'Flying Momo', tag: 'Fly through the chopsticks', kind: 'Arcade', how: 'Tap or A', from: '#ff9a6b', to: '#c2577a', icon: '🥟', C: lazy(() => import('./Momo')) },
  { id: 'whack', name: 'Pest Patrol', tag: '30 seconds of bug bopping', kind: 'Reflex', how: 'Tap the pots', from: '#ff7a59', to: '#7a2e1d', icon: '🪳', C: lazy(() => import('./Whack')) },
  { id: 'memory', name: 'Memory Match', tag: 'Find the 8 food pairs', kind: 'Memory', how: 'Tap two cards', from: '#40b4ff', to: '#1d4fa8', icon: '🃏', C: lazy(() => import('./Memory')) },
  { id: 'chai2048', name: 'Chai 2048', tag: 'Merge treats to the crown', kind: 'Puzzle', how: 'Swipe to merge', from: '#ffb02e', to: '#b0570b', icon: '☕', C: lazy(() => import('./Chai2048')) },
  { id: 'slide', name: 'Thali Slide', tag: 'Put the 8 tiles in order', kind: 'Puzzle', how: 'Tap a tile', from: '#31d17f', to: '#127a6e', icon: '🧩', C: lazy(() => import('./Slide')) },
  { id: 'chef', name: 'Chef Says', tag: 'Repeat the chef’s order', kind: 'Memory', how: 'Watch, then tap', from: '#ff5d8f', to: '#6b1d5c', icon: '👨‍🍳', C: lazy(() => import('./ChefSays')) }
]

type Order = { ref: string; at: number } | null
type Result = { game: string; score: number; points: number; note: string; practice: boolean }

const STAGE_TEXT: Record<string, string> = { received: 'The kitchen got your order', preparing: 'Your food is being cooked', ready: 'Your food is ready!', served: 'Enjoy your meal!', paid: 'Bill paid. Thank you!' }

export default function GameZone({ open, onClose, phone, name, order, stage, outletName, onRedeemed }: { open: boolean; onClose: () => void; phone: string; name: string; order: Order; stage: string | null; outletName: string; onRedeemed?: (amount: number) => void }) {
  const [ses, setSes] = useState<Session | null>(null)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)
  const [game, setGame] = useState<string | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [round, setRound] = useState(0)
  const isLive = live() && !!order

  const load = useCallback(async () => {
    if (!isLive || !order) return
    setLoading(true)
    try {
      setSes(await gz.session(phone, name, order.ref))
      setErr('')
    } catch (e) {
      setErr(e instanceof GzError ? e.message : 'Could not open the Game Zone')
    } finally {
      setLoading(false)
    }
  }, [isLive, order, phone, name])

  useEffect(() => {
    if (open) void load()
  }, [open, load])
  // The kitchen's progress decides when playing for points stops.
  const canPlay = isLive && !!ses && !['ready', 'served', 'paid'].includes(stage ?? '') && ses.order.canPlay
  useEffect(() => {
    if (ses && stage && stage !== ses.order.stage) setSes({ ...ses, order: { ...ses.order, stage, canPlay: ['received', 'preparing'].includes(stage) } })
  }, [stage, ses])

  const startGame = (id: string) => {
    sfx.tap()
    setResult(null)
    setGame(id)
    setRound((r) => r + 1)
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[70] overflow-y-auto bg-[#07110d] text-white" role="dialog" aria-label="Game Zone">
          <div className="pointer-events-none fixed inset-0">
            <div className="absolute -top-32 -left-24 size-[420px] rounded-full bg-brand-500/25 blur-[90px]" />
            <div className="absolute -right-24 bottom-0 size-[380px] rounded-full bg-[#7c4dff]/25 blur-[90px]" />
            <div className="absolute inset-0 bg-[radial-gradient(rgb(255_255_255/0.06)_1px,transparent_1px)] bg-[size:22px_22px]" />
          </div>
          <div className="relative mx-auto max-w-xl px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-10">
            {/* header */}
            <div className="flex items-center gap-3">
              {game ? (
                <button onClick={() => (setGame(null), setResult(null))} className="grid size-10 place-items-center rounded-2xl bg-white/10 ring-1 ring-white/15" aria-label="All games"><LayoutGrid size={18} /></button>
              ) : (
                <span className="grid size-10 place-items-center rounded-2xl bg-gradient-to-br from-brand-400 to-brand-700 shadow-[0_0_24px_rgb(49_209_127/0.5)]"><Gamepad2 size={20} /></span>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-lg leading-tight font-black tracking-tight">Game <span className="text-saffron-300">Zone</span></div>
                <div className="truncate text-xs text-white/55">{outletName} · play while your food is cooked</div>
              </div>
              <WalletChip ses={ses} />
              <button onClick={onClose} className="grid size-10 place-items-center rounded-2xl bg-white/10 ring-1 ring-white/15" aria-label="Close Game Zone"><X size={18} /></button>
            </div>

            <StatusBar isLive={isLive} order={order} stage={stage} ses={ses} err={err} loading={loading} canPlay={canPlay} />

            <AnimatePresence mode="wait">
              {game && !result ? (
                <Play key={`${game}-${round}`} id={game} live={canPlay} ses={ses} phone={phone} order={order} stage={stage} onBack={() => (setGame(null), setResult(null))} onDone={(r) => (setResult(r), r.points > 0 && ses && void load())} />
              ) : game && result ? (
                <ResultCard key="result" r={result} ses={ses} onAgain={() => startGame(game)} onGames={() => (setGame(null), setResult(null))} />
              ) : (
                <motion.div key="lobby" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                  {ses && <Redeem ses={ses} phone={phone} stage={stage} onDone={(amt) => (void load(), onRedeemed?.(amt))} />}
                  <div className="mt-5 mb-2 flex items-center justify-between">
                    <h2 className="text-sm font-extrabold tracking-wider text-white/70 uppercase">Pick a game</h2>
                    <span className="text-[11px] font-semibold text-white/45">8 games</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {GAMES.map((g, i) => (
                      <motion.button key={g.id} initial={{ opacity: 0, y: 16, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: i * 0.04, type: 'spring', stiffness: 260, damping: 22 }} whileTap={{ scale: 0.96 }} onClick={() => startGame(g.id)} className="group relative overflow-hidden rounded-[22px] p-3.5 text-left shadow-[0_18px_30px_-18px_rgb(0_0_0/0.9),inset_0_1px_0_rgb(255_255_255/0.25)]" style={{ background: `linear-gradient(150deg, ${g.from}, ${g.to})` }}>
                        <span className="pointer-events-none absolute -top-6 -right-6 size-24 rounded-full bg-white/15 blur-xl" />
                        <span className="absolute top-2.5 right-2.5 rounded-full bg-black/25 px-2 py-0.5 text-[9px] font-black tracking-wider uppercase">{g.kind}</span>
                        <motion.span className="block text-[40px] leading-none drop-shadow-[0_6px_10px_rgb(0_0_0/0.35)]" animate={{ y: [0, -4, 0], rotate: [0, -4, 0] }} transition={{ duration: 2.4 + i * 0.2, repeat: Infinity, ease: 'easeInOut' }}>{g.icon}</motion.span>
                        <span className="mt-3 block text-[15px] leading-tight font-extrabold">{g.name}</span>
                        <span className="mt-0.5 block text-[11px] leading-snug text-white/75">{g.tag}</span>
                        <span className="mt-2.5 flex items-center justify-between text-[10px] font-bold">
                          <span className="flex items-center gap-1 rounded-full bg-black/25 px-2 py-0.5"><Coins size={11} className="text-saffron-300" />{ses ? `up to ${ses.games[g.id]?.cap ?? 20}` : 'practice'}</span>
                          {!!ses?.wallet.best?.[g.id] && <span className="flex items-center gap-1 text-white/80"><Trophy size={11} /> {ses.wallet.best[g.id]}</span>}
                        </span>
                      </motion.button>
                    ))}
                  </div>
                  <p className="mt-5 text-center text-[11px] leading-relaxed text-white/40">Points are saved to your number at {outletName} and can be used as a discount on your bill. Points per game and per order are limited.</p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function WalletChip({ ses }: { ses: Session | null }) {
  const [shown, setShown] = useState(ses?.wallet.points ?? 0)
  const to = ses?.wallet.points ?? 0
  useEffect(() => {
    const c = animate(shown, to, { duration: 0.9, ease: 'easeOut', onUpdate: (v) => setShown(Math.round(v)) })
    return () => c.stop()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [to])
  if (!ses) return null
  return (
    <motion.span key={to} initial={{ scale: 1.15 }} animate={{ scale: 1 }} className="flex items-center gap-1.5 rounded-2xl bg-gradient-to-b from-saffron-300 to-saffron-500 px-3 py-2 text-sm font-black text-ink-900 shadow-[0_0_20px_rgb(255_176_46/0.45)]">
      <Coins size={15} /> {shown}
    </motion.span>
  )
}

function StatusBar({ isLive, order, stage, ses, err, loading, canPlay }: { isLive: boolean; order: Order; stage: string | null; ses: Session | null; err: string; loading: boolean; canPlay: boolean }) {
  const steps = ['received', 'preparing', 'ready']
  const at = Math.max(0, steps.indexOf(stage ?? 'received'))
  if (!isLive)
    return (
      <div className="mt-4 rounded-2xl bg-white/[0.06] p-3.5 text-sm ring-1 ring-white/10">
        <div className="flex items-center gap-2 font-bold"><Sparkles size={16} className="text-saffron-300" /> Practice mode</div>
        <p className="mt-1 text-xs text-white/60">{order ? 'Points need an internet QR code. Play for fun!' : 'Order from the menu to unlock points. You can still play for fun.'}</p>
      </div>
    )
  return (
    <div className="mt-4 overflow-hidden rounded-2xl bg-white/[0.06] p-3.5 ring-1 ring-white/10">
      <div className="flex items-center gap-2.5">
        <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${canPlay ? 'bg-brand-500/20 text-brand-300' : 'bg-saffron-400/20 text-saffron-300'}`}>{canPlay ? <ChefHat size={18} /> : <CheckCircle2 size={18} />}</span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-bold">{STAGE_TEXT[stage ?? 'received'] ?? 'Order placed'}{order && <span className="font-semibold text-white/50"> · #{order.ref.slice(-4).toUpperCase()}</span>}</div>
          <div className="text-xs text-white/55">{loading ? 'Opening…' : err ? err : canPlay ? `Earn points until it is ready · ${ses?.order.earned ?? 0}/${ses?.settings.maxEarnPerOrder ?? 0} this order` : 'Points are closed for this order. Play for fun!'}</div>
        </div>
      </div>
      <div className="mt-3 flex gap-1.5">
        {steps.map((s, i) => (
          <div key={s} className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
            <motion.div initial={{ width: 0 }} animate={{ width: i <= at ? '100%' : '0%' }} transition={{ duration: 0.6, delay: i * 0.1 }} className={`h-full rounded-full ${i === at && canPlay ? 'animate-pulse' : ''} bg-gradient-to-r from-brand-400 to-saffron-300`} />
          </div>
        ))}
      </div>
    </div>
  )
}

function Redeem({ ses, phone, stage, onDone }: { ses: Session; phone: string; stage: string | null; onDone: (amount: number) => void }) {
  const { pointsPerRupee: ppr, minRedeem, maxRedeemPerBill } = ses.settings
  const amount = Math.min(maxRedeemPerBill, Math.floor(ses.wallet.points / ppr))
  const cost = amount * ppr
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const ok = ses.wallet.points >= minRedeem && amount > 0 && !ses.order.redeemed && stage !== 'paid'
  const go = async () => {
    setBusy(true)
    try {
      const r = await gz.redeem({ phone, token: ses.token, orderRef: ses.order.ref, points: cost })
      sfx.win()
      setMsg(`₹${r.amount} off is on your bill. Show this to the staff if you need to.`)
      onDone(r.amount)
    } catch (e) {
      setMsg(e instanceof GzError ? e.message : 'Could not use points right now')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="mt-3 rounded-2xl bg-gradient-to-br from-saffron-300/15 to-brand-500/10 p-3.5 ring-1 ring-saffron-300/25">
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-saffron-400 text-ink-900"><Gift size={19} /></span>
        <div className="min-w-0 flex-1">
          {ses.order.redeemed ? (
            <><div className="text-sm font-extrabold">₹{ses.order.redeemed} off this bill</div><div className="text-xs text-white/60">Your points are on the bill already.</div></>
          ) : ok ? (
            <><div className="text-sm font-extrabold">Use {cost} points for ₹{amount} off</div><div className="text-xs text-white/60">It goes straight onto your table’s bill.</div></>
          ) : (
            <><div className="text-sm font-extrabold">{ppr} points = ₹1 off</div><div className="text-xs text-white/60">Collect {Math.max(0, minRedeem - ses.wallet.points)} more points to use them.</div></>
          )}
        </div>
        {ok && !ses.order.redeemed && <button onClick={go} disabled={busy} className="flex h-10 items-center gap-1.5 rounded-xl bg-white px-3.5 text-sm font-black text-ink-900 disabled:opacity-60">{busy ? <Loader2 size={15} className="animate-spin" /> : null} Use</button>}
        {!ok && !ses.order.redeemed && <Lock size={16} className="text-white/40" />}
      </div>
      {!ses.order.redeemed && !ok && <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-saffron-300" style={{ width: `${Math.min(100, (ses.wallet.points / minRedeem) * 100)}%` }} /></div>}
      {msg && <p className="mt-2 text-xs font-semibold text-saffron-200">{msg}</p>}
    </div>
  )
}

function Play({ id, live: isLive, ses, phone, order, stage, onDone, onBack }: { id: string; live: boolean; ses: Session | null; phone: string; order: Order; stage: string | null; onDone: (r: Result) => void; onBack: () => void }) {
  const g = GAMES.find((x) => x.id === id)!
  const bus = useMemo(() => new Bus(), [])
  const [score, setScore] = useState(0)
  const [countdown, setCountdown] = useState(3)
  const [saving, setSaving] = useState(false)
  const play = useRef<{ id: string | null; practice: boolean; note: string }>({ id: null, practice: !isLive, note: '' })
  const scoreRef = useRef(0)
  const done = useRef(false)

  useEffect(() => {
    if (isLive && ses && order)
      gz.start({ phone, token: ses.token, orderRef: order.ref, game: id })
        .then((r) => (play.current.id = r.playId))
        .catch((e) => ((play.current.practice = true), (play.current.note = e instanceof GzError ? e.message : '')))
    const t = setInterval(() => setCountdown((c) => (c > 0 ? c - 1 : 0)), 650)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (countdown > 0) sfx.tap()
    else sfx.good()
  }, [countdown])

  const onScore = useCallback((n: number) => ((scoreRef.current = n), setScore(n)), [])
  const finish = useCallback(
    async (final: number) => {
      if (done.current) return
      done.current = true
      const s = Math.max(0, Math.round(final))
      if (play.current.practice || !play.current.id || !ses) return onDone({ game: id, score: s, points: 0, note: play.current.note, practice: true })
      setSaving(true)
      try {
        const r = await gz.finish({ phone, token: ses.token, playId: play.current.id, score: s })
        onDone({ game: id, score: s, points: r.points, note: r.note, practice: false })
      } catch (e) {
        onDone({ game: id, score: s, points: 0, note: e instanceof GzError ? e.message : 'Could not save this score', practice: false })
      }
    },
    [id, onDone, phone, ses]
  )
  const onOver = useCallback((n: number) => void finish(n), [finish])

  // Keyboard on laptops: arrows, space and enter.
  useEffect(() => {
    const m: Record<string, Key> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', ' ': 'a', Enter: 'a' }
    const d = (e: KeyboardEvent) => m[e.key] && !e.repeat && (e.preventDefault(), bus.emit(m[e.key], true))
    const u = (e: KeyboardEvent) => m[e.key] && bus.emit(m[e.key], false)
    window.addEventListener('keydown', d)
    window.addEventListener('keyup', u)
    return () => (window.removeEventListener('keydown', d), window.removeEventListener('keyup', u))
  }, [bus])

  const steps = ['received', 'preparing', 'ready']
  const at = Math.max(0, steps.indexOf(stage ?? 'received'))
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[80] flex flex-col overflow-hidden text-white" style={{ background: `radial-gradient(120% 80% at 50% 0%, ${g.from}55, transparent 60%), linear-gradient(180deg, #0b1512, #050908)` }}>
      {/* top: back, game, score, end */}
      <div className="relative z-10 flex items-center gap-2.5 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button onClick={onBack} className="grid size-10 shrink-0 place-items-center rounded-2xl bg-white/10 ring-1 ring-white/15 backdrop-blur" aria-label="Back to games"><ArrowLeft size={19} /></button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-extrabold">{g.icon} {g.name}</div>
          <div className="truncate text-[11px] text-white/55">{g.how}</div>
        </div>
        <span className="rounded-2xl bg-black/30 px-3 py-1.5 text-right ring-1 ring-white/10"><span className="block text-[9px] font-bold tracking-wider text-white/50 uppercase">Score</span><span className="block text-lg leading-none font-black text-saffron-300 tabular-nums">{score}</span></span>
        <button onClick={() => void finish(scoreRef.current)} disabled={saving} className="flex h-10 items-center gap-1.5 rounded-2xl bg-white px-3 text-xs font-black text-ink-900 disabled:opacity-60">{saving ? <Loader2 size={14} className="animate-spin" /> : <Flag size={14} />} End</button>
      </div>
      {/* order tracking */}
      {order && (
        <div className="relative z-10 mx-3 mt-2.5 rounded-2xl bg-white/[0.07] px-3 py-2 ring-1 ring-white/10 backdrop-blur">
          <div className="flex items-center gap-2 text-xs">
            <ChefHat size={15} className={isLive ? 'text-brand-300' : 'text-saffron-300'} />
            <span className="min-w-0 flex-1 truncate font-bold">{STAGE_TEXT[stage ?? 'received'] ?? 'Order placed'} <span className="font-semibold text-white/50">· #{order.ref.slice(-4).toUpperCase()}</span></span>
            <span className="shrink-0 font-semibold text-white/55">{isLive ? `${ses?.order.earned ?? 0}/${ses?.settings.maxEarnPerOrder ?? 0} pts` : 'Practice'}</span>
          </div>
          <div className="mt-1.5 flex gap-1">{steps.map((s, i) => <span key={s} className={`h-1 flex-1 rounded-full ${i <= at ? 'bg-gradient-to-r from-brand-400 to-saffron-300' : 'bg-white/10'} ${i === at && isLive ? 'animate-pulse' : ''}`} />)}</div>
        </div>
      )}
      {/* the game, as big as the screen allows */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="relative aspect-square w-full max-w-[min(100%,calc(100dvh-170px))] overflow-hidden rounded-[22px] bg-black/40 shadow-[0_30px_60px_-20px_rgb(0_0_0/0.9)] ring-1 ring-white/10">
          {countdown > 0 ? (
            <div className="grid h-full place-items-center">
              <motion.span key={countdown} initial={{ scale: 2.2, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="text-8xl font-black text-white drop-shadow-[0_0_24px_rgb(255_176_46/0.8)]">{countdown}</motion.span>
            </div>
          ) : (
            <Suspense fallback={<div className="grid h-full place-items-center"><Loader2 className="animate-spin text-white/60" /></div>}>
              <g.C bus={bus} onScore={onScore} onOver={onOver} />
            </Suspense>
          )}
          {saving && <div className="absolute inset-0 grid place-items-center bg-black/60 text-sm font-bold"><span className="flex items-center gap-2"><Loader2 size={16} className="animate-spin" /> Saving your score…</span></div>}
        </div>
      </div>
    </motion.div>
  )
}

function ResultCard({ r, ses, onAgain, onGames }: { r: Result; ses: Session | null; onAgain: () => void; onGames: () => void }) {
  const g = GAMES.find((x) => x.id === r.game)!
  const [n, setN] = useState(0)
  const [board, setBoard] = useState<{ name: string; score: number }[] | null>(null)
  useEffect(() => {
    if (r.points > 0) sfx.win()
    const c = animate(0, r.points, { duration: 1.1, ease: 'easeOut', onUpdate: (v) => setN(Math.round(v)) })
    if (live()) gz.board(r.game).then(setBoard).catch(() => setBoard([]))
    return () => c.stop()
  }, [r])
  return (
    <motion.div initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 22 }} className="mt-5">
      <div className="relative overflow-hidden rounded-[28px] p-6 text-center shadow-[0_30px_60px_-24px_rgb(0_0_0/0.9)]" style={{ background: `linear-gradient(160deg, ${g.from}, ${g.to})` }}>
        {r.points > 0 && Array.from({ length: 16 }, (_, i) => (
          <motion.span key={i} initial={{ y: 0, x: 0, opacity: 1, scale: 0.6 }} animate={{ y: -140 - (i % 4) * 30, x: (i - 8) * 18, opacity: 0, scale: 1.1, rotate: i * 40 }} transition={{ duration: 1.4, delay: 0.1 + i * 0.03 }} className="absolute top-1/2 left-1/2 text-xl">🪙</motion.span>
        ))}
        <div className="text-5xl">{g.icon}</div>
        <div className="mt-2 text-sm font-bold tracking-wider text-white/80 uppercase">{g.name}</div>
        <div className="mt-1 text-4xl font-black tabular-nums">{r.score}</div>
        <div className="text-xs text-white/70">score</div>
        <div className="mx-auto mt-4 flex w-fit items-center gap-2 rounded-2xl bg-black/25 px-4 py-2.5">
          <Coins size={20} className="text-saffron-300" />
          <span className="text-2xl font-black text-saffron-300 tabular-nums">+{n}</span>
          <span className="text-sm font-bold text-white/80">points</span>
        </div>
        {r.practice && !r.note && <p className="mt-3 text-xs text-white/75">Practice game: no points saved.</p>}
        {r.note && <p className="mt-3 text-xs text-white/80">{r.note}</p>}
        {ses && <p className="mt-2 text-xs font-semibold text-white/70">Total {ses.wallet.points} points · {ses.order.earned}/{ses.settings.maxEarnPerOrder} earned on this order</p>}
      </div>
      {board && board.length > 0 && (
        <div className="mt-4 rounded-2xl bg-white/[0.06] p-3.5 ring-1 ring-white/10">
          <div className="mb-2 flex items-center gap-2 text-xs font-extrabold tracking-wider text-white/70 uppercase"><Trophy size={14} className="text-saffron-300" /> Today’s top scores</div>
          {board.slice(0, 5).map((b, i) => (
            <div key={i} className="flex items-center gap-3 py-1.5 text-sm">
              <span className={`grid size-6 place-items-center rounded-full text-[11px] font-black ${i === 0 ? 'bg-saffron-300 text-ink-900' : 'bg-white/10'}`}>{i + 1}</span>
              <span className="flex-1 truncate font-semibold">{b.name}</span>
              <span className="font-black tabular-nums">{b.score}</span>
            </div>
          ))}
        </div>
      )}
      <div className="mt-4 grid grid-cols-2 gap-3">
        <button onClick={onGames} className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-white/10 font-bold ring-1 ring-white/15"><LayoutGrid size={17} /> All games</button>
        <button onClick={onAgain} className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-saffron-300 to-saffron-500 font-black text-ink-900"><RotateCcw size={17} /> Play again</button>
      </div>
    </motion.div>
  )
}
