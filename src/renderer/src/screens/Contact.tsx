import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Headset, Phone, Mail, Globe, MapPin, Clock, MessageCircle, Link2, Download, Bot, Send, RotateCcw, ArrowLeft, RefreshCw, Inbox, CheckCircle2, Loader2,
  ThumbsUp, CircleHelp, ChevronRight, WifiOff
} from 'lucide-react'
import { Page, Badge, Button } from '@/components/ui'
import { useAccount } from '@/store/account'
import { usePos } from '@/store/pos'
import { api } from '@/lib/api'
import { desktop } from '@/lib/platform'
import { cn } from '@/lib/format'
import { kinds, normDownloads, resourceList, type Downloads as Dls } from '@/lib/resources'

// More tools › Contact & help. The BiteChez contact details and the latest app downloads (both set in Admin),
// and a help chat with no typing: the owner taps options written by the BiteChez team, reads the answers,
// and can send a topic to the team. Replies from the team come back here.

type Qa = { id: string; parent_id: string | null; label: string; answer: string; icon: string; raise: boolean; sort: number }
type Contact = {
  title: string; subtitle: string; phone: string; whatsapp: string; email: string; website: string
  address: string; hours: string; mapUrl: string; instagram: string; facebook: string; youtube: string; note: string
}
type Msg = { id: string; author: 'user' | 'admin' | 'bot'; name: string; text: string; created_at: string }
type Query = { id: string; topic: string; path: string[]; status: 'open' | 'answered' | 'closed'; user_unread: number; created_at: string; updated_at: string; messages: Msg[] }
type Data = { contact: Contact; downloads: Partial<Dls>; qa: Qa[]; queries: Query[] }

type Line = { id: number; from: 'bot' | 'me'; text: string }
type Opt = { key: string; label: string; icon?: string; tone?: 'brand' | 'soft' | 'ghost'; run: () => void }

const REPLIES = [
  { kind: 'solved', label: 'Thanks, that solved it', icon: ThumbsUp },
  { kind: 'not_solved', label: 'Not solved yet', icon: CircleHelp },
  { kind: 'call_me', label: 'Please call me', icon: Phone },
  { kind: 'more_time', label: 'I will try and get back', icon: Clock }
] as const
const STATUS = { open: { label: 'Waiting for team', tone: 'amber' }, answered: { label: 'Team replied', tone: 'green' }, closed: { label: 'Closed', tone: 'gray' } } as const
const time = (v: string) => new Date(v).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
const digits = (p: string) => p.replace(/[^\d]/g, '').replace(/^0+/, '')
const wa = (p: string) => `https://wa.me/${digits(p).length === 10 ? '91' + digits(p) : digits(p)}`

export default function ContactScreen() {
  const a = useAccount((s) => s.account)
  const toast = usePos((s) => s.toast)
  const [data, setData] = useState<Data | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    if (!a) return
    setBusy(true)
    try {
      setData(await api<Data>('GET', '/api/support', { token: a.token, timeoutMs: 15_000 }))
      setErr('')
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not load help')
    } finally {
      setBusy(false)
    }
  }, [a?.token])
  useEffect(() => void load(), [load])
  // Check for team replies every minute while a query is waiting.
  const waiting = data?.queries.some((q) => q.status !== 'closed')
  useEffect(() => {
    if (!waiting) return
    const t = setInterval(() => void load(), 60_000)
    return () => clearInterval(t)
  }, [waiting, load])

  const [view, setView] = useState<{ kind: 'chat' } | { kind: 'query'; id: string }>({ kind: 'chat' })
  const unread = data?.queries.reduce((n, q) => n + q.user_unread, 0) ?? 0

  return (
    <Page title="Contact & help" toolbar={<Button size="sm" tone="ghost" className="ml-auto" onClick={() => void load()} disabled={busy}><RefreshCw size={15} className={cn(busy && 'animate-spin')} /> Refresh</Button>}>
      {!data ? (
        <div className="grid min-h-[50vh] place-items-center">
          {err ? (
            <div className="max-w-sm text-center">
              <WifiOff size={28} className="mx-auto mb-2 text-ink-300" />
              <div className="font-bold">Help needs the internet</div>
              <p className="mt-1 text-sm text-ink-500">{err}</p>
              <Button className="mt-3" tone="primary" onClick={() => void load()}><RefreshCw size={15} /> Try again</Button>
            </div>
          ) : <Loader2 className="animate-spin text-brand-500" />}
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-4 max-lg:order-2">
            <ContactCard c={data.contact} />
            <Downloads d={data.downloads} />
            <MyQueries rows={data.queries} unread={unread} active={view.kind === 'query' ? view.id : null} onOpen={(id) => setView({ kind: 'query', id })} />
          </div>
          <div className="min-w-0 max-lg:order-1">
            {view.kind === 'chat' ? (
              <HelpChat
                qa={data.qa}
                name={a?.owner.name?.split(' ')[0] ?? ''}
                onSend={async (qaId) => {
                  const r = await api<{ id: string; existing: boolean }>('POST', '/api/support/queries', { token: a!.token, body: { qaId } })
                  await load()
                  if (r.existing) toast({ title: 'You already asked about this', body: 'Opened your earlier query.', tone: 'info' })
                  return r.id
                }}
                onOpenQuery={(id) => setView({ kind: 'query', id })}
              />
            ) : (
              <QueryThread
                q={data.queries.find((q) => q.id === view.id)}
                token={a!.token}
                onBack={() => setView({ kind: 'chat' })}
                reload={load}
              />
            )}
          </div>
        </div>
      )}
    </Page>
  )
}

