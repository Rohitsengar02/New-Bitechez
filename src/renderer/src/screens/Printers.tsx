import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Printer as PrinterIcon, Wifi, Usb, Bluetooth, CheckCircle2, AlertTriangle, Radar, FileText, Plus, Trash2, Monitor, Globe, Loader2,
  Settings2, RefreshCw, Receipt, ChefHat, Banknote, Info, Search
} from 'lucide-react'
import { usePos } from '@/store/pos'
import { Page, StatCard, Badge, Button, Toggle, Modal, Field, inputCls } from '@/components/ui'
import { cn } from '@/lib/format'
import { bridge, isDesktop, type DevicePick } from '@/lib/platform'
import { usePrinters, newPrinter, support, testPrint, openDrawer, pickBluetooth, pickUsb, type PrinterCfg, type PrinterKind } from '@/lib/printing'
import { previewLines, billBytes } from '@/lib/escpos'
import { useOps } from '@/store/ops'

const STATIONS = ['Main', 'Tandoor', 'Bar', 'Dessert']
const kindMeta: Record<PrinterKind, { label: string; icon: typeof Wifi; desc: string }> = {
  lan: { label: 'Wi-Fi / LAN', icon: Wifi, desc: 'Network printer on port 9100' },
  bluetooth: { label: 'Bluetooth', icon: Bluetooth, desc: 'Portable and Bluetooth printers' },
  usb: { label: 'USB', icon: Usb, desc: 'Cable printer, no driver needed' },
  system: { label: 'Installed', icon: Monitor, desc: 'Printers added in Windows or macOS' },
  browser: { label: 'Print dialog', icon: Globe, desc: 'Any printer, through the browser' }
}

type Found = { key: string; kind: PrinterKind; name: string; detail: string; data: Partial<PrinterCfg> }

