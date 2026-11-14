import { useEffect, useState } from 'react'
import { QrCode, Unlink, Send, RotateCcw, AlertTriangle, Smartphone, Loader2, CheckCircle2 } from 'lucide-react'
import { Button, Modal, Field, inputCls, Badge } from '@/components/ui'
import { cn } from '@/lib/format'
import { useQuery, qs, aapi, act, can, date, rel, Status, Select, Pager, Loading, ErrorBox, PageHead, DataTable, adminGo, SearchBox } from './kit'

type WaRow = {
  id: string; name: string; plan_id: string; restaurant_status: string; wa_quota_override: number | null; plan_quota: string | null
  status: string | null; phone: string | null; push_name: string | null; connected_at: string | null; updated_at: string | null; sent_month: number; failed_month: number; queued: number
}
type WaData = { configured: boolean; month: string; platform: { status: string; phone: string | null; push_name: string | null; connected_at: string | null } | null; platformSentMonth: number; rows: WaRow[] }
type Msg = { id: number; owner_key: string; to_phone: string; body: string; kind: string; status: string; error: string | null; attempts: number; created_at: string; sent_at: string | null; restaurant: string | null }

export default function WhatsApp() {
  const [tab, setTab] = useState<'numbers' | 'messages'>('numbers')
  const { data, error, loading, reload } = useQuery<WaData>('/wa')
  const [link, setLink] = useState<{ owner: string; name: string } | null>(null)
  const [test, setTest] = useState<{ owner: string; name: string } | null>(null)
  const [q, setQ] = useState('')
  const mgr = can('manager')
  if (error && !data) return <ErrorBox msg={error} retry={reload} />
  if (loading && !data) return <Loading />
  if (!data) return null
  const quota = (r: WaRow) => r.wa_quota_override ?? Number(r.plan_quota ?? 0)
  const rows = data.rows.filter((r) => !q || r.name.toLowerCase().includes(q.toLowerCase()) || (r.phone ?? '').includes(q))
  const p = data.platform
  return (
    <>
      <PageHead title="WhatsApp" sub="Linked numbers, monthly usage and every message sent through OpenWA." />
      {!data.configured && (
        <div className="mb-4 flex items-start gap-3 rounded-2xl bg-rose-50 p-4 text-sm text-rose-700 ring-1 ring-rose-100">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
          <div>The WhatsApp service (OpenWA) is not set up on the server. Set <b>OPENWA_URL</b> and <b>OPENWA_API_KEY</b> in the server's .env and restart. Until then, no messages or login codes can go out.</div>
        </div>
      )}

      <div className="card overflow-hidden p-5">
        <div className="flex flex-wrap items-center gap-4">
          <div className={cn('grid size-14 shrink-0 place-items-center rounded-2xl', p?.status === 'ready' ? 'bg-brand-500 text-white' : 'bg-ink-100 text-ink-400')}><Smartphone size={26} /></div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2"><span className="text-lg font-extrabold">BiteChez number</span><Status s={p?.status} /></div>
            <div className="text-sm text-ink-500">Sends signup codes, login codes and password resets to every restaurant owner. {p?.phone ? <>Linked to <b>+{p.phone}</b>{p.push_name ? ` (${p.push_name})` : ''}.</> : 'Link a dedicated business number.'}</div>
            <div className="mt-1 text-xs text-ink-400">{data.platformSentMonth.toLocaleString('en-IN')} messages sent in {data.month}</div>
          </div>
          {mgr && (
            <div className="flex flex-wrap gap-2">
              {p?.status === 'ready'
                ? <>
                    <Button size="sm" onClick={() => setTest({ owner: 'platform', name: 'BiteChez number' })}><Send size={14} /> Test</Button>
                    <Button size="sm" tone="danger" onClick={async () => (await act(() => aapi('POST', '/wa/platform/disconnect'), 'Unlinked')) && reload()}><Unlink size={14} /> Unlink</Button>
                  </>
                : <Button tone="primary" disabled={!data.configured} onClick={() => setLink({ owner: 'platform', name: 'BiteChez number' })}><QrCode size={16} /> Link with QR</Button>}
            </div>
          )}
        </div>
      </div>

      <div className="mt-5 flex gap-1 rounded-xl bg-white p-1 ring-1 ring-ink-100">
        {(['numbers', 'messages'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={cn('flex-1 rounded-lg px-3 py-2 text-sm font-bold', tab === t ? 'bg-brand-50 text-brand-700' : 'text-ink-500')}>
            {t === 'numbers' ? `Restaurant numbers (${data.rows.filter((r) => r.status === 'ready').length} linked)` : 'Message log'}
          </button>
        ))}
      </div>

      {tab === 'numbers' ? (
        <>
          <div className="mt-3 flex"><SearchBox value={q} onChange={setQ} placeholder="Restaurant or phone" /></div>
          <div className="card mt-3 overflow-hidden">
            <DataTable rows={rows} keyOf={(r) => r.id} onRow={(r) => adminGo('restaurants', r.id)} empty="No restaurants yet." cols={[
              { h: 'Restaurant', cell: (r) => <div><div className="font-bold">{r.name}</div><div className="text-xs text-ink-400"><span className="capitalize">{r.plan_id}</span>{r.wa_quota_override !== null && ' · custom limit'}</div></div> },
              { h: 'Number', cell: (r) => <div><Status s={r.status} /><div className="mt-0.5 text-xs text-ink-500">{r.phone ? `+${r.phone}` : ''}</div></div> },
              { h: `Used ${data.month}`, cell: (r) => <Usage used={r.sent_month} quota={quota(r)} /> },
              { h: 'Failed', cell: (r) => (r.failed_month ? <span className="font-bold text-rose-600">{r.failed_month}</span> : '0') },
              { h: 'Queued', cell: (r) => r.queued },
              { h: 'Since', cell: (r) => (r.connected_at ? rel(r.connected_at) : '—'), mobile: false },
              { h: '', cell: (r) => mgr && (
                <div onClick={(e) => e.stopPropagation()} className="flex justify-end gap-1">
                  {r.status === 'ready' && <Button size="sm" onClick={() => setTest({ owner: r.id, name: r.name })}><Send size={13} /></Button>}
                  {r.status === 'ready'
                    ? <Button size="sm" tone="danger" onClick={async () => (await act(() => aapi('POST', `/wa/${r.id}/disconnect`), 'Unlinked')) && reload()}><Unlink size={13} /></Button>
                    : <Button size="sm" disabled={!data.configured} onClick={() => setLink({ owner: r.id, name: r.name })}><QrCode size={13} /> Link</Button>}
                </div>
              ) }
            ]} />
          </div>
        </>
      ) : <Messages rows={data.rows} />}

      {link && <LinkModal owner={link.owner} name={link.name} onClose={() => (setLink(null), reload())} />}
      {test && <TestModal owner={test.owner} name={test.name} onClose={() => setTest(null)} />}
    </>
  )
}

