import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Boxes, Truck, ClipboardEdit, ChefHat, Plus, PackageX, IndianRupee, PackageCheck, Trash2, Phone, Search, ArrowDownLeft, ArrowUpRight } from 'lucide-react'
import { usePos } from '@/store/pos'
import { useOps, plateCost, type PoLine, type RawMaterial, type Unit } from '@/store/ops'
import { staff } from '@/data/seed'
import { Page, Segmented, StatCard, Badge, Button, Modal, Field, inputCls, Empty, VegDot, SectionTitle } from '@/components/ui'
import { inr, ago, cn } from '@/lib/format'
import { useTab } from '@/lib/useTab'

type Tab = 'stock' | 'purchases' | 'suppliers' | 'adjust' | 'recipes'

const me = () => staff.find((s) => s.id === usePos.getState().staffId)!.name
const fmt = (n: number, u: string) => `${Math.round(n * 100) / 100} ${u}`

function StockTab() {
  const { rawMaterials, suppliers, moves, upsertRm } = useOps()
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState<RawMaterial | null>(null)
  const list = rawMaterials.filter((r) => !q || r.name.toLowerCase().includes(q.toLowerCase()))
  const used = (id: string) => -moves.filter((m) => m.rmId === id && m.reason === 'sale' && m.at > Date.now() - 86400000).reduce((a, m) => a + m.qty, 0)
  return (
    <>
      <div className="mb-3 flex gap-2">
        <div className="relative flex-1 sm:max-w-xs"><Search size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search materials" className={cn(inputCls, 'pl-9')} /></div>
        <Button tone="primary" onClick={() => setEdit({ id: `rm_${Date.now()}`, name: '', unit: 'kg', stock: 0, min: 1, cost: 0 })}><Plus size={16} /> Material</Button>
      </div>
      <div className="card overflow-hidden">
        <div className="hidden grid-cols-[2fr_1.4fr_1fr_1fr_1fr] gap-3 px-4 py-2.5 text-[11px] font-bold tracking-wide text-ink-400 uppercase md:grid"><span>Material</span><span>Stock</span><span>Used 24h</span><span>Cost / unit</span><span className="text-right">Value</span></div>
        {list.map((r, i) => {
          const low = r.stock < r.min
          return (
            <motion.button key={r.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.015 }} onClick={() => setEdit(r)} className="grid w-full grid-cols-[1fr_auto] items-center gap-3 border-t border-ink-50 px-4 py-2.5 text-left text-[13px] hover:bg-ink-50 md:grid-cols-[2fr_1.4fr_1fr_1fr_1fr]">
              <span><span className="font-semibold">{r.name}</span><span className="block text-[11px] text-ink-400">{suppliers.find((s) => s.id === r.supplierId)?.name ?? 'No supplier'}</span></span>
              <span className="flex items-center gap-2">
                <span className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-ink-100 md:block"><motion.span initial={{ width: 0 }} animate={{ width: `${Math.min(100, (r.stock / (r.min * 3)) * 100)}%` }} className={cn('block h-full rounded-full', low ? 'bg-rose-400' : 'bg-brand-500')} /></span>
                <span className={cn('font-bold tabular', low && 'text-rose-500')}>{fmt(r.stock, r.unit)}</span>
                {low && <Badge tone="red">Low</Badge>}
              </span>
              <span className="hidden text-ink-500 tabular md:block">{fmt(used(r.id), r.unit)}</span>
              <span className="hidden tabular md:block">{inr(r.cost)}/{r.unit}</span>
              <span className="hidden text-right font-semibold tabular md:block">{inr(Math.round(r.stock * r.cost))}</span>
            </motion.button>
          )
        })}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.name ? `Edit ${edit.name}` : 'New raw material'}>
        {edit && (
          <div className="space-y-3">
            <Field label="Name"><input className={inputCls} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <div className="grid grid-cols-3 gap-2">
              <Field label="Unit"><select className={inputCls} value={edit.unit} onChange={(e) => setEdit({ ...edit, unit: e.target.value as Unit })}>{['kg', 'g', 'L', 'ml', 'pcs'].map((u) => <option key={u}>{u}</option>)}</select></Field>
              <Field label="Minimum"><input className={inputCls} inputMode="decimal" value={edit.min} onChange={(e) => setEdit({ ...edit, min: Number(e.target.value) || 0 })} /></Field>
              <Field label="Cost / unit ₹"><input className={inputCls} inputMode="decimal" value={edit.cost} onChange={(e) => setEdit({ ...edit, cost: Number(e.target.value) || 0 })} /></Field>
            </div>
            <Field label="Supplier"><select className={inputCls} value={edit.supplierId ?? ''} onChange={(e) => setEdit({ ...edit, supplierId: e.target.value || undefined })}><option value="">None</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
            <p className="text-xs text-ink-400">Stock changes only through purchases, sales and adjustments, so the ledger always adds up.</p>
            <Button tone="primary" className="w-full" disabled={!edit.name} onClick={() => (upsertRm(edit), setEdit(null))}>Save</Button>
          </div>
        )}
      </Modal>
    </>
  )
}

