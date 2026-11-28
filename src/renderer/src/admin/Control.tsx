import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { motion } from 'motion/react'
import {
  Rocket, UploadCloud, Pause, Play, Undo2, Trash2, Pencil, Plus, Loader2, CheckCircle2, AlertTriangle, MonitorDown, Wrench, Clock, Send, ShieldAlert, LogOut, Lock, Unlock,
  Ban, KeyRound, RefreshCw, Siren, Megaphone, Globe2, Monitor, Smartphone, QrCode, IndianRupee, TrendingUp, TrendingDown, Users, Ticket, PauseCircle, Gift, FileText,
  CalendarPlus, BellRing, HardDrive, Share2, Sparkles, Check, X, Search,
  TimerOff
} from 'lucide-react'
import { Button, Modal, Field, inputCls, Badge, StatCard, Toggle, Segmented } from '@/components/ui'
import { cn } from '@/lib/format'
import { apiBase } from '@/lib/api'
import { uploadFile, fmtBytes } from '@/lib/media'
import { MediaLibrary } from '@/components/MediaLibrary'
import { useAdmin, useQuery, useDebounced, aapi, act, can, date, rel, rupees, Loading, ErrorBox, PageHead, DataTable, adminGo } from './kit'
import { usePlansList } from './Restaurants'

// Admin control center: desktop app updates, maintenance mode, security center with the kill switch,
// subscriptions and coupons, guest referrals and the R2 media storage.

const toLocal = (iso: string | null | undefined) => {
  if (!iso) return ''
  const d = new Date(iso)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
const fromLocal = (v: string) => (v ? new Date(v).toISOString() : null)
const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean)

function LT({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-ink-700"><Toggle on={on} onChange={onChange} label={label} />{label}</label>
}

function Card({ title, icon, right, children, className }: { title?: ReactNode; icon?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn('card p-4', className)}>
      {title && (
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold">{icon && <span className="text-brand-600">{icon}</span>}{title}</div>
          {right}
        </div>
      )}
      {children}
    </div>
  )
}

function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: [T, string, number?][] }) {
  return (
    <div className="no-scrollbar mb-3 flex gap-1 overflow-x-auto rounded-xl bg-white p-1 ring-1 ring-ink-100">
      {items.map(([k, label, n]) => (
        <button key={k} onClick={() => onChange(k)} className={cn('relative flex-1 rounded-lg px-3 py-2 text-sm font-bold whitespace-nowrap transition', value === k ? 'text-brand-700' : 'text-ink-500 hover:text-ink-800')}>
          {value === k && <motion.span layoutId="ctl-tab" className="absolute inset-0 rounded-lg bg-brand-50" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
          <span className="relative">{label} {n !== undefined && <span className="text-ink-300">{n}</span>}</span>
        </button>
      ))}
    </div>
  )
}

/** Opens an admin-only HTML page (GST invoice) in a new tab. */
async function openAuthed(path: string) {
  const s = useAdmin.getState().session
  const w = window.open('', '_blank')
  const r = await fetch(`${apiBase()}${path}`, { headers: { Authorization: `Bearer ${s?.token}` } })
  const html = await r.text()
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }))
  if (w) w.location.href = url
  else window.open(url, '_blank')
}

// ====================================================================== desktop app updates

type Release = {
  id: string; version: string; title: string; notes: string; features: string[]; fixes: string[]; fileId: string | null; fileName: string; bytes: number; sha512: string
  mandatory: boolean; enforceAt: string | null; minVersion: string | null; releaseAt: string | null; target: 'all' | 'selected'; outlets: string[]; status: 'draft' | 'live' | 'paused' | 'rolled_back'
  createdAt: string; updatedAt: string; createdBy: string | null
}
type ReleasesRes = { releases: Release[]; versions: { v: string; n: number }[]; statuses: { s: string; n: number }[]; failed: { id: string; name: string; app_version: string; update_version: string; update_error: string; last_seen: string; restaurant: string }[]; storage: boolean }
const relTone = { draft: 'gray', live: 'green', paused: 'amber', rolled_back: 'red' } as const

export function UpdatesPage() {
  const { data, error, loading, reload } = useQuery<ReleasesRes>('/releases')
  const [edit, setEdit] = useState<Partial<Release> | null>(null)
  if (error && !data) return <ErrorBox msg={error} retry={reload} />
  if (loading && !data) return <Loading />
  if (!data) return null
  const live = data.releases.find((r) => r.status === 'live')
  const devices = data.versions.reduce((a, v) => a + v.n, 0)
  const onLatest = live ? data.versions.find((v) => v.v === live.version)?.n ?? 0 : 0
  const st = (k: string) => data.statuses.find((s) => s.s === k)?.n ?? 0
  const mgr = can('manager')
  const setStatus = async (r: Release, status: Release['status'], label: string) => {
    if (await act(() => aapi('POST', `/releases/${r.id}/status`, { status }), label)) void reload()
  }
  return (
    <>
      <PageHead title="Desktop app updates" sub="Ship new BiteChez POS versions to every counter, or only to the outlets you pick." actions={mgr && <Button tone="primary" onClick={() => setEdit({ target: 'all', mandatory: false, features: [], fixes: [] })}><Plus size={16} /> New release</Button>} />
      {!data.storage && <div className="mb-4 flex items-start gap-2 rounded-2xl bg-saffron-50 p-3 text-sm text-saffron-800 ring-1 ring-saffron-100"><AlertTriangle size={18} className="shrink-0" /> Cloudflare R2 is not set up on the server, so installers cannot be uploaded yet. Add the R2 settings to the server .env and restart.</div>}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard index={0} label="Live version" value={0} format={() => live?.version ?? 'None'} icon={<Rocket size={20} />} sub={live ? `${live.mandatory ? 'Mandatory' : 'Optional'} · ${date(live.updatedAt)}` : 'No release is live'} />
        <StatCard index={1} label="Counters on it" value={devices ? Math.round((onLatest / devices) * 100) : 0} format={(n) => `${Math.round(n)}%`} icon={<MonitorDown size={20} />} tone="blue" sub={`${onLatest} of ${devices} seen in 30 days`} />
        <StatCard index={2} label="Updating now" value={st('downloading') + st('ready') + st('installing')} icon={<RefreshCw size={20} />} tone="amber" sub={`${st('installed')} installed this week`} />
        <StatCard index={3} label="Failed updates" value={data.failed.length} icon={<AlertTriangle size={20} />} tone="violet" sub="Last 7 days" />
      </div>
      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-3">
          {!data.releases.length && <Card><div className="py-10 text-center text-sm text-ink-400">No releases yet. Upload the first installer with New release.</div></Card>}
          {data.releases.map((r, i) => (
            <motion.div key={r.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }} className="card p-4">
              <div className="flex flex-wrap items-start gap-3">
                <div className={cn('grid size-11 shrink-0 place-items-center rounded-2xl', r.status === 'live' ? 'bg-brand-500 text-white' : 'bg-ink-50 text-ink-500')}><Rocket size={20} /></div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-lg font-extrabold">v{r.version}</span>
                    <Badge tone={relTone[r.status]}>{r.status.replace('_', ' ')}</Badge>
                    {r.mandatory && <Badge tone="amber">mandatory</Badge>}
                    {r.target === 'selected' && <Badge tone="blue">{r.outlets.length} outlets</Badge>}
                  </div>
                  <div className="font-semibold text-ink-700">{r.title}</div>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-ink-500">
                    <span>{r.fileName ? `${r.fileName} · ${fmtBytes(r.bytes)}` : 'No installer yet'}</span>
                    {r.minVersion && <span>Needs at least v{r.minVersion}</span>}
                    {r.releaseAt && <span>Release {date(r.releaseAt, true)}</span>}
                    {r.enforceAt && <span>Forced from {date(r.enforceAt, true)}</span>}
                  </div>
                  {(r.features.length > 0 || r.fixes.length > 0) && (
                    <ul className="mt-2 space-y-0.5 text-sm text-ink-600">
                      {r.features.slice(0, 3).map((f) => <li key={f} className="flex gap-1.5"><Sparkles size={13} className="mt-1 shrink-0 text-brand-500" />{f}</li>)}
                      {r.fixes.slice(0, 2).map((f) => <li key={f} className="flex gap-1.5"><Wrench size={13} className="mt-1 shrink-0 text-saffron-500" />{f}</li>)}
                    </ul>
                  )}
                </div>
              </div>
              {mgr && (
                <div className="mt-3 flex flex-wrap gap-2 border-t border-ink-50 pt-3">
                  {r.status !== 'live' && <Button size="sm" tone="primary" onClick={() => void setStatus(r, 'live', `v${r.version} is live`)}><Play size={14} /> Go live</Button>}
                  {r.status === 'live' && <Button size="sm" onClick={() => void setStatus(r, 'paused', 'Rollout paused')}><Pause size={14} /> Pause rollout</Button>}
                  {r.status === 'live' && <Button size="sm" tone="danger" onClick={() => void setStatus(r, 'rolled_back', 'Rolled back. Counters go back to the previous version.')}><Undo2 size={14} /> Roll back</Button>}
                  <Button size="sm" tone="ghost" onClick={() => setEdit(r)}><Pencil size={14} /> Edit</Button>
                  {(r.status === 'draft' || r.status === 'paused') && <Button size="sm" tone="ghost" onClick={async () => (await act(() => aapi('DELETE', `/releases/${r.id}`), 'Release deleted')) && void reload()}><Trash2 size={14} /> Delete</Button>}
                </div>
              )}
            </motion.div>
          ))}
        </div>
        <div className="space-y-4">
          <Card title="Versions in use" icon={<Monitor size={16} />}>
            <div className="space-y-2">
              {data.versions.map((v) => (
                <div key={v.v}>
                  <div className="flex justify-between text-sm"><span className="font-semibold">{v.v === 'unknown' ? 'Not reported' : `v${v.v}`}</span><span className="text-ink-500">{v.n}</span></div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-ink-100"><motion.div initial={{ width: 0 }} animate={{ width: `${(v.n / Math.max(1, devices)) * 100}%` }} className={cn('h-full rounded-full', v.v === live?.version ? 'bg-brand-500' : 'bg-saffron-300')} /></div>
                </div>
              ))}
              {!data.versions.length && <div className="text-sm text-ink-400">Counters report their version when they open.</div>}
            </div>
          </Card>
          <Card title="Failed updates" icon={<AlertTriangle size={16} />}>
            <div className="space-y-2 text-sm">
              {data.failed.map((d) => (
                <div key={d.id} className="rounded-xl bg-ink-50 p-2.5">
                  <div className="font-semibold">{d.restaurant || 'Unknown'} · {d.name || d.id.slice(0, 10)}</div>
                  <div className="text-xs text-ink-500">v{d.app_version} → v{d.update_version} · {rel(d.last_seen)}</div>
                  {d.update_error && <div className="mt-1 text-xs text-rose-600">{d.update_error}</div>}
                </div>
              ))}
              {!data.failed.length && <div className="text-ink-400">None. All updates went through.</div>}
            </div>
          </Card>
        </div>
      </div>
      {edit && <ReleaseModal value={edit} onClose={() => setEdit(null)} onSaved={() => (setEdit(null), void reload())} />}
    </>
  )
}

