import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Printer as PrinterIcon, Wifi, Usb, Bluetooth, CheckCircle2, AlertTriangle, Radar, FileText, Plus, Trash2, Monitor, Globe, Loader2,
  Settings2, RefreshCw, Receipt, ChefHat, Banknote, Info, Search, Cable, LayoutTemplate, Upload, Star, Zap, Smartphone
} from 'lucide-react'
import { usePos } from '@/store/pos'
import { Page, StatCard, Badge, Button, Toggle, Modal, Field, inputCls } from '@/components/ui'
import { cn } from '@/lib/format'
import { bridge, isDesktop, isNative, type DevicePick, type SerialDiagnosis } from '@/lib/platform'
import {
  usePrinters, newPrinter, support, testPrint, openDrawer, pickBluetooth, pickUsb, confirmSerial, winrawStatus, printerProblem, colsOf, previewImage, useReceipt, BAUD_RATES, defaultSerial,
  type PrinterCfg, type PrinterKind
} from '@/lib/printing'
import { colsFor, makeLogo, type BillStyle, type ReceiptTemplate } from '@/lib/escpos'
import { useOps } from '@/store/ops'
import { PrintLog } from '@/components/PrintLog'
import { PrintBridgeCard } from '@/components/PrintBridge'
import { useBridge, bridgeDiscover } from '@/lib/printBridge'
import { nativeDetect, nativeBluetooth, nativeUsb, nativeUsbPermission, nativeStatus } from '@/lib/nativePrinter'

const STATIONS = ['Main', 'Tandoor', 'Beverage', 'Bar', 'Dessert']
const kindMeta: Record<PrinterKind, { label: string; icon: typeof Wifi; desc: string }> = {
  serial: { label: 'Built-in / COM', icon: Cable, desc: 'POS printer on COM3, COM4…' },
  lan: { label: 'Wi-Fi / LAN', icon: Wifi, desc: 'Network printer on port 9100' },
  bluetooth: { label: 'Bluetooth', icon: Bluetooth, desc: 'Portable and Bluetooth printers' },
  usb: { label: 'USB', icon: Usb, desc: 'Cable printer, no driver needed' },
  winraw: { label: 'Installed (raw)', icon: Zap, desc: 'USB printer with a Windows driver: fast, cut, drawer' },
  system: { label: 'Installed (page)', icon: Monitor, desc: 'Printers added in Windows or macOS' },
  builtin: { label: 'Built-in', icon: Smartphone, desc: 'The printer inside this POS terminal' },
  browser: { label: 'Print dialog', icon: Globe, desc: 'Any printer, through the browser' }
}

/** Looks like a receipt printer (by name, driver or port), so raw ESC/POS is the right way to print to it. */
const looksThermal = (s: { name: string; driver?: string; port?: string }) =>
  /pos|receipt|thermal|\b(58|80)\s?mm|tm-?[tml]\d|xp-?\d|tvs|rp-?\d|everycom|rugtek|sewoo|bixolon|citizen ct|star tsp|generic \/ text|text only|gprinter|hoin|zj-?\d/i.test(`${s.name} ${s.driver ?? ''}`) ||
  /^(COM\d|TMUSB|ESDPRT)/i.test(s.port ?? '')

type Found = { key: string; kind: PrinterKind; name: string; detail: string; data: Partial<PrinterCfg> }

