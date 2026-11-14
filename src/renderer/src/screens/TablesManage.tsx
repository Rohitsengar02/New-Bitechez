import { useEffect, useState } from 'react'
import { Save, Trash2, Minus, Plus } from 'lucide-react'
import { usePos, newId } from '@/store/pos'
import type { DiningTable, Floor, TableShape } from '@/data/seed'
import { Modal, Button, Field, inputCls } from '@/components/ui'
import { TableArt } from '@/components/TableArt'
import { cn } from '@/lib/format'

// Floor plan editing: add, rename and delete floors; add, change and delete tables (any name, size and shape).

const shapes: { id: TableShape; label: string }[] = [
  { id: 'round', label: 'Round' },
  { id: 'square', label: 'Square' },
  { id: 'long', label: 'Long' },
  { id: 'booth', label: 'Booth' }
]

function Stepper({ value, onChange, min, max }: { value: number; onChange: (n: number) => void; min: number; max: number }) {
  return (
    <div className="flex h-10 items-center gap-1 rounded-xl bg-white p-1 ring-1 ring-ink-200">
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} className="grid size-8 place-items-center rounded-lg hover:bg-ink-100" aria-label="Less"><Minus size={15} /></button>
      <span className="w-8 text-center font-bold tabular">{value}</span>
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} className="grid size-8 place-items-center rounded-lg hover:bg-ink-100" aria-label="More"><Plus size={15} /></button>
    </div>
  )
}

/** Next free name like T7 for a prefix. */
function nextName(prefix: string, taken: Set<string>, from = 1) {
  let i = from
  while (taken.has(`${prefix}${i}`)) i++
  return i
}

