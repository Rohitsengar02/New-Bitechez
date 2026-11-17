import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Bell, ChevronDown, Search, Wifi, WifiOff, Lock, Store, Check, Building2, Plus, CornerDownLeft, Maximize2, CheckCircle2, Info, AlertTriangle, Delete, LogOut } from 'lucide-react'
import { useAccount } from '@/store/account'
import { useDirectory, checkPin, hashPin } from '@/store/directory'
import { isDesktop } from '@/lib/platform'
import { UpdatePill } from './DeviceSettings'
import { nav, bottomBar } from './nav'
import { usePos } from '@/store/pos'
import { outlets, staff } from '@/data/seed'
import { cn } from '@/lib/format'
import { spring, softSpring, IconButton, Avatar } from './ui'
import { canSee } from '@/lib/roles'
import { changeOutlet } from '@/lib/cloud'
import { useOutletStats, requestAddOutlet } from '@/lib/outlets'

export function Logo({ compact }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <motion.div whileHover={{ rotate: -8, scale: 1.05 }} transition={spring} className="relative grid size-9 place-items-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 shadow-(--shadow-glow)">
        <svg viewBox="0 0 24 24" className="size-5 text-white" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 4v7a3 3 0 0 0 3 3v6" />
          <path d="M9 4v4M12 4v7a3 3 0 0 1-3 3" />
          <path d="M18 20V4c-2 1-3 3.5-3 7h3" />
        </svg>
        <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-saffron-400 ring-2 ring-white" />
      </motion.div>
      {!compact && (
        <div className="leading-none">
          <div className="text-[19px] font-extrabold tracking-tight">
            Bite<span className="text-brand-500">Chez</span>
          </div>
          <div className="mt-0.5 text-[10px] font-bold tracking-[0.18em] text-ink-400">POS</div>
        </div>
      )}
    </div>
  )
}

