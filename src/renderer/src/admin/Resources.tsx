import { useEffect, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { MonitorDown, Monitor, Smartphone, BookOpen, Plus, Trash2, ArrowUp, ArrowDown, Check, ExternalLink, Radio } from 'lucide-react'
import { Button, Field, inputCls } from '@/components/ui'
import { cn } from '@/lib/format'
import { kinds, normDownloads, hostLabel, type Downloads, type DlKind, type DlLink } from '@/lib/resources'
import { useQuery, aapi, act, can, rel } from './kit'

// Admin editor for Download resources: desktop app, Android app, documentation (usually Google Drive
// links) and any number of extra items. Restaurants see changes in More tools › Download resources
// within a few seconds, without reloading.

const newId = () => Math.random().toString(36).slice(2, 10)
const isLink = (v: string) => !v || /^https:\/\/\S+$/i.test(v.trim())

export function DownloadResources() {
  const { data, reload } = useQuery<Downloads>('/downloads')
  const [f, setF] = useState<Downloads | null>(null)
  useEffect(() => { if (data) setF(normDownloads(data)) }, [data])
  if (!f) return null
  const mgr = can('manager')
  const set = (k: 'desktop' | 'android' | 'docs', p: Partial<DlLink>) => setF({ ...f, [k]: { ...f[k], ...p } })
  const setX = (i: number, p: Partial<Downloads['extra'][number]>) => setF({ ...f, extra: f.extra.map((x, j) => (j === i ? { ...x, ...p } : x)) })
  const move = (i: number, d: -1 | 1) => {
    const e = [...f.extra]
    const j = i + d
    if (j < 0 || j >= e.length) return
    ;[e[i], e[j]] = [e[j], e[i]]
    setF({ ...f, extra: e })
  }
  const bad = [f.desktop.url, f.android.url, f.docs.url, ...f.extra.map((x) => x.url)].some((u) => !isLink(u)) || f.extra.some((x) => !x.title.trim() || !x.url.trim())
  const save = () => void act(() => aapi('PUT', '/downloads', { ...f, extra: f.extra.map((x) => ({ ...x, title: x.title.trim(), url: x.url.trim() })) }), 'Download resources saved. Restaurants see them now.').then((ok) => { if (ok) void reload() })

  const row = (k: 'desktop' | 'android' | 'docs', label: string, icon: ReactNode, hint: string, verLabel: string, verHint: string, noteHint: string) => (
    <div className="rounded-xl bg-ink-50/70 p-3 ring-1 ring-ink-100">
      <div className="mb-2 flex items-center gap-2 text-sm font-bold">{icon} {label}{f[k].url && <a href={f[k].url} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-brand-700 underline">Open <ExternalLink size={11} /></a>}</div>
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_7rem]">
        <Field label="Link (Google Drive or any https link)"><input value={f[k].url} onChange={(e) => set(k, { url: e.target.value })} placeholder={hint} className={cn(inputCls, !isLink(f[k].url) && 'ring-rose-300')} disabled={!mgr} /></Field>
        <Field label={verLabel}><input value={f[k].version} onChange={(e) => set(k, { version: e.target.value })} placeholder={verHint} className={inputCls} disabled={!mgr} /></Field>
      </div>
      <div className="mt-1"><Field label="Note for users (optional)"><input value={f[k].note} onChange={(e) => set(k, { note: e.target.value })} placeholder={noteHint} maxLength={200} className={inputCls} disabled={!mgr} /></Field></div>
      {!isLink(f[k].url) && <div className="mt-1 text-[11px] font-semibold text-rose-600">Use a full https:// link</div>}
    </div>
  )

  return (
    <div className="card mb-4 p-4">
      <div className="flex flex-wrap items-center gap-2 text-sm font-bold"><MonitorDown size={16} className="text-brand-600" /> Download resources
        <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700"><Radio size={11} /> Live</span>
        {f.updatedAt && <span className="text-xs font-normal text-ink-400">saved {rel(f.updatedAt)}</span>}
      </div>
      <p className="mt-1 text-xs text-ink-500">Shown to every restaurant in More tools › Download resources (and Contact &amp; help). Changes reach open screens within a few seconds. For Google Drive, share the file or folder as “Anyone with the link”.</p>
      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        {row('desktop', 'Windows desktop app', <Monitor size={15} className="text-ink-500" />, 'https://drive.google.com/… (.exe)', 'Version', '1.1.0', 'e.g. Faster printing and a new help chat')}
        {row('android', 'Android app', <Smartphone size={15} className="text-ink-500" />, 'https://drive.google.com/… (.apk)', 'Version', '1.1.0', 'e.g. For Sunmi, iMin and Android phones')}
        {row('docs', 'Documentation', <BookOpen size={15} className="text-ink-500" />, 'https://drive.google.com/… (PDF or folder)', 'Edition', 'Dec 2026', 'e.g. Step-by-step guide with screenshots')}
      </div>

      <div className="mt-4 flex items-center gap-2 text-sm font-bold">More resources <span className="text-xs font-normal text-ink-500">Videos, driver files, price lists… shown after the three above, in this order.</span></div>
      <div className="mt-2 grid gap-2">
        <AnimatePresence initial={false}>
          {f.extra.map((x, i) => {
            const K = kinds[x.kind].icon
            return (
              <motion.div key={x.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} className="rounded-xl bg-ink-50/70 p-3 ring-1 ring-ink-100">
                <div className="grid gap-2 md:grid-cols-[9rem_minmax(0,1fr)_minmax(0,1.4fr)_auto] md:items-end">
                  <Field label="Type">
                    <div className="relative"><K size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-400" />
                      <select value={x.kind} onChange={(e) => setX(i, { kind: e.target.value as DlKind })} className={cn(inputCls, 'pl-8')} disabled={!mgr}>
                        {(Object.keys(kinds) as DlKind[]).map((k) => <option key={k} value={k}>{kinds[k].label}</option>)}
                      </select>
                    </div>
                  </Field>
                  <Field label="Name"><input value={x.title} onChange={(e) => setX(i, { title: e.target.value })} placeholder="e.g. Printer driver for Windows" maxLength={80} className={cn(inputCls, !x.title.trim() && 'ring-rose-300')} disabled={!mgr} /></Field>
                  <Field label="Link"><input value={x.url} onChange={(e) => setX(i, { url: e.target.value })} placeholder="https://drive.google.com/…" className={cn(inputCls, (!x.url.trim() || !isLink(x.url)) && 'ring-rose-300')} disabled={!mgr} /></Field>
                  {mgr && (
                    <div className="flex gap-1 max-md:justify-end">
                      <Button size="sm" tone="ghost" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={14} /></Button>
                      <Button size="sm" tone="ghost" aria-label="Move down" disabled={i === f.extra.length - 1} onClick={() => move(i, 1)}><ArrowDown size={14} /></Button>
                      <Button size="sm" tone="ghost" aria-label="Remove" onClick={() => setF({ ...f, extra: f.extra.filter((_, j) => j !== i) })}><Trash2 size={14} className="text-rose-600" /></Button>
                    </div>
                  )}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <input value={x.note} onChange={(e) => setX(i, { note: e.target.value })} placeholder="Short note for users (optional)" maxLength={200} className={cn(inputCls, 'min-w-0 flex-1')} disabled={!mgr} />
                  {x.url && isLink(x.url) && <span className="text-[11px] text-ink-400">{hostLabel(x.url)}</span>}
                </div>
              </motion.div>
            )
          })}
        </AnimatePresence>
        {!f.extra.length && <div className="rounded-xl border border-dashed border-ink-200 p-3 text-center text-xs text-ink-400">No extra resources yet.</div>}
      </div>

      {mgr && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <Button size="sm" disabled={f.extra.length >= 30} onClick={() => setF({ ...f, extra: [...f.extra, { id: newId(), title: '', kind: 'file', url: '', note: '' }] })}><Plus size={14} /> Add resource</Button>
          <div className="flex items-center gap-2">
            {bad && <span className="text-xs font-semibold text-rose-600">Fill the name and an https:// link for each item</span>}
            <Button size="sm" tone="primary" disabled={bad} onClick={save}><Check size={14} /> Save resources</Button>
          </div>
        </div>
      )}
    </div>
  )
}
