import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Boxes, Truck, ClipboardEdit, ChefHat, Plus, PackageX, IndianRupee, PackageCheck, Trash2, Phone, Search, ArrowDownLeft, ArrowUpRight,
  BellRing, CookingPot, CalendarClock, Hourglass, ShoppingCart, CheckCircle2, ClipboardList, Copy, Scale, AlertTriangle
} from 'lucide-react'
import { usePos } from '@/store/pos'
import {
  useOps, plateCost, matCost, portionsLeft, dailyUse, stockAlerts, reorderQty, inventoryDefaults, localDay,
  type PoLine, type RawMaterial, type Unit, type StockAlert, type RecipeLine
} from '@/store/ops'
import { staff } from '@/data/seed'
import { Page, Segmented, StatCard, Badge, Button, Modal, Field, inputCls, Empty, VegDot, SectionTitle, Toggle, type BadgeTone } from '@/components/ui'
import { inr, ago, cn } from '@/lib/format'
import { useTab } from '@/lib/useTab'

type Tab = 'stock' | 'alerts' | 'recipes' | 'prep' | 'purchases' | 'suppliers' | 'adjust'

const me = () => staff.find((s) => s.id === usePos.getState().staffId)?.name ?? 'Staff'
const r2 = (n: number) => Math.round(n * 100) / 100
const fmt = (n: number, u: string) => `${r2(n)} ${u}`
/** Recipes are typed in grams / ml for materials kept in kg / L. */
const small = (u: Unit) => (u === 'kg' ? 'g' : u === 'L' ? 'ml' : u)
const toSmall = (q: number, u: Unit) => (u === 'kg' || u === 'L' ? Math.round(q * 1000 * 100) / 100 : q)
const fromSmall = (q: number, u: Unit) => (u === 'kg' || u === 'L' ? q / 1000 : q)
const cover = (r: RawMaterial, use: number) => (use > 0 ? r.stock / use : Infinity)

