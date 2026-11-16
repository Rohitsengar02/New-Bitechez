import { useEffect, useRef, useState } from 'react'
import { Plus, Pencil, Trash2, Package, ImagePlus, Loader2, Truck, IndianRupee, ShoppingCart, AlertTriangle, Settings2, Boxes, Star } from 'lucide-react'
import { Button, Modal, Field, Toggle, StatCard, Badge, inputCls } from '@/components/ui'
import { cn } from '@/lib/format'
import { mediaSrc, shrinkImage, uploadFile, dataUrlToBlob } from '@/lib/media'
import { ApiError } from '@/lib/api'
import { MediaPicker } from '@/components/MediaLibrary'
import { storeIcons } from '@/screens/Supplies'
import { useAdmin, useQuery, useDebounced, qs, aapi, act, can, date, rupees, Select, Pager, Loading, ErrorBox, PageHead, DataTable, SearchBox, rel } from './kit'

// Admin › E-commerce: the BiteChez supplies store that restaurants see under More tools › Order supplies.

type Cat = { id: string; name: string; icon: string; sort: number; active: boolean; products: number }
type Prod = { id: string; categoryId: string | null; name: string; description: string; unit: string; price: number; mrp: number | null; gstPct: number; image: string | null; minQty: number; maxQty: number; step: number; stock: number | null; active: boolean; featured: boolean; sort: number; sold: number }
type SOrder = {
  id: string; no: number; restaurant: string; outlet: string | null; placed_by_name: string; items: { name: string; qty: number; unit: string; price: number; amount: number }[]
  subtotal: number; gst: number; delivery: number; total: number; status: string; payment_method: string; payment_status: string
  ship_name: string; ship_phone: string; ship_address: string; note: string; admin_note: string; tracking: string; history: { at: string; status: string; note: string; by: string }[]; created_at: string
}
type Summary = { orders: number; open: number; shipped: number; sales: number; month: number; products: number; low: number; top: { name: string; qty: number; amount: number }[]; settings: { deliveryFee: number; freeAbove: number; cod: boolean; note: string } }

const blankProd = (categoryId: string | null): Omit<Prod, 'id' | 'sold'> => ({ categoryId, name: '', description: '', unit: 'piece', price: 0, mrp: null, gstPct: 18, image: null, minQty: 1, maxQty: 100, step: 1, stock: null, active: true, featured: false, sort: 0 })
const STATUSES = ['placed', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled']
const tone: Record<string, 'amber' | 'blue' | 'violet' | 'green' | 'gray'> = { placed: 'amber', confirmed: 'blue', packed: 'violet', shipped: 'blue', delivered: 'green', cancelled: 'gray' }
const num = (v: string) => Number(v.replace(/[^\d.]/g, '')) || 0

function Summary({ onSettings }: { onSettings: () => void }) {
  const { data } = useQuery<Summary>('/store/summary')
  return (
    <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatCard index={0} label="Sales this month" value={data?.month ?? 0} format={rupees} icon={<IndianRupee size={20} />} sub={`${rupees(data?.sales)} all time`} />
      <StatCard index={1} label="Orders to ship" value={data?.open ?? 0} icon={<ShoppingCart size={20} />} tone="amber" sub={`${data?.shipped ?? 0} on the way`} />
      <StatCard index={2} label="Products live" value={data?.products ?? 0} icon={<Boxes size={20} />} tone="blue" />
      <button onClick={onSettings} className="text-left"><StatCard index={3} label="Low stock" value={data?.low ?? 0} icon={<AlertTriangle size={20} />} tone="violet" sub={data ? `Delivery ${rupees(data.settings.deliveryFee)}, free above ${rupees(data.settings.freeAbove)}` : ''} /></button>
    </div>
  )
}

function StoreSettings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data } = useQuery<Summary>(open ? '/store/summary' : null)
  const [s, setS] = useState({ deliveryFee: 80, freeAbove: 1500, cod: true, note: '' })
  useEffect(() => void (data && setS(data.settings)), [data])
  return (
    <Modal open={open} onClose={onClose} title="Store settings" footer={<><Button onClick={onClose}>Cancel</Button><Button tone="primary" onClick={async () => (await act(() => aapi('PUT', '/store/settings', s), 'Store settings saved')) && onClose()}>Save</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Delivery charge (₹)"><input inputMode="numeric" value={s.deliveryFee} onChange={(e) => setS({ ...s, deliveryFee: num(e.target.value) })} className={inputCls} /></Field>
        <Field label="Free delivery above (₹)" hint="0 means never free"><input inputMode="numeric" value={s.freeAbove} onChange={(e) => setS({ ...s, freeAbove: num(e.target.value) })} className={inputCls} /></Field>
      </div>
      <label className="mt-3 flex items-center justify-between rounded-xl p-3 ring-1 ring-ink-100"><span className="text-sm font-semibold">Allow pay on delivery</span><Toggle on={s.cod} onChange={(cod) => setS({ ...s, cod })} /></label>
      <div className="mt-3"><Field label="Note shown in the store" hint="For example: Ships in 2 to 4 days"><input value={s.note} maxLength={300} onChange={(e) => setS({ ...s, note: e.target.value })} className={inputCls} /></Field></div>
    </Modal>
  )
}