/** SHA-512 in base64, the form electron-updater checks before installing. */
async function sha512b64(f: Blob) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-512', await f.arrayBuffer()))
  let s = ''
  for (let i = 0; i < d.length; i++) s += String.fromCharCode(d[i])
  return btoa(s)
}

function ReleaseModal({ value, onClose, onSaved }: { value: Partial<Release>; onClose: () => void; onSaved: () => void }) {
  const [r, setR] = useState({
    version: value.version ?? '', title: value.title ?? '', notes: value.notes ?? '', features: (value.features ?? []).join('\n'), fixes: (value.fixes ?? []).join('\n'),
    fileId: value.fileId ?? null, fileName: value.fileName ?? '', bytes: value.bytes ?? 0, sha512: value.sha512 ?? '', mandatory: !!value.mandatory, enforceAt: toLocal(value.enforceAt),
    minVersion: value.minVersion ?? '', releaseAt: toLocal(value.releaseAt), target: value.target ?? 'all', outlets: value.outlets ?? []
  })
  const [up, setUp] = useState<{ pct: number; stage: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const upload = async (f: File) => {
    try {
      setUp({ pct: 0, stage: 'Checking file' })
      const sha = await sha512b64(f)
      setUp({ pct: 0, stage: 'Uploading to R2' })
      const res = await uploadFile(f, { admin: useAdmin.getState().session?.token, folder: 'Installers', onProgress: (pct) => setUp({ pct, stage: 'Uploading to R2' }) })
      setR((x) => ({ ...x, fileId: res.id, fileName: res.name, bytes: res.bytes, sha512: sha }))
    } catch (e) {
      await act(() => Promise.reject(e), '')
    } finally {
      setUp(null)
    }
  }
  const ok = /^\d+\.\d+\.\d+$/.test(r.version) && r.title.trim().length >= 2 && !up
  const save = async () => {
    setBusy(true)
    const body = {
      version: r.version, title: r.title, notes: r.notes, features: lines(r.features), fixes: lines(r.fixes), fileId: r.fileId, sha512: r.sha512, mandatory: r.mandatory,
      enforceAt: r.mandatory ? fromLocal(r.enforceAt) : null, minVersion: r.minVersion || null, releaseAt: fromLocal(r.releaseAt), target: r.target, outlets: r.target === 'selected' ? r.outlets : []
    }
    if (await act(() => aapi(value.id ? 'PATCH' : 'POST', value.id ? `/releases/${value.id}` : '/releases', body), value.id ? 'Release saved' : 'Release saved as draft')) onSaved()
    setBusy(false)
  }
  return (
    <Modal open onClose={onClose} wide title={value.id ? `Edit v${value.version}` : 'New desktop release'} footer={<><Button onClick={onClose}>Cancel</Button><Button tone="primary" disabled={!ok || busy} onClick={() => void save()}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Save</Button></>}>
      <div className="grid gap-3 sm:grid-cols-[140px_1fr]">
        <Field label="Version"><input value={r.version} onChange={(e) => setR({ ...r, version: e.target.value.trim() })} placeholder="1.0.5" className={inputCls} /></Field>
        <Field label="Title"><input value={r.title} onChange={(e) => setR({ ...r, title: e.target.value })} placeholder="Faster billing and new printers" className={inputCls} /></Field>
      </div>
      <div className="mt-3">
        <span className="mb-1 block text-xs font-semibold text-ink-500">Installer (.exe)</span>
        <label className={cn('flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-dashed p-4 transition', r.fileId ? 'border-brand-200 bg-brand-50/50' : 'border-ink-200 hover:border-brand-300')}>
          {up ? <Loader2 size={22} className="animate-spin text-brand-500" /> : r.fileId ? <CheckCircle2 size={22} className="text-brand-500" /> : <UploadCloud size={22} className="text-ink-400" />}
          <div className="min-w-0 flex-1 text-sm">
            {up ? (
              <><div className="font-semibold">{up.stage}… {up.pct ? `${up.pct}%` : ''}</div><div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white"><motion.div className="h-full bg-brand-500" animate={{ width: `${up.pct}%` }} /></div></>
            ) : r.fileId ? (
              <><div className="truncate font-semibold">{r.fileName}</div><div className="truncate text-xs text-ink-500">{fmtBytes(r.bytes)} · SHA-512 {r.sha512.slice(0, 16)}…</div></>
            ) : (
              <><div className="font-semibold">Pick the Windows installer</div><div className="text-xs text-ink-500">Uploaded to Cloudflare R2. The fingerprint is worked out here so counters can check it before installing.</div></>
            )}
          </div>
          <input type="file" accept=".exe,.msi" hidden disabled={!!up} onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
        </label>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="New features (one per line)"><textarea rows={4} value={r.features} onChange={(e) => setR({ ...r, features: e.target.value })} className={cn(inputCls, 'h-auto py-2')} /></Field>
        <Field label="Fixes (one per line)"><textarea rows={4} value={r.fixes} onChange={(e) => setR({ ...r, fixes: e.target.value })} className={cn(inputCls, 'h-auto py-2')} /></Field>
      </div>
      <div className="mt-3"><Field label="Description (optional)"><textarea rows={2} value={r.notes} onChange={(e) => setR({ ...r, notes: e.target.value })} className={cn(inputCls, 'h-auto py-2')} /></Field></div>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <Field label="Minimum supported version" hint="Older counters must update"><input value={r.minVersion} onChange={(e) => setR({ ...r, minVersion: e.target.value.trim() })} placeholder="1.0.0" className={inputCls} /></Field>
        <Field label="Release at (optional)" hint="Blank releases on Go live"><input type="datetime-local" value={r.releaseAt} onChange={(e) => setR({ ...r, releaseAt: e.target.value })} className={inputCls} /></Field>
        <div className="rounded-2xl bg-ink-50 p-3">
          <LT on={r.mandatory} onChange={(v) => setR({ ...r, mandatory: v })} label="Mandatory update" />
          {r.mandatory && <input type="datetime-local" value={r.enforceAt} onChange={(e) => setR({ ...r, enforceAt: e.target.value })} className={cn(inputCls, 'mt-2')} title="No more 'Remind me later' after this time" />}
          {r.mandatory && <div className="mt-1 text-[11px] text-ink-500">After this time the popup cannot be dismissed. Blank means right away.</div>}
        </div>
      </div>
      <div className="mt-3">
        <Segmented id="rel-target" value={r.target} onChange={(v) => setR({ ...r, target: v })} options={[{ value: 'all', label: 'All outlets' }, { value: 'selected', label: 'Selected outlets' }]} />
        {r.target === 'selected' && <OutletPicker value={r.outlets} onChange={(outlets) => setR({ ...r, outlets })} />}
      </div>
    </Modal>
  )
}

type OutletRow = { id: string; name: string; area: string; restaurant: string }
function OutletPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [q, setQ] = useState('')
  const dq = useDebounced(q)
  const { data } = useQuery<{ rows: OutletRow[] }>(`/outlets?pageSize=50${dq ? `&q=${encodeURIComponent(dq)}` : ''}`, [dq])
  const [known, setKnown] = useState<Record<string, OutletRow>>({})
  useEffect(() => { if (data) setKnown((k) => ({ ...k, ...Object.fromEntries(data.rows.map((r) => [r.id, r])) })) }, [data])
  return (
    <div className="mt-2 rounded-2xl ring-1 ring-ink-100">
      {!!value.length && <div className="flex flex-wrap gap-1.5 border-b border-ink-100 p-2">{value.map((id) => <button key={id} onClick={() => onChange(value.filter((x) => x !== id))} className="flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-bold text-brand-700">{known[id]?.name ?? id.slice(0, 8)}<X size={12} /></button>)}</div>}
      <div className="relative p-2"><Search size={15} className="absolute top-1/2 left-5 -translate-y-1/2 text-ink-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search outlets or restaurants" className={cn(inputCls, 'pl-9')} /></div>
      <div className="max-h-48 overflow-y-auto px-2 pb-2">
        {(data?.rows ?? []).map((o) => {
          const on = value.includes(o.id)
          return (
            <button key={o.id} onClick={() => onChange(on ? value.filter((x) => x !== o.id) : [...value, o.id])} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-ink-50">
              <span className={cn('grid size-4 place-items-center rounded ring-1', on ? 'bg-brand-500 text-white ring-brand-500' : 'ring-ink-300')}>{on && <Check size={11} />}</span>
              <span className="font-semibold">{o.name}</span><span className="text-xs text-ink-400">{o.restaurant}{o.area ? ` · ${o.area}` : ''}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

type RestRow = { id: string; name: string; city: string }
function RestaurantPicker({ value, names, onChange }: { value: string[]; names: Record<string, string>; onChange: (v: string[]) => void }) {
  const [q, setQ] = useState('')
  const dq = useDebounced(q)
  const { data } = useQuery<{ rows: RestRow[] }>(dq ? `/restaurants?pageSize=20&q=${encodeURIComponent(dq)}` : null, [dq])
  const [known, setKnown] = useState<Record<string, string>>(names)
  useEffect(() => { if (data) setKnown((k) => ({ ...k, ...Object.fromEntries(data.rows.map((r) => [r.id, r.name])) })) }, [data])
  return (
    <div className="rounded-2xl ring-1 ring-ink-100">
      {!!value.length && <div className="flex flex-wrap gap-1.5 border-b border-ink-100 p-2">{value.map((id) => <button key={id} onClick={() => onChange(value.filter((x) => x !== id))} className="flex items-center gap-1 rounded-full bg-saffron-50 px-2.5 py-1 text-xs font-bold text-saffron-700">{known[id] ?? id.slice(0, 8)}<X size={12} /></button>)}</div>}
      <div className="p-2"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a restaurant to add" className={inputCls} /></div>
      {!!data?.rows.length && dq && (
        <div className="max-h-40 overflow-y-auto px-2 pb-2">
          {data.rows.filter((r) => !value.includes(r.id)).map((r) => <button key={r.id} onClick={() => (onChange([...value, r.id]), setQ(''))} className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sm hover:bg-ink-50"><span className="font-semibold">{r.name}</span><span className="text-xs text-ink-400">{r.city}</span></button>)}
        </div>
      )}
    </div>
  )
}

// ====================================================================== maintenance

type Maint = {
  global: boolean; website: boolean; pos: boolean; mobile: boolean; restaurants: string[]; outlets: string[]; title: string; message: string; reason: string
  startsAt: string | null; endsAt: string | null; emergency: boolean; allowAdmins: boolean; updatedBy?: string; updatedAt?: string
}
type MaintRes = { settings: Maint; live: boolean; status: { active: boolean; scope: Record<string, boolean>; upcoming: string | null }; restaurants: { id: string; name: string }[]; outlets: { id: string; name: string; restaurant: string }[] }

export function MaintenancePage() {
  const { data, error, loading, reload } = useQuery<MaintRes>('/maintenance')
  const [m, setM] = useState<Maint | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (data) setM(data.settings) }, [data])
  if (error && !data) return <ErrorBox msg={error} retry={reload} />
  if ((loading && !data) || !m || !data) return <Loading />
  const on = data.status.active
  const mgr = can('manager')
  const save = async (next: Maint, label: string) => {
    setBusy(true)
    const { updatedBy: _a, updatedAt: _b, ...body } = next
    if (await act(() => aapi('PUT', '/maintenance', body), label)) void reload()
    setBusy(false)
  }
  const scopes: [keyof Maint, string, string, typeof Globe2][] = [
    ['global', 'Everything', 'Website, POS, mobile and QR pages', Globe2],
    ['website', 'Website', 'bitechez.com landing and sign-up', Globe2],
    ['pos', 'Desktop and web POS', 'Blocks new sign-ins only', Monitor],
    ['mobile', 'Mobile app', 'Captain and owner app sign-ins', Smartphone]
  ]
  const anyScope = m.global || m.website || m.pos || m.mobile || m.restaurants.length > 0 || m.outlets.length > 0
  return (
    <>
      <PageHead title="Maintenance mode" sub="Pause sign-ins while you work on BiteChez. Counters keep billing offline and sync when you are done." />
      <motion.div layout className={cn('mb-4 flex flex-wrap items-center gap-3 rounded-2xl p-4 ring-1', on ? 'bg-saffron-50 ring-saffron-200' : data.status.upcoming ? 'bg-white ring-saffron-100' : 'bg-brand-50/60 ring-brand-100')}>
        <div className={cn('grid size-11 place-items-center rounded-2xl', on ? 'bg-saffron-500 text-white' : 'bg-brand-500 text-white')}>{on ? <Wrench size={20} /> : <CheckCircle2 size={20} />}</div>
        <div className="min-w-0 flex-1">
          <div className="font-extrabold">{on ? 'Maintenance is on' : data.status.upcoming ? `Scheduled for ${date(data.status.upcoming, true)}` : 'Everything is running normally'}</div>
          <div className="text-sm text-ink-600">{on ? `Blocking: ${Object.entries(data.status.scope).filter(([, v]) => v).map(([k]) => k.toUpperCase()).join(', ')}` : 'Restaurants can sign in and use every page.'}{m.updatedBy ? ` · Last change by ${m.updatedBy} ${rel(m.updatedAt)}` : ''}</div>
        </div>
        {mgr && (on ? (
          <Button tone="primary" disabled={busy} onClick={() => void save({ ...m, global: false, website: false, pos: false, mobile: false, restaurants: [], outlets: [], emergency: false }, 'Maintenance switched off')}><Play size={15} /> End maintenance</Button>
        ) : (
          <Button tone="dark" disabled={busy} onClick={() => void save({ ...m, emergency: true, global: true, startsAt: null }, 'Emergency maintenance is on')}><Siren size={15} /> Emergency switch</Button>
        ))}
      </motion.div>

      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <div className="space-y-4">
          <Card title="What to pause" icon={<Wrench size={16} />}>
            <div className="grid gap-2 sm:grid-cols-2">
              {scopes.map(([k, label, hint, Icon]) => (
                <button key={k} disabled={!mgr} onClick={() => setM({ ...m, [k]: !m[k] })} className={cn('flex items-start gap-3 rounded-2xl p-3 text-left ring-1 transition', m[k] ? 'bg-saffron-50 ring-saffron-200' : 'bg-white ring-ink-100 hover:ring-ink-200')}>
                  <Icon size={18} className={m[k] ? 'text-saffron-600' : 'text-ink-400'} />
                  <div className="min-w-0 flex-1"><div className="text-sm font-bold">{label}</div><div className="text-xs text-ink-500">{hint}</div></div>
                  <span className={cn('mt-0.5 grid size-5 place-items-center rounded-md ring-1', m[k] ? 'bg-saffron-500 text-white ring-saffron-500' : 'ring-ink-300')}>{m[k] && <Check size={12} />}</span>
                </button>
              ))}
            </div>
            <div className="mt-3">
              <span className="mb-1 block text-xs font-semibold text-ink-500">Only some restaurants</span>
              <RestaurantPicker value={m.restaurants} names={Object.fromEntries(data.restaurants.map((r) => [r.id, r.name]))} onChange={(restaurants) => setM({ ...m, restaurants })} />
            </div>
            <div className="mt-3">
              <span className="mb-1 block text-xs font-semibold text-ink-500">Only some outlets</span>
              <OutletPicker value={m.outlets} onChange={(outlets) => setM({ ...m, outlets })} />
            </div>
            <div className="mt-3 flex items-start gap-2 rounded-xl bg-brand-50/60 p-3 text-xs text-brand-800"><QrCode size={15} className="shrink-0" /> Counters already signed in keep billing, printing and syncing. Guest QR pages pause only for “Everything” or the restaurants and outlets you pick.</div>
          </Card>
          <Card title="When" icon={<Clock size={16} />}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Starts" hint="Blank starts now"><input type="datetime-local" value={toLocal(m.startsAt)} onChange={(e) => setM({ ...m, startsAt: fromLocal(e.target.value) })} className={inputCls} /></Field>
              <Field label="Expected completion" hint="Shown on the maintenance screen"><input type="datetime-local" value={toLocal(m.endsAt)} onChange={(e) => setM({ ...m, endsAt: fromLocal(e.target.value) })} className={inputCls} /></Field>
            </div>
            <div className="mt-3 flex flex-wrap gap-4"><LT on={m.allowAdmins} onChange={(v) => setM({ ...m, allowAdmins: v })} label="BiteChez admins keep access" /></div>
          </Card>
          <Card title="Message" icon={<Megaphone size={16} />}>
            <div className="grid gap-3">
              <Field label="Heading"><input value={m.title} onChange={(e) => setM({ ...m, title: e.target.value })} className={inputCls} /></Field>
              <Field label="Message"><textarea rows={3} value={m.message} onChange={(e) => setM({ ...m, message: e.target.value })} className={cn(inputCls, 'h-auto py-2')} /></Field>
              <Field label="Reason (kept in the log, sent to owners)"><input value={m.reason} onChange={(e) => setM({ ...m, reason: e.target.value })} className={inputCls} /></Field>
            </div>
            {mgr && (
              <div className="mt-4 flex flex-wrap gap-2">
                <Button tone="primary" disabled={busy || m.title.trim().length < 2} onClick={() => void save(m, anyScope ? 'Maintenance saved' : 'Saved')}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Save</Button>
                <Button disabled={busy} onClick={async () => { const r = await aapi<{ sent: number }>('POST', '/maintenance/notify').catch((e) => (act(() => Promise.reject(e), ''), null)); if (r) await act(async () => {}, `Sending to ${r.sent} owners on WhatsApp`) }}><Send size={15} /> Notify owners on WhatsApp</Button>
              </div>
            )}
          </Card>
        </div>
        <div>
          <div className="sticky top-4">
            <div className="mb-2 text-xs font-bold tracking-wide text-ink-400 uppercase">What restaurants see</div>
            <MaintenancePreview title={m.title} message={m.message} endsAt={m.endsAt} />
          </div>
        </div>
      </div>
    </>
  )
}

export function MaintenancePreview({ title, message, endsAt }: { title: string; message: string; endsAt: string | null }) {
  return (
    <div className="overflow-hidden rounded-3xl bg-gradient-to-b from-brand-50 to-white p-6 text-center ring-1 ring-brand-100">
      <motion.div animate={{ rotate: [0, -12, 10, 0] }} transition={{ repeat: Infinity, duration: 2.6, ease: 'easeInOut' }} className="mx-auto grid size-16 place-items-center rounded-3xl bg-white text-brand-500 shadow-lg ring-1 ring-brand-100"><Wrench size={28} /></motion.div>
      <div className="mt-4 text-xl font-extrabold tracking-tight">{title || "We'll Be Back Soon!"}</div>
      <p className="mx-auto mt-2 max-w-xs text-sm text-ink-600">{message}</p>
      {endsAt && <div className="mx-auto mt-4 inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-brand-700 ring-1 ring-brand-100"><Clock size={13} /> Expected back {date(endsAt, true)}</div>}
      <div className="mt-4 text-[11px] text-ink-400">Billing on counters that are signed in keeps working.</div>
    </div>
  )
}

// ====================================================================== security center

type Sec = {
  settings: { maxFailed: number; lockMinutes: number; announcement: { on: boolean; level: 'info' | 'warning' | 'critical'; text: string }; kill: { on: boolean; reason: string; at: string | null; by: string | null } }
  sessions: { id: string; kind: string; ip: string; user_agent: string; created_at: string; last_seen: string; name: string; email: string; restaurant: string | null; role: string | null }[]
  devices: { id: string; name: string; platform: string; app_version: string | null; ip: string; status: string; first_seen: string; last_seen: string; restaurant: string | null; outlet: string | null }[]
  ips: { ip: string; note: string; created_by: string; created_at: string; expires_at: string | null }[]
  events: { kind: string; who: string; ip: string; ok: boolean; reason: string | null; at: string }[]
  locked: { id: string; name: string; email: string; locked_until: string | null; restaurant: string }[]
  suspicious: { kind: string; who: string; ip: string; n: number; at: string }[]
  stats: { users: number; admins: number; failed24: number; devices: number }
  keys: { kind: 'channel' | 'gateway'; name: string; restaurant: string; ref: string; updated_at: string }[]
}
type SecTab = 'sessions' | 'devices' | 'ips' | 'activity' | 'alerts' | 'locked' | 'keys'

/** Download links for the latest desktop and Android apps, shown in the POS (Contact & help, Subscription) and on the website. */
type Dl = { url: string; version: string; note: string }
function DownloadLinks() {
  const { data, reload } = useQuery<{ desktop: Dl; android: Dl }>('/downloads')
  const [f, setF] = useState<{ desktop: Dl; android: Dl } | null>(null)
  useEffect(() => { if (data) setF(data) }, [data])
  if (!f) return null
  const mgr = can('manager')
  const row = (k: 'desktop' | 'android', label: string, icon: ReactNode, hint: string) => (
    <div className="rounded-xl bg-ink-50/70 p-3 ring-1 ring-ink-100">
      <div className="mb-2 flex items-center gap-2 text-sm font-bold">{icon} {label}{f[k].url && <a href={f[k].url} target="_blank" rel="noreferrer" className="ml-auto text-xs font-semibold text-brand-700 underline">Open link</a>}</div>
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_7rem]">
        <Field label="Download link"><input value={f[k].url} onChange={(e) => setF({ ...f, [k]: { ...f[k], url: e.target.value } })} placeholder={hint} className={inputCls} disabled={!mgr} /></Field>
        <Field label="Version"><input value={f[k].version} onChange={(e) => setF({ ...f, [k]: { ...f[k], version: e.target.value } })} placeholder="1.0.8" className={inputCls} disabled={!mgr} /></Field>
      </div>
      <Field label="Note for users (optional)"><input value={f[k].note} onChange={(e) => setF({ ...f, [k]: { ...f[k], note: e.target.value } })} placeholder="e.g. Faster printing and a new help chat" maxLength={200} className={cn(inputCls, 'mt-1')} disabled={!mgr} /></Field>
    </div>
  )
  return (
    <div className="card mb-4 p-4">
      <div className="flex flex-wrap items-center gap-2 text-sm font-bold"><MonitorDown size={16} className="text-brand-600" /> App download links
        <span className="text-xs font-normal text-ink-500">Shown to every restaurant in More tools › Contact &amp; help and Subscription, so they can download the latest app.</span>
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        {row('desktop', 'Windows desktop app', <Monitor size={15} className="text-ink-500" />, 'https://… link to the .exe installer')}
        {row('android', 'Android app', <Smartphone size={15} className="text-ink-500" />, 'https://… link to the .apk or Play Store')}
      </div>
      {mgr && <div className="mt-3 flex justify-end"><Button size="sm" tone="primary" onClick={() => void act(() => aapi('PUT', '/downloads', f), 'Download links saved').then((ok) => { if (ok) void reload() })}><Check size={14} /> Save links</Button></div>}
    </div>
  )
}

export function SecurityPage() {
  const { data, error, loading, reload } = useQuery<Sec>('/security')
  const [tab, setTab] = useState<SecTab>('sessions')
  const [kill, setKill] = useState(false)
  const [resetAll, setResetAll] = useState(false)
  const [ip, setIp] = useState({ ip: '', note: '', hours: 0 })
  const [cfg, setCfg] = useState<Sec['settings'] | null>(null)
  useEffect(() => { if (data) setCfg(data.settings) }, [data])
  if (error && !data) return <ErrorBox msg={error} retry={reload} />
  if ((loading && !data) || !data || !cfg) return <Loading />
  const mgr = can('manager')
  const run = async (fn: () => Promise<unknown>, ok: string) => (await act(fn, ok)) && void reload()
  const k = data.settings.kill
  return (
    <>
      <PageHead title="Security center" sub="Sessions, devices, blocked networks, lockouts and the emergency switch." actions={<Button onClick={() => void reload()}><RefreshCw size={15} /> Refresh</Button>} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard index={0} label="Signed-in users" value={data.stats.users} icon={<Users size={20} />} />
        <StatCard index={1} label="Admin sessions" value={data.stats.admins} icon={<ShieldAlert size={20} />} tone="blue" />
        <StatCard index={2} label="Failed logins, 24h" value={data.stats.failed24} icon={<Lock size={20} />} tone="amber" />
        <StatCard index={3} label="Active devices" value={data.stats.devices} icon={<Monitor size={20} />} tone="violet" />
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <div className={cn('card p-4 lg:col-span-1', k.on && 'ring-2 ring-rose-300')}>
          <div className="flex items-center gap-2 text-sm font-bold"><Siren size={16} className={k.on ? 'text-rose-600' : 'text-ink-500'} /> Emergency kill switch</div>
          <p className="mt-1 text-xs text-ink-500">Stops every restaurant API call at once. Counters keep billing offline. Admin pages keep working.</p>
          {k.on && <div className="mt-2 rounded-xl bg-rose-50 p-2.5 text-xs text-rose-700"><b>ON</b> since {date(k.at, true)} by {k.by}: {k.reason}</div>}
          {can('owner') ? <Button className="mt-3 w-full" tone={k.on ? 'primary' : 'danger'} onClick={() => setKill(true)}>{k.on ? <><Play size={15} /> Restore service</> : <><Siren size={15} /> Use kill switch</>}</Button> : <div className="mt-3 text-xs text-ink-400">Only the owner admin can use it.</div>}
        </div>
        <div className="card p-4">
          <div className="flex items-center gap-2 text-sm font-bold"><Megaphone size={16} className="text-brand-600" /> Security announcement</div>
          <p className="mt-1 text-xs text-ink-500">A banner on every POS screen.</p>
          <div className="mt-2 flex items-center gap-2"><LT on={cfg.announcement.on} onChange={(v) => setCfg({ ...cfg, announcement: { ...cfg.announcement, on: v } })} label="Show" /><select value={cfg.announcement.level} onChange={(e) => setCfg({ ...cfg, announcement: { ...cfg.announcement, level: e.target.value as 'info' } })} className={cn(inputCls, 'ml-auto w-auto')}><option value="info">Info</option><option value="warning">Warning</option><option value="critical">Critical</option></select></div>
          <textarea rows={2} value={cfg.announcement.text} onChange={(e) => setCfg({ ...cfg, announcement: { ...cfg.announcement, text: e.target.value } })} placeholder="e.g. Never share your OTP with anyone, even BiteChez staff." className={cn(inputCls, 'mt-2 h-auto py-2')} />
        </div>
        <div className="card p-4">
          <div className="flex items-center gap-2 text-sm font-bold"><Lock size={16} className="text-brand-600" /> Login protection</div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Field label="Wrong passwords"><input type="number" min={3} max={20} value={cfg.maxFailed} onChange={(e) => setCfg({ ...cfg, maxFailed: Number(e.target.value) })} className={inputCls} /></Field>
            <Field label="Lock for (minutes)"><input type="number" min={1} max={1440} value={cfg.lockMinutes} onChange={(e) => setCfg({ ...cfg, lockMinutes: Number(e.target.value) })} className={inputCls} /></Field>
          </div>
          {mgr && <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" tone="primary" onClick={() => void run(() => aapi('PUT', '/security/settings', { maxFailed: cfg.maxFailed, lockMinutes: cfg.lockMinutes, announcement: cfg.announcement }), 'Security settings saved')}><Check size={14} /> Save</Button>{can('owner') && <Button size="sm" tone="ghost" onClick={() => setResetAll(true)}><KeyRound size={14} /> Force reset for all</Button>}</div>}
        </div>
      </div>

      <DownloadLinks />

      <Tabs value={tab} onChange={setTab} items={[['sessions', 'Sessions', data.sessions.length], ['devices', 'Devices', data.devices.length], ['ips', 'IP blocks', data.ips.length], ['activity', 'Login activity'], ['alerts', 'Suspicious', data.suspicious.length], ['locked', 'Locked', data.locked.length], ['keys', 'API keys', data.keys.length]]} />
      <div className="card overflow-hidden">
        {tab === 'sessions' && (
          <>
            {mgr && <div className="flex flex-wrap gap-2 border-b border-ink-100 p-3"><Button size="sm" onClick={() => confirm('Sign out every restaurant user? Counters stay open offline and ask for a sign-in.') && void run(() => aapi('POST', '/security/logout', { scope: 'all-users' }), 'All users signed out')}><LogOut size={14} /> Sign out all users</Button><Button size="sm" tone="ghost" onClick={() => void run(() => aapi('POST', '/security/logout', { scope: 'all-admins' }), 'Other admins signed out')}><LogOut size={14} /> Sign out other admins</Button></div>}
            <DataTable rows={data.sessions} keyOf={(s) => s.id} empty="No open sessions." cols={[
              { h: 'Who', cell: (s) => <div><div className="font-bold">{s.name} {s.kind === 'admin' && <Badge tone="dark">admin</Badge>}</div><div className="text-xs text-ink-400">{s.restaurant ?? s.email}</div></div> },
              { h: 'Network', cell: (s) => <span className="font-mono text-xs">{s.ip}</span> },
              { h: 'Device', cell: (s) => <span className="line-clamp-1 max-w-56 text-xs text-ink-500">{s.user_agent}</span> },
              { h: 'Last active', cell: (s) => rel(s.last_seen) },
              { h: '', cell: (s) => mgr && <Button size="sm" tone="ghost" onClick={() => void run(() => aapi('POST', '/security/logout', { scope: 'session', id: s.id }), 'Session ended')}><LogOut size={14} /> End</Button> }
            ]} />
          </>
        )}
        {tab === 'devices' && (
          <DataTable rows={data.devices} keyOf={(d) => d.id} empty="No devices yet. Counters appear here when they sync." cols={[
            { h: 'Device', cell: (d) => <div><div className="font-bold">{d.name || d.id.slice(0, 14)}</div><div className="text-xs text-ink-400">{d.restaurant ?? '—'}{d.outlet ? ` · ${d.outlet}` : ''}</div></div> },
            { h: 'Type', cell: (d) => <span className="capitalize">{d.platform || '—'}{d.app_version ? ` · v${d.app_version}` : ''}</span> },
            { h: 'Network', cell: (d) => <span className="font-mono text-xs">{d.ip}</span> },
            { h: 'Last seen', cell: (d) => rel(d.last_seen) },
            { h: 'Status', cell: (d) => <Badge tone={d.status === 'blocked' ? 'red' : 'green'}>{d.status === 'blocked' ? 'blocked' : 'approved'}</Badge> },
            { h: '', cell: (d) => mgr && (d.status === 'blocked' ? <Button size="sm" onClick={() => void run(() => aapi('POST', `/security/devices/${encodeURIComponent(d.id)}`, { status: 'active' }), 'Device approved')}><CheckCircle2 size={14} /> Approve</Button> : <Button size="sm" tone="ghost" onClick={() => void run(() => aapi('POST', `/security/devices/${encodeURIComponent(d.id)}`, { status: 'blocked' }), 'Device blocked')}><Ban size={14} /> Block</Button>) }
          ]} />
        )}
        {tab === 'ips' && (
          <>
            {mgr && (
              <div className="grid gap-2 border-b border-ink-100 p-3 sm:grid-cols-[1fr_1.4fr_120px_auto]">
                <input value={ip.ip} onChange={(e) => setIp({ ...ip, ip: e.target.value.trim() })} placeholder="203.0.113.7 or 203.0.113.*" className={inputCls} />
                <input value={ip.note} onChange={(e) => setIp({ ...ip, note: e.target.value })} placeholder="Why" className={inputCls} />
                <select value={ip.hours} onChange={(e) => setIp({ ...ip, hours: Number(e.target.value) })} className={inputCls}><option value={0}>Forever</option><option value={1}>1 hour</option><option value={24}>1 day</option><option value={168}>1 week</option></select>
                <Button tone="primary" disabled={!ip.ip} onClick={async () => (await act(() => aapi('POST', '/security/ips', ip), `${ip.ip} blocked`)) && (setIp({ ip: '', note: '', hours: 0 }), void reload())}><Ban size={15} /> Block</Button>
              </div>
            )}
            <DataTable rows={data.ips} keyOf={(r) => r.ip} empty="No blocked networks." cols={[
              { h: 'IP', cell: (r) => <span className="font-mono font-bold">{r.ip}</span> },
              { h: 'Why', cell: (r) => r.note || '—' },
              { h: 'By', cell: (r) => `${r.created_by} · ${rel(r.created_at)}` },
              { h: 'Until', cell: (r) => (r.expires_at ? date(r.expires_at, true) : 'Forever') },
              { h: '', cell: (r) => mgr && <Button size="sm" tone="ghost" onClick={() => void run(() => aapi('DELETE', `/security/ips/${encodeURIComponent(r.ip)}`), 'Unblocked')}><Unlock size={14} /> Unblock</Button> }
            ]} />
          </>
        )}
        {tab === 'activity' && (
          <DataTable rows={data.events} keyOf={(e) => `${e.at}${e.who}${e.ip}`} empty="No sign-ins yet." cols={[
            { h: 'Who', cell: (e) => <div><div className="font-bold">{e.who}</div><div className="text-xs text-ink-400 capitalize">{e.kind}</div></div> },
            { h: 'Result', cell: (e) => <Badge tone={e.ok ? 'green' : 'amber'}>{e.ok ? 'signed in' : e.reason ?? 'failed'}</Badge> },
            { h: 'Network', cell: (e) => <span className="font-mono text-xs">{e.ip}</span> },
            { h: 'When', cell: (e) => date(e.at, true) }
          ]} />
        )}
        {tab === 'alerts' && (
          <DataTable rows={data.suspicious} keyOf={(e) => `${e.kind}${e.who}${e.ip}${e.at}`} empty="Nothing suspicious in the last day." cols={[
            { h: 'Alert', cell: (e) => <div className="flex items-center gap-2 font-bold"><AlertTriangle size={15} className="text-saffron-500" />{e.kind}</div> },
            { h: 'Who', cell: (e) => e.who },
            { h: 'Network', cell: (e) => <span className="font-mono text-xs">{e.ip}</span> },
            { h: 'Count', cell: (e) => e.n },
            { h: 'Last', cell: (e) => rel(e.at) },
            { h: '', cell: (e) => mgr && e.ip && !e.ip.includes(',') && <Button size="sm" tone="ghost" onClick={() => void run(() => aapi('POST', '/security/ips', { ip: e.ip, note: e.kind, hours: 24 }), `${e.ip} blocked for a day`)}><Ban size={14} /> Block IP</Button> }
          ]} />
        )}
        {tab === 'locked' && (
          <DataTable rows={data.locked} keyOf={(u) => u.id} empty="No locked logins." cols={[
            { h: 'Login', cell: (u) => <div><div className="font-bold">{u.name}</div><div className="text-xs text-ink-400">{u.restaurant}</div></div> },
            { h: 'State', cell: (u) => (u.locked_until && new Date(u.locked_until) > new Date() ? <Badge tone="amber">locked until {date(u.locked_until, true)}</Badge> : <Badge tone="gray">must reset password</Badge>) },
            { h: '', cell: (u) => mgr && <div className="flex gap-1"><Button size="sm" onClick={() => void run(() => aapi('POST', `/security/users/${u.id}`, { action: 'unlock' }), 'Unlocked')}><Unlock size={14} /> Unlock</Button><Button size="sm" tone="ghost" onClick={() => void run(() => aapi('POST', `/security/users/${u.id}`, { action: 'clear-reset' }), 'Reset no longer required')}>Clear reset</Button></div> }
          ]} />
        )}
        {tab === 'keys' && (
          <DataTable rows={data.keys} keyOf={(k) => `${k.kind}${k.ref}${k.name}`} empty="No integration keys." cols={[
            { h: 'Key', cell: (k) => <div><div className="font-bold capitalize">{k.name}</div><div className="text-xs text-ink-400">{k.kind === 'channel' ? 'Delivery app webhook' : 'Payment gateway'}</div></div> },
            { h: 'Restaurant', cell: (k) => k.restaurant },
            { h: 'Updated', cell: (k) => rel(k.updated_at) },
            { h: '', cell: (k) => mgr && <div className="flex gap-1">{k.kind === 'channel' && <Button size="sm" onClick={() => void run(() => aapi('POST', '/security/keys/rotate', { ref: k.ref, name: k.name }), 'New webhook secret made. The restaurant must paste it in the app again.')}><RefreshCw size={14} /> Rotate</Button>}<Button size="sm" tone="ghost" onClick={() => confirm(`Revoke ${k.name} for ${k.restaurant}?`) && void run(() => aapi('POST', '/security/keys/revoke', { kind: k.kind, ref: k.ref, name: k.name }), 'Key revoked')}><Trash2 size={14} /> Revoke</Button></div> }
          ]} />
        )}
      </div>
      {kill && <KillModal on={k.on} onClose={() => setKill(false)} onDone={() => (setKill(false), void reload())} />}
      {resetAll && <TypeConfirm title="Force a password reset for everyone?" body="Every restaurant login is signed out and must set a new password with a WhatsApp OTP. Type RESET to confirm." word="RESET" button="Force reset" onClose={() => setResetAll(false)} onConfirm={async () => (await act(() => aapi('POST', '/security/force-reset-all', { confirm: 'RESET' }), 'Everyone must reset their password')) && (setResetAll(false), void reload())} />}
    </>
  )
}

function KillModal({ on, onClose, onDone }: { on: boolean; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('')
  const [word, setWord] = useState('')
  const need = on ? 'RESTORE' : 'KILL'
  return (
    <Modal open onClose={onClose} title={on ? 'Restore BiteChez' : 'Use the kill switch'} footer={<><Button onClick={onClose}>Cancel</Button><Button tone={on ? 'primary' : 'danger'} disabled={word !== need || (!on && reason.trim().length < 5)} onClick={async () => (await act(() => aapi('POST', '/security/kill', { on: !on, reason, confirm: word }), on ? 'Service restored' : 'Kill switch is on')) && onDone()}>{on ? 'Restore service' : 'Stop all restaurant access'}</Button></>}>
      {!on && <div className="mb-3 rounded-2xl bg-rose-50 p-3 text-sm text-rose-700">Every restaurant loses sign-in, sync, QR ordering and online payments until you restore it. Counters keep billing offline. This is written to the activity log.</div>}
      {!on && <Field label="Reason (shown to restaurants)"><input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Security incident, we will be back within the hour" className={inputCls} /></Field>}
      <div className="mt-3"><Field label={`Type ${need} to confirm`}><input value={word} onChange={(e) => setWord(e.target.value.toUpperCase())} className={cn(inputCls, 'font-mono tracking-widest')} /></Field></div>
    </Modal>
  )
}

function TypeConfirm({ title, body, word, button, onClose, onConfirm }: { title: string; body: string; word: string; button: string; onClose: () => void; onConfirm: () => void }) {
  const [v, setV] = useState('')
  return (
    <Modal open onClose={onClose} title={title} footer={<><Button onClick={onClose}>Cancel</Button><Button tone="danger" disabled={v !== word} onClick={onConfirm}>{button}</Button></>}>
      <p className="text-sm text-ink-600">{body}</p>
      <input value={v} onChange={(e) => setV(e.target.value.toUpperCase())} className={cn(inputCls, 'mt-3 font-mono tracking-widest')} />
    </Modal>
  )
}

// ====================================================================== subscriptions

type BillingSettings = { graceDays: number; autoSuspend: boolean; reminders: boolean; reminderDays: number[]; autoRenewDefault: boolean; seller: { name: string; gstin: string; address: string; state: string; email: string; sac: string }; referralAddon: { price: number; includedIn: string[] } }
type SubsRes = {
  counts: Record<'active' | 'trial' | 'past_due' | 'suspended' | 'cancelled' | 'paused' | 'promo', number>; mrr: number; arr: number; churnPct: number; lost30: number
  overdue: { id: string; name: string; status: string; current_period_end: string; plan: string; mobile: string }[]
  trials: { id: string; name: string; trial_ends_at: string; plan: string }[]
  events: { kind: string; detail: Record<string, unknown>; by_name: string; at: string; restaurant: string; restaurant_id: string }[]
  paused: { id: string; name: string; paused_at: string }[]; promos: { id: string; name: string; promo_plan: string; promo_until: string }[]; settings: BillingSettings
}
type Coupon = { code: string; kind: 'percent' | 'flat' | 'days'; value: number; plans: string[]; max_uses: number | null; used: number; expires_at: string | null; active: boolean; note: string; created_at: string }
const evLabel: Record<string, string> = {
  paid: 'Paid', 'extend-trial': 'Trial extended', 'end-trial': 'Trial ended by admin', extend: 'Extended', 'custom-price': 'Custom price', promo: 'Promotional access', 'end-promo': 'Promotion ended', pause: 'Paused', resume: 'Resumed',
  'auto-renew': 'Auto-renew', coupon: 'Coupon', addon: 'Add-on', remind: 'Reminder sent', reminder: 'Reminder sent', auto_suspend: 'Suspended after grace', cancel: 'Cancelled'
}
const evText = (e: { kind: string; detail: Record<string, unknown> }) => {
  const d = e.detail ?? {}
  if (e.kind === 'paid') return `${rupees(Number(d.amount))} · ${d.plan} ${d.cycle}${d.coupon ? ` · ${d.coupon}` : ''}`
  if (e.kind === 'extend' || e.kind === 'extend-trial') return `+${d.days} days${d.note ? ` · ${d.note}` : ''}`
  if (e.kind === 'custom-price') return d.price === null ? 'Back to list price' : `${rupees(Number(d.price))} a month`
  if (e.kind === 'promo') return `${d.plan} until ${date(String(d.until))}`
  if (e.kind === 'addon') return `${d.addon} ${d.on ? 'on' : 'off'}`
  if (e.kind === 'auto-renew') return d.on ? 'on' : 'off'
  if (e.kind === 'coupon') return String(d.code ?? 'removed')
  if (e.kind === 'pause') return String(d.reason ?? '')
  if (e.kind === 'resume') return `${d.pausedDays ?? 0} days added back`
  return ''
}

export function SubscriptionsPage() {
  const { data, error, loading, reload } = useQuery<SubsRes>('/subscriptions')
  const coupons = useQuery<{ rows: Coupon[] }>('/coupons')
  const [tab, setTab] = useState<'overview' | 'coupons' | 'settings'>('overview')
  const [newCoupon, setNewCoupon] = useState(false)
  if (error && !data) return <ErrorBox msg={error} retry={reload} />
  if (loading && !data) return <Loading />
  if (!data) return null
  const c = data.counts
  return (
    <>
      <PageHead title="Subscriptions" sub="Trials, renewals, custom prices, coupons and GST invoices." />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard index={0} label="MRR" value={data.mrr} format={rupees} icon={<TrendingUp size={20} />} sub={`ARR ${rupees(data.arr)}`} />
        <StatCard index={1} label="Active subscriptions" value={c.active} icon={<Users size={20} />} tone="blue" sub={`${c.trial} on trial`} />
        <StatCard index={2} label="Churn, 30 days" value={data.churnPct} format={(n) => `${n.toFixed(1)}%`} icon={<TrendingDown size={20} />} tone="amber" sub={`${data.lost30} lost`} />
        <StatCard index={3} label="Overdue" value={data.overdue.length} icon={<AlertTriangle size={20} />} tone="violet" sub={`${c.paused} paused · ${c.promo} on promotion`} />
      </div>
      <Tabs value={tab} onChange={setTab} items={[['overview', 'Overview'], ['coupons', 'Coupons', coupons.data?.rows.length], ['settings', 'Billing settings']]} />
      {tab === 'overview' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Overdue renewals" icon={<BellRing size={16} />}>
            <div className="divide-y divide-ink-50">
              {data.overdue.map((r) => (
                <div key={r.id} className="flex items-center gap-3 py-2">
                  <button onClick={() => adminGo('restaurants', r.id)} className="min-w-0 flex-1 text-left"><div className="truncate font-bold">{r.name}</div><div className="text-xs text-ink-500">{r.plan} · ended {rel(r.current_period_end)}</div></button>
                  {can('manager') && <Button size="sm" onClick={() => void act(() => aapi('POST', `/restaurants/${r.id}/subscription`, { action: 'remind' }), 'Reminder sent on WhatsApp')}><Send size={14} /> Remind</Button>}
                </div>
              ))}
              {!data.overdue.length && <div className="py-6 text-center text-sm text-ink-400">Nobody is overdue.</div>}
            </div>
          </Card>
          <Card title="Trials ending this week" icon={<Clock size={16} />}>
            <div className="divide-y divide-ink-50">
              {data.trials.map((r) => (
                <button key={r.id} onClick={() => adminGo('restaurants', r.id)} className="flex w-full items-center justify-between gap-3 py-2 text-left"><div><div className="font-bold">{r.name}</div><div className="text-xs text-ink-500">{r.plan}</div></div><Badge tone={new Date(r.trial_ends_at) < new Date() ? 'amber' : 'gray'}>{rel(r.trial_ends_at)}</Badge></button>
              ))}
              {!data.trials.length && <div className="py-6 text-center text-sm text-ink-400">No trials end this week.</div>}
            </div>
          </Card>
          <Card title="Subscription history" icon={<FileText size={16} />} className="lg:col-span-2">
            <div className="divide-y divide-ink-50">
              {data.events.map((e, i) => (
                <div key={i} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-2 text-sm">
                  <Badge tone={e.kind === 'paid' ? 'green' : e.kind.includes('suspend') || e.kind === 'pause' ? 'amber' : 'gray'}>{evLabel[e.kind] ?? e.kind}</Badge>
                  <button onClick={() => adminGo('restaurants', e.restaurant_id)} className="font-bold hover:text-brand-700">{e.restaurant}</button>
                  <span className="text-ink-500">{evText(e)}</span>
                  <span className="ml-auto text-xs text-ink-400">{e.by_name} · {rel(e.at)}</span>
                </div>
              ))}
              {!data.events.length && <div className="py-6 text-center text-sm text-ink-400">Changes to plans show up here.</div>}
            </div>
          </Card>
        </div>
      )}
      {tab === 'coupons' && (
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-ink-100 p-3"><div className="text-sm font-bold">Coupons for plan payments</div>{can('manager') && <Button size="sm" tone="primary" onClick={() => setNewCoupon(true)}><Plus size={14} /> New coupon</Button>}</div>
          <DataTable rows={coupons.data?.rows ?? []} keyOf={(c) => c.code} empty="No coupons yet." cols={[
            { h: 'Code', cell: (c) => <div><div className="font-mono font-extrabold">{c.code}</div>{c.note && <div className="text-xs text-ink-400">{c.note}</div>}</div> },
            { h: 'Gives', cell: (c) => (c.kind === 'percent' ? `${c.value}% off` : c.kind === 'flat' ? `${rupees(c.value)} off` : `${c.value} free days`) },
            { h: 'Plans', cell: (c) => (c.plans.length ? c.plans.join(', ') : 'All') },
            { h: 'Used', cell: (c) => `${c.used}${c.max_uses ? ` of ${c.max_uses}` : ''}` },
            { h: 'Expires', cell: (c) => (c.expires_at ? date(c.expires_at) : 'Never') },
            { h: '', cell: (c) => can('manager') && <Toggle on={c.active} onChange={async (v) => (await act(() => aapi('PATCH', `/coupons/${c.code}`, { active: v }), v ? 'Coupon on' : 'Coupon off')) && void coupons.reload()} /> }
          ]} />
          {newCoupon && <CouponModal onClose={() => setNewCoupon(false)} onSaved={() => (setNewCoupon(false), void coupons.reload())} />}
        </div>
      )}
      {tab === 'settings' && <BillingSettingsForm value={data.settings} onSaved={reload} />}
    </>
  )
}

function CouponModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const plans = usePlansList()
  const [c, setC] = useState({ code: '', kind: 'percent' as Coupon['kind'], value: 20, plans: [] as string[], maxUses: '', expiresAt: '', note: '' })
  return (
    <Modal open onClose={onClose} title="New coupon" footer={<><Button onClick={onClose}>Cancel</Button><Button tone="primary" disabled={c.code.length < 3 || c.value < 1} onClick={async () => (await act(() => aapi('POST', '/coupons', { code: c.code, kind: c.kind, value: c.value, plans: c.plans, maxUses: c.maxUses ? Number(c.maxUses) : null, expiresAt: fromLocal(c.expiresAt), note: c.note }), `Coupon ${c.code} made`)) && onSaved()}>Create</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Code"><input value={c.code} onChange={(e) => setC({ ...c, code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '') })} placeholder="DIWALI25" className={cn(inputCls, 'font-mono')} /></Field>
        <Field label="Type"><select value={c.kind} onChange={(e) => setC({ ...c, kind: e.target.value as Coupon['kind'] })} className={inputCls}><option value="percent">Percent off</option><option value="flat">Rupees off</option><option value="days">Free days added</option></select></Field>
        <Field label={c.kind === 'percent' ? 'Percent' : c.kind === 'flat' ? 'Rupees' : 'Days'}><input type="number" min={1} value={c.value} onChange={(e) => setC({ ...c, value: Number(e.target.value) })} className={inputCls} /></Field>
        <Field label="Use limit (blank for no limit)"><input type="number" min={1} value={c.maxUses} onChange={(e) => setC({ ...c, maxUses: e.target.value })} className={inputCls} /></Field>
        <Field label="Expires (optional)"><input type="datetime-local" value={c.expiresAt} onChange={(e) => setC({ ...c, expiresAt: e.target.value })} className={inputCls} /></Field>
        <Field label="Note"><input value={c.note} onChange={(e) => setC({ ...c, note: e.target.value })} className={inputCls} /></Field>
      </div>
      <div className="mt-3"><span className="mb-1 block text-xs font-semibold text-ink-500">Plans (none picked means all)</span><div className="flex flex-wrap gap-1.5">{plans.filter((p) => !p.archived).map((p) => { const on = c.plans.includes(p.id); return <button key={p.id} onClick={() => setC({ ...c, plans: on ? c.plans.filter((x) => x !== p.id) : [...c.plans, p.id] })} className={cn('rounded-full px-3 py-1.5 text-xs font-bold ring-1', on ? 'bg-brand-500 text-white ring-brand-500' : 'bg-white ring-ink-200')}>{p.name}</button> })}</div></div>
    </Modal>
  )
}

function BillingSettingsForm({ value, onSaved }: { value: BillingSettings; onSaved: () => void }) {
  const [s, setS] = useState(value)
  const plans = usePlansList()
  const seller = (k: keyof BillingSettings['seller']) => (e: React.ChangeEvent<HTMLInputElement>) => setS({ ...s, seller: { ...s.seller, [k]: e.target.value } })
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Renewals and grace period" icon={<CalendarPlus size={16} />}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Grace days after expiry"><input type="number" min={0} max={90} value={s.graceDays} onChange={(e) => setS({ ...s, graceDays: Number(e.target.value) })} className={inputCls} /></Field>
          <Field label="Remind days before" hint="Comma separated"><input value={s.reminderDays.join(', ')} onChange={(e) => setS({ ...s, reminderDays: e.target.value.split(',').map((x) => Number(x.trim())).filter((n) => n > 0 && n <= 60).slice(0, 5) })} className={inputCls} /></Field>
        </div>
        <div className="mt-3 space-y-2">
          <LT on={s.reminders} onChange={(v) => setS({ ...s, reminders: v })} label="Send payment reminders on WhatsApp" />
          <LT on={s.autoSuspend} onChange={(v) => setS({ ...s, autoSuspend: v })} label="Suspend automatically after the grace period" />
          <LT on={s.autoRenewDefault} onChange={(v) => setS({ ...s, autoRenewDefault: v })} label="Auto-renew on for new restaurants" />
        </div>
      </Card>
      <Card title="GST invoice details" icon={<FileText size={16} />}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Business name"><input value={s.seller.name} onChange={seller('name')} className={inputCls} /></Field>
          <Field label="GSTIN"><input value={s.seller.gstin} onChange={seller('gstin')} className={inputCls} /></Field>
          <div className="sm:col-span-2"><Field label="Address"><input value={s.seller.address} onChange={seller('address')} className={inputCls} /></Field></div>
          <Field label="State" hint="Same state as the restaurant: CGST + SGST"><input value={s.seller.state} onChange={seller('state')} className={inputCls} /></Field>
          <Field label="SAC code"><input value={s.seller.sac} onChange={seller('sac')} className={inputCls} /></Field>
        </div>
      </Card>
      <Card title="Guest referral add-on" icon={<Share2 size={16} />}>
        <Field label="Price a month (₹)"><input type="number" min={0} value={s.referralAddon.price} onChange={(e) => setS({ ...s, referralAddon: { ...s.referralAddon, price: Number(e.target.value) } })} className={inputCls} /></Field>
        <div className="mt-3 text-xs font-semibold text-ink-500">Included free in</div>
        <div className="mt-1 flex flex-wrap gap-1.5">{plans.filter((p) => !p.archived).map((p) => { const on = s.referralAddon.includedIn.includes(p.id); return <button key={p.id} onClick={() => setS({ ...s, referralAddon: { ...s.referralAddon, includedIn: on ? s.referralAddon.includedIn.filter((x) => x !== p.id) : [...s.referralAddon.includedIn, p.id] } })} className={cn('rounded-full px-3 py-1.5 text-xs font-bold ring-1', on ? 'bg-brand-500 text-white ring-brand-500' : 'bg-white ring-ink-200')}>{p.name}</button> })}</div>
      </Card>
      {can('manager') && <div className="lg:col-span-2"><Button tone="primary" onClick={async () => (await act(() => aapi('PUT', '/billing-settings', s), 'Billing settings saved')) && onSaved()}><Check size={15} /> Save settings</Button></div>}
    </div>
  )
}

// One restaurant's subscription controls, shown on the restaurant page.
type RSub = {
  restaurant: { id: string; name: string; status: string; plan_id: string; billing_cycle: string; trial_ends_at: string | null; current_period_end: string | null; custom_price: number | null; paused_at: string | null; auto_renew: boolean; promo_until: string | null; promo_plan: string | null; coupon: string | null; addons: string[] }
  events: { kind: string; detail: Record<string, unknown>; by_name: string; at: string }[]
  payments: { id: string; plan_id: string; cycle: string; amount: number; status: string; method: string; invoice_no: string | null; coupon: string | null; discount: number; created_at: string; paid_at: string | null; period_end: string | null }[]
}
export function SubscriptionPanel({ id, onChanged }: { id: string; onChanged?: () => void }) {
  const { data, reload } = useQuery<RSub>(`/restaurants/${id}/subscription`)
  const plans = usePlansList()
  const [form, setForm] = useState<'' | 'end-trial' | 'extend' | 'extend-trial' | 'custom-price' | 'promo' | 'coupon' | 'pause'>('')
  const [v, setV] = useState({ days: 7, note: '', price: '', planId: '', until: '', code: '', reason: '' })
  if (!data) return <div className="card mt-4 p-4"><Loading /></div>
  const r = data.restaurant
  const mgr = can('manager')
  const send = async (body: Record<string, unknown>, ok: string) => {
    if (await act(() => aapi('POST', `/restaurants/${id}/subscription`, body), ok)) (setForm(''), void reload(), onChanged?.())
  }
  const promoLive = r.promo_until && new Date(r.promo_until) > new Date()
  const refOn = r.addons?.includes('referrals')
  return (
    <div className="card mt-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-bold"><IndianRupee size={16} className="text-brand-600" /> Subscription controls</div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {r.custom_price !== null && <Badge tone="blue">custom {rupees(r.custom_price)}/mo</Badge>}
          {r.paused_at && <Badge tone="amber">paused {rel(r.paused_at)}</Badge>}
          {promoLive && <Badge tone="green">{r.promo_plan} free until {date(r.promo_until)}</Badge>}
          {r.coupon && <Badge tone="gray">coupon {r.coupon}</Badge>}
          {refOn && <Badge tone="green">referrals add-on</Badge>}
        </div>
      </div>
      {mgr && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setForm(form === 'extend-trial' ? '' : 'extend-trial')}><Clock size={14} /> Extend trial</Button>
          {r.status === 'trial' && <Button size="sm" tone="danger" onClick={() => setForm(form === 'end-trial' ? '' : 'end-trial')}><TimerOff size={14} /> End trial now</Button>}
          <Button size="sm" onClick={() => setForm(form === 'extend' ? '' : 'extend')}><CalendarPlus size={14} /> Add days</Button>
          <Button size="sm" onClick={() => setForm(form === 'custom-price' ? '' : 'custom-price')}><IndianRupee size={14} /> Custom price</Button>
          {promoLive ? <Button size="sm" onClick={() => void send({ action: 'end-promo' }, 'Promotion ended')}><Gift size={14} /> End promotion</Button> : <Button size="sm" onClick={() => setForm(form === 'promo' ? '' : 'promo')}><Gift size={14} /> Promotional access</Button>}
          <Button size="sm" onClick={() => setForm(form === 'coupon' ? '' : 'coupon')}><Ticket size={14} /> Coupon</Button>
          {r.paused_at ? <Button size="sm" tone="soft" onClick={() => void send({ action: 'resume' }, 'Resumed. Paused days were added back.')}><Play size={14} /> Resume</Button> : <Button size="sm" onClick={() => setForm(form === 'pause' ? '' : 'pause')}><PauseCircle size={14} /> Pause</Button>}
          <Button size="sm" onClick={() => void send({ action: 'remind' }, 'Payment reminder sent')}><Send size={14} /> Send reminder</Button>
          <div className="ml-auto flex flex-wrap items-center gap-3">
            <LT on={r.auto_renew} onChange={(on) => void send({ action: 'auto-renew', on }, on ? 'Auto-renew on' : 'Auto-renew off')} label="Auto-renew" />
            <LT on={!!refOn} onChange={(on) => void send({ action: 'addon', addon: 'referrals', on }, on ? 'Referral add-on on' : 'Referral add-on off')} label="Referrals add-on" />
          </div>
        </div>
      )}
      {form && (
        <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="mt-3 flex flex-wrap items-end gap-2 rounded-2xl bg-ink-50 p-3">
          {(form === 'extend' || form === 'extend-trial') && <><Field label="Days"><input type="number" min={1} value={v.days} onChange={(e) => setV({ ...v, days: Number(e.target.value) })} className={cn(inputCls, 'w-24')} /></Field>{form === 'extend' && <Field label="Note"><input value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} placeholder="Goodwill, outage credit…" className={inputCls} /></Field>}<Button tone="primary" onClick={() => void send(form === 'extend' ? { action: 'extend', days: v.days, note: v.note } : { action: 'extend-trial', days: v.days }, `${v.days} days added`)}>Apply</Button></>}
          {form === 'end-trial' && <><div className="mr-auto max-w-md text-sm text-ink-600">End <b>{r.name}</b>'s free trial now? Every counter locks within seconds and the owner is asked to choose a plan. You can give days back with Extend trial.</div><Button tone="danger" onClick={() => void send({ action: 'end-trial' }, 'Trial ended. Their counters lock now.')}>End trial now</Button></>}
          {form === 'custom-price' && <><Field label="Price a month (₹), blank for list price"><input type="number" min={0} value={v.price} onChange={(e) => setV({ ...v, price: e.target.value })} className={cn(inputCls, 'w-48')} /></Field><Button tone="primary" onClick={() => void send({ action: 'custom-price', price: v.price === '' ? null : Number(v.price) }, 'Price saved')}>Save</Button></>}
          {form === 'promo' && <><Field label="Plan"><select value={v.planId} onChange={(e) => setV({ ...v, planId: e.target.value })} className={inputCls}><option value="">Pick</option>{plans.filter((p) => !p.archived).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field><Field label="Free until"><input type="date" value={v.until} onChange={(e) => setV({ ...v, until: e.target.value })} className={inputCls} /></Field><Button tone="primary" disabled={!v.planId || !v.until} onClick={() => void send({ action: 'promo', planId: v.planId, until: new Date(`${v.until}T23:59:00`).toISOString() }, 'Promotional access on')}>Give access</Button></>}
          {form === 'coupon' && <><Field label="Coupon for the next payment (blank removes)"><input value={v.code} onChange={(e) => setV({ ...v, code: e.target.value.toUpperCase() })} className={cn(inputCls, 'font-mono')} /></Field><Button tone="primary" onClick={() => void send({ action: 'coupon', code: v.code || null }, v.code ? 'Coupon attached' : 'Coupon removed')}>Save</Button></>}
          {form === 'pause' && <><Field label="Reason (shown to the restaurant)"><input value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value })} className={inputCls} /></Field><Button tone="primary" onClick={() => void send({ action: 'pause', reason: v.reason }, 'Subscription paused')}>Pause</Button></>}
          <button onClick={() => setForm('')} className="ml-auto grid size-9 place-items-center rounded-lg text-ink-400 hover:bg-white" aria-label="Close"><X size={16} /></button>
        </motion.div>
      )}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div>
          <div className="mb-1 text-xs font-bold tracking-wide text-ink-400 uppercase">Invoices</div>
          <div className="divide-y divide-ink-50 text-sm">
            {data.payments.filter((p) => p.status === 'paid').map((p) => (
              <div key={p.id} className="flex items-center gap-2 py-1.5">
                <span className="font-mono text-xs font-bold">{p.invoice_no ?? '—'}</span><span className="text-ink-500">{date(p.paid_at)}</span>
                <span className="ml-auto font-bold">{rupees(p.amount)}</span>
                <Button size="sm" tone="ghost" onClick={() => void openAuthed(`/api/admin/payments/${p.id}/invoice`)}><FileText size={14} /> GST invoice</Button>
              </div>
            ))}
            {!data.payments.some((p) => p.status === 'paid') && <div className="py-3 text-ink-400">No paid invoices yet.</div>}
          </div>
        </div>
        <div>
          <div className="mb-1 text-xs font-bold tracking-wide text-ink-400 uppercase">History</div>
          <div className="max-h-56 divide-y divide-ink-50 overflow-y-auto text-sm">
            {data.events.map((e, i) => <div key={i} className="flex flex-wrap items-center gap-2 py-1.5"><Badge tone={e.kind === 'paid' ? 'green' : 'gray'}>{evLabel[e.kind] ?? e.kind}</Badge><span className="text-ink-600">{evText(e)}</span><span className="ml-auto text-xs text-ink-400">{e.by_name} · {rel(e.at)}</span></div>)}
            {!data.events.length && <div className="py-3 text-ink-400">No changes yet.</div>}
          </div>
        </div>
      </div>
    </div>
  )
}

// ====================================================================== referrals

type RefRes = {
  totals: { total: number; rewarded: number; pending: number; rejected: number; restaurants: number }
  byRestaurant: { id: string; name: string; plan_id: string; addons: string[]; total: number; rewarded: number; rejected: number }[]
  flagged: { restaurant_id: string; restaurant: string; ip: string; n: number; last: string }[]
  addon: { price: number; includedIn: string[] }
}
export function ReferralsPage() {
  const { data, error, loading, reload } = useQuery<RefRes>('/referrals')
  if (error && !data) return <ErrorBox msg={error} retry={reload} />
  if (loading && !data) return <Loading />
  if (!data) return null
  const t = data.totals
  const conv = t.total ? Math.round((t.rewarded / t.total) * 100) : 0
  return (
    <>
      <PageHead title="Guest referrals" sub={`Guests share a code: the friend gets money off the first order and the referrer earns points. ${rupees(data.addon.price)} a month as an add-on, free on ${data.addon.includedIn.join(', ') || 'no plans'}.`} actions={<Button onClick={() => adminGo('subscriptions')}><IndianRupee size={15} /> Add-on price</Button>} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard index={0} label="Referrals" value={t.total} icon={<Share2 size={20} />} sub={`${t.restaurants} restaurants`} />
        <StatCard index={1} label="Rewarded" value={t.rewarded} icon={<Gift size={20} />} tone="blue" sub={`${conv}% turned into a first order`} />
        <StatCard index={2} label="Waiting for first bill" value={t.pending} icon={<Clock size={20} />} tone="amber" />
        <StatCard index={3} label="Blocked as fraud" value={t.rejected} icon={<ShieldAlert size={20} />} tone="violet" />
      </div>
      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <div className="card overflow-hidden">
          <div className="border-b border-ink-100 px-4 py-3 text-sm font-bold">Restaurants</div>
          <DataTable rows={data.byRestaurant} keyOf={(r) => r.id} onRow={(r) => adminGo('restaurants', r.id)} empty="No restaurant runs referrals yet." cols={[
            { h: 'Restaurant', cell: (r) => <div className="font-bold">{r.name}</div> },
            { h: 'Access', cell: (r) => (r.addons?.includes('referrals') ? <Badge tone="green">add-on</Badge> : data.addon.includedIn.includes(r.plan_id) ? <Badge tone="blue">in {r.plan_id}</Badge> : <Badge tone="gray">off</Badge>) },
            { h: 'Referrals', cell: (r) => r.total },
            { h: 'Rewarded', cell: (r) => r.rewarded },
            { h: 'Blocked', cell: (r) => r.rejected }
          ]} />
        </div>
        <Card title="Fraud watch, 7 days" icon={<ShieldAlert size={16} />}>
          <p className="-mt-1 mb-2 text-xs text-ink-500">Built in: no self-referral, first-time guests only, limits per network and per referrer each month, no referral loops.</p>
          <div className="space-y-2 text-sm">
            {data.flagged.map((f) => <div key={`${f.restaurant_id}${f.ip}`} className="rounded-xl bg-saffron-50 p-2.5"><div className="font-semibold">{f.restaurant}</div><div className="text-xs text-ink-600">{f.n} sign-ups from <span className="font-mono">{f.ip}</span> · {rel(f.last)}</div></div>)}
            {!data.flagged.length && <div className="text-ink-400">Nothing unusual.</div>}
          </div>
        </Card>
      </div>
    </>
  )
}

// ====================================================================== storage

type StorageRes = { ready: boolean; note: string; bucket: string | null; publicBase: string | null; files: number; bytes: number; restaurants: number; top: { name: string; bytes: number; n: number }[] }
export function StoragePage() {
  const { data, error, loading, reload } = useQuery<StorageRes>('/storage')
  const token = useAdmin((s) => s.session?.token)
  const maxTop = useMemo(() => Math.max(1, ...(data?.top ?? []).map((t) => t.bytes)), [data])
  if (error && !data) return <ErrorBox msg={error} retry={reload} />
  if (loading && !data) return <Loading />
  if (!data) return null
  return (
    <>
      <PageHead title="Media storage" sub="Cloudflare R2 holds every photo, video, document and installer." />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard index={0} label="R2 storage" value={0} format={() => (data.ready ? 'Connected' : 'Not set up')} icon={<HardDrive size={20} />} sub={data.ready ? data.bucket ?? '' : data.note} />
        <StatCard index={1} label="Files" value={data.files} icon={<FileText size={20} />} tone="blue" />
        <StatCard index={2} label="Space used" value={data.bytes} format={fmtBytes} icon={<UploadCloud size={20} />} tone="amber" />
        <StatCard index={3} label="Restaurants with files" value={data.restaurants} icon={<Users size={20} />} tone="violet" />
      </div>
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <div className="card p-4"><div className="mb-3 text-sm font-bold">BiteChez library (store photos, installers)</div><MediaLibrary compact admin={token} /></div>
        <Card title="Largest libraries" icon={<HardDrive size={16} />}>
          <div className="space-y-2.5">
            {data.top.map((t) => <div key={t.name}><div className="flex justify-between text-sm"><span className="font-semibold">{t.name}</span><span className="text-ink-500">{fmtBytes(t.bytes)}</span></div><div className="mt-1 h-2 overflow-hidden rounded-full bg-ink-100"><div className="h-full rounded-full bg-brand-500" style={{ width: `${(t.bytes / maxTop) * 100}%` }} /></div></div>)}
            {!data.top.length && <div className="text-sm text-ink-400">No restaurant has uploaded files yet.</div>}
          </div>
        </Card>
      </div>
    </>
  )
}
