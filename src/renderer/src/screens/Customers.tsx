import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Users, UserPlus, Repeat, Crown, IndianRupee, Search, Phone, Gift, MessageCircle, Cake, Star, X, Heart, CalendarClock } from 'lucide-react'
import { usePos } from '@/store/pos'
import type { Segment, Customer } from '@/data/seed2'
import { Page, StatCard, Segmented, Badge, Button, Avatar, Drawer, inputCls } from '@/components/ui'
import { inr, compactInr, ago, cn } from '@/lib/format'
import { useMedia } from '@/lib/useNow'

const segTone: Record<Segment, 'green' | 'blue' | 'violet' | 'gray'> = { Loyal: 'violet', New: 'blue', Regular: 'green', Inactive: 'gray' }

function Profile({ c, onClose }: { c: Customer; onClose: () => void }) {
  const toast = usePos((s) => s.toast)
  const tier = c.points > 700 ? 'Gold' : c.points > 300 ? 'Silver' : 'Bronze'
  return (
    <div className="flex h-full flex-col">
      <div className="relative overflow-hidden bg-gradient-to-br from-brand-500 to-brand-700 p-5 text-white">
        <div className="absolute -top-10 -right-10 size-40 rounded-full bg-white/10" />
        <button onClick={onClose} className="absolute top-3 right-3 grid size-8 place-items-center rounded-lg bg-white/15 hover:bg-white/25"><X size={16} /></button>
        <Avatar name={c.name} className="size-14 text-base ring-4 ring-white/30" />
        <div className="mt-3 text-lg font-extrabold">{c.name}</div>
        <div className="flex items-center gap-1.5 text-sm opacity-90"><Phone size={13} />{c.phone}</div>
        <div className="mt-3 flex gap-2">
          <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-bold">{c.segment}</span>
          <span className="rounded-full bg-saffron-400 px-2.5 py-0.5 text-xs font-bold text-ink-900">{tier} member</span>
        </div>
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-4">
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-white p-2.5 ring-1 ring-ink-100"><div className="text-[11px] text-ink-400">Orders</div><div className="font-extrabold tabular">{c.orders}</div></div>
          <div className="rounded-xl bg-white p-2.5 ring-1 ring-ink-100"><div className="text-[11px] text-ink-400">Spend</div><div className="font-extrabold tabular">{compactInr(c.spend)}</div></div>
          <div className="rounded-xl bg-white p-2.5 ring-1 ring-ink-100"><div className="text-[11px] text-ink-400">Points</div><div className="font-extrabold text-saffron-600 tabular">{c.points}</div></div>
        </div>
        <div className="mt-3 rounded-xl bg-white p-3 ring-1 ring-ink-100">
          <div className="mb-2 flex items-center justify-between text-xs"><span className="font-bold">Next reward</span><span className="text-ink-400">{c.points % 500}/500 pts</span></div>
          <div className="h-2 overflow-hidden rounded-full bg-ink-100"><motion.div initial={{ width: 0 }} animate={{ width: `${((c.points % 500) / 500) * 100}%` }} transition={{ duration: 0.9 }} className="h-full rounded-full bg-gradient-to-r from-saffron-400 to-saffron-500" /></div>
        </div>
        <div className="mt-3 space-y-2 text-[13px]">
          <div className="flex items-center gap-2 text-ink-600"><Heart size={14} className="text-rose-400" /> Favourite: <b>{c.favourite}</b></div>
          <div className="flex items-center gap-2 text-ink-600"><CalendarClock size={14} className="text-ink-400" /> Last visit {ago(new Date(c.lastVisit).getTime())}</div>
          {c.birthday && <div className="flex items-center gap-2 text-ink-600"><Cake size={14} className="text-saffron-500" /> Birthday {new Date(c.birthday).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}</div>}
        </div>
        <div className="mt-4 text-[11px] font-bold tracking-wide text-ink-400 uppercase">Recent orders</div>
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center justify-between border-b border-dashed border-ink-100 py-2 text-[13px]">
            <div><div className="font-semibold">{['Dine-in · T4', 'Swiggy', 'Takeaway'][i]}</div><div className="text-[11px] text-ink-400">{[2, 9, 17][i]} days ago</div></div>
            <span className="font-bold tabular">{inr([1240, 680, 920][i])}</span>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 border-t border-ink-100 p-4">
        <Button tone="soft" onClick={() => toast({ title: 'Offer sent on WhatsApp', body: `20% off next visit for ${c.name.split(' ')[0]}`, tone: 'success' })}><MessageCircle size={16} /> Send offer</Button>
        <Button tone="primary" onClick={() => toast({ title: 'Reward redeemed', body: '100 points applied to the next bill', tone: 'success' })}><Gift size={16} /> Redeem</Button>
      </div>
    </div>
  )
}