function ProductModal({ value, cats, onClose, onSaved }: { value: (Omit<Prod, 'id' | 'sold'> & { id?: string }) | null; cats: Cat[]; onClose: () => void; onSaved: () => void }) {
  const [p, setP] = useState(value)
  const [uploading, setUploading] = useState(false)
  const [lib, setLib] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => setP(value), [value])
  if (!p) return null
  const ok = p.name.trim().length >= 2 && p.maxQty >= p.minQty && p.unit.trim()
  const upload = async (f: File) => {
    setUploading(true)
    await act(async () => {
      const data = await shrinkImage(f, 1000)
      try {
        // Product photos live on Cloudflare R2 with the rest of the BiteChez media.
        const blob = dataUrlToBlob(data)
        const r = await uploadFile(blob, { admin: useAdmin.getState().session?.token, name: `${f.name.replace(/\.[^.]+$/, '')}.${blob.type === 'image/webp' ? 'webp' : 'jpg'}`, folder: 'Store' })
        setP((x) => x && { ...x, image: r.url })
        return
      } catch (e) {
        if (!(e instanceof ApiError && e.code === 'storage_off')) throw e
      }
      const r = await aapi<{ url: string }>('POST', '/store/media', { data })
      setP((x) => x && { ...x, image: r.url })
    }, 'Photo uploaded')
    setUploading(false)
  }
  const save = async () => {
    const { id, ...body } = p
    if (await act(() => aapi(id ? 'PUT' : 'POST', id ? `/store/products/${id}` : '/store/products', body), id ? 'Product saved' : 'Product added')) onSaved()
  }
  return (
    <Modal open onClose={onClose} title={p.id ? 'Edit product' : 'New product'} wide footer={<><Button onClick={onClose}>Cancel</Button><Button tone="primary" disabled={!ok} onClick={save}>Save product</Button></>}>
      <div className="grid gap-4 md:grid-cols-[180px_1fr]">
        <div>
          <button onClick={() => file.current?.click()} className="relative grid aspect-square w-full place-items-center overflow-hidden rounded-2xl bg-ink-50 text-ink-400 ring-1 ring-ink-200 hover:ring-brand-300">
            {p.image ? <img src={mediaSrc(p.image)} alt="" className="size-full object-cover" /> : <span className="flex flex-col items-center gap-1 text-xs font-semibold"><ImagePlus size={26} /> Add photo</span>}
            {uploading && <span className="absolute inset-0 grid place-items-center bg-white/70"><Loader2 className="animate-spin text-brand-500" /></span>}
          </button>
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          <div className="mt-1.5 flex justify-center gap-3 text-xs font-bold text-ink-500">
            <button onClick={() => setLib(true)} className="hover:text-brand-600">From library</button>
            {p.image && <button onClick={() => setP({ ...p, image: null })} className="hover:text-rose-600">Remove photo</button>}
          </div>
          <MediaPicker open={lib} onClose={() => setLib(false)} admin={useAdmin.getState().session?.token} accept={['image']} folder="Store" title="Pick a product photo" onPick={(f) => setP((x) => x && { ...x, image: f.url })} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><Field label="Name"><input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} className={inputCls} /></Field></div>
          <div className="sm:col-span-2"><Field label="Description"><textarea rows={2} value={p.description} onChange={(e) => setP({ ...p, description: e.target.value })} className={cn(inputCls, 'h-auto py-2')} /></Field></div>
          <Field label="Category">
            <select value={p.categoryId ?? ''} onChange={(e) => setP({ ...p, categoryId: e.target.value || null })} className={inputCls}>
              <option value="">No category</option>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Sold per" hint="piece, roll, pack of 100, kg…"><input value={p.unit} onChange={(e) => setP({ ...p, unit: e.target.value })} className={inputCls} /></Field>
          <Field label="Price before GST (₹)"><input inputMode="numeric" value={p.price} onChange={(e) => setP({ ...p, price: Math.round(num(e.target.value)) })} className={inputCls} /></Field>
          <Field label="MRP (₹, optional)"><input inputMode="numeric" value={p.mrp ?? ''} onChange={(e) => setP({ ...p, mrp: e.target.value ? Math.round(num(e.target.value)) : null })} className={inputCls} /></Field>
          <Field label="GST %">
            <select value={p.gstPct} onChange={(e) => setP({ ...p, gstPct: Number(e.target.value) })} className={inputCls}>{[0, 5, 12, 18, 28].map((g) => <option key={g} value={g}>{g}%</option>)}</select>
          </Field>
          <Field label="Stock" hint="Leave empty to not track"><input inputMode="numeric" value={p.stock ?? ''} onChange={(e) => setP({ ...p, stock: e.target.value === '' ? null : Math.round(num(e.target.value)) })} className={inputCls} /></Field>
          <Field label="Least per order"><input inputMode="numeric" value={p.minQty} onChange={(e) => setP({ ...p, minQty: Math.max(1, Math.round(num(e.target.value))) })} className={inputCls} /></Field>
          <Field label="Most per order"><input inputMode="numeric" value={p.maxQty} onChange={(e) => setP({ ...p, maxQty: Math.max(1, Math.round(num(e.target.value))) })} className={inputCls} /></Field>
          <Field label="Order in steps of" hint={`Allowed: ${p.minQty}, ${p.minQty + p.step}, ${p.minQty + 2 * p.step}…`}><input inputMode="numeric" value={p.step} onChange={(e) => setP({ ...p, step: Math.max(1, Math.round(num(e.target.value))) })} className={inputCls} /></Field>
          <Field label="Sort order"><input inputMode="numeric" value={p.sort} onChange={(e) => setP({ ...p, sort: Math.round(num(e.target.value)) })} className={inputCls} /></Field>
          {p.maxQty < p.minQty && <p className="text-xs font-semibold text-rose-600 sm:col-span-2">Most per order must be at least the least per order.</p>}
          <label className="flex items-center justify-between rounded-xl p-2.5 ring-1 ring-ink-100"><span className="text-sm font-semibold">Show in store</span><Toggle on={p.active} onChange={(active) => setP({ ...p, active })} /></label>
          <label className="flex items-center justify-between rounded-xl p-2.5 ring-1 ring-ink-100"><span className="text-sm font-semibold">Popular (shown first)</span><Toggle on={p.featured} onChange={(featured) => setP({ ...p, featured })} /></label>
        </div>
      </div>
    </Modal>
  )
}