export default function Printers() {
  const printers = usePrinters((s) => s.printers)
  const [scanning, setScanning] = useState(false)
  const [found, setFound] = useState<Found[]>([])
  const [scanNote, setScanNote] = useState('')
  const [edit, setEdit] = useState<PrinterCfg | null>(null)
  const [manual, setManual] = useState(false)
  const [picker, setPicker] = useState<DevicePick | null>(null)
  const toast = usePos((s) => s.toast)

  // The desktop app's own chooser for Bluetooth and USB devices.
  useEffect(() => bridge?.printers?.onDevices((d) => setPicker(d)), [])

  const known = useMemo(() => new Set(printers.map((p) => p.host ?? p.deviceName ?? p.deviceId ?? '')), [printers])

  const scan = async () => {
    setScanning(true)
    setFound([])
    setScanNote('')
    const list: Found[] = []
    try {
      if (bridge?.printers) {
        const [lan, sys] = await Promise.all([bridge.printers.scan(), bridge.printers.system()])
        for (const f of lan.found) list.push({ key: 'lan' + f.host, kind: 'lan', name: `Network printer ${f.host.split('.').pop()}`, detail: `${f.host}:${f.port}`, data: { host: f.host, port: f.port } })
        for (const s of sys) list.push({ key: 'sys' + s.name, kind: 'system', name: s.displayName, detail: s.isDefault ? 'Installed · default' : 'Installed', data: { deviceName: s.name } })
        setScanNote(`Checked ${lan.subnets.map((s) => s + '.x').join(', ') || 'no network'} and printers installed on this computer.`)
      } else {
        setScanNote('Browsers cannot search the network. Use Bluetooth or USB below, or the BiteChez desktop app for Wi-Fi and LAN printers.')
      }
    } catch (e) {
      setScanNote(e instanceof Error ? e.message : 'Scan failed')
    }
    setFound(list)
    setScanning(false)
  }

  const addFound = (f: Found) => {
    const p = newPrinter({ name: f.name, kind: f.kind, ...f.data })
    usePrinters.getState().add(p)
    setEdit(p)
  }

  const addBluetooth = async () => {
    try {
      const d = await pickBluetooth()
      const p = newPrinter({ name: d.name, kind: 'bluetooth', deviceId: d.id, paper: 58, status: 'ready' })
      usePrinters.getState().add(p)
      setEdit(p)
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e)
      if (!/cancel/i.test(m)) toast({ title: 'Bluetooth printer not added', body: m, tone: 'warn' })
    }
  }
  const addUsb = async () => {
    try {
      const d = await pickUsb()
      const p = newPrinter({ name: d.name, kind: 'usb', usb: d.usb })
      usePrinters.getState().add(p)
      setEdit(p)
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e)
      if (!/no device selected|cancel/i.test(m)) toast({ title: 'USB printer not added', body: m, tone: 'warn' })
    }
  }

  const ready = printers.filter((p) => p.status === 'ready').length
  const errors = printers.filter((p) => p.status === 'error').length
  const printedToday = printers.reduce((s, p) => s + (p.day === new Date().toISOString().slice(0, 10) ? p.printed : 0), 0)

  return (
    <Page
      title="Printers"
      actions={
        <>
          <Button onClick={() => setManual(true)}><Plus size={16} /> Add by IP</Button>
          <Button tone="primary" onClick={scan} disabled={scanning}>
            <motion.span animate={scanning ? { rotate: 360 } : { rotate: 0 }} transition={scanning ? { duration: 1, repeat: Infinity, ease: 'linear' } : { duration: 0 }}><Radar size={16} /></motion.span>
            {scanning ? 'Scanning…' : 'Scan for printers'}
          </Button>
        </>
      }
    >
      <div className="mb-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard index={0} label="Printers" value={printers.length} icon={<PrinterIcon size={20} />} tone="gray" />
        <StatCard index={1} label="Ready" value={ready} icon={<CheckCircle2 size={20} />} />
        <StatCard index={2} label="Need attention" value={errors} icon={<AlertTriangle size={20} />} tone={errors ? 'red' : 'gray'} />
        <StatCard index={3} label="Printed today" value={printedToday} icon={<FileText size={20} />} tone="blue" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          <AnimatePresence>
            {(scanning || found.length > 0 || scanNote) && (
              <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="card p-4">
                <div className="mb-2 flex items-center gap-2 font-bold"><Search size={16} className="text-brand-600" /> Found nearby</div>
                {scanning && (
                  <div className="flex items-center gap-3 rounded-xl bg-brand-50/60 p-3 text-sm text-brand-800">
                    <Loader2 size={16} className="animate-spin" /> Looking for printers on your Wi-Fi, LAN and this computer. This takes about 10 seconds.
                  </div>
                )}
                {!scanning && found.length === 0 && scanNote && <p className="text-sm text-ink-500">No new printers found. {scanNote}</p>}
                <div className="grid gap-2 sm:grid-cols-2">
                  {found.map((f, i) => {
                    const M = kindMeta[f.kind]
                    const added = known.has(f.data.host ?? f.data.deviceName ?? '')
                    return (
                      <motion.div key={f.key} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }} className="flex items-center gap-3 rounded-xl p-3 ring-1 ring-ink-100">
                        <span className="grid size-9 place-items-center rounded-lg bg-ink-50 text-ink-600"><M.icon size={17} /></span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-bold">{f.name}</div>
                          <div className="truncate text-xs text-ink-400">{f.detail}</div>
                        </div>
                        {added ? <Badge tone="green">Added</Badge> : <Button size="sm" tone="primary" onClick={() => addFound(f)}>Add</Button>}
                      </motion.div>
                    )
                  })}
                </div>
                {!scanning && found.length > 0 && scanNote && <p className="mt-2 text-xs text-ink-400">{scanNote}</p>}
              </motion.div>
            )}
          </AnimatePresence>

          {printers.length === 0 ? (
            <div className="card grid place-items-center gap-3 p-10 text-center">
              <span className="grid size-14 place-items-center rounded-2xl bg-brand-50 text-brand-600"><PrinterIcon size={26} /></span>
              <div className="text-lg font-bold">No printers yet</div>
              <p className="max-w-md text-sm text-ink-500">Scan to find Wi-Fi and LAN printers, or connect a Bluetooth or USB printer. Until a printer is added, bills and KOTs open the print dialog.</p>
              <Button tone="primary" onClick={scan} disabled={scanning}><Radar size={16} /> Scan for printers</Button>
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {printers.map((p, i) => <PrinterCard key={p.id} p={p} index={i} onEdit={() => setEdit(p)} />)}
            </div>
          )}
        </div>

        <div className="space-y-3">
          <div className="card p-4">
            <div className="mb-3 font-bold">Connect a printer</div>
            <div className="grid grid-cols-2 gap-2">
              <ConnectTile kind="bluetooth" ok={support.bluetooth} onClick={addBluetooth} />
              <ConnectTile kind="usb" ok={support.usb} onClick={addUsb} />
              <ConnectTile kind="lan" ok={support.lan} onClick={() => (support.lan ? scan() : setManual(true))} />
              <ConnectTile kind="browser" ok onClick={() => { const p = newPrinter({ name: 'Print dialog', kind: 'browser', status: 'ready' }); usePrinters.getState().add(p); setEdit(p) }} />
            </div>
            {!isDesktop && (
              <p className="mt-3 flex gap-2 rounded-xl bg-saffron-50 p-2.5 text-xs text-saffron-800"><Info size={14} className="mt-0.5 shrink-0" /> Wi-Fi, LAN and installed printers need the BiteChez desktop app. Bluetooth and USB work here in Chrome.</p>
            )}
          </div>
          <Routing printers={printers} />
          <div className="card p-4 text-xs leading-relaxed text-ink-500">
            <div className="mb-1 text-sm font-bold text-ink-800">Tips</div>
            <ul className="list-disc space-y-1 pl-4">
              <li>Wi-Fi and LAN printers: give the printer a fixed IP in your router so it is found the same way every day.</li>
              <li>Bluetooth: turn the printer on and keep it close. Older printers that only use Bluetooth Classic should be paired in Windows first and added as an installed printer.</li>
              <li>USB on Windows: if the printer has a Windows driver, add it as an installed printer from the scan.</li>
              <li>Cash drawer: plug it into the bill printer and turn on “Open cash drawer”. It opens on cash payments.</li>
            </ul>
          </div>
        </div>
      </div>

      <EditPrinter p={edit} onClose={() => setEdit(null)} />
      <ManualAdd open={manual} onClose={() => setManual(false)} onAdded={(p) => (setManual(false), setEdit(p))} />
      <DevicePicker pick={picker} onClose={() => setPicker(null)} />
    </Page>
  )
}