function OutletSwitcher() {
  const { outletId, staffId, go, toast } = usePos()
  const account = useAccount((s) => s.account)
  const stats = useOutletStats((s) => s.stats)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState<{ id: string; name: string } | null>(null)
  const me = staff.find((x) => x.id === staffId)
  // Only the owner switches outlets. Everyone else just sees where they are.
  const isOwner = me?.role === 'Owner'
  const list = account ? account.outlets.map((o, i) => ({ id: o.id, name: o.name || account.restaurant.name, area: o.area || (i === 0 ? account.restaurant.city : `Outlet ${i + 1}`), suspended: o.status === 'suspended' })) : outlets.map((o) => ({ ...o, suspended: false }))
  const o = list.find((x) => x.id === outletId) ?? list[0]
  useEffect(() => {
    if (open && account) void useOutletStats.getState().load()
  }, [open, account])
  if (!o) return null
  const pick = async (x: { id: string; name: string }) => {
    setOpen(false)
    if (x.id === outletId) return
    setBusy(x)
    const r = await changeOutlet(x.id)
    setBusy(null)
    if (r.ok) toast({ title: `Now at ${x.name}`, body: 'Menu, tables and bills of this outlet are loaded.', tone: 'success' })
    else toast({ title: 'Could not switch outlet', body: r.error, tone: 'warn' })
  }
  const label = (
    <>
      <span className="grid size-8 place-items-center rounded-lg bg-brand-50 text-brand-600">
        <Store size={16} />
      </span>
      <span className="hidden leading-tight md:block">
        <span className="block max-w-44 truncate text-[13px] font-bold">{o.name}</span>
        <span className="block max-w-44 truncate text-[11px] text-ink-400">{o.area}</span>
      </span>
    </>
  )
  if (!isOwner || list.length < 1) return <div className="flex items-center gap-2.5 rounded-xl px-2 py-1.5">{label}</div>
  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} aria-label="Switch outlet" className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition hover:bg-ink-100">
        {label}
        {list.length > 1 && <span className="hidden rounded-md bg-ink-100 px-1.5 py-0.5 text-[10px] font-extrabold text-ink-500 lg:inline">{list.length}</span>}
        <motion.span animate={{ rotate: open ? 180 : 0 }} className="hidden sm:block">
          <ChevronDown size={15} className="text-ink-400" />
        </motion.span>
      </button>
      <AnimatePresence>
        {open && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
            <motion.div initial={{ opacity: 0, y: -6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.97 }} transition={spring} className="absolute top-12 left-0 z-40 w-[min(20rem,calc(100vw-1.5rem))] origin-top-left rounded-2xl bg-white p-1.5 shadow-(--shadow-lift) ring-1 ring-ink-100">
              <div className="flex items-center justify-between px-2.5 pt-1.5 pb-1">
                <span className="text-[11px] font-bold tracking-wide text-ink-400 uppercase">Your outlets</span>
                {account && <span className="text-[11px] font-semibold text-ink-400">Today’s sales</span>}
              </div>
              <div className="max-h-80 overflow-y-auto">
                {list.map((x) => {
                  const st = stats?.[x.id]
                  const here = x.id === outletId
                  return (
                    <button key={x.id} disabled={x.suspended} onClick={() => pick(x)} className={cn('flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-ink-50 disabled:opacity-50', here && 'bg-brand-50/60')}>
                      <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg', here ? 'bg-brand-500 text-white' : 'bg-ink-100 text-ink-600')}>
                        <Store size={15} />
                      </span>
                      <span className="min-w-0 flex-1 leading-tight">
                        <span className="block truncate text-[13px] font-semibold">{x.name}</span>
                        <span className="block truncate text-[11px] text-ink-400">{x.suspended ? 'Paused by BiteChez' : x.area}</span>
                      </span>
                      {account && st && <span className="tabular shrink-0 text-right text-[12px] leading-tight font-bold">₹{st.sales.toLocaleString('en-IN')}<span className="block text-[10px] font-semibold text-ink-400">{st.bills} bill{st.bills === 1 ? '' : 's'}</span></span>}
                      {here && <Check size={16} className="shrink-0 text-brand-500" />}
                    </button>
                  )
                })}
              </div>
              <div className="mt-1 grid grid-cols-2 gap-1 border-t border-ink-100 pt-1.5">
                <button onClick={() => (setOpen(false), go('outlets'))} className="flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-[12px] font-bold text-ink-600 hover:bg-ink-50"><Building2 size={14} /> Manage</button>
                <button onClick={() => (setOpen(false), requestAddOutlet(), go('outlets'))} className="flex items-center justify-center gap-1.5 rounded-xl bg-brand-50 px-2 py-2 text-[12px] font-bold text-brand-700 hover:bg-brand-100"><Plus size={14} /> Add outlet</button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {busy && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[90] grid place-items-center bg-white/70 backdrop-blur-md">
            <motion.div initial={{ scale: 0.9, y: 10 }} animate={{ scale: 1, y: 0 }} transition={spring} className="flex flex-col items-center gap-4 rounded-3xl bg-white px-10 py-8 text-center shadow-(--shadow-lift) ring-1 ring-ink-100">
              <div className="relative grid size-16 place-items-center">
                <motion.span animate={{ rotate: 360 }} transition={{ duration: 1.1, repeat: Infinity, ease: 'linear' }} className="absolute inset-0 rounded-full border-[3px] border-brand-100 border-t-brand-500" />
                <Store size={24} className="text-brand-600" />
              </div>
              <div>
                <div className="text-lg font-extrabold">Switching to {busy.name}</div>
                <div className="text-sm text-ink-500">Saving this outlet, then loading the next one…</div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function SyncChip() {
  const { online, setOnline, syncPending } = usePos()
  const cloud = useAccount((s) => !!s.account && !s.demo)
  return (
    <motion.button
      layout
      onClick={() => (cloud ? undefined : setOnline(!online))}
      title={cloud ? (online ? 'Synced with BiteChez cloud' : 'Offline: billing continues, changes upload when the internet is back') : 'Click to simulate going offline / online'}
      className={cn('flex h-9 items-center gap-2 rounded-full px-3 text-xs max-sm:px-2.5 font-bold ring-1 transition-colors', online ? 'bg-brand-50 text-brand-700 ring-brand-100' : 'bg-saffron-50 text-saffron-600 ring-saffron-100')}
    >
      <span className="relative flex size-2">
        <span className={cn('absolute inline-flex size-full animate-ping rounded-full opacity-60', online ? 'bg-brand-400' : 'bg-saffron-400')} />
        <span className={cn('relative inline-flex size-2 rounded-full', online ? 'bg-brand-500' : 'bg-saffron-500')} />
      </span>
      <span className="hidden sm:inline">{online ? <Wifi size={14} /> : <WifiOff size={14} />}</span>
      <span className="hidden sm:inline">{online ? 'Online' : 'Offline · billing on'}</span>
      {syncPending > 0 && <span className="tabular hidden rounded-full bg-white/80 px-1.5 text-[10px] md:inline" title="Changes queued for cloud sync">{syncPending} queued</span>}
    </motion.button>
  )
}

export function Header() {
  const { setPalette, staffId, lock, requests, kots, go } = usePos()
  // Staff can change under us (an outlet switch loads another team), so never assume a match.
  const me = staff.find((s) => s.id === staffId) ?? { name: 'Locked', role: '' }
  const alerts = requests.filter((r) => r.status === 'pending').length + kots.filter((k) => k.status === 'ready').length
  return (
    <header className="relative z-20 flex h-16 min-w-0 shrink-0 items-center max-lg:mt-[calc(var(--hdr-shift,0px)*-1)] gap-1.5 border-b border-ink-100 bg-white/85 px-3 backdrop-blur-xl sm:gap-3 sm:px-5" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      <Logo />
      <div className="mx-1 hidden h-8 w-px bg-ink-100 sm:block" />
      <OutletSwitcher />
      <button onClick={() => setPalette(true)} className="mx-auto hidden h-10 w-full max-w-md items-center gap-2.5 rounded-xl bg-ink-50 px-3.5 text-sm text-ink-400 ring-1 ring-ink-100 transition hover:bg-white hover:ring-ink-200 lg:flex">
        <Search size={16} />
        <span className="flex-1 text-left">Search items, screens, tables…</span>
        <kbd className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-bold text-ink-500 ring-1 ring-ink-200">Ctrl K</kbd>
      </button>
      <div className="ml-auto flex items-center gap-1 sm:gap-1.5 lg:ml-0">
        <IconButton label="Search" onClick={() => setPalette(true)} className="lg:hidden">
          <Search size={19} />
        </IconButton>
        <SyncChip />
        <UpdatePill />
        <IconButton label="Notifications" onClick={() => go('requests')} className="relative">
          <Bell size={19} />
          <AnimatePresence>
            {alerts > 0 && (
              <motion.span key={alerts} initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={spring} className="tabular absolute top-1 right-1 grid h-4 min-w-4 place-items-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white ring-2 ring-white">
                {alerts}
              </motion.span>
            )}
          </AnimatePresence>
        </IconButton>
        <IconButton label="Full screen" className="hidden md:grid" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}>
          <Maximize2 size={18} />
        </IconButton>
        <button onClick={lock} title="Lock and switch staff" className="group ml-1 flex items-center gap-2.5 rounded-xl py-1 pr-2 pl-1 transition hover:bg-ink-100">
          <Avatar name={me.name} />
          <span className="hidden text-left leading-tight xl:block">
            <span className="block text-[13px] font-bold">{me.name}</span>
            <span className="block text-[11px] text-ink-400">{me.role}</span>
          </span>
          <Lock size={14} className="hidden text-ink-300 group-hover:text-ink-600 sm:block" />
        </button>
      </div>
    </header>
  )
}

export function NavTabs() {
  const { screen, go, requests, kots, staffId } = usePos()
  const role = staff.find((s) => s.id === staffId)!
  const counts: Partial<Record<string, number>> = {
    requests: requests.filter((r) => r.status === 'pending').length,
    kitchen: kots.filter((k) => k.status === 'new').length
  }
  return (
    <nav className="no-scrollbar hidden h-14 shrink-0 items-center gap-1 overflow-x-auto border-b border-ink-100 bg-white px-5 lg:flex">
      {nav.filter((n) => !n.hidden && canSee(role, n.id)).map((n) => {
        const active = n.id === screen
        const Icon = n.icon
        return (
          <button key={n.id} onClick={() => go(n.id)} className={cn('relative flex h-10 shrink-0 items-center gap-2 rounded-xl px-3.5 text-[13.5px] font-semibold transition-colors', active ? 'text-white' : 'text-ink-600 hover:bg-ink-50 hover:text-ink-900')}>
            {active && <motion.span layoutId="nav-pill" transition={spring} className="absolute inset-0 rounded-xl bg-brand-500 shadow-(--shadow-glow)" />}
            <Icon size={17} className="relative" />
            <span className="relative">{n.label}</span>
            {!!counts[n.id] && <span className={cn('tabular relative grid h-5 min-w-5 place-items-center rounded-full px-1 text-[10px] font-bold', active ? 'bg-white/25 text-white' : 'bg-rose-500 text-white')}>{counts[n.id]}</span>}
          </button>
        )
      })}
    </nav>
  )
}

/** Phone and tablet navigation: a floating bottom bar with a "More" sheet. */
export function BottomBar() {
  const { screen, go, kots, staffId } = usePos()
  const role = staff.find((s) => s.id === staffId)!
  const [more, setMore] = useState(false)
  const visible = nav.filter((n) => canSee(role, n.id))
  const items = visible.filter((n) => bottomBar.includes(n.id))
  const inMore = !items.some((n) => n.id === screen)
  const newKots = kots.filter((k) => k.status === 'new').length
  return (
    <>
      <nav className="fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(0.6rem,env(safe-area-inset-bottom))] lg:hidden">
        <div className="mx-auto flex max-w-lg items-center justify-between rounded-[22px] bg-brand-900/95 p-1.5 shadow-2xl ring-1 ring-white/10 backdrop-blur-xl">
          {items.map((n) => {
            const active = screen === n.id
            const Icon = n.icon
            return (
              <button key={n.id} onClick={() => go(n.id)} className="relative flex h-14 flex-1 flex-col items-center justify-center gap-1 rounded-2xl">
                {active && <motion.span layoutId="bb-pill" transition={spring} className="absolute inset-0 rounded-2xl bg-brand-500" />}
                <motion.span animate={{ y: active ? -1 : 0, scale: active ? 1.08 : 1 }} transition={spring} className={cn('relative', active ? 'text-white' : 'text-ink-300')}>
                  <Icon size={21} />
                  {n.id === 'kitchen' && newKots > 0 && <span className="tabular absolute -top-1.5 -right-2.5 grid h-4 min-w-4 place-items-center rounded-full bg-saffron-400 px-1 text-[9px] font-bold text-ink-900">{newKots}</span>}
                </motion.span>
                <span className={cn('relative text-[10.5px] font-semibold', active ? 'text-white' : 'text-ink-400')}>{n.short}</span>
              </button>
            )
          })}
          <button onClick={() => setMore(true)} className="relative flex h-14 flex-1 flex-col items-center justify-center gap-1 rounded-2xl">
            {inMore && <motion.span layoutId="bb-pill" transition={spring} className="absolute inset-0 rounded-2xl bg-brand-500" />}
            <span className={cn('relative grid grid-cols-2 gap-0.5', inMore ? 'text-white' : 'text-ink-300')}>
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className="size-2 rounded-[3px] bg-current" />
              ))}
            </span>
            <span className={cn('relative text-[10.5px] font-semibold', inMore ? 'text-white' : 'text-ink-400')}>More</span>
          </button>
        </div>
      </nav>
      <AnimatePresence>
        {more && (
          <div className="fixed inset-0 z-40 flex items-end lg:hidden">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMore(false)} className="absolute inset-0 bg-ink-900/40 backdrop-blur-[2px]" />
            <motion.div drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }} onDragEnd={(_, i) => i.offset.y > 80 && setMore(false)} initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={softSpring} className="relative w-full rounded-t-[28px] bg-white px-4 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl">
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-ink-200" />
              <div className="mb-3 px-1 text-sm font-bold text-ink-500">All screens</div>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {visible.map((n, i) => {
                  const Icon = n.icon
                  const active = screen === n.id
                  return (
                    <motion.button
                      key={n.id}
                      initial={{ opacity: 0, y: 14 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ ...softSpring, delay: i * 0.025 }}
                      whileTap={{ scale: 0.94 }}
                      onClick={() => (go(n.id), setMore(false))}
                      className={cn('flex flex-col items-center gap-2 rounded-2xl p-3 text-center ring-1', active ? 'bg-brand-50 text-brand-700 ring-brand-200' : 'bg-ink-50 text-ink-700 ring-ink-100')}
                    >
                      <span className={cn('grid size-11 place-items-center rounded-xl', active ? 'bg-brand-500 text-white' : 'bg-white text-ink-600 shadow-sm')}>
                        <Icon size={20} />
                      </span>
                      <span className="text-xs font-semibold">{n.label}</span>
                    </motion.button>
                  )
                })}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  )
}