/** Number box that lets you type "0." and "12.5" without the cursor jumping. */
function Num({ value, onValue, onClear, className, suffix, placeholder }: { value: number; onValue: (n: number) => void; onClear?: () => void; className?: string; suffix?: string; placeholder?: string }) {
  const [t, setT] = useState(value ? String(value) : '')
  useEffect(() => {
    if ((Number(t) || 0) !== value) setT(value ? String(value) : '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  return (
    <div className="relative">
      <input
        className={cn(inputCls, suffix && 'pr-10', 'tabular', className)}
        inputMode="decimal"
        value={t}
        placeholder={placeholder ?? '0'}
        onChange={(e) => {
          const v = e.target.value.replace(/[^\d.-]/g, '')
          setT(v)
          if (v === '' && onClear) return onClear()
          const n = Number(v)
          if (Number.isFinite(n)) onValue(n)
        }}
      />
      {suffix && <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-ink-400">{suffix}</span>}
    </div>
  )
}

const alertTone: Record<StockAlert['kind'], BadgeTone> = { out: 'red', expired: 'red', low: 'red', expiring: 'amber', cover: 'amber' }
const alertLabel: Record<StockAlert['kind'], string> = { out: 'Out', expired: 'Expired', low: 'Low', expiring: 'Expiring', cover: 'Running out' }

// ------------------------------------------------------------------ stock

function MaterialModal({ edit, setEdit }: { edit: (RawMaterial & { opening?: number }) | null; setEdit: (r: (RawMaterial & { opening?: number }) | null) => void }) {
  const { suppliers, rawMaterials, upsertRm, removeRm, move, recipes, preps } = useOps()
  const toast = usePos((s) => s.toast)
  const [del, setDel] = useState(false)
  useEffect(() => setDel(false), [edit?.id])
  const isNew = !!edit && !rawMaterials.some((x) => x.id === edit.id)
  const cats = [...new Set(rawMaterials.map((r) => r.category).filter(Boolean))] as string[]
  const usedIn = edit ? Object.values(recipes).filter((ls) => ls.some((l) => l.rmId === edit.id)).length + Object.values(preps).filter((p) => p.lines.some((l) => l.rmId === edit.id)).length : 0
  const save = () => {
    if (!edit) return
    const { opening, ...r } = edit
    upsertRm({ ...r, name: r.name.trim() })
    if (isNew && opening && opening > 0) move(r.id, opening, 'purchase', me(), 'Opening stock')
    toast({ title: isNew ? 'Material added' : 'Material saved', tone: 'success' })
    setEdit(null)
  }
  return (
    <Modal open={!!edit} onClose={() => setEdit(null)} title={isNew ? (edit?.kind === 'prep' ? 'New prepared item' : 'New raw material') : `Edit ${edit?.name}`}>
      {edit && (
        <div className="space-y-3">
          <Segmented id="rm-kind" value={edit.kind ?? 'raw'} onChange={(v) => setEdit({ ...edit, kind: v === 'prep' ? 'prep' : undefined })} options={[{ value: 'raw', label: 'Bought in' }, { value: 'prep', label: <><CookingPot size={14} /> Made in kitchen</> }]} />
          <Field label="Name"><input className={inputCls} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder={edit.kind === 'prep' ? 'Makhani gravy, sugar syrup, dough' : 'Paneer, onion, besan'} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Unit"><select className={inputCls} value={edit.unit} onChange={(e) => setEdit({ ...edit, unit: e.target.value as Unit })}>{(['kg', 'g', 'L', 'ml', 'pcs'] as Unit[]).map((u) => <option key={u}>{u}</option>)}</select></Field>
            <Field label="Category"><input className={inputCls} list="rm-cats" value={edit.category ?? ''} onChange={(e) => setEdit({ ...edit, category: e.target.value || undefined })} placeholder="Dairy" /><datalist id="rm-cats">{cats.map((c) => <option key={c} value={c} />)}</datalist></Field>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Minimum" hint="Alert below this"><Num value={edit.min} onValue={(n) => setEdit({ ...edit, min: Math.max(0, n) })} suffix={edit.unit} /></Field>
            <Field label="Par level" hint="Reorder up to"><Num value={edit.par ?? 0} onValue={(n) => setEdit({ ...edit, par: n > 0 ? n : undefined })} suffix={edit.unit} placeholder={String(edit.min * 2 || '')} /></Field>
            <Field label={`Cost / ${edit.unit}`} hint={edit.kind === 'prep' && preps[edit.id] ? 'From its batch recipe' : undefined}><Num value={edit.kind === 'prep' && preps[edit.id] ? r2(matCost(edit.id)) : edit.cost} onValue={(n) => setEdit({ ...edit, cost: Math.max(0, n) })} suffix="₹" /></Field>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Supplier"><select className={inputCls} value={edit.supplierId ?? ''} onChange={(e) => setEdit({ ...edit, supplierId: e.target.value || undefined })}><option value="">None</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
            <Field label="Use by (optional)"><input type="date" className={inputCls} value={edit.expiry ?? ''} onChange={(e) => setEdit({ ...edit, expiry: e.target.value || undefined })} /></Field>
          </div>
          {isNew && <Field label="Opening stock"><Num value={edit.opening ?? 0} onValue={(n) => setEdit({ ...edit, opening: Math.max(0, n) })} suffix={edit.unit} /></Field>}
          <p className="text-xs text-ink-400">{isNew ? 'After this, stock changes only through purchases, sales, prep, counts and wastage, so the ledger always adds up.' : 'Stock changes only through purchases, sales, prep, counts and wastage, so the ledger always adds up.'}</p>
          <div className="flex gap-2">
            {!isNew && (del ? (
              <Button tone="danger" onClick={() => (removeRm(edit.id), setEdit(null), toast({ title: `${edit.name} removed`, tone: 'info' }))}>Remove{usedIn ? ` from ${usedIn} recipe${usedIn > 1 ? 's' : ''}` : ''}</Button>
            ) : (
              <Button onClick={() => setDel(true)} aria-label="Remove material"><Trash2 size={15} /></Button>
            ))}
            <Button tone="primary" className="flex-1" disabled={edit.name.trim().length < 2} onClick={save}>Save</Button>
          </div>
        </div>
      )}
    </Modal>
  )
}

function StockTab() {
  const { rawMaterials, suppliers, moves, outlet } = useOps()
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('all')
  const [show, setShow] = useState<'all' | 'low' | 'expiring' | 'prep'>('all')
  const [edit, setEdit] = useState<(RawMaterial & { opening?: number }) | null>(null)
  const cfg = { ...inventoryDefaults, ...(outlet.inventory ?? {}) }
  const soon = localDay(Date.now() + cfg.expiryDays * 86400000)
  const cats = [...new Set(rawMaterials.map((r) => r.category).filter(Boolean))].sort() as string[]
  const use = useMemo(() => new Map(rawMaterials.map((r) => [r.id, dailyUse(r.id, moves)])), [rawMaterials, moves])
  const list = rawMaterials
    .filter((r) => !q || r.name.toLowerCase().includes(q.toLowerCase()))
    .filter((r) => cat === 'all' || r.category === cat)
    .filter((r) => (show === 'low' ? r.stock < r.min : show === 'expiring' ? !!r.expiry && r.expiry <= soon : show === 'prep' ? r.kind === 'prep' : true))
    .sort((a, b) => Number(b.stock < b.min) - Number(a.stock < a.min) || a.name.localeCompare(b.name))
  return (
    <>
      <div className="mb-3 flex flex-wrap gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-xs"><Search size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search materials" className={cn(inputCls, 'pl-9')} /></div>
        <Segmented id="stock-show" size="sm" value={show} onChange={setShow} options={[
          { value: 'all', label: 'All' },
          { value: 'low', label: 'Low', count: rawMaterials.filter((r) => r.stock < r.min).length },
          { value: 'expiring', label: 'Expiring', count: rawMaterials.filter((r) => r.expiry && r.expiry <= soon).length },
          { value: 'prep', label: 'Made in kitchen' }
        ]} />
        <Button tone="primary" className="ml-auto" onClick={() => setEdit({ id: `rm_${Date.now()}`, name: '', unit: 'kg', stock: 0, min: 1, cost: 0, category: cat === 'all' ? undefined : cat })}><Plus size={16} /> Material</Button>
      </div>
      {cats.length > 0 && (
        <div className="no-scrollbar mb-3 flex gap-1.5 overflow-x-auto">
          {['all', ...cats].map((c) => (
            <button key={c} onClick={() => setCat(c)} className={cn('shrink-0 rounded-full px-3 py-1 text-xs font-bold ring-1 transition', cat === c ? 'bg-brand-500 text-white ring-brand-500' : 'bg-white text-ink-600 ring-ink-200 hover:ring-ink-300')}>{c === 'all' ? 'All groups' : c}</button>
          ))}
        </div>
      )}
      <div className="card overflow-hidden">
        <div className="hidden grid-cols-[2fr_1.5fr_1fr_1fr_1fr] gap-3 px-4 py-2.5 text-[11px] font-bold tracking-wide text-ink-400 uppercase md:grid"><span>Material</span><span>Stock</span><span>Lasts</span><span>Cost / unit</span><span className="text-right">Value</span></div>
        {list.map((r, i) => {
          const low = r.stock < r.min
          const u = use.get(r.id) ?? 0
          const days = cover(r, u)
          const exp = r.expiry && r.stock > 0 ? (r.expiry < localDay() ? 'Expired' : r.expiry <= soon ? 'Use soon' : '') : ''
          return (
            <motion.button key={r.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(i * 0.015, 0.25) }} onClick={() => setEdit(r)} className="grid w-full grid-cols-[1fr_auto] items-center gap-3 border-t border-ink-50 px-4 py-2.5 text-left text-[13px] hover:bg-ink-50 md:grid-cols-[2fr_1.5fr_1fr_1fr_1fr]">
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 font-semibold">{r.kind === 'prep' && <CookingPot size={13} className="shrink-0 text-saffron-600" />}<span className="truncate">{r.name}</span></span>
                <span className="block truncate text-[11px] text-ink-400">{[r.category, suppliers.find((s) => s.id === r.supplierId)?.name ?? (r.kind === 'prep' ? 'Made in kitchen' : 'No supplier')].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="flex flex-wrap items-center justify-end gap-2 md:justify-start">
                <span className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-ink-100 md:block"><motion.span initial={{ width: 0 }} animate={{ width: `${Math.min(100, (Math.max(0, r.stock) / ((r.par || r.min * 3) || 1)) * 100)}%` }} className={cn('block h-full rounded-full', low ? 'bg-rose-400' : 'bg-brand-500')} /></span>
                <span className={cn('font-bold tabular', low && 'text-rose-500')}>{fmt(r.stock, r.unit)}</span>
                {r.stock <= 0 ? <Badge tone="red">Out</Badge> : low && <Badge tone="red">Low</Badge>}
                {exp && <Badge tone={exp === 'Expired' ? 'red' : 'amber'}>{exp}</Badge>}
              </span>
              <span className={cn('hidden tabular md:block', days < cfg.coverDays ? 'font-semibold text-saffron-600' : 'text-ink-500')}>{days === Infinity ? '—' : days >= 60 ? '60+ days' : `${Math.max(0.1, Math.round(days * 10) / 10)} days`}</span>
              <span className="hidden tabular md:block">{inr(r2(r.cost), 2)}/{r.unit}</span>
              <span className="hidden text-right font-semibold tabular md:block">{inr(Math.round(Math.max(0, r.stock) * r.cost))}</span>
            </motion.button>
          )
        })}
        {!list.length && <div className="p-6"><Empty icon={<Boxes size={24} />} title={rawMaterials.length ? 'Nothing matches' : 'No materials yet'} body={rawMaterials.length ? 'Try another filter.' : 'Add what you buy (paneer, oil, flour) and what you make (gravy, dough). Recipes then deduct them on every bill.'} /></div>}
      </div>
      <MaterialModal edit={edit} setEdit={setEdit} />
    </>
  )
}

// ------------------------------------------------------------------ alerts

function AlertsTab({ goTab }: { goTab: (t: Tab) => void }) {
  const ops = useOps()
  const menu = usePos((s) => s.menu)
  const toast = usePos((s) => s.toast)
  const alerts = useMemo(() => stockAlerts(ops), [ops.rawMaterials, ops.moves, ops.outlet])
  const cfg = { ...inventoryDefaults, ...(ops.outlet.inventory ?? {}) }
  const setCfg = (p: Partial<typeof cfg>) => ops.setOutlet({ inventory: { ...cfg, ...p } })
  const wa = ops.automations.find((a) => a.name === 'Low-stock alert')
  const needs = [...new Map(alerts.filter((a) => a.kind === 'out' || a.kind === 'low' || a.kind === 'cover').map((a) => [a.rm.id, a.rm])).values()]
  const ordered = new Set(ops.pos.filter((p) => p.status === 'ordered').flatMap((p) => p.lines.map((l) => l.rmId)))
  const [pick, setPick] = useState<Set<string>>(new Set())
  useEffect(() => setPick(new Set(needs.filter((r) => !ordered.has(r.id) && r.supplierId).map((r) => r.id))), [alerts.length])
  const dishes = useMemo(
    () => menu.filter((m) => m.available && (ops.recipes[m.id]?.length ?? 0) > 0).map((m) => ({ m, left: portionsLeft(m.id, ops) })).filter((x) => x.left < 10).sort((a, b) => a.left - b.left),
    [menu, ops.recipes, ops.rawMaterials, ops.recipeMeta]
  )
  const reorder = () => {
    const bySup = new Map<string, PoLine[]>()
    for (const r of needs) if (pick.has(r.id) && r.supplierId) bySup.set(r.supplierId, [...(bySup.get(r.supplierId) ?? []), { rmId: r.id, qty: reorderQty(r) || 1, rate: r.cost }])
    for (const [sup, lines] of bySup) ops.createPo(sup, lines)
    usePos.getState().log('Purchase order', `Reorder from alerts: ${bySup.size} PO${bySup.size === 1 ? '' : 's'}, ${[...bySup.values()].flat().length} items`)
    toast({ title: `${bySup.size} purchase order${bySup.size === 1 ? '' : 's'} placed`, body: 'One for each supplier. Mark them received when the goods arrive.', tone: 'success' })
    goTab('purchases')
  }
  const groups: { kind: StockAlert['kind'][]; title: string; icon: typeof PackageX; tone: string }[] = [
    { kind: ['out', 'low'], title: 'Below minimum', icon: PackageX, tone: 'bg-rose-50 text-rose-500' },
    { kind: ['expired', 'expiring'], title: 'Use by date', icon: CalendarClock, tone: 'bg-saffron-50 text-saffron-600' },
    { kind: ['cover'], title: `Runs out within ${cfg.coverDays} day${cfg.coverDays === 1 ? '' : 's'}`, icon: Hourglass, tone: 'bg-saffron-50 text-saffron-600' }
  ]
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
      <div className="space-y-4">
        {!alerts.length && (
          <div className="card p-6"><Empty icon={<CheckCircle2 size={26} />} title="All stocked up" body="No material is below its minimum, close to its use-by date or about to run out." /></div>
        )}
        {groups.map((g) => {
          const list = alerts.filter((a) => g.kind.includes(a.kind))
          if (!list.length) return null
          return (
            <div key={g.title} className="card overflow-hidden">
              <div className="flex items-center gap-2 p-4 pb-2">
                <span className={cn('grid size-8 place-items-center rounded-lg', g.tone)}><g.icon size={16} /></span>
                <span className="font-bold">{g.title}</span>
                <Badge tone="gray">{list.length}</Badge>
              </div>
              {list.map((a) => {
                const canPick = a.kind === 'out' || a.kind === 'low' || a.kind === 'cover'
                const sup = ops.suppliers.find((s) => s.id === a.rm.supplierId)
                return (
                  <div key={a.rm.id + a.kind} className="flex items-center gap-3 border-t border-ink-50 px-4 py-2.5 text-[13px]">
                    {canPick ? (
                      <input type="checkbox" disabled={!a.rm.supplierId} checked={pick.has(a.rm.id)} onChange={(e) => { const n = new Set(pick); if (e.target.checked) n.add(a.rm.id); else n.delete(a.rm.id); setPick(n) }} className="size-4 accent-brand-500" aria-label={`Reorder ${a.rm.name}`} />
                    ) : <span className="size-4" />}
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold">{a.rm.name}</span>
                      <span className="block truncate text-[11px] text-ink-400">{a.text}{canPick ? ` · reorder ${fmt(reorderQty(a.rm), a.rm.unit)}${sup ? ` from ${sup.name}` : a.rm.kind === 'prep' ? ' (make a batch)' : ' · no supplier set'}` : ''}</span>
                    </span>
                    {ordered.has(a.rm.id) && <Badge tone="green">On order</Badge>}
                    <Badge tone={alertTone[a.kind]}>{alertLabel[a.kind]}</Badge>
                  </div>
                )
              })}
            </div>
          )
        })}
        {needs.length > 0 && (
          <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-3 rounded-2xl bg-ink-900 p-3 text-white shadow-(--shadow-lift)">
            <ShoppingCart size={18} className="text-saffron-300" />
            <span className="min-w-0 flex-1 text-sm"><b>{pick.size}</b> selected · {inr(Math.round(needs.filter((r) => pick.has(r.id)).reduce((s, r) => s + reorderQty(r) * r.cost, 0)))} estimated</span>
            {needs.some((r) => r.kind === 'prep') && <Button size="sm" onClick={() => goTab('prep')}><CookingPot size={14} /> Make batches</Button>}
            <Button size="sm" tone="primary" disabled={!pick.size} onClick={reorder}>Reorder selected</Button>
          </div>
        )}
      </div>
      <div className="space-y-4">
        <div className="card p-4">
          <SectionTitle icon={<ChefHat size={18} />}>Dishes running short</SectionTitle>
          <p className="mb-2 text-xs text-ink-500">Plates left from the ingredients in stock, by recipe.</p>
          {dishes.length ? dishes.slice(0, 12).map(({ m, left }) => (
            <div key={m.id} className="flex items-center gap-2 border-t border-ink-50 py-2 text-[13px]">
              <VegDot veg={m.veg} />
              <span className="flex-1 truncate font-semibold">{m.name}</span>
              <Badge tone={left < 1 ? 'red' : 'amber'}>{left < 1 ? 'Cannot make' : `${Math.floor(left * (m.soldBy ? 10 : 1)) / (m.soldBy ? 10 : 1)} ${m.soldBy ?? 'left'}`}</Badge>
            </div>
          )) : <div className="py-3 text-sm text-ink-400">Every dish with a recipe can make 10 or more.</div>}
        </div>
        <div className="card space-y-3 p-4">
          <SectionTitle icon={<BellRing size={18} />}>Alert rules</SectionTitle>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Warn before use-by"><Num value={cfg.expiryDays} onValue={(n) => setCfg({ expiryDays: Math.max(0, Math.round(n)) })} suffix="days" /></Field>
            <Field label="Warn when it lasts under"><Num value={cfg.coverDays} onValue={(n) => setCfg({ coverDays: Math.max(0, n) })} suffix="days" /></Field>
          </div>
          <label className="flex items-center justify-between gap-3 text-sm font-semibold">
            <span>Sold out in POS when an ingredient runs out<span className="block text-xs font-normal text-ink-400">Dishes with a recipe that cannot make one more plate can't be billed.</span></span>
            <Toggle on={cfg.blockWhenOut} onChange={(v) => setCfg({ blockWhenOut: v })} label="Block when out" />
          </label>
          {wa && (
            <label className="flex items-center justify-between gap-3 text-sm font-semibold">
              <span>WhatsApp the owner when low<span className="block text-xs font-normal text-ink-400">A card also pops up on every counter.</span></span>
              <Toggle on={wa.enabled} onChange={() => ops.toggleAutomation(wa.id)} label="WhatsApp low stock" />
            </label>
          )}
        </div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ recipes

function LineRows({ lines, onChange, exclude }: { lines: RecipeLine[]; onChange: (l: RecipeLine[]) => void; exclude?: string }) {
  const { rawMaterials } = useOps()
  const raw = rawMaterials.filter((x) => x.kind !== 'prep' && x.id !== exclude)
  const prep = rawMaterials.filter((x) => x.kind === 'prep' && x.id !== exclude)
  return (
    <AnimatePresence initial={false}>
      {lines.map((l, i) => {
        const r = rawMaterials.find((x) => x.id === l.rmId)
        const u = r?.unit ?? 'kg'
        return (
          <motion.div key={i} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mb-2 grid grid-cols-[1fr_6.5rem_4rem_2.25rem] items-center gap-2 overflow-hidden">
            <select className={inputCls} value={l.rmId} onChange={(e) => onChange(lines.map((x, j) => (j === i ? { ...x, rmId: e.target.value } : x)))}>
              {!r && <option value={l.rmId}>Removed material</option>}
              <optgroup label="Bought in">{raw.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>
              {prep.length > 0 && <optgroup label="Made in kitchen">{prep.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>}
            </select>
            <Num value={toSmall(l.qty, u)} onValue={(n) => onChange(lines.map((x, j) => (j === i ? { ...x, qty: Math.max(0, fromSmall(n, u)) } : x)))} suffix={small(u)} />
            <span className="text-right text-xs text-ink-500 tabular">{inr(r2(l.qty * matCost(l.rmId)), 2)}</span>
            <button onClick={() => onChange(lines.filter((_, j) => j !== i))} className="grid size-9 place-items-center rounded-xl text-ink-400 hover:bg-rose-50 hover:text-rose-500" aria-label="Remove ingredient"><Trash2 size={15} /></button>
          </motion.div>
        )
      })}
    </AnimatePresence>
  )
}

function RecipesTab() {
  const menu = usePos((s) => s.menu)
  const ops = useOps()
  const { recipes, rawMaterials, setRecipe, recipeMeta, setRecipeMeta, preps } = ops
  const [sel, setSel] = useState(menu[0]?.id)
  const [q, setQ] = useState('')
  const [show, setShow] = useState<'all' | 'none' | 'high'>('all')
  const [copyFrom, setCopyFrom] = useState('')
  const item = menu.find((m) => m.id === sel)
  const lines = recipes[sel ?? ''] ?? []
  const meta = recipeMeta[sel ?? ''] ?? {}
  const rows = useMemo(
    () => menu.map((m) => {
      const cost = plateCost(m.id, recipes, rawMaterials, preps, recipeMeta)
      const pct = m.price && cost ? (cost / m.price) * 100 : 0
      return { m, cost, pct, target: recipeMeta[m.id]?.targetPct ?? 30, left: portionsLeft(m.id, ops) }
    }),
    [menu, recipes, rawMaterials, preps, recipeMeta]
  )
  const list = rows
    .filter(({ m }) => !q || m.name.toLowerCase().includes(q.toLowerCase()))
    .filter((r) => (show === 'none' ? !r.cost : show === 'high' ? r.cost > 0 && r.pct > r.target : true))
  const cost = item ? plateCost(item.id, recipes, rawMaterials, preps, recipeMeta) : 0
  const target = meta.targetPct ?? 30
  const per = item?.soldBy ? `1 ${item.soldBy}` : 'one plate'
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_460px]">
      <div>
        <div className="mb-3 flex flex-wrap gap-2">
          <div className="relative min-w-0 flex-1 sm:max-w-xs"><Search size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search dishes" className={cn(inputCls, 'pl-9')} /></div>
          <Segmented id="rec-show" size="sm" value={show} onChange={setShow} options={[
            { value: 'all', label: 'All' },
            { value: 'none', label: 'No recipe', count: rows.filter((r) => !r.cost).length },
            { value: 'high', label: 'Over target', count: rows.filter((r) => r.cost > 0 && r.pct > r.target).length }
          ]} />
        </div>
        <div className="card overflow-hidden">
          <div className="hidden grid-cols-[2fr_1fr_1fr_1fr_1fr] gap-3 px-4 py-2.5 text-[11px] font-bold tracking-wide text-ink-400 uppercase sm:grid"><span>Dish</span><span>Price</span><span>Cost</span><span>Can make</span><span className="text-right">Food cost</span></div>
          {list.map(({ m, cost: c, pct, target: t, left }) => (
            <button key={m.id} onClick={() => setSel(m.id)} className={cn('grid w-full grid-cols-[1fr_auto] items-center gap-3 border-t border-ink-50 px-4 py-2.5 text-left text-[13px] hover:bg-ink-50 sm:grid-cols-[2fr_1fr_1fr_1fr_1fr]', sel === m.id && 'bg-brand-50/60')}>
              <span className="flex min-w-0 items-center gap-2 font-semibold"><VegDot veg={m.veg} /><span className="truncate">{m.name}</span>{m.soldBy && <Badge tone="gray" className="!text-[10px]">per {m.soldBy}</Badge>}</span>
              <span className="hidden tabular sm:block">{inr(m.price)}{m.soldBy ? `/${m.soldBy}` : ''}</span>
              <span className="hidden tabular sm:block">{c ? inr(Math.round(c)) : '—'}</span>
              <span className={cn('hidden tabular sm:block', left < 1 ? 'font-semibold text-rose-500' : left < 10 && 'text-saffron-600')}>{left === Infinity ? '—' : left < 1 ? 'None' : m.soldBy ? `${Math.floor(left * 10) / 10} ${m.soldBy}` : Math.floor(left)}</span>
              <span className="text-right"><Badge tone={!c ? 'gray' : pct <= t ? 'green' : pct < t + 7 ? 'amber' : 'red'}>{c ? `${pct.toFixed(0)}%` : 'No recipe'}</Badge></span>
            </button>
          ))}
          {!list.length && <div className="p-6 text-center text-sm text-ink-400">No dishes match.</div>}
        </div>
      </div>
      {item && (
        <div className="card h-fit p-4 xl:sticky xl:top-0">
          <SectionTitle icon={<ChefHat size={18} />}>{item.name}</SectionTitle>
          <p className="mb-3 text-xs text-ink-500">Ingredients for <b>{per}</b>. Each bill deducts them from stock{item.soldBy ? `, scaled by the weight sold (250 g uses a quarter)` : ''}.</p>
          {item.soldBy && <div className="mb-3 flex items-center gap-2 rounded-xl bg-saffron-50 px-3 py-2 text-xs font-semibold text-saffron-700 ring-1 ring-saffron-100"><Scale size={14} /> Sold by weight at {inr(item.price)}/{item.soldBy}</div>}
          <div className="mb-1 grid grid-cols-[1fr_6.5rem_4rem_2.25rem] gap-2 px-1 text-[10.5px] font-bold tracking-wide text-ink-400 uppercase"><span>Ingredient</span><span>Qty</span><span className="text-right">Cost</span><span /></div>
          <LineRows lines={lines} onChange={(l) => setRecipe(item.id, l)} />
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={!rawMaterials.length} onClick={() => setRecipe(item.id, [...lines, { rmId: rawMaterials[0].id, qty: rawMaterials[0].unit === 'pcs' ? 1 : 0.1 }])}><Plus size={14} /> Ingredient</Button>
            {!lines.length && (
              <span className="flex items-center gap-1.5">
                <select className={cn(inputCls, 'h-8 w-44 text-xs')} value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)}>
                  <option value="">Copy from a dish…</option>
                  {menu.filter((m) => m.id !== item.id && recipes[m.id]?.length).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
                <Button size="sm" disabled={!copyFrom} onClick={() => (setRecipe(item.id, recipes[copyFrom].map((l) => ({ ...l }))), setCopyFrom(''))}><Copy size={13} /> Copy</Button>
              </span>
            )}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Field label="Prep wastage" hint="Peels, trimming, spills"><Num value={meta.wastePct ?? 0} onValue={(n) => setRecipeMeta(item.id, { ...meta, wastePct: Math.min(80, Math.max(0, n)) || undefined })} suffix="%" /></Field>
            <Field label="Target food cost"><Num value={meta.targetPct ?? 30} onValue={(n) => setRecipeMeta(item.id, { ...meta, targetPct: Math.min(90, Math.max(1, n)) })} suffix="%" /></Field>
          </div>
          <Field label="Method / notes for the kitchen"><textarea rows={2} className={cn(inputCls, 'mt-0 h-auto py-2')} value={meta.method ?? ''} onChange={(e) => setRecipeMeta(item.id, { ...meta, method: e.target.value.slice(0, 600) || undefined })} placeholder="Marinate 2 hours. Finish with kasuri methi." /></Field>
          <div className="mt-4 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
            <div className="rounded-xl bg-ink-50 p-2.5"><div className="text-[11px] text-ink-400">Cost</div><div className="font-bold tabular">{inr(r2(cost), 2)}</div></div>
            <div className="rounded-xl bg-ink-50 p-2.5"><div className="text-[11px] text-ink-400">Price</div><div className="font-bold tabular">{inr(item.price)}</div></div>
            <div className="rounded-xl bg-brand-50 p-2.5 text-brand-700"><div className="text-[11px] opacity-70">Margin</div><div className="font-bold tabular">{inr(Math.round(item.price - cost))}</div></div>
            <div className={cn('rounded-xl p-2.5', cost && (cost / item.price) * 100 > target ? 'bg-saffron-50 text-saffron-700' : 'bg-ink-50')}><div className="text-[11px] opacity-70">Price at {target}%</div><div className="font-bold tabular">{cost ? inr(Math.ceil(cost / (target / 100) / 5) * 5) : '—'}</div></div>
          </div>
        </div>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ prep (sub-recipes)

function PrepTab({ onNew }: { onNew: () => void }) {
  const { rawMaterials, preps, setPrep, produce } = useOps()
  const toast = usePos((s) => s.toast)
  const list = rawMaterials.filter((r) => r.kind === 'prep')
  const [qty, setQty] = useState<Record<string, number>>({})
  if (!list.length)
    return (
      <div className="card p-6">
        <Empty icon={<CookingPot size={26} />} title="No prepared items yet" body="Gravies, doughs, syrups and marinades made in your kitchen. Give each a batch recipe, use it in dish recipes, and press Make when a batch is cooked: ingredients go down, the prepared item goes up." action={<Button tone="primary" onClick={onNew}><Plus size={16} /> Prepared item</Button>} />
      </div>
    )
  return (
    <>
      <div className="mb-3 flex justify-end"><Button tone="primary" onClick={onNew}><Plus size={16} /> Prepared item</Button></div>
      <div className="grid gap-3 lg:grid-cols-2">
        {list.map((r, i) => {
          const p = preps[r.id] ?? { yield: r.unit === 'pcs' ? 10 : 1, lines: [] }
          const n = qty[r.id] ?? 1
          const short = p.lines.map((l) => ({ l, m: rawMaterials.find((x) => x.id === l.rmId) })).filter(({ l, m }) => m && m.stock < l.qty * n)
          return (
            <motion.div key={r.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }} className="card p-4">
              <div className="mb-3 flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-saffron-50 text-saffron-600"><CookingPot size={19} /></span>
                <div className="min-w-0 flex-1">
                  <div className="font-bold">{r.name}</div>
                  <div className="text-xs text-ink-400">In stock {fmt(r.stock, r.unit)} · {inr(r2(matCost(r.id)), 2)}/{r.unit}</div>
                </div>
                {r.stock < r.min && <Badge tone="red">Low</Badge>}
              </div>
              <div className="mb-2 flex items-center gap-2 text-sm">
                <span className="text-ink-500">One batch makes</span>
                <div className="w-28"><Num value={p.yield} onValue={(v) => setPrep(r.id, { ...p, yield: Math.max(0, v) })} suffix={r.unit} /></div>
              </div>
              <LineRows lines={p.lines} exclude={r.id} onChange={(lines) => setPrep(r.id, { ...p, lines })} />
              <Button size="sm" onClick={() => { const f = rawMaterials.find((x) => x.kind !== 'prep'); if (f) setPrep(r.id, { ...p, lines: [...p.lines, { rmId: f.id, qty: f.unit === 'pcs' ? 1 : 0.5 }] }) }}><Plus size={14} /> Ingredient</Button>
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-ink-100 pt-3">
                <div className="w-24"><Num value={n} onValue={(v) => setQty({ ...qty, [r.id]: Math.max(0, v) })} suffix="×" /></div>
                <span className="text-xs text-ink-500">= {fmt(p.yield * n, r.unit)}</span>
                <Button size="sm" tone="primary" className="ml-auto" disabled={!p.lines.length || !p.yield || !n || short.length > 0} onClick={() => {
                  if (produce(r.id, n, me())) {
                    usePos.getState().log('Production', `${r.name} +${fmt(p.yield * n, r.unit)} (${n} batch${n === 1 ? '' : 'es'})`)
                    toast({ title: `${r.name} made`, body: `+${fmt(p.yield * n, r.unit)}, ingredients deducted`, tone: 'success' })
                  }
                }}><CookingPot size={14} /> Make</Button>
              </div>
              {short.length > 0 && <div className="mt-2 flex items-start gap-1.5 text-xs font-semibold text-rose-500"><AlertTriangle size={13} className="mt-0.5 shrink-0" /> Not enough {short.map(({ m }) => m!.name).join(', ')} for {n} batch{n === 1 ? '' : 'es'}</div>}
            </motion.div>
          )
        })}
      </div>
    </>
  )
}

// ------------------------------------------------------------------ purchases, suppliers

function PurchasesTab() {
  const { pos, suppliers, rawMaterials, createPo, setPoStatus } = useOps()
  const toast = usePos((s) => s.toast)
  const [open, setOpen] = useState(false)
  const [sup, setSup] = useState(suppliers[0]?.id ?? '')
  const [lines, setLines] = useState<PoLine[]>([])
  const suggest = () => {
    const low = rawMaterials.filter((r) => r.supplierId === sup && r.stock < r.min * 1.5)
    setLines(low.map((r) => ({ rmId: r.id, qty: reorderQty(r) || 1, rate: r.cost })))
  }
  return (
    <>
      <div className="mb-3 flex justify-end"><Button tone="primary" disabled={!suppliers.length || !rawMaterials.length} onClick={() => (setOpen(true), setLines([]), setSup(sup || suppliers[0]?.id || ''))}><Plus size={16} /> Purchase order</Button></div>
      {!pos.length && <div className="card p-6"><Empty icon={<Truck size={26} />} title="No purchase orders" body={suppliers.length ? 'Place one here, or reorder straight from the Alerts tab.' : 'Add a supplier first, then place purchase orders here.'} /></div>}
      <div className="grid gap-3 md:grid-cols-2">
        {pos.map((p, i) => {
          const total = p.lines.reduce((a, l) => a + l.qty * l.rate, 0)
          return (
            <motion.div key={p.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.04, 0.3) }} className="card p-4">
              <div className="flex items-start justify-between">
                <div><div className="font-bold">PO #{p.no}</div><div className="text-xs text-ink-400">{suppliers.find((s) => s.id === p.supplierId)?.name} · {ago(p.at)}</div></div>
                <Badge tone={p.status === 'received' ? 'green' : p.status === 'ordered' ? 'amber' : 'gray'} dot>{p.status}</Badge>
              </div>
              <div className="mt-3 space-y-1 text-[13px]">
                {p.lines.map((l) => { const r = rawMaterials.find((x) => x.id === l.rmId); return <div key={l.rmId} className="flex justify-between"><span>{r?.name}</span><span className="text-ink-500 tabular">{r2(l.qty)} {r?.unit} × {inr(l.rate)}</span></div> })}
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-ink-100 pt-3">
                <span className="font-extrabold tabular">{inr(Math.round(total))}</span>
                {p.status === 'ordered' && <Button size="sm" tone="primary" onClick={() => (setPoStatus(p.id, 'received', me()), toast({ title: `PO #${p.no} received`, body: 'Stock added, cost updated to the average price', tone: 'success' }))}><PackageCheck size={14} /> Mark received</Button>}
              </div>
            </motion.div>
          )
        })}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="New purchase order" wide>
        <div className="mb-3 flex gap-2">
          <select className={inputCls} value={sup} onChange={(e) => setSup(e.target.value)}>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          <Button onClick={suggest}>Suggest from low stock</Button>
        </div>
        <div className="mb-1 grid grid-cols-[2fr_1fr_1fr_auto] gap-2 px-1 text-[10.5px] font-bold tracking-wide text-ink-400 uppercase"><span>Material</span><span>Qty</span><span>Rate ₹</span><span className="w-10" /></div>
        {lines.map((l, i) => {
          const r = rawMaterials.find((x) => x.id === l.rmId)
          return (
            <div key={i} className="mb-2 grid grid-cols-[2fr_1fr_1fr_auto] gap-2">
              <select className={inputCls} value={l.rmId} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, rmId: e.target.value, rate: rawMaterials.find((m) => m.id === e.target.value)?.cost ?? x.rate } : x)))}>{rawMaterials.filter((m) => m.kind !== 'prep').map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
              <Num value={l.qty} onValue={(n) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: Math.max(0, n) } : x)))} suffix={r?.unit} />
              <Num value={l.rate} onValue={(n) => setLines(lines.map((x, j) => (j === i ? { ...x, rate: Math.max(0, n) } : x)))} />
              <button onClick={() => setLines(lines.filter((_, j) => j !== i))} className="grid size-10 place-items-center rounded-xl text-ink-400 hover:bg-rose-50 hover:text-rose-500"><Trash2 size={16} /></button>
            </div>
          )
        })}
        <Button size="sm" onClick={() => { const f = rawMaterials.find((m) => m.supplierId === sup) ?? rawMaterials.find((m) => m.kind !== 'prep'); if (f) setLines([...lines, { rmId: f.id, qty: 1, rate: f.cost }]) }}><Plus size={14} /> Add line</Button>
        <div className="mt-4 flex items-center justify-between">
          <span className="font-extrabold">{inr(Math.round(lines.reduce((a, l) => a + l.qty * l.rate, 0)))}</span>
          <Button tone="primary" disabled={!lines.length || !sup} onClick={() => (createPo(sup, lines.filter((l) => l.qty > 0)), setOpen(false), toast({ title: 'Purchase order created', tone: 'success' }))}>Place order</Button>
        </div>
      </Modal>
    </>
  )
}

