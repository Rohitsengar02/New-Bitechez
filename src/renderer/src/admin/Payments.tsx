import { useEffect, useState } from 'react'
import { Plus, IndianRupee, CalendarDays, Undo2 } from 'lucide-react'
import { Button, Modal, StatCard } from '@/components/ui'
import { useQuery, useDebounced, qs, aapi, act, can, date, rupees, Status, Select, Pager, Loading, ErrorBox, PageHead, DataTable, adminGo, SearchBox } from './kit'
import { PaymentModal, usePlansList } from './Restaurants'

type Pay = { id: string; restaurant_id: string; restaurant: string; plan_id: string; cycle: string; amount: number; status: string; method: string; note: string; gateway_payment_id: string | null; created_by: string | null; created_at: string; paid_at: string | null; period_end: string | null }

export default function Payments() {
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [pick, setPick] = useState(false)
  const [target, setTarget] = useState<{ id: string; plan_id: string; billing_cycle: string } | null>(null)
  const plans = usePlansList()
  useEffect(() => setPage(1), [status])
  const { data, error, loading, reload } = useQuery<{ total: number; rows: Pay[]; sums: { paid: number; month: number } }>(`/payments${qs({ status, page, pageSize: 25 })}`)
  const refund = async (p: Pay) => {
    if (await act(() => aapi('POST', `/payments/${p.id}/refund`), 'Marked refunded. Send the money back from the Cashfree dashboard or your bank.')) reload()
  }
  return (
    <>
      <PageHead title="Payments" sub="Cashfree and manual payments for BiteChez subscriptions." actions={can('manager') && <Button tone="primary" onClick={() => setPick(true)}><Plus size={16} /> Record payment</Button>} />
      {data && (
        <div className="mb-4 grid grid-cols-2 gap-3">
          <StatCard label="Collected this month" value={data.sums.month} format={rupees} icon={<CalendarDays size={20} />} />
          <StatCard label="Collected all time" value={data.sums.paid} format={rupees} icon={<IndianRupee size={20} />} tone="amber" index={1} />
        </div>
      )}
      <div className="mb-3 flex flex-wrap gap-2">
        <Select label="Status" value={status} onChange={setStatus} options={[['', 'All'], ['paid', 'Paid'], ['pending', 'Pending'], ['failed', 'Failed'], ['refunded', 'Refunded']]} />
      </div>
      {error && <ErrorBox msg={error} retry={reload} />}
      <div className="card mt-2 overflow-hidden">
        {loading && !data ? <Loading /> : (
          <DataTable rows={data?.rows ?? []} keyOf={(p) => p.id} onRow={(p) => adminGo('restaurants', p.restaurant_id)} empty="No payments yet." cols={[
            { h: 'Restaurant', cell: (p) => <div><div className="font-bold">{p.restaurant}</div><div className="text-xs text-ink-400">{p.note || p.gateway_payment_id || ''}</div></div> },
            { h: 'Amount', cell: (p) => <span className="font-bold">{rupees(p.amount)}</span> },
            { h: 'Status', cell: (p) => <Status s={p.status} /> },
            { h: 'Plan', cell: (p) => <span className="capitalize">{p.plan_id} · {p.cycle}</span> },
            { h: 'Method', cell: (p) => <span className="capitalize">{p.method}{p.created_by ? ` · ${p.created_by}` : ''}</span>, mobile: false },
            { h: 'Date', cell: (p) => date(p.paid_at ?? p.created_at, true) },
            { h: 'Until', cell: (p) => date(p.period_end), mobile: false },
            { h: '', cell: (p) => can('owner') && p.status === 'paid' && <div onClick={(e) => e.stopPropagation()} className="flex justify-end"><Button size="sm" tone="ghost" onClick={() => refund(p)}><Undo2 size={14} /> Refund</Button></div> }
          ]} />
        )}
        {data && <Pager page={page} pageSize={25} total={data.total} onPage={setPage} />}
      </div>
      <PickRestaurant open={pick} onClose={() => setPick(false)} onPick={(r) => (setPick(false), setTarget(r))} />
      {target && <PaymentModal open onClose={() => setTarget(null)} restaurantId={target.id} planId={target.plan_id} cycle={target.billing_cycle} plans={plans} onDone={() => (setTarget(null), reload())} />}
    </>
  )
}

function PickRestaurant({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (r: { id: string; plan_id: string; billing_cycle: string }) => void }) {
  const [q, setQ] = useState('')
  const dq = useDebounced(q)
  const { data } = useQuery<{ rows: { id: string; name: string; owner: string; mobile: string; plan_id: string; billing_cycle: string }[] }>(open ? `/restaurants${qs({ q: dq, pageSize: 10 })}` : null)
  return (
    <Modal open={open} onClose={onClose} title="Which restaurant paid?">
      <div className="flex"><SearchBox value={q} onChange={setQ} placeholder="Name, mobile or email" /></div>
      <div className="mt-3 max-h-80 divide-y divide-ink-50 overflow-y-auto">
        {(data?.rows ?? []).map((r) => (
          <button key={r.id} onClick={() => onPick(r)} className="flex w-full items-center justify-between gap-2 py-2.5 text-left hover:bg-ink-50">
            <div className="min-w-0"><div className="truncate font-bold">{r.name}</div><div className="truncate text-xs text-ink-400">{r.owner} · {r.mobile}</div></div>
            <span className="text-xs font-semibold capitalize text-ink-500">{r.plan_id}</span>
          </button>
        ))}
        {data && !data.rows.length && <div className="py-6 text-center text-sm text-ink-400">No match.</div>}
      </div>
    </Modal>
  )
}
