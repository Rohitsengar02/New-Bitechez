import { useState } from 'react'
import { LifeBuoy, Mail, ShieldCheck, FileText, ReceiptText, Ban, Truck, Trash2, ExternalLink, Loader2, LogOut, UserRound, Info } from 'lucide-react'
import { useAccount } from '@/store/account'
import { api, ApiError } from '@/lib/api'
import { sitePage } from '@/lib/site'
import { Button, Field, Modal, inputCls } from './ui'
import { cn } from '@/lib/format'

// Account, help and legal pages, and deleting the restaurant account (Google Play and the App Store
// both require an in-app way to delete an account).

const pages = [
  ['Help centre', '/help/', LifeBuoy],
  ['Contact support', '/contact/', Mail],
  ['Privacy policy', '/privacy/', ShieldCheck],
  ['Terms of service', '/terms/', FileText],
  ['Refund policy', '/refund-policy/', ReceiptText],
  ['Cancellation policy', '/cancellation-policy/', Ban],
  ['Delivery policy', '/shipping-policy/', Truck],
  ['Security', '/security/', ShieldCheck],
  ['About BiteChez', '/about/', Info]
] as const


export function AccountPanel() {
  const a = useAccount((s) => s.account)
  const logout = useAccount((s) => s.logout)
  const [del, setDel] = useState(false)
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
      <div className="card p-5">
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-2xl bg-brand-50 text-brand-600"><UserRound size={22} /></span>
          <div className="min-w-0">
            <div className="truncate font-extrabold">{a ? a.owner.name : 'Demo restaurant'}</div>
            <div className="truncate text-sm text-ink-500">{a ? `${a.restaurant.name} · ${a.owner.role === 'owner' ? 'Owner' : 'Manager'}` : 'You are trying the live demo. Nothing is saved to an account.'}</div>
          </div>
        </div>
        {a && (
          <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
            <div className="rounded-xl bg-ink-50 px-3 py-2"><dt className="text-xs text-ink-400">Mobile</dt><dd className="font-semibold">+91 {a.owner.mobile}</dd></div>
            <div className="rounded-xl bg-ink-50 px-3 py-2"><dt className="text-xs text-ink-400">Email</dt><dd className="truncate font-semibold">{a.owner.email}</dd></div>
          </dl>
        )}
        {a && (
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={() => (void logout(), (location.hash = '/login'))}><LogOut size={15} /> Sign out</Button>
          </div>
        )}
        {a?.owner.role === 'owner' && (
          <div className="mt-6 rounded-2xl p-4 ring-1 ring-rose-200">
            <div className="font-bold text-rose-700">Delete account</div>
            <p className="mt-1 text-sm text-ink-500">Permanently deletes {a.restaurant.name}, all outlets, menus, bills, customers, staff and photos. This cannot be undone.</p>
            <Button tone="danger" className="mt-3" onClick={() => setDel(true)}><Trash2 size={15} /> Delete account</Button>
          </div>
        )}
      </div>

      <div className="card p-2">
        <div className="px-3 pt-3 pb-1 text-xs font-bold tracking-wide text-ink-400 uppercase">Help and policies</div>
        <ul>
          {pages.map(([label, path, Icon]) => (
            <li key={path}>
              <a href={sitePage(path)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition hover:bg-ink-50">
                <Icon size={17} className="text-brand-600" /> <span className="flex-1">{label}</span> <ExternalLink size={14} className="text-ink-300" />
              </a>
            </li>
          ))}
        </ul>
      </div>
      {a && <DeleteAccount open={del} onClose={() => setDel(false)} />}
    </div>
  )
}

function DeleteAccount({ open, onClose }: { open: boolean; onClose: () => void }) {
  const a = useAccount((s) => s.account)!
  const logout = useAccount((s) => s.logout)
  const [confirm, setConfirm] = useState('')
  const [password, setPassword] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const ready = confirm === 'DELETE' && password.length > 0 && !busy
  const go = async () => {
    setBusy(true)
    setErr('')
    try {
      await api('POST', '/api/me/delete-account', { token: a.token, body: { password, confirm, reason } })
      await logout()
      location.hash = '/'
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Could not reach BiteChez. Check the internet and try again.')
      setBusy(false)
    }
  }
  return (
    <Modal open={open} onClose={() => !busy && onClose()} title="Delete account" footer={<>
      <Button onClick={onClose} disabled={busy}>Keep my account</Button>
      <Button tone="danger" onClick={go} disabled={!ready}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />} Delete forever</Button>
    </>}>
      <div className="space-y-3">
        <p className="text-sm text-ink-600">This deletes <b>{a.restaurant.name}</b> and everything in it, on every device. Export anything you need first from Settings › Data. Invoices for plans you paid for are kept for 8 years, as tax law requires. <a className="font-semibold text-brand-600 underline" href={sitePage('/delete-account/')} target="_blank" rel="noopener noreferrer">What gets deleted</a></p>
        <Field label="Why are you leaving? (optional)"><input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} className={inputCls} /></Field>
        <Field label="Type DELETE to confirm"><input value={confirm} onChange={(e) => setConfirm(e.target.value.toUpperCase())} autoComplete="off" className={cn(inputCls, 'font-mono')} /></Field>
        <Field label="Your password"><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" className={inputCls} /></Field>
        {err && <div className="rounded-xl bg-rose-50 px-3 py-2.5 text-sm font-semibold text-rose-600">{err}</div>}
      </div>
    </Modal>
  )
}
