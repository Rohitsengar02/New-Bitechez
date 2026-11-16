import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Upload, FileSpreadsheet, ClipboardPaste, Download, Loader2, ChevronDown, ArrowLeft, Check, AlertTriangle } from 'lucide-react'
import { usePos } from '@/store/pos'
import { Modal, Button, Badge, Toggle, VegDot, Field, inputCls, Segmented } from '@/components/ui'
import { ACCEPT, FORMATS, FIELDS, readMenuFile, readPasted, detectColumns, buildDrafts, planImport, templateCsv, type SheetIn, type Mapping, type Draft, type Field as F } from '@/lib/menuImport'
import { inr, cn } from '@/lib/format'

const ALL = '__all__'
const colName = (i: number) => (i < 26 ? String.fromCharCode(65 + i) : 'A' + String.fromCharCode(65 + i - 26))

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob([templateCsv()], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'BiteChez-menu-template.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export function MenuImport({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { menu, categories, importMenu, toast, requestApproval } = usePos()
  const [mode, setMode] = useState<'file' | 'paste'>('file')
  const [source, setSource] = useState('')
  const [sheets, setSheets] = useState<SheetIn[] | null>(null)
  const [sheet, setSheet] = useState(ALL)
  const [maps, setMaps] = useState<Record<string, { headerRow: number; map: Mapping }>>({})
  const [defaultCategory, setDefaultCategory] = useState('')
  const [updateExisting, setUpdateExisting] = useState(true)
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [paste, setPaste] = useState('')
  const [drag, setDrag] = useState(false)
  const [showCols, setShowCols] = useState(false)
  const [editing, setEditing] = useState<number | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setSheets(null); setErr(''); setPaste(''); setSource(''); setEditing(null); setShowCols(false); setMode('file')
  }, [open])

  const load = (list: SheetIn[], name: string) => {
    if (!list.length || !list.some((s) => s.rows.length > 1 || (s.rows.length === 1 && s.rows[0].length > 1)))
      throw new Error('No menu rows found. Each line needs at least a dish name and a price.')
    const m: typeof maps = {}
    for (const s of list) m[s.name] = detectColumns(s.rows)
    setMaps(m)
    setSheets(list)
    setSheet(list.length > 1 ? ALL : list[0].name)
    setSource(name)
    setDefaultCategory(categories[0]?.name ?? 'Main Course')
    setErr('')
  }
  const onFile = async (file?: File | null) => {
    if (!file) return
    setBusy(true); setErr('')
    try { load(await readMenuFile(file), file.name) } catch (e) { setErr(e instanceof Error ? e.message : 'Could not read this file.') }
    setBusy(false)
    if (fileRef.current) fileRef.current.value = ''
  }
  const onPaste = () => {
    try { load(readPasted(paste), 'Pasted menu') } catch (e) { setErr(e instanceof Error ? e.message : 'Could not read the text.') }
  }

  const active = useMemo(() => (sheets ? (sheet === ALL ? sheets : sheets.filter((s) => s.name === sheet)) : []), [sheets, sheet])
  useEffect(() => {
    if (!sheets) return
    const multi = sheets.length > 1
    setDrafts(active.flatMap((s) => buildDrafts(s, maps[s.name]?.headerRow ?? -1, maps[s.name]?.map ?? {}, { useSheetAsCategory: multi, defaultCategory: defaultCategory.trim() }, menu)))
    setEditing(null)
    // menu is read once per rebuild; edits in this dialog should not be thrown away when it changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheets, active, maps, defaultCategory])

  const valid = drafts.filter((d) => d.include && !d.problem)
  const willAdd = valid.filter((d) => !d.matchId).length
  const willUpdate = updateExisting ? valid.filter((d) => d.matchId).length : 0
  const problems = drafts.filter((d) => d.problem).length
  const catNames = new Set(categories.map((c) => c.name.toLowerCase()))
  const newCats = new Set(valid.filter((d) => (updateExisting || !d.matchId) && !catNames.has(d.category.toLowerCase())).map((d) => d.category.toLowerCase())).size
  const total = willAdd + willUpdate

  const edit = (i: number, p: Partial<Draft>) =>
    setDrafts((ds) => ds.map((d, j) => {
      if (j !== i) return d
      const n = { ...d, ...p }
      n.problem = !n.price ? 'No price' : n.name.trim().length < 2 ? 'Name too short' : !n.category.trim() ? 'No category' : undefined
      return n
    }))

  const doImport = async () => {
    if (!total) return
    if (!(await requestApproval('menu.edit', `Import ${total} menu items`))) return
    const plan = planImport(drafts, categories, menu, updateExisting)
    importMenu(plan.newCats, plan.adds, plan.updates)
    toast({ title: `Menu imported`, body: `${plan.adds.length} added${plan.updates.length ? `, ${plan.updates.length} updated` : ''}${plan.newCats.length ? `, ${plan.newCats.length} new ${plan.newCats.length === 1 ? 'category' : 'categories'}` : ''}`, tone: 'success' })
    onClose()
  }

  // One map shared by the selected sheet, or the first sheet when all are shown.
  const mapSheet = active[0]
  const cur = mapSheet ? maps[mapSheet.name] : undefined
  const headers = mapSheet ? (cur && cur.headerRow >= 0 ? mapSheet.rows[cur.headerRow] : mapSheet.rows[0]) ?? [] : []
  const width = mapSheet ? Math.max(...mapSheet.rows.slice(0, 50).map((r) => r.length)) : 0
  const setCol = (f: F, v: string) =>
    setMaps((m) => {
      const out = { ...m }
      for (const s of sheet === ALL ? sheets ?? [] : active) {
        const x = { ...(out[s.name]?.map ?? {}) }
        if (v === '') delete x[f]
        else x[f] = Number(v)
        out[s.name] = { headerRow: out[s.name]?.headerRow ?? -1, map: x }
      }
      return out
    })
  const found = FIELDS.filter((f) => cur?.map[f.key] !== undefined).map((f) => f.label)

  const footer = sheets ? (
    <div className="flex items-center gap-2">
      <Button onClick={() => setSheets(null)}><ArrowLeft size={16} /> <span className="hidden sm:inline">Choose another</span></Button>
      <div className="min-w-0 flex-1 truncate text-right text-xs text-ink-500">
        {willAdd} new{willUpdate ? ` · ${willUpdate} update` : ''}{newCats ? ` · ${newCats} new ${newCats === 1 ? 'category' : 'categories'}` : ''}
      </div>
      <Button tone="primary" disabled={!total} onClick={doImport}><Check size={16} /> Import {total || ''}</Button>
    </div>
  ) : undefined

  // Portaled so the dialog centres on the window rather than the animated page; z-45 keeps the manager PIN prompt above it.
  return createPortal(
    <div className="relative z-[45]">
    <Modal open={open} onClose={onClose} wide title={sheets ? <span className="flex items-center gap-2"><FileSpreadsheet size={18} className="text-brand-600" /><span className="max-w-[16rem] truncate">{source}</span></span> : 'Import menu'} footer={footer}>
      {!sheets ? (
        <div className="space-y-4">
          <Segmented id="menu-import-mode" value={mode} onChange={(v) => { setMode(v); setErr('') }} options={[{ value: 'file', label: <span className="flex items-center gap-1.5"><Upload size={14} /> Upload file</span> }, { value: 'paste', label: <span className="flex items-center gap-1.5"><ClipboardPaste size={14} /> Paste text</span> }]} />
          {mode === 'file' ? (
            <label
              onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); void onFile(e.dataTransfer.files?.[0]) }}
              className={cn('flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-10 text-center transition', drag ? 'border-brand-400 bg-brand-50' : 'border-ink-200 hover:border-brand-300 hover:bg-brand-50/40')}
            >
              <input ref={fileRef} type="file" accept={ACCEPT} className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
              <div className="grid size-12 place-items-center rounded-2xl bg-brand-50 text-brand-600">{busy ? <Loader2 size={22} className="animate-spin" /> : <Upload size={22} />}</div>
              <div className="font-bold text-ink-800">{busy ? 'Reading your menu…' : 'Drop your menu file here or tap to choose'}</div>
              <div className="flex flex-wrap justify-center gap-1.5">{FORMATS.filter((f) => f !== 'Paste').map((f) => <Badge key={f}>{f}</Badge>)}</div>
              <div className="max-w-sm text-xs text-ink-400">Exports from Petpooja, Zomato, Swiggy or any other POS work too. Columns are matched automatically.</div>
            </label>
          ) : (
            <div className="space-y-2">
              <textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={9} placeholder={'STARTERS\nPaneer Tikka 280\nChicken Tikka 320\n\nMAIN COURSE\nDal Makhani 180 / 280\n\nor copy rows straight from Excel or Google Sheets'} className={cn(inputCls, 'h-auto py-2 font-mono text-[13px] leading-relaxed')} />
              <div className="flex justify-end"><Button tone="primary" disabled={!paste.trim()} onClick={onPaste}>Read menu</Button></div>
            </div>
          )}
          {err && <div className="flex items-start gap-2 rounded-xl bg-rose-50 px-3 py-2.5 text-sm text-rose-700"><AlertTriangle size={16} className="mt-0.5 shrink-0" />{err}</div>}
          <div className="flex flex-col gap-3 rounded-2xl bg-ink-50 p-4 sm:flex-row sm:items-center">
            <div className="flex-1 text-sm">
              <div className="font-semibold text-ink-800">Starting from scratch?</div>
              <div className="text-xs text-ink-500">Fill the template in Excel or Google Sheets. Use Half and Full price columns for portions, and write add-ons as Extra cheese:30.</div>
            </div>
            <Button onClick={downloadTemplate}><Download size={16} /> Template</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {sheets.length > 1 && (
            <Segmented id="menu-import-sheet" size="sm" value={sheet} onChange={setSheet} options={[{ value: ALL, label: 'All sheets' }, ...sheets.map((s) => ({ value: s.name, label: s.name }))]} />
          )}

          <div className="rounded-2xl ring-1 ring-ink-100">
            <button onClick={() => setShowCols((v) => !v)} className="flex w-full items-center gap-2 px-3 py-2.5 text-left">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-ink-800">Columns</div>
                <div className="truncate text-xs text-ink-500">{found.length ? `Found ${found.join(', ')}` : 'Choose which column has the item name and price'}</div>
              </div>
              <ChevronDown size={16} className={cn('text-ink-400 transition', showCols && 'rotate-180')} />
            </button>
            <AnimatePresence initial={false}>
              {showCols && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                  <div className="grid grid-cols-2 gap-2 border-t border-ink-100 p-3 sm:grid-cols-3">
                    {FIELDS.map((f) => (
                      <Field key={f.key} label={f.label}>
                        <select value={cur?.map[f.key] ?? ''} onChange={(e) => setCol(f.key, e.target.value)} className={cn(inputCls, 'h-9 text-[13px]')}>
                          <option value="">Not in file</option>
                          {[...Array(width).keys()].map((i) => <option key={i} value={i}>{colName(i)}{headers[i] ? ` · ${String(headers[i]).slice(0, 24)}` : ''}</option>)}
                        </select>
                      </Field>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <Field label="Category for rows without one">
              <input list="menu-import-cats" value={defaultCategory} onChange={(e) => setDefaultCategory(e.target.value)} className={inputCls} />
              <datalist id="menu-import-cats">{categories.map((c) => <option key={c.id} value={c.name} />)}</datalist>
            </Field>
            <label className="flex h-10 items-center gap-2 rounded-xl px-1 text-sm text-ink-700">
              <Toggle on={updateExisting} onChange={setUpdateExisting} label="Update existing items" /> Update dishes already on the menu
            </label>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <Badge tone="green">{willAdd} new</Badge>
            {valid.some((d) => d.matchId) && <Badge tone={updateExisting ? 'amber' : 'gray'}>{valid.filter((d) => d.matchId).length} already on menu{updateExisting ? '' : ' · skipped'}</Badge>}
            {problems > 0 && <Badge tone="red">{problems} need a fix</Badge>}
            {newCats > 0 && <Badge>{newCats} new {newCats === 1 ? 'category' : 'categories'}</Badge>}
          </div>

          <div className="divide-y divide-ink-100 overflow-hidden rounded-2xl ring-1 ring-ink-100">
            {drafts.length === 0 && <div className="p-6 text-center text-sm text-ink-500">No dishes found. Open Columns and pick the item name column.</div>}
            {drafts.map((d, i) => {
              const skipped = !d.include || (!!d.matchId && !updateExisting)
              return (
                <div key={`${d.sheet}-${d.row}`} className={cn('transition', skipped && 'opacity-50')}>
                  <div className="flex items-center gap-3 px-3 py-2.5">
                    <input type="checkbox" checked={d.include} onChange={(e) => edit(i, { include: e.target.checked })} className="size-4 shrink-0 accent-brand-600" aria-label={`Include ${d.name}`} />
                    <button onClick={() => setEditing(editing === i ? null : i)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
                      <VegDot veg={d.veg} className="shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold text-ink-800">{d.name}</div>
                        <div className="truncate text-xs text-ink-500">{d.category || 'No category'}{d.variants ? ` · ${d.variants.map((v) => `${v.name} ${inr(v.price)}`).join(' / ')}` : ''}{d.addOns ? ` · ${d.addOns.length} add-on${d.addOns.length > 1 ? 's' : ''}` : ''}</div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="text-sm font-bold tabular-nums">{d.price ? inr(d.price) : '—'}</div>
                        {d.problem ? <Badge tone="red">{d.problem}</Badge> : d.matchId ? <Badge tone="amber">Update</Badge> : <Badge tone="green">New</Badge>}
                      </div>
                    </button>
                  </div>
                  <AnimatePresence initial={false}>
                    {editing === i && (
                      <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                        <div className="grid grid-cols-2 gap-2 bg-ink-50 px-3 py-3 sm:grid-cols-[2fr_1.4fr_1fr_auto]">
                          <Field label="Name"><input value={d.name} onChange={(e) => edit(i, { name: e.target.value })} className={cn(inputCls, 'h-9')} /></Field>
                          <Field label="Category"><input list="menu-import-cats" value={d.category} onChange={(e) => edit(i, { category: e.target.value })} className={cn(inputCls, 'h-9')} /></Field>
                          <Field label={d.variants ? 'Lowest price' : 'Price'}><input inputMode="decimal" value={d.price || ''} onChange={(e) => edit(i, { price: Math.max(0, Number(e.target.value.replace(/[^\d.]/g, '')) || 0) })} className={cn(inputCls, 'h-9')} /></Field>
                          <Field label="Veg" group><div className="flex h-9 items-center"><Toggle on={d.veg} onChange={(v) => edit(i, { veg: v })} label="Veg" /></div></Field>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )
            })}
          </div>
          <div className="text-[11px] text-ink-400">Tap a dish to fix its name, category, price or veg mark. New categories are created for you. Short codes are made from the name when the file has none.</div>
        </div>
      )}
    </Modal>
    </div>,
    document.body
  )
}
