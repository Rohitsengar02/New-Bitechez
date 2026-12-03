import { useEffect, useState } from 'react'
import { MessageCircle, Settings, Megaphone, LogOut, ChevronRight, KeyRound, CheckCircle2, Loader2, QrCode, Unlink, Sheet as SheetIcon, RefreshCw, Send, CheckCheck, Clock, AlertCircle, ImagePlus, Trash2, LayoutGrid, Medal, Radar, Target, Map as MapIcon, BarChart3, Plus, CalendarClock, ListChecks, Flame, Route as RouteIcon, Users, Trophy } from 'lucide-react'
import { api, errMsg, STATUS, INTEREST, type Status, type Interest } from '../lib/api'
import { useApp } from '../lib/store'
import { stopTracking } from '../lib/geo'
import { clearWidgets, pinWidget, widgetsAvailable, syncWidgets } from '../lib/widgets'
import { Button, Field, Input, TopBar, Toggle, Sheet, Spinner, Chips, inputCls, cn, ago, ErrorBox } from '../components/ui'

export default function More() {
  const { session, go, setSession, say } = useApp()
  const a = session!.agent
  const admin = a.role === 'admin'
  const [pw, setPw] = useState(false)
  const [p, setP] = useState({ current: '', next: '' })
  const [wa, setWa] = useState<string | null>(null)
  useEffect(() => {
    if (admin) void api<{ status: string }>('GET', '/wa').then((r) => setWa(r.status)).catch(() => {})
  }, [admin])
  const items = [
    ...(admin ? [
      { icon: MessageCircle, label: 'WhatsApp number', sub: wa === 'ready' ? 'Connected' : 'Link the number that sends intros', go: () => go({ name: 'whatsapp' }), dot: wa === 'ready' },
      { icon: Settings, label: 'Message & team settings', sub: 'Intro text, alerts, approvals, Google Sheet', go: () => go({ name: 'settings' }) },
      { icon: Megaphone, label: 'Broadcast to leads', sub: 'WhatsApp offer to many owners at once', go: () => go({ name: 'broadcast' }) }
    ] : []),
    { icon: LayoutGrid, label: 'Home-screen widgets', sub: '10 widgets: live map, goal, follow-ups and more', go: () => go({ name: 'widgets' }) },
    { icon: Medal, label: 'Leaderboard', sub: 'Who is leading this week', go: () => go({ name: 'leaderboard' }) },
    { icon: Radar, label: 'Near me', sub: 'Restaurants already visited around you', go: () => go({ name: 'nearby' }) },
    { icon: KeyRound, label: 'Change password', sub: 'For signing in to this app', go: () => setPw(true) }
  ]
  return (
    <div className="pt-safe pb-28">
      <div className="px-5 pt-6">
        <div className="card flex items-center gap-4 p-4">
          <div className="grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-brand-400 to-brand-600 text-xl font-extrabold text-white">{a.name[0]?.toUpperCase()}</div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-lg font-extrabold">{a.name}</div>
            <div className="truncate text-xs text-ink-500">{a.email}{a.mobile ? ` · +91 ${a.mobile}` : ''}</div>
            <div className="mt-1 inline-flex rounded-full bg-ink-900 px-2 py-0.5 text-[10px] font-extrabold tracking-wider text-white uppercase">{admin ? 'Admin' : 'Team'}</div>
          </div>
        </div>
      </div>
      <div className="card mx-5 mt-4 divide-y divide-ink-100">
        {items.map((i) => (
          <button key={i.label} onClick={i.go} className="flex w-full items-center gap-3 p-4 text-left active:bg-ink-50">
            <span className="relative grid size-10 place-items-center rounded-xl bg-brand-50 text-brand-600"><i.icon size={19} />{'dot' in i && i.dot && <span className="absolute -top-0.5 -right-0.5 size-3 rounded-full bg-brand-500 ring-2 ring-white" />}</span>
            <span className="min-w-0 flex-1"><span className="block text-sm font-extrabold">{i.label}</span><span className="block truncate text-xs text-ink-400">{i.sub}</span></span>
            <ChevronRight size={18} className="text-ink-300" />
          </button>
        ))}
      </div>
      <div className="px-5 pt-4">
        <Button tone="danger" className="w-full" onClick={async () => { await api('POST', '/auth/logout', {}).catch(() => {}); await stopTracking(); await clearWidgets(); setSession(null) }}><LogOut size={16} /> Sign out</Button>
        <div className="mt-6 text-center text-[11px] text-ink-300">BiteChez Field · v{__APP_VERSION__}</div>
      </div>
      <Sheet open={pw} onClose={() => setPw(false)} title="Change password">
        <div className="space-y-3">
          <Field label="Current password"><Input type="password" value={p.current} onChange={(e) => setP({ ...p, current: e.target.value })} /></Field>
          <Field label="New password" hint="At least 8 characters"><Input type="password" value={p.next} onChange={(e) => setP({ ...p, next: e.target.value })} /></Field>
          <Button tone="primary" className="w-full" disabled={p.next.length < 8} onClick={async () => { try { await api('POST', '/me/password', p); say('Password changed'); setPw(false); setP({ current: '', next: '' }) } catch (e) { say(errMsg(e), 'err') } }}>Save password</Button>
        </div>
      </Sheet>
    </div>
  )
}

