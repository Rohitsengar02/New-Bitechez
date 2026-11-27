import { useCallback, useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Bike, Copy, Check, RefreshCw, Send, Trash2, Loader2, Info, Plug, Clock, ChefHat, PackageCheck, XCircle, KeyRound, Link2, Store, IndianRupee, ShoppingBag } from 'lucide-react'
import { useAccount } from '@/store/account'
import { usePos } from '@/store/pos'
import { api, ApiError } from '@/lib/api'
import { cloudOutletId } from '@/lib/cloud'
import { Page, Button, Badge, Segmented, Toggle, Field, Empty, StatCard, Modal, inputCls } from '@/components/ui'
import { inr, cn, ago } from '@/lib/format'
import { WebOrderingSwitch } from '@/components/WebOrderingSwitch'

// Online ordering platforms: connect Swiggy, Zomato and others, then accept and track their orders.
// Orders arrive at a private webhook URL and drop into the POS with KOTs, like any other order.

type Link = { platform: string; name: string; enabled: boolean; storeId: string; apiUser: string; apiKey: string; webhookUrl: string; autoAccept: boolean; prepMinutes: number; ordersCount: number; lastOrderAt: string | null; lastError: string | null }
type COrder = { id: string; platform: string; ext_id: string; status: string; customer: { name?: string; phone?: string; address?: string }; items: { name: string; qty: number; price: number }[]; total: number; created_at: string }
type Data = { platforms: { id: string; name: string; channel: string }[]; links: Link[]; orders: COrder[]; today: { platform: string; n: number; amount: number }[] }

const LOOK: Record<string, { bg: string; letter: string; how: string }> = {
  swiggy: { bg: 'bg-[#fc8019]', letter: 'S', how: 'Through Swiggy’s POS partner programme or a middleware like UrbanPiper.' },
  zomato: { bg: 'bg-[#cb202d]', letter: 'Z', how: 'Through Zomato’s POS partner programme or a middleware like UrbanPiper.' },
  magicpin: { bg: 'bg-[#e8178a]', letter: 'm', how: 'Through magicpin’s partner team or a middleware.' },
  ondc: { bg: 'bg-[#1d4f91]', letter: 'O', how: 'Through your ONDC seller app.' },
  urbanpiper: { bg: 'bg-[#2b2a7c]', letter: 'U', how: 'One UrbanPiper account brings Swiggy, Zomato and more. Paste its API user and key, then add the webhook URL in UrbanPiper.' },
  website: { bg: 'bg-brand-600', letter: 'W', how: 'Your own website or app sends each order to the webhook URL.' },
  custom: { bg: 'bg-ink-700', letter: '+', how: 'Any other app that can send a webhook.' }
}
const STATUS: Record<string, { label: string; tone: 'amber' | 'blue' | 'green' | 'violet' | 'gray' }> = {
  new: { label: 'New', tone: 'amber' }, accepted: { label: 'Accepted', tone: 'blue' }, preparing: { label: 'Preparing', tone: 'blue' }, ready: { label: 'Food ready', tone: 'violet' },
  dispatched: { label: 'Out for delivery', tone: 'green' }, delivered: { label: 'Delivered', tone: 'green' }, rejected: { label: 'Rejected', tone: 'gray' }, cancelled: { label: 'Cancelled', tone: 'gray' }
}
const NEXT: Record<string, { to: string; label: string; icon: typeof Check }[]> = {
  new: [{ to: 'accepted', label: 'Accept', icon: Check }, { to: 'rejected', label: 'Reject', icon: XCircle }],
  accepted: [{ to: 'ready', label: 'Food ready', icon: ChefHat }],
  preparing: [{ to: 'ready', label: 'Food ready', icon: ChefHat }],
  ready: [{ to: 'dispatched', label: 'Out for delivery', icon: Bike }, { to: 'delivered', label: 'Picked up', icon: PackageCheck }],
  dispatched: [{ to: 'delivered', label: 'Delivered', icon: Check }]
}
const LIVE = ['new', 'accepted', 'preparing', 'ready', 'dispatched']