function Usage({ used, quota }: { used: number; quota: number }) {
  const pct = quota ? Math.min(100, (used / quota) * 100) : used ? 100 : 0
  return (
    <div className="w-32">
      <div className="text-xs"><b>{used.toLocaleString('en-IN')}</b> / {quota.toLocaleString('en-IN')}</div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink-100"><div className={cn('h-full rounded-full', pct >= 90 ? 'bg-rose-500' : pct >= 70 ? 'bg-saffron-400' : 'bg-brand-500')} style={{ width: `${pct}%` }} /></div>
    </div>
  )
}

function Messages({ rows }: { rows: WaRow[] }) {
  const [owner, setOwner] = useState('')
  const [status, setStatus] = useState('')
  const [kind, setKind] = useState('')
  const [page, setPage] = useState(1)
  useEffect(() => setPage(1), [owner, status, kind])
  const { data, error, loading, reload } = useQuery<{ total: number; rows: Msg[] }>(`/wa/messages${qs({ restaurant: owner, status, kind, page, pageSize: 30 })}`)
  return (
    <>
      <div className="mt-3 flex flex-wrap gap-2">
        <Select label="Sender" value={owner} onChange={setOwner} options={[['', 'All senders'], ['platform', 'BiteChez number'], ...rows.map((r) => [r.id, r.name] as [string, string])]} />
        <Select label="Status" value={status} onChange={setStatus} options={[['', 'All'], ['sent', 'Sent'], ['queued', 'Queued'], ['sending', 'Sending'], ['failed', 'Failed'], ['blocked', 'Blocked']]} />
        <Select label="Kind" value={kind} onChange={setKind} options={[['', 'All kinds'], ['otp', 'Login codes'], ['automation', 'Automations'], ['campaign', 'Campaigns'], ['user', 'Sent from POS'], ['test', 'Tests']]} />
        <Button size="md" onClick={reload}><RotateCcw size={14} /> Refresh</Button>
      </div>
      {error && <div className="mt-2"><ErrorBox msg={error} retry={reload} /></div>}
      <div className="card mt-3 overflow-hidden">
        {loading && !data ? <Loading /> : (
          <DataTable rows={data?.rows ?? []} keyOf={(m) => String(m.id)} empty="No messages yet." cols={[
            { h: 'To', cell: (m) => <div><div className="font-bold">+{m.to_phone}</div><div className="text-xs text-ink-400">{m.restaurant ?? (m.owner_key === 'platform' ? 'BiteChez number' : '—')}</div></div> },
            { h: 'Message', cell: (m) => <div className="max-w-sm truncate text-xs text-ink-600" title={m.body}>{m.kind === 'otp' ? 'Login code (hidden)' : m.body}</div> },
            { h: 'Kind', cell: (m) => <Badge>{m.kind}</Badge> },
            { h: 'Status', cell: (m) => <div><Status s={m.status} />{m.error && <div className="mt-0.5 max-w-48 truncate text-[11px] text-rose-600" title={m.error}>{m.error}</div>}</div> },
            { h: 'When', cell: (m) => date(m.sent_at ?? m.created_at, true) },
            { h: '', cell: (m) => m.status === 'failed' && can('support') && <div className="flex justify-end"><Button size="sm" onClick={async () => (await act(() => aapi('POST', `/wa/messages/${m.id}/retry`), 'Queued again')) && reload()}><RotateCcw size={13} /> Retry</Button></div> }
          ]} />
        )}
        {data && <Pager page={page} pageSize={30} total={data.total} onPage={setPage} />}
      </div>
    </>
  )
}