export function CommandPalette() {
  const { paletteOpen, setPalette, go, menu, addItem, tables, openTable } = usePos()
  const [q, setQ] = useState('')
  const [idx, setIdx] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (paletteOpen) {
      setQ('')
      setIdx(0)
      setTimeout(() => inputRef.current?.focus(), 30)
    }
  }, [paletteOpen])

  const results = useMemo(() => {
    const s = q.trim().toLowerCase()
    type R = { id: string; group: string; label: string; hint?: string; icon: React.ReactNode; run: () => void }
    const out: R[] = []
    const role = staff.find((x) => x.id === usePos.getState().staffId)!
    for (const n of nav)
      if (canSee(role, n.id) && (!s || n.label.toLowerCase().includes(s) || n.desc.toLowerCase().includes(s))) {
        const Icon = n.icon
        out.push({ id: n.id, group: 'Screens', label: n.label, hint: n.key, icon: <Icon size={16} />, run: () => go(n.id) })
      }
    if (s) {
      for (const m of menu)
        if (m.name.toLowerCase().includes(s) || m.code.toLowerCase() === s)
          out.push({ id: m.id, group: 'Add to cart', label: m.name, hint: m.code, icon: <span>{m.emoji}</span>, run: () => (addItem(m), go('pos')) })
      for (const t of tables)
        if (t.name.toLowerCase() === s || `table ${t.name}`.toLowerCase().includes(s))
          out.push({ id: t.id, group: 'Tables', label: `Open table ${t.name}`, hint: t.floor, icon: <span className="text-[11px] font-bold">{t.name}</span>, run: () => openTable(t.id) })
    }
    return out.slice(0, 12)
  }, [q, menu, tables, go, addItem, openTable])

  const run = (i: number) => {
    results[i]?.run()
    setPalette(false)
  }

  let lastGroup = ''
  return (
    <AnimatePresence>
      {paletteOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center p-3 pt-[12vh]">
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-ink-900/40 backdrop-blur-sm" onClick={() => setPalette(false)} />
          <motion.div initial={{ opacity: 0, y: -16, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -10, scale: 0.98 }} transition={spring} className="relative w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-ink-100">
            <div className="flex items-center gap-3 border-b border-ink-100 px-4">
              <Search size={18} className="text-ink-400" />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => (setQ(e.target.value), setIdx(0))}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') (e.preventDefault(), setIdx((i) => Math.min(i + 1, results.length - 1)))
                  if (e.key === 'ArrowUp') (e.preventDefault(), setIdx((i) => Math.max(i - 1, 0)))
                  if (e.key === 'Enter') run(idx)
                }}
                placeholder="Type a screen, item, short code or table…"
                className="h-14 flex-1 bg-transparent text-[15px] outline-none placeholder:text-ink-300"
              />
              <kbd className="rounded-md bg-ink-50 px-1.5 py-0.5 text-[10px] font-bold text-ink-400 ring-1 ring-ink-200">Esc</kbd>
            </div>
            <div className="scroll-thin max-h-[50vh] overflow-y-auto p-2">
              {results.length === 0 && <div className="py-10 text-center text-sm text-ink-400">No matches for “{q}”</div>}
              {results.map((r, i) => {
                const header = r.group !== lastGroup ? ((lastGroup = r.group), <div className="px-2.5 pt-2 pb-1 text-[11px] font-bold tracking-wide text-ink-400 uppercase">{r.group}</div>) : null
                return (
                  <div key={r.group + r.id}>
                    {header}
                    <button onMouseEnter={() => setIdx(i)} onClick={() => run(i)} className={cn('relative flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left text-sm', i === idx ? 'text-ink-900' : 'text-ink-600')}>
                      {i === idx && <motion.span layoutId="pal-hl" transition={spring} className="absolute inset-0 rounded-xl bg-brand-50 ring-1 ring-brand-100" />}
                      <span className="relative grid size-8 place-items-center rounded-lg bg-white text-ink-600 shadow-sm ring-1 ring-ink-100">{r.icon}</span>
                      <span className="relative flex-1 font-semibold">{r.label}</span>
                      {r.hint && <span className="relative rounded-md bg-ink-50 px-1.5 py-0.5 text-[10px] font-bold text-ink-400 ring-1 ring-ink-100">{r.hint}</span>}
                      {i === idx && <CornerDownLeft size={14} className="relative text-brand-500" />}
                    </button>
                  </div>
                )
              })}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