const sample = `POST <webhook URL>
{
  "id": "ORDER-1001",
  "customer": { "name": "Aman", "phone": "9876500000", "address": "Koregaon Park, Pune" },
  "items": [ { "id": "m1", "name": "Paneer Tikka", "qty": 2, "price": 280 } ],
  "total": 588,
  "note": "Less spicy",
  "payment": "prepaid"
}`

function Logo({ id, size = 'md' }: { id: string; size?: 'sm' | 'md' }) {
  const l = LOOK[id] ?? LOOK.custom
  return <span className={cn('grid shrink-0 place-items-center rounded-xl font-black text-white', l.bg, size === 'sm' ? 'size-8 text-sm' : 'size-11 text-lg')}>{l.letter}</span>
}

function CopyBox({ value }: { value: string }) {
  const [done, setDone] = useState(false)
  return (
    <div className="flex items-center gap-2 rounded-xl bg-ink-50 p-1.5 pl-3 ring-1 ring-ink-100">
      <code className="min-w-0 flex-1 truncate text-[11.5px] text-ink-600">{value}</code>
      <button onClick={() => (navigator.clipboard?.writeText(value), setDone(true), setTimeout(() => setDone(false), 1500))} className="flex h-8 items-center gap-1 rounded-lg bg-white px-2.5 text-xs font-bold text-ink-700 ring-1 ring-ink-200">{done ? <Check size={13} className="text-brand-600" /> : <Copy size={13} />}{done ? 'Copied' : 'Copy'}</button>
    </div>
  )
}

