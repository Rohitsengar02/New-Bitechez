import { useCallback, useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { motion, AnimatePresence } from 'motion/react'
import { Search, ChevronLeft, ChevronRight, Loader2, AlertTriangle, X } from 'lucide-react'
import { api, ApiError } from '@/lib/api'
import { cn } from '@/lib/format'
import { Badge, type BadgeTone } from '@/components/ui'

// Shared pieces for the admin panel: session, data loading, tables, filters, status badges.

export type AdminUser = { id: string; name: string; email: string; role: 'owner' | 'manager' | 'support' | 'viewer' }
type Session = { token: string; admin: AdminUser; expiresAt: number } | null

const KEY = 'bitechez-admin'
const load = (): Session => {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Session
    return s && s.expiresAt > Date.now() ? s : null
  } catch {
    return null
  }
}

export const useAdmin = create<{ session: Session; setSession: (s: Session) => void }>((set) => ({
  session: load(),
  setSession: (s) => {
    try {
      if (s) localStorage.setItem(KEY, JSON.stringify(s))
      else localStorage.removeItem(KEY)
    } catch {
      /* ignore */
    }
    set({ session: s })
  }
}))

export const adminGo = (page: string, id?: string) => {
  location.hash = `#/admin/${page}${id ? `/${id}` : ''}`
}

const rank = { viewer: 0, support: 1, manager: 2, owner: 3 }
export const can = (min: AdminUser['role']) => {
  const r = useAdmin.getState().session?.admin.role
  return !!r && rank[r] >= rank[min]
}

/** Admin API call. A 401 signs the admin out. */
export async function aapi<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  const s = useAdmin.getState().session
  try {
    return await api<T>(method, `/api/admin${path}`, { token: s?.token, body, timeoutMs: 30_000 })
  } catch (e) {
    if (e instanceof ApiError && e.status === 401 && s) useAdmin.getState().setSession(null)
    throw e
  }
}

export function useQuery<T>(path: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const seq = useRef(0)
  const reload = useCallback(async () => {
    if (!path) return
    const n = ++seq.current
    setLoading(true)
    try {
      const d = await aapi<T>('GET', path)
      if (n === seq.current) (setData(d), setError(''))
    } catch (e) {
      if (n === seq.current) setError(e instanceof Error ? e.message : 'Failed to load')
    } finally {
      if (n === seq.current) setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ...deps])
  useEffect(() => {
    void reload()
  }, [reload])
  return { data, error, loading, reload, setData }
}

export function useDebounced<T>(v: T, ms = 300) {
  const [d, setD] = useState(v)
  useEffect(() => {
    const t = setTimeout(() => setD(v), ms)
    return () => clearTimeout(t)
  }, [v, ms])
  return d
}

export const qs = (o: Record<string, string | number | undefined | null>) => {
  const p = Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '')
  return p.length ? `?${p.map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&')}` : ''
}

export const date = (v: string | number | null | undefined, withTime = false) =>
  v ? new Date(v).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}) }) : '—'
export const rel = (v: string | number | null | undefined) => {
  if (!v) return 'never'
  const s = (Date.now() - new Date(v).getTime()) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return `${Math.floor(s / 86400)} d ago`
}
export const rupees = (n: number | null | undefined) => `₹${Math.round(n ?? 0).toLocaleString('en-IN')}`

const statusTone: Record<string, BadgeTone> = {
  trial: 'amber', active: 'green', past_due: 'red', suspended: 'red', cancelled: 'gray',
  paid: 'green', pending: 'amber', failed: 'red', refunded: 'gray',
  ready: 'green', qr_ready: 'amber', authenticating: 'amber', initializing: 'amber', disconnected: 'gray', not_connected: 'gray', created: 'gray', action_required: 'red',
  sent: 'green', queued: 'amber', sending: 'amber', blocked: 'red', disabled: 'red'
}
const statusLabel: Record<string, string> = { past_due: 'Payment due', qr_ready: 'Waiting for scan', not_connected: 'Not linked', ready: 'Connected' }
export function Status({ s }: { s: string | null | undefined }) {
  const v = s ?? 'not_connected'
  return <Badge tone={statusTone[v] ?? 'gray'} dot>{statusLabel[v] ?? v.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())}</Badge>
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="relative block min-w-0 flex-1 sm:max-w-xs">
      <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-400" />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="h-10 w-full rounded-xl bg-white pr-8 pl-9 text-sm ring-1 ring-ink-200 outline-none focus:ring-2 focus:ring-brand-400" />
      {value && <button onClick={() => onChange('')} className="absolute top-1/2 right-2 -translate-y-1/2 text-ink-400" aria-label="Clear"><X size={15} /></button>}
    </label>
  )
}