function SuppliersTab() {
  const { suppliers, rawMaterials, upsertSupplier } = useOps()
  const [edit, setEdit] = useState<(typeof suppliers)[number] | null>(null)
  return (
    <>
      <div className="mb-3 flex justify-end"><Button tone="primary" onClick={() => setEdit({ id: `sp_${Date.now()}`, name: '', phone: '', category: '', balance: 0 })}><Plus size={16} /> Supplier</Button></div>
      {!suppliers.length && <div className="card p-6"><Empty icon={<Truck size={26} />} title="No suppliers yet" body="Add the people you buy from. Materials linked to a supplier can be reordered in one tap." /></div>}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {suppliers.map((s, i) => (
          <motion.button key={s.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }} onClick={() => setEdit(s)} className="card p-4 text-left">
            <span className="grid size-10 place-items-center rounded-xl bg-saffron-50 text-saffron-600"><Truck size={19} /></span>
            <div className="mt-2 font-bold">{s.name}</div>
            <div className="text-xs text-ink-400">{s.category}</div>
            <div className="mt-1 flex items-center gap-1 text-xs text-ink-500"><Phone size={11} />{s.phone}</div>
            <div className="mt-3 flex items-center justify-between border-t border-ink-100 pt-2 text-xs"><span className="text-ink-400">{rawMaterials.filter((r) => r.supplierId === s.id).length} items</span><span className={cn('font-bold', s.balance > 0 ? 'text-rose-500' : 'text-brand-600')}>Payable {inr(Math.round(s.balance))}</span></div>
          </motion.button>
        ))}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.name || 'New supplier'}>
        {edit && (
          <div className="space-y-3">
            <Field label="Name"><input className={inputCls} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Phone"><input className={inputCls} value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></Field>
              <Field label="Category"><input className={inputCls} value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value })} /></Field>
            </div>
            <Field label="GSTIN"><input className={inputCls} value={edit.gstin ?? ''} onChange={(e) => setEdit({ ...edit, gstin: e.target.value.toUpperCase() })} /></Field>
            <div className="flex gap-2">
              {edit.balance > 0 && <Button className="flex-1" onClick={() => (upsertSupplier({ ...edit, balance: 0 }), setEdit(null))}><IndianRupee size={15} /> Mark paid</Button>}
              <Button tone="primary" className="flex-1" disabled={!edit.name} onClick={() => (upsertSupplier(edit), setEdit(null))}>Save</Button>
            </div>
          </div>
        )}
      </Modal>
    </>
  )
}