function PurchasesTab() {
  const { pos, suppliers, rawMaterials, createPo, setPoStatus } = useOps()
  const toast = usePos((s) => s.toast)
  const [open, setOpen] = useState(false)
  const [sup, setSup] = useState(suppliers[0]?.id ?? '')
  const [lines, setLines] = useState<PoLine[]>([])
  const suggest = () => {
    const low = rawMaterials.filter((r) => r.supplierId === sup && r.stock < r.min * 1.5)
    setLines(low.map((r) => ({ rmId: r.id, qty: Math.ceil(r.min * 2 - r.stock), rate: r.cost })))
  }
  return (
    <>
      <div className="mb-3 flex justify-end"><Button tone="primary" onClick={() => (setOpen(true), setLines([]))}><Plus size={16} /> Purchase order</Button></div>
      <div className="grid gap-3 md:grid-cols-2">
        {pos.map((p, i) => {
          const total = p.lines.reduce((a, l) => a + l.qty * l.rate, 0)
          return (
            <motion.div key={p.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }} className="card p-4">
              <div className="flex items-start justify-between">
                <div><div className="font-bold">PO #{p.no}</div><div className="text-xs text-ink-400">{suppliers.find((s) => s.id === p.supplierId)?.name} · {ago(p.at)}</div></div>
                <Badge tone={p.status === 'received' ? 'green' : p.status === 'ordered' ? 'amber' : 'gray'} dot>{p.status}</Badge>
              </div>
              <div className="mt-3 space-y-1 text-[13px]">
                {p.lines.map((l) => { const r = rawMaterials.find((x) => x.id === l.rmId); return <div key={l.rmId} className="flex justify-between"><span>{r?.name}</span><span className="text-ink-500 tabular">{l.qty} {r?.unit} × {inr(l.rate)}</span></div> })}
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-ink-100 pt-3">
                <span className="font-extrabold tabular">{inr(total)}</span>
                {p.status === 'ordered' && <Button size="sm" tone="primary" onClick={() => (setPoStatus(p.id, 'received', me()), toast({ title: `PO #${p.no} received`, body: 'Stock added to inventory', tone: 'success' }))}><PackageCheck size={14} /> Mark received</Button>}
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
        {lines.map((l, i) => (
          <div key={i} className="mb-2 grid grid-cols-[2fr_1fr_1fr_auto] gap-2">
            <select className={inputCls} value={l.rmId} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, rmId: e.target.value } : x)))}>{rawMaterials.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
            <input className={inputCls} inputMode="decimal" value={l.qty} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: Number(e.target.value) || 0 } : x)))} />
            <input className={inputCls} inputMode="decimal" value={l.rate} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, rate: Number(e.target.value) || 0 } : x)))} />
            <button onClick={() => setLines(lines.filter((_, j) => j !== i))} className="grid size-10 place-items-center rounded-xl text-ink-400 hover:bg-rose-50 hover:text-rose-500"><Trash2 size={16} /></button>
          </div>
        ))}
        <Button size="sm" onClick={() => setLines([...lines, { rmId: rawMaterials[0].id, qty: 1, rate: rawMaterials[0].cost }])}><Plus size={14} /> Add line</Button>
        <div className="mt-4 flex items-center justify-between">
          <span className="font-extrabold">{inr(lines.reduce((a, l) => a + l.qty * l.rate, 0))}</span>
          <Button tone="primary" disabled={!lines.length} onClick={() => (createPo(sup, lines), setOpen(false), toast({ title: 'Purchase order created', tone: 'success' }))}>Place order</Button>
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
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {suppliers.map((s, i) => (
          <motion.button key={s.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }} onClick={() => setEdit(s)} className="card p-4 text-left">
            <span className="grid size-10 place-items-center rounded-xl bg-saffron-50 text-saffron-600"><Truck size={19} /></span>
            <div className="mt-2 font-bold">{s.name}</div>
            <div className="text-xs text-ink-400">{s.category}</div>
            <div className="mt-1 flex items-center gap-1 text-xs text-ink-500"><Phone size={11} />{s.phone}</div>
            <div className="mt-3 flex items-center justify-between border-t border-ink-100 pt-2 text-xs"><span className="text-ink-400">{rawMaterials.filter((r) => r.supplierId === s.id).length} items</span><span className={cn('font-bold', s.balance > 0 ? 'text-rose-500' : 'text-brand-600')}>Payable {inr(s.balance)}</span></div>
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

function AdjustTab() {
  const { rawMaterials, moves, move } = useOps()
  const toast = usePos((s) => s.toast)
  const [rmId, setRm] = useState(rawMaterials[0]?.id)
  const [kind, setKind] = useState<'wastage' | 'adjustment'>('wastage')
  const [qty, setQty] = useState('')
  const [note, setNote] = useState('')
  const r = rawMaterials.find((x) => x.id === rmId)
  const recent = [...moves].reverse().slice(0, 40)
  return (
    <div className="grid gap-4 xl:grid-cols-[380px_1fr]">
      <div className="card h-fit space-y-3 p-4">
        <SectionTitle icon={<ClipboardEdit size={18} />}>Record a change</SectionTitle>
        <Segmented id="adj-kind" value={kind} onChange={setKind} options={[{ value: 'wastage', label: 'Wastage' }, { value: 'adjustment', label: 'Physical count fix' }]} />
        <Field label="Material"><select className={inputCls} value={rmId} onChange={(e) => setRm(e.target.value)}>{rawMaterials.map((x) => <option key={x.id} value={x.id}>{x.name} ({fmt(x.stock, x.unit)})</option>)}</select></Field>
        <Field label={kind === 'wastage' ? `Quantity wasted (${r?.unit})` : `Change (+/−, ${r?.unit})`}><input className={inputCls} inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} placeholder={kind === 'wastage' ? '0.5' : '-0.3'} /></Field>
        <Field label="Reason"><input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder={kind === 'wastage' ? 'Spoiled / burnt / expired' : 'Stock count on Friday'} /></Field>
        <Button tone="primary" className="w-full" disabled={!Number(qty) || !note} onClick={() => {
          const n = kind === 'wastage' ? -Math.abs(Number(qty)) : Number(qty)
          move(rmId!, n, kind, me(), note)
          usePos.getState().log(kind === 'wastage' ? 'Wastage' : 'Stock adjustment', `${r!.name} ${n > 0 ? '+' : ''}${n} ${r!.unit} · ${note}`)
          toast({ title: kind === 'wastage' ? 'Wastage recorded' : 'Stock adjusted', body: `${r!.name} ${n > 0 ? '+' : ''}${n} ${r!.unit}`, tone: 'success' })
          setQty(''); setNote('')
        }}>Save</Button>
      </div>
      <div className="card overflow-hidden">
        <div className="p-4 pb-1"><SectionTitle icon={<Boxes size={18} />}>Stock ledger</SectionTitle></div>
        {recent.map((m) => {
          const x = rawMaterials.find((y) => y.id === m.rmId)
          return (
            <div key={m.id} className="flex items-center gap-3 border-t border-ink-50 px-4 py-2.5 text-[13px]">
              <span className={cn('grid size-8 place-items-center rounded-lg', m.qty > 0 ? 'bg-brand-50 text-brand-600' : 'bg-rose-50 text-rose-500')}>{m.qty > 0 ? <ArrowDownLeft size={15} /> : <ArrowUpRight size={15} />}</span>
              <span className="min-w-0 flex-1"><span className="font-semibold">{x?.name}</span><span className="block truncate text-[11px] text-ink-400">{m.note ?? m.reason} · {m.by} · {ago(m.at)}</span></span>
              <Badge tone={m.reason === 'sale' ? 'blue' : m.reason === 'purchase' ? 'green' : m.reason === 'wastage' ? 'red' : 'amber'}>{m.reason}</Badge>
              <span className={cn('w-20 text-right font-bold tabular', m.qty > 0 ? 'text-brand-600' : 'text-rose-500')}>{m.qty > 0 ? '+' : ''}{fmt(m.qty, x?.unit ?? '')}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function RecipesTab() {
  const menu = usePos((s) => s.menu)
  const { recipes, rawMaterials, setRecipe } = useOps()
  const [sel, setSel] = useState(menu[0]?.id)
  const item = menu.find((m) => m.id === sel)
  const lines = recipes[sel ?? ''] ?? []
  const rows = useMemo(() => menu.map((m) => ({ m, cost: plateCost(m.id, recipes, rawMaterials) })), [menu, recipes, rawMaterials])
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_420px]">
      <div className="card overflow-hidden">
        <div className="hidden grid-cols-[2fr_1fr_1fr_1fr] gap-3 px-4 py-2.5 text-[11px] font-bold tracking-wide text-ink-400 uppercase sm:grid"><span>Dish</span><span>Price</span><span>Plate cost</span><span className="text-right">Food cost %</span></div>
        {rows.map(({ m, cost }) => {
          const pct = m.price ? (cost / m.price) * 100 : 0
          return (
            <button key={m.id} onClick={() => setSel(m.id)} className={cn('grid w-full grid-cols-[1fr_auto] items-center gap-3 border-t border-ink-50 px-4 py-2.5 text-left text-[13px] hover:bg-ink-50 sm:grid-cols-[2fr_1fr_1fr_1fr]', sel === m.id && 'bg-brand-50/60')}>
              <span className="flex items-center gap-2 font-semibold"><span>{m.emoji}</span><VegDot veg={m.veg} />{m.name}</span>
              <span className="hidden tabular sm:block">{inr(m.price)}</span>
              <span className="hidden tabular sm:block">{cost ? inr(Math.round(cost)) : '—'}</span>
              <span className="text-right"><Badge tone={!cost ? 'gray' : pct < 28 ? 'green' : pct < 35 ? 'amber' : 'red'}>{cost ? `${pct.toFixed(0)}%` : 'No recipe'}</Badge></span>
            </button>
          )
        })}
      </div>
      {item && (
        <div className="card h-fit p-4">
          <SectionTitle icon={<ChefHat size={18} />}>{item.emoji} {item.name}</SectionTitle>
          <p className="mb-3 text-xs text-ink-500">Each sale deducts these raw materials from stock automatically.</p>
          <AnimatePresence initial={false}>
            {lines.map((l, i) => {
              const r = rawMaterials.find((x) => x.id === l.rmId)
              return (
                <motion.div key={i} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mb-2 grid grid-cols-[2fr_1fr_auto] items-center gap-2 overflow-hidden">
                  <select className={inputCls} value={l.rmId} onChange={(e) => setRecipe(item.id, lines.map((x, j) => (j === i ? { ...x, rmId: e.target.value } : x)))}>{rawMaterials.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
                  <div className="relative"><input className={cn(inputCls, 'pr-9')} inputMode="decimal" value={l.qty} onChange={(e) => setRecipe(item.id, lines.map((x, j) => (j === i ? { ...x, qty: Number(e.target.value) || 0 } : x)))} /><span className="absolute top-1/2 right-3 -translate-y-1/2 text-xs text-ink-400">{r?.unit}</span></div>
                  <button onClick={() => setRecipe(item.id, lines.filter((_, j) => j !== i))} className="grid size-10 place-items-center rounded-xl text-ink-400 hover:bg-rose-50 hover:text-rose-500"><Trash2 size={16} /></button>
                </motion.div>
              )
            })}
          </AnimatePresence>
          <Button size="sm" onClick={() => setRecipe(item.id, [...lines, { rmId: rawMaterials[0].id, qty: 0.1 }])}><Plus size={14} /> Ingredient</Button>
          {(() => {
            const cost = plateCost(item.id, recipes, rawMaterials)
            return (
              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-ink-50 p-2.5"><div className="text-[11px] text-ink-400">Plate cost</div><div className="font-bold tabular">{inr(Math.round(cost))}</div></div>
                <div className="rounded-xl bg-ink-50 p-2.5"><div className="text-[11px] text-ink-400">Price</div><div className="font-bold tabular">{inr(item.price)}</div></div>
                <div className="rounded-xl bg-brand-50 p-2.5 text-brand-700"><div className="text-[11px] opacity-70">Margin</div><div className="font-bold tabular">{inr(Math.round(item.price - cost))}</div></div>
              </div>
            )
          })()}
        </div>
      )}
    </div>
  )
}

export default function Inventory() {
  const [tab, setTab] = useTab<Tab>('inventory', 'stock')
  const { rawMaterials, pos, moves } = useOps()
  const low = rawMaterials.filter((r) => r.stock < r.min).length
  const value = rawMaterials.reduce((a, r) => a + r.stock * r.cost, 0)
  const waste = -moves.filter((m) => m.reason === 'wastage' && m.at > Date.now() - 7 * 86400000).reduce((a, m) => a + m.qty * (rawMaterials.find((r) => r.id === m.rmId)?.cost ?? 0), 0)
  return (
    <Page title="Inventory" subtitle="Raw materials, purchasing and recipes. Every bill deducts ingredients automatically through the stock ledger.">
      <div className="mb-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard index={0} label="Raw materials" value={rawMaterials.length} icon={<Boxes size={20} />} />
        <StatCard index={1} label="Below minimum" value={low} icon={<PackageX size={20} />} tone="red" />
        <StatCard index={2} label="Stock value" value={value} format={(n) => inr(Math.round(n))} icon={<IndianRupee size={20} />} tone="blue" />
        <StatCard index={3} label="Wastage (7 days)" value={waste} format={(n) => inr(Math.abs(Math.round(n)))} icon={<Trash2 size={20} />} tone="amber" sub={`${pos.filter((p) => p.status === 'ordered').length} POs awaiting delivery`} />
      </div>
      <Segmented id="inv-tab" className="mb-4" value={tab} onChange={setTab} options={[
        { value: 'stock', label: <><Boxes size={14} /> Stock</> },
        { value: 'purchases', label: <><Truck size={14} /> Purchases</> },
        { value: 'suppliers', label: 'Suppliers' },
        { value: 'adjust', label: <><ClipboardEdit size={14} /> Adjust & wastage</> },
        { value: 'recipes', label: <><ChefHat size={14} /> Recipes & costing</> }
      ]} />
      <AnimatePresence mode="wait">
        <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18 }}>
          {tab === 'stock' && <StockTab />}
          {tab === 'purchases' && <PurchasesTab />}
          {tab === 'suppliers' && <SuppliersTab />}
          {tab === 'adjust' && <AdjustTab />}
          {tab === 'recipes' && <RecipesTab />}
        </motion.div>
      </AnimatePresence>
      {rawMaterials.length === 0 && <Empty icon={<Boxes size={26} />} title="No materials" />}
    </Page>
  )
}
