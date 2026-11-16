import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  UploadCloud, Image as ImageIcon, Film, FileText, FileSpreadsheet, FileCode2, Music, File as FileIcon, Search, Trash2, Copy, Check, X, Loader2, FolderOpen, HardDrive,
  ExternalLink, CloudOff, Package
} from 'lucide-react'
import { api, ApiError, errMsg } from '@/lib/api'
import { uploadFile, fileSrc, mediaSrc, fmtBytes, type LibFile, type FileKind } from '@/lib/media'
import { useAccount } from '@/store/account'
import { cn } from '@/lib/format'
import { Button, Modal, inputCls, spring } from './ui'

// The media library: every image, video, PDF, sheet, document and XML file a restaurant (or the BiteChez admin)
// keeps on Cloudflare R2. Used as a full screen, and as a picker wherever a file is needed (menu photos, store products).

type ListRes = { rows: LibFile[]; stats: { kind: string; n: number; bytes: number }[]; folders: string[]; storage: boolean }
type Uploading = { key: string; name: string; pct: number; error?: string }

const KIND_META: Record<string, { label: string; icon: typeof ImageIcon; tint: string }> = {
  image: { label: 'Images', icon: ImageIcon, tint: 'bg-brand-50 text-brand-600' },
  video: { label: 'Videos', icon: Film, tint: 'bg-saffron-50 text-saffron-600' },
  pdf: { label: 'PDFs', icon: FileText, tint: 'bg-rose-50 text-rose-500' },
  sheet: { label: 'Sheets', icon: FileSpreadsheet, tint: 'bg-brand-50 text-brand-700' },
  doc: { label: 'Documents', icon: FileText, tint: 'bg-ink-100 text-ink-600' },
  xml: { label: 'XML', icon: FileCode2, tint: 'bg-ink-100 text-ink-700' },
  audio: { label: 'Audio', icon: Music, tint: 'bg-saffron-50 text-saffron-700' },
  installer: { label: 'Installers', icon: Package, tint: 'bg-ink-900 text-white' }
}
const QUOTA = 5 * 1024 ** 3
const ACCEPT: Record<string, string> = {
  image: 'image/*', video: 'video/mp4,video/webm,video/quicktime', pdf: 'application/pdf', sheet: '.csv,.xls,.xlsx,.ods', doc: '.txt,.doc,.docx,.pptx,.json', xml: '.xml', audio: 'audio/*', installer: '.exe,.msi,.dmg,.blockmap,.yml'
}

export function KindIcon({ kind, size = 18, className }: { kind: string; size?: number; className?: string }) {
  const M = KIND_META[kind]?.icon ?? FileIcon
  return <M size={size} className={className} />
}

function useLibrary(admin: string | undefined, kind: string, q: string, folder: string) {
  const [data, setData] = useState<ListRes | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const seq = useRef(0)
  const reload = useCallback(async () => {
    const token = admin ?? useAccount.getState().account?.token
    if (!token) return setError('Sign in to use the media library.')
    const n = ++seq.current
    setLoading(true)
    const p = new URLSearchParams()
    if (kind) p.set('kind', kind)
    if (q) p.set('q', q)
    if (folder) p.set('folder', folder)
    try {
      const d = await api<ListRes>('GET', `${admin ? '/api/admin/files' : '/api/files'}?${p}`, { token })
      if (n === seq.current) (setData(d), setError(''))
    } catch (e) {
      if (n === seq.current) setError(errMsg(e))
    } finally {
      if (n === seq.current) setLoading(false)
    }
  }, [admin, kind, q, folder])
  useEffect(() => {
    const t = setTimeout(() => void reload(), q ? 250 : 0)
    return () => clearTimeout(t)
  }, [reload, q])
  return { data, error, loading, reload, setData }
}

