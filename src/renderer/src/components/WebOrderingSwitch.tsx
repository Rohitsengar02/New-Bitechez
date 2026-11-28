import { useCallback, useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Globe, Pause, Play, Loader2, Clock, ExternalLink, Zap } from 'lucide-react'
import { useAccount } from '@/store/account'
import { usePos } from '@/store/pos'
import { api } from '@/lib/api'
import { Toggle } from './ui'
import { cn } from '@/lib/format'
import { useNow } from '@/lib/useNow'

// The owner's live switch for website orders: on or off, pause for a while (kitchen rush, gas cylinder change),
// and whether paid orders skip the Accept popup. It saves at once, so it never waits for the website editor's Save.

type State = { published: boolean; url: string; enabled: boolean; pausedUntil: number; taking: boolean; reason: string | null; autoAccept: boolean; customHours: boolean }
const PAUSES: [number, string][] = [[15, '15 min'], [30, '30 min'], [60, '1 hour'], [120, '2 hours']]
const time = (t: number) => new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })

export function WebOrderingSwitch({ compact, onChange }: { compact?: boolean; onChange?: () => void }) {
  const token = useAccount((s) => s.account?.token)
  const role = useAccount((s) => s.account?.owner.role)
  const toast = usePos((s) => s.toast)
  const go = usePos((s) => s.go)
  const [st, setSt] = useState<State | null>(null)
  const [busy, setBusy] = useState('')
  const now = useNow(20_000)

  const load = useCallback(() => {
    if (!token) return
    api<State>('GET', '/api/me/site/ordering', { token }).then(setSt).catch(() => {})
  }, [token])
  useEffect(() => {
    load()
    const t = setInterval(load, 60_000)
    return () => clearInterval(t)
  }, [load])
  // A pause that just ran out: show "Taking orders" again without waiting for the next check.
  useEffect(() => {
    if (st?.pausedUntil && st.pausedUntil <= now) load()
  }, [now, st?.pausedUntil, load])

  if (!token || !st) return null
  const canEdit = !role || role === 'owner' || role === 'manager'
  const save = async (k: string, body: Record<string, unknown>, ok: string) => {
    setBusy(k)
    try {
      setSt(await api<State>('PUT', '/api/me/site/ordering', { token, body }))
      toast({ title: ok, tone: 'success' })
      onChange?.()
    } catch (e) {
      toast({ title: 'Could not change website ordering', body: (e as Error).message, tone: 'warn' })
    } finally {
      setBusy('')
    }
  }
  const paused = st.pausedUntil > now
  const status = !st.published
    ? { label: 'Website not published', tone: 'bg-ink-100 text-ink-600', dot: 'bg-ink-400' }
    : !st.enabled
      ? { label: 'Switched off', tone: 'bg-ink-100 text-ink-600', dot: 'bg-ink-400' }
      : paused
        ? { label: `Paused till ${time(st.pausedUntil)}`, tone: 'bg-saffron-50 text-saffron-700', dot: 'bg-saffron-500' }
        : st.reason === 'no_gateway'
          ? { label: 'Connect online payments', tone: 'bg-saffron-50 text-saffron-700', dot: 'bg-saffron-500' }
          : st.reason === 'closed_hours'
            ? { label: 'Outside ordering hours', tone: 'bg-ink-100 text-ink-600', dot: 'bg-ink-400' }
            : { label: 'Taking orders', tone: 'bg-brand-50 text-brand-700', dot: 'bg-brand-500' }

  return (
    <div className={cn('card p-4', compact && 'p-3.5')}>
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-saffron-400 text-ink-900"><Globe size={19} /></span>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-extrabold">Website orders</div>
          <span className={cn('mt-0.5 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-bold', status.tone)}>
            <span className="relative flex size-1.5">{status.label === 'Taking orders' && <span className={cn('absolute inline-flex size-full animate-ping rounded-full opacity-70', status.dot)} />}<span className={cn('relative inline-flex size-1.5 rounded-full', status.dot)} /></span>
            {status.label}
          </span>
        </div>
        {busy === 'enabled' ? <Loader2 size={18} className="animate-spin text-ink-400" /> : <Toggle on={st.enabled} onChange={(v) => canEdit && save('enabled', { enabled: v }, v ? 'Website ordering is on' : 'Website ordering is off. Guests can still see the menu.')} label="Website ordering" />}
      </div>

      <AnimatePresence initial={false}>
        {st.enabled && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {paused ? (
                <button disabled={!canEdit || !!busy} onClick={() => save('resume', { pauseMins: 0 }, 'Taking website orders again')} className="flex h-8 items-center gap-1.5 rounded-lg bg-brand-500 px-3 text-xs font-bold text-white hover:bg-brand-600">
                  {busy === 'resume' ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />} Resume now
                </button>
              ) : (
                <span className="flex items-center gap-1 text-xs font-semibold text-ink-500"><Pause size={13} /> Pause for</span>
              )}
              {PAUSES.map(([m, l]) => (
                <button key={m} disabled={!canEdit || !!busy} onClick={() => save(`p${m}`, { pauseMins: m }, `Website orders paused for ${l}`)} className="flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-bold text-ink-700 ring-1 ring-ink-200 hover:bg-ink-50 disabled:opacity-50">
                  {busy === `p${m}` && <Loader2 size={12} className="animate-spin" />}{paused ? `+${l}` : l}
                </button>
              ))}
            </div>
            <label className="mt-3 flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 ring-1 ring-ink-100">
              <span className="min-w-0"><span className="flex items-center gap-1.5 text-[13px] font-semibold"><Zap size={14} className="text-saffron-500" /> Accept by themselves</span><span className="block text-[11px] text-ink-500">Paid orders go straight to the kitchen, without the Accept popup</span></span>
              {busy === 'auto' ? <Loader2 size={16} className="animate-spin text-ink-400" /> : <Toggle on={st.autoAccept} onChange={(v) => canEdit && save('auto', { autoAccept: v }, v ? 'Website orders will be accepted by themselves' : 'Website orders will ask to be accepted')} label="Auto-accept website orders" />}
            </label>
          </motion.div>
        )}
      </AnimatePresence>
      {!compact ? null : (
        <div className="mt-3 flex flex-wrap gap-3 text-[11.5px] font-semibold">
          <button onClick={() => go('website', 'ordering')} className="flex items-center gap-1 text-brand-700"><Clock size={12} /> Ordering hours</button>
          {st.published && <a href={st.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-ink-500"><ExternalLink size={12} /> Open website</a>}
        </div>
      )}
      {!canEdit && <p className="mt-2 text-[11px] text-ink-400">Only the owner or a manager can change this.</p>}
    </div>
  )
}
