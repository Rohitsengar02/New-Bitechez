import { useEffect, useState } from 'react'
import { Cable, Loader2, Link2, RefreshCw, Trash2, CheckCircle2, Radar } from 'lucide-react'
import { Badge, Button, Toggle, inputCls } from '@/components/ui'
import { bridge, isDesktop, isNative, type BridgeInfo } from '@/lib/platform'
import { useBridge } from '@/lib/printBridge'
import { usePos } from '@/store/pos'

/**
 * Print bridge settings. In the desktop app: turn the bridge on and pair browsers. In a browser: connect to the
 * desktop app on this computer, so this browser can print silently to its LAN, COM and installed printers.
 */
export function PrintBridgeCard({ onScan }: { onScan: () => void }) {
  if (isNative) return null
  return isDesktop ? (bridge?.printers?.bridge ? <DesktopSide /> : null) : <BrowserSide onScan={onScan} />
}

function DesktopSide() {
  const api = bridge!.printers!.bridge!
  const toast = usePos((s) => s.toast)
  const [info, setInfo] = useState<BridgeInfo | null>(null)
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    void api.info().then(setInfo)
    return api.onChange(() => void api.info().then(setInfo))
  }, [api])
  useEffect(() => {
    if (!info?.code) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [info?.code])
  if (!info) return null
  const left = info.code ? Math.max(0, Math.round((info.code.until - now) / 1000)) : 0
  const pair = async () => {
    await api.code()
    setInfo(await api.info())
    setNow(Date.now())
  }
  return (
    <div className="card p-4">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-brand-50 text-brand-600"><Link2 size={18} /></span>
        <div className="min-w-0 flex-1">
          <div className="font-bold">Print bridge</div>
          <div className="text-xs text-ink-400">Lets BiteChez in a browser on this computer print to these printers</div>
        </div>
        <Toggle on={info.enabled} onChange={async (v) => setInfo(await api.set(v))} label="Print bridge" />
      </div>
      {info.enabled && (
        <div className="mt-3 space-y-2">
          {info.running ? (
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-500">
              <Badge tone="green" dot>On</Badge> Port {info.port} on this computer only · {info.jobs} printed since start
            </div>
          ) : (
            <div className="rounded-xl bg-rose-50 p-2.5 text-xs text-rose-700">{info.error || 'The bridge could not start.'}</div>
          )}
          {info.code && left > 0 ? (
            <div className="rounded-xl bg-saffron-50 p-3 text-center">
              <div className="text-xs text-saffron-800">In the browser, open Printers and enter</div>
              <div className="my-1 text-3xl font-extrabold tracking-[0.3em] text-ink-900 tabular">{info.code.value}</div>
              <div className="text-[11px] text-saffron-700">Valid for {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</div>
            </div>
          ) : (
            <Button size="sm" tone="soft" onClick={pair} disabled={!info.running}><Link2 size={13} /> Pair a browser</Button>
          )}
          {info.paired.length > 0 && (
            <div className="space-y-1">
              {info.paired.map((p) => (
                <div key={p.id} className="flex items-center gap-2 rounded-lg bg-ink-50 px-2.5 py-1.5 text-xs">
                  <CheckCircle2 size={13} className="text-brand-600" />
                  <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
                  <span className="text-ink-400">{p.lastUsed ? `used ${new Date(p.lastUsed).toLocaleDateString('en-IN')}` : 'not used yet'}</span>
                  <button aria-label={`Remove ${p.name}`} onClick={async () => (setInfo(await api.forget(p.id)), toast({ title: `${p.name} can no longer print here`, tone: 'info' }))} className="grid size-6 place-items-center rounded-md text-ink-400 hover:bg-white hover:text-rose-500"><Trash2 size={12} /></button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function BrowserSide({ onScan }: { onScan: () => void }) {
  const { state, version, check, pair, unpair } = useBridge()
  const toast = usePos((s) => s.toast)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (state === 'unknown') void check()
  }, [state, check])
  const doPair = async () => {
    setBusy(true)
    try {
      await pair(code.trim())
      setCode('')
      toast({ title: 'Connected to the desktop app', body: 'Find printers to add the ones it can reach.', tone: 'success' })
    } catch (e) {
      toast({ title: 'Not paired', body: e instanceof Error ? e.message : String(e), tone: 'warn' })
    }
    setBusy(false)
  }
  return (
    <div className="card p-4">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-brand-50 text-brand-600"><Cable size={18} /></span>
        <div className="min-w-0 flex-1">
          <div className="font-bold">Silent printing</div>
          <div className="text-xs text-ink-400">Through the BiteChez desktop app on this computer</div>
        </div>
        {state === 'paired' && <Badge tone="green" dot>Connected</Badge>}
      </div>
      <div className="mt-3 text-xs leading-relaxed text-ink-500">
        {state === 'checking' || state === 'unknown' ? (
          <span className="flex items-center gap-2"><Loader2 size={13} className="animate-spin" /> Looking for the desktop app…</span>
        ) : state === 'missing' ? (
          <div className="space-y-2">
            <p>Browsers can't reach Wi-Fi, LAN, COM or USB-driver printers by themselves. Install the BiteChez desktop app on this computer, open Printers there and turn on <b>Print bridge</b>. This browser then prints through it without a print dialog.</p>
            <Button size="sm" onClick={() => void check()}><RefreshCw size={13} /> Check again</Button>
          </div>
        ) : state === 'unpaired' ? (
          <div className="space-y-2">
            <p>The desktop app is running{version ? ` (version ${version})` : ''}. In it, open Printers, press <b>Pair a browser</b> and type the code here.</p>
            <div className="flex gap-2">
              <input className={inputCls} inputMode="numeric" maxLength={6} placeholder="6-digit code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
              <Button tone="primary" onClick={doPair} disabled={busy || code.length !== 6}>{busy ? <Loader2 size={14} className="animate-spin" /> : 'Pair'}</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <p>Printing through BiteChez desktop {version}. Printers you add from its scan print silently from this browser.</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" tone="primary" onClick={onScan}><Radar size={13} /> Find printers</Button>
              <Button size="sm" tone="soft" onClick={unpair}>Disconnect</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
