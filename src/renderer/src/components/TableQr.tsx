import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'motion/react'
import QRCode from 'qrcode'
import { Printer, ExternalLink, Download, Wifi } from 'lucide-react'
import { qrBaseUrl, qrApiUrl } from '@/lib/qr'
import { isDesktop, printNow } from '@/lib/platform'
import { Modal, Button, Segmented } from './ui'
import { floors, type DiningTable } from '@/data/seed'

export function TableQrModal({ open, onClose, tables }: { open: boolean; onClose: () => void; tables: DiningTable[] }) {
  const [floor, setFloor] = useState(floors[0])
  const [base, setBase] = useState('')
  const [codes, setCodes] = useState<Record<string, string>>({})
  const [printing, setPrinting] = useState(false)
  // Hosted API first; if it can't be reached (offline, blocked) fall back to the code made on this device.
  const [apiDown, setApiDown] = useState(false)
  const src = (id: string) => (apiDown || !navigator.onLine ? codes[id] : qrApiUrl(`${base}#/qr/${id}`, { size: 360 }))
  const list = tables.filter((t) => t.floor === floor)

  useEffect(() => {
    if (open) qrBaseUrl().then(setBase)
  }, [open])

  useEffect(() => {
    if (!base) return
    Promise.all(tables.map(async (t) => [t.id, await QRCode.toDataURL(`${base}#/qr/${t.id}`, { margin: 1, width: 360, color: { dark: '#0b4d31', light: '#ffffff' } })] as const)).then((e) => setCodes(Object.fromEntries(e)))
  }, [base, tables])

  const printAll = async () => {
    setPrinting(true)
    await new Promise((r) => setTimeout(r, 80))
    await printNow()
    setPrinting(false)
  }

  return (
    <Modal open={open} onClose={onClose} title="Table QR codes" wide>
      <p className="mb-3 text-sm text-ink-500">Guests scan to see the live menu, order, call a waiter or ask for the bill. Orders land in Kitchen OS automatically.</p>
      {isDesktop ? (
        <div className="mb-3 flex items-start gap-2 rounded-xl bg-brand-50 p-3 text-xs text-brand-800 ring-1 ring-brand-100"><Wifi size={14} className="mt-0.5 shrink-0" /> Served from this counter over the restaurant Wi-Fi at <b className="font-mono">{base}</b>. Works without internet; guests must be on the same Wi-Fi.</div>
      ) : (
        <div className="mb-3 rounded-xl bg-saffron-50 p-3 text-xs text-saffron-600 ring-1 ring-saffron-100">Web preview: open a code in another tab of this browser to try ordering. In the restaurant, the desktop app serves these pages over Wi-Fi.</div>
      )}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segmented id="qr-floor" value={floor} onChange={setFloor} options={floors.map((f) => ({ value: f, label: f }))} />
        <Button tone="primary" className="ml-auto" onClick={printAll}><Printer size={16} /> Print {floor}</Button>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {list.map((t, i) => (
          <motion.div key={t.id} initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: i * 0.03 }} className="rounded-2xl bg-white p-3 text-center ring-1 ring-ink-100">
            {base && src(t.id) ? <img src={src(t.id)} onError={() => setApiDown(true)} loading="lazy" width={144} height={144} alt={`QR for table ${t.id}`} className="mx-auto aspect-square w-full max-w-36 rounded-lg" /> : <div className="mx-auto aspect-square w-full max-w-36 animate-pulse rounded-lg bg-ink-100" />}
            <div className="mt-1.5 font-extrabold">Table {t.name}</div>
            <div className="mt-2 flex justify-center gap-1.5">
              <a href={`${base}#/qr/${t.id}`} target="_blank" rel="noreferrer" className="grid size-8 place-items-center rounded-lg bg-ink-50 text-ink-600 hover:bg-ink-100" title="Open ordering page"><ExternalLink size={14} /></a>
              {codes[t.id] && <a href={codes[t.id]} download={`bitechez-table-${t.id}.png`} className="grid size-8 place-items-center rounded-lg bg-ink-50 text-ink-600 hover:bg-ink-100" title="Download PNG"><Download size={14} /></a>}
            </div>
          </motion.div>
        ))}
      </div>
      {printing &&
        createPortal(
          <div id="print-area" style={{ width: '100%' }}>
            {list.map((t) => (
              <div key={t.id} style={{ breakAfter: 'page', textAlign: 'center', padding: '6mm 0' }}>
                <div style={{ fontSize: 20, fontWeight: 800, fontFamily: 'sans-serif' }}>BiteChez</div>
                <div style={{ fontSize: 13, fontFamily: 'sans-serif' }}>Scan to order · Table {t.name}</div>
                <img src={src(t.id) ?? codes[t.id]} style={{ width: '60mm', margin: '4mm auto', display: 'block' }} />
                <div style={{ fontSize: 11, fontFamily: 'sans-serif' }}>Menu · Order · Call waiter · Get bill</div>
              </div>
            ))}
          </div>,
          document.body
        )}
    </Modal>
  )
}