function ConnectTile({ kind, ok, onClick }: { kind: PrinterKind; ok: boolean; onClick: () => void }) {
  const M = kindMeta[kind]
  return (
    <button onClick={onClick} disabled={!ok && kind !== 'lan'} className={cn('flex flex-col items-start gap-1 rounded-xl p-3 text-left ring-1 transition', ok ? 'ring-ink-100 hover:bg-brand-50/50 hover:ring-brand-200' : 'opacity-50 ring-ink-100')}>
      <span className="grid size-8 place-items-center rounded-lg bg-brand-50 text-brand-600"><M.icon size={16} /></span>
      <span className="text-sm font-bold">{M.label}</span>
      <span className="text-[11px] leading-tight text-ink-400">{ok ? M.desc : 'Not available here'}</span>
    </button>
  )
}

function PrinterCard({ p, index, onEdit }: { p: PrinterCfg; index: number; onEdit: () => void }) {
  const toast = usePos((s) => s.toast)
  const [busy, setBusy] = useState<'' | 'test' | 'drawer' | 'check'>('')
  const M = kindMeta[p.kind]
  const where = p.kind === 'lan' ? `${p.host}:${p.port ?? 9100}` : p.kind === 'system' ? p.deviceName : p.kind === 'usb' ? 'USB' : p.kind === 'bluetooth' ? 'Bluetooth' : 'Print dialog'
  const test = async () => {
    setBusy('test')
    const ok = await testPrint(p)
    setBusy('')
    const cur = usePrinters.getState().printers.find((x) => x.id === p.id)
    toast(ok ? { title: 'Test page sent', body: p.name, tone: 'success' } : { title: `${p.name} did not print`, body: cur?.lastError, tone: 'warn' })
  }
  const check = async () => {
    if (p.kind !== 'lan' || !bridge?.printers) return test()
    setBusy('check')
    const ok = await bridge.printers.probe(p.host!, p.port ?? 9100)
    usePrinters.getState().update(p.id, ok ? { status: 'ready', lastError: undefined } : { status: 'error', lastError: 'Not reachable on the network' })
    setBusy('')
  }
  const reconnect = async () => {
    try {
      if (p.kind === 'bluetooth') {
        const d = await pickBluetooth()
        usePrinters.getState().update(p.id, { deviceId: d.id, status: 'ready', lastError: undefined })
      } else if (p.kind === 'usb') {
        const d = await pickUsb()
        usePrinters.getState().update(p.id, { usb: d.usb, status: 'ready', lastError: undefined })
      } else return check()
    } catch {
      /* chooser closed */
    }
  }
  const status = p.status === 'ready' ? { tone: 'green' as const, label: 'Ready' } : p.status === 'error' ? { tone: 'red' as const, label: 'Problem' } : { tone: 'gray' as const, label: 'Not tested' }
  return (
    <motion.div layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.04 }} className={cn('card relative overflow-hidden p-4', p.status === 'error' && 'ring-2 ring-rose-200')}>
      <div className="flex items-start gap-3">
        <div className="relative">
          <span className={cn('grid size-12 place-items-center rounded-2xl', p.status === 'error' ? 'bg-rose-50 text-rose-500' : 'bg-brand-50 text-brand-600')}>
            <PrinterIcon size={22} />
          </span>
          <AnimatePresence>
            {busy === 'test' && (
              <motion.span initial={{ height: 0 }} animate={{ height: 24 }} exit={{ opacity: 0 }} transition={{ duration: 1, ease: 'linear' }} className="absolute top-9 left-1/2 w-6 -translate-x-1/2 overflow-hidden rounded-b-sm bg-white shadow ring-1 ring-ink-200">
                <span className="mx-1 mt-1 block h-0.5 bg-ink-200" />
                <span className="mx-1 mt-1 block h-0.5 bg-ink-200" />
              </motion.span>
            )}
          </AnimatePresence>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate font-bold">{p.name}</span>
            <Badge tone={status.tone} dot>{status.label}</Badge>
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-ink-400"><M.icon size={12} /> {M.label} · {where} · {p.paper} mm</div>
          <div className="mt-2 flex flex-wrap gap-1">
            {p.bills && <Badge tone="green"><Receipt size={11} /> Bills{p.autoBill ? ' · auto' : ''}</Badge>}
            {p.kots && <Badge tone="amber"><ChefHat size={11} /> KOT {p.stations.length ? p.stations.join(', ') : 'all'}{p.autoKot ? ' · auto' : ''}</Badge>}
            {p.drawer && <Badge tone="gray"><Banknote size={11} /> Drawer</Badge>}
            {p.copies > 1 && <Badge tone="gray">{p.copies} copies</Badge>}
          </div>
          {p.status === 'error' && p.lastError && <div className="mt-2 rounded-lg bg-rose-50 px-2 py-1.5 text-xs text-rose-700">{p.lastError}</div>}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-ink-100 pt-3">
        <span className="mr-auto text-xs text-ink-500"><b className="tabular text-ink-800">{p.day === new Date().toISOString().slice(0, 10) ? p.printed : 0}</b> today</span>
        {p.status === 'error' && (p.kind === 'bluetooth' || p.kind === 'usb' || p.kind === 'lan') && (
          <Button size="sm" tone="soft" onClick={reconnect} disabled={!!busy}><RefreshCw size={13} className={busy === 'check' ? 'animate-spin' : ''} /> Reconnect</Button>
        )}
        {p.drawer && <Button size="sm" onClick={async () => (setBusy('drawer'), await openDrawer(p), setBusy(''))} disabled={!!busy}><Banknote size={13} /> Drawer</Button>}
        <Button size="sm" onClick={onEdit} aria-label="Printer settings"><Settings2 size={13} /></Button>
        <Button size="sm" tone="primary" onClick={test} disabled={!!busy}>{busy === 'test' ? <Loader2 size={13} className="animate-spin" /> : <FileText size={13} />} Test print</Button>
      </div>
    </motion.div>
  )
}