// ------------------------------------------------------------------------------------------ the tap-only help chat
function HelpChat({ qa, name, onSend, onOpenQuery }: { qa: Qa[]; name: string; onSend: (qaId: string) => Promise<string>; onOpenQuery: (id: string) => void }) {
  const kids = useMemo(() => {
    const m = new Map<string | null, Qa[]>()
    for (const r of qa) m.set(r.parent_id, [...(m.get(r.parent_id) ?? []), r])
    for (const l of m.values()) l.sort((x, y) => x.sort - y.sort)
    return m
  }, [qa])
  const seq = useRef(0)
  const hello = (): Line => ({ id: ++seq.current, from: 'bot', text: `Hi${name ? ` ${name}` : ''}! What do you need help with? Pick a topic below.` })
  const [lines, setLines] = useState<Line[]>(() => [hello()])
  const [node, setNode] = useState<Qa | null>(null)
  const [stage, setStage] = useState<'pick' | 'typing' | 'sending'>('pick')
  const [sentId, setSentId] = useState<string | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [lines.length, stage])

  const say = (from: Line['from'], text: string) => setLines((l) => [...l.slice(-60), { id: ++seq.current, from, text }])
  const botSays = (text: string, then?: () => void) => {
    setStage('typing')
    setTimeout(() => (say('bot', text), setStage('pick'), then?.()), Math.min(1100, 380 + text.length * 6))
  }
  const pick = (n: Qa) => {
    say('me', n.label)
    setSentId(null)
    setNode(n)
    botSays(n.answer || 'Here are some options.')
  }
  const toTopics = (text = 'Sure. What else can I help with?') => {
    setNode(null)
    setSentId(null)
    botSays(text)
  }
  const send = async (n: Qa) => {
    say('me', 'Send this to the BiteChez team')
    setStage('sending')
    try {
      const id = await onSend(n.id)
      setSentId(id)
      say('bot', 'Done. Your query is with the BiteChez team. They will reply here, usually within a few hours. You can follow it under My queries.')
    } catch (e) {
      say('bot', `I could not send it: ${e instanceof Error ? e.message : 'please check the internet and try again.'}`)
    }
    setStage('pick')
  }

  const roots = kids.get(null) ?? []
  const children = node ? (kids.get(node.id) ?? []) : roots
  const opts: Opt[] = []
  if (sentId) {
    opts.push({ key: 'open', label: 'Open my query', tone: 'brand', run: () => onOpenQuery(sentId) })
    opts.push({ key: 'topics', label: 'Ask about something else', tone: 'ghost', run: () => (say('me', 'Ask about something else'), toTopics()) })
  } else {
    for (const c of children) opts.push({ key: c.id, label: c.label, icon: c.icon, run: () => pick(c) })
    if (node) {
      if (node.raise) opts.push({ key: 'send', label: 'Send this to the BiteChez team', tone: 'brand', run: () => void send(node) })
      if (!children.length) opts.push({ key: 'ok', label: 'That helped, thanks', tone: 'soft', run: () => (say('me', 'That helped, thanks'), toTopics('Glad that helped! Anything else?')) })
      if (node.parent_id) {
        const up = qa.find((x) => x.id === node.parent_id)
        if (up) opts.push({ key: 'back', label: `Back to ${up.label}`, tone: 'ghost', run: () => (say('me', `Back to ${up.label}`), setNode(up), botSays('Sure, pick one of these.')) })
      }
      opts.push({ key: 'topics', label: 'All topics', tone: 'ghost', run: () => (say('me', 'All topics'), toTopics()) })
    }
  }

  return (
    <div className="card flex h-[min(42rem,calc(100dvh-11rem))] min-h-[24rem] max-lg:h-[calc(100dvh-17rem)] flex-col overflow-hidden">
      <div className="flex items-center gap-3 border-b border-ink-100 bg-gradient-to-r from-brand-50 to-white px-4 py-3">
        <span className="relative grid size-10 place-items-center rounded-full bg-brand-600 text-white"><Bot size={20} /><span className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full bg-brand-400 ring-2 ring-white" /></span>
        <div className="min-w-0 flex-1">
          <div className="font-bold">BiteChez help</div>
          <div className="text-xs text-ink-500">Tap an option. No typing needed.</div>
        </div>
        <button onClick={() => (setLines([hello()]), setNode(null), setSentId(null), setStage('pick'))} className="grid size-9 place-items-center rounded-xl text-ink-400 hover:bg-ink-100 hover:text-ink-700" aria-label="Start again" title="Start again"><RotateCcw size={16} /></button>
      </div>
      <div ref={scroller} className="flex-1 space-y-2 overflow-y-auto bg-ink-50/40 px-3 py-4 sm:px-4">
        <AnimatePresence initial={false}>
          {lines.map((l) => (
            <motion.div key={l.id} initial={{ opacity: 0, y: 8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.18 }} className={cn('flex', l.from === 'me' ? 'justify-end' : 'justify-start')}>
              <div className={cn('max-w-[85%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed whitespace-pre-wrap', l.from === 'me' ? 'rounded-br-md bg-brand-600 text-white' : 'rounded-bl-md bg-white text-ink-800 shadow-sm ring-1 ring-ink-100')}>{l.text}</div>
            </motion.div>
          ))}
        </AnimatePresence>
        {(stage === 'typing' || stage === 'sending') && (
          <div className="flex"><div className="flex gap-1 rounded-2xl rounded-bl-md bg-white px-3.5 py-3 shadow-sm ring-1 ring-ink-100">{[0, 1, 2].map((i) => <span key={i} className="size-1.5 animate-bounce rounded-full bg-ink-300" style={{ animationDelay: `${i * 0.12}s` }} />)}</div></div>
        )}
      </div>
      <div className="border-t border-ink-100 bg-white p-3">
        <div className={cn('flex max-h-48 flex-wrap gap-2 overflow-y-auto transition-opacity', stage !== 'pick' && 'pointer-events-none opacity-40')}>
          {opts.map((o) => (
            <motion.button
              key={o.key}
              layout
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              whileTap={{ scale: 0.96 }}
              onClick={o.run}
              className={cn(
                'flex min-h-10 items-center gap-1.5 rounded-full px-3.5 py-2 text-left text-sm font-semibold transition',
                o.tone === 'brand' ? 'bg-brand-600 text-white hover:bg-brand-700' : o.tone === 'soft' ? 'bg-brand-50 text-brand-700 ring-1 ring-brand-100' : o.tone === 'ghost' ? 'text-ink-500 ring-1 ring-ink-200 hover:bg-ink-50' : 'bg-white text-ink-800 ring-1 ring-brand-200 hover:bg-brand-50'
              )}
            >
              {o.icon && <span>{o.icon}</span>}
              {o.key === 'send' && <Send size={14} />}
              {o.label}
            </motion.button>
          ))}
          {!opts.length && <span className="text-xs text-ink-400">No help topics yet.</span>}
        </div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------------------------------ a query with the team
function QueryThread({ q, token, onBack, reload }: { q: Query | undefined; token: string; onBack: () => void; reload: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const toast = usePos((s) => s.toast)
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (q?.user_unread) void api('POST', `/api/support/queries/${q.id}/seen`, { token }).then(reload).catch(() => {})
  }, [q?.id, q?.user_unread])
  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollTo({ top: el.scrollHeight })
  }, [q?.messages.length])
  if (!q) return <div className="card grid h-64 place-items-center text-sm text-ink-400"><button onClick={onBack} className="font-bold text-brand-700">Back to help</button></div>
  const reply = async (kind: string) => {
    setBusy(true)
    try {
      await api('POST', `/api/support/queries/${q.id}/reply`, { token, body: { kind } })
      await reload()
      if (kind === 'solved') toast({ title: 'Query closed', body: 'Glad it is sorted!', tone: 'success' })
    } catch (e) {
      toast({ title: 'Could not send', body: e instanceof Error ? e.message : '', tone: 'warn' })
    }
    setBusy(false)
  }
  const st = STATUS[q.status]
  return (
    <div className="card flex h-[min(42rem,calc(100dvh-11rem))] min-h-[24rem] max-lg:h-[calc(100dvh-17rem)] flex-col overflow-hidden">
      <div className="flex items-center gap-2 border-b border-ink-100 px-3 py-3">
        <button onClick={onBack} className="grid size-9 place-items-center rounded-xl text-ink-500 hover:bg-ink-100" aria-label="Back to help"><ArrowLeft size={18} /></button>
        <div className="min-w-0 flex-1">
          <div className="truncate font-bold">{q.topic}</div>
          <div className="truncate text-xs text-ink-500">{q.path.join(' › ')}</div>
        </div>
        <Badge tone={st.tone}>{st.label}</Badge>
      </div>
      <div ref={scroller} className="flex-1 space-y-2 overflow-y-auto bg-ink-50/40 px-3 py-4 sm:px-4">
        {q.messages.map((m) => (
          <div key={m.id} className={cn('flex', m.author === 'user' ? 'justify-end' : 'justify-start')}>
            <div className={cn('max-w-[85%] rounded-2xl px-3.5 py-2 text-sm', m.author === 'user' ? 'rounded-br-md bg-brand-600 text-white' : m.author === 'admin' ? 'rounded-bl-md bg-saffron-50 text-ink-900 ring-1 ring-saffron-100' : 'rounded-bl-md bg-white text-ink-700 ring-1 ring-ink-100')}>
              {m.author === 'admin' && <div className="mb-0.5 flex items-center gap-1 text-[11px] font-bold text-saffron-600"><Headset size={12} /> BiteChez team</div>}
              <div className="whitespace-pre-wrap">{m.text}</div>
              <div className={cn('mt-0.5 text-[10px]', m.author === 'user' ? 'text-brand-100' : 'text-ink-400')}>{time(m.created_at)}</div>
            </div>
          </div>
        ))}
      </div>
      <div className="border-t border-ink-100 bg-white p-3">
        {q.status === 'closed' ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1.5 text-sm font-semibold text-brand-700"><CheckCircle2 size={16} /> This query is closed.</span>
            <Button size="sm" tone="ghost" className="ml-auto" disabled={busy} onClick={() => void reply('not_solved')}><RotateCcw size={14} /> Reopen</Button>
            <Button size="sm" tone="primary" onClick={onBack}>Ask something else</Button>
          </div>
        ) : (
          <div className={cn('flex flex-wrap gap-2', busy && 'pointer-events-none opacity-50')}>
            {REPLIES.map((r) => (
              <motion.button key={r.kind} whileTap={{ scale: 0.96 }} onClick={() => void reply(r.kind)} className={cn('flex min-h-10 items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold ring-1', r.kind === 'solved' ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-ink-800 ring-brand-200 hover:bg-brand-50')}>
                <r.icon size={14} /> {r.label}
              </motion.button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------------------------------ side cards
function ContactCard({ c }: { c: Contact }) {
  const rows = [
    c.phone && { icon: Phone, label: 'Call us', value: c.phone, href: `tel:${c.phone}` },
    c.whatsapp && { icon: MessageCircle, label: 'WhatsApp', value: c.whatsapp, href: wa(c.whatsapp) },
    c.email && { icon: Mail, label: 'Email', value: c.email, href: `mailto:${c.email}` },
    c.website && { icon: Globe, label: 'Website', value: c.website.replace(/^https?:\/\//, '').replace(/\/$/, ''), href: c.website },
    c.hours && { icon: Clock, label: 'Hours', value: c.hours },
    c.address && { icon: MapPin, label: 'Address', value: c.address, href: c.mapUrl || undefined }
  ].filter(Boolean) as { icon: typeof Phone; label: string; value: string; href?: string }[]
  const social = ([['Instagram', c.instagram], ['Facebook', c.facebook], ['YouTube', c.youtube]] as const).filter(([, u]) => u)
  return (
    <div className="card overflow-hidden">
      <div className="relative overflow-hidden bg-gradient-to-br from-brand-600 to-brand-800 p-4 text-white">
        <span aria-hidden className="calm-blob-a absolute -top-8 -right-6 size-28 rounded-full bg-saffron-400/30 blur-2xl" />
        <Headset size={22} className="relative mb-2 opacity-90" />
        <div className="relative text-lg font-extrabold">{c.title || 'We are here to help'}</div>
        {c.subtitle && <div className="relative mt-0.5 text-sm text-brand-100">{c.subtitle}</div>}
        <div className="relative mt-3 flex flex-wrap gap-2">
          {c.phone && <a href={`tel:${c.phone}`} className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-brand-700"><Phone size={13} /> Call</a>}
          {c.whatsapp && <a href={wa(c.whatsapp)} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs font-bold text-white ring-1 ring-white/30"><MessageCircle size={13} /> WhatsApp</a>}
        </div>
      </div>
      <div className="divide-y divide-ink-100">
        {rows.map((r) => {
          const inner = <><r.icon size={16} className="shrink-0 text-brand-600" /><span className="w-[4.5rem] shrink-0 text-xs text-ink-400">{r.label}</span><span className="min-w-0 flex-1 truncate text-sm font-semibold">{r.value}</span>{r.href && <ChevronRight size={15} className="text-ink-300" />}</>
          return r.href
            ? <a key={r.label} href={r.href} target={r.href.startsWith('http') ? '_blank' : undefined} rel="noreferrer" className="flex items-center gap-3 px-4 py-2.5 hover:bg-brand-50/40">{inner}</a>
            : <div key={r.label} className="flex items-center gap-3 px-4 py-2.5">{inner}</div>
        })}
        {social.length > 0 && (
          <div className="flex flex-wrap gap-2 px-4 py-2.5">
            {social.map(([n, u]) => <a key={n} href={u} target="_blank" rel="noreferrer" className="flex items-center gap-1 rounded-full bg-ink-50 px-2.5 py-1 text-xs font-semibold text-ink-600 ring-1 ring-ink-100 hover:bg-brand-50"><Link2 size={12} /> {n}</a>)}
          </div>
        )}
        {c.note && <div className="bg-saffron-50 px-4 py-2.5 text-xs font-medium text-saffron-600">{c.note}</div>}
      </div>
    </div>
  )
}

function Downloads({ d }: { d: Partial<Dls> }) {
  const go = usePos((s) => s.go)
  const [mine, setMine] = useState('')
  useEffect(() => {
    desktop?.info().then((i) => setMine(i.version)).catch(() => {})
  }, [])
  const all = resourceList(normDownloads(d))
  const apps = all.slice(0, 4)
  if (!apps.length) return null
  return (
    <div className="card p-4">
      <div className="mb-2 flex items-center gap-2 text-sm font-bold"><Download size={16} className="text-brand-600" /> Downloads
        <button onClick={() => go('downloads')} className="ml-auto text-xs font-semibold text-brand-700 hover:underline">{all.length > apps.length ? `All ${all.length}` : 'Open page'}</button>
      </div>
      <div className="grid gap-2">
        {apps.map((x) => {
          const K = kinds[x.kind].icon
          return (
            <a key={x.id} href={x.url} target="_blank" rel="noreferrer" className="group flex items-center gap-3 rounded-xl p-2.5 ring-1 ring-ink-100 transition hover:bg-brand-50/50 hover:ring-brand-200">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"><K size={19} /></span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-sm font-bold">{x.title}{x.version && x.id !== 'docs' && <Badge tone="green">v{x.version.replace(/^v/i, '')}</Badge>}</span>
                <span className="block truncate text-xs text-ink-500">{x.note || (x.id === 'desktop' && mine ? `You have v${mine}` : 'Tap to download the latest version')}</span>
              </span>
              <Download size={17} className="text-ink-400 transition group-hover:translate-y-0.5 group-hover:text-brand-600" />
            </a>
          )
        })}
      </div>
    </div>
  )
}

function MyQueries({ rows, unread, active, onOpen }: { rows: Query[]; unread: number; active: string | null; onOpen: (id: string) => void }) {
  return (
    <div className="card overflow-hidden">
      <div className="flex items-center gap-2 px-4 pt-4 pb-2 text-sm font-bold"><Inbox size={16} className="text-brand-600" /> My queries{unread > 0 && <span className="rounded-full bg-saffron-500 px-1.5 text-[11px] text-white">{unread} new</span>}</div>
      {!rows.length ? (
        <div className="px-4 pb-4 text-xs text-ink-400">Nothing sent yet. Topics you send to the BiteChez team show here with their replies.</div>
      ) : (
        <div className="max-h-72 divide-y divide-ink-100 overflow-y-auto">
          {rows.map((q) => {
            const last = q.messages[q.messages.length - 1]
            return (
              <button key={q.id} onClick={() => onOpen(q.id)} className={cn('block w-full px-4 py-2.5 text-left transition hover:bg-brand-50/40', active === q.id && 'bg-brand-50/70')}>
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{q.topic}</span>
                  {q.user_unread > 0 && <span className="size-2 rounded-full bg-saffron-500" />}
                  <Badge tone={STATUS[q.status].tone}>{STATUS[q.status].label}</Badge>
                </div>
                {last && <div className="mt-0.5 truncate text-xs text-ink-500">{last.author === 'admin' ? 'Team: ' : ''}{last.text}</div>}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
