import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Upload, FileSpreadsheet, ClipboardPaste, Download, Loader2, ChevronDown, ArrowLeft, Check, AlertTriangle, Images, Shapes, UtensilsCrossed, PackageCheck } from 'lucide-react'
import { usePos } from '@/store/pos'
import { Modal, Button, Badge, Toggle, VegDot, Field, inputCls, Segmented } from '@/components/ui'
import { ACCEPT, FORMATS, FIELDS, readAnyMenu, readPasted, parseMenuFile, detectColumns, buildDrafts, planImport, planMenuFile, photosToCopy, templateCsv, type SheetIn, type Mapping, type Draft, type MenuFile, type Field as F } from '@/lib/menuImport'
import { copyPhotoFromLink } from '@/lib/media'
import type { MenuItem } from '@/data/seed'
import { apiBase } from '@/lib/api'
import { useAccount } from '@/store/account'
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
  const { menu, categories, importMenu, updateItem, toast, requestApproval } = usePos()
  const signedIn = useAccount((s) => !!s.account)
  const [menuFile, setMenuFile] = useState<MenuFile | null>(null)
  const [copyPhotos, setCopyPhotos] = useState(true)
  const [photos, setPhotos] = useState<{ total: number; done: number; failed: number; finished: boolean } | null>(null)
  const stopRef = useRef<AbortController | null>(null)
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
    setSheets(null); setMenuFile(null); setPhotos(null); setErr(''); setPaste(''); setSource(''); setEditing(null); setShowCols(false); setMode('file')
  }, [open])
  const close = () => {
    stopRef.current?.abort()
    onClose()
  }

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
    try {
      const r = await readAnyMenu(file)
      if ('menuFile' in r) (setMenuFile(r.menuFile), setSource(file.name))
      else load(r.sheets, file.name)
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not read this file.') }
    setBusy(false)
    if (fileRef.current) fileRef.current.value = ''
  }
  const onPaste = () => {
    try {
      const f = parseMenuFile(paste)
      if (f) (setMenuFile(f), setSource('Pasted menu file'))
      else load(readPasted(paste), 'Pasted menu')
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not read the text.') }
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

  // A complete BiteChez menu file: everything is read as is, no column matching.
  const filePlan = useMemo(() => (menuFile ? planMenuFile(menuFile, categories, menu, updateExisting) : null), [menuFile, categories, menu, updateExisting])
  const ownHosts = useMemo(() => {
    const h = [typeof location !== 'undefined' ? location.hostname : '']
    try { if (apiBase()) h.push(new URL(apiBase()).hostname) } catch { /* ignore */ }
    return h.filter(Boolean)
  }, [])
  const filePhotos = filePlan ? photosToCopy(filePlan.adds, filePlan.updates, ownHosts).length : 0
  const fileTotal = filePlan ? filePlan.adds.length + filePlan.updates.length : 0

  /** Copies photos from their links into this restaurant's storage, four at a time. A photo that can't be copied keeps its link. */
  const runPhotos = async (list: { id: string; url: string }[]) => {
    const ctrl = new AbortController()
    stopRef.current = ctrl
    let done = 0
    let failed = 0
    setPhotos({ total: list.length, done, failed, finished: false })
    const queue = [...list]
    const worker = async () => {
      for (let job = queue.shift(); job && !ctrl.signal.aborted; job = queue.shift()) {
        try {
          const url = await copyPhotoFromLink(job.url, ctrl.signal)
          if (!ctrl.signal.aborted) updateItem(job.id, { image: url })
        } catch {
          failed++
        }
        done++
        setPhotos({ total: list.length, done, failed, finished: false })
      }
    }
    await Promise.all([worker(), worker(), worker(), worker()])
    if (ctrl.signal.aborted) return
    setPhotos({ total: list.length, done, failed, finished: true })
    toast({ title: 'Photos saved', body: `${done - failed} of ${list.length} copied to your media library${failed ? `. ${failed} kept as links` : ''}`, tone: failed ? 'info' : 'success' })
  }

  const finish = async (plan: { newCats: unknown[]; adds: MenuItem[]; updates: { id: string; patch: Partial<MenuItem> }[] }) => {
    toast({ title: `Menu imported`, body: `${plan.adds.length} added${plan.updates.length ? `, ${plan.updates.length} updated` : ''}${plan.newCats.length ? `, ${plan.newCats.length} new ${plan.newCats.length === 1 ? 'category' : 'categories'}` : ''}`, tone: 'success' })
    const list = copyPhotos && signedIn ? photosToCopy(plan.adds, plan.updates, ownHosts) : []
    if (!list.length) return onClose()
    await runPhotos(list)
  }

  const doImport = async () => {
    if (!total) return
    if (!(await requestApproval('menu.edit', `Import ${total} menu items`))) return
    const plan = planImport(drafts, categories, menu, updateExisting)
    importMenu(plan.newCats, plan.adds, plan.updates)
    await finish(plan)
  }
  const doImportFile = async () => {
    if (!filePlan || (!fileTotal && !filePlan.newCats.length)) return
    if (!(await requestApproval('menu.edit', `Import full menu (${fileTotal} items)`))) return
    importMenu(filePlan.newCats, filePlan.adds, filePlan.updates)
    await finish(filePlan)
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

  const footer = photos ? (
    <div className="flex items-center justify-end gap-2">
      {photos.finished ? <Button tone="primary" onClick={onClose}><Check size={16} /> Done</Button> : <Button onClick={close}>Stop and keep links</Button>}
    </div>
  ) : menuFile && filePlan ? (
    <div className="flex items-center gap-2">
      <Button onClick={() => setMenuFile(null)}><ArrowLeft size={16} /> <span className="hidden sm:inline">Choose another</span></Button>
      <div className="flex-1" />
      <Button tone="primary" disabled={!fileTotal && !filePlan.newCats.length} onClick={doImportFile}><Check size={16} /> Import full menu</Button>
    </div>
  ) : sheets ? (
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
    <Modal open={open} onClose={close} wide title={photos ? 'Saving dish photos' : menuFile ? <span className="flex items-center gap-2"><PackageCheck size={18} className="text-brand-600" /><span className="max-w-[16rem] truncate">{source}</span></span> : sheets ? <span className="flex items-center gap-2"><FileSpreadsheet size={18} className="text-brand-600" /><span className="max-w-[16rem] truncate">{source}</span></span> : 'Import menu'} footer={footer}>
      {photos ? (
        <div className="space-y-4 py-2">
          <div className="flex items-center gap-3">
            <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-600">{photos.finished ? <Check size={22} /> : <Loader2 size={22} className="animate-spin" />}</div>
            <div className="min-w-0 flex-1">
              <div className="font-bold text-ink-800">{photos.finished ? 'All done' : `Copying photo ${Math.min(photos.done + 1, photos.total)} of ${photos.total}`}</div>
              <div className="text-xs text-ink-500">Your menu is already imported. Photos are being copied from their links into your media library so they keep working.</div>
            </div>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-ink-100"><motion.div className="h-full rounded-full bg-brand-500" animate={{ width: `${photos.total ? (photos.done / photos.total) * 100 : 100}%` }} transition={{ ease: 'easeOut', duration: 0.3 }} /></div>
          <div className="flex flex-wrap gap-1.5">
            <Badge tone="green">{photos.done - photos.failed} copied</Badge>
            {photos.failed > 0 && <Badge tone="amber">{photos.failed} kept as links</Badge>}
          </div>
          {photos.finished && photos.failed > 0 && <div className="text-xs text-ink-500">Some links could not be downloaded (private, removed or not a photo). Those dishes still show the photo from its link. You can replace them from the item editor.</div>}
        </div>
      ) : menuFile && filePlan ? (
        <div className="space-y-4">
          <div className="rounded-2xl bg-brand-50 p-4 ring-1 ring-brand-100">
            <div className="text-sm font-semibold text-brand-800">Complete BiteChez menu{menuFile.outlet ? ` from ${menuFile.outlet}` : ''}</div>
            <div className="text-xs text-brand-700/80">Exported {new Date(menuFile.exportedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}. Categories, prices, variations, add-ons, photos, GST and stock come in exactly as they are.</div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[
              { icon: <Shapes size={18} />, n: menuFile.categories.length, l: 'Categories', sub: filePlan.newCats.length ? `${filePlan.newCats.length} new` : 'all exist' },
              { icon: <UtensilsCrossed size={18} />, n: menuFile.items.length, l: 'Items', sub: `${filePlan.adds.length} new${filePlan.updates.length ? ` · ${filePlan.updates.length} update` : ''}${filePlan.skipped ? ` · ${filePlan.skipped} skip` : ''}` },
              { icon: <Images size={18} />, n: menuFile.items.filter((i) => i.image).length, l: 'Photos', sub: filePhotos && signedIn && copyPhotos ? `${filePhotos} to copy` : 'ready' }
            ].map((x) => (
              <div key={x.l} className="rounded-2xl p-3 ring-1 ring-ink-100">
                <div className="text-brand-600">{x.icon}</div>
                <div className="mt-1 text-xl font-extrabold tabular-nums text-ink-900">{x.n}</div>
                <div className="text-xs font-semibold text-ink-700">{x.l}</div>
                <div className="truncate text-[11px] text-ink-400">{x.sub}</div>
              </div>
            ))}
          </div>
          <div className="space-y-1 rounded-2xl p-1 ring-1 ring-ink-100">
            <label className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-ink-700">
              <Toggle on={updateExisting} onChange={setUpdateExisting} label="Update existing items" />
              <span className="min-w-0 flex-1"><span className="block font-semibold text-ink-800">Update dishes already on the menu</span><span className="block text-xs text-ink-500">Matched by name. Off adds only the new dishes.</span></span>
            </label>
            {signedIn && (
              <label className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-ink-700">
                <Toggle on={copyPhotos} onChange={setCopyPhotos} label="Copy photos" />
                <span className="min-w-0 flex-1"><span className="block font-semibold text-ink-800">Copy photos into my media library</span><span className="block text-xs text-ink-500">Downloads each photo from its link so it keeps working even if the link goes away.</span></span>
              </label>
            )}
          </div>
          <div className="max-h-64 divide-y divide-ink-100 overflow-auto rounded-2xl ring-1 ring-ink-100">
            {menuFile.items.slice(0, 200).map((it, i) => (
              <div key={i} className="flex items-center gap-3 px-3 py-2">
                {it.image ? <img src={it.image} alt="" loading="lazy" className="size-9 shrink-0 rounded-xl bg-ink-50 object-cover" /> : <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-ink-50 text-lg">{it.emoji || '🍽️'}</div>}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 truncate text-sm font-semibold text-ink-800"><VegDot veg={it.veg !== false} className="shrink-0" />{it.name}</div>
                  <div className="truncate text-xs text-ink-500">{menuFile.categories.find((c) => c.id === it.category)?.name ?? it.categoryName}{it.variants?.length ? ` · ${it.variants.map((v) => `${v.name} ${inr(v.price)}`).join(' / ')}` : ''}{it.addOns?.length ? ` · ${it.addOns.length} add-on${it.addOns.length > 1 ? 's' : ''}` : ''}</div>
                </div>
                <div className="shrink-0 text-sm font-bold tabular-nums">{inr(Number(it.price) || 0)}</div>
              </div>
            ))}
            {menuFile.items.length > 200 && <div className="px-3 py-2 text-center text-xs text-ink-400">and {menuFile.items.length - 200} more</div>}
          </div>
        </div>
      ) : !sheets ? (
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
              <div className="max-w-sm text-xs text-ink-400">Exports from Petpooja, Zomato, Swiggy or any other POS work too, and a BiteChez menu export imports in one go with its photos.</div>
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
          {signedIn && drafts.some((d) => d.include && d.image) && (
            <label className="flex items-center gap-2 rounded-xl px-1 text-sm text-ink-700">
              <Toggle on={copyPhotos} onChange={setCopyPhotos} label="Copy photos" /> Copy photos from their links into my media library ({drafts.filter((d) => d.include && d.image).length})
            </label>
          )}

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