function Routing({ printers }: { printers: PrinterCfg[] }) {
  const rows = [
    { what: 'Bills', to: printers.filter((p) => p.bills) },
    ...STATIONS.map((s) => ({ what: `KOT · ${s}`, to: printers.filter((p) => p.kots && (!p.stations.length || p.stations.includes(s))) }))
  ]
  return (
    <div className="card p-4">
      <div className="mb-3 font-bold">Where each slip prints</div>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <motion.div key={r.what} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.05 + i * 0.04 }} className="flex items-center gap-2 rounded-xl bg-ink-50 p-2.5 text-[13px]">
            <span className="w-28 shrink-0 font-semibold">{r.what}</span>
            <svg width="24" height="8" className="shrink-0 text-brand-400"><path d="M0 4 H20 M16 1 L20 4 L16 7" stroke="currentColor" strokeWidth="2" fill="none" /></svg>
            <div className="flex min-w-0 flex-1 flex-wrap justify-end gap-1">
              {r.to.length ? r.to.map((p) => <Badge key={p.id} tone="green">{p.name}</Badge>) : <span className="text-xs text-ink-400">Print dialog</span>}
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  )
}

function EditPrinter({ p, onClose }: { p: PrinterCfg | null; onClose: () => void }) {
  const live = usePrinters((s) => s.printers.find((x) => x.id === p?.id))
  const outlet = useOps((s) => s.outlet)
  const up = (v: Partial<PrinterCfg>) => live && usePrinters.getState().update(live.id, v)
  if (!live) return <Modal open={false} onClose={onClose} title="">{null}</Modal>
  const sample = previewLines(
    billBytes(
      { billNo: 'B-1042', label: 'Table 4', at: Date.now(), lines: [{ name: 'Paneer Tikka', qty: 1, price: 280 }, { name: 'Butter Naan', qty: 2, price: 60 }], subtotal: 400, discount: 0, gst: (400 * (outlet.gstRate || 0)) / 100, total: 400 + (400 * (outlet.gstRate || 0)) / 100, payMode: 'UPI' },
      { name: outlet.name, address: outlet.address, phone: outlet.phone, gstin: outlet.gstin, footer: outlet.billFooter, gstRate: outlet.gstRate },
      { paper: live.paper }
    )
  )
  const row = (title: string, desc: string, on: boolean, set: (v: boolean) => void) => (
    <div className="flex items-center gap-3 py-2">
      <div className="flex-1">
        <div className="text-sm font-semibold">{title}</div>
        <div className="text-xs text-ink-400">{desc}</div>
      </div>
      <Toggle on={on} onChange={set} label={title} />
    </div>
  )
  return (
    <Modal open={!!p} onClose={onClose} title="Printer settings" wide footer={
      <div className="flex w-full items-center gap-2">
        <Button tone="soft" onClick={() => (usePrinters.getState().remove(live.id), onClose())}><Trash2 size={14} /> Remove</Button>
        <Button className="ml-auto" onClick={() => testPrint(live)}><FileText size={14} /> Test print</Button>
        <Button tone="primary" onClick={onClose}>Done</Button>
      </div>
    }>
      <div className="grid gap-5 md:grid-cols-[1fr_260px]">
        <div className="space-y-3">
          <Field label="Name"><input className={inputCls} value={live.name} onChange={(e) => up({ name: e.target.value })} /></Field>
          {live.kind === 'lan' && (
            <div className="grid grid-cols-[1fr_110px] gap-2">
              <Field label="IP address"><input className={inputCls} value={live.host ?? ''} onChange={(e) => up({ host: e.target.value.trim() })} /></Field>
              <Field label="Port"><input className={inputCls} inputMode="numeric" value={live.port ?? 9100} onChange={(e) => up({ port: Number(e.target.value) || 9100 })} /></Field>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Field label="Paper width" group>
              <div className="flex gap-1 rounded-xl bg-ink-50 p-1">
                {([58, 80] as const).map((w) => (
                  <button key={w} onClick={() => up({ paper: w })} className={cn('flex-1 rounded-lg py-1.5 text-sm font-bold', live.paper === w ? 'bg-white text-brand-700 shadow-sm' : 'text-ink-500')}>{w} mm</button>
                ))}
              </div>
            </Field>
            <Field label="Copies" group>
              <div className="flex gap-1 rounded-xl bg-ink-50 p-1">
                {[1, 2, 3].map((n) => (
                  <button key={n} onClick={() => up({ copies: n })} className={cn('flex-1 rounded-lg py-1.5 text-sm font-bold', live.copies === n ? 'bg-white text-brand-700 shadow-sm' : 'text-ink-500')}>{n}</button>
                ))}
              </div>
            </Field>
          </div>
          <div className="divide-y divide-ink-100 rounded-xl px-3 ring-1 ring-ink-100">
            {row('Print bills', 'Customer bills and pre-bills', live.bills, (v) => up({ bills: v }))}
            {live.bills && row('Print the bill when paid', 'Automatically, on this device', live.autoBill, (v) => up({ autoBill: v }))}
            {row('Print KOTs', 'Kitchen order tickets', live.kots, (v) => up({ kots: v }))}
            {live.kots && row('Print new KOTs automatically', 'On this device, when “Print KOT automatically” is on in Settings', live.autoKot, (v) => up({ autoKot: v }))}
            {row('Cut paper', 'For printers with an auto cutter', live.cut, (v) => up({ cut: v }))}
            {row('Open cash drawer', 'On cash payments (drawer plugged into this printer)', live.drawer, (v) => up({ drawer: v }))}
            {row('Beep on new KOT', 'For printers with a buzzer', live.beep, (v) => up({ beep: v }))}
          </div>
          {live.kots && (
            <Field label="KOTs for these stations (none picked means all)" group>
              <div className="flex flex-wrap gap-1.5">
                {STATIONS.map((s) => {
                  const on = live.stations.includes(s)
                  return (
                    <button key={s} onClick={() => up({ stations: on ? live.stations.filter((x) => x !== s) : [...live.stations, s] })} className={cn('rounded-full px-3 py-1.5 text-xs font-bold ring-1', on ? 'bg-brand-50 text-brand-700 ring-brand-200' : 'text-ink-500 ring-ink-200')}>{s}</button>
                  )
                })}
              </div>
            </Field>
          )}
        </div>
        <div>
          <div className="mb-1.5 text-xs font-semibold text-ink-500">Bill preview</div>
          <div className="max-h-[420px] overflow-auto rounded-xl bg-white p-3 shadow-inner ring-1 ring-ink-100">
            <pre className={cn('font-mono leading-snug text-ink-800', live.paper === 58 ? 'text-[9.5px]' : 'text-[8px]')}>{sample.join('\n')}</pre>
          </div>
        </div>
      </div>
    </Modal>
  )
}

function ManualAdd({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: (p: PrinterCfg) => void }) {
  const [host, setHost] = useState('')
  const [port, setPort] = useState('9100')
  const [name, setName] = useState('Kitchen printer')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const add = async () => {
    setErr('')
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(host.trim()) && !/^[a-z0-9.-]+$/i.test(host.trim())) return setErr('Enter the printer’s IP address, like 192.168.1.50')
    let ok: boolean | null = null
    if (bridge?.printers) {
      setBusy(true)
      ok = await bridge.printers.probe(host.trim(), Number(port) || 9100).catch(() => false)
      setBusy(false)
    }
    const p = newPrinter({ name: name.trim() || 'Printer', kind: 'lan', host: host.trim(), port: Number(port) || 9100, status: ok === null ? 'unknown' : ok ? 'ready' : 'error', lastError: ok === false ? 'Not reachable yet. Check the IP and that the printer is on the same network.' : undefined })
    usePrinters.getState().add(p)
    onAdded(p)
  }
  return (
    <Modal open={open} onClose={onClose} title="Add a Wi-Fi or LAN printer" footer={<Button tone="primary" onClick={add} disabled={busy || !host}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />} Add printer</Button>}>
      <div className="space-y-3">
        <p className="text-sm text-ink-500">Print a self-test page from the printer (hold the feed button while turning it on) to see its IP address.</p>
        <Field label="Name"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <div className="grid grid-cols-[1fr_110px] gap-2">
          <Field label="IP address"><input className={inputCls} placeholder="192.168.1.50" inputMode="decimal" value={host} onChange={(e) => setHost(e.target.value)} /></Field>
          <Field label="Port"><input className={inputCls} inputMode="numeric" value={port} onChange={(e) => setPort(e.target.value)} /></Field>
        </div>
        {!isDesktop && <p className="rounded-xl bg-saffron-50 p-2.5 text-xs text-saffron-800">This browser cannot send to network printers. The printer is saved and will print from the BiteChez desktop app.</p>}
        {err && <p className="rounded-xl bg-rose-50 p-2.5 text-sm text-rose-700">{err}</p>}
      </div>
    </Modal>
  )
}

