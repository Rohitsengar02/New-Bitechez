import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { Globe, ShieldCheck, Check, Loader2, Trash2, RefreshCw, KeyRound, Star, QrCode, MonitorSmartphone, Receipt, ExternalLink, AlertCircle } from 'lucide-react'
import { useAccount, errMsg } from '@/store/account'
import { api } from '@/lib/api'
import { useGateways, providerName, type Provider, type GatewayRow } from '@/lib/onlinePay'
import { Page, Badge, Button, Modal, Field, inputCls, spring } from '@/components/ui'
import { cn, inr } from '@/lib/format'

// Online payments: the restaurant connects its own Cashfree or Razorpay account. Money goes straight
// to the restaurant; BiteChez only creates the orders and checks them. Secrets are stored encrypted.

type BillPay = { id: string; provider: Provider; order_ref: string; table_ref: string | null; amount: number; source: 'pos' | 'qr'; status: 'pending' | 'paid' | 'failed'; gateway_payment_id: string | null; created_at: string; paid_at: string | null; outlet: string }

const info: Record<Provider, { blurb: string; keyLabel: string; secretLabel: string; keyHint: string; where: string; link: string; color: string }> = {
  cashfree: {
    blurb: 'UPI, cards, wallets, netbanking and pay later. Settles to your bank next working day.',
    keyLabel: 'App ID',
    secretLabel: 'Secret key',
    keyHint: 'Cashfree dashboard → Developers → API keys',
    where: 'merchant.cashfree.com',
    link: 'https://merchant.cashfree.com/merchants/pg/developers/api-keys',
    color: '#5b3cc4'
  },
  razorpay: {
    blurb: 'UPI, cards, wallets and netbanking. Test keys start with rzp_test_, live keys with rzp_live_.',
    keyLabel: 'Key ID',
    secretLabel: 'Key secret',
    keyHint: 'Razorpay dashboard → Account & settings → API keys',
    where: 'dashboard.razorpay.com',
    link: 'https://dashboard.razorpay.com/app/website-app-settings/api-keys',
    color: '#2b84ea'
  }
}

const when = (s: string | null) => (s ? new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—')

function ConnectModal({ provider, existing, onClose }: { provider: Provider | null; existing?: GatewayRow; onClose: () => void }) {
  const a = useAccount((s) => s.account)
  const load = useGateways((s) => s.load)
  const [keyId, setKeyId] = useState('')
  const [secret, setSecret] = useState('')
  const [env, setEnv] = useState<'production' | 'sandbox'>('production')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => {
    if (provider) (setKeyId(''), setSecret(''), setEnv(existing?.env ?? 'production'), setErr(''))
  }, [provider, existing])
  if (!provider) return null
  const i = info[provider]
  const save = async () => {
    setBusy(true)
    setErr('')
    try {
      await api('PUT', `/api/pay/gateways/${provider}`, { token: a?.token, body: { keyId: keyId.trim(), secret: secret.trim(), env } })
      await load(true)
      onClose()
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={!!provider}
      onClose={() => !busy && onClose()}
      title={`${existing ? 'Update' : 'Connect'} ${providerName(provider)}`}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button tone="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button tone="primary" onClick={save} disabled={busy || keyId.trim().length < 6 || secret.trim().length < 6}>{busy ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />} Check keys & save</Button>
        </div>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-ink-500">Find these at <a href={i.link} target="_blank" rel="noreferrer" className="font-bold text-brand-700 underline">{i.where}</a>. {i.keyHint}.</p>
        <Field label={i.keyLabel}><input autoFocus value={keyId} onChange={(e) => setKeyId(e.target.value)} placeholder={existing ? `Current: ${existing.keyId}` : provider === 'razorpay' ? 'rzp_live_…' : ''} className={inputCls} autoComplete="off" spellCheck={false} /></Field>
        <Field label={i.secretLabel}><input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} className={inputCls} autoComplete="new-password" spellCheck={false} /></Field>
        {provider === 'cashfree' && (
          <Field label="Mode" group>
            <div className="grid grid-cols-2 gap-2">
              {([['production', 'Live payments'], ['sandbox', 'Test mode']] as const).map(([v, l]) => (
                <button key={v} type="button" onClick={() => setEnv(v)} className={cn('h-10 rounded-xl text-sm font-bold ring-1 transition', env === v ? 'bg-brand-50 text-brand-700 ring-2 ring-brand-400' : 'text-ink-600 ring-ink-200')}>{l}</button>
              ))}
            </div>
          </Field>
        )}
        <div className="flex items-start gap-2 rounded-xl bg-ink-50 p-3 text-xs text-ink-500"><ShieldCheck size={15} className="mt-0.5 shrink-0 text-brand-600" />We check the keys with {providerName(provider)} before saving. The secret is stored encrypted and never shown again, not even to you.</div>
        {err && <div className="flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-700"><AlertCircle size={16} className="mt-0.5 shrink-0" />{err}</div>}
      </div>
    </Modal>
  )
}

