import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { MessageCircle, Zap, Send, Gift, Ticket, Plus, Clock, CheckCheck, Megaphone, Wallet, Pencil, PlugZap, BarChart3, Trash2 } from 'lucide-react'
import { usePos } from '@/store/pos'
import { useOps, fillTemplate, couponCheck, type Automation, type Coupon } from '@/store/ops'
import { Page, Segmented, StatCard, Badge, Button, Modal, Field, Toggle, inputCls, Empty, SectionTitle } from '@/components/ui'
import { inr, ago, cn } from '@/lib/format'
import { useTab } from '@/lib/useTab'
import { useAccount } from '@/store/account'
import { WhatsAppConnect } from '@/components/Cloud'
import { WaFlows, WaCampaigns, WaOutbox, WaReports } from '@/components/WaAutomation'

type Tab = 'automations' | 'outbox' | 'campaigns' | 'reports' | 'cards' | 'coupons'
const RATE = { Utility: 0.115, Marketing: 0.86 }

export default function Marketing() {
  const [tab, setTab] = useTab<Tab>('marketing', 'automations')
  const ops = useOps()
  const account = useAccount((s) => s.account)
  const { customers, toast, go } = usePos()
  const [tpl, setTpl] = useState<Automation | null>(null)
  const [camp, setCamp] = useState(false)
  const [cName, setCName] = useState('Weekend special')
  const [seg, setSeg] = useState('Inactive')
  const [cText, setCText] = useState('Hi {name}, this weekend only: 20% off on all biryanis at BiteChez! Show this message.')
  const [card, setCard] = useState(false)
  const [g, setG] = useState({ kind: 'Gift card' as 'Gift card' | 'Wallet', holder: '', phone: '', initial: 1000 })
  const [redeem, setRedeem] = useState<{ id: string; amt: string; mode: 'redeem' | 'topup' } | null>(null)
  const [cp, setCp] = useState<Coupon | null>(null)
  const wa = ops.integrations.find((i) => i.id === 'whatsapp')!
  const queued = ops.messages.filter((m) => m.status === 'queued').length
  const recipients = customers.filter((c) => seg === 'All' || c.segment === seg)
  // Signed in to BiteChez cloud: automations, campaigns and reports run on the server.
  const cloud = !!account

  return (
    <Page toolbar={<Segmented id="mk-tab" value={tab} onChange={setTab} options={[
        { value: 'automations', label: <><Zap size={14} /> Automations</> },
        { value: 'outbox', label: 'Message outbox', ...(cloud ? {} : { count: ops.messages.length }) },
        { value: 'campaigns', label: <><Megaphone size={14} /> Campaigns</> },
        ...(cloud ? [{ value: 'reports' as Tab, label: <><BarChart3 size={14} /> Reports</> }] : []),
        { value: 'cards', label: <><Gift size={14} /> Gift cards & wallets</> },
        { value: 'coupons', label: <><Ticket size={14} /> Coupons</> }
      ]} />} title="Marketing" subtitle="WhatsApp automations, campaigns, gift cards, wallets and coupons.">
      {account && <WhatsAppConnect />}
      {!account && !wa.enabled && (
        <div className="mb-4 flex flex-col gap-2 rounded-2xl bg-saffron-50 p-3 text-sm text-saffron-600 ring-1 ring-saffron-100 sm:flex-row sm:items-center">
          <PlugZap size={18} className="shrink-0" />
          <span className="flex-1">WhatsApp isn't connected yet. Messages are prepared and kept in the outbox; they go out once you add the WhatsApp Cloud API number in Settings.</span>
          <Button size="sm" onClick={() => go('settings', 'integrations')}>Open settings</Button>
        </div>
      )}
      {!cloud && <div className="mb-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard index={0} label="Active automations" value={ops.automations.filter((a) => a.enabled).length} icon={<Zap size={20} />} />
        <StatCard index={1} label="Messages in outbox" value={queued} icon={<MessageCircle size={20} />} tone="blue" />
        <StatCard index={2} label="Gift card balance" value={ops.giftCards.reduce((a, x) => a + x.balance, 0)} format={(n) => inr(Math.round(n))} icon={<Gift size={20} />} tone="violet" />
        <StatCard index={3} label="Coupon uses" value={ops.coupons.reduce((a, x) => a + x.uses, 0)} icon={<Ticket size={20} />} tone="amber" />
      </div>}

      <AnimatePresence mode="wait">
        <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
          {cloud && tab === 'automations' && <WaFlows />}
          {cloud && tab === 'campaigns' && <WaCampaigns />}
          {cloud && tab === 'outbox' && <WaOutbox />}
          {cloud && tab === 'reports' && <WaReports />}
          {!cloud && tab === 'automations' && (
            <div className="grid gap-3 md:grid-cols-2">
              {ops.automations.map((a, i) => (
                <motion.div key={a.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }} className={cn('card p-4', !a.enabled && 'opacity-70')}>
                  <div className="flex items-start gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#e7f8ee] text-[#16a34a]"><MessageCircle size={19} /></span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 font-bold">{a.name}<Badge tone={a.type === 'Utility' ? 'blue' : 'violet'}>{a.type}</Badge></div>
                      <div className="text-xs text-ink-400">When: {a.trigger} · ~₹{RATE[a.type]}/msg</div>
                    </div>
                    <Toggle on={a.enabled} onChange={() => ops.toggleAutomation(a.id)} label={a.name} />
                  </div>
                  <div className="mt-3 rounded-xl rounded-tl-sm bg-[#dcf8c6] p-3 text-[13px] text-ink-800">{fillTemplate(a.template, { name: 'Aarav', bill: 'T1/26-27/000123', amount: 1240, table: 'T4', status: 'ready', item: 'Paneer', stock: '2 kg', min: '5 kg', orders: 48, time: '8:30 PM' })}</div>
                  <div className="mt-3 flex items-center justify-between text-xs"><span className="text-ink-400">{a.sent} prepared</span><Button size="sm" tone="ghost" onClick={() => setTpl(a)}><Pencil size={13} /> Edit message</Button></div>
                </motion.div>
              ))}
            </div>
          )}

          {!cloud && tab === 'outbox' && (
            <div className="card overflow-hidden">
              {ops.messages.length === 0 && <Empty icon={<MessageCircle size={26} />} title="No messages yet" body="Settle a bill for a known customer, or run a campaign, and the messages appear here." />}
              {ops.messages.slice(0, 80).map((m) => (
                <div key={m.id} className="flex items-start gap-3 border-t border-ink-50 px-4 py-3 text-[13px] first:border-0">
                  <span className={cn('mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg', m.status === 'scheduled' ? 'bg-brand-50 text-brand-600' : 'bg-[#e7f8ee] text-[#16a34a]')}>{m.status === 'scheduled' ? <Clock size={15} /> : <CheckCheck size={15} />}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{m.name}</span><span className="text-xs text-ink-400">{m.to}</span><Badge tone="gray">{m.automation}</Badge></div>
                    <div className="mt-0.5 text-ink-600">{m.text}</div>
                  </div>
                  <div className="text-right text-[11px] text-ink-400"><Badge tone={m.status === 'scheduled' ? 'blue' : 'amber'}>{m.status === 'scheduled' ? `at ${new Date(m.sendAt!).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}` : 'waiting for API'}</Badge><div className="mt-1">{ago(m.at)}</div></div>
                </div>
              ))}
            </div>
          )}

          {!cloud && tab === 'campaigns' && (
            <div className="grid gap-4 xl:grid-cols-[400px_1fr]">
              <div className="card h-fit space-y-3 p-4">
                <SectionTitle icon={<Megaphone size={18} />}>New campaign</SectionTitle>
                <Field label="Name"><input className={inputCls} value={cName} onChange={(e) => setCName(e.target.value)} /></Field>
                <Field label="Send to"><select className={inputCls} value={seg} onChange={(e) => setSeg(e.target.value)}>{['All', 'Loyal', 'Regular', 'New', 'Inactive'].map((s) => <option key={s}>{s}</option>)}</select></Field>
                <Field label="Message (use {name})"><textarea rows={4} className={cn(inputCls, 'h-auto py-2')} value={cText} onChange={(e) => setCText(e.target.value)} /></Field>
                <div className="rounded-xl bg-ink-50 p-3 text-xs text-ink-600">{recipients.length} recipients · Marketing rate ≈ <b>{inr(recipients.length * RATE.Marketing, 2)}</b> (Meta India pricing, before taxes)</div>
                <Button tone="primary" className="w-full" disabled={!recipients.length || !cText} onClick={() => {
                  for (const c of recipients) ops.queueMessage({ to: c.phone, name: c.name, automation: `Campaign: ${cName}`, text: fillTemplate(cText, { name: c.name.split(' ')[0] }) })
                  ops.addCampaign({ name: cName, segment: seg, template: cText, recipients: recipients.length })
                  usePos.getState().log('Campaign', `${cName} → ${recipients.length} ${seg} customers`)
                  toast({ title: 'Campaign queued', body: `${recipients.length} messages in the outbox`, tone: 'success' })
                  setCamp(!camp)
                }}><Send size={16} /> Queue campaign</Button>
              </div>
              <div className="space-y-2">
                {ops.campaigns.length === 0 && <div className="card"><Empty icon={<Megaphone size={26} />} title="No campaigns yet" body="Win back inactive guests or announce a new dish." /></div>}
                {ops.campaigns.map((c) => (
                  <motion.div key={c.id} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card p-4">
                    <div className="flex items-center justify-between"><div className="font-bold">{c.name}</div><Badge tone="amber">{c.status}</Badge></div>
                    <div className="text-xs text-ink-400">{c.segment} · {c.recipients} recipients · {ago(c.at)}</div>
                    <div className="mt-2 text-[13px] text-ink-600">{c.template}</div>
                  </motion.div>
                ))}
              </div>
            </div>
          )}

          {tab === 'cards' && (
            <>
              <div className="mb-3 flex justify-end"><Button tone="primary" onClick={() => setCard(true)}><Plus size={16} /> Issue card</Button></div>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {ops.giftCards.map((x, i) => (
                  <motion.div key={x.id} initial={{ opacity: 0, rotateX: -20 }} animate={{ opacity: 1, rotateX: 0 }} transition={{ delay: i * 0.05 }} className={cn('relative overflow-hidden rounded-3xl p-5 text-white shadow-(--shadow-lift)', x.kind === 'Wallet' ? 'bg-gradient-to-br from-ink-800 to-ink-900' : 'bg-gradient-to-br from-brand-500 to-brand-800')}>
                    <div className="absolute -top-10 -right-10 size-36 rounded-full bg-white/10" />
                    <div className="flex items-center justify-between"><span className="text-sm font-extrabold">BiteChez</span><span className="flex items-center gap-1 text-xs opacity-80">{x.kind === 'Wallet' ? <Wallet size={13} /> : <Gift size={13} />}{x.kind}</span></div>
                    <div className="mt-6 text-3xl font-extrabold tabular">{inr(x.balance)}</div>
                    <div className="text-xs opacity-70">of {inr(x.initial)} · expires {x.expires}</div>
                    <div className="mt-4 flex items-end justify-between">
                      <div><div className="text-sm font-semibold">{x.holder}</div><div className="font-mono text-xs opacity-80">{x.code}</div></div>
                      <div className="flex gap-1.5">
                        <button onClick={() => setRedeem({ id: x.id, amt: '', mode: 'redeem' })} className="rounded-lg bg-white/20 px-2.5 py-1 text-xs font-bold hover:bg-white/30">Redeem</button>
                        <button onClick={() => setRedeem({ id: x.id, amt: '', mode: 'topup' })} className="rounded-lg bg-white/20 px-2.5 py-1 text-xs font-bold hover:bg-white/30">Top up</button>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </div>
            </>
          )}

          {tab === 'coupons' && (
            <>
              <div className="mb-3 flex flex-wrap items-center gap-2"><p className="mr-auto text-xs text-ink-500">Active coupons show in the POS under Offer, on every counter. Each paid bill with one counts as a use.</p><Button tone="primary" onClick={() => setCp({ id: `cp_${Date.now()}`, code: '', kind: 'percent', value: 10, minBill: 0, validTill: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10), uses: 0, active: true })}><Plus size={16} /> Coupon</Button></div>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {ops.coupons.map((c, i) => (
                  <motion.div key={c.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }} className={cn('card relative overflow-hidden p-4', !c.active && 'opacity-60')}>
                    <div className="absolute top-1/2 -left-3 size-6 -translate-y-1/2 rounded-full bg-ink-50" /><div className="absolute top-1/2 -right-3 size-6 -translate-y-1/2 rounded-full bg-ink-50" />
                    <div className="flex items-center justify-between"><span className="rounded-lg border-2 border-dashed border-saffron-400 px-2 py-0.5 font-mono text-sm font-extrabold text-saffron-600">{c.code}</span><Toggle on={c.active} onChange={(v) => ops.upsertCoupon({ ...c, active: v })} label={c.code} /></div>
                    <div className="mt-3 text-2xl font-extrabold">{c.kind === 'percent' ? `${c.value}% off` : `${inr(c.value)} off`}</div>
                    <div className="text-xs text-ink-400">{c.minBill ? `On bills over ${inr(c.minBill)}` : 'No minimum'}{c.kind === 'percent' && c.maxOff ? ` · up to ${inr(c.maxOff)}` : ''}{c.happyHour ? ` · ${c.happyHour}` : ''}{c.maxUses ? ` · ${Math.max(0, c.maxUses - c.uses)} uses left` : ''}</div>
                    {c.note && <div className="mt-1 truncate text-xs font-semibold text-ink-600">{c.note}</div>}
                    {(() => { const chk = couponCheck(c, Math.max(c.minBill, 1)); return c.active && !chk.ok ? <div className="mt-1 text-xs font-semibold text-rose-500">{chk.why}</div> : null })()}
                    <div className="mt-3 flex justify-between border-t border-dashed border-ink-200 pt-2 text-xs"><span className="text-ink-400">Valid till {c.validTill}</span><button onClick={() => setCp(c)} className="font-semibold text-brand-600">Edit · {c.uses} uses</button></div>
                  </motion.div>
                ))}
              </div>
            </>
          )}
        </motion.div>
      </AnimatePresence>

      <Modal open={!!tpl} onClose={() => setTpl(null)} title={`Edit: ${tpl?.name ?? ''}`}>
        {tpl && (
          <>
            <textarea rows={4} className={cn(inputCls, 'h-auto py-2')} value={tpl.template} onChange={(e) => setTpl({ ...tpl, template: e.target.value })} />
            <p className="mt-1 text-xs text-ink-400">Placeholders: {'{name} {bill} {amount} {table} {status} {item} {stock} {min}'}</p>
            <Button tone="primary" className="mt-3 w-full" onClick={() => (ops.setTemplate(tpl.id, tpl.template), setTpl(null))}>Save</Button>
          </>
        )}
      </Modal>
      <Modal open={card} onClose={() => setCard(false)} title="Issue gift card / wallet">
        <div className="space-y-3">
          <Segmented id="gk" value={g.kind} onChange={(kind) => setG({ ...g, kind })} options={[{ value: 'Gift card', label: 'Gift card' }, { value: 'Wallet', label: 'Prepaid wallet' }]} />
          <Field label="Holder name"><input className={inputCls} value={g.holder} onChange={(e) => setG({ ...g, holder: e.target.value })} /></Field>
          <Field label="Phone"><input className={inputCls} value={g.phone} onChange={(e) => setG({ ...g, phone: e.target.value })} /></Field>
          <Field label="Amount ₹"><input className={inputCls} inputMode="numeric" value={g.initial} onChange={(e) => setG({ ...g, initial: Number(e.target.value.replace(/\D/g, '')) })} /></Field>
          <Button tone="primary" className="w-full" disabled={!g.holder || !g.initial} onClick={() => { ops.issueCard({ ...g, expires: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10) }); usePos.getState().log('Gift card issued', `${g.kind} ${inr(g.initial)} to ${g.holder}`); setCard(false); toast({ title: `${g.kind} issued`, body: inr(g.initial), tone: 'success' }) }}>Issue</Button>
        </div>
      </Modal>
      <Modal open={!!redeem} onClose={() => setRedeem(null)} title={redeem?.mode === 'topup' ? 'Top up' : 'Redeem'}>
        {redeem && (
          <>
            <input autoFocus className={cn(inputCls, 'h-12 text-lg font-bold')} inputMode="numeric" placeholder="Amount ₹" value={redeem.amt} onChange={(e) => setRedeem({ ...redeem, amt: e.target.value.replace(/\D/g, '') })} />
            <Button tone="primary" className="mt-3 w-full" disabled={!Number(redeem.amt)} onClick={() => {
              const amt = Number(redeem.amt)
              if (redeem.mode === 'topup') ops.topUpCard(redeem.id, amt)
              else if (!ops.redeemCard(redeem.id, amt)) return toast({ title: 'Not enough balance', tone: 'warn' })
              usePos.getState().log(redeem.mode === 'topup' ? 'Card top-up' : 'Card redeemed', `${ops.giftCards.find((x) => x.id === redeem.id)?.code} · ${inr(amt)}`)
              toast({ title: redeem.mode === 'topup' ? 'Balance added' : 'Redeemed', body: inr(amt), tone: 'success' })
              setRedeem(null)
            }}>Confirm</Button>
          </>
        )}
      </Modal>
      <Modal open={!!cp} onClose={() => setCp(null)} title={cp?.code || 'New coupon'}>
        {cp && (
          <div className="space-y-3">
            <Field label="Code"><input className={cn(inputCls, 'font-mono uppercase')} value={cp.code} onChange={(e) => setCp({ ...cp, code: e.target.value.toUpperCase().replace(/\s/g, '') })} /></Field>
            <Segmented id="cpk" value={cp.kind} onChange={(kind) => setCp({ ...cp, kind })} options={[{ value: 'percent', label: '% off' }, { value: 'flat', label: '₹ off' }]} />
            <div className="grid grid-cols-2 gap-2">
              <Field label="Value"><input className={inputCls} inputMode="numeric" value={cp.value} onChange={(e) => setCp({ ...cp, value: Number(e.target.value.replace(/\D/g, '')) })} /></Field>
              <Field label="Min bill ₹"><input className={inputCls} inputMode="numeric" value={cp.minBill} onChange={(e) => setCp({ ...cp, minBill: Number(e.target.value.replace(/\D/g, '')) })} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {cp.kind === 'percent' ? (
                <Field label="Max off ₹ (optional)"><input className={inputCls} inputMode="numeric" placeholder="No cap" value={cp.maxOff ?? ''} onChange={(e) => setCp({ ...cp, maxOff: Number(e.target.value.replace(/\D/g, '')) || undefined })} /></Field>
              ) : <div />}
              <Field label="Use limit (optional)"><input className={inputCls} inputMode="numeric" placeholder="Unlimited" value={cp.maxUses ?? ''} onChange={(e) => setCp({ ...cp, maxUses: Number(e.target.value.replace(/\D/g, '')) || undefined })} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Starts (optional)"><input type="date" className={inputCls} value={cp.validFrom ?? ''} onChange={(e) => setCp({ ...cp, validFrom: e.target.value || undefined })} /></Field>
              <Field label="Valid till"><input type="date" className={inputCls} value={cp.validTill} onChange={(e) => setCp({ ...cp, validTill: e.target.value })} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Happy hour from"><input type="time" className={inputCls} value={cp.happyHour?.split('-')[0] ?? ''} onChange={(e) => { const to = cp.happyHour?.split('-')[1] ?? ''; setCp({ ...cp, happyHour: e.target.value ? `${e.target.value}-${to || '23:59'}` : undefined }) }} /></Field>
              <Field label="to"><input type="time" className={inputCls} disabled={!cp.happyHour} value={cp.happyHour?.split('-')[1] ?? ''} onChange={(e) => setCp({ ...cp, happyHour: `${cp.happyHour?.split('-')[0] ?? '00:00'}-${e.target.value || '23:59'}` })} /></Field>
            </div>
            <Field label="Note for the cashier (optional)"><input className={inputCls} placeholder="Weekday lunch offer" value={cp.note ?? ''} onChange={(e) => setCp({ ...cp, note: e.target.value.slice(0, 60) || undefined })} /></Field>
            {ops.coupons.some((x) => x.id !== cp.id && x.code === cp.code) && <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-600">Another coupon already uses {cp.code}.</div>}
            <div className="flex gap-2">
              {ops.coupons.some((x) => x.id === cp.id) && <Button onClick={() => (ops.removeCoupon(cp.id), setCp(null), toast({ title: `${cp.code} deleted`, tone: 'info' }))} aria-label="Delete coupon"><Trash2 size={15} /></Button>}
              <Button tone="primary" className="flex-1" disabled={cp.code.length < 3 || !cp.value || (cp.kind === 'percent' && cp.value > 100) || ops.coupons.some((x) => x.id !== cp.id && x.code === cp.code)} onClick={() => (ops.upsertCoupon(cp), setCp(null), toast({ title: 'Coupon saved', body: 'It shows in the POS under Offer', tone: 'success' }))}>Save</Button>
            </div>
          </div>
        )}
      </Modal>
    </Page>
  )
}