export function StoreProducts() {
  const { data, error, loading, reload } = useQuery<Prod[]>('/store/products')
  const cats = useQuery<Cat[]>('/store/categories')
  const [edit, setEdit] = useState<(Omit<Prod, 'id' | 'sold'> & { id?: string }) | null>(null)
  const [cat, setCat] = useState('')
  const [q, setQ] = useState('')
  const [settings, setSettings] = useState(false)
  const rows = (data ?? []).filter((p) => (!cat || p.categoryId === cat) && (!q || p.name.toLowerCase().includes(q.toLowerCase())))
  const catName = (id: string | null) => cats.data?.find((c) => c.id === id)?.name ?? 'No category'
  const manager = can('manager')
  return (
    <>
      <PageHead title="Products" sub="What restaurants can order from More tools › Order supplies." actions={<>{manager && <Button onClick={() => setSettings(true)}><Settings2 size={16} /> Store settings</Button>}{manager && <Button tone="primary" onClick={() => setEdit(blankProd(cat || null))}><Plus size={16} /> Add product</Button>}</>} />
      <Summary onSettings={() => setSettings(true)} />
      <div className="mb-3 flex flex-wrap gap-2">
        <SearchBox value={q} onChange={setQ} placeholder="Search products" />
        <Select label="Category" value={cat} onChange={setCat} options={[['', 'All categories'], ...(cats.data ?? []).map((c) => [c.id, c.name] as [string, string])]} />
      </div>
      {error && <ErrorBox msg={error} retry={reload} />}
      <div className="card overflow-hidden">
        {loading && !data ? <Loading /> : (
          <DataTable rows={rows} keyOf={(p) => p.id} onRow={manager ? (p) => setEdit(p) : undefined} empty="No products yet. Add the first one." cols={[
            { h: 'Product', cell: (p) => (
              <div className="flex items-center gap-3">
                <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-brand-50 text-brand-300">{p.image ? <img src={mediaSrc(p.image)} alt="" className="size-full object-cover" /> : <Package size={20} />}</span>
                <div className="min-w-0"><div className="flex items-center gap-1.5 truncate font-bold">{p.name}{p.featured && <Star size={12} className="fill-saffron-400 text-saffron-400" />}</div><div className="truncate text-xs text-ink-400">{catName(p.categoryId)} · per {p.unit}</div></div>
              </div>
            ) },
            { h: 'Price', cell: (p) => <span className="font-bold">{rupees(p.price)}<span className="text-xs font-normal text-ink-400"> +{p.gstPct}%</span></span> },
            { h: 'Order limits', cell: (p) => <span className="text-xs">{p.minQty} to {p.maxQty}{p.step > 1 ? `, steps of ${p.step}` : ''}</span> },
            { h: 'Stock', cell: (p) => p.stock === null ? <span className="text-xs text-ink-400">Not tracked</span> : <Badge tone={p.stock <= p.minQty * 2 ? 'amber' : 'green'}>{p.stock}</Badge> },
            { h: 'Sold', cell: (p) => p.sold, mobile: false },
            { h: 'Status', cell: (p) => <Badge tone={p.active ? 'green' : 'gray'}>{p.active ? 'Live' : 'Hidden'}</Badge> },
            { h: '', cell: (p) => manager && <div onClick={(e) => e.stopPropagation()} className="flex justify-end gap-1"><Button size="sm" tone="ghost" onClick={() => setEdit(p)}><Pencil size={14} /></Button><Button size="sm" tone="ghost" onClick={async () => confirm(`Delete ${p.name}?`) && (await act(() => aapi('DELETE', `/store/products/${p.id}`), 'Product deleted')) && reload()}><Trash2 size={14} /></Button></div> }
          ]} />
        )}
      </div>
      <ProductModal value={edit} cats={cats.data ?? []} onClose={() => setEdit(null)} onSaved={() => (setEdit(null), reload(), cats.reload())} />
      <StoreSettings open={settings} onClose={() => setSettings(false)} />
    </>
  )
}

