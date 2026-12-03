import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { UtensilsCrossed, Layers, Shapes, Award, PackageX, Plus, Search, X, Save, Globe, ImagePlus, Trash2, Pencil, Loader2, FolderPlus, ArrowUp, ArrowDown, Images, Upload, Download, Scale } from 'lucide-react'
import { usePos, newId, sortedCategories } from '@/store/pos'
import { Show } from '@/lib/access'
import { GST_RATES } from '@/lib/taxRates'
import { useOps } from '@/store/ops'
import type { MenuItem, CategoryId, Category, Station } from '@/data/seed'
import { Page, StatCard, Badge, Button, Toggle, VegDot, Drawer, Field, inputCls, Segmented, Modal, Empty } from '@/components/ui'
import { ItemPhoto } from '@/components/ItemPhoto'
import { MenuImport } from '@/components/MenuImport'
import { MenuExport } from '@/components/MenuExport'
import { uploadMenuPhoto } from '@/lib/media'
import { apiBase } from '@/lib/api'
import { MediaPicker } from '@/components/MediaLibrary'
import { useAccount } from '@/store/account'
import { errMsg } from '@/store/account'
import { inr, cn } from '@/lib/format'
import { useMedia } from '@/lib/useNow'

const stations: Station[] = ['Main', 'Tandoor', 'Beverage', 'Bar', 'Dessert']
const tags: NonNullable<MenuItem['tag']>[] = ['Bestseller', 'Popular', 'New', 'Chef special']
const catEmojis = ['🍢', '🍛', '🫓', '🍚', '🍜', '🍕', '🍔', '🥗', '🥪', '🌮', '🍝', '🥟', '🍤', '🍗', '🥘', '🥤', '☕', '🍹', '🍺', '🍨', '🍰', '🍩', '🥞', '🍳']
const hueOf = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 17)

// ------------------------------------------------------------------ category editor