// ------------------------------------------------------------------ adjust, wastage, stock count

const reasonTone: Record<string, BadgeTone> = { sale: 'blue', purchase: 'green', wastage: 'red', adjustment: 'amber', production: 'gray', count: 'amber' }

function CountSheet() {
  const { rawMaterials, saveCount } = useOps()
  const toast = usePos((s) => s.toast)
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [note, setNote] = useState('')
  const [q, setQ] = useState('')
  const entered = Object.keys(counts)
  const value = entered.reduce((a, id) => { const r = rawMaterials.find((x) => x.id === id); return a + (r ? (counts[id] - r.stock) * r.cost : 0) }, 0)
  const list = rawMaterials.filter((r) => !q || r.name.toLowerCase().includes(q.toLowerCase()))
  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 p-4 pb-2">
        <SectionTitle icon={<ClipboardList size={18} />}>Stock count</SectionTitle>
        <div className="relative ml-auto w-full sm:w-56"><Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find" className={cn(inputCls, 'h-9 pl-8')} /></div>
      </div>
      <p className="px-4 pb-2 text-xs text-ink-500">Type what is actually on the shelf. Leave a row empty to keep it as it is. Differences go in the ledger as a count.</p>
      <div className="hidden grid-cols-[2fr_1fr_1.2fr_1fr] gap-3 px-4 py-2 text-[11px] font-bold tracking-wide text-ink-400 uppercase sm:grid"><span>Material</span><span>System</span><span>Counted</span><span className="text-right">Difference</span></div>
      {list.map((r) => {
        const has = r.id in counts
        const diff = has ? r2(counts[r.id] - r.stock) : 0
        return (
          <div key={r.id} className="grid grid-cols-[1fr_7rem] items-center gap-3 border-t border-ink-50 px-4 py-2 text-[13px] sm:grid-cols-[2fr_1fr_1.2fr_1fr]">
            <span className="min-w-0"><span className="block truncate font-semibold">{r.name}</span><span className="text-[11px] text-ink-400 sm:hidden">System {fmt(r.stock, r.unit)}{has && diff ? ` · ${diff > 0 ? '+' : ''}${diff}` : ''}</span></span>
            <span className="hidden text-ink-500 tabular sm:block">{fmt(r.stock, r.unit)}</span>
            <div><Num value={counts[r.id] ?? 0} placeholder="—" onValue={(n) => setCounts({ ...counts, [r.id]: Math.max(0, n) })} onClear={() => setCounts(Object.fromEntries(Object.entries(counts).filter(([k]) => k !== r.id)))} suffix={r.unit} className="h-9" /></div>
            <span className={cn('hidden text-right font-bold tabular sm:block', !has || !diff ? 'text-ink-300' : diff > 0 ? 'text-brand-600' : 'text-rose-500')}>{has && diff ? `${diff > 0 ? '+' : ''}${diff} · ${inr(Math.round(diff * r.cost))}` : '—'}</span>
          </div>
        )
      })}
      <div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-ink-100 bg-white p-3">
        <input className={cn(inputCls, 'h-10 min-w-0 flex-1')} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note, e.g. Sunday closing count" />
        <span className={cn('text-sm font-bold tabular', value < 0 ? 'text-rose-500' : 'text-brand-600')}>{entered.length} counted · {value < 0 ? '−' : '+'}{inr(Math.abs(Math.round(value)))}</span>
        <Button tone="primary" disabled={!entered.length} onClick={() => {
          const v = saveCount(counts, me(), note || undefined)
          usePos.getState().log('Stock count', `${entered.length} materials counted · variance ${v < 0 ? '-' : '+'}₹${Math.abs(v)}${note ? ` · ${note}` : ''}`)
          toast({ title: 'Stock count saved', body: `Variance ${v < 0 ? '−' : '+'}${inr(Math.abs(v))}`, tone: 'success' })
          setCounts({}); setNote('')
        }}><CheckCircle2 size={15} /> Save count</Button>
      </div>
    </div>
  )
}