export default function Printers() {
  const printers = usePrinters((s) => s.printers)
  const [scanning, setScanning] = useState(false)
  const [found, setFound] = useState<Found[]>([])
  const [scanNote, setScanNote] = useState('')
  const [edit, setEdit] = useState<PrinterCfg | null>(null)
  const [manual, setManual] = useState(false)
  const [picker, setPicker] = useState<DevicePick | null>(null)
  const [serialAdd, setSerialAdd] = useState(false)
  const [tplOpen, setTplOpen] = useState(false)
  /** Android app: a list of paired Bluetooth or USB devices to pick from. */
  const [nativePick, setNativePick] = useState<{ title: string; items: Found[]; note?: string } | null>(null)
  const toast = usePos((s) => s.toast)

  // The desktop app's own chooser for Bluetooth and USB devices.
  useEffect(() => bridge?.printers?.onDevices((d) => setPicker(d)), [])

  const known = useMemo(() => new Set(printers.map((p) => p.comPath ?? p.host ?? p.deviceName ?? p.deviceId ?? '')), [printers])

  /** Android app: what the plugin can see, as rows to add. */
  const nativeFound = {
    builtin: async () => {
      const d = await nativeDetect()
      return {
        note: d.note,
        items: d.builtin.map((b): Found => ({ key: 'bi' + b.vendor, kind: 'builtin', name: b.name, detail: `${b.detail} · built into this ${d.device.brand || 'terminal'}`, data: { deviceId: b.vendor, deviceName: b.name, paper: 58, cut: b.vendor !== 'ipos' } }))
      }
    },
    bluetooth: async () =>
      (await nativeBluetooth()).map((x): Found => ({ key: 'bt' + x.address, kind: 'bluetooth', name: x.name, detail: `${x.address} · paired${x.likelyPrinter ? '' : ' · may not be a printer'}`, data: { deviceId: x.address, via: 'native', paper: 58 } })),
    usb: async () =>
      (await nativeUsb()).map((u): Found => ({ key: `usb${u.vendorId}:${u.productId}`, kind: 'usb', name: u.name, detail: [`USB ${u.vendorId.toString(16).padStart(4, '0')}:${u.productId.toString(16).padStart(4, '0')}`, u.printerClass ? 'printer' : 'may not be a printer'].join(' · '), data: { usb: { vendorId: u.vendorId, productId: u.productId }, deviceId: `usb:${u.vendorId}:${u.productId}`, via: 'native' } }))
  }

  const scan = async () => {
    setScanning(true)
    setFound([])
    setScanNote('')
    const list: Found[] = []
    try {
      if (bridge?.printers) {
        const [lan, sys, com] = await Promise.all([bridge.printers.scan(), bridge.printers.system(), bridge.printers.serialList?.().catch(() => []) ?? []])
        for (const c of com) {
          // A Bluetooth printer paired in Windows shows up as a "Standard Serial over Bluetooth link" COM port.
          const bt = /bluetooth/i.test(`${c.friendly} ${c.manufacturer}`)
          list.push({ key: 'com' + c.path, kind: 'serial', name: bt ? `Bluetooth printer ${c.path}` : `Built-in printer ${c.path}`, detail: [c.path, bt ? 'paired Bluetooth' : c.chip || c.manufacturer].filter(Boolean).join(' · '), data: { comPath: c.path } })
        }
        for (const f of lan.found) list.push({ key: 'lan' + f.host, kind: 'lan', name: `Network printer ${f.host.split('.').pop()}`, detail: `${f.host}:${f.port}`, data: { host: f.host, port: f.port } })
        for (const s of sys) {
          if (/pdf|xps|onenote|fax|send to/i.test(s.name)) continue
          // Receipt printers get raw ESC/POS; office printers print the receipt as a page.
          const kind: PrinterKind = support.winraw && looksThermal(s) ? 'winraw' : 'system'
          list.push({ key: 'sys' + s.name, kind, name: s.displayName, detail: ['Installed', s.isDefault && 'Windows default', s.port, kind === 'winraw' ? 'raw ESC/POS' : 'as a page'].filter(Boolean).join(' · '), data: { deviceName: s.name } })
        }
        setScanNote(`Checked ${lan.subnets.map((s) => s + '.x').join(', ') || 'no network'}, COM ports and printers installed on this computer.`)
      } else if (isNative) {
        const notes: string[] = []
        const b = await nativeFound.builtin().catch(() => ({ items: [] as Found[], note: undefined }))
        list.push(...b.items)
        if (b.note) notes.push(b.note)
        // (No spread of an awaited value here: the legacy build for old Android WebViews can't compile it.)
        const bt: Found[] = await nativeFound.bluetooth().catch((e) => (notes.push(e instanceof Error ? e.message : String(e)), []))
        const usb: Found[] = await nativeFound.usb().catch(() => [])
        for (const f of bt.concat(usb)) list.push(f)
        notes.push('Checked the built-in printer, paired Bluetooth devices and USB. Add network printers with Add by IP.')
        setScanNote(notes.join(' '))
      } else if (useBridge.getState().state === 'paired') {
        // Through the desktop app on this computer: everything it can reach, printed silently from here.
        const d = await bridgeDiscover()
        const via = { via: 'bridge' as const }
        for (const c of d.serial) list.push({ key: 'bcom' + c.path, kind: 'serial', name: `Printer on ${c.path}`, detail: `${c.path} · via desktop app`, data: { comPath: c.path, ...via } })
        for (const f of d.lan) list.push({ key: 'blan' + f.host, kind: 'lan', name: `Network printer ${f.host.split('.').pop()}`, detail: `${f.host}:${f.port} · via desktop app`, data: { host: f.host, port: f.port, ...via } })
        for (const s of d.system) {
          if (/pdf|xps|onenote|fax|send to/i.test(s.name)) continue
          list.push({ key: 'bsys' + s.name, kind: 'winraw', name: s.displayName, detail: ['Installed', s.isDefault && 'default', s.port, 'via desktop app'].filter(Boolean).join(' · '), data: { deviceName: s.name, ...via } })
        }
        setScanNote('Found through the BiteChez desktop app on this computer.')
      } else {
        setScanNote('Browsers cannot search the network. Use Bluetooth or USB below, or connect the BiteChez desktop app under Silent printing.')
      }
    } catch (e) {
      setScanNote(e instanceof Error ? e.message : 'Scan failed')
    }
    setFound(list)
    setScanning(false)
  }

  const addFound = async (f: Found) => {
    if (f.kind === 'usb' && f.data.via === 'native' && f.data.usb) {
      try {
        await nativeUsbPermission(f.data.usb.vendorId, f.data.usb.productId)
      } catch (e) {
        return toast({ title: 'USB printer not added', body: e instanceof Error ? e.message : String(e), tone: 'warn' })
      }
    }
    setNativePick(null)
    const p = newPrinter({ name: f.name, kind: f.kind, ...f.data })
    usePrinters.getState().add(p)
    setEdit(p)
  }

  const pickNative = async (which: 'builtin' | 'bluetooth' | 'usb') => {
    try {
      if (which === 'builtin') {
        const b = await nativeFound.builtin()
        return setNativePick({ title: 'Built-in printer', items: b.items, note: b.items.length ? undefined : b.note ?? 'No built-in printer was found on this device. BiteChez supports Sunmi, iMin and iPos-family terminals.' })
      }
      if (which === 'bluetooth') return setNativePick({ title: 'Paired Bluetooth printers', items: await nativeFound.bluetooth(), note: 'Pair the printer in Android settings first (often PIN 0000 or 1234). Only paired devices are listed.' })
      setNativePick({ title: 'USB printers', items: await nativeFound.usb(), note: 'Plug the printer into this device with a USB (OTG) cable. Android asks once to allow BiteChez to use it.' })
    } catch (e) {
      toast({ title: 'Could not list printers', body: e instanceof Error ? e.message : String(e), tone: 'warn' })
    }
  }

  const addBluetooth = async () => {
    if (isNative) return pickNative('bluetooth')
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
    if (isNative) return pickNative('usb')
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
                    const added = known.has(f.data.comPath ?? f.data.host ?? f.data.deviceName ?? f.data.deviceId ?? '')
                    return (
                      <motion.div key={f.key} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }} className="flex items-center gap-3 rounded-xl p-3 ring-1 ring-ink-100">
                        <span className="grid size-9 place-items-center rounded-lg bg-ink-50 text-ink-600"><M.icon size={17} /></span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-bold">{f.name}</div>
                          <div className="truncate text-xs text-ink-400">{f.detail}</div>
                        </div>
                        {added ? <Badge tone="green">Added</Badge> : <Button size="sm" tone="primary" onClick={() => void addFound(f)}>Add</Button>}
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
          <PrintLog />
        </div>

        <div className="space-y-3">
          <div className="card p-4">
            <div className="mb-3 font-bold">Connect a printer</div>
            <div className="grid grid-cols-2 gap-2">
              {isNative && <ConnectTile kind="builtin" ok onClick={() => void pickNative('builtin')} />}
              {isDesktop && <ConnectTile kind="serial" ok={support.serial} onClick={() => setSerialAdd(true)} />}
              <ConnectTile kind="bluetooth" ok={support.bluetooth} onClick={addBluetooth} />
              <ConnectTile kind="usb" ok={support.usb} onClick={addUsb} />
              <ConnectTile kind="lan" ok={support.lan} onClick={() => (support.lan && !isNative ? scan() : setManual(true))} />
              <ConnectTile kind="browser" ok onClick={() => { const p = newPrinter({ name: 'Print dialog', kind: 'browser', status: 'ready' }); usePrinters.getState().add(p); setEdit(p) }} />
            </div>
            {isNative && (
              <p className="mt-3 flex gap-2 rounded-xl bg-brand-50/60 p-2.5 text-xs text-brand-800"><Info size={14} className="mt-0.5 shrink-0" /> On a Sunmi, iMin or iPos-family terminal the built-in printer is added for you. Bluetooth printers must be paired in Android settings first.</p>
            )}
            {!isDesktop && !isNative && (
              <p className="mt-3 flex gap-2 rounded-xl bg-saffron-50 p-2.5 text-xs text-saffron-800"><Info size={14} className="mt-0.5 shrink-0" /> Bluetooth and USB work here in Chrome and Edge. For Wi-Fi, LAN, COM and installed printers, connect the BiteChez desktop app below.</p>
            )}
          </div>
          {!isNative && <PrintBridgeCard onScan={scan} />}
          <button onClick={() => setTplOpen(true)} className="card flex w-full items-center gap-3 p-4 text-left transition hover:ring-2 hover:ring-brand-200">
            <span className="grid size-10 place-items-center rounded-xl bg-saffron-50 text-saffron-600"><LayoutTemplate size={19} /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold">Bill and KOT template</span>
              <span className="block text-xs text-ink-400">Style, logo, Hindi, what the bill shows</span>
            </span>
            <Settings2 size={16} className="text-ink-400" />
          </button>
          <Routing printers={printers} />
          <div className="card p-4 text-xs leading-relaxed text-ink-500">
            <div className="mb-1 text-sm font-bold text-ink-800">Tips</div>
            <ul className="list-disc space-y-1 pl-4">
              <li>Built-in printer: only one program can use a COM port. Close any other POS software before printing from BiteChez.</li>
              <li>Wi-Fi and LAN printers: give the printer a fixed IP in your router so it is found the same way every day.</li>
              <li>Bluetooth: turn the printer on and keep it close. Older printers that only use Bluetooth Classic should be paired in Windows first and added as an installed printer.</li>
              <li>USB on Windows: install the printer's driver (or Windows' “Generic / Text Only” driver on its USB port), then scan and add it as Installed (raw).</li>
              <li>Cash drawer: plug it into the bill printer and turn on “Open cash drawer”. It opens on cash payments.</li>
            </ul>
          </div>
        </div>
      </div>

      <EditPrinter p={edit} onClose={() => setEdit(null)} />
      <ManualAdd open={manual} onClose={() => setManual(false)} onAdded={(p) => (setManual(false), setEdit(p))} />
      <DevicePicker pick={picker} onClose={() => setPicker(null)} />
      <Modal open={!!nativePick} onClose={() => setNativePick(null)} title={nativePick?.title ?? ''}>
        <div className="space-y-2">
          {nativePick?.items.length === 0 && <p className="py-4 text-center text-sm text-ink-400">Nothing found</p>}
          {nativePick?.items.map((f) => {
            const M = kindMeta[f.kind]
            const added = known.has(f.data.host ?? f.data.deviceName ?? f.data.deviceId ?? '')
            return (
              <div key={f.key} className="flex items-center gap-3 rounded-xl p-3 ring-1 ring-ink-100">
                <span className="grid size-9 place-items-center rounded-lg bg-brand-50 text-brand-600"><M.icon size={16} /></span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold">{f.name}</div>
                  <div className="truncate text-xs text-ink-400">{f.detail}</div>
                </div>
                {added ? <Badge tone="green">Added</Badge> : <Button size="sm" tone="primary" onClick={() => void addFound(f)}>Add</Button>}
              </div>
            )
          })}
          {nativePick?.note && <p className="rounded-xl bg-saffron-50 p-2.5 text-xs text-saffron-800">{nativePick.note}</p>}
        </div>
      </Modal>
      <SerialAdd open={serialAdd} onClose={() => setSerialAdd(false)} onAdded={(p) => (setSerialAdd(false), setEdit(p))} />
      <TemplateEditor open={tplOpen} onClose={() => setTplOpen(false)} />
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
  const where = p.kind === 'serial' ? `${p.comPath ?? 'No port'} · ${p.serial?.baud ?? 9600}` : p.kind === 'lan' ? `${p.host}:${p.port ?? 9100}` : p.kind === 'system' || p.kind === 'winraw' ? p.deviceName : p.kind === 'usb' ? 'USB' : p.kind === 'bluetooth' ? (p.via === 'native' ? p.deviceId ?? 'Bluetooth' : 'Bluetooth') : p.kind === 'builtin' ? ({ sunmi: 'Sunmi printer service', imin: 'iMin printer service', ipos: 'system print service, text' } as Record<string, string>)[p.deviceId ?? ''] ?? 'Built-in' : 'Print dialog'
  const test = async () => {
    setBusy('test')
    const ok = await testPrint(p)
    if (ok && p.kind === 'serial' && !p.via) {
      const v = await confirmSerial(p)
      setBusy('')
      return toast(v)
    }
    setBusy('')
    const cur = usePrinters.getState().printers.find((x) => x.id === p.id)
    toast(ok ? { title: 'Test page sent', body: p.name, tone: 'success' } : { title: `${p.name} did not print`, body: cur?.lastError, tone: 'warn' })
  }
  const check = async () => {
    if (isNative && (p.kind === 'builtin' || p.via === 'native')) {
      setBusy('check')
      const problem = await printerProblem(p)
      setBusy('')
      if (problem) return toast({ title: problem, body: p.name, tone: 'warn' })
      if (p.kind === 'builtin' && p.deviceId !== 'ipos') return toast({ title: 'The printer reports no problem', body: 'Paper and cover are fine.', tone: 'success' })
      return test()
    }
    if (p.kind === 'serial' && !p.via) {
      setBusy('check')
      const v = await confirmSerial(p)
      setBusy('')
      toast(v)
      return
    }
    if (p.kind === 'winraw' && !p.via) {
      setBusy('check')
      const problem = await winrawStatus(p)
      if (!problem) usePrinters.getState().update(p.id, { status: p.status === 'error' ? 'unknown' : p.status, lastError: undefined })
      setBusy('')
      toast(problem ? { title: problem, body: p.name, tone: 'warn' } : { title: 'Windows reports no problem', body: 'Use Test print to check the paper.', tone: 'info' })
      return
    }
    if (p.kind !== 'lan' || !bridge?.printers || p.via) return test()
    setBusy('check')
    const ok = await bridge.printers.probe(p.host!, p.port ?? 9100)
    usePrinters.getState().update(p.id, ok ? { status: 'ready', lastError: undefined } : { status: 'error', lastError: 'Not reachable on the network' })
    setBusy('')
  }
  const reconnect = async () => {
    try {
      if (isNative && p.via === 'native' && p.kind === 'usb' && p.usb) {
        await nativeUsbPermission(p.usb.vendorId, p.usb.productId)
        usePrinters.getState().update(p.id, { status: 'unknown', lastError: undefined })
        return test()
      }
      if (isNative && (p.via === 'native' || p.kind === 'builtin')) return check()
      if (p.kind === 'bluetooth') {
        const d = await pickBluetooth()
        usePrinters.getState().update(p.id, { deviceId: d.id, status: 'ready', lastError: undefined })
      } else if (p.kind === 'usb') {
        const d = await pickUsb()
        usePrinters.getState().update(p.id, { usb: d.usb, status: 'ready', lastError: undefined })
      } else return check()
    } catch (e) {
      // The desktop chooser closed; on Android, say why.
      if (isNative) toast({ title: 'Not reconnected', body: e instanceof Error ? e.message : String(e), tone: 'warn' })
    }
  }
  const status = p.status === 'ready' ? { tone: 'green' as const, label: 'Ready' } : p.status === 'error' ? { tone: 'red' as const, label: 'Problem' } : { tone: 'gray' as const, label: p.kind === 'serial' && p.printed ? 'Not confirmed' : 'Not tested' }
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
          <div className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-ink-400"><M.icon size={12} /> {M.label} · {where}{p.via === 'bridge' ? ' · via desktop app' : ''} · {p.paper} mm · {colsOf(p)} chars{p.render === 'image' && p.kind !== 'system' && p.kind !== 'browser' ? ' · image' : ''}</div>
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
        {(p.status === 'error' || p.kind === 'serial' || p.kind === 'builtin') && (p.kind === 'bluetooth' || p.kind === 'usb' || p.kind === 'lan' || p.kind === 'serial' || p.kind === 'winraw' || p.kind === 'builtin') && (
          <Button size="sm" tone="soft" onClick={reconnect} disabled={!!busy}><RefreshCw size={13} className={busy === 'check' ? 'animate-spin' : ''} /> {(p.kind === 'serial' || p.kind === 'builtin') && p.status !== 'error' ? 'Status' : 'Reconnect'}</Button>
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

const seg = <T extends string | number>(opts: { v: T; label: string }[], cur: T, set: (v: T) => void) => (
  <div className="flex gap-1 rounded-xl bg-ink-50 p-1">
    {opts.map((o) => (
      <button key={String(o.v)} onClick={() => set(o.v)} className={cn('flex-1 rounded-lg px-1 py-1.5 text-sm font-bold whitespace-nowrap', cur === o.v ? 'bg-white text-brand-700 shadow-sm' : 'text-ink-500')}>{o.label}</button>
    ))}
  </div>
)

/** The receipt as the printer will lay it out, drawn at the printer's own dot width. */
function ReceiptPreview({ p, which, tpl }: { p: Pick<PrinterCfg, 'paper' | 'font' | 'cols'>; which: 'bill' | 'kot'; tpl?: ReceiptTemplate }) {
  const outlet = useOps((s) => s.outlet)
  const logo = useReceipt((s) => s.logo)
  const storeTpl = useReceipt((s) => s.tpl)
  const img = useMemo(() => previewImage(p, which, tpl ?? storeTpl), [p.paper, p.font, p.cols, which, tpl, storeTpl, logo, outlet]) // eslint-disable-line react-hooks/exhaustive-deps
  // Shown at the same scale for both papers, so 58 mm really looks narrower than 80 mm.
  return (
    <div className="max-h-[460px] overflow-auto rounded-xl bg-ink-100/70 p-3 shadow-inner">
      <img src={img.url} alt={`${which === 'bill' ? 'Bill' : 'KOT'} preview`} style={{ width: `${(img.width / 576) * 100}%` }} className="mx-auto block bg-white shadow-sm" />
    </div>
  )
}

function EditPrinter({ p, onClose }: { p: PrinterCfg | null; onClose: () => void }) {
  const live = usePrinters((s) => s.printers.find((x) => x.id === p?.id))
  const toast = usePos((s) => s.toast)
  const [which, setWhich] = useState<'bill' | 'kot'>('bill')
  const [ports, setPorts] = useState<{ path: string; label: string }[]>([])
  const [advanced, setAdvanced] = useState(false)
  const up = (v: Partial<PrinterCfg>) => live && usePrinters.getState().update(live.id, v)
  const loadPorts = async () => {
    const list = (await bridge?.printers?.serialList?.().catch(() => [])) ?? []
    setPorts(list.map((c) => ({ path: c.path, label: [c.path, c.chip || c.manufacturer].filter(Boolean).join(' · ') })))
  }
  useEffect(() => {
    if (live?.kind === 'serial') void loadPorts()
  }, [live?.kind, live?.id])
  if (!live) return <Modal open={false} onClose={onClose} title="">{null}</Modal>
  const ser = live.serial ?? defaultSerial
  const upSer = (v: Partial<typeof ser>) => up({ serial: { ...ser, ...v } })
  const raw = live.kind !== 'system' && live.kind !== 'browser'
  const auto = colsFor(live.paper, live.font ?? 'a')
  const colChoices = [...new Set([auto, ...(live.paper === 58 ? [32, 42] : [42, 48, 56, 64])])].sort((a, b) => a - b)
  const makeDefault = () => {
    for (const x of usePrinters.getState().printers) usePrinters.getState().update(x.id, { bills: x.id === live.id, autoBill: x.id === live.id ? true : x.autoBill })
    toast({ title: `${live.name} now prints every bill`, tone: 'success' })
  }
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
      <div className="flex w-full flex-wrap items-center gap-2">
        <Button tone="soft" onClick={() => (usePrinters.getState().remove(live.id), onClose())}><Trash2 size={14} /> Remove</Button>
        <Button className="ml-auto" onClick={makeDefault}><Star size={14} /> Default bill printer</Button>
        <Button onClick={async () => {
          const ok = await testPrint(live)
          if (live.kind === 'serial') toast(ok ? await confirmSerial(live) : { title: `${live.name} did not print`, body: usePrinters.getState().printers.find((x) => x.id === live.id)?.lastError, tone: 'warn' })
        }}><FileText size={14} /> Test print</Button>
        <Button tone="primary" onClick={onClose}>Done</Button>
      </div>
    }>
      <div className="grid gap-5 md:grid-cols-[1fr_280px]">
        <div className="min-w-0 space-y-3">
          <Field label="Name"><input className={inputCls} value={live.name} onChange={(e) => up({ name: e.target.value })} /></Field>
          {live.kind === 'lan' && (
            <div className="grid grid-cols-[1fr_110px] gap-2">
              <Field label="IP address"><input className={inputCls} value={live.host ?? ''} onChange={(e) => up({ host: e.target.value.trim() })} /></Field>
              <Field label="Port"><input className={inputCls} inputMode="numeric" value={live.port ?? 9100} onChange={(e) => up({ port: Number(e.target.value) || 9100 })} /></Field>
            </div>
          )}
          {live.kind === 'serial' && (
            <div className="space-y-2 rounded-xl bg-ink-50/70 p-3">
              <div className="grid grid-cols-[1fr_130px] gap-2">
                <Field label="COM port" group>
                  <div className="flex gap-1">
                    <select aria-label="COM port" className={inputCls} value={live.comPath ?? ''} onChange={(e) => up({ comPath: e.target.value })}>
                      {!live.comPath && <option value="">Choose…</option>}
                      {live.comPath && !ports.some((x) => x.path === live.comPath) && <option value={live.comPath}>{live.comPath} (not connected)</option>}
                      {ports.map((x) => <option key={x.path} value={x.path}>{x.label}</option>)}
                    </select>
                    <Button size="sm" onClick={loadPorts} aria-label="Refresh ports"><RefreshCw size={13} /></Button>
                  </div>
                </Field>
                <Field label="Baud rate">
                  <select className={inputCls} value={ser.baud} onChange={(e) => upSer({ baud: Number(e.target.value) })}>
                    {BAUD_RATES.map((b) => <option key={b} value={b}>{b}</option>)}
                  </select>
                </Field>
              </div>
              <button onClick={() => setAdvanced(!advanced)} className="text-xs font-semibold text-brand-700">{advanced ? 'Hide' : 'Show'} line settings ({ser.dataBits}{ser.parity[0].toUpperCase()}{ser.stopBits}, flow {ser.flow})</button>
              {advanced && (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <Field label="Data bits" group>{seg([{ v: 8, label: '8' }, { v: 7, label: '7' }], ser.dataBits, (v) => upSer({ dataBits: v as 7 | 8 }))}</Field>
                  <Field label="Stop bits" group>{seg([{ v: 1, label: '1' }, { v: 2, label: '2' }], ser.stopBits, (v) => upSer({ stopBits: v as 1 | 2 }))}</Field>
                  <Field label="Parity">
                    <select className={inputCls} value={ser.parity} onChange={(e) => upSer({ parity: e.target.value as typeof ser.parity })}><option value="none">None</option><option value="even">Even</option><option value="odd">Odd</option></select>
                  </Field>
                  <Field label="Flow control">
                    <select className={inputCls} value={ser.flow} onChange={(e) => upSer({ flow: e.target.value as typeof ser.flow })}><option value="none">None</option><option value="rtscts">RTS/CTS</option><option value="xonxoff">XON/XOFF</option></select>
                  </Field>
                </div>
              )}
              <p className="text-[11px] leading-snug text-ink-500">Use the same port and baud rate as your other POS software, and close that software first: only one program can use a COM port.</p>
              <PortCheck onPick={(path, baud) => (up({ comPath: path }), baud && upSer({ baud }))} />
            </div>
          )}
          {(live.kind === 'winraw' || live.kind === 'system') && support.winraw && (
            <Field label="Send to this printer as" group hint={live.kind === 'winraw' ? 'ESC/POS straight into the Windows print queue. Fast and sharp, with paper cut and cash drawer. For receipt printers.' : 'A page through the printer driver. Use this for office printers, or if raw prints garbage.'}>
              {seg([{ v: 'winraw', label: 'Raw ESC/POS' }, { v: 'system', label: 'Page' }], live.kind, (v) => up({ kind: v as PrinterKind }))}
            </Field>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Field label="Paper width" group>{seg([{ v: 58, label: '58 mm' }, { v: 80, label: '80 mm' }], live.paper, (v) => up({ paper: v as 58 | 80, cols: 0 }))}</Field>
            <Field label="Copies" group>{seg([{ v: 1, label: '1' }, { v: 2, label: '2' }, { v: 3, label: '3' }], live.copies, (v) => up({ copies: v }))}</Field>
            <Field label="Printer font" group>{seg([{ v: 'a', label: 'Normal' }, { v: 'b', label: 'Small' }], live.font ?? 'a', (v) => up({ font: v as 'a' | 'b', cols: 0 }))}</Field>
            <Field label="Characters per line">
              <select className={inputCls} value={live.cols || 0} onChange={(e) => up({ cols: Number(e.target.value) })}>
                <option value={0}>Auto ({auto})</option>
                {colChoices.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
          </div>
          <p className="-mt-1 text-[11px] text-ink-400">If the ruler line on the test print wraps or stops short, change characters per line until it fills the paper exactly.</p>
          {!raw && (
            <Field label="Side margin" group hint="Raise it if the bill is cut off at the left or right edge.">
              {seg([{ v: 2, label: '2 mm' }, { v: live.paper === 58 ? 3 : 5, label: `${live.paper === 58 ? 3 : 5} mm (auto)` }, { v: 7, label: '7 mm' }, { v: 9, label: '9 mm' }], live.side ?? (live.paper === 58 ? 3 : 5), (v) => up({ side: v }))}
            </Field>
          )}
          {raw && !(live.kind === 'builtin' && live.deviceId === 'ipos') && (
            <Field label="Print as" group>
              {seg([{ v: 'text', label: 'Text (fast)' }, { v: 'image', label: 'Image (logo, Hindi)' }], live.render ?? 'text', (v) => up({ render: v as 'text' | 'image' }))}
            </Field>
          )}
          {raw && live.render === 'image' && live.kind === 'serial' && ser.baud < 38400 && (
            <p className="rounded-xl bg-saffron-50 p-2.5 text-xs text-saffron-800">Image mode sends about 60 KB per bill. At {ser.baud} baud that takes {Math.round((60000 * 10) / ser.baud)} seconds. Use 115200 baud if the printer supports it, or Text mode.</p>
          )}
          <div className="divide-y divide-ink-100 rounded-xl px-3 ring-1 ring-ink-100">
            {row('Print bills', 'Customer bills and pre-bills', live.bills, (v) => up({ bills: v }))}
            {live.bills && row('Print the bill when paid', 'Automatically, on this device', live.autoBill, (v) => up({ autoBill: v }))}
            {row('Print KOTs', 'Kitchen order tickets', live.kots, (v) => up({ kots: v }))}
            {live.kots && row('Print new KOTs automatically', 'On this device, when “Print KOT automatically” is on in Settings', live.autoKot, (v) => up({ autoKot: v }))}
            {row('Cut paper', 'For printers with an auto cutter', live.cut, (v) => up({ cut: v }))}
            {raw && row('Open cash drawer', 'On cash payments (drawer plugged into this printer)', live.drawer, (v) => up({ drawer: v }))}
            {raw && row('Beep on new KOT', 'For printers with a buzzer', live.beep, (v) => up({ beep: v }))}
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
        <div className="min-w-0">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-semibold text-ink-500">Preview · {colsOf(live)} characters</span>
            <div className="w-32">{seg([{ v: 'bill', label: 'Bill' }, { v: 'kot', label: 'KOT' }], which, setWhich)}</div>
          </div>
          <ReceiptPreview p={live} which={which} />
        </div>
      </div>
    </Modal>
  )
}

const portState: Record<SerialDiagnosis['ports'][number]['state'], { tone: 'green' | 'red' | 'gray' | 'amber'; label: string; hint: string }> = {
  answered: { tone: 'green', label: 'Printer found', hint: 'A printer answered on this port.' },
  device: { tone: 'amber', label: 'Something connected', hint: 'A device is cabled here but did not answer. It may be the printer: test print with the baud rate from your other POS.' },
  empty: { tone: 'gray', label: 'Nothing connected', hint: 'No device signals on this port. Printing here goes nowhere.' },
  unknown: { tone: 'gray', label: 'Free, no answer', hint: 'The port opened but nothing answered. Try a test print here.' },
  busy: { tone: 'red', label: 'In use', hint: 'Another program (probably your other POS software) is holding this port. Close it fully, also from the system tray, then check again.' },
  missing: { tone: 'red', label: 'Not found', hint: 'Windows lists this port but it could not be opened.' },
  error: { tone: 'red', label: 'Error', hint: '' }
}

/** Desktop app only: checks every COM port and lists installed Windows printers, so the owner can see where the built-in printer really is. */
function PortCheck({ onPick }: { onPick: (path: string, baud?: number) => void }) {
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState<SerialDiagnosis | null>(null)
  const [err, setErr] = useState('')
  if (!bridge?.printers?.serialDiagnose) return null
  const run = async () => {
    setBusy(true)
    setErr('')
    try {
      setRes(await bridge!.printers!.serialDiagnose!())
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    }
    setBusy(false)
  }
  const posLike = (res?.installed ?? []).filter((x) => /^(COM\d|USB\d|TMUSB|ESDPRT|LPT)/i.test(x.port) && !/pdf|xps|onenote|fax/i.test(x.name))
  return (
    <div className="space-y-2">
      <Button size="sm" tone="soft" onClick={run} disabled={busy}>{busy ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />} {busy ? 'Checking ports…' : 'Check ports'}</Button>
      {err && <p className="text-xs text-rose-600">{err}</p>}
      {res && (
        <div className="space-y-1.5 rounded-xl bg-white p-2.5 ring-1 ring-ink-100">
          {!res.ports.length && <p className="text-xs text-ink-500">Windows shows no COM ports on this computer, so the built-in printer is not a COM printer.</p>}
          {res.ports.map((r) => {
            const m = portState[r.state]
            return (
              <div key={r.path} className="flex items-start gap-2 text-xs">
                <span className="w-14 shrink-0 pt-0.5 font-bold">{r.path}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={m.tone}>{m.label}{r.baud ? ` · ${r.baud}` : ''}</Badge>
                    {r.label && <span className="truncate text-ink-400">{r.label}</span>}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-ink-500">{r.state === 'error' ? r.error : m.hint}</p>
                </div>
                {(r.state === 'answered' || r.state === 'device' || r.state === 'unknown') && <Button size="sm" onClick={() => onPick(r.path, r.baud)}>Use</Button>}
              </div>
            )
          })}
          {posLike.length > 0 && (
            <div className="border-t border-ink-100 pt-2 text-xs">
              <p className="font-semibold">Printers installed in Windows</p>
              {posLike.map((x) => (
                <p key={x.name} className="text-ink-500"><b className="text-ink-700">{x.name}</b> on {x.port}{x.driver ? ` · ${x.driver}` : ''}</p>
              ))}
              {posLike.some((x) => /^USB|TMUSB/i.test(x.port)) && <p className="mt-1 text-[11px] leading-snug text-saffron-800">A receipt printer on a USB port is installed in Windows. If that is the built-in printer, add it under Installed instead of Built-in / COM.</p>}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** Desktop app only: finds the built-in printer on a COM port and works out its baud rate. */
function SerialAdd({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: (p: PrinterCfg) => void }) {
  const toast = usePos((s) => s.toast)
  const [ports, setPorts] = useState<{ path: string; chip: string; manufacturer: string }[]>([])
  const [path, setPath] = useState('')
  const [baud, setBaud] = useState(9600)
  const [paper, setPaper] = useState<58 | 80>(80)
  const [busy, setBusy] = useState<'' | 'list' | 'detect' | 'test'>('')
  const [note, setNote] = useState('')
  const list = async () => {
    setBusy('list')
    const l = (await bridge?.printers?.serialList?.().catch(() => [])) ?? []
    setPorts(l)
    if (!path && l[0]) setPath((l.find((x) => x.chip) ?? l[0]).path)
    setNote(l.length ? '' : 'No COM ports found. Check the printer cable and that its driver (often CH340) is installed in Windows.')
    setBusy('')
  }
  useEffect(() => {
    if (open) void list()
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const detect = async () => {
    if (!bridge?.printers?.serialDetect) return
    setBusy('detect')
    setNote('Asking each port at 9600, 19200, 38400, 115200 and 57600 baud…')
    try {
      const r = await bridge.printers.serialDetect(path ? [path, ...ports.map((x) => x.path).filter((x) => x !== path)] : ports.map((x) => x.path))
      if (r.found[0]) {
        setPath(r.found[0].path)
        setBaud(r.found[0].baud)
        setNote(`A printer answered on ${r.found[0].path} at ${r.found[0].baud} baud.`)
      } else {
        const busyPort = r.tried.find((x) => x.error && /in use/.test(x.error))
        setNote(busyPort ? busyPort.error! : 'No printer answered. Many printers do not answer status requests: pick the port, set the baud rate from your other POS and use Test print.')
      }
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e))
    }
    setBusy('')
  }
  const draft = () => newPrinter({ name: `Built-in printer ${path}`, kind: 'serial', comPath: path, serial: { ...defaultSerial, baud }, paper })
  const test = async () => {
    setBusy('test')
    const p = draft()
    usePrinters.getState().add(p)
    const ok = await testPrint(p)
    const err = usePrinters.getState().printers.find((x) => x.id === p.id)?.lastError
    const v = ok ? await confirmSerial(p) : null
    usePrinters.getState().remove(p.id)
    setBusy('')
    toast(v ?? { title: 'Did not print', body: err, tone: 'warn' })
    if (v) setNote(v.tone === 'success' ? `${v.body} If the page shows garbage, try another baud rate.` : v.body)
  }
  const save = () => {
    const p = draft()
    p.status = 'unknown'
    usePrinters.getState().add(p)
    onAdded(p)
  }
  return (
    <Modal open={open} onClose={onClose} title="Add the built-in printer (COM port)" footer={
      <div className="flex w-full gap-2">
        <Button onClick={test} disabled={!path || !!busy}>{busy === 'test' ? <Loader2 size={14} className="animate-spin" /> : <FileText size={14} />} Test print</Button>
        <Button tone="primary" className="ml-auto" onClick={save} disabled={!path || !!busy}><Plus size={14} /> Save printer</Button>
      </div>
    }>
      <div className="space-y-3">
        <p className="flex gap-2 rounded-xl bg-saffron-50 p-2.5 text-xs text-saffron-800"><Info size={14} className="mt-0.5 shrink-0" /> Close your other POS software first. Only one program can use a COM port at a time. Its printer settings show the port (like COM3) and baud rate to use here.</p>
        <Field label="COM port" group>
          <div className="space-y-1.5">
            {ports.map((x) => (
              <button key={x.path} onClick={() => setPath(x.path)} className={cn('flex w-full items-center gap-3 rounded-xl p-2.5 text-left ring-1', path === x.path ? 'bg-brand-50/60 ring-brand-300' : 'ring-ink-100 hover:bg-ink-50')}>
                <span className="grid size-8 place-items-center rounded-lg bg-white text-brand-600 ring-1 ring-ink-100"><Cable size={15} /></span>
                <span className="flex-1">
                  <span className="block text-sm font-bold">{x.path}</span>
                  <span className="block text-[11px] text-ink-400">{[x.chip && `${x.chip} USB-serial`, x.manufacturer].filter(Boolean).join(' · ') || 'Serial port'}</span>
                </span>
                {path === x.path && <CheckCircle2 size={16} className="text-brand-600" />}
              </button>
            ))}
            <div className="flex gap-2">
              <Button size="sm" onClick={list} disabled={!!busy}>{busy === 'list' ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Scan ports</Button>
              <Button size="sm" tone="soft" onClick={detect} disabled={!ports.length || !!busy}>{busy === 'detect' ? <Loader2 size={13} className="animate-spin" /> : <Radar size={13} />} Find printer and baud</Button>
            </div>
            <PortCheck onPick={(pp, b) => (setPath(pp), b && setBaud(b))} />
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Baud rate">
            <select className={inputCls} value={baud} onChange={(e) => setBaud(Number(e.target.value))}>{BAUD_RATES.map((b) => <option key={b} value={b}>{b}</option>)}</select>
          </Field>
          <Field label="Paper width" group>{seg([{ v: 58, label: '58 mm' }, { v: 80, label: '80 mm' }], paper, (v) => setPaper(v as 58 | 80))}</Field>
        </div>
        {note && <p className="rounded-xl bg-ink-50 p-2.5 text-xs text-ink-600">{note}</p>}
      </div>
    </Modal>
  )
}

const STYLES: { v: BillStyle; label: string; desc: string }[] = [
  { v: 'classic', label: 'Classic', desc: 'Big name, full details' },
  { v: 'compact', label: 'Compact', desc: 'Saves paper' },
  { v: 'modern', label: 'Modern', desc: 'Bold total, dotted lines' },
  { v: 'minimal', label: 'Minimal', desc: 'Items and total only' }
]

function TemplateEditor({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { tpl, set, logo, setLogo, reset } = useReceipt()
  const printers = usePrinters((s) => s.printers)
  const toast = usePos((s) => s.toast)
  const first = printers.find((p) => p.bills) ?? printers[0]
  const [paper, setPaper] = useState<58 | 80>(first?.paper ?? 80)
  const [which, setWhich] = useState<'bill' | 'kot'>('bill')
  const view = first && first.paper === paper ? first : { paper, font: 'a' as const, cols: 0 }
  const pickLogo = () => {
    const i = document.createElement('input')
    i.type = 'file'
    i.accept = 'image/*'
    i.onchange = async () => {
      const f = i.files?.[0]
      if (!f) return
      try {
        setLogo(await makeLogo(f))
        set({ logo: true })
      } catch (e) {
        toast({ title: 'Logo not added', body: e instanceof Error ? e.message : String(e), tone: 'warn' })
      }
    }
    i.click()
  }
  const t = (k: keyof ReceiptTemplate, title: string) => {
    const on = !!tpl[k]
    return (
      <button role="switch" aria-checked={on} onClick={() => set({ [k]: !on })} className={cn('flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ring-1 transition', on ? 'bg-brand-50 text-brand-700 ring-brand-200' : 'text-ink-400 ring-ink-200 hover:bg-ink-50')}>
        <span className={cn('grid size-3.5 place-items-center rounded-full', on ? 'bg-brand-500 text-white' : 'ring-1 ring-ink-300')}>{on && <CheckCircle2 size={14} />}</span>
        {title}
      </button>
    )
  }
  return (
    <Modal open={open} onClose={onClose} title="Bill and KOT template" wide footer={
      <div className="flex w-full items-center gap-2">
        <Button tone="soft" onClick={reset}>Reset</Button>
        <span className="ml-auto hidden text-xs text-ink-400 sm:block">Used by every printer on this device</span>
        <Button tone="primary" onClick={onClose}>Done</Button>
      </div>
    }>
      <div className="grid gap-5 md:grid-cols-[1fr_300px]">
        <div className="min-w-0 space-y-4">
          <Field label="Bill style" group>
            <div className="grid grid-cols-2 gap-2">
              {STYLES.map((s) => (
                <button key={s.v} onClick={() => set({ style: s.v })} className={cn('rounded-xl p-2.5 text-left ring-1 transition', tpl.style === s.v ? 'bg-brand-50/70 ring-2 ring-brand-400' : 'ring-ink-100 hover:bg-ink-50')}>
                  <span className="block text-sm font-bold">{s.label}</span>
                  <span className="block text-[11px] leading-tight text-ink-400">{s.desc}</span>
                </button>
              ))}
            </div>
          </Field>
          <div className="flex items-center gap-3 rounded-xl p-3 ring-1 ring-ink-100">
            <span className="grid h-12 w-20 place-items-center overflow-hidden rounded-lg bg-ink-50">{logo ? <img src={logo.dataUrl} alt="Logo" className="max-h-full max-w-full" /> : <Upload size={18} className="text-ink-400" />}</span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold">Logo</div>
              <div className="text-[11px] text-ink-400">Printed in black and white at the top. A simple dark logo on white prints best.</div>
            </div>
            <div className="flex flex-col gap-1">
              <Button size="sm" onClick={pickLogo}>{logo ? 'Change' : 'Upload'}</Button>
              {logo && <Button size="sm" tone="soft" onClick={() => (setLogo(null), set({ logo: false }))}>Remove</Button>}
            </div>
          </div>
          <div className="text-xs font-semibold text-ink-500">Show on the bill</div>
          <div className="-mt-2.5 flex flex-wrap gap-1.5">
            {logo && t('logo', 'Logo')}
            {t('address', 'Address')}
            {t('phone', 'Phone')}
            {t('gstin', 'GSTIN')}
            {t('fssai', 'FSSAI')}
            {t('customer', 'Customer')}
            {t('staff', 'Served by')}
            {t('rate', 'Rate column')}
            {t('taxBreakup', 'CGST + SGST')}
            {t('powered', 'Powered by BiteChez')}
            {t('qr', 'QR code')}
            {t('kotPrices', 'Prices on KOT')}
          </div>
          <div className="grid gap-2">
            <Field label="Line under the name" hint="Hindi works when the printer prints as Image."><input className={inputCls} value={tpl.header} placeholder="e.g. Pure Veg · शुद्ध शाकाहारी" onChange={(e) => set({ header: e.target.value })} /></Field>
            <Field label="Footer" hint="Empty uses the bill footer from Settings."><input className={inputCls} value={tpl.footer} placeholder="Thank you, visit again!" onChange={(e) => set({ footer: e.target.value })} /></Field>
            {tpl.qr && <Field label="QR code text or link" hint="Your UPI link, Google review link or menu link."><input className={inputCls} value={tpl.qrText} placeholder="upi://pay?pa=yourname@upi or https://g.page/r/…" onChange={(e) => set({ qrText: e.target.value })} /></Field>}
            <Field label="KOT item size" group>{seg([{ v: 'large', label: 'Large' }, { v: 'normal', label: 'Normal' }], tpl.kotSize, (v) => set({ kotSize: v as 'large' | 'normal' }))}</Field>
          </div>
          <div className="text-xs font-semibold text-ink-500">Layout</div>
          <div className="-mt-2.5 grid gap-2 sm:grid-cols-2">
            <Field label="Padding at the sides" group hint="Blank characters on the left and right of every line.">{seg([{ v: 0, label: 'None' }, { v: 1, label: '1' }, { v: 2, label: '2' }, { v: 3, label: '3' }, { v: 4, label: '4' }], tpl.padding ?? 0, (v) => set({ padding: v }))}</Field>
            <Field label="Shop name" group>{seg([{ v: 'large', label: 'Large' }, { v: 'normal', label: 'Normal' }], tpl.nameSize ?? 'large', (v) => set({ nameSize: v as 'large' | 'normal' }))}</Field>
            <Field label="Space at the top" group>{seg([{ v: 0, label: 'None' }, { v: 1, label: '1 line' }, { v: 2, label: '2' }, { v: 3, label: '3' }], tpl.topSpace ?? 0, (v) => set({ topSpace: v }))}</Field>
            <Field label="Space before the cut" group>{seg([{ v: 0, label: 'None' }, { v: 1, label: '1 line' }, { v: 3, label: '3' }, { v: 5, label: '5' }], tpl.bottomSpace ?? 1, (v) => set({ bottomSpace: v }))}</Field>
            <Field label="Item text on the bill" group>{seg([{ v: 'normal', label: 'Normal' }, { v: 'large', label: 'Tall' }], tpl.itemSize ?? 'normal', (v) => set({ itemSize: v as 'normal' | 'large' }))}</Field>
          </div>
        </div>
        <div className="min-w-0">
          <div className="mb-1.5 grid grid-cols-2 gap-2">
            {seg([{ v: 58, label: '58 mm' }, { v: 80, label: '80 mm' }], paper, (v) => setPaper(v as 58 | 80))}
            {seg([{ v: 'bill', label: 'Bill' }, { v: 'kot', label: 'KOT' }], which, setWhich)}
          </div>
          <ReceiptPreview p={view} which={which} tpl={tpl} />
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
    } else if (isNative) {
      setBusy(true)
      ok = !(await nativeStatus({ kind: 'lan', host: host.trim(), port: Number(port) || 9100 })).problem
      setBusy(false)
    }
    const via = isNative ? { via: 'native' as const } : !isDesktop && useBridge.getState().state === 'paired' ? { via: 'bridge' as const } : {}
    const p = newPrinter({ name: name.trim() || 'Printer', kind: 'lan', host: host.trim(), port: Number(port) || 9100, ...via, status: ok === null ? 'unknown' : ok ? 'ready' : 'error', lastError: ok === false ? 'Not reachable yet. Check the IP and that the printer is on the same network.' : undefined })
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
        {!isDesktop && !isNative && <p className="rounded-xl bg-saffron-50 p-2.5 text-xs text-saffron-800">This browser cannot send to network printers. The printer is saved and will print from the BiteChez desktop app.</p>}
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