export function TableEditor({ table, floor, floors, onClose }: { table: DiningTable | 'new' | null; floor: string; floors: string[]; onClose: () => void }) {
  const { tables, orders, upsertTable, removeTable, toast } = usePos()
  const isNew = table === 'new'
  const [d, setD] = useState<DiningTable>({ id: '', name: '', floor, seats: 4, status: 'available', shape: 'round' })
  const [count, setCount] = useState(1)
  const [err, setErr] = useState('')
  useEffect(() => {
    if (!table) return
    if (table === 'new') {
      const taken = new Set(tables.map((t) => t.name.toUpperCase()))
      const prefix = (floor.trim()[0] ?? 'T').toUpperCase().replace(/[^A-Z]/, 'T')
      setD({ id: '', name: `${prefix}${nextName(prefix, taken)}`, floor: floor || floors[0] || 'Main hall', seats: 4, status: 'available', shape: 'round' })
      setCount(1)
    } else setD({ ...table, shape: table.shape ?? (table.seats <= 4 ? 'round' : 'long') })
    setErr('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table])
  if (!table) return null
  const busy = !isNew && orders.some((o) => o.status === 'open' && o.tableId === d.id)
  const save = async () => {
    const name = d.name.trim().toUpperCase().slice(0, 12)
    if (!name) return setErr('Give the table a name or number.')
    if (!d.floor.trim()) return setErr('Pick a floor.')
    // Several at once: T7, T8, T9 … when the name ends in a number.
    const m = name.match(/^(.*?)(\d+)$/)
    const names = isNew && count > 1 ? (m ? Array.from({ length: count }, (_, i) => `${m[1]}${Number(m[2]) + i}`) : null) : [name]
    if (!names) return setErr('To add several tables at once, end the name with a number, like T1.')
    const taken = new Set(tables.filter((t) => t.id !== d.id).map((t) => t.name.toUpperCase()))
    const clash = names.find((n) => taken.has(n))
    if (clash) return setErr(`There is already a table called ${clash}.`)
    if (!(await usePos.getState().requestApproval('tables.edit', isNew ? `Add ${names.join(', ')}` : `Edit table ${name}`))) return
    // The id goes into the table's QR code, so keep it short and readable (it never changes on rename).
    const ids = new Set(tables.map((t) => t.id))
    for (const n of names) upsertTable({ ...d, id: isNew ? (ids.has(n) ? `${n}-${newId('').slice(-4)}` : n) : d.id, name: n, floor: d.floor.trim() })
    toast({ title: isNew ? (names.length > 1 ? `${names.length} tables added` : `Table ${name} added`) : 'Table saved', body: isNew ? 'Print its QR code from QR codes.' : undefined, tone: 'success' })
    onClose()
  }
  const del = async () => {
    if (busy) return setErr('This table has an open bill. Settle or move it first.')
    if (!(await usePos.getState().requestApproval('tables.edit', `Delete table ${d.name}`))) return
    removeTable(d.id)
    toast({ title: `Table ${d.name} deleted`, tone: 'info' })
    onClose()
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={isNew ? 'Add table' : `Edit table ${d.name}`}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          {!isNew && <Button tone="danger" className="mr-auto" onClick={del}><Trash2 size={15} /> Delete</Button>}
          <Button onClick={onClose}>Cancel</Button>
          <Button tone="primary" onClick={save}><Save size={15} /> {isNew && count > 1 ? `Add ${count} tables` : 'Save'}</Button>
        </div>
      }
    >
      <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Name or number"><input autoFocus value={d.name} onChange={(e) => setD({ ...d, name: e.target.value.toUpperCase() })} className={cn(inputCls, 'font-bold uppercase')} placeholder="T1" /></Field>
            <Field label="Floor">
              <select value={d.floor} onChange={(e) => setD({ ...d, floor: e.target.value })} className={inputCls}>
                {[...new Set([...floors, d.floor])].filter(Boolean).map((f) => <option key={f} value={f}>{f}</option>)}
              </select>
            </Field>
            <Field group label="Seats"><Stepper value={d.seats} onChange={(n) => setD({ ...d, seats: n })} min={1} max={d.shape === 'round' ? 10 : 16} /></Field>
            {isNew && <Field group label="How many tables" hint="Numbers go up from the name."><Stepper value={count} onChange={setCount} min={1} max={30} /></Field>}
          </div>
          <Field group label="Shape">
            <div className="grid grid-cols-4 gap-2">
              {shapes.map((s) => (
                <button key={s.id} type="button" onClick={() => setD({ ...d, shape: s.id, seats: s.id === 'round' ? Math.min(d.seats, 10) : d.seats })} className={cn('flex flex-col items-center gap-1 rounded-xl p-1.5 pb-2 text-[11px] font-bold ring-1 transition', d.shape === s.id ? 'bg-brand-50 text-brand-800 ring-2 ring-brand-400' : 'bg-white text-ink-500 ring-ink-200 hover:bg-ink-50')}>
                  <span className="h-10 w-full"><TableArt seats={s.id === 'booth' ? 4 : s.id === 'long' ? 6 : 4} status="available" name="" shape={s.id} /></span>
                  {s.label}
                </button>
              ))}
            </div>
          </Field>
        </div>
        <div className="flex flex-col items-center justify-center rounded-2xl bg-gradient-to-b from-brand-50/70 to-white p-3 ring-1 ring-ink-100">
          <div className="h-32 w-full"><TableArt seats={d.seats} status="available" name={d.name || 'T'} shape={d.shape} /></div>
          <div className="text-xs font-semibold text-ink-500">{d.seats} seats · {d.floor || 'No floor'}</div>
        </div>
      </div>
      {err && <div className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-600">{err}</div>}
    </Modal>
  )
}

export function FloorEditor({ floor, onClose, onSaved }: { floor: Floor | 'new' | null; onClose: () => void; onSaved?: (name: string) => void }) {
  const { floors, tables, orders, upsertFloor, removeFloor, toast } = usePos()
  const isNew = floor === 'new'
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  useEffect(() => {
    if (floor) setName(floor === 'new' ? '' : floor.name)
    setErr('')
  }, [floor])
  if (!floor) return null
  const onFloor = isNew ? [] : tables.filter((t) => t.floor === floor.name)
  const save = async () => {
    const n = name.trim().slice(0, 30)
    if (n.length < 2) return setErr('Enter a floor name, like Ground floor or Rooftop.')
    if (floors.some((f) => f.name.toLowerCase() === n.toLowerCase() && (isNew || f.id !== floor.id))) return setErr('A floor with this name already exists.')
    if (!(await usePos.getState().requestApproval('tables.edit', isNew ? `Add floor ${n}` : `Rename floor ${floor.name} to ${n}`))) return
    upsertFloor(isNew ? { id: newId('fl'), name: n, sort: Math.max(0, ...floors.map((f) => f.sort)) + 1 } : { ...floor, name: n })
    toast({ title: isNew ? `${n} added` : 'Floor renamed', tone: 'success' })
    onSaved?.(n)
    onClose()
  }
  const del = async () => {
    if (isNew) return
    if (onFloor.some((t) => orders.some((o) => o.status === 'open' && o.tableId === t.id))) return setErr('Some tables on this floor have open bills. Settle them first.')
    if (!(await usePos.getState().requestApproval('tables.edit', `Delete floor ${floor.name} and its ${onFloor.length} tables`))) return
    removeFloor(floor.id)
    toast({ title: `${floor.name} deleted`, tone: 'info' })
    onClose()
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={isNew ? 'Add floor' : `Edit ${floor.name}`}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          {!isNew && <Button tone="danger" className="mr-auto" onClick={del}><Trash2 size={15} /> Delete</Button>}
          <Button onClick={onClose}>Cancel</Button>
          <Button tone="primary" onClick={save}><Save size={15} /> Save</Button>
        </div>
      }
    >
      <Field label="Floor or area name"><input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} className={inputCls} placeholder="Ground floor, Rooftop, Garden, AC hall" /></Field>
      {!isNew && onFloor.length > 0 && <p className="mt-2 text-xs text-ink-400">Deleting this floor also deletes its {onFloor.length} table{onFloor.length === 1 ? '' : 's'}.</p>}
      {err && <div className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-600">{err}</div>}
    </Modal>
  )
}
