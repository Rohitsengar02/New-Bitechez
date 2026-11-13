import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { Monitor, RefreshCw, Download, HardDriveDownload, FolderOpen, Power, Maximize, ShieldCheck, CheckCircle2, AlertTriangle, Rocket, Keyboard } from 'lucide-react'
import { usePos } from '@/store/pos'
import { Button, Toggle, SectionTitle, Badge } from '@/components/ui'
import { cn } from '@/lib/format'
import { desktop, type DesktopInfo, type DesktopPrefs, type UpdateState } from '@/lib/platform'

export const RELEASES_URL = 'https://github.com/Rohitsengar02/New-Bitechez/releases/latest'

function Row({ icon, title, desc, children }: { icon: React.ReactNode; title: string; desc: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 py-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-ink-50 text-ink-600">{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold">{title}</div>
        <div className="text-xs text-ink-400">{desc}</div>
      </div>
      {children}
    </div>
  )
}

const updateText: Record<UpdateState['status'], string> = {
  idle: 'Checks automatically every 4 hours',
  checking: 'Checking for a new version…',
  available: 'New version found',
  none: 'You have the latest version',
  downloading: 'Downloading update…',
  ready: 'Update downloaded',
  error: 'Could not check for updates',
  dev: 'Updates run in the installed app only'
}

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`
}

export function DeviceSettings() {
  const pos = usePos()
  const [info, setInfo] = useState<DesktopInfo | null>(null)
  const [busy, setBusy] = useState<'' | 'backup' | 'check'>('')

  useEffect(() => {
    if (!desktop) return
    desktop.info().then(setInfo)
    return desktop.onUpdate((u) => setInfo((i) => (i ? { ...i, update: u } : i)))
  }, [])

  if (!desktop) {
    return (
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card flex flex-col items-start gap-3 p-5">
          <span className="grid size-12 place-items-center rounded-2xl bg-brand-50 text-brand-600"><Monitor size={22} /></span>
          <div>
            <div className="text-base font-bold">Get BiteChez for Windows</div>
            <p className="mt-1 text-sm text-ink-500">The desktop app works without internet, keeps data in an encrypted database, prints silently to thermal printers, opens the cash drawer and updates itself.</p>
          </div>
          <a href={RELEASES_URL} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand-500 px-4 text-sm font-semibold text-white hover:bg-brand-600"><Download size={16} /> Download installer</a>
          <p className="text-xs text-ink-400">Windows 10 or 11, 64-bit. About 100 MB.</p>
        </div>
        <div className="card p-5">
          <SectionTitle icon={<Rocket size={16} />}>Setting up the counter PC</SectionTitle>
          <ol className="mt-1 space-y-2.5 text-sm text-ink-600">
            {['Run BiteChez-POS-Setup.exe and pick where to install.', 'Sign in with your PIN. Demo PIN is 1234.', 'Settings › Outlet & bill: add GSTIN, FSSAI and bill footer.', 'Printers: pick the thermal printer for bills and KOTs.', 'Settings › This PC: turn on Counter mode to run full screen.'].map((s, i) => (
              <li key={i} className="flex gap-2.5"><span className="grid size-5 shrink-0 place-items-center rounded-full bg-brand-50 text-[11px] font-bold text-brand-700">{i + 1}</span>{s}</li>
            ))}
          </ol>
        </div>
      </div>
    )
  }

  if (!info) return <div className="card h-64 animate-pulse" />

  const setPref = async (k: keyof DesktopPrefs, v: boolean) => {
    const prefs = await desktop!.set(k, v)
    setInfo({ ...info, prefs })
  }
  const backup = async () => {
    setBusy('backup')
    try {
      await desktop!.backup()
      const fresh = await desktop!.info()
      setInfo(fresh)
      pos.log('Database backup', 'Manual backup to Documents\\BiteChez Backups')
      pos.toast({ title: 'Backup saved', body: 'Documents › BiteChez Backups', tone: 'success' })
    } catch {
      pos.toast({ title: 'Backup failed', body: 'Check free disk space and try again.', tone: 'warn' })
    }
    setBusy('')
  }
  const check = async () => {
    setBusy('check')
    const update = await desktop!.checkUpdate()
    setInfo({ ...info, update })
    setBusy('')
  }
  const u = info.update

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="card p-4">
        <SectionTitle icon={<RefreshCw size={16} />}>Version & updates</SectionTitle>
        <div className="flex items-center gap-3 rounded-xl bg-ink-50 p-3">
          <img src="./icon.png" alt="" className="size-11 rounded-xl" onError={(e) => (e.currentTarget.style.display = 'none')} />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold">BiteChez POS {info.version}</div>
            <div className={cn('flex items-center gap-1.5 text-xs', u.status === 'error' ? 'text-rose-500' : u.status === 'ready' ? 'text-brand-600' : 'text-ink-400')}>
              {u.status === 'ready' ? <CheckCircle2 size={13} /> : u.status === 'error' ? <AlertTriangle size={13} /> : null}
              {updateText[u.status]}{u.version && (u.status === 'ready' || u.status === 'downloading') ? ` · v${u.version}` : ''}
            </div>
          </div>
          {u.status === 'ready' ? (
            <Button tone="primary" size="sm" onClick={() => desktop!.installUpdate()}><Power size={14} /> Restart</Button>
          ) : (
            <Button size="sm" disabled={busy === 'check' || u.status === 'dev' || u.status === 'downloading'} onClick={check}><RefreshCw size={14} className={cn(busy === 'check' && 'animate-spin')} /> Check</Button>
          )}
        </div>
        {u.status === 'downloading' && (
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-ink-100">
            <motion.div className="h-full rounded-full bg-brand-500" animate={{ width: `${u.percent ?? 0}%` }} />
          </div>
        )}
        {u.status === 'error' && u.error && <p className="mt-2 truncate text-xs text-ink-400" title={u.error}>{u.error}</p>}
        <div className="divide-y divide-ink-100">
          <Row icon={<Download size={16} />} title="Install updates automatically" desc="Downloads in the background and installs when the app is closed for the night.">
            <Toggle on={info.prefs.autoUpdate} onChange={(v) => setPref('autoUpdate', v)} label="Auto update" />
          </Row>
        </div>
      </div>

      <div className="card p-4">
        <SectionTitle icon={<Monitor size={16} />}>This counter PC</SectionTitle>
        <div className="divide-y divide-ink-100">
          <Row icon={<Power size={16} />} title="Start with Windows" desc="Opens BiteChez when the PC turns on, so the counter is ready.">
            <Toggle on={info.prefs.launchAtLogin} onChange={(v) => setPref('launchAtLogin', v)} label="Start with Windows" />
          </Row>
          <Row icon={<Maximize size={16} />} title="Counter mode" desc="Full screen with no window bar. Press F11 to leave for a moment.">
            <Toggle on={info.prefs.counterMode} onChange={(v) => setPref('counterMode', v)} label="Counter mode" />
          </Row>
          <Row icon={<Keyboard size={16} />} title="One copy only" desc="Opening BiteChez again brings the running window forward.">
            <Badge tone="green">On</Badge>
          </Row>
        </div>
      </div>

      <div className="card p-4 lg:col-span-2">
        <SectionTitle icon={<HardDriveDownload size={16} />} right={<Button size="sm" tone="primary" disabled={busy === 'backup'} onClick={backup}><HardDriveDownload size={14} /> {busy === 'backup' ? 'Saving…' : 'Back up now'}</Button>}>Database backups</SectionTitle>
        <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
          <div className="divide-y divide-ink-100">
            <Row icon={<ShieldCheck size={16} />} title="Daily backup" desc={`One encrypted copy a day, the last ${info.prefs.backupKeep} are kept.`}>
              <Toggle on={info.prefs.backupDaily} onChange={(v) => setPref('backupDaily', v)} label="Daily backup" />
            </Row>
            <div className="flex flex-wrap gap-2 pt-3">
              <Button size="sm" onClick={() => desktop!.open('backups')}><FolderOpen size={14} /> Open backups folder</Button>
              <Button size="sm" tone="ghost" onClick={() => desktop!.open('data')}><FolderOpen size={14} /> Open data folder</Button>
            </div>
            <p className="pt-3 text-xs text-ink-400">Backups stay encrypted with this PC's key. To move to a new PC, use Data › Download backup (.json).</p>
          </div>
          <div className="rounded-xl bg-ink-50 p-2">
            {info.backups.length === 0 ? (
              <div className="grid h-full min-h-24 place-items-center text-xs text-ink-400">No backups yet. The first one runs a minute after start.</div>
            ) : (
              info.backups.map((b) => (
                <div key={b.name} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs">
                  <HardDriveDownload size={14} className="text-ink-400" />
                  <span className="min-w-0 flex-1 truncate font-mono text-ink-600">{b.name}</span>
                  <span className="text-ink-400 tabular">{(b.size / 1024 / 1024).toFixed(1)} MB</span>
                  <span className="w-20 text-right text-ink-500">{ago(b.at)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

/** Small top-bar pill that appears once an update has downloaded. */
export function UpdatePill() {
  const [u, setU] = useState<UpdateState | null>(null)
  useEffect(() => {
    if (!desktop) return
    desktop.info().then((i) => setU(i.update))
    return desktop.onUpdate(setU)
  }, [])
  if (!desktop || u?.status !== 'ready') return null
  return (
    <motion.button initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} onClick={() => desktop!.installUpdate()} className="hidden h-9 items-center gap-1.5 rounded-xl bg-brand-50 px-3 text-xs font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-100 sm:flex" title={`Restart to install v${u.version}`}>
      <RefreshCw size={14} /> Update ready
    </motion.button>
  )
}