function CategoryModal({ cat, onClose, onSaved }: { cat: Category | 'new' | null; onClose: () => void; onSaved?: (c: Category) => void }) {
  const { upsertCategory, removeCategory, menu, categories, toast } = usePos()
  const isNew = cat === 'new'
  const [d, setD] = useState<Category>({ id: '', name: '', emoji: '🍛', station: 'Main' })
  const [err, setErr] = useState('')
  useEffect(() => {
    if (cat) setD(cat === 'new' ? { id: newId('cat'), name: '', emoji: catEmojis[categories.length % catEmojis.length], station: 'Main' } : cat)
    setErr('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cat])
  if (!cat) return null
  const used = menu.filter((m) => m.category === d.id).length
  const save = async () => {
    const name = d.name.trim()
    if (name.length < 2) return setErr('Enter a category name.')
    if (categories.some((c) => c.id !== d.id && c.name.toLowerCase() === name.toLowerCase())) return setErr('You already have a category with this name.')
    if (!(await usePos.getState().requestApproval('menu.edit', `${isNew ? 'Add' : 'Edit'} category ${name}`))) return
    const c = { ...d, name }
    upsertCategory(c)
    toast({ title: isNew ? 'Category added' : 'Category saved', tone: 'success' })
    onSaved?.(c)
    onClose()
  }
  const del = async () => {
    if (used) return setErr(`Move or delete the ${used} item${used === 1 ? '' : 's'} in this category first.`)
    if (!(await usePos.getState().requestApproval('menu.edit', `Delete category ${d.name}`))) return
    removeCategory(d.id)
    toast({ title: 'Category deleted', tone: 'info' })
    onClose()
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={isNew ? 'New category' : `Edit ${d.name || 'category'}`}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          {!isNew && <Button tone="danger" onClick={del} className="mr-auto"><Trash2 size={15} /> Delete</Button>}
          <Button onClick={onClose}>Cancel</Button>
          <Button tone="primary" onClick={save}><Save size={15} /> Save</Button>
        </div>
      }
    >
      <div className="space-y-3">
        <Field label="Name"><input autoFocus value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && save()} className={inputCls} placeholder="For example Pizzas, Shakes, Thali" /></Field>
        <Field label="Icon" group>
          <div className="flex flex-wrap gap-1.5">
            {catEmojis.map((e) => (
              <button key={e} type="button" onClick={() => setD({ ...d, emoji: e })} className={cn('grid size-9 place-items-center rounded-lg text-lg ring-1', d.emoji === e ? 'bg-brand-50 ring-2 ring-brand-400' : 'bg-white ring-ink-100 hover:bg-ink-50')}>{e}</button>
            ))}
          </div>
        </Field>
        <Field group label="Kitchen station" hint="KOTs for items in this category print at this station.">
          <Segmented id="cat-station" value={d.station ?? 'Main'} onChange={(v) => setD({ ...d, station: v })} options={stations.map((s) => ({ value: s, label: s }))} />
        </Field>
        {err && <div className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-600">{err}</div>}
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------------ item editor

function Editor({ item, onClose, onImport }: { item: MenuItem; onClose: () => void; onImport?: () => void }) {
  const defaultGst = useOps((s) => s.outlet.gstRate)
  const { updateItem, addMenuItem, removeMenuItem, menu, toast } = usePos()
  const categories = sortedCategories(usePos((s) => s.categories))
  const [d, setD] = useState(item)
  const [uploading, setUploading] = useState(false)
  const [err, setErr] = useState('')
  const [newCat, setNewCat] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => (setD(item), setErr(''), setConfirmDel(false)), [item])
  const isNew = !menu.some((m) => m.id === item.id)
  const save = async () => {
    if (d.name.trim().length < 2) return setErr('Enter the item name.')
    const vs = (d.variants ?? []).filter((v) => v.name.trim())
    if (vs.some((v) => !v.price || v.price <= 0)) return setErr('Give every variation a price.')
    if (new Set(vs.map((v) => v.name.trim().toLowerCase())).size !== vs.length) return setErr('Two variations have the same name.')
    if (!vs.length && (!d.price || d.price <= 0)) return setErr('Enter a price.')
    if (!d.category || !categories.some((c) => c.id === d.category)) return setErr('Pick a category, or add one.')
    const code = d.code.trim() || d.name.trim().split(/\s+/).map((w) => w[0]).join('').toUpperCase().slice(0, 4)
    if (menu.some((m) => m.id !== d.id && m.code && m.code === code)) return setErr(`Short code ${code} is used by another item. Pick another one.`)
    if (!(await usePos.getState().requestApproval('menu.edit', `${isNew ? 'Add' : 'Edit'} ${d.name || 'item'} at ${inr(d.price)}`))) return
    const adds = (d.addOns ?? []).filter((a) => a.name.trim())
    if (d.soldBy && vs.length) return setErr('An item sold by weight cannot also have variations. Turn one of them off.')
    const next = { ...d, name: d.name.trim(), code, price: vs.length ? Math.min(...vs.map((v) => v.price)) : d.price, hue: d.image ? d.hue : d.hue || hueOf(d.name), variants: vs.length ? vs.map((v) => ({ ...v, name: v.name.trim() })) : undefined, addOns: adds.length ? adds.map((a) => ({ ...a, name: a.name.trim() })) : undefined }
    if (isNew) addMenuItem(next)
    else updateItem(d.id, next)
    toast({ title: isNew ? 'Item added' : 'Item saved', body: 'Synced to all counters and the QR menu', tone: 'success' })
    onClose()
  }
  const del = async () => {
    if (!(await usePos.getState().requestApproval('menu.edit', `Delete ${d.name}`))) return
    removeMenuItem(d.id)
    toast({ title: `${d.name} deleted`, tone: 'info' })
    onClose()
  }
  const account = useAccount((s) => s.account)
  const [lib, setLib] = useState(false)
  const pick = async (f?: File | null) => {
    if (!f) return
    setUploading(true)
    setErr('')
    try {
      const url = await uploadMenuPhoto(f)
      setD((x) => ({ ...x, image: url }))
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setUploading(false)
      if (file.current) file.current.value = ''
    }
  }
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-ink-100 p-4">
        <ItemPhoto item={d} className="size-12" emojiClass="text-2xl" rounded="rounded-2xl" />
        <div className="min-w-0 flex-1"><div className="truncate font-bold">{isNew ? 'New item' : d.name || 'Edit item'}</div><div className="text-xs text-ink-400">Code {d.code || 'set on save'}</div></div>
        <button onClick={onClose} className="grid size-8 place-items-center rounded-lg text-ink-400 hover:bg-ink-100" aria-label="Close"><X size={17} /></button>
      </div>
      <div className="scroll-thin min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        {isNew && onImport && (
          <button onClick={onImport} className="flex w-full items-center gap-3 rounded-2xl bg-brand-50 px-3 py-2.5 text-left ring-1 ring-brand-100 transition hover:bg-brand-100/70">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white text-brand-600 ring-1 ring-brand-100"><Upload size={17} /></span>
            <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-brand-800">Adding many dishes?</span><span className="block text-xs text-brand-700/80">Import your whole menu from Excel, CSV or text</span></span>
          </button>
        )}
        <div>
          <span className="mb-1 block text-xs font-semibold text-ink-500">Photo (optional)</span>
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => (e.preventDefault(), void pick(e.dataTransfer.files?.[0]))}
            className="relative flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-2xl bg-white ring-1 ring-ink-200 ring-dashed"
          >
            {d.image ? <ItemPhoto item={d} fill rounded="rounded-none" /> : (
              <div className="flex flex-col items-center gap-2 px-3 text-center">
                <ImagePlus size={26} className="text-brand-500" />
                <div className="flex flex-wrap justify-center gap-1.5">
                  <Button size="sm" tone="soft" onClick={() => file.current?.click()}>Upload a photo</Button>
                  {account && <Button size="sm" onClick={() => setLib(true)}><Images size={14} /> From library</Button>}
                </div>
                <span className="text-[11px] font-medium text-ink-400">Optional. Without a photo, the POS card shows the item name.</span>
              </div>
            )}
            {uploading && <div className="absolute inset-0 grid place-items-center bg-white/70"><Loader2 className="animate-spin text-brand-500" /></div>}
            {d.image && !uploading && (
              <div className="absolute right-2 bottom-2 flex gap-1.5">
                <Button size="sm" onClick={() => file.current?.click()}><ImagePlus size={14} /> Change</Button>
                {account && <Button size="sm" onClick={() => setLib(true)}><Images size={14} /> Library</Button>}
                <Button size="sm" onClick={() => setD({ ...d, image: undefined })}><Trash2 size={14} /> Remove</Button>
              </div>
            )}
          </div>
          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
          <MediaPicker open={lib} onClose={() => setLib(false)} accept={['image']} folder="Menu" title="Pick a photo" onPick={(f) => setD((x) => ({ ...x, image: f.url.startsWith('/api/') ? apiBase() + f.url : f.url }))} />
        </div>
        <Field label="Item name"><input className={inputCls} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder="For example Paneer Tikka" /></Field>
        <Field label="Description (optional)"><textarea rows={2} className={cn(inputCls, 'h-auto py-2')} value={d.description ?? ''} onChange={(e) => setD({ ...d, description: e.target.value.slice(0, 200) || undefined })} placeholder="Shown on the guest QR menu" /></Field>
        <Field label="Category">
          <div className="flex gap-2">
            <select className={inputCls} value={d.category} onChange={(e) => setD({ ...d, category: e.target.value as CategoryId })}>
              {!categories.some((c) => c.id === d.category) && <option value="">Pick a category</option>}
              {categories.map((c) => <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>)}
            </select>
            <Button onClick={() => setNewCat(true)} aria-label="New category"><FolderPlus size={16} /></Button>
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={d.soldBy ? `Price per ${d.soldBy} (₹)` : 'Price (₹)'} hint={d.variants?.length ? 'Set by the variations below' : d.soldBy ? `${inr(Math.round((d.price || 0) * 10) / 100, 2)} per 100 ${d.soldBy === 'L' ? 'ml' : 'g'}` : undefined}><input className={cn(inputCls, !!d.variants?.length && 'bg-ink-50 text-ink-400')} disabled={!!d.variants?.length} inputMode="numeric" value={d.variants?.length ? Math.min(...d.variants.map((v) => v.price || 0)) || '' : d.price || ''} onChange={(e) => setD({ ...d, price: Number(e.target.value.replace(/\D/g, '')) })} placeholder="0" /></Field>
          <Field label="Short code"><input className={cn(inputCls, 'uppercase')} value={d.code} onChange={(e) => setD({ ...d, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) })} placeholder="Auto" /></Field>
          <Field label="Stock"><input className={inputCls} inputMode="numeric" value={d.stock} onChange={(e) => setD({ ...d, stock: Number(e.target.value.replace(/\D/g, '')) })} /></Field>
          <Field label="Prep time (min)"><input className={inputCls} inputMode="numeric" value={d.prepMins} onChange={(e) => setD({ ...d, prepMins: Number(e.target.value.replace(/\D/g, '').slice(0, 3)) })} /></Field>
          <Field label="Tag">
            <select className={inputCls} value={d.tag ?? ''} onChange={(e) => setD({ ...d, tag: (e.target.value || undefined) as MenuItem['tag'] })}>
              <option value="">None</option>
              {tags.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </Field>
          <Field label="GST rate" hint={d.gstRate === undefined ? `Outlet default (${defaultGst}%)` : undefined}>
            <select className={inputCls} value={d.gstRate ?? ''} onChange={(e) => setD({ ...d, gstRate: e.target.value === '' ? undefined : Number(e.target.value) })}>
              <option value="">Outlet default</option>
              {GST_RATES.map((r) => <option key={r} value={r}>{r === 0 ? '0% (nil / exempt)' : `${r}%`}</option>)}
            </select>
          </Field>
          <Field label="HSN / SAC" hint="Blank = 996331 restaurant service"><input className={cn(inputCls, 'font-mono')} inputMode="numeric" value={d.hsn ?? ''} onChange={(e) => setD({ ...d, hsn: e.target.value.replace(/\D/g, '').slice(0, 8) || undefined })} placeholder="996331" /></Field>
        </div>
        <div>
          <span className="mb-1 block text-xs font-semibold text-ink-500">Type</span>
          <Segmented id="veg" value={d.veg ? 'veg' : 'non'} onChange={(v) => setD({ ...d, veg: v === 'veg' })} options={[{ value: 'veg', label: <><VegDot veg /> Veg</> }, { value: 'non', label: <><VegDot veg={false} /> Non-veg</> }]} />
        </div>
        <div className="space-y-2 rounded-xl bg-white p-3 ring-1 ring-ink-100">
          <div className="flex items-center justify-between text-sm font-semibold">Available for billing <Toggle on={d.available} onChange={(v) => setD({ ...d, available: v })} /></div>
          <div className="flex items-center justify-between text-sm font-semibold"><span className="flex items-center gap-1.5"><Globe size={14} className="text-ink-400" /> On the guest QR menu</span><Toggle on={d.available} onChange={(v) => setD({ ...d, available: v })} /></div>
        </div>
        <SoldByWeight d={d} setD={setD} />
        {!d.soldBy && <Variations d={d} setD={setD} />}
        <AddOns d={d} setD={setD} />
        {!isNew && (
          confirmDel ? (
            <div className="flex items-center gap-2 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">Delete {d.name}?<Button size="sm" tone="danger" className="ml-auto" onClick={del}>Delete</Button><Button size="sm" onClick={() => setConfirmDel(false)}>Keep</Button></div>
          ) : (
            <button type="button" onClick={() => setConfirmDel(true)} className="flex items-center gap-1.5 text-sm font-semibold text-rose-600"><Trash2 size={14} /> Delete this item</button>
          )
        )}
        {err && <div className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-600">{err}</div>}
      </div>
      <div className="flex gap-2 border-t border-ink-100 p-4">
        <Button className="flex-1" onClick={onClose}>Cancel</Button>
        <Button tone="primary" className="flex-1" disabled={uploading} onClick={save}><Save size={16} /> Save</Button>
      </div>
      <CategoryModal cat={newCat ? 'new' : null} onClose={() => setNewCat(false)} onSaved={(c) => setD((x) => ({ ...x, category: c.id }))} />
    </div>
  )
}