export function StoreCategories() {
  const { data, error, loading, reload } = useQuery<Cat[]>('/store/categories')
  const [edit, setEdit] = useState<Partial<Cat> | null>(null)
  const manager = can('manager')
  const save = async () => {
    if (!edit) return
    const body = { name: edit.name ?? '', icon: edit.icon ?? 'package', sort: edit.sort ?? 0, active: edit.active ?? true }
    if (await act(() => aapi(edit.id ? 'PUT' : 'POST', edit.id ? `/store/categories/${edit.id}` : '/store/categories', body), 'Category saved')) (setEdit(null), reload())
  }
  return (
    <>
      <PageHead title="Categories" sub="Group supplies so restaurants find them quickly." actions={manager && <Button tone="primary" onClick={() => setEdit({ name: '', icon: 'package', sort: (data?.length ?? 0) + 1, active: true })}><Plus size={16} /> Add category</Button>} />
      {error && <ErrorBox msg={error} retry={reload} />}
      {loading && !data ? <Loading /> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {(data ?? []).map((c) => {
            const I = storeIcons[c.icon] ?? Package
            return (
              <div key={c.id} className="card flex items-center gap-3 p-4">
                <span className={cn('grid size-12 place-items-center rounded-2xl', c.active ? 'bg-brand-50 text-brand-600' : 'bg-ink-50 text-ink-400')}><I size={22} /></span>
                <div className="min-w-0 flex-1"><div className="truncate font-bold">{c.name}</div><div className="text-xs text-ink-400">{c.products} product{c.products === 1 ? '' : 's'} · order {c.sort}{c.active ? '' : ' · hidden'}</div></div>
                {manager && <Button size="sm" tone="ghost" onClick={() => setEdit(c)}><Pencil size={14} /></Button>}
                {manager && <Button size="sm" tone="ghost" onClick={async () => confirm(`Delete ${c.name}? Its products stay, without a category.`) && (await act(() => aapi('DELETE', `/store/categories/${c.id}`), 'Category deleted')) && reload()}><Trash2 size={14} /></Button>}
              </div>
            )
          })}
          {data && !data.length && <div className="card col-span-full py-14 text-center text-sm text-ink-400">No categories yet.</div>}
        </div>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit category' : 'New category'} footer={<><Button onClick={() => setEdit(null)}>Cancel</Button><Button tone="primary" disabled={(edit?.name ?? '').trim().length < 2} onClick={save}>Save</Button></>}>
        {edit && (
          <div className="space-y-3">
            <Field label="Name"><input autoFocus value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} className={inputCls} /></Field>
            <Field label="Icon" group>
              <div className="flex flex-wrap gap-2">
                {Object.entries(storeIcons).map(([k, I]) => (
                  <button key={k} type="button" onClick={() => setEdit({ ...edit, icon: k })} className={cn('grid size-11 place-items-center rounded-xl ring-1', edit.icon === k ? 'bg-brand-500 text-white ring-brand-500' : 'text-ink-500 ring-ink-200')} aria-label={k}><I size={19} /></button>
                ))}
              </div>
            </Field>
            <Field label="Sort order"><input inputMode="numeric" value={edit.sort ?? 0} onChange={(e) => setEdit({ ...edit, sort: Math.round(num(e.target.value)) })} className={inputCls} /></Field>
            <label className="flex items-center justify-between rounded-xl p-2.5 ring-1 ring-ink-100"><span className="text-sm font-semibold">Show in store</span><Toggle on={edit.active ?? true} onChange={(active) => setEdit({ ...edit, active })} /></label>
          </div>
        )}
      </Modal>
    </>
  )
}