function AdjustTab() {
  const { rawMaterials, moves, move } = useOps()
  const toast = usePos((s) => s.toast)
  const [mode, setMode] = useState<'one' | 'count'>('one')
  const [rmId, setRm] = useState(rawMaterials[0]?.id)
  const [kind, setKind] = useState<'wastage' | 'adjustment'>('wastage')
  const [qty, setQty] = useState('')
  const [note, setNote] = useState('')
  const [filter, setFilter] = useState('')
  const r = rawMaterials.find((x) => x.id === rmId)
  const recent = [...moves].reverse().filter((m) => !filter || m.rmId === filter).slice(0, 60)
  return (
    <>
      <Segmented id="adj-mode" className="mb-3" value={mode} onChange={setMode} options={[{ value: 'one', label: <><ClipboardEdit size={14} /> Wastage & fixes</> }, { value: 'count', label: <><ClipboardList size={14} /> Full stock count</> }]} />
      {mode === 'count' ? <CountSheet /> : (
        <div className="grid gap-4 xl:grid-cols-[380px_1fr]">
          <div className="card h-fit space-y-3 p-4">
            <SectionTitle icon={<ClipboardEdit size={18} />}>Record a change</SectionTitle>
            <Segmented id="adj-kind" value={kind} onChange={setKind} options={[{ value: 'wastage', label: 'Wastage' }, { value: 'adjustment', label: 'Correction' }]} />
            <Field label="Material"><select className={inputCls} value={rmId} onChange={(e) => setRm(e.target.value)}>{rawMaterials.map((x) => <option key={x.id} value={x.id}>{x.name} ({fmt(x.stock, x.unit)})</option>)}</select></Field>
            <Field label={kind === 'wastage' ? `Quantity wasted (${r?.unit})` : `Change (+/−, ${r?.unit})`}><input className={inputCls} inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} placeholder={kind === 'wastage' ? '0.5' : '-0.3'} /></Field>
            <Field label="Reason"><input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder={kind === 'wastage' ? 'Spoiled / burnt / expired' : 'Found extra in cold room'} /></Field>
            {kind === 'wastage' && r && Number(qty) > 0 && <div className="text-xs text-ink-500">Loss {inr(Math.round(Math.abs(Number(qty)) * r.cost))}</div>}
            <Button tone="primary" className="w-full" disabled={!Number(qty) || !note || !r} onClick={() => {
              const n = kind === 'wastage' ? -Math.abs(Number(qty)) : Number(qty)
              move(rmId!, n, kind, me(), note)
              usePos.getState().log(kind === 'wastage' ? 'Wastage' : 'Stock adjustment', `${r!.name} ${n > 0 ? '+' : ''}${n} ${r!.unit} · ${note}`)
              toast({ title: kind === 'wastage' ? 'Wastage recorded' : 'Stock adjusted', body: `${r!.name} ${n > 0 ? '+' : ''}${n} ${r!.unit}`, tone: 'success' })
              setQty(''); setNote('')
            }}>Save</Button>
          </div>
          <div className="card overflow-hidden">
            <div className="flex items-center gap-2 p-4 pb-1">
              <SectionTitle icon={<Boxes size={18} />}>Stock ledger</SectionTitle>
              <select className={cn(inputCls, 'ml-auto h-9 w-44 text-xs')} value={filter} onChange={(e) => setFilter(e.target.value)}><option value="">All materials</option>{rawMaterials.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
            </div>
            {recent.map((m) => {
              const x = rawMaterials.find((y) => y.id === m.rmId)
              return (
                <div key={m.id} className="flex items-center gap-3 border-t border-ink-50 px-4 py-2.5 text-[13px]">
                  <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg', m.qty > 0 ? 'bg-brand-50 text-brand-600' : 'bg-rose-50 text-rose-500')}>{m.qty > 0 ? <ArrowDownLeft size={15} /> : <ArrowUpRight size={15} />}</span>
                  <span className="min-w-0 flex-1"><span className="font-semibold">{x?.name ?? 'Removed material'}</span><span className="block truncate text-[11px] text-ink-400">{m.note ?? m.reason} · {m.by} · {ago(m.at)}</span></span>
                  <Badge tone={reasonTone[m.reason] ?? 'gray'}>{m.reason === 'production' ? 'prep' : m.reason}</Badge>
                  <span className={cn('w-20 text-right font-bold tabular', m.qty > 0 ? 'text-brand-600' : 'text-rose-500')}>{m.qty > 0 ? '+' : ''}{fmt(m.qty, x?.unit ?? '')}</span>
                </div>
              )
            })}
            {!recent.length && <div className="p-6 text-center text-sm text-ink-400">No stock movements yet.</div>}
          </div>
        </div>
      )}
    </>
  )
}