export function Select({ value, onChange, options, label }: { value: string; onChange: (v: string) => void; options: [string, string][]; label: string }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="h-10 rounded-xl bg-white px-3 text-sm font-semibold ring-1 ring-ink-200 outline-none focus:ring-2 focus:ring-brand-400">
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  )
}

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  return (
    <div className="flex items-center justify-between gap-3 border-t border-ink-100 px-4 py-3 text-xs font-semibold text-ink-500">
      <span>{total === 0 ? 'No results' : `${(page - 1) * pageSize + 1}–${Math.min(total, page * pageSize)} of ${total.toLocaleString('en-IN')}`}</span>
      <div className="flex items-center gap-1">
        <button disabled={page <= 1} onClick={() => onPage(page - 1)} className="grid size-8 place-items-center rounded-lg ring-1 ring-ink-200 disabled:opacity-40" aria-label="Previous page"><ChevronLeft size={15} /></button>
        <span className="px-2">{page} / {pages}</span>
        <button disabled={page >= pages} onClick={() => onPage(page + 1)} className="grid size-8 place-items-center rounded-lg ring-1 ring-ink-200 disabled:opacity-40" aria-label="Next page"><ChevronRight size={15} /></button>
      </div>
    </div>
  )
}

export function Loading({ className }: { className?: string }) {
  return <div className={cn('grid place-items-center py-16', className)}><Loader2 className="animate-spin text-brand-500" /></div>
}

export function ErrorBox({ msg, retry }: { msg: string; retry?: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-rose-50 p-4 text-sm text-rose-700 ring-1 ring-rose-100">
      <AlertTriangle size={18} className="shrink-0" />
      <span className="flex-1">{msg}</span>
      {retry && <button onClick={retry} className="font-bold underline">Retry</button>}
    </div>
  )
}

export function PageHead({ title, sub, actions }: { title: string; sub?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
        {sub && <p className="mt-0.5 text-sm text-ink-500">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

/** A responsive table: rows on desktop, stacked cards on phones. */
export function DataTable<T>({ rows, cols, onRow, empty, keyOf }: {
  rows: T[]
  cols: { h: string; cell: (r: T) => React.ReactNode; className?: string; mobile?: boolean }[]
  onRow?: (r: T) => void
  empty: string
  keyOf: (r: T) => string
}) {
  if (!rows.length) return <div className="py-14 text-center text-sm text-ink-400">{empty}</div>
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-ink-100 text-left text-[11px] font-bold tracking-wide text-ink-400 uppercase">
              {cols.map((c) => <th key={c.h} className={cn('px-4 py-2.5 whitespace-nowrap', c.className)}>{c.h}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <motion.tr key={keyOf(r)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(i, 20) * 0.012 }} onClick={() => onRow?.(r)} className={cn('border-b border-ink-50 last:border-0', onRow && 'cursor-pointer hover:bg-brand-50/40')}>
                {cols.map((c) => <td key={c.h} className={cn('px-4 py-3 align-middle', c.className)}>{c.cell(r)}</td>)}
              </motion.tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="divide-y divide-ink-100 md:hidden">
        {rows.map((r) => (
          <div key={keyOf(r)} role={onRow ? 'button' : undefined} tabIndex={onRow ? 0 : undefined} onClick={() => onRow?.(r)} onKeyDown={(e) => e.key === 'Enter' && onRow?.(r)} className={cn('block w-full px-4 py-3 text-left', onRow && 'cursor-pointer active:bg-ink-50')}>
            {cols.filter((c) => c.mobile !== false).map((c, i) => (
              <div key={c.h} className={cn('flex items-center justify-between gap-3', i > 0 && 'mt-1 text-xs')}>
                {i > 0 && <span className="text-ink-400">{c.h}</span>}
                <span className={cn('min-w-0', i === 0 ? 'w-full' : 'text-right')}>{c.cell(r)}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  )
}

/** Small toast for admin actions. */
export const useNotice = create<{ msg: { text: string; tone: 'ok' | 'err' } | null; show: (text: string, tone?: 'ok' | 'err') => void }>((set) => ({
  msg: null,
  show: (text, tone = 'ok') => {
    set({ msg: { text, tone } })
    setTimeout(() => set((s) => (s.msg?.text === text ? { msg: null } : s)), 3500)
  }
}))
export function Notice() {
  const msg = useNotice((s) => s.msg)
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[90] flex justify-center px-4 lg:bottom-6">
      <AnimatePresence>
        {msg && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} className={cn('pointer-events-auto rounded-2xl px-4 py-3 text-sm font-semibold shadow-xl', msg.tone === 'ok' ? 'bg-ink-900 text-white' : 'bg-rose-600 text-white')}>
            {msg.text}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** Runs an admin action with a notice on success or failure. */
export async function act(fn: () => Promise<unknown>, ok: string) {
  try {
    await fn()
    useNotice.getState().show(ok)
    return true
  } catch (e) {
    useNotice.getState().show(e instanceof Error ? e.message : 'Failed', 'err')
    return false
  }
}
