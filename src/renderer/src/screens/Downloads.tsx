import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Download, ExternalLink, Copy, RefreshCw, WifiOff, Loader2, FolderDown } from 'lucide-react'
import { Page, Badge, Button, Empty } from '@/components/ui'
import { usePos } from '@/store/pos'
import { api } from '@/lib/api'
import { desktop } from '@/lib/platform'
import { cn } from '@/lib/format'
import { kinds, normDownloads, resourceList, hostLabel, type Downloads } from '@/lib/resources'

// More tools › Download resources. The desktop app, Android app, documentation and extra files the
// BiteChez team links in Admin (usually Google Drive). Polls while open, so admin changes show up live.

const POLL_MS = 10_000
const ago = (v: string) => {
  const s = Math.max(0, (Date.now() - new Date(v).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

export default function DownloadsScreen() {
  const toast = usePos((s) => s.toast)
  const [d, setD] = useState<Downloads | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [fresh, setFresh] = useState<string[]>([])
  const prev = useRef<Map<string, string> | null>(null)
  const [mine, setMine] = useState('')
  useEffect(() => {
    desktop?.info().then((i) => setMine(i.version)).catch(() => {})
  }, [])

  const load = useCallback(async (manual = false) => {
    if (manual) setBusy(true)
    try {
      const r = normDownloads(await api<Downloads>('GET', '/api/public/downloads', { timeoutMs: 10_000 }))
      // Highlight items that changed since the last check, so a live update is noticed.
      const now = new Map(resourceList(r).map((x) => [x.id, `${x.title}|${x.url}|${x.version}|${x.note}`]))
      if (prev.current) {
        const changed = [...now].filter(([id, sig]) => prev.current!.get(id) !== sig).map(([id]) => id)
        if (changed.length) {
          setFresh(changed)
          setTimeout(() => setFresh([]), 4000)
        }
      }
      prev.current = now
      setD(r)
      setErr('')
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not load downloads')
    } finally {
      if (manual) setBusy(false)
    }
  }, [])

  useEffect(() => {
    void load()
    const t = setInterval(() => document.visibilityState === 'visible' && void load(), POLL_MS)
    const onShow = () => document.visibilityState === 'visible' && void load()
    document.addEventListener('visibilitychange', onShow)
    window.addEventListener('focus', onShow)
    return () => (clearInterval(t), document.removeEventListener('visibilitychange', onShow), window.removeEventListener('focus', onShow))
  }, [load])

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url)
      toast({ title: 'Link copied', tone: 'success' })
    } catch {
      toast({ title: 'Could not copy', body: url, tone: 'info' })
    }
  }

  const list = d ? resourceList(d) : []
  const main = list.filter((x) => x.id === 'desktop' || x.id === 'android' || x.id === 'docs')
  const more = list.filter((x) => !main.includes(x))

  return (
    <Page
      title="Download resources"
      toolbar={
        <div className="ml-auto flex items-center gap-2">
          {d && !err && (
            <span className="inline-flex items-center gap-1.5 text-xs text-ink-500">
              <span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-brand-400 opacity-60" /><span className="relative inline-flex size-2 rounded-full bg-brand-500" /></span>
              Live{d.updatedAt ? ` · updated ${ago(d.updatedAt)}` : ''}
            </span>
          )}
          <Button size="sm" tone="ghost" onClick={() => void load(true)} disabled={busy}><RefreshCw size={15} className={cn(busy && 'animate-spin')} /> Refresh</Button>
        </div>
      }
    >
      {!d ? (
        <div className="grid min-h-[50vh] place-items-center">
          {err ? (
            <div className="max-w-sm text-center">
              <WifiOff size={28} className="mx-auto mb-2 text-ink-300" />
              <div className="font-bold">Downloads need the internet</div>
              <p className="mt-1 text-sm text-ink-500">{err}</p>
              <Button className="mt-3" tone="primary" onClick={() => void load(true)}><RefreshCw size={15} /> Try again</Button>
            </div>
          ) : <Loader2 className="animate-spin text-brand-500" />}
        </div>
      ) : !list.length ? (
        <Empty icon={<FolderDown size={28} />} title="Nothing to download yet" body="The BiteChez team will add the desktop app, Android app and user guide here. This page updates by itself." />
      ) : (
        <div className="flex w-full flex-col gap-5">
          {err && <div className="flex items-center gap-2 rounded-xl bg-saffron-50 px-3 py-2 text-xs text-saffron-700"><WifiOff size={14} /> Offline. Showing the last links we had.</div>}
          {main.length > 0 && (
            <div className={cn('grid gap-3', main.length >= 3 ? 'md:grid-cols-3' : main.length === 2 ? 'sm:grid-cols-2' : '')}>
              <AnimatePresence initial={false}>
                {main.map((x, i) => {
                  const K = kinds[x.kind].icon
                  const sub = x.note || (x.id === 'desktop' && mine ? `You have v${mine}` : x.id === 'docs' ? 'How to use every part of BiteChez' : 'Tap to download the latest version')
                  return (
                    <motion.div key={x.id} layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96 }} transition={{ delay: i * 0.04 }}
                      className={cn('card relative flex flex-col overflow-hidden p-4 transition-shadow', fresh.includes(x.id) && 'ring-2 ring-saffron-300')}>
                      {fresh.includes(x.id) && <Badge tone="amber" className="absolute top-3 right-3">Updated</Badge>}
                      <span className="grid size-12 place-items-center rounded-2xl bg-brand-50 text-brand-700"><K size={22} /></span>
                      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[15px] font-bold">{x.title}{x.version && <Badge tone="green">{x.id === 'docs' ? x.version : `v${x.version.replace(/^v/i, '')}`}</Badge>}</div>
                      <p className="mt-0.5 line-clamp-2 flex-1 text-xs text-ink-500">{sub}</p>
                      <div className="mt-1 text-[11px] text-ink-400">{hostLabel(x.url)}</div>
                      <div className="mt-3 flex gap-2">
                        <a href={x.url} target="_blank" rel="noreferrer" className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-brand-600 px-3 text-sm font-bold text-white shadow-sm transition hover:bg-brand-700 active:scale-[.98]">
                          {x.id === 'docs' ? <><ExternalLink size={16} /> Open</> : <><Download size={16} /> Download</>}
                        </a>
                        <Button tone="ghost" aria-label="Copy link" onClick={() => void copy(x.url)}><Copy size={15} /></Button>
                      </div>
                    </motion.div>
                  )
                })}
              </AnimatePresence>
            </div>
          )}

          {more.length > 0 && (
            <div className="card overflow-hidden">
              <div className="px-4 pt-4 pb-2 text-sm font-bold">More resources</div>
              <div className="divide-y divide-ink-100">
                <AnimatePresence initial={false}>
                  {more.map((x) => {
                    const K = kinds[x.kind].icon
                    return (
                      <motion.div key={x.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, height: 0 }}
                        className={cn('flex items-center gap-3 px-4 py-3 transition-colors', fresh.includes(x.id) && 'bg-saffron-50/70')}>
                        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-ink-50 text-ink-600"><K size={18} /></span>
                        <a href={x.url} target="_blank" rel="noreferrer" className="group min-w-0 flex-1">
                          <span className="flex items-center gap-1.5 text-sm font-bold group-hover:text-brand-700">{x.title}{fresh.includes(x.id) && <Badge tone="amber">Updated</Badge>}</span>
                          <span className="block truncate text-xs text-ink-500">{x.note || kinds[x.kind].label}{hostLabel(x.url) ? ` · ${hostLabel(x.url)}` : ''}</span>
                        </a>
                        <Button size="sm" tone="ghost" aria-label="Copy link" onClick={() => void copy(x.url)}><Copy size={14} /></Button>
                        <a href={x.url} target="_blank" rel="noreferrer" aria-label={`Open ${x.title}`} className="grid size-9 place-items-center rounded-xl text-brand-700 ring-1 ring-brand-100 transition hover:bg-brand-50"><Download size={16} /></a>
                      </motion.div>
                    )
                  })}
                </AnimatePresence>
              </div>
            </div>
          )}
          <p className="text-center text-[11px] text-ink-400">Links open in your browser. Google Drive may show a “can’t scan for viruses” page for big files: tap Download anyway.</p>
        </div>
      )}
    </Page>
  )
}