type WaInfo = { configured: boolean; status: string; phone: string | null; name: string | null; sent_month: number; failed_month: number; queued: number; messages: { id: number; to_phone: string; body: string; kind: string; status: string; error: string | null; created_at: string }[] }

export function WhatsAppScreen() {
  const { say } = useApp()
  const [d, setD] = useState<WaInfo | null>(null)
  const [linking, setLinking] = useState(false)
  const [qr, setQr] = useState<string | null>(null)
  const [st, setSt] = useState('')
  const [err, setErr] = useState('')
  const [test, setTest] = useState('')
  const load = () => api<WaInfo>('GET', '/wa').then(setD).catch((e) => setErr(errMsg(e)))
  useEffect(() => void load(), [])
  useEffect(() => {
    if (!linking) return
    let alive = true
    let t: ReturnType<typeof setTimeout>
    const poll = async () => {
      try {
        const r = await api<{ qr: string | null; status: string }>('GET', '/wa/qr')
        if (!alive) return
        setQr(r.qr)
        setSt(r.status)
        if (r.status === 'ready') {
          setLinking(false)
          say('WhatsApp linked ✓')
          void load()
          return
        }
      } catch (e) {
        if (alive) setErr(errMsg(e))
      }
      t = setTimeout(poll, 3000)
    }
    api('POST', '/wa/connect', {}).then(poll, (e) => alive && (setErr(errMsg(e)), setLinking(false)))
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [linking])
  const ready = d?.status === 'ready'
  return (
    <div className="pb-10">
      <TopBar title="WhatsApp number" />
      <div className="space-y-3 p-4">
        {err && <ErrorBox msg={err} />}
        {!d ? <Spinner /> : (
          <>
            {!d.configured && <ErrorBox msg="WhatsApp (OpenWA) is not set up on the server yet." />}
            <div className="card p-5 text-center">
              <div className={cn('mx-auto grid size-16 place-items-center rounded-2xl', ready ? 'bg-brand-500 text-white' : 'bg-ink-100 text-ink-400')}><MessageCircle size={30} /></div>
              <div className="mt-3 text-lg font-extrabold">{ready ? `Linked to +${d.phone}` : 'Not linked'}</div>
              <div className="mt-1 text-sm text-ink-500">{ready ? `${d.name ?? ''} sends the intro after each visit.` : 'Link a WhatsApp number. After every saved visit, the owner gets an intro message from it.'}</div>
              <div className="mt-3 flex justify-center gap-4 text-xs font-bold text-ink-500"><span>{d.sent_month} sent this month</span><span>{d.queued} in queue</span>{d.failed_month > 0 && <span className="text-rose-600">{d.failed_month} failed</span>}</div>
              <div className="mt-4 flex justify-center gap-2">
                {ready
                  ? <Button tone="danger" onClick={async () => { await api('POST', '/wa/disconnect', {}).catch(() => {}); void load() }}><Unlink size={16} /> Unlink</Button>
                  : <Button tone="primary" disabled={!d.configured} onClick={() => (setErr(''), setLinking(true))}><QrCode size={16} /> Link with QR</Button>}
              </div>
            </div>
            {ready && (
              <div className="card p-4">
                <div className="text-sm font-extrabold">Send a test</div>
                <div className="mt-2 flex gap-2">
                  <Input value={test} onChange={(e) => setTest(e.target.value)} inputMode="tel" placeholder="Mobile number" />
                  <Button disabled={test.replace(/\D/g, '').length < 10} onClick={async () => { try { await api('POST', '/wa/test', { to: test, text: 'Test from BiteChez Field ✅' }); say('Test queued'); void load() } catch (e) { say(errMsg(e), 'err') } }}><Send size={16} /></Button>
                </div>
              </div>
            )}
            <div className="card divide-y divide-ink-100">
              <div className="flex items-center justify-between p-4"><div className="text-sm font-extrabold">Recent messages</div><button onClick={load} className="text-ink-400" aria-label="Refresh"><RefreshCw size={16} /></button></div>
              {d.messages.length === 0 ? <div className="p-4 text-sm text-ink-400">Nothing sent yet.</div> : d.messages.map((m) => (
                <div key={m.id} className="flex items-start gap-2.5 p-3.5">
                  {m.status === 'sent' ? <CheckCheck size={16} className="mt-0.5 text-brand-500" /> : m.status === 'failed' ? <AlertCircle size={16} className="mt-0.5 text-rose-500" /> : <Clock size={16} className="mt-0.5 text-saffron-500" />}
                  <div className="min-w-0 flex-1">
                    <div className="flex justify-between gap-2 text-xs"><b>+{m.to_phone}</b><span className="text-ink-400">{ago(m.created_at)}</span></div>
                    <div className="truncate text-xs text-ink-500">{m.status === 'failed' ? m.error : m.body}</div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
      <Sheet open={linking} onClose={() => setLinking(false)} title="Scan with WhatsApp">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-600">
          <li>On the phone with the business number, open WhatsApp.</li>
          <li>Settings › <b>Linked devices</b> › <b>Link a device</b>.</li>
          <li>Scan this code. (Use another phone or the admin panel on a computer to show it.)</li>
        </ol>
        <div className="mx-auto mt-4 grid aspect-square w-64 place-items-center rounded-2xl bg-white ring-1 ring-ink-100">
          {qr ? <img src={qr} alt="WhatsApp QR code" className="size-full rounded-2xl p-2" /> : <div className="text-center text-xs text-ink-400"><Loader2 className="mx-auto mb-2 animate-spin text-brand-500" />Preparing code… {st}</div>}
        </div>
        {st === 'ready' && <div className="mt-3 flex items-center justify-center gap-2 font-bold text-brand-600"><CheckCircle2 size={18} /> Linked</div>}
      </Sheet>
    </div>
  )
}

type Cfg = {
  wa: { enabled: boolean; toOwner: boolean; toContact: boolean; toExtra: boolean; template: string; notifyNumbers: string[]; notifyEnabled: boolean; withImage: boolean; imageHash?: string | null }
  sheet: { enabled: boolean; spreadsheetId: string; tab: string; title?: string; clientEmail?: string; lastSyncAt?: string; lastError?: string | null }
  team: { approveSignups: boolean; dailyTarget: number }
  hasKey: boolean
  defaultTemplate: string
  imageUrl: string | null
}

/** Shrinks a photo on the phone before upload (WhatsApp shows about 1280 px anyway). */
export async function shrinkImage(file: File, max = 1280): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((ok, no) => {
      const i = new Image()
      i.onload = () => ok(i)
      i.onerror = () => no(new Error('This file is not a picture'))
      i.src = url
    })
    const k = Math.min(1, max / Math.max(img.width, img.height))
    const c = document.createElement('canvas')
    c.width = Math.round(img.width * k)
    c.height = Math.round(img.height * k)
    const g = c.getContext('2d')!
    g.fillStyle = '#fff'
    g.fillRect(0, 0, c.width, c.height)
    g.drawImage(img, 0, 0, c.width, c.height)
    return c.toDataURL('image/jpeg', 0.85)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** The picture sent with every WhatsApp intro (a brochure, offer or price card). */
export function WaImagePicker({ url, onChange }: { url: string | null; onChange: (url: string | null) => void }) {
  const say = useApp((s) => s.say)
  const [busy, setBusy] = useState(false)
  const pick = async (f: File | undefined) => {
    if (!f) return
    setBusy(true)
    try {
      const r = await api<{ imageUrl: string }>('PUT', '/wa/image', { data: await shrinkImage(f) })
      onChange(r.imageUrl)
      say('Picture saved. It goes with every intro message.')
    } catch (e) {
      say(errMsg(e), 'err')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex items-center gap-3">
      <label className={cn('relative grid size-24 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-2xl bg-ink-50 ring-1 ring-ink-200', busy && 'opacity-60')}>
        {url ? <img src={url} alt="" className="size-full object-cover" /> : <ImagePlus size={26} className="text-ink-400" />}
        {busy && <Loader2 size={22} className="absolute animate-spin text-brand-600" />}
        <input type="file" accept="image/*" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
      </label>
      <div className="min-w-0 flex-1 text-xs text-ink-500">
        <b className="block text-sm text-ink-900">Picture with the intro</b>
        A brochure, offer or price card. The message text becomes its caption.
        <div className="mt-2 flex gap-2">
          <label className="cursor-pointer rounded-lg bg-brand-50 px-2.5 py-1.5 font-extrabold text-brand-700">{url ? 'Change' : 'Upload'}<input type="file" accept="image/*" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} /></label>
          {url && <button onClick={async () => { await api('DELETE', '/wa/image').catch(() => {}); onChange(null) }} className="flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1.5 font-extrabold text-rose-600"><Trash2 size={12} /> Remove</button>}
        </div>
      </div>
    </div>
  )
}

export function SettingsScreen() {
  const { say } = useApp()
  const [c, setC] = useState<Cfg | null>(null)
  const [num, setNum] = useState('')
  const [busy, setBusy] = useState(false)
  const [syncing, setSyncing] = useState(false)
  useEffect(() => void api<Cfg>('GET', '/config').then(setC).catch((e) => say(errMsg(e), 'err')), [])
  if (!c) return <><TopBar title="Settings" /><Spinner /></>
  const wa = (k: keyof Cfg['wa'], v: unknown) => setC({ ...c, wa: { ...c.wa, [k]: v } })
  const save = async () => {
    setBusy(true)
    try {
      setC(await api<Cfg>('PUT', '/config', { wa: c.wa, team: c.team }))
      say('Settings saved')
    } catch (e) {
      say(errMsg(e), 'err')
    } finally {
      setBusy(false)
    }
  }
  const preview = c.wa.template.replace(/\{owner\}/g, 'Mr Sharma').replace(/\{restaurant\}/g, 'Spice Garden').replace(/\{agent\}/g, 'Ravi').replace(/\{agent_mobile\}/g, '+91 98765 43210').replace(/\{city\}/g, 'Delhi')
  return (
    <div className="pb-32">
      <TopBar title="Message & team settings" />
      <div className="space-y-3 p-4">
        <div className="card space-y-4 p-4">
          <Toggle on={c.wa.enabled} onChange={(v) => wa('enabled', v)} label="WhatsApp intro after each visit" sub="Team can still switch it off for a single visit" />
          <div className="h-px bg-ink-100" />
          <Toggle on={c.wa.toOwner} onChange={(v) => wa('toOwner', v)} label="Send to owner mobile" />
          <Toggle on={c.wa.toContact} onChange={(v) => wa('toContact', v)} label="Send to contact person" />
          <Toggle on={c.wa.toExtra} onChange={(v) => wa('toExtra', v)} label="Send to the other numbers too" />
        </div>
        <div className="card space-y-3 p-4">
          <WaImagePicker url={c.imageUrl} onChange={(imageUrl) => setC({ ...c, imageUrl })} />
          {c.imageUrl && <Toggle on={c.wa.withImage} onChange={(v) => wa('withImage', v)} label="Send the picture with each intro" />}
        </div>
        <div className="card p-4">
          <Field label="Intro message" hint={<>Use <b>{'{owner}'}</b>, <b>{'{restaurant}'}</b>, <b>{'{agent}'}</b>, <b>{'{agent_mobile}'}</b>, <b>{'{city}'}</b>. *bold* works in WhatsApp.</>}>
            <textarea value={c.wa.template} onChange={(e) => wa('template', e.target.value)} rows={9} className={cn(inputCls, 'h-auto py-3 text-sm')} />
          </Field>
          <button onClick={() => wa('template', c.defaultTemplate)} className="mt-2 text-xs font-bold text-brand-600">Reset to the default text</button>
          <div className="mt-3 rounded-2xl rounded-tl-sm bg-[#e7ffdb] p-3 text-[13px] whitespace-pre-wrap text-ink-800 shadow-sm">{preview}</div>
        </div>
        <div className="card space-y-3 p-4">
          <Toggle on={c.wa.notifyEnabled} onChange={(v) => wa('notifyEnabled', v)} label="Alert these numbers on every visit" sub="A short summary with the map link (for you or the sales head)" />
          <div className="flex gap-2">
            <Input value={num} onChange={(e) => setNum(e.target.value)} inputMode="tel" placeholder="Add a number" />
            <Button onClick={() => { if (num.replace(/\D/g, '').length >= 10) { wa('notifyNumbers', [...c.wa.notifyNumbers, num.replace(/\D/g, '').slice(-10)]); setNum('') } }}>Add</Button>
          </div>
          <div className="flex flex-wrap gap-2">{c.wa.notifyNumbers.map((n) => <button key={n} onClick={() => wa('notifyNumbers', c.wa.notifyNumbers.filter((x) => x !== n))} className="rounded-full bg-ink-100 px-3 py-1 text-xs font-bold">+91 {n} ✕</button>)}</div>
        </div>
        <div className="card p-4">
          <Toggle on={c.team.approveSignups} onChange={(v) => setC({ ...c, team: { ...c.team, approveSignups: v } })} label="Approve new team accounts" sub="Recommended: anyone can install the app, only approved people can log visits" />
          <div className="mt-4 flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-saffron-50 text-saffron-600"><Target size={19} /></span>
            <div className="min-w-0 flex-1"><div className="text-sm font-extrabold">Daily visit goal</div><div className="text-xs text-ink-400">Shown as a ring on everyone's home screen and widgets</div></div>
            <Input type="number" inputMode="numeric" min={1} max={100} value={c.team.dailyTarget} onChange={(e) => setC({ ...c, team: { ...c.team, dailyTarget: Math.max(1, Math.min(100, Number(e.target.value) || 1)) } })} className={cn(inputCls, 'w-20 text-center font-extrabold')} />
          </div>
        </div>
        <div className="card p-4">
          <div className="flex items-center gap-2 text-sm font-extrabold"><SheetIcon size={17} className="text-brand-600" /> Google Sheet</div>
          <div className="mt-1 text-xs text-ink-500">
            {c.sheet.enabled && c.sheet.spreadsheetId ? <>Syncing to <b>{c.sheet.title ?? 'your sheet'}</b> › {c.sheet.tab}. {c.sheet.lastSyncAt ? `Last sync ${ago(c.sheet.lastSyncAt)}.` : ''}</> : 'Not connected. Connect it in the BiteChez admin panel › Field sales › Settings (paste the Google key there from a computer).'}
          </div>
          {c.sheet.lastError && <div className="mt-2 rounded-xl bg-rose-50 p-2.5 text-xs text-rose-700">{c.sheet.lastError}</div>}
          {c.sheet.enabled && <Button size="sm" className="mt-3" busy={syncing} onClick={async () => { setSyncing(true); try { const r = await api<{ synced: number; error?: string; config: Cfg }>('POST', '/sheet/sync', { all: true }); setC({ ...c, sheet: r.config.sheet }); say(r.error ? r.error : `${r.synced} rows synced`, r.error ? 'err' : 'ok') } catch (e) { say(errMsg(e), 'err') } finally { setSyncing(false) } }}><RefreshCw size={14} /> Sync everything now</Button>}
        </div>
      </div>
      <div className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-ink-100 bg-white/95 px-4 pt-3 backdrop-blur">
        <Button tone="primary" size="lg" busy={busy} onClick={save} className="mb-3 w-full">Save settings</Button>
      </div>
    </div>
  )
}

export function BroadcastScreen() {
  const { say, back } = useApp()
  const [msg, setMsg] = useState('Namaste {owner} 🙏\n\nSpecial offer for {restaurant}: ')
  const [statuses, setStatuses] = useState<Status[]>([])
  const [interests, setInterests] = useState<Interest[]>([])
  const [days, setDays] = useState(90)
  const [count, setCount] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [withImage, setWithImage] = useState(false)
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  useEffect(() => void api<Cfg>('GET', '/config').then((c) => setImageUrl(c.imageUrl)).catch(() => {}), [])
  const body = { message: msg, statuses, interests, days, withImage: withImage && !!imageUrl }
  useEffect(() => {
    const t = setTimeout(() => void api<{ recipients: number }>('POST', '/broadcast', { ...body, message: msg.length >= 5 ? msg : 'xxxxx', dryRun: true }).then((r) => setCount(r.recipients)).catch(() => setCount(null)), 300)
    return () => clearTimeout(t)
  }, [statuses.join(), interests.join(), days])
  const toggle = <T,>(a: T[], v: T) => (a.includes(v) ? a.filter((x) => x !== v) : [...a, v])
  return (
    <div className="pb-32">
      <TopBar title="Broadcast to leads" />
      <div className="space-y-3 p-4">
        <div className="card space-y-4 p-4">
          <Field label="Lead status (none = all)">
            <div className="flex flex-wrap gap-2">{(Object.keys(STATUS) as Status[]).map((s) => <button key={s} onClick={() => setStatuses(toggle(statuses, s))} className={cn('rounded-full px-3.5 py-2 text-[13px] font-bold ring-1', statuses.includes(s) ? 'bg-ink-900 text-white ring-ink-900' : 'bg-white text-ink-600 ring-ink-200')}>{STATUS[s].label}</button>)}</div>
          </Field>
          <Field label="Interest (none = all)">
            <div className="flex flex-wrap gap-2">{(Object.keys(INTEREST) as Interest[]).map((s) => <button key={s} onClick={() => setInterests(toggle(interests, s))} className={cn('rounded-full px-3.5 py-2 text-[13px] font-bold ring-1', interests.includes(s) ? 'bg-ink-900 text-white ring-ink-900' : 'bg-white text-ink-600 ring-ink-200')}>{INTEREST[s].label}</button>)}</div>
          </Field>
          <Field label="Visited in the last"><Chips options={['30', '90', '365'] as const} value={String(days) as '30'} onChange={(v) => setDays(Number(v ?? 90))} labels={{ '30': '30 days', '90': '90 days', '365': '1 year' }} /></Field>
        </div>
        <div className="card p-4">
          <Field label="Message" hint="{owner} and {restaurant} are filled in for each lead."><textarea value={msg} onChange={(e) => setMsg(e.target.value)} rows={7} className={cn(inputCls, 'h-auto py-3 text-sm')} /></Field>
          <div className="mt-3">{imageUrl ? <Toggle on={withImage} onChange={setWithImage} label="Attach the WhatsApp picture" sub="The one set in Message & team settings" /> : <div className="text-xs text-ink-400">Tip: upload a picture in Message & team settings to attach it here.</div>}</div>
        </div>
        <div className="rounded-2xl bg-saffron-50 p-3 text-xs text-saffron-800 ring-1 ring-saffron-100">Messages go out slowly (a few seconds apart) to keep the number safe. Send offers only to owners you met.</div>
      </div>
      <div className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-ink-100 bg-white/95 px-4 pt-3 backdrop-blur">
        <Button tone="primary" size="lg" busy={busy} disabled={!count || msg.trim().length < 5} className="mb-3 w-full" onClick={async () => {
          if (!confirm(`Send this WhatsApp to ${count} owner${count === 1 ? '' : 's'}?`)) return
          setBusy(true)
          try { const r = await api<{ queued: number }>('POST', '/broadcast', body); say(`${r.queued} messages queued`); back() } catch (e) { say(errMsg(e), 'err') } finally { setBusy(false) }
        }}><Send size={16} /> Send to {count ?? '…'} owner{count === 1 ? '' : 's'}</Button>
      </div>
    </div>
  )
}

/** The ten widgets, with a preview of each and a button that asks the launcher to place it. */
export const WIDGETS = [
  { kind: 'live_map', name: 'Live map', size: '4 × 3', icon: MapIcon, desc: 'Your route today with the visits on it, and a big Add visit button.' },
  { kind: 'today', name: 'Today', size: '4 × 2', icon: BarChart3, desc: 'Visits, hot leads, follow-ups due and kilometres today.' },
  { kind: 'quick_add', name: 'Add visit', size: '1 × 1', icon: Plus, desc: 'One tap to log a new visit.' },
  { kind: 'goal', name: 'Daily goal', size: '2 × 2', icon: Target, desc: 'A ring that fills as you reach today’s visit goal.' },
  { kind: 'week', name: 'This week', size: '4 × 2', icon: BarChart3, desc: 'Visits for each of the last 7 days as bars.' },
  { kind: 'followups', name: 'Follow-ups', size: '4 × 2', icon: CalendarClock, desc: 'Next follow-ups. Tap one to open it.' },
  { kind: 'recent', name: 'Recent visits', size: '4 × 2', icon: ListChecks, desc: 'Your last visits with their status.' },
  { kind: 'pipeline', name: 'Pipeline', size: '4 × 1', icon: Flame, desc: 'New, follow-up, demo and won counts.' },
  { kind: 'route', name: 'Route & streak', size: '2 × 2', icon: RouteIcon, desc: 'Kilometres today, time in the field and your streak.' },
  { kind: 'team', name: 'Team live', size: '2 × 2', icon: Users, desc: 'Admins: who is live and team visits today. Team: your rank.' }
] as const

export function WidgetsScreen() {
  const say = useApp((s) => s.say)
  const native = widgetsAvailable()
  useEffect(() => void syncWidgets(true), [])
  return (
    <div className="pb-10">
      <TopBar title="Home-screen widgets" />
      <div className="p-4">
        <div className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#0d3b2b] via-[#0b6b45] to-brand-500 p-5 text-white">
          <div className="pointer-events-none absolute -top-10 -right-6 size-40 rounded-full bg-white/20 blur-2xl" />
          <div className="relative text-lg font-extrabold">10 glass widgets for your phone</div>
          <div className="relative mt-1 text-sm text-white/80">{native ? 'Tap Add on any widget below, or long-press your home screen › Widgets › BiteChez Field.' : 'Widgets come with the Android app. Install the BiteChez Field APK to use them.'}</div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          {WIDGETS.map((w) => (
            <div key={w.kind} className="card flex flex-col p-3.5">
              <div className="flex items-center gap-2">
                <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 text-white"><w.icon size={17} /></span>
                <div className="min-w-0"><div className="truncate text-sm font-extrabold">{w.name}</div><div className="text-[10px] font-bold text-ink-400">{w.size}</div></div>
              </div>
              <div className="mt-2 flex-1 text-xs text-ink-500">{w.desc}</div>
              {native && <Button size="sm" className="mt-3" onClick={async () => { const ok = await pinWidget(w.kind); if (!ok) say('Long-press your home screen › Widgets › BiteChez Field to add it.') }}><Plus size={14} /> Add</Button>}
            </div>
          ))}
        </div>
        <div className="mt-4 flex items-center gap-2 rounded-2xl bg-ink-50 p-3 text-xs text-ink-500"><Trophy size={15} className="shrink-0 text-saffron-500" /> Widgets refresh when you open the app and about every 30 minutes.</div>
      </div>
    </div>
  )
}
