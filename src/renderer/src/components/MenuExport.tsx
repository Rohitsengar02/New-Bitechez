import { useState } from 'react'
import { FileSpreadsheet, FileJson, Loader2, Download } from 'lucide-react'
import { usePos } from '@/store/pos'
import { useOps } from '@/store/ops'
import { Modal } from '@/components/ui'
import { buildMenuFile, menuSheetRows } from '@/lib/menuImport'
import { downloadXlsx } from '@/lib/exporters'
import { downloadBlob } from '@/lib/billPdf'
import { apiBase } from '@/lib/api'
import { cn } from '@/lib/format'

// Downloads the whole menu in one file: every category and item with prices, variations, add-ons, photo links,
// GST and stock. Both files import straight back through Import, on this outlet or another one.

const stamp = () => new Date().toISOString().slice(0, 10)
const safe = (s: string) => s.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 40) || 'BiteChez'

export function MenuExport({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { menu, categories, toast } = usePos()
  const outlet = useOps((s) => s.outlet.name)
  const [busy, setBusy] = useState<'' | 'xlsx' | 'json'>('')
  const photos = menu.filter((m) => m.image).length
  const base = apiBase()

  const run = async (kind: 'xlsx' | 'json') => {
    setBusy(kind)
    try {
      const name = `${safe(outlet)}-menu-${stamp()}`
      if (kind === 'json') {
        const f = buildMenuFile(categories, menu, { outlet, base })
        downloadBlob(new Blob([JSON.stringify(f, null, 2)], { type: 'application/json' }), `${name}.json`)
      } else {
        await downloadXlsx(name, [{ name: 'Menu', rows: menuSheetRows(categories, menu, base), widths: [18, 28, 9, 26, 26, 12, 10, 34, 12, 10, 8, 10, 46, 14, 10, 10] }])
      }
      toast({ title: 'Menu exported', body: `${menu.length} items in ${categories.length} categories`, tone: 'success' })
      onClose()
    } catch {
      toast({ title: 'Export failed', body: 'Please try again.', tone: 'warn' })
    } finally {
      setBusy('')
    }
  }

  const options = [
    { kind: 'xlsx' as const, icon: <FileSpreadsheet size={22} />, title: 'Excel sheet', ext: '.xlsx', body: 'One row per dish with category, prices, variations, add-ons, photo link, GST and stock. Edit it in Excel or Google Sheets and import it back.' },
    { kind: 'json' as const, icon: <FileJson size={22} />, title: 'Complete menu file', ext: '.json', body: 'An exact copy of the menu, category icons and order included. Import it on another outlet to set up the same menu in one go, with its photos.' }
  ]

  return (
    <Modal open={open} onClose={onClose} title="Export full menu">
      <div className="space-y-3">
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-600">
          <span><b className="tabular-nums text-ink-900">{categories.length}</b> categories</span>
          <span><b className="tabular-nums text-ink-900">{menu.length}</b> items</span>
          <span><b className="tabular-nums text-ink-900">{photos}</b> with photos</span>
        </div>
        {options.map((o) => (
          <button
            key={o.kind}
            disabled={!!busy || !menu.length}
            onClick={() => void run(o.kind)}
            className={cn('flex w-full items-start gap-3 rounded-2xl p-4 text-left ring-1 ring-ink-100 transition hover:bg-brand-50/50 hover:ring-brand-200 disabled:opacity-60', busy === o.kind && 'bg-brand-50 ring-brand-200')}
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-600">{busy === o.kind ? <Loader2 size={22} className="animate-spin" /> : o.icon}</span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2 font-bold text-ink-800">{o.title} <span className="rounded-md bg-ink-100 px-1.5 py-0.5 text-[11px] font-semibold text-ink-500">{o.ext}</span></span>
              <span className="mt-0.5 block text-xs leading-relaxed text-ink-500">{o.body}</span>
            </span>
            <Download size={18} className="mt-1 shrink-0 text-ink-400" />
          </button>
        ))}
      </div>
    </Modal>
  )
}
