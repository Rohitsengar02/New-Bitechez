import { useEffect, useState } from 'react'
import { Phone, Map as MapIcon, Check, Ban, Shield, ShieldOff, Users } from 'lucide-react'
import { api, errMsg } from '../lib/api'
import { useApp } from '../lib/store'
import { Spinner, Empty, Pill, Button, cn, ago, initials, ErrorBox, Sheet } from '../components/ui'

type Member = {
  id: string; name: string; email: string; mobile: string | null; role: 'agent' | 'admin'; status: 'pending' | 'active' | 'blocked'; superAdmin: boolean
  lastSeen: string | null; locAt: string | null; lat: number | null; lng: number | null; visits: number; today: number; won: number; createdAt: string
}

export default function Team() {
  const { session, go, say, bump } = useApp()
  const [rows, setRows] = useState<Member[] | null>(null)
  const [err, setErr] = useState('')
  const [sel, setSel] = useState<Member | null>(null)
  const load = () => api<{ rows: Member[] }>('GET', '/team').then((r) => (setRows(r.rows), setErr(''))).catch((e) => setErr(errMsg(e)))
  useEffect(() => void load(), [bump])
  const patch = async (m: Member, body: Record<string, string>, ok: string) => {
    try {
      await api('PATCH', `/team/${m.id}`, body)
      say(ok)
      setSel(null)
      void load()
    } catch (e) {
      say(errMsg(e), 'err')
    }
  }
  const live = (m: Member) => !!m.locAt && Date.now() - new Date(m.locAt).getTime() < 15 * 60_000
  const pending = rows?.filter((r) => r.status === 'pending') ?? []
  const others = rows?.filter((r) => r.status !== 'pending') ?? []
  return (
    <div className="pt-safe pb-28">
      <div className="flex items-end justify-between px-5 pt-5">
        <div>
          <div className="text-2xl font-extrabold tracking-tight">Team</div>
          <div className="text-sm text-ink-500">{rows ? `${rows.filter(live).length} live now · ${others.filter((r) => r.status === 'active').length} active` : ' '}</div>
        </div>
        <Button size="sm" onClick={() => go({ name: 'map' })}><MapIcon size={14} /> Live map</Button>
      </div>
      <div className="mt-4 space-y-2.5 px-5">
        {err && <ErrorBox msg={err} retry={load} />}
        {rows === null ? <Spinner /> : rows.length === 0 ? <Empty icon={<Users size={28} />} title="No team yet" body="Team members create an account in this app. You approve them here." /> : (
          <>
            {pending.length > 0 && (
              <div className="rounded-2xl bg-saffron-50 p-3 ring-1 ring-saffron-100">
                <div className="px-1 pb-2 text-xs font-extrabold text-saffron-700 uppercase">Waiting for approval</div>
                {pending.map((m) => (
                  <div key={m.id} className="flex items-center gap-3 rounded-xl bg-white p-3 not-first:mt-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-extrabold">{m.name}</div>
                      <div className="truncate text-xs text-ink-500">{m.mobile ? `+91 ${m.mobile} · ` : ''}{m.email}</div>
                    </div>
                    <Button size="sm" tone="danger" onClick={() => patch(m, { status: 'blocked' }, `${m.name} rejected`)}><Ban size={14} /></Button>
                    <Button size="sm" tone="primary" onClick={() => patch(m, { status: 'active' }, `${m.name} approved`)}><Check size={14} /> Approve</Button>
                  </div>
                ))}
              </div>
            )}
            {others.map((m) => (
              <button key={m.id} onClick={() => setSel(m)} className="card flex w-full items-center gap-3 p-3.5 text-left active:scale-[0.99]">
                <div className="relative">
                  <div className={cn('grid size-11 place-items-center rounded-full text-sm font-extrabold text-white', m.status === 'blocked' ? 'bg-ink-300' : 'bg-gradient-to-br from-brand-400 to-brand-600')}>{initials(m.name)}</div>
                  {live(m) && <span className="absolute -right-0.5 -bottom-0.5 size-3.5 rounded-full bg-brand-500 ring-2 ring-white" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[15px] font-extrabold">{m.name}</span>
                    {m.role === 'admin' && <Pill className="bg-ink-900 text-white ring-ink-900">Admin</Pill>}
                    {m.status === 'blocked' && <Pill className="bg-rose-50 text-rose-600 ring-rose-100">Blocked</Pill>}
                  </div>
                  <div className="truncate text-xs text-ink-500">{live(m) ? 'On the map now' : m.locAt ? `Last location ${ago(m.locAt)}` : 'No location yet'}</div>
                </div>
                <div className="text-right">
                  <div className="text-lg leading-none font-extrabold tabular">{m.today}</div>
                  <div className="text-[10px] font-bold text-ink-400">today · {m.visits} total</div>
                </div>
              </button>
            ))}
          </>
        )}
      </div>

      <Sheet open={!!sel} onClose={() => setSel(null)} title={sel?.name ?? ''}>
        {sel && (
          <div className="space-y-3">
            <div className="text-sm text-ink-500">{sel.email}{sel.mobile ? ` · +91 ${sel.mobile}` : ''}</div>
            <div className="grid grid-cols-3 gap-2 text-center">
              {[['Today', sel.today], ['Visits', sel.visits], ['Won', sel.won]].map(([l, v]) => (
                <div key={l} className="rounded-xl bg-ink-50 py-3"><div className="text-xl font-extrabold">{v}</div><div className="text-[11px] font-bold text-ink-400">{l}</div></div>
              ))}
            </div>
            <Button className="w-full" onClick={() => (setSel(null), go({ name: 'member', id: sel.id, title: sel.name }))}><MapIcon size={16} /> Route and visits by day</Button>
            {sel.mobile && <a href={`tel:+91${sel.mobile}`} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-white text-sm font-bold ring-1 ring-ink-200"><Phone size={16} /> Call</a>}
            {sel.id !== session!.agent.id && !sel.superAdmin && (
              <div className="grid grid-cols-2 gap-2">
                {sel.role === 'admin'
                  ? <Button onClick={() => patch(sel, { role: 'agent' }, 'Admin access removed')}><ShieldOff size={16} /> Remove admin</Button>
                  : <Button onClick={() => patch(sel, { role: 'admin' }, `${sel.name} is now an admin`)}><Shield size={16} /> Make admin</Button>}
                {sel.status === 'blocked'
                  ? <Button tone="primary" onClick={() => patch(sel, { status: 'active' }, 'Unblocked')}><Check size={16} /> Unblock</Button>
                  : <Button tone="danger" onClick={() => patch(sel, { status: 'blocked' }, 'Blocked and signed out')}><Ban size={16} /> Block</Button>}
              </div>
            )}
          </div>
        )}
      </Sheet>
    </div>
  )
}