export default function Customers() {
  const { customers, toast } = usePos()
  const [seg, setSeg] = useState<Segment | 'all'>('all')
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<string | null>(null)
  const wide = useMedia('(min-width: 1280px)')

  const list = useMemo(() => customers.filter((c) => (seg === 'all' || c.segment === seg) && (!q || c.name.toLowerCase().includes(q.toLowerCase()) || c.phone.includes(q))), [customers, seg, q])
  const selected = customers.find((c) => c.id === sel)
  const count = (s: Segment) => customers.filter((c) => c.segment === s).length

  return (
    <div className="flex h-full">
      <div className="min-w-0 flex-1">
        <Page
          title="Customers & loyalty"
          subtitle="Every guest who shared a phone number, with visits, spend and reward points."
          actions={
            <>
              <Button onClick={() => toast({ title: 'Win-back campaign queued', body: `${count('Inactive')} inactive guests will get a WhatsApp offer`, tone: 'success' })}><MessageCircle size={16} /> Win-back campaign</Button>
              <Button tone="primary"><UserPlus size={16} /> Add customer</Button>
            </>
          }
        >
          <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-5">
            <StatCard index={0} label="Total customers" value={customers.length} icon={<Users size={20} />} />
            <StatCard index={1} label="New this month" value={count('New')} icon={<UserPlus size={20} />} tone="blue" />
            <StatCard index={2} label="Repeat" value={count('Regular')} icon={<Repeat size={20} />} tone="amber" />
            <StatCard index={3} label="Loyal" value={count('Loyal')} icon={<Crown size={20} />} tone="violet" />
            <StatCard index={4} label="Lifetime sales" value={customers.reduce((s, c) => s + c.spend, 0)} format={(n) => compactInr(Math.round(n))} icon={<IndianRupee size={20} />} />
          </div>

          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Segmented id="cust-seg" value={seg} onChange={setSeg} options={[{ value: 'all', label: 'All', count: customers.length }, ...(['Loyal', 'Regular', 'New', 'Inactive'] as Segment[]).map((s) => ({ value: s, label: s, count: count(s) }))]} />
            <div className="relative ml-auto w-full sm:w-64">
              <Search size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-400" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or phone" className={cn(inputCls, 'pl-9')} />
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="hidden grid-cols-[2fr_1fr_0.7fr_1fr_1fr_0.8fr] gap-3 border-b border-ink-100 px-4 py-2.5 text-[11px] font-bold tracking-wide text-ink-400 uppercase md:grid">
              <span>Customer</span><span>Segment</span><span>Orders</span><span>Spend</span><span>Last visit</span><span className="text-right">Points</span>
            </div>
            <AnimatePresence initial={false}>
              {list.map((c, i) => (
                <motion.button
                  layout
                  key={c.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ delay: Math.min(i * 0.02, 0.2) }}
                  onClick={() => setSel(c.id)}
                  className={cn('grid w-full grid-cols-[1fr_auto] items-center gap-3 border-b border-ink-50 px-4 py-3 text-left text-[13px] transition-colors hover:bg-ink-50 md:grid-cols-[2fr_1fr_0.7fr_1fr_1fr_0.8fr]', sel === c.id && 'bg-brand-50/60')}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <Avatar name={c.name} />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 truncate font-semibold">{c.name}{c.birthday && <Cake size={13} className="text-saffron-500" />}</span>
                      <span className="block truncate text-[11px] text-ink-400">{c.phone}</span>
                    </span>
                  </span>
                  <span className="hidden md:block"><Badge tone={segTone[c.segment]}>{c.segment}</Badge></span>
                  <span className="hidden font-semibold tabular md:block">{c.orders}</span>
                  <span className="hidden font-semibold tabular md:block">{inr(c.spend)}</span>
                  <span className="hidden text-ink-500 md:block">{ago(new Date(c.lastVisit).getTime())}</span>
                  <span className="flex flex-col items-end gap-1 text-right">
                    <span className="flex items-center gap-1 font-bold text-saffron-600 tabular"><Star size={12} className="fill-saffron-400 text-saffron-400" />{c.points}</span>
                    <span className="md:hidden"><Badge tone={segTone[c.segment]}>{c.segment}</Badge></span>
                  </span>
                </motion.button>
              ))}
            </AnimatePresence>
          </div>
        </Page>
      </div>
      {wide ? (
        <AnimatePresence>
          {selected && (
            <motion.aside initial={{ width: 0, opacity: 0 }} animate={{ width: 380, opacity: 1 }} exit={{ width: 0, opacity: 0 }} className="shrink-0 overflow-hidden py-5 pr-5">
              <div className="card h-full w-[360px] overflow-hidden bg-ink-50"><Profile c={selected} onClose={() => setSel(null)} /></div>
            </motion.aside>
          )}
        </AnimatePresence>
      ) : (
        <Drawer open={!!selected} onClose={() => setSel(null)}>{selected && <Profile c={selected} onClose={() => setSel(null)} />}</Drawer>
      )}
    </div>
  )
}