export function Toasts() {
  const { toasts, dismissToast } = usePos()
  const icons = { success: <CheckCircle2 size={18} className="text-brand-500" />, info: <Info size={18} className="text-brand-500" />, warn: <AlertTriangle size={18} className="text-saffron-500" /> }
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[4.5rem] z-[60] flex flex-col items-center gap-2 px-3 lg:top-[7.5rem] lg:right-5 lg:left-auto lg:items-end">
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.15 } }}
            transition={spring}
            onClick={() => dismissToast(t.id)}
            className="pointer-events-auto flex w-full max-w-sm cursor-pointer items-start gap-3 rounded-2xl bg-white p-3.5 shadow-(--shadow-lift) ring-1 ring-ink-100"
          >
            {icons[t.tone]}
            <div className="min-w-0">
              <div className="text-sm font-bold">{t.title}</div>
              {t.body && <div className="text-xs text-ink-500">{t.body}</div>}
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}

/** Staff PIN lock screen. The live demo uses 1234 for everyone. */
export function PinLock() {
  const { locked, unlock, staffId } = usePos()
  const [who, setWho] = useState(staffId)
  const [pin, setPin] = useState('')
  const [first, setFirst] = useState('')
  const [shake, setShake] = useState(0)
  const account = useAccount((s) => s.current())
  const demo = useAccount((s) => s.demo)
  const logout = useAccount((s) => s.logout)
  const dir = useDirectory((s) => s.staff)
  const team = account ? dir.filter((m) => m.active) : staff
  const member = account ? dir.find((m) => m.id === who) : undefined
  // The owner on a new device (or after a reset) picks a PIN here; the account login already proved who they are.
  const settingPin = !!account && !!member && !member.pinHash && member.role === 'Owner'

  useEffect(() => {
    if (account && team.length && !team.some((m) => m.id === who)) setWho(team.find((m) => m.role === 'Owner')?.id ?? team[0].id)
  }, [account, team, who])

  useEffect(() => {
    if (pin.length < 4) return
    let alive = true
    const fail = () => {
      setShake((x) => x + 1)
      setTimeout(() => setPin(''), 300)
    }
    void (async () => {
      if (settingPin && member) {
        if (!first) {
          if (/^(\d)\1{3}$/.test(pin) || pin === '1234') return fail()
          setFirst(pin)
          setPin('')
          return
        }
        if (pin !== first) return (setFirst(''), fail())
        useDirectory.getState().upsert({ ...member, pinHash: await hashPin(useDirectory.getState().salt, member.id, pin) })
        setFirst('')
        setTimeout(() => (unlock(who), setPin('')), 160)
        return
      }
      const ok = await checkPin(who, pin, !account)
      if (!alive) return
      if (ok) setTimeout(() => (unlock(who), setPin('')), 160)
      else fail()
    })()
    return () => {
      alive = false
    }
  }, [pin, who, unlock, account, settingPin, member, first])

  useEffect(() => {
    if (!locked) return
    const k = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) setPin((p) => (p.length < 4 ? p + e.key : p))
      if (e.key === 'Backspace') setPin((p) => p.slice(0, -1))
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [locked])

  return (
    <AnimatePresence>
      {locked && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 1.02 }} transition={{ duration: 0.25 }} className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-gradient-to-br from-brand-700 via-brand-800 to-ink-900 p-4">
          <div className="pointer-events-none absolute -top-40 -left-40 size-[480px] rounded-full bg-brand-400/30 blur-3xl" />
          <div className="pointer-events-none absolute -right-32 -bottom-32 size-[420px] rounded-full bg-saffron-400/20 blur-3xl" />
          <motion.div initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={softSpring} className="relative w-full max-w-sm rounded-[28px] bg-white/95 p-6 shadow-2xl backdrop-blur">
            <div className="mb-5 flex justify-center">
              <Logo />
            </div>
            <div className="no-scrollbar -mx-1 mb-5 flex gap-2 overflow-x-auto px-1 pb-1">
              {team.map((s) => (
                <button key={s.id} onClick={() => (setWho(s.id), setPin(''), setFirst(''))} className={cn('flex w-[72px] shrink-0 flex-col items-center gap-1.5 rounded-2xl p-2 transition', who === s.id ? 'bg-brand-50 ring-2 ring-brand-400' : 'hover:bg-ink-50')}>
                  <Avatar name={s.name} className="size-11 text-sm" />
                  <span className="w-full truncate text-[11px] font-semibold">{s.name.split(' ')[0]}</span>
                  <span className="text-[10px] text-ink-400">{s.role}</span>
                </button>
              ))}
            </div>
            <motion.div key={shake} animate={shake ? { x: [0, -10, 10, -8, 8, 0] } : {}} transition={{ duration: 0.35 }} className="mb-5 flex justify-center gap-3">
              {[0, 1, 2, 3].map((i) => (
                <motion.span key={i} animate={{ scale: pin.length > i ? 1.15 : 1 }} transition={spring} className={cn('size-3.5 rounded-full transition-colors', pin.length > i ? 'bg-brand-500' : 'bg-ink-200')} />
              ))}
            </motion.div>
            <div className="grid grid-cols-3 gap-2">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((k) =>
                k === '' ? (
                  <span key="blank" />
                ) : (
                  <motion.button key={k} whileTap={{ scale: 0.9 }} transition={spring} onClick={() => setPin((p) => (k === 'del' ? p.slice(0, -1) : p.length < 4 ? p + k : p))} className="grid h-14 place-items-center rounded-2xl bg-ink-50 text-xl font-bold text-ink-800 transition-colors hover:bg-ink-100">
                    {k === 'del' ? <Delete size={20} /> : k}
                  </motion.button>
                )
              )}
            </div>
            <p className="mt-4 text-center text-xs text-ink-400">
              {settingPin ? (first ? 'Enter the same PIN again to confirm' : 'Choose a 4-digit PIN for this counter') : account ? 'Enter your 4-digit PIN' : 'Enter your 4-digit PIN · demo PIN 1234'}
            </p>
            {(account || (demo && !isDesktop)) && (
              <button onClick={() => (logout(), (location.hash = account ? '/login' : '/'))} className="mx-auto mt-3 flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-ink-500 hover:bg-ink-50 hover:text-ink-800">
                <LogOut size={13} /> {account ? `Sign out of ${account.restaurant.name}` : 'Leave demo'}
              </button>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
