import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { UtensilsCrossed, Layers, Shapes, Award, PackageX, Plus, Upload, Download, Search, X, Save, Globe } from 'lucide-react'
import { usePos, newId } from '@/store/pos'
import { categories, type MenuItem, type CategoryId } from '@/data/seed'
import { Page, StatCard, Badge, Button, Toggle, VegDot, Drawer, Field, inputCls, Segmented } from '@/components/ui'
import { inr, cn } from '@/lib/format'
import { useMedia } from '@/lib/useNow'

function Editor({ item, onClose }: { item: MenuItem; onClose: () => void }) {
  const { updateItem, addMenuItem, menu, toast } = usePos()
  const [d, setD] = useState(item)
  useEffect(() => setD(item), [item])
  const isNew = !menu.some((m) => m.id === item.id)
  const save = async () => {
    if (!(await usePos.getState().requestApproval('menu.edit', `${isNew ? 'Add' : 'Edit'} ${d.name || 'item'} at ${inr(d.price)}`))) return
    if (isNew) addMenuItem(d)
    else updateItem(d.id, d)
    toast({ title: isNew ? 'Item added' : 'Item saved', body: 'Synced to all terminals and online channels', tone: 'success' })
    onClose()
  }
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-ink-100 p-4">
        <span className="grid size-12 place-items-center rounded-2xl text-2xl" style={{ background: `hsl(${d.hue} 90% 92%)` }}>{d.emoji}</span>
        <div className="flex-1"><div className="font-bold">{isNew ? 'New item' : 'Edit item'}</div><div className="text-xs text-ink-400">Code {d.code || '—'}</div></div>
        <button onClick={onClose} className="grid size-8 place-items-center rounded-lg text-ink-400 hover:bg-ink-100"><X size={17} /></button>
      </div>
      <div className="scroll-thin min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        <Field label="Item name"><input className={inputCls} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Price (₹)"><input className={inputCls} inputMode="numeric" value={d.price} onChange={(e) => setD({ ...d, price: Number(e.target.value.replace(/\D/g, '')) })} /></Field>
          <Field label="Short code"><input className={cn(inputCls, 'uppercase')} value={d.code} onChange={(e) => setD({ ...d, code: e.target.value.toUpperCase().slice(0, 4) })} /></Field>
          <Field label="Stock"><input className={inputCls} inputMode="numeric" value={d.stock} onChange={(e) => setD({ ...d, stock: Number(e.target.value.replace(/\D/g, '')) })} /></Field>
          <Field label="Emoji / icon"><input className={inputCls} value={d.emoji} onChange={(e) => setD({ ...d, emoji: e.target.value })} /></Field>
        </div>
        <Field label="Category">
          <select className={inputCls} value={d.category} onChange={(e) => setD({ ...d, category: e.target.value as CategoryId })}>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <div>
          <span className="mb-1 block text-xs font-semibold text-ink-500">Type</span>
          <Segmented id="veg" value={d.veg ? 'veg' : 'non'} onChange={(v) => setD({ ...d, veg: v === 'veg' })} options={[{ value: 'veg', label: <><VegDot veg /> Veg</> }, { value: 'non', label: <><VegDot veg={false} /> Non-veg</> }]} />
        </div>
        <div className="space-y-2 rounded-xl bg-white p-3 ring-1 ring-ink-100">
          <div className="flex items-center justify-between text-sm font-semibold">Available for billing <Toggle on={d.available} onChange={(v) => setD({ ...d, available: v })} /></div>
          <div className="flex items-center justify-between text-sm font-semibold"><span className="flex items-center gap-1.5"><Globe size={14} className="text-ink-400" /> Swiggy, Zomato, ONDC</span><Toggle on={d.available} onChange={(v) => setD({ ...d, available: v })} /></div>
        </div>
        {d.variants && (
          <div>
            <span className="mb-1 block text-xs font-semibold text-ink-500">Variants</span>
            <div className="space-y-1.5">
              {d.variants.map((v, i) => (
                <div key={v.id} className="flex items-center gap-2">
                  <input className={cn(inputCls, 'h-9 flex-1')} value={v.name} onChange={(e) => setD({ ...d, variants: d.variants!.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
                  <input className={cn(inputCls, 'h-9 w-24')} value={v.price} onChange={(e) => setD({ ...d, variants: d.variants!.map((x, j) => (j === i ? { ...x, price: Number(e.target.value.replace(/\D/g, '')) } : x)) })} />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="flex gap-2 border-t border-ink-100 p-4">
        <Button className="flex-1" onClick={onClose}>Cancel</Button>
        <Button tone="primary" className="flex-1" onClick={save}><Save size={16} /> Save</Button>
      </div>
    </div>
  )
}

export default function MenuScreen() {
  const { menu, updateItem } = usePos()
  const [cat, setCat] = useState<CategoryId | 'all'>('all')
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState<MenuItem | null>(null)
  const wide = useMedia('(min-width: 1280px)')
  const list = menu.filter((m) => (cat === 'all' || m.category === cat) && (!q || m.name.toLowerCase().includes(q.toLowerCase()) || m.code.toLowerCase().includes(q.toLowerCase())))

  const blank = (): MenuItem => ({ id: newId('m'), code: '', name: '', category: cat === 'all' ? 'starters' : cat, price: 0, veg: true, emoji: '🍽️', hue: 140, stock: 0, available: true, prepMins: 10 })

  return (
    <div className="flex h-full">
      <div className="min-w-0 flex-1">
        <Page
          title="Item menu"
          subtitle="The cloud menu is the source of truth. Price and stock changes reach every counter and delivery app."
          actions={
            <>
              <Button><Upload size={16} /> <span className="hidden sm:inline">Import</span></Button>
              <Button><Download size={16} /> <span className="hidden sm:inline">Export</span></Button>
              <Button tone="primary" onClick={() => setEdit(blank())}><Plus size={16} /> Add item</Button>
            </>
          }
        >
          <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-5">
            <StatCard index={0} label="Items" value={menu.length} icon={<UtensilsCrossed size={20} />} />
            <StatCard index={1} label="Categories" value={categories.length} icon={<Shapes size={20} />} tone="blue" />
            <StatCard index={2} label="With variants" value={menu.filter((m) => m.variants).length} icon={<Layers size={20} />} tone="violet" />
            <StatCard index={3} label="Bestsellers" value={menu.filter((m) => m.tag === 'Bestseller').length} icon={<Award size={20} />} tone="amber" />
            <StatCard index={4} label="Low stock" value={menu.filter((m) => m.stock <= 6).length} icon={<PackageX size={20} />} tone="red" />
          </div>

          <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
            <div className="card no-scrollbar flex gap-1 overflow-x-auto p-2 lg:flex-col lg:self-start">
              {[{ id: 'all' as const, name: 'All items', emoji: '🍽️' }, ...categories].map((c) => {
                const active = cat === c.id
                const n = c.id === 'all' ? menu.length : menu.filter((m) => m.category === c.id).length
                return (
                  <button key={c.id} onClick={() => setCat(c.id)} className={cn('relative flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-left text-[13px] font-semibold', active ? 'text-brand-800' : 'text-ink-600 hover:bg-ink-50')}>
                    {active && <motion.span layoutId="menu-cat" className="absolute inset-0 rounded-xl bg-brand-50 ring-1 ring-brand-100" />}
                    <span className="relative">{c.emoji}</span>
                    <span className="relative flex-1 whitespace-nowrap">{c.name}</span>
                    <span className="relative text-xs text-ink-300 tabular">{n}</span>
                  </button>
                )
              })}
            </div>

            <div className="card overflow-hidden">
              <div className="border-b border-ink-100 p-3">
                <div className="relative">
                  <Search size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-400" />
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search items or codes" className={cn(inputCls, 'pl-9')} />
                </div>
              </div>
              <div className="hidden grid-cols-[2.2fr_0.7fr_0.9fr_1fr_0.7fr] gap-3 px-4 py-2.5 text-[11px] font-bold tracking-wide text-ink-400 uppercase md:grid">
                <span>Item</span><span>Code</span><span>Price</span><span>Stock</span><span className="text-right">On / off</span>
              </div>
              <AnimatePresence initial={false}>
                {list.map((m) => (
                  <motion.div layout key={m.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setEdit(m)} className={cn('grid cursor-pointer grid-cols-[1fr_auto] items-center gap-3 border-t border-ink-50 px-4 py-2.5 text-[13px] transition-colors hover:bg-ink-50 md:grid-cols-[2.2fr_0.7fr_0.9fr_1fr_0.7fr]', !m.available && 'opacity-60', edit?.id === m.id && 'bg-brand-50/60')}>
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl text-xl" style={{ background: `hsl(${m.hue} 90% 94%)` }}>{m.emoji}</span>
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5 truncate font-semibold"><VegDot veg={m.veg} />{m.name}</span>
                        <span className="flex gap-1.5 pt-0.5">
                          {m.tag && <Badge tone="green" className="!text-[10px]">{m.tag}</Badge>}
                          {m.variants && <Badge tone="violet" className="!text-[10px]">{m.variants.length} variants</Badge>}
                          <span className="text-[11px] font-bold text-brand-700 md:hidden">{inr(m.price)}</span>
                        </span>
                      </span>
                    </span>
                    <span className="hidden font-mono text-xs font-bold text-ink-500 md:block">{m.code}</span>
                    <span className="hidden font-bold tabular md:block">{inr(m.price)}</span>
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
        </Page>
      </div>
      {wide ? (
        <AnimatePresence>
          {edit && (
            <motion.aside initial={{ width: 0, opacity: 0 }} animate={{ width: 380, opacity: 1 }} exit={{ width: 0, opacity: 0 }} className="shrink-0 overflow-hidden py-5 pr-5">
              <div className="card h-full w-[360px] overflow-hidden bg-ink-50"><Editor item={edit} onClose={() => setEdit(null)} /></div>
            </motion.aside>
          )}
        </AnimatePresence>
      ) : (
        <Drawer open={!!edit} onClose={() => setEdit(null)}>{edit && <Editor item={edit} onClose={() => setEdit(null)} />}</Drawer>
      )}
    </div>
  )
}