export default function Payments() {
  const a = useAccount((s) => s.account)
  const { list, load } = useGateways()
  const [editing, setEditing] = useState<Provider | null>(null)
  const [removing, setRemoving] = useState<Provider | null>(null)
  const [history, setHistory] = useState<BillPay[] | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState('')
  const loadHistory = () => {
    if (!a) return
    api<{ payments: BillPay[] }>('GET', '/api/pay/history', { token: a.token }).then((r) => setHistory(r.payments)).catch(() => setHistory([]))
  }
  useEffect(() => {
    void load(true)
    loadHistory()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a?.token])

  if (!a)
    return (
      <Page title="Online payments">
        <div className="card p-6 text-sm text-ink-500">Sign in with your restaurant account to connect Cashfree or Razorpay. You are viewing the live demo.</div>
      </Page>
    )

  const isOwner = a.owner.role === 'owner'
  const byProvider = (p: Provider) => list?.find((g) => g.provider === p)
  const act = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key)
    setErr('')
    try {
      await fn()
      await load(true)
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy('')
    }
  }
  const makeDefault = (g: GatewayRow) => act(`def:${g.provider}`, () => api('POST', `/api/pay/gateways/${g.provider}/default`, { token: a.token }))
  const remove = (p: Provider) => (setRemoving(null), act(`rm:${p}`, () => api('DELETE', `/api/pay/gateways/${p}`, { token: a.token })))
  const paidToday = (history ?? []).filter((h) => h.status === 'paid' && h.paid_at && new Date(h.paid_at).toDateString() === new Date().toDateString())

  return (
    <Page title="Online payments" actions={<Button onClick={() => (void load(true), loadHistory())}><RefreshCw size={15} /> <span className="hidden sm:inline">Refresh</span></Button>}>
      <div className="mx-auto w-full max-w-5xl space-y-5">
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { icon: <MonitorSmartphone size={18} />, t: 'At the counter', d: 'Pay online on POS, Tables and Orders opens your gateway on the billing screen.' },
            { icon: <QrCode size={18} />, t: 'From the guest’s phone', d: 'After food is served, guests pay the table bill on the QR ordering page.' },
            { icon: <Check size={18} />, t: 'Closes by itself', d: 'Every counter marks the bill paid as soon as the bank confirms.' }
          ].map((x) => (
            <div key={x.t} className="rounded-2xl bg-white p-4 ring-1 ring-ink-100">
              <div className="flex items-center gap-2 text-sm font-extrabold"><span className="grid size-8 place-items-center rounded-lg bg-brand-50 text-brand-600">{x.icon}</span>{x.t}</div>
              <p className="mt-2 text-xs text-ink-500">{x.d}</p>
            </div>
          ))}
        </div>

        {err && <div className="flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-700"><AlertCircle size={16} className="mt-0.5 shrink-0" />{err}</div>}
        {!isOwner && <div className="rounded-xl bg-saffron-50 p-3 text-sm text-ink-700 ring-1 ring-saffron-100">Only the restaurant owner can connect or change payment accounts.</div>}

        <div className="grid gap-4 md:grid-cols-2">
          {(['cashfree', 'razorpay'] as Provider[]).map((p) => {
            const g = byProvider(p)
            const i = info[p]
            return (
              <motion.div key={p} layout transition={spring} className={cn('flex flex-col rounded-3xl bg-white p-5 ring-1', g?.isDefault ? 'ring-2 ring-brand-400' : 'ring-ink-100')}>
                <div className="flex items-center gap-3">
                  <span className="grid size-12 place-items-center rounded-2xl text-lg font-black text-white" style={{ background: i.color }}>{p === 'cashfree' ? 'Cf' : 'Rz'}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-lg font-extrabold">{providerName(p)}{g && <Badge tone={g.env === 'sandbox' ? 'amber' : 'green'} dot>{g.env === 'sandbox' ? 'Test mode' : 'Live'}</Badge>}{g?.isDefault && <Badge tone="blue"><Star size={11} /> Default</Badge>}</div>
                    <div className="text-xs text-ink-500">{g ? <>Connected · <span className="font-mono">{g.keyId}</span></> : 'Not connected'}</div>
                  </div>
                  <a href={i.link} target="_blank" rel="noreferrer" aria-label={`${providerName(p)} dashboard`} className="flex shrink-0 items-center gap-1 self-start text-xs font-bold text-ink-400 hover:text-ink-700"><span className="hidden sm:inline">Dashboard</span> <ExternalLink size={13} /></a>
                </div>
                <p className="mt-3 flex-1 text-sm text-ink-500">{i.blurb}</p>
                {list === null ? (
                  <div className="mt-4 h-10 animate-pulse rounded-xl bg-ink-100" />
                ) : (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button tone={g ? 'secondary' : 'primary'} disabled={!isOwner} onClick={() => setEditing(p)}><KeyRound size={15} /> {g ? 'Change keys' : 'Connect'}</Button>
                    {g && !g.isDefault && <Button tone="soft" disabled={!isOwner || !!busy} onClick={() => makeDefault(g)}>{busy === `def:${p}` ? <Loader2 size={15} className="animate-spin" /> : <Star size={15} />} Use for bills</Button>}
                    {g && <Button tone="ghost" disabled={!isOwner || !!busy} onClick={() => setRemoving(p)} className="text-rose-600">{busy === `rm:${p}` ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />} Remove</Button>}
                  </div>
                )}
              </motion.div>
            )
          })}
        </div>

        <div className="card p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 font-extrabold"><Receipt size={17} className="text-brand-600" /> Online bill payments</div>
              <div className="text-xs text-ink-400">Latest 100 · today {inr(paidToday.reduce((s, h) => s + h.amount, 0))} from {paidToday.length} bill{paidToday.length === 1 ? '' : 's'}</div>
            </div>
          </div>
          {history === null ? (
            <div className="space-y-2">{[0, 1, 2].map((k) => <div key={k} className="h-12 animate-pulse rounded-xl bg-ink-50" />)}</div>
          ) : history.length === 0 ? (
            <div className="rounded-2xl bg-ink-50 p-6 text-center text-sm text-ink-500"><Globe size={22} className="mx-auto mb-2 text-ink-300" />No online payments yet. They show here as soon as a bill is paid online.</div>
          ) : (
            <div className="-mx-1 overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead><tr className="text-left text-xs text-ink-400"><th className="px-2 py-2 font-semibold">When</th><th className="px-2 font-semibold">Bill</th><th className="px-2 font-semibold">From</th><th className="px-2 font-semibold">Gateway</th><th className="px-2 text-right font-semibold">Amount</th><th className="px-2 text-right font-semibold">Status</th></tr></thead>
                <tbody>
                  {history.map((h) => (
                    <tr key={h.id} className="border-t border-ink-100">
                      <td className="px-2 py-2.5 whitespace-nowrap text-ink-500">{when(h.paid_at ?? h.created_at)}</td>
                      <td className="px-2 font-semibold">{h.table_ref ? `Table ${h.table_ref}` : 'Counter bill'}<div className="text-[11px] font-normal text-ink-400">{h.outlet}</div></td>
                      <td className="px-2">{h.source === 'qr' ? <span className="flex items-center gap-1 text-ink-600"><QrCode size={13} /> Guest phone</span> : <span className="flex items-center gap-1 text-ink-600"><MonitorSmartphone size={13} /> Counter</span>}</td>
                      <td className="px-2 text-ink-600">{providerName(h.provider)}{h.gateway_payment_id && <div className="font-mono text-[11px] text-ink-400">{h.gateway_payment_id}</div>}</td>
                      <td className="px-2 text-right font-extrabold tabular">{inr(h.amount)}</td>
                      <td className="px-2 text-right"><Badge tone={h.status === 'paid' ? 'green' : h.status === 'failed' ? 'red' : 'amber'}>{h.status === 'paid' ? 'Paid' : h.status === 'failed' ? 'Failed' : 'Not completed'}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <ConnectModal provider={editing} existing={editing ? byProvider(editing) : undefined} onClose={() => (setEditing(null), loadHistory())} />
      <Modal
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={`Remove ${removing ? providerName(removing) : ''}?`}
        footer={<div className="flex flex-wrap items-center justify-end gap-2"><Button tone="ghost" onClick={() => setRemoving(null)}>Keep it</Button><Button tone="danger" onClick={() => removing && remove(removing)}><Trash2 size={15} /> Remove</Button></div>}
      >
        <p className="text-sm text-ink-600">Counters and the QR page stop offering online payment through {removing ? providerName(removing) : ''}. Payments already made are not affected.</p>
      </Modal>
    </Page>
  )
}