// ------------------------------------------------------------------ sold by weight

function SoldByWeight({ d, setD }: { d: MenuItem; setD: (f: (x: MenuItem) => MenuItem) => void }) {
  const on = !!d.soldBy
  return (
    <div className={cn('rounded-2xl p-3 ring-1 transition-colors', on ? 'bg-saffron-50/60 ring-saffron-200' : 'bg-white ring-ink-100')}>
      <div className="flex items-center gap-3">
        <span className={cn('grid size-9 shrink-0 place-items-center rounded-xl', on ? 'bg-saffron-400 text-ink-900' : 'bg-ink-50 text-ink-400')}><Scale size={17} /></span>
        <div className="flex-1">
          <div className="text-sm font-bold">Sell by weight</div>
          <div className="text-xs text-ink-400">Sweets, dry fruits, paneer. The cashier enters grams and the bill is priced for that weight.</div>
        </div>
        <Toggle on={on} onChange={(v) => setD((x) => ({ ...x, soldBy: v ? 'kg' : undefined, variants: v ? undefined : x.variants }))} label="Sell by weight" />
      </div>
      <AnimatePresence initial={false}>
        {on && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="mt-3">
              <Segmented id="sold-by" value={d.soldBy ?? 'kg'} onChange={(v) => setD((x) => ({ ...x, soldBy: v }))} options={[{ value: 'kg', label: 'Per kg · grams' }, { value: 'L', label: 'Per litre · ml' }]} />
            </div>
            <p className="mt-2 text-[11px] text-ink-500">
              Example: at {inr(d.price || 600)}/{d.soldBy}, 250 {d.soldBy === 'L' ? 'ml' : 'g'} bills {inr(Math.round((d.price || 600) * 0.25 * 100) / 100, 2)}. The weight prints on the KOT and the bill. Guests on the QR menu and website pick 100 {d.soldBy === 'L' ? 'ml' : 'g'} to 1 {d.soldBy}.
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ------------------------------------------------------------------ variations and add-ons

const PRESETS: { label: string; names: string[]; ratio: number[] }[] = [
  { label: 'Half / Full', names: ['Half', 'Full'], ratio: [0.6, 1] },
  { label: 'Small / Medium / Large', names: ['Small', 'Medium', 'Large'], ratio: [0.75, 1, 1.3] },
  { label: 'Regular / Large', names: ['Regular', 'Large'], ratio: [1, 1.35] },
  { label: 'Veg / Chicken / Mutton', names: ['Veg', 'Chicken', 'Mutton'], ratio: [0.85, 1, 1.25] }
]

function Variations({ d, setD }: { d: MenuItem; setD: (f: (x: MenuItem) => MenuItem) => void }) {
  const list = d.variants ?? []
  const on = list.length > 0
  const base = d.price || 100
  const set = (variants: MenuItem['variants']) => setD((x) => ({ ...x, variants: variants?.length ? variants : undefined }))
  const round5 = (n: number) => Math.max(5, Math.round(n / 5) * 5)
  return (
    <div className="rounded-2xl bg-white p-3 ring-1 ring-ink-100">
      <div className="flex items-center gap-3">
        <div className="flex-1">
          <div className="text-sm font-bold">Variations</div>
          <div className="text-xs text-ink-400">Sizes or portions, each with its own price</div>
        </div>
        <Toggle on={on} onChange={(v) => set(v ? [{ id: newId('v'), name: 'Half', price: round5(base * 0.6) }, { id: newId('v'), name: 'Full', price: base }] : undefined)} label="Variations" />
      </div>
      <AnimatePresence initial={false}>
        {on && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="no-scrollbar mt-3 flex gap-1.5 overflow-x-auto">
              {PRESETS.map((p) => (
                <button key={p.label} type="button" onClick={() => set(p.names.map((n, i) => ({ id: newId('v'), name: n, price: round5(base * p.ratio[i]) })))} className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold text-ink-600 ring-1 ring-ink-200 hover:bg-brand-50 hover:text-brand-700 hover:ring-brand-200">{p.label}</button>
              ))}
            </div>
            <div className="mt-2.5 space-y-1.5">
              <div className="grid grid-cols-[1fr_6.5rem_2rem] gap-2 px-1 text-[10.5px] font-bold tracking-wide text-ink-400 uppercase"><span>Name</span><span>Price ₹</span><span /></div>
              <AnimatePresence initial={false}>
                {list.map((v, i) => (
                  <motion.div layout key={v.id} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 20 }} className="grid grid-cols-[1fr_6.5rem_2rem] items-center gap-2">
                    <input className={cn(inputCls, 'h-9')} value={v.name} placeholder={`Variation ${i + 1}`} onChange={(e) => set(list.map((x, j) => (j === i ? { ...x, name: e.target.value.slice(0, 30) } : x)))} />
                    <input className={cn(inputCls, 'h-9 tabular')} inputMode="numeric" value={v.price || ''} placeholder="0" onChange={(e) => set(list.map((x, j) => (j === i ? { ...x, price: Number(e.target.value.replace(/\D/g, '').slice(0, 6)) } : x)))} />
                    <button type="button" onClick={() => set(list.filter((_, j) => j !== i))} className="grid size-8 place-items-center rounded-lg text-ink-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Remove variation"><X size={15} /></button>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
            <button type="button" onClick={() => set([...list, { id: newId('v'), name: '', price: base }])} className="mt-2 flex items-center gap-1 text-xs font-bold text-brand-600"><Plus size={13} /> Add variation</button>
            <p className="mt-2 text-[11px] text-ink-400">The cashier and the guest pick one of these when adding the item. The lowest price shows on the menu.</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function AddOns({ d, setD }: { d: MenuItem; setD: (f: (x: MenuItem) => MenuItem) => void }) {
  const list = d.addOns ?? []
  const set = (addOns: MenuItem['addOns']) => setD((x) => ({ ...x, addOns: addOns?.length ? addOns : undefined }))
  return (
    <div className="rounded-2xl bg-white p-3 ring-1 ring-ink-100">
      <div className="flex items-center gap-3">
        <div className="flex-1">
          <div className="text-sm font-bold">Add-ons</div>
          <div className="text-xs text-ink-400">Extras like cheese or raita, added on top</div>
        </div>
        <button type="button" onClick={() => set([...list, { id: newId('a'), name: '', price: 0 }])} className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-brand-600 hover:bg-brand-50"><Plus size={13} /> Add</button>
      </div>
      {list.length > 0 && (
        <div className="mt-2.5 space-y-1.5">
          {list.map((a, i) => (
            <div key={a.id} className="grid grid-cols-[1fr_6.5rem_2rem] items-center gap-2">
              <input className={cn(inputCls, 'h-9')} value={a.name} placeholder="Extra cheese" onChange={(e) => set(list.map((x, j) => (j === i ? { ...x, name: e.target.value.slice(0, 30) } : x)))} />
              <input className={cn(inputCls, 'h-9 tabular')} inputMode="numeric" value={a.price || ''} placeholder="Free" onChange={(e) => set(list.map((x, j) => (j === i ? { ...x, price: Number(e.target.value.replace(/\D/g, '').slice(0, 5)) } : x)))} />
              <button type="button" onClick={() => set(list.filter((_, j) => j !== i))} className="grid size-8 place-items-center rounded-lg text-ink-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Remove add-on"><X size={15} /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ screen

export default function MenuScreen() {
  const { menu, updateItem, upsertCategory } = usePos()
  const categories = sortedCategories(usePos((s) => s.categories))
  const [cat, setCat] = useState<CategoryId | 'all'>('all')
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState<MenuItem | null>(null)
  const [editCat, setEditCat] = useState<Category | 'new' | null>(null)
  const [importing, setImporting] = useState(false)
  const [exporting, setExporting] = useState(false)
  const wide = useMedia('(min-width: 1280px)')
  useEffect(() => {
    if (cat !== 'all' && !categories.some((c) => c.id === cat)) setCat('all')
  }, [categories, cat])
  const list = menu.filter((m) => (cat === 'all' || m.category === cat) && (!q || m.name.toLowerCase().includes(q.toLowerCase()) || m.code.toLowerCase().includes(q.toLowerCase())))

  const blank = (): MenuItem => ({ id: newId('m'), code: '', name: '', category: cat === 'all' ? categories[0]?.id ?? '' : cat, price: 0, veg: true, emoji: '🍽️', hue: 140, stock: 100, available: true, prepMins: 10 })
  const move = (c: Category, dir: -1 | 1) => {
    const i = categories.findIndex((x) => x.id === c.id)
    const other = categories[i + dir]
    if (!other) return
    // Re-number everything so equal sort values from older data line up.
    categories.forEach((x, j) => {
      const sort = x.id === c.id ? i + dir + 1 : x.id === other.id ? i + 1 : j + 1
      if (x.sort !== sort) upsertCategory({ ...x, sort })
    })
  }

  return (
    <div className="flex h-full">
      <div className="min-w-0 flex-1">
        <Page
          title="Item menu"
          toolbar={<div className="relative w-full sm:w-80"><Search size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search items or codes" className={cn(inputCls, 'pl-9')} /></div>}
          actions={
            <>
              <Show id="menu.import"><Button aria-label="Import menu" onClick={() => setImporting(true)}><Upload size={16} /> <span className="hidden sm:inline">Import</span></Button></Show>
              {menu.length > 0 && <Show id="menu.import"><Button aria-label="Export full menu" onClick={() => setExporting(true)}><Download size={16} /> <span className="hidden sm:inline">Export</span></Button></Show>}
              <Show id="menu.add"><Button onClick={() => setEditCat('new')}><FolderPlus size={16} /> <span className="hidden sm:inline">Add category</span></Button></Show>
              <Show id="menu.add"><Button tone="primary" onClick={() => (categories.length ? setEdit(blank()) : setEditCat('new'))}><Plus size={16} /> Add item</Button></Show>
            </>
          }
        >
          <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-5 [&>*:last-child]:col-span-2 lg:[&>*:last-child]:col-span-1">
            <StatCard index={0} label="Items" value={menu.length} icon={<UtensilsCrossed size={20} />} />
            <StatCard index={1} label="Categories" value={categories.length} icon={<Shapes size={20} />} tone="blue" />
            <StatCard index={2} label="With variants" value={menu.filter((m) => m.variants).length} icon={<Layers size={20} />} tone="violet" />
            <StatCard index={3} label="Bestsellers" value={menu.filter((m) => m.tag === 'Bestseller').length} icon={<Award size={20} />} tone="amber" />
            <StatCard index={4} label="Low stock" value={menu.filter((m) => m.stock <= 6).length} icon={<PackageX size={20} />} tone="red" />
          </div>

          {!categories.length ? (
            <div className="card">
              <Empty icon={<Shapes size={26} />} title="Start with your categories" body="Add categories like Starters, Main Course or Beverages, then add items with photos and prices." action={<div className="flex flex-wrap justify-center gap-2"><Button tone="primary" onClick={() => setEditCat('new')}><FolderPlus size={16} /> Add first category</Button><Button onClick={() => setImporting(true)}><Upload size={16} /> Import from Excel or CSV</Button></div>} />
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
              <div className="card no-scrollbar flex gap-1.5 overflow-x-auto p-2 lg:sticky lg:top-0 lg:max-h-[calc(100dvh-9rem)] lg:flex-col lg:gap-0.5 lg:self-start lg:overflow-y-auto">
                {[{ id: 'all' as const, name: 'All items', emoji: '🍽️' } as Category, ...categories].map((c, ci) => {
                  const active = cat === c.id
                  const n = c.id === 'all' ? menu.length : menu.filter((m) => m.category === c.id).length
                  return (
                    <div key={c.id} className="group relative flex shrink-0 items-center rounded-xl ring-1 ring-ink-100 lg:ring-0">
                      <button onClick={() => setCat(c.id)} className={cn('relative flex flex-1 items-center gap-2 rounded-xl px-3 py-2 text-left text-[13px] font-semibold', active ? 'text-brand-800' : 'text-ink-600 hover:bg-ink-50')}>
                        {active && <motion.span layoutId="menu-cat" className="absolute inset-0 rounded-xl bg-brand-50 ring-1 ring-brand-100" />}
                        <span className="relative">{c.emoji}</span>
                        <span className="relative min-w-0 flex-1 truncate whitespace-nowrap">{c.name}</span>
                        <span className="relative w-5 text-right text-xs text-ink-300 tabular">{n}</span>
                      </button>
                      {c.id !== 'all' && (
                        <span className="flex items-center gap-0.5 pr-1">
                          <button onClick={() => move(c, -1)} disabled={ci === 1} className="hidden size-7 place-items-center rounded-md text-ink-400 hover:bg-ink-100 disabled:opacity-30 lg:grid" aria-label="Move up"><ArrowUp size={12} /></button>
                          <button onClick={() => move(c, 1)} disabled={ci === categories.length} className="hidden size-7 place-items-center rounded-md text-ink-400 hover:bg-ink-100 disabled:opacity-30 lg:grid" aria-label="Move down"><ArrowDown size={12} /></button>
                          <button onClick={() => setEditCat(c)} className="grid size-7 place-items-center rounded-md text-ink-400 hover:bg-brand-50 hover:text-brand-700" aria-label={`Edit ${c.name}`}><Pencil size={13} /></button>
                        </span>
                      )}
                    </div>
                  )
                })}
                <button onClick={() => setEditCat('new')} className="flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-[13px] font-bold text-brand-600 hover:bg-brand-50"><Plus size={14} /> New category</button>
              </div>

              <div className="card overflow-hidden">
                <div className="hidden grid-cols-[2.2fr_0.7fr_0.9fr_1fr_0.7fr] gap-3 px-4 py-2.5 text-[11px] font-bold tracking-wide text-ink-400 uppercase md:grid">
                  <span>Item</span><span>Code</span><span>Price</span><span>Stock</span><span className="text-right">On / off</span>
                </div>
                {!list.length && (
                  <Empty icon={<UtensilsCrossed size={26} />} title={q ? 'No match' : 'No items here yet'} body={q ? 'Try another name or code.' : 'Add your first dish with a photo and price.'} action={!q ? <Button tone="primary" onClick={() => setEdit(blank())}><Plus size={16} /> Add item</Button> : undefined} />
                )}
                <AnimatePresence initial={false}>
                  {list.map((m) => (
                    <motion.div layout key={m.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setEdit(m)} className={cn('grid cursor-pointer grid-cols-[1fr_auto] items-center gap-3 border-t border-ink-50 px-4 py-2.5 text-[13px] transition-colors hover:bg-ink-50 md:grid-cols-[2.2fr_0.7fr_0.9fr_1fr_0.7fr]', !m.available && 'opacity-60', edit?.id === m.id && 'bg-brand-50/60')}>
                      <span className="flex min-w-0 items-center gap-3">
                        <ItemPhoto item={m} className="size-11" emojiClass="text-xl" />
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5 truncate font-semibold"><VegDot veg={m.veg} />{m.name}</span>
                          <span className="flex gap-1.5 pt-0.5">
                            {m.tag && <Badge tone="green" className="!text-[10px]">{m.tag}</Badge>}
                            {m.variants && <Badge tone="violet" className="!text-[10px]">{m.variants.length} variants</Badge>}
                            <span className="text-[11px] font-bold text-brand-700 md:hidden">{inr(m.price)}{m.soldBy ? `/${m.soldBy}` : ''}</span>
                          </span>
                        </span>
                      </span>
                      <span className="hidden font-mono text-xs font-bold text-ink-500 md:block">{m.code}</span>
                      <span className="hidden font-bold tabular md:block">{inr(m.price)}{m.soldBy && <span className="text-xs font-semibold text-ink-400">/{m.soldBy}</span>}</span>
                      <span className="hidden items-center gap-2 md:flex">
                        <span className="h-1.5 w-14 overflow-hidden rounded-full bg-ink-100"><span className={cn('block h-full rounded-full', m.stock <= 6 ? 'bg-rose-400' : m.stock < 30 ? 'bg-saffron-400' : 'bg-brand-500')} style={{ width: `${Math.min(100, m.stock)}%` }} /></span>
                        <span className={cn('text-xs font-bold tabular', m.stock <= 6 && 'text-rose-500')}>{m.stock}</span>
                      </span>
                      <span className="flex justify-end" onClick={(e) => e.stopPropagation()}><Toggle on={m.available} onChange={(v) => updateItem(m.id, { available: v })} label="Available" /></span>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            </div>
          )}
        </Page>
      </div>
      {wide ? (
        <AnimatePresence>
          {edit && (
            <motion.aside initial={{ width: 0, opacity: 0 }} animate={{ width: 400, opacity: 1 }} exit={{ width: 0, opacity: 0 }} className="shrink-0 overflow-hidden py-5 pr-5">
              <div className="card h-full w-[380px] overflow-hidden bg-ink-50"><Editor item={edit} onClose={() => setEdit(null)} onImport={() => { setEdit(null); setImporting(true) }} /></div>
            </motion.aside>
          )}
        </AnimatePresence>
      ) : (
        <Drawer open={!!edit} onClose={() => setEdit(null)}>{edit && <Editor item={edit} onClose={() => setEdit(null)} onImport={() => { setEdit(null); setImporting(true) }} />}</Drawer>
      )}
      <CategoryModal cat={editCat} onClose={() => setEditCat(null)} />
      <MenuImport open={importing} onClose={() => setImporting(false)} />
      <MenuExport open={exporting} onClose={() => setExporting(false)} />
    </div>
  )
}