export function StoreOrders() {
  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const dq = useDebounced(q)
  useEffect(() => setPage(1), [status, dq])
  const { data, error, loading, reload } = useQuery<{ total: number; rows: SOrder[] }>(`/store/orders${qs({ status: status || 'all', q: dq, page, pageSize: 25 })}`)
  const [open, setOpen] = useState<SOrder | null>(null)
  return (
    <>
      <PageHead title="Supplies orders" sub="Confirm, pack and ship what restaurants ordered." />
      <div className="mb-3 flex flex-wrap gap-2">
        <SearchBox value={q} onChange={setQ} placeholder="Order no, restaurant or phone" />
        <Select label="Status" value={status} onChange={setStatus} options={[['', 'All'], ...STATUSES.map((s) => [s, s[0].toUpperCase() + s.slice(1)] as [string, string])]} />
      </div>
      {error && <ErrorBox msg={error} retry={reload} />}
      <div className="card overflow-hidden">
        {loading && !data ? <Loading /> : (
          <DataTable rows={data?.rows ?? []} keyOf={(o) => o.id} onRow={setOpen} empty="No supplies orders yet." cols={[
            { h: 'Order', cell: (o) => <div><div className="font-bold">#{o.no} · {o.restaurant}</div><div className="text-xs text-ink-400">{o.items.length} item{o.items.length > 1 ? 's' : ''} · {o.outlet ?? o.ship_name}</div></div> },
            { h: 'Total', cell: (o) => <span className="font-bold">{rupees(o.total)}</span> },
            { h: 'Status', cell: (o) => <Badge tone={tone[o.status] ?? 'gray'}>{o.status}</Badge> },
            { h: 'Payment', cell: (o) => <Badge tone={o.payment_status === 'paid' ? 'green' : 'gray'}>{o.payment_method === 'cod' ? 'On delivery' : 'Online'} · {o.payment_status}</Badge> },
            { h: 'Placed', cell: (o) => rel(o.created_at), mobile: false }
          ]} />
        )}
        {data && <Pager page={page} pageSize={25} total={data.total} onPage={setPage} />}
      </div>
      {open && <OrderModal o={open} onClose={() => setOpen(null)} onSaved={() => (setOpen(null), reload())} />}
    </>
  )
}

function OrderModal({ o, onClose, onSaved }: { o: SOrder; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ status: o.status, tracking: o.tracking, adminNote: o.admin_note, paymentStatus: o.payment_status })
  const save = async () => (await act(() => aapi('POST', `/store/orders/${o.id}`, f), `Order #${o.no} updated`)) && onSaved()
  return (
    <Modal open onClose={onClose} title={`Order #${o.no} · ${o.restaurant}`} wide footer={can('support') && <><Button onClick={onClose}>Close</Button><Button tone="primary" onClick={save}>Save</Button></>}>
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <div className="text-xs font-bold tracking-wide text-ink-400 uppercase">Items</div>
          <div className="mt-2 space-y-1 text-sm">{o.items.map((i, k) => <div key={k} className="flex justify-between gap-2"><span>{i.qty} {i.unit} · {i.name}</span><span className="font-semibold">{rupees(i.amount)}</span></div>)}</div>
          <div className="mt-2 space-y-0.5 border-t border-ink-100 pt-2 text-sm">
            <div className="flex justify-between text-ink-500"><span>GST</span><span>{rupees(o.gst)}</span></div>
            <div className="flex justify-between text-ink-500"><span>Delivery</span><span>{rupees(o.delivery)}</span></div>
            <div className="flex justify-between font-extrabold"><span>Total</span><span>{rupees(o.total)}</span></div>
          </div>
          <div className="mt-4 text-xs font-bold tracking-wide text-ink-400 uppercase">Deliver to</div>
          <div className="mt-1 text-sm"><b>{o.ship_name}</b> · +91 {o.ship_phone}<div className="text-ink-600">{o.ship_address}</div>{o.note && <div className="mt-1 text-ink-500">Note: {o.note}</div>}</div>
          <div className="mt-4 text-xs font-bold tracking-wide text-ink-400 uppercase">History</div>
          <div className="mt-1 space-y-1 text-xs text-ink-500">{o.history.map((h, k) => <div key={k}><b className="capitalize text-ink-700">{h.status}</b> · {date(h.at, true)} · {h.by}{h.note ? ` · ${h.note}` : ''}</div>)}</div>
        </div>
        <div className="space-y-3">
          <Field label="Status"><select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} className={inputCls}>{STATUSES.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}</select></Field>
          <Field label="Payment"><select value={f.paymentStatus} onChange={(e) => setF({ ...f, paymentStatus: e.target.value })} className={inputCls}>{['pending', 'paid', 'failed', 'refunded'].map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}</select></Field>
          <Field label="Courier and tracking number"><input value={f.tracking} onChange={(e) => setF({ ...f, tracking: e.target.value })} placeholder="e.g. DTDC D1234567" className={inputCls} /></Field>
          <Field label="Note (shown in history)"><textarea rows={3} value={f.adminNote} onChange={(e) => setF({ ...f, adminNote: e.target.value })} className={cn(inputCls, 'h-auto py-2')} /></Field>
          <div className="flex items-center gap-2 rounded-xl bg-ink-50 p-3 text-xs text-ink-500"><Truck size={15} /> Restaurants see the status and tracking under Order supplies › My orders.</div>
        </div>
      </div>
    </Modal>
  )
}