// ------------------------------------------------------------------ screen

export default function Inventory() {
  const [tab, setTab] = useTab<Tab>('inventory', 'stock')
  const ops = useOps()
  const { rawMaterials, pos, moves } = ops
  const [newPrep, setNewPrep] = useState<RawMaterial | null>(null)
  const alerts = useMemo(() => stockAlerts(ops), [ops.rawMaterials, ops.moves, ops.outlet])
  const alertCount = new Set(alerts.map((a) => a.rm.id)).size
  const value = rawMaterials.reduce((a, r) => a + Math.max(0, r.stock) * r.cost, 0)
  const waste = -moves.filter((m) => m.reason === 'wastage' && m.at > Date.now() - 7 * 86400000).reduce((a, m) => a + m.qty * (rawMaterials.find((r) => r.id === m.rmId)?.cost ?? 0), 0)
  const addPrep = () => setNewPrep({ id: `rm_${Date.now()}`, name: '', unit: 'kg', stock: 0, min: 1, cost: 0, kind: 'prep', category: 'Prep' })
  return (
    <Page toolbar={<Segmented id="inv-tab" value={tab} onChange={setTab} options={[
        { value: 'stock', label: <><Boxes size={14} /> Stock</> },
        { value: 'alerts', label: <><BellRing size={14} /> Alerts</>, count: alertCount || undefined },
        { value: 'recipes', label: <><ChefHat size={14} /> Recipes</> },
        { value: 'prep', label: <><CookingPot size={14} /> Prep</> },
        { value: 'purchases', label: <><Truck size={14} /> Purchases</> },
        { value: 'suppliers', label: 'Suppliers' },
        { value: 'adjust', label: <><ClipboardEdit size={14} /> Wastage & count</> }
      ]} />} title="Inventory" subtitle="Raw materials, prep, purchasing and recipes. Every bill deducts ingredients automatically through the stock ledger.">
      <div className="mb-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard index={0} label="Materials" value={rawMaterials.length} icon={<Boxes size={20} />} sub={`${rawMaterials.filter((r) => r.kind === 'prep').length} made in kitchen`} />
        <button className="text-left" onClick={() => setTab('alerts')}><StatCard index={1} label="Need attention" value={alertCount} icon={<PackageX size={20} />} tone="red" sub={`${rawMaterials.filter((r) => r.stock < r.min).length} below minimum`} /></button>
        <StatCard index={2} label="Stock value" value={value} format={(n) => inr(Math.round(n))} icon={<IndianRupee size={20} />} tone="blue" />
        <StatCard index={3} label="Wastage (7 days)" value={waste} format={(n) => inr(Math.abs(Math.round(n)))} icon={<Trash2 size={20} />} tone="amber" sub={`${pos.filter((p) => p.status === 'ordered').length} POs awaiting delivery`} />
      </div>
      <AnimatePresence mode="wait">
        <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18 }}>
          {tab === 'stock' && <StockTab />}
          {tab === 'alerts' && <AlertsTab goTab={setTab} />}
          {tab === 'recipes' && <RecipesTab />}
          {tab === 'prep' && <PrepTab onNew={addPrep} />}
          {tab === 'purchases' && <PurchasesTab />}
          {tab === 'suppliers' && <SuppliersTab />}
          {tab === 'adjust' && <AdjustTab />}
        </motion.div>
      </AnimatePresence>
      <MaterialModal edit={newPrep} setEdit={setNewPrep} />
    </Page>
  )
}