function LinkModal({ owner, name, onClose }: { owner: string; name: string; onClose: () => void }) {
  const [qr, setQr] = useState<string | null>(null)
  const [status, setStatus] = useState('initializing')
  const [phone, setPhone] = useState<string | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    let alive = true
    let t: ReturnType<typeof setTimeout>
    const poll = async () => {
      try {
        const r = await aapi<{ qr: string | null; status: string; phone: string | null }>('GET', `/wa/${owner}/qr`)
        if (!alive) return
        setQr(r.qr)
        setStatus(r.status)
        setPhone(r.phone)
        if (r.status === 'ready') return
      } catch (e) {
        if (alive) setErr(e instanceof Error ? e.message : 'Could not load the QR code')
      }
      t = setTimeout(poll, 3000)
    }
    aapi('POST', `/wa/${owner}/connect`).then(poll, (e) => alive && setErr(e instanceof Error ? e.message : 'Could not start'))
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [owner])
  return (
    <Modal open onClose={onClose} title={`Link WhatsApp · ${name}`}>
      {status === 'ready' ? (
        <div className="py-6 text-center">
          <CheckCircle2 size={48} className="mx-auto text-brand-500" />
          <div className="mt-2 text-lg font-extrabold">Linked{phone ? ` to +${phone}` : ''}</div>
          <Button tone="primary" className="mt-4" onClick={onClose}>Done</Button>
        </div>
      ) : (
        <>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-600">
            <li>Open WhatsApp on the phone with this number.</li>
            <li>Tap <b>Settings</b> (or the three dots), then <b>Linked devices</b>.</li>
            <li>Tap <b>Link a device</b> and scan this code.</li>
          </ol>
          <div className="mx-auto mt-4 grid aspect-square w-64 place-items-center rounded-2xl bg-white ring-1 ring-ink-100">
            {qr ? <img src={qr} alt="WhatsApp QR code" className="size-full rounded-2xl p-2" /> : <div className="text-center text-xs text-ink-400"><Loader2 className="mx-auto mb-2 animate-spin text-brand-500" />Preparing code…</div>}
          </div>
          <div className="mt-3 text-center"><Status s={status} /></div>
          {err && <div className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{err}</div>}
          <p className="mt-3 text-xs text-ink-400">The code refreshes every few seconds. Use a dedicated business number: WhatsApp can ban numbers that send bulk messages to people who did not save them.</p>
        </>
      )}
    </Modal>
  )
}

function TestModal({ owner, name, onClose }: { owner: string; name: string; onClose: () => void }) {
  const [to, setTo] = useState('')
  const [text, setText] = useState('Test message from BiteChez ✅')
  return (
    <Modal open onClose={onClose} title={`Send a test · ${name}`} footer={<Button tone="primary" disabled={to.replace(/\D/g, '').length < 10 || !text.trim()} onClick={async () => (await act(() => aapi('POST', `/wa/${owner}/test`, { to, text }), 'Queued. It goes out within a few seconds.')) && onClose()}><Send size={15} /> Send</Button>}>
      <div className="space-y-3">
        <Field label="To (mobile number)" hint="10 digits, or with 91 in front"><input inputMode="tel" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} /></Field>
        <Field label="Message"><textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} className={cn(inputCls, 'h-auto py-2')} /></Field>
      </div>
    </Modal>
  )
}