function Setup({ p, link, onSaved }: { p: { id: string; name: string }; link?: Link; onSaved: () => void }) {
  const token = useAccount((s) => s.account?.token)
  const toast = usePos((s) => s.toast)
  const menu = usePos((s) => s.menu)
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ enabled: link?.enabled ?? true, storeId: link?.storeId ?? '', apiUser: link?.apiUser ?? '', apiKey: '', autoAccept: link?.autoAccept ?? false, prepMinutes: link?.prepMinutes ?? 20 })
  const [busy, setBusy] = useState('')
  const outletId = cloudOutletId()
  const run = async (k: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(k)
    try {
      await fn()
      toast({ title: ok, tone: 'success' })
      onSaved()
    } catch (e) {
      toast({ title: 'Could not save', body: e instanceof ApiError ? e.message : 'Check the connection', tone: 'warn' })
    } finally {
      setBusy('')
    }
  }
  const save = () => run('save', () => api('PUT', `/api/me/channels/${p.id}`, { token, body: { outletId, ...f, apiKey: f.apiKey || undefined } }).then(() => setF((x) => ({ ...x, apiKey: '' }))), `${p.name} saved`)
  const test = () => {
    const items = menu.filter((m) => m.available).slice(0, 2).map((m) => ({ id: m.id, name: m.name, qty: 1, price: m.price }))
    return run('test', () => api('POST', `/api/me/channels/${p.id}/test`, { token, body: { outletId, items: items.length ? items : [{ name: 'Test item', qty: 1, price: 100 }] } }), 'Test order sent. It appears on the POS in a few seconds.')
  }
  const l = LOOK[p.id] ?? LOOK.custom
  return (
    <motion.div layout className={cn('card p-4', link?.enabled && 'ring-2 ring-brand-200')}>
      <div className="flex items-center gap-3">
        <Logo id={p.id} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 font-extrabold">{p.name}{link ? link.enabled ? <Badge tone="green">Connected</Badge> : <Badge tone="gray">Paused</Badge> : null}</div>
          <div className="truncate text-xs text-ink-500">{link ? `${link.ordersCount} orders${link.lastOrderAt ? ` · last ${ago(new Date(link.lastOrderAt).getTime())}` : ''}` : l.how}</div>
        </div>
        <Button size="sm" tone={link ? 'secondary' : 'primary'} onClick={() => setOpen(!open)}>{link ? 'Settings' : 'Set up'}</Button>
      </div>
      {link?.lastError && <div className="mt-3 rounded-xl bg-saffron-50 px-3 py-2 text-xs font-semibold text-saffron-700">{link.lastError}</div>}
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="mt-4 space-y-3 border-t border-ink-100 pt-4">
              <p className="text-xs text-ink-500">{l.how}</p>
              {link && (
                <div>
                  <div className="mb-1 flex items-center gap-1.5 text-xs font-bold text-ink-600"><Link2 size={13} /> Webhook URL (send orders here)</div>
                  <CopyBox value={link.webhookUrl} />
                  <p className="mt-1 text-[11px] text-ink-400">Keep it private: anyone with this address can send orders to this outlet.</p>
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={`Your ${p.name} store or outlet ID`}><input value={f.storeId} onChange={(e) => setF({ ...f, storeId: e.target.value })} placeholder="Optional" className={inputCls} /></Field>
                <Field label="Prep time (minutes)"><input inputMode="numeric" value={f.prepMinutes} onChange={(e) => setF({ ...f, prepMinutes: Math.min(120, Math.max(5, Number(e.target.value.replace(/\D/g, '')) || 5)) })} className={inputCls} /></Field>
                <Field label="API user name" hint="From UrbanPiper or the partner team"><input value={f.apiUser} onChange={(e) => setF({ ...f, apiUser: e.target.value })} placeholder="Optional" className={inputCls} /></Field>
                <Field label="API key" hint={link?.apiKey ? `Saved: ${link.apiKey}` : 'Stored encrypted'}><input type="password" value={f.apiKey} onChange={(e) => setF({ ...f, apiKey: e.target.value })} placeholder={link?.apiKey ? 'Leave empty to keep' : 'Optional'} className={inputCls} autoComplete="off" /></Field>
              </div>
              <label className="flex items-center justify-between gap-3 rounded-xl p-2.5 ring-1 ring-ink-100"><span className="text-sm font-semibold">Accept new orders by itself</span><Toggle on={f.autoAccept} onChange={(v) => setF({ ...f, autoAccept: v })} /></label>
              <label className="flex items-center justify-between gap-3 rounded-xl p-2.5 ring-1 ring-ink-100"><span className="text-sm font-semibold">Take orders from {p.name}</span><Toggle on={f.enabled} onChange={(v) => setF({ ...f, enabled: v })} /></label>
              <div className="flex flex-wrap gap-2">
                <Button tone="primary" disabled={!!busy} onClick={save}>{busy === 'save' ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} {link ? 'Save' : 'Connect'}</Button>
                {link && <Button disabled={!!busy} onClick={test}><Send size={15} /> Send test order</Button>}
                {link && <Button disabled={!!busy} onClick={() => run('rotate', () => api('POST', `/api/me/channels/${p.id}/rotate`, { token, body: { outletId } }), 'New webhook URL made. Update it in the platform.')}><RefreshCw size={15} /> New URL</Button>}
                {link && <Button disabled={!!busy} onClick={() => run('del', () => api('DELETE', `/api/me/channels/${p.id}?outletId=${outletId}`, { token }), `${p.name} removed`)} className="ml-auto"><Trash2 size={15} /> Remove</Button>}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}

export default function Channels() {
  const account = useAccount((s) => s.account)
  const toast = usePos((s) => s.toast)
  const [tab, setTab] = useState<'orders' | 'setup'>('orders')
  const [d, setD] = useState<Data | null>(null)
  const [err, setErr] = useState('')
  const [help, setHelp] = useState(false)
  const outletId = cloudOutletId()

  const load = useCallback(() => {
    if (!account || !outletId) return
    api<Data>('GET', `/api/me/channels?outletId=${outletId}`, { token: account.token }).then((x) => (setD(x), setErr(''))).catch((e) => setErr(e.message))
  }, [account, outletId])
  useEffect(() => {
    load()
    const t = setInterval(load, 15_000)
    return () => clearInterval(t)
  }, [load])
  useEffect(() => {
    if (d && !d.links.length) setTab('setup')
  }, [!!d]) // eslint-disable-line react-hooks/exhaustive-deps

  const move = (o: COrder, to: string) => {
    // A new order still waiting in the Accept / Reject popup: decide it there, so the KOT goes out too.
    const pos = usePos.getState()
    const wait = pos.incoming.find((x) => x.status === 'pending' && x.e.type === 'online' && x.e.channelOrderId === o.id)
    if (wait && to === 'accepted') return void (pos.acceptIncoming(wait.id), toast({ title: `Accepted: #${o.ext_id}`, body: 'KOT sent to the kitchen', tone: 'success' }), setTimeout(load, 1500))
    if (wait && to === 'rejected') return void (pos.rejectIncoming(wait.id, ''), toast({ title: `Rejected: #${o.ext_id}`, tone: 'info' }), setTimeout(load, 1500))
    return api<{ pushed?: boolean }>('POST', `/api/me/channels/orders/${o.id}/status`, { token: account!.token, body: { status: to } })
      .then((r) => (toast({ title: `${STATUS[to]?.label ?? to}: #${o.ext_id}`, body: r.pushed ? 'Updated on the platform too' : undefined, tone: 'success' }), load()))
      .catch((e) => toast({ title: 'Could not update', body: e.message, tone: 'warn' }))
  }

  if (!account || !outletId)
    return (
      <Page title="Online orders">
        <div className="card"><Empty icon={<Bike size={26} />} title="Connect delivery apps with your BiteChez account" body="Sign in to a BiteChez account to connect Swiggy, Zomato and other apps to this outlet." /></div>
      </Page>
    )

  const live = d?.orders.filter((o) => LIVE.includes(o.status)) ?? []
  const past = d?.orders.filter((o) => !LIVE.includes(o.status)) ?? []
  const today = (id: string) => d?.today.find((t) => t.platform === id)
  const total = d?.today.reduce((a, t) => a + t.amount, 0) ?? 0

  return (
    <Page
      title="Online orders"
      toolbar={<Segmented id="ch-tab" value={tab} onChange={setTab} options={[{ value: 'orders', label: <><ShoppingBag size={14} /> Orders</>, count: live.length || undefined }, { value: 'setup', label: <><Plug size={14} /> Apps</>, count: d?.links.filter((l) => l.enabled).length || undefined }]} />}
      actions={<><Button onClick={() => setHelp(true)}><Info size={16} /> How it works</Button><Button onClick={load}><RefreshCw size={16} /> Refresh</Button></>}
    >
      <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard index={0} label="Orders today" value={d?.today.reduce((a, t) => a + t.n, 0) ?? 0} icon={<ShoppingBag size={20} />} />
        <StatCard index={1} label="Sales today" value={total} format={(n) => inr(Math.round(n))} icon={<IndianRupee size={20} />} tone="amber" />
        <StatCard index={2} label="Waiting now" value={live.length} icon={<Clock size={20} />} tone="blue" sub="New, accepted or ready" />
        <StatCard index={3} label="Apps connected" value={d?.links.filter((l) => l.enabled).length ?? 0} icon={<Store size={20} />} tone="violet" />
      </div>
      {err && !d && <div className="card p-6 text-center text-sm text-ink-500">{err}</div>}

      {tab === 'orders' && d && (
        <div className="space-y-4">
          <WebOrderingSwitch compact onChange={load} />
          {!d.orders.length && <div className="card"><Empty icon={<Bike size={26} />} title="No online orders yet" body={d.links.length ? 'Orders from your connected apps show here and print a KOT by themselves. Send a test order from the Apps tab.' : 'Connect Swiggy, Zomato or another app first.'} action={<Button tone="primary" onClick={() => setTab('setup')}>Connect apps</Button>} /></div>}
          {live.length > 0 && (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {live.map((o) => (
                <motion.div key={o.id} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className={cn('card p-4', o.status === 'new' && 'ring-2 ring-saffron-300')}>
                  <div className="flex items-center gap-2.5">
                    <Logo id={o.platform} size="sm" />
                    <div className="min-w-0 flex-1"><div className="truncate font-extrabold">#{o.ext_id}</div><div className="text-[11px] text-ink-400">{ago(new Date(o.created_at).getTime())} · {o.customer.name || 'Customer'}</div></div>
                    <Badge tone={STATUS[o.status]?.tone ?? 'gray'}>{STATUS[o.status]?.label ?? o.status}</Badge>
                  </div>
                  <div className="mt-3 space-y-0.5 text-sm">{o.items.map((i, k) => <div key={k} className="flex justify-between"><span className="truncate">{i.qty}× {i.name}</span><span className="text-ink-500 tabular">{inr(i.qty * i.price)}</span></div>)}</div>
                  {o.customer.address && <div className="mt-2 truncate text-xs text-ink-500">{o.customer.address}</div>}
                  <div className="mt-3 flex items-center gap-2 border-t border-ink-100 pt-3">
                    <span className="mr-auto font-extrabold tabular">{inr(o.total)}</span>
                    {(NEXT[o.status] ?? []).map((n) => <Button key={n.to} size="sm" tone={n.to === 'rejected' ? 'secondary' : 'primary'} onClick={() => move(o, n.to)}><n.icon size={14} /> {n.label}</Button>)}
                  </div>
                </motion.div>
              ))}
            </div>
          )}
          {past.length > 0 && (
            <div className="card overflow-hidden">
              <div className="border-b border-ink-100 px-4 py-2.5 text-[11px] font-bold tracking-wide text-ink-400 uppercase">Earlier</div>
              {past.map((o) => (
                <div key={o.id} className="flex items-center gap-3 border-b border-ink-50 px-4 py-2.5 text-[13px]">
                  <Logo id={o.platform} size="sm" />
                  <div className="min-w-0 flex-1"><div className="truncate font-semibold">#{o.ext_id} · {o.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}</div><div className="text-[11px] text-ink-400">{ago(new Date(o.created_at).getTime())}{o.customer.name ? ` · ${o.customer.name}` : ''}</div></div>
                  <Badge tone={STATUS[o.status]?.tone ?? 'gray'}>{STATUS[o.status]?.label ?? o.status}</Badge>
                  <span className="w-16 text-right font-bold tabular">{inr(o.total)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'setup' && d && (
        <div className="grid gap-3 lg:grid-cols-2">
          {d.platforms.map((p) => (
            <div key={p.id}>
              <Setup p={p} link={d.links.find((l) => l.platform === p.id)} onSaved={load} />
              {today(p.id) && <div className="mt-1 px-1 text-[11px] text-ink-400">Today: {today(p.id)!.n} orders · {inr(today(p.id)!.amount)}</div>}
            </div>
          ))}
        </div>
      )}

      <Modal open={help} onClose={() => setHelp(false)} title="Connecting delivery apps" wide>
        <div className="space-y-3 text-sm text-ink-600">
          <p><b>Swiggy and Zomato do not offer an open API.</b> A POS receives their orders in one of two ways, and BiteChez works with both:</p>
          <div className="rounded-2xl bg-ink-50 p-3.5"><div className="flex items-center gap-2 font-bold text-ink-800"><KeyRound size={15} /> 1. A middleware such as UrbanPiper (quickest)</div><p className="mt-1">Sign up with UrbanPiper, link your Swiggy and Zomato outlets there, then set up <b>UrbanPiper</b> here and paste its API user and key. Copy the webhook URL into UrbanPiper’s order webhook setting. Orders and their status updates then flow both ways.</p></div>
          <div className="rounded-2xl bg-ink-50 p-3.5"><div className="flex items-center gap-2 font-bold text-ink-800"><Store size={15} /> 2. The platform’s POS partner programme</div><p className="mt-1">Ask your Swiggy or Zomato account manager for a POS integration and give them this outlet’s webhook URL. Keep accepting on their tablet until they confirm it is live.</p></div>
          <div className="rounded-2xl bg-ink-50 p-3.5"><div className="flex items-center gap-2 font-bold text-ink-800"><Link2 size={15} /> Your own website or another app</div><p className="mt-1">Send each order as JSON to the webhook URL:</p><pre className="mt-2 overflow-x-auto rounded-xl bg-ink-900 p-3 text-[11px] leading-relaxed text-brand-100">{sample}</pre></div>
          <p>Every order prints a KOT, opens a bill on the POS and appears in Orders with its platform. Items are matched to your menu by ID or name.</p>
        </div>
      </Modal>
    </Page>
  )
}
