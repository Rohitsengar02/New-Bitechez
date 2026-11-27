import { useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Store, SlidersHorizontal, Plug, Database, Save, Download, Upload, RotateCcw, ShieldCheck, Lock, CheckCircle2, Monitor, Crown, UserRound } from 'lucide-react'
import { usePos } from '@/store/pos'
import { useOps, type OutletSettings, type Integration } from '@/store/ops'
import { Page, Segmented, Button, Field, Toggle, inputCls, Badge, Modal, SectionTitle } from '@/components/ui'
import { cn } from '@/lib/format'
import { useTab } from '@/lib/useTab'
import { isDesktop, bridge } from '@/lib/platform'
import { DeviceSettings } from '@/components/DeviceSettings'
import { Subscription } from '@/components/Cloud'
import { AccountPanel } from '@/components/AccountPanel'

type Tab = 'outlet' | 'plan' | 'prefs' | 'integrations' | 'data' | 'device' | 'account'

function Row({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 py-3">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold">{title}</div>
        {desc && <div className="text-xs text-ink-400">{desc}</div>}
      </div>
      {children}
    </div>
  )
}

export default function Settings() {
  const [tab, setTab] = useTab<Tab>('settings', 'outlet')
  const ops = useOps()
  const pos = usePos()
  const [o, setO] = useState<OutletSettings>(ops.outlet)
  const [int, setInt] = useState<Integration | null>(null)
  const [cfg, setCfg] = useState('')
  const [reset, setReset] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const dirty = JSON.stringify(o) !== JSON.stringify(ops.outlet)

  const saveOutlet = async () => {
    const ok = await pos.requestApproval('settings', 'Change outlet and bill settings')
    if (!ok) return
    const changed = (Object.keys(o) as (keyof OutletSettings)[]).filter((k) => o[k] !== ops.outlet[k])
    ops.setOutlet(o)
    pos.log('Outlet settings changed', changed.join(', '), ok)
    pos.toast({ title: 'Settings saved', body: `${changed.length} change${changed.length === 1 ? '' : 's'}, approved by ${ok}`, tone: 'success' })
  }

  const exportData = () => {
    const pick = <T extends object>(st: T) => Object.fromEntries(Object.entries(st).filter(([, v]) => typeof v !== 'function'))
    const { toasts: _t, approval: _a, printJob: _p, ...posData } = pick(usePos.getState()) as Record<string, unknown>
    const blob = new Blob([JSON.stringify({ app: 'BiteChez', version: 1, exportedAt: new Date().toISOString(), pos: posData, ops: pick(useOps.getState()) }, null, 1)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `bitechez-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(a.href)
    pos.log('Data exported', a.download)
    pos.toast({ title: 'Backup downloaded', body: a.download, tone: 'success' })
  }

  const importData = async (f: File) => {
    try {
      const d = JSON.parse(await f.text())
      if (d.app !== 'BiteChez' || !d.pos || !d.ops) throw new Error('Not a BiteChez backup')
      const ok = await pos.requestApproval('settings', `Restore backup from ${d.exportedAt?.slice(0, 10) ?? 'file'}`)
      if (!ok) return
      usePos.setState(d.pos)
      ops.importData(d.ops)
      pos.log('Backup restored', f.name, ok)
      pos.toast({ title: 'Backup restored', body: f.name, tone: 'success' })
    } catch (e) {
      pos.toast({ title: "Couldn't restore", body: (e as Error).message, tone: 'warn' })
    }
  }

  const doReset = async () => {
    const ok = await pos.requestApproval('settings', 'Reset this terminal to demo data')
    if (!ok) return
    pos.log('Terminal reset', 'Demo data restored', ok)
    localStorage.removeItem('bitechez-pos'), localStorage.removeItem('bitechez-ops')
    await bridge?.db.del('bitechez-pos'), await bridge?.db.del('bitechez-ops')
    location.reload()
  }

  const saveInt = () => {
    if (!int) return
    const on = cfg.trim().length > 0
    ops.setIntegration(int.id, { config: cfg.trim() || undefined, enabled: on })
    pos.log(on ? 'Integration configured' : 'Integration removed', int.name)
    pos.toast({ title: on ? `${int.name} saved` : `${int.name} turned off`, body: on ? 'It goes live when this terminal is online.' : undefined, tone: on ? 'success' : 'info' })
    setInt(null)
  }

  const set = <K extends keyof OutletSettings>(k: K, v: OutletSettings[K]) => setO({ ...o, [k]: v })

  return (
    <Page toolbar={<Segmented id="set-tab" value={tab} onChange={setTab} options={[
        { value: 'outlet', label: <><Store size={14} /> Outlet & bill</> },
        { value: 'plan', label: <><Crown size={14} /> Plan & billing</> },
        { value: 'prefs', label: <><SlidersHorizontal size={14} /> Preferences</> },
        { value: 'integrations', label: <><Plug size={14} /> Integrations</>, count: ops.integrations.filter((i) => i.enabled).length || undefined },
        { value: 'data', label: <><Database size={14} /> Data</> },
        { value: 'device', label: <><Monitor size={14} /> {isDesktop ? 'This PC' : 'Desktop app'}</> },
        { value: 'account', label: <><UserRound size={14} /> Account</> }
      ]} />} title="Settings" subtitle="Outlet details, bill format, preferences, integrations and the local database.">

      <AnimatePresence mode="wait">
        <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
          {tab === 'account' && <AccountPanel />}
          {tab === 'outlet' && (
            <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
              <div className="card p-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Outlet name"><input value={o.name} onChange={(e) => set('name', e.target.value)} className={inputCls} /></Field>
                  <Field label="Phone"><input value={o.phone} onChange={(e) => set('phone', e.target.value)} className={inputCls} /></Field>
                  <div className="sm:col-span-2"><Field label="Address"><input value={o.address} onChange={(e) => set('address', e.target.value)} className={inputCls} /></Field></div>
                  <Field label="GSTIN"><input value={o.gstin} onChange={(e) => set('gstin', e.target.value.toUpperCase())} maxLength={15} className={cn(inputCls, 'font-mono')} /></Field>
                  <Field label="FSSAI licence"><input value={o.fssai} onChange={(e) => set('fssai', e.target.value.replace(/\D/g, ''))} maxLength={14} className={cn(inputCls, 'font-mono')} /></Field>
                  <Field label="GST rate (%)">
                    <select value={o.gstRate} onChange={(e) => set('gstRate', Number(e.target.value))} className={inputCls}>
                      {[0, 5, 12, 18].map((r) => <option key={r} value={r}>{r}%</option>)}
                    </select>
                  </Field>
                  <Field label="Service charge (%)"><input inputMode="numeric" value={o.serviceCharge} onChange={(e) => set('serviceCharge', Math.min(20, Number(e.target.value.replace(/\D/g, '')) || 0))} className={inputCls} /></Field>
                  <div className="sm:col-span-2"><Field label="Bill footer"><input value={o.billFooter} onChange={(e) => set('billFooter', e.target.value)} className={inputCls} /></Field></div>
                  <div className="sm:col-span-2"><Field label="Google review link" hint="Google Business Profile › Ask for reviews › copy link. Shown to guests on the QR app."><input value={o.googleReviewUrl ?? ''} onChange={(e) => set('googleReviewUrl', e.target.value.trim())} placeholder="https://g.page/r/…/review" className={inputCls} /></Field></div>
                </div>
                <div className="mt-2 divide-y divide-ink-100">
                  <Row title="Round off bill total" desc="To the nearest rupee"><Toggle on={o.roundOff} onChange={(v) => set('roundOff', v)} label="Round off" /></Row>
                  <Row title="Print KOT automatically" desc="When an order is sent to the kitchen"><Toggle on={o.autoPrintKot} onChange={(v) => set('autoPrintKot', v)} label="Auto KOT" /></Row>
                  <Row title="Auto-accept delivery app orders" desc="Swiggy, Zomato and ONDC go to the kitchen without the Accept popup. Website orders: More tools › Website › Ordering"><Toggle on={o.autoAcceptOnline} onChange={(v) => set('autoAcceptOnline', v)} label="Auto accept" /></Row>
                  <Row title="Accept QR orders first" desc="A popup with Accept and Reject rings until someone decides; then the KOT goes to the kitchen"><Toggle on={o.confirmQr !== false} onChange={(v) => set('confirmQr', v)} label="Confirm QR orders" /></Row>
                  <Row title="Table QR ordering" desc="Guests order from their phone"><Toggle on={o.qrOrdering} onChange={(v) => set('qrOrdering', v)} label="QR ordering" /></Row>
                </div>
                <div className="mt-3 flex items-center justify-end gap-2">
                  {dirty && <Button tone="ghost" onClick={() => setO(ops.outlet)}>Discard</Button>}
                  <Button tone="primary" disabled={!dirty} onClick={saveOutlet}><Save size={15} /> Save changes</Button>
                </div>
              </div>
              <div>
                <div className="mb-2 text-xs font-bold text-ink-400">BILL PREVIEW</div>
                <motion.div layout className="rounded-2xl bg-white p-5 font-mono text-[11.5px] leading-relaxed text-ink-800 shadow-(--shadow-card) ring-1 ring-ink-100">
                  <div className="text-center">
                    <div className="text-base font-extrabold">{o.name || 'Outlet name'}</div>
                    <div>{o.address}</div>
                    <div>Ph {o.phone}</div>
                    <div>GSTIN {o.gstin}</div>
                    <div>FSSAI {o.fssai}</div>
                  </div>
                  <div className="my-2 border-t border-dashed border-ink-300" />
                  <div className="flex justify-between"><span>2× Paneer Tikka</span><span>560.00</span></div>
                  <div className="flex justify-between"><span>1× Butter Naan</span><span>60.00</span></div>
                  <div className="my-2 border-t border-dashed border-ink-300" />
                  {(() => {
                    const sub = 620, sc = (sub * o.serviceCharge) / 100, g = ((sub + sc) * o.gstRate) / 100, raw = sub + sc + g, tot = o.roundOff ? Math.round(raw) : raw
                    return (
                      <>
                        <div className="flex justify-between"><span>Subtotal</span><span>{sub.toFixed(2)}</span></div>
                        {o.serviceCharge > 0 && <div className="flex justify-between"><span>Service {o.serviceCharge}%</span><span>{sc.toFixed(2)}</span></div>}
                        <div className="flex justify-between"><span>CGST {o.gstRate / 2}%</span><span>{(g / 2).toFixed(2)}</span></div>
                        <div className="flex justify-between"><span>SGST {o.gstRate / 2}%</span><span>{(g / 2).toFixed(2)}</span></div>
                        {o.roundOff && <div className="flex justify-between"><span>Round off</span><span>{(tot - raw).toFixed(2)}</span></div>}
                        <div className="mt-1 flex justify-between text-sm font-extrabold"><span>TOTAL</span><span>₹{tot.toFixed(2)}</span></div>
                      </>
                    )
                  })()}
                  <div className="my-2 border-t border-dashed border-ink-300" />
                  <div className="text-center">{o.billFooter}</div>
                </motion.div>
              </div>
            </div>
          )}

          {tab === 'prefs' && (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="card divide-y divide-ink-100 px-4">
                <Row title="Sounds" desc="New order chime and KOT ready bell"><Toggle on={ops.prefs.sound} onChange={(v) => ops.setPrefs({ sound: v })} label="Sounds" /></Row>
                <Row title="Compact billing tiles" desc="Fit more menu items on screen"><Toggle on={ops.prefs.compact} onChange={(v) => ops.setPrefs({ compact: v })} label="Compact" /></Row>
                <Row title="Reduce motion" desc="Fewer animations on slow PCs"><Toggle on={ops.prefs.reduceMotion} onChange={(v) => ops.setPrefs({ reduceMotion: v })} label="Reduce motion" /></Row>
                <Row title="Language">
                  <Segmented id="lang" size="sm" value={ops.prefs.language} onChange={(v) => ops.setPrefs({ language: v })} options={[{ value: 'English', label: 'English' }, { value: 'हिन्दी', label: 'हिन्दी' }]} />
                </Row>
                <Row title="Auto-lock after" desc="Asks for the staff PIN again">
                  <select value={ops.prefs.autoLockMins} onChange={(e) => ops.setPrefs({ autoLockMins: Number(e.target.value) })} className={cn(inputCls, 'w-28')}>
                    {[1, 2, 5, 10, 30, 0].map((m) => <option key={m} value={m}>{m ? `${m} min` : 'Never'}</option>)}
                  </select>
                </Row>
              </div>
              <div className="card p-4">
                <SectionTitle icon={<Monitor size={16} />}>This terminal</SectionTitle>
                <Field label="Terminal ID (used in bill numbers)">
                  <div className="flex gap-2">
                    {['T1', 'T2', 'T3', 'T4'].map((t) => (
                      <button key={t} onClick={() => pos.setTerminal(t)} className={cn('h-10 flex-1 rounded-xl text-sm font-bold ring-1 transition', pos.terminalId === t ? 'bg-brand-500 text-white ring-brand-500' : 'bg-white ring-ink-200 hover:bg-ink-50')}>{t}</button>
                    ))}
                  </div>
                </Field>
                <p className="mt-3 text-xs text-ink-500">Each counter gets its own ID so two counters billing offline never produce the same bill number. Next bill: <span className="font-mono font-bold">{pos.terminalId}/…/{String(pos.billSeq + 1).padStart(6, '0')}</span></p>
              </div>
            </div>
          )}

          {tab === 'integrations' && (
            <>
              <p className="mb-3 text-sm text-ink-500">Add the keys from each provider to switch an integration on. Nothing connects until the keys are filled in and this terminal is online; until then orders and messages wait in the outbox.</p>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {ops.integrations.map((x, i) => (
                  <motion.div key={x.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }} className="card flex flex-col gap-3 p-4">
                    <div className="flex items-center gap-3">
                      <span className="grid size-10 place-items-center rounded-xl bg-brand-900 text-sm font-extrabold text-brand-200">{x.name[0]}</span>
                      <div className="min-w-0 flex-1">
                        <div className="font-bold">{x.name}</div>
                        <div className="truncate text-xs text-ink-400">{x.desc}</div>
                      </div>
                      {x.enabled ? <Badge tone="green" dot>Keys saved</Badge> : <Badge tone="gray">Not connected</Badge>}
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-ink-50 px-3 py-2 text-xs">
                      <span className="text-ink-500">Needs: <span className="font-semibold text-ink-700">{x.needs}</span></span>
                      <Button size="sm" tone={x.enabled ? 'secondary' : 'soft'} onClick={() => (['swiggy', 'zomato', 'ondc'].includes(x.id) ? usePos.getState().go('channels') : (setInt(x), setCfg(x.config ?? '')))}>{x.enabled ? 'Edit' : 'Set up'}</Button>
                    </div>
                  </motion.div>
                ))}
              </div>
            </>
          )}

          {tab === 'device' && <DeviceSettings />}
          {tab === 'plan' && <Subscription />}

          {tab === 'data' && (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="card p-4">
                <SectionTitle icon={<ShieldCheck size={16} />}>Local database</SectionTitle>
                <div className="space-y-2 text-sm">
                  <div className="flex items-center gap-2"><CheckCircle2 size={16} className="text-brand-500" /> Orders, bills, KOTs, menu, tables, customers</div>
                  <div className="flex items-center gap-2"><CheckCircle2 size={16} className="text-brand-500" /> Stock, recipes, suppliers, purchase orders</div>
                  <div className="flex items-center gap-2"><CheckCircle2 size={16} className="text-brand-500" /> Attendance, cash drawer, settings, campaigns, gift cards</div>
                  <div className="flex items-center gap-2"><CheckCircle2 size={16} className="text-brand-500" /> Tamper-evident audit log</div>
                </div>
                <div className={cn('mt-4 flex items-start gap-2 rounded-xl p-3 text-xs', isDesktop ? 'bg-brand-50 text-brand-700' : 'bg-saffron-50 text-saffron-600')}>
                  <Lock size={15} className="mt-0.5 shrink-0" />
                  {isDesktop
                    ? 'Stored in an encrypted SQLite file on this PC. The key is locked to your Windows account.'
                    : "You're on the web version. Data is kept in this browser only and is not encrypted, so don't enter real API keys here."}
                </div>
                <div className="mt-3 text-xs text-ink-500">Changes waiting to sync: <span className="font-bold text-ink-800">{pos.syncPending}</span></div>
              </div>
              <div className="card p-4">
                <SectionTitle icon={<Database size={16} />}>Backup & restore</SectionTitle>
                <div className="flex flex-col gap-2">
                  <Button onClick={exportData}><Download size={15} /> Download backup (.json)</Button>
                  <Button onClick={() => file.current?.click()}><Upload size={15} /> Restore from backup</Button>
                  <Button tone="danger" onClick={() => setReset(true)}><RotateCcw size={15} /> Reset to demo data</Button>
                </div>
                <input ref={file} type="file" accept="application/json,.json" className="hidden" onChange={(e) => (e.target.files?.[0] && importData(e.target.files[0]), (e.target.value = ''))} />
              </div>
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      <Modal open={!!int} onClose={() => setInt(null)} title={int ? `Set up ${int.name}` : ''} footer={<Button tone="primary" className="w-full" onClick={saveInt}>{cfg.trim() ? 'Save keys' : 'Turn off'}</Button>}>
        {int && (
          <div className="space-y-3">
            <p className="text-sm text-ink-600">{int.desc}.</p>
            <Field label={int.needs}><input autoFocus value={cfg} onChange={(e) => setCfg(e.target.value)} className={cn(inputCls, 'font-mono')} placeholder="Paste from the provider dashboard" /></Field>
            <p className="text-xs text-ink-400">Leave it empty and save to switch this integration off.</p>
          </div>
        )}
      </Modal>

      <Modal open={reset} onClose={() => setReset(false)} title="Reset this terminal?" footer={<div className="flex gap-2"><Button className="flex-1" onClick={() => setReset(false)}>Keep my data</Button><Button tone="danger" className="flex-1" onClick={doReset}>Reset</Button></div>}>
        <p className="text-sm text-ink-600">All orders, stock and settings on this terminal are replaced with the demo data. Download a backup first if you want to keep them.</p>
      </Modal>
    </Page>
  )
}