export function MediaLibrary({ accept, onPick, admin, folder: defaultFolder = '', compact }: {
  /** Only these kinds can be picked and uploaded. */
  accept?: FileKind[]
  /** Picker mode: called with the chosen file. */
  onPick?: (f: LibFile) => void
  /** BiteChez admin token: shows the platform library instead of the restaurant's. */
  admin?: string
  folder?: string
  compact?: boolean
}) {
  const [kind, setKind] = useState<string>(accept?.length === 1 ? accept[0] : '')
  const [q, setQ] = useState('')
  const [folder, setFolder] = useState('')
  const [open, setOpen] = useState<LibFile | null>(null)
  const [ups, setUps] = useState<Uploading[]>([])
  const [drag, setDrag] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const { data, error, loading, reload, setData } = useLibrary(admin, kind, q, folder)
  const used = (data?.stats ?? []).reduce((a, s) => a + s.bytes, 0)
  const kinds = Object.keys(KIND_META).filter((k) => (accept ? accept.includes(k as FileKind) : k !== 'installer' || !!admin))
  const storageOff = data && !data.storage

  const send = async (files: FileList | File[]) => {
    for (const file of [...files]) {
      const key = `${file.name}-${Math.random()}`
      setUps((u) => [...u, { key, name: file.name, pct: 0 }])
      try {
        const f = await uploadFile(file, { admin, folder: folder || defaultFolder, onProgress: (pct) => setUps((u) => u.map((x) => (x.key === key ? { ...x, pct } : x))) })
        setUps((u) => u.filter((x) => x.key !== key))
        setData((d) => (d ? { ...d, rows: [f, ...d.rows], stats: bump(d.stats, f) } : d))
        if (onPick && files.length === 1 && (!accept || accept.includes(f.kind as FileKind))) onPick(f)
      } catch (e) {
        const msg = e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Upload failed'
        setUps((u) => u.map((x) => (x.key === key ? { ...x, error: msg } : x)))
      }
    }
  }

  return (
    <div
      className={cn('relative flex min-h-0 flex-col', !compact && 'h-full')}
      onDragOver={(e) => (e.preventDefault(), setDrag(true))}
      onDragLeave={(e) => e.currentTarget === e.target && setDrag(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDrag(false)
        if (e.dataTransfer.files.length && !storageOff) void send(e.dataTransfer.files)
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-56">
          <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search files" className={cn(inputCls, 'pl-9')} />
        </div>
        {!!data?.folders.length && (
          <select value={folder} onChange={(e) => setFolder(e.target.value)} className={cn(inputCls, 'w-auto')} aria-label="Folder">
            <option value="">All folders</option>
            {data.folders.map((f) => <option key={f}>{f}</option>)}
          </select>
        )}
        <Button tone="primary" disabled={!!storageOff} onClick={() => input.current?.click()}><UploadCloud size={16} /> Upload</Button>
        <input ref={input} type="file" multiple hidden accept={(accept ?? kinds).map((k) => ACCEPT[k]).join(',')} onChange={(e) => (e.target.files && void send(e.target.files), (e.target.value = ''))} />
      </div>

      <div className="no-scrollbar mt-3 flex gap-1.5 overflow-x-auto pb-1">
        {(accept?.length === 1 ? [] : ['', ...kinds]).map((k) => {
          const n = k ? data?.stats.find((s) => s.kind === k)?.n ?? 0 : (data?.stats ?? []).reduce((a, s) => a + s.n, 0)
          return (
            <button key={k || 'all'} onClick={() => setKind(k)} className={cn('flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ring-1 transition', kind === k ? 'bg-brand-500 text-white ring-brand-500' : 'bg-white text-ink-600 ring-ink-200 hover:ring-ink-300')}>
              {k && <KindIcon kind={k} size={13} />} {k ? KIND_META[k].label : 'All files'} <span className={cn('tabular-nums', kind === k ? 'text-white/80' : 'text-ink-400')}>{n}</span>
            </button>
          )
        })}
      </div>

      {!admin && !compact && data && (
        <div className="mt-2 flex items-center gap-3 text-xs text-ink-500">
          <HardDrive size={14} className="shrink-0 text-ink-400" />
          <div className="h-1.5 max-w-60 flex-1 overflow-hidden rounded-full bg-ink-100"><div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.min(100, (used / QUOTA) * 100)}%` }} /></div>
          <span className="tabular-nums">{fmtBytes(used)} of 5 GB</span>
        </div>
      )}

      <AnimatePresence>
        {ups.map((u) => (
          <motion.div key={u.key} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mt-2 overflow-hidden">
            <div className={cn('flex items-center gap-3 rounded-xl px-3 py-2 text-sm ring-1', u.error ? 'bg-rose-50 ring-rose-100' : 'bg-brand-50/60 ring-brand-100')}>
              {u.error ? <X size={16} className="text-rose-500" /> : <Loader2 size={16} className="animate-spin text-brand-600" />}
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{u.name}</div>
                {u.error ? <div className="text-xs text-rose-600">{u.error}</div> : <div className="mt-1 h-1 overflow-hidden rounded-full bg-white"><motion.div className="h-full bg-brand-500" animate={{ width: `${u.pct}%` }} /></div>}
              </div>
              {u.error ? <button onClick={() => setUps((x) => x.filter((y) => y.key !== u.key))} className="text-xs font-bold text-rose-600">Dismiss</button> : <span className="text-xs font-bold tabular-nums text-brand-700">{u.pct}%</span>}
            </div>
          </motion.div>
        ))}
      </AnimatePresence>

      <div className={cn('mt-3 min-h-0 flex-1', !compact && 'overflow-y-auto')}>
        {storageOff ? (
          <Blank icon={<CloudOff size={26} />} title="File storage is not switched on yet" body={admin ? 'Add the Cloudflare R2 settings to the server .env file and restart it. Uploads go straight to R2 after that.' : 'BiteChez is setting up file storage. Photos still save on menu items in the meantime.'} />
        ) : error && !data ? (
          <Blank icon={<CloudOff size={26} />} title="Could not open the library" body={error} action={<Button onClick={() => void reload()}>Try again</Button>} />
        ) : !data ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{Array.from({ length: 10 }, (_, i) => <div key={i} className="aspect-square animate-pulse rounded-2xl bg-ink-50" />)}</div>
        ) : !data.rows.length ? (
          <Blank
            icon={<FolderOpen size={26} />}
            title={q ? 'No files match' : 'Your library is empty'}
            body={q ? 'Try another name.' : 'Drop files here or tap Upload. Photos, videos, PDFs, spreadsheets, documents and XML all work.'}
            action={!q ? <Button tone="primary" onClick={() => input.current?.click()}><UploadCloud size={16} /> Upload files</Button> : undefined}
          />
        ) : (
          <div className={cn('grid grid-cols-2 gap-3 sm:grid-cols-3', compact ? 'md:grid-cols-4' : 'lg:grid-cols-5 2xl:grid-cols-6', loading && 'opacity-70')}>
            {data.rows.map((f, i) => {
              const pickable = !accept || accept.includes(f.kind as FileKind)
              return (
                <motion.button
                  key={f.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: pickable ? 1 : 0.4, y: 0 }}
                  transition={{ delay: Math.min(i, 24) * 0.015 }}
                  whileTap={{ scale: 0.97 }}
                  disabled={!!onPick && !pickable}
                  onClick={() => (onPick ? onPick(f) : setOpen(f))}
                  className="group overflow-hidden rounded-2xl bg-white text-left ring-1 ring-ink-100 transition hover:shadow-md hover:ring-brand-200"
                >
                  <Thumb f={f} />
                  <div className="px-2.5 py-2">
                    <div className="truncate text-xs font-bold text-ink-800">{f.name}</div>
                    <div className="mt-0.5 flex items-center gap-1 text-[11px] text-ink-400"><KindIcon kind={f.kind} size={11} /> {fmtBytes(f.bytes)}</div>
                  </div>
                </motion.button>
              )
            })}
          </div>
        )}
      </div>

      <AnimatePresence>
        {drag && !storageOff && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-3xl border-2 border-dashed border-brand-400 bg-brand-50/90">
            <div className="text-center"><UploadCloud size={34} className="mx-auto text-brand-500" /><div className="mt-2 font-bold text-brand-700">Drop to upload</div></div>
          </motion.div>
        )}
      </AnimatePresence>

      <FileDetail f={open} admin={admin} onClose={() => setOpen(null)} onChanged={(f) => setData((d) => (d ? { ...d, rows: f ? d.rows.map((x) => (x.id === f.id ? f : x)) : d.rows.filter((x) => x.id !== open?.id) } : d))} />
    </div>
  )
}

const bump = (stats: ListRes['stats'], f: LibFile) => {
  const has = stats.some((s) => s.kind === f.kind)
  return has ? stats.map((s) => (s.kind === f.kind ? { ...s, n: s.n + 1, bytes: s.bytes + f.bytes } : s)) : [...stats, { kind: f.kind, n: 1, bytes: f.bytes }]
}

function Thumb({ f, big }: { f: LibFile; big?: boolean }) {
  // The public R2 address first; if it does not load (public access off or a wrong domain), the server's signed link.
  const [tries, setTries] = useState(0)
  const src = tries === 0 ? fileSrc(f) : mediaSrc(`/api/files/${f.id}/raw`)!
  const broken = tries > 1 || (tries === 1 && fileSrc(f) === src)
  if (f.kind === 'image' && !broken) return <div className={cn('bg-ink-50', big ? 'max-h-[50vh]' : 'aspect-square')}><img src={src} alt="" loading="lazy" onError={() => setTries((t) => t + 1)} className={cn('h-full w-full', big ? 'max-h-[50vh] object-contain' : 'object-cover transition duration-300 group-hover:scale-105')} /></div>
  if (f.kind === 'video' && big) return <video src={src} controls className="max-h-[50vh] w-full rounded-xl bg-black" />
  if (f.kind === 'audio' && big) return <audio src={src} controls className="w-full" />
  const m = KIND_META[f.kind]
  return (
    <div className={cn('grid place-items-center', big ? 'h-40 rounded-xl' : 'aspect-square', m?.tint ?? 'bg-ink-50 text-ink-500')}>
      <div className="text-center">
        <KindIcon kind={f.kind} size={big ? 40 : 30} className="mx-auto" />
        <div className="mt-1 text-[10px] font-extrabold tracking-wider uppercase opacity-70">{f.name.split('.').pop()}</div>
      </div>
    </div>
  )
}

function FileDetail({ f, admin, onClose, onChanged }: { f: LibFile | null; admin?: string; onClose: () => void; onChanged: (f: LibFile | null) => void }) {
  const [name, setName] = useState('')
  const [folder, setFolder] = useState('')
  const [copied, setCopied] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => {
    if (f) (setName(f.name), setFolder(f.folder), setConfirm(false), setErr(''))
  }, [f])
  if (!f) return null
  const token = admin ?? useAccount.getState().account?.token
  const base = admin ? '/api/admin/files' : '/api/files'
  const save = async () => {
    setBusy(true)
    try {
      await api('PATCH', `${base}/${f.id}`, { token, body: { name, folder } })
      onChanged({ ...f, name, folder })
      onClose()
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  const del = async () => {
    setBusy(true)
    try {
      await api('DELETE', `${base}/${f.id}`, { token })
      onChanged(null)
      onClose()
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal open={!!f} onClose={onClose} title={<span className="flex items-center gap-2"><KindIcon kind={f.kind} /> <span className="truncate">{f.name}</span></span>} footer={
      <div className="flex w-full flex-wrap items-center gap-2">
        {confirm ? (
          <>
            <span className="mr-auto text-sm font-semibold text-rose-600">Delete for good? Items using it lose the file.</span>
            <Button onClick={() => setConfirm(false)}>Keep</Button>
            <Button tone="danger" disabled={busy} onClick={() => void del()}><Trash2 size={15} /> Delete</Button>
          </>
        ) : (
          <>
            <Button tone="danger" className="mr-auto" onClick={() => setConfirm(true)}><Trash2 size={15} /> Delete</Button>
            {!admin && <Button tone="primary" disabled={busy || !name.trim()} onClick={() => void save()}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Save</Button>}
          </>
        )}
      </div>
    }>
      <Thumb f={f} big />
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {!admin ? (
          <>
            <label className="text-xs font-bold text-ink-500">Name<input value={name} onChange={(e) => setName(e.target.value)} className={cn(inputCls, 'mt-1')} /></label>
            <label className="text-xs font-bold text-ink-500">Folder<input value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="e.g. Menu, Offers" className={cn(inputCls, 'mt-1')} /></label>
          </>
        ) : null}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-500">
        <span>{fmtBytes(f.bytes)}</span><span>{f.mime}</span><span>Added {new Date(f.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
      </div>
      {f.kind !== 'installer' && (
        <div className="mt-3 flex gap-2">
          <Button size="sm" onClick={() => (void navigator.clipboard?.writeText(fileSrc(f)), setCopied(true), setTimeout(() => setCopied(false), 1500))}>{copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy link'}</Button>
          <Button size="sm" onClick={() => window.open(fileSrc(f), '_blank', 'noopener')}><ExternalLink size={14} /> Open</Button>
        </div>
      )}
      {err && <div className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-600">{err}</div>}
    </Modal>
  )
}

function Blank({ icon, title, body, action }: { icon: ReactNode; title: string; body: string; action?: ReactNode }) {
  return (
    <div className="grid place-items-center py-16 text-center">
      <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring} className="grid size-16 place-items-center rounded-3xl bg-brand-50 text-brand-500">{icon}</motion.div>
      <div className="mt-3 font-bold">{title}</div>
      <p className="mt-1 max-w-sm text-sm text-ink-500">{body}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

/** A modal that lets the user pick a file from the library, or upload a new one. */
export function MediaPicker({ open, onClose, onPick, accept, admin, title = 'Media library', folder }: {
  open: boolean; onClose: () => void; onPick: (f: LibFile) => void; accept?: FileKind[]; admin?: string; title?: string; folder?: string
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} wide>
      <div className="max-h-[70vh] min-h-[40vh] overflow-y-auto">
        {open && <MediaLibrary compact accept={accept} admin={admin} folder={folder} onPick={(f) => (onPick(f), onClose())} />}
      </div>
    </Modal>
  )
}