/** Desktop app only: lists Bluetooth or USB devices as they are found, so the owner can pick the printer. */
function DevicePicker({ pick, onClose }: { pick: DevicePick | null; onClose: () => void }) {
  const choose = (id: string) => {
    void bridge?.printers?.pick(id)
    onClose()
  }
  return (
    <Modal open={!!pick} onClose={() => choose('')} title={pick?.kind === 'usb' ? 'Choose a USB device' : 'Choose a Bluetooth device'}>
      <div className="space-y-2">
        {pick?.kind === 'bluetooth' && <div className="flex items-center gap-2 text-xs text-ink-400"><Loader2 size={13} className="animate-spin" /> Searching. Turn the printer on and keep it close.</div>}
        {pick?.list.length === 0 && <p className="py-6 text-center text-sm text-ink-400">No devices yet</p>}
        {pick?.list.map((d) => (
          <button key={d.id} onClick={() => choose(d.id)} className="flex w-full items-center gap-3 rounded-xl p-3 text-left ring-1 ring-ink-100 hover:bg-brand-50/50 hover:ring-brand-200">
            <span className="grid size-9 place-items-center rounded-lg bg-brand-50 text-brand-600">{pick.kind === 'usb' ? <Usb size={16} /> : <Bluetooth size={16} />}</span>
            <span className="flex-1 truncate text-sm font-bold">{d.name}</span>
          </button>
        ))}
      </div>
    </Modal>
  )
}
