import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Store, Plus, Pencil, ArrowRightLeft, MapPin, Phone, FileText, Receipt, IndianRupee, Clock, MonitorSmartphone, UtensilsCrossed, Armchair, Users, Crown, Loader2, AlertCircle, Check, RefreshCw, Copy } from 'lucide-react'
import { useAccount, errMsg } from '@/store/account'
import { usePos } from '@/store/pos'
import { outlets as demoOutlets } from '@/data/seed'
import { changeOutlet } from '@/lib/cloud'
import { useOutletStats, addOutlet, updateOutlet, takeAddRequest, type CopyPart, type OutletForm, type OutletStat } from '@/lib/outlets'
import { Page, Button, Badge, Modal, Field, StatCard, inputCls, softSpring } from '@/components/ui'
import { cn, inr } from '@/lib/format'

// More tools > Outlets: the owner adds outlets, edits their bill details, sees how each one is doing
// today and jumps between them in one click.

type Row = { id: string; name: string; area: string; address: string; phone: string; gstin: string; suspended: boolean; reason: string | null }

const ago = (ms: number | null) => {
  if (!ms) return 'Not opened yet'
  const m = Math.round((Date.now() - ms) / 60000)
  if (m < 2) return 'Active now'
  if (m < 60) return `Active ${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `Active ${h} h ago`
  return `Active ${Math.round(h / 24)} d ago`
}

const copyParts: { id: CopyPart; label: string; hint: string; icon: typeof Store }[] = [
  { id: 'menu', label: 'Menu & categories', hint: 'Items, prices, photos', icon: UtensilsCrossed },
  { id: 'tables', label: 'Floors & tables', hint: 'Same layout, all free', icon: Armchair },
  { id: 'team', label: 'Team & PINs', hint: 'Same people can sign in', icon: Users },
  { id: 'printers', label: 'Printers', hint: 'KOT and bill routing', icon: Receipt },
  { id: 'settings', label: 'Bill settings', hint: 'Footer, GST, service charge', icon: FileText }
]

const blank: OutletForm = { name: '', area: '', address: '', phone: '', gstin: '' }

function OutletModal({ open, onClose, edit, rows, current }: { open: boolean; onClose: () => void; edit: Row | null; rows: Row[]; current: string }) {
  const toast = usePos((s) => s.toast)
  const [f, setF] = useState<OutletForm>(blank)
  const [copyFrom, setCopyFrom] = useState('')
  const [copy, setCopy] = useState<CopyPart[]>(['menu', 'tables', 'team', 'printers', 'settings'])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [made, setMade] = useState<{ id: string; name: string } | null>(null)
  useEffect(() => {
    if (!open) return
    setErr('')
    setMade(null)
    setF(edit ? { name: edit.name, area: edit.area, address: edit.address, phone: edit.phone, gstin: edit.gstin } : blank)
    setCopyFrom(edit ? '' : current)
  }, [open, edit, current])
  const set = (k: keyof OutletForm) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: k === 'gstin' ? e.target.value.toUpperCase() : e.target.value }))
  const gstOk = !f.gstin || /^\d{2}[A-Z0-9]{13}$/.test(f.gstin)
  const save = async () => {
    setBusy(true)
    setErr('')
    try {
      if (edit) {
        await updateOutlet(edit.id, f)
        toast({ title: 'Outlet saved', body: f.name, tone: 'success' })
        onClose()
      } else {
        const o = await addOutlet({ ...f, copyFrom: copyFrom || undefined, copy: copyFrom ? copy : [] })
        if (o) setMade({ id: o.id, name: o.name })
      }
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  const go = async () => {
    if (!made) return
    onClose()
    const r = await changeOutlet(made.id)
    if (!r.ok) toast({ title: 'Could not switch outlet', body: r.error, tone: 'warn' })
  }
  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      title={made ? 'Outlet added' : edit ? `Edit ${edit.name}` : 'Add an outlet'}
      wide={!edit && !made}
      footer={
        made ? (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button tone="ghost" onClick={onClose}>Stay here</Button>
            <Button tone="primary" onClick={go}><ArrowRightLeft size={16} /> Switch to {made.name}</Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button tone="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button tone="primary" onClick={save} disabled={busy || f.name.trim().length < 2 || !gstOk}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} {edit ? 'Save' : 'Add outlet'}</Button>
          </div>
        )
      }
    >
      {made ? (
        <div className="flex flex-col items-center py-4 text-center">
          <motion.span initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 14 }} className="grid size-16 place-items-center rounded-2xl bg-brand-500 text-white shadow-(--shadow-glow)"><Store size={30} /></motion.span>
          <div className="mt-4 text-lg font-extrabold">{made.name} is ready</div>
          <p className="mt-1 max-w-sm text-sm text-ink-500">{copyFrom && copy.length ? 'It starts with a copy of the parts you picked. Changes in one outlet stay in that outlet.' : 'It starts empty. Switch to it to add the menu and tables.'}</p>
        </div>
      ) : (
        <div className={cn('grid gap-5', !edit && 'md:grid-cols-[1fr_1fr]')}>
          <div className="space-y-3">
            <Field label="Outlet name"><input autoFocus value={f.name} onChange={set('name')} placeholder="For example Spice Yard, Koramangala" className={inputCls} /></Field>
            <Field label="Area or locality"><input value={f.area} onChange={set('area')} placeholder="Koramangala, Bengaluru" className={inputCls} /></Field>
            <Field label="Full address" hint="Printed on this outlet's bills"><input value={f.address} onChange={set('address')} placeholder="Shop 4, 80 Feet Road, Bengaluru 560034" className={inputCls} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Phone"><input inputMode="tel" value={f.phone} onChange={set('phone')} placeholder="+91 98xxx xxxxx" className={inputCls} /></Field>
              <Field label="GSTIN" hint={gstOk ? 'Optional' : '15 characters, like 29ABCDE1234F1Z5'}><input value={f.gstin} onChange={set('gstin')} maxLength={15} placeholder="Optional" className={cn(inputCls, !gstOk && 'ring-rose-300')} /></Field>
            </div>
          </div>
          {!edit && (
            <div className="space-y-3">
              <Field label="Start with" group>
                <div className="space-y-1.5">
                  <button type="button" onClick={() => setCopyFrom('')} className={cn('flex w-full items-center gap-3 rounded-xl p-2.5 text-left text-sm ring-1 transition', !copyFrom ? 'bg-brand-50 ring-2 ring-brand-400' : 'ring-ink-200 hover:ring-ink-300')}>
                    <span className="grid size-8 place-items-center rounded-lg bg-white text-ink-500 ring-1 ring-ink-100"><Plus size={15} /></span>
                    <span className="flex-1"><span className="block font-bold">An empty outlet</span><span className="block text-xs text-ink-400">Set up the menu and tables from scratch</span></span>
                  </button>
                  {rows.map((r) => (
                    <button key={r.id} type="button" onClick={() => setCopyFrom(r.id)} className={cn('flex w-full items-center gap-3 rounded-xl p-2.5 text-left text-sm ring-1 transition', copyFrom === r.id ? 'bg-brand-50 ring-2 ring-brand-400' : 'ring-ink-200 hover:ring-ink-300')}>
                      <span className="grid size-8 place-items-center rounded-lg bg-white text-brand-600 ring-1 ring-ink-100"><Copy size={15} /></span>
                      <span className="min-w-0 flex-1"><span className="block truncate font-bold">A copy of {r.name}</span><span className="block truncate text-xs text-ink-400">{r.area || 'Same menu, layout and team'}</span></span>
                    </button>
                  ))}
                </div>
              </Field>
              <AnimatePresence initial={false}>
                {copyFrom && (
                  <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                    <div className="grid gap-1.5 rounded-2xl bg-ink-50 p-2 ring-1 ring-ink-100">
                      {copyParts.map((p) => {
                        const on = copy.includes(p.id)
                        return (
                          <label key={p.id} className="flex cursor-pointer items-center gap-3 rounded-xl bg-white px-3 py-2 ring-1 ring-ink-100">
                            <input type="checkbox" checked={on} onChange={() => setCopy((c) => (on ? c.filter((x) => x !== p.id) : [...c, p.id]))} className="size-4 accent-brand-500" />
                            <p.icon size={16} className="text-brand-600" />
                            <span className="flex-1 text-sm"><span className="font-bold">{p.label}</span> <span className="text-xs text-ink-400">· {p.hint}</span></span>
                          </label>
                        )
                      })}
                    </div>
                    <p className="mt-2 text-xs text-ink-400">Bills, orders, customers and stock are never copied. Each outlet keeps its own.</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
          {err && <div className="flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-700 md:col-span-2"><AlertCircle size={16} className="mt-0.5 shrink-0" />{err}</div>}
        </div>
      )}
    </Modal>
  )
}

function OutletCard({ r, st, here, max, index, onEdit, onSwitch, busy, canEdit }: { r: Row; st?: OutletStat; here: boolean; max: number; index: number; onEdit: () => void; onSwitch: () => void; busy: boolean; canEdit: boolean }) {
  const share = st && max > 0 ? Math.max(4, Math.round((st.sales / max) * 100)) : 0
  return (
    <motion.div layout initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ ...softSpring, delay: index * 0.04 }} className={cn('card relative flex flex-col overflow-hidden p-4 sm:p-5', here && 'ring-2 ring-brand-400')}>
      {here && <span aria-hidden className="pointer-events-none absolute -top-14 -right-14 size-36 rounded-full bg-brand-400/15" />}
      <div className="relative flex items-start gap-3">
        <span className={cn('grid size-12 shrink-0 place-items-center rounded-2xl', here ? 'bg-brand-500 text-white shadow-(--shadow-glow)' : 'bg-brand-50 text-brand-600')}><Store size={22} /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-lg font-extrabold">{r.name}</span>
            {here && <Badge tone="green" dot>You are here</Badge>}
            {r.suspended && <Badge tone="red">Paused</Badge>}
          </div>
          <div className="truncate text-xs text-ink-500">{r.area || 'No area set'}</div>
          <div className="mt-0.5 flex items-center gap-1 text-[11px] text-ink-400"><Clock size={11} /> {st ? ago(st.lastSync) : '…'}{st && st.counters > 0 && <> · <MonitorSmartphone size={11} /> {st.counters} counter{st.counters === 1 ? '' : 's'}</>}</div>
        </div>
      </div>

      <div className="relative mt-4 grid grid-cols-3 gap-2">
        {[
          { l: 'Net sales today', v: st ? inr(st.sales) : '—' },
          { l: 'Bills today', v: st ? String(st.bills) : '—' },
          { l: 'Open now', v: st ? (st.openOrders ? `${st.openOrders} · ${inr(st.openValue)}` : '0') : '—' }
        ].map((x) => (
          <div key={x.l} className="rounded-xl bg-ink-50 px-2.5 py-2">
            <div className="truncate text-[10px] font-semibold text-ink-400">{x.l}</div>
            <div className="tabular truncate text-[15px] font-extrabold">{x.v}</div>
          </div>
        ))}
      </div>
      <div className="relative mt-2 h-1.5 overflow-hidden rounded-full bg-ink-100" title="Share of today's sales across outlets">
        <motion.div initial={{ width: 0 }} animate={{ width: `${share}%` }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }} className="h-full rounded-full bg-gradient-to-r from-brand-400 to-brand-600" />
      </div>

      <div className="relative mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-500">
        <span className="flex items-center gap-1"><UtensilsCrossed size={11} /> {st?.menuItems ?? '—'} items</span>
        <span className="flex items-center gap-1"><Armchair size={11} /> {st?.tables ?? '—'} tables</span>
        <span className="flex items-center gap-1"><Users size={11} /> {st?.staff ?? '—'} staff</span>
      </div>
      <div className="relative mt-3 space-y-1 border-t border-ink-100 pt-3 text-xs text-ink-600">
        <div className="flex items-start gap-1.5"><MapPin size={13} className="mt-px shrink-0 text-ink-400" /><span className="line-clamp-2">{r.address || <span className="text-ink-400">Add the address printed on bills</span>}</span></div>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <span className="flex items-center gap-1.5"><Phone size={13} className="text-ink-400" />{r.phone || <span className="text-ink-400">No phone</span>}</span>
          <span className="flex items-center gap-1.5"><FileText size={13} className="text-ink-400" />{r.gstin ? <span className="font-mono">{r.gstin}</span> : <span className="text-ink-400">No GSTIN</span>}</span>
        </div>
      </div>
      <div className="relative mt-4 flex gap-2 pt-1">
        {canEdit && <Button size="sm" tone="secondary" onClick={onEdit} className="flex-1"><Pencil size={14} /> Edit</Button>}
        {!here && <Button size="sm" tone="primary" onClick={onSwitch} disabled={busy || r.suspended} className="flex-1">{busy ? <Loader2 size={14} className="animate-spin" /> : <ArrowRightLeft size={14} />} Switch here</Button>}
      </div>
    </motion.div>
  )
}

export default function Outlets() {
  const account = useAccount((s) => s.account)
  const { outletId, toast, go } = usePos()
  const { stats, load } = useOutletStats()
  const [modal, setModal] = useState<{ edit: Row | null } | null>(null)
  const [switching, setSwitching] = useState('')
  useEffect(() => {
    void load(true)
    if (takeAddRequest()) setModal({ edit: null })
    const t = setInterval(() => document.visibilityState === 'visible' && void load(true), 30_000)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account?.token])

  const rows: Row[] = account
    ? account.outlets.map((o, i) => ({ id: o.id, name: o.name || account.restaurant.name, area: o.area || (i === 0 ? account.restaurant.city : ''), address: o.address ?? '', phone: o.phone ?? '', gstin: o.gstin ?? '', suspended: o.status === 'suspended', reason: o.suspend_reason }))
    : demoOutlets.map((o) => ({ id: o.id, name: o.name, area: o.area, address: '', phone: '', gstin: '', suspended: false, reason: null }))
  const limit = account?.plan?.limits.outlets ?? null
  const atLimit = limit !== null && rows.length >= limit
  const isOwner = !account || account.owner.role === 'owner'
  const all = Object.values(stats ?? {})
  const sum = (k: keyof OutletStat) => all.reduce((s, x) => s + (Number(x[k]) || 0), 0)
  const max = Math.max(0, ...all.map((x) => x.sales))
  const doSwitch = async (r: Row) => {
    setSwitching(r.id)
    const res = await changeOutlet(r.id)
    setSwitching('')
    if (res.ok) toast({ title: `Now at ${r.name}`, tone: 'success' })
    else toast({ title: 'Could not switch outlet', body: res.error, tone: 'warn' })
  }

  return (
    <Page title="Outlets" actions={account ? <Button onClick={() => void load(true)}><RefreshCw size={15} /> <span className="hidden sm:inline">Refresh</span></Button> : undefined}>
      <div className="mx-auto w-full max-w-6xl space-y-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard index={0} label="Outlets" value={rows.length} icon={<Store size={20} />} sub={limit === null ? 'Unlimited on your plan' : `${rows.length} of ${limit} on ${account?.plan?.name ?? 'your'} plan`} />
          <StatCard index={1} label="Net sales today" value={sum('sales')} format={(n) => inr(Math.round(n))} icon={<IndianRupee size={20} />} tone="amber" sub="All outlets" />
          <StatCard index={2} label="Bills today" value={sum('bills')} icon={<Receipt size={20} />} tone="blue" />
          <StatCard index={3} label="Open orders now" value={sum('openOrders')} icon={<Clock size={20} />} tone="violet" sub={all.length ? `${inr(sum('openValue'))} on tables` : undefined} />
        </div>

        {!account && <div className="rounded-xl bg-saffron-50 p-3 text-sm text-ink-700 ring-1 ring-saffron-100">This is the live demo. Sign in with your restaurant to add real outlets.</div>}
        {account && !isOwner && <div className="rounded-xl bg-saffron-50 p-3 text-sm text-ink-700 ring-1 ring-saffron-100">Only the restaurant owner can add or change outlets.</div>}

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((r, i) => (
            <OutletCard key={r.id} r={r} st={stats?.[r.id]} here={r.id === outletId} max={max} index={i} busy={switching === r.id} canEdit={!!account && isOwner} onEdit={() => setModal({ edit: r })} onSwitch={() => doSwitch(r)} />
          ))}
          {account && isOwner && (
            <motion.button
              layout
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...softSpring, delay: rows.length * 0.04 }}
              whileHover={atLimit ? undefined : { y: -3 }}
              onClick={() => (atLimit ? go('subscription') : setModal({ edit: null }))}
              className="flex min-h-64 flex-col items-center justify-center gap-3 rounded-[var(--radius-card,1.25rem)] border-2 border-dashed border-ink-200 bg-white/50 p-6 text-center transition hover:border-brand-300 hover:bg-brand-50/40"
            >
              <span className={cn('grid size-14 place-items-center rounded-2xl', atLimit ? 'bg-saffron-50 text-saffron-600' : 'bg-brand-50 text-brand-600')}>{atLimit ? <Crown size={26} /> : <Plus size={26} />}</span>
              <span className="text-base font-extrabold">{atLimit ? 'Need another outlet?' : 'Add an outlet'}</span>
              <span className="max-w-60 text-sm text-ink-500">{atLimit ? `Your ${account.plan?.name ?? ''} plan includes ${limit} outlet${limit === 1 ? '' : 's'}. Upgrade to open more.` : 'Start empty or copy the menu, tables and team from an outlet you already run.'}</span>
              {atLimit && <span className="rounded-full bg-saffron-400 px-3 py-1 text-xs font-extrabold text-ink-900">See plans</span>}
            </motion.button>
          )}
        </div>
      </div>
      <OutletModal open={!!modal} onClose={() => setModal(null)} edit={modal?.edit ?? null} rows={rows} current={outletId} />
    </Page>
  )
}
