import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import { appStorage } from '@/lib/platform'
import { staff as staffList, type Staff } from '@/data/seed'

// The restaurant's staff and their PINs. Synced to every counter of the outlet, so a cashier added on
// one terminal can unlock any other. PINs are stored only as a salted SHA-256 hash.

export type StaffMember = Staff & { pinHash: string; phone?: string; active: boolean; createdAt: number }

type State = {
  staff: StaffMember[]
  /** Salt for PIN hashes: the restaurant id, so the same PIN gives different hashes in different restaurants. */
  salt: string
  setAll: (list: StaffMember[], salt?: string) => void
  upsert: (m: StaffMember) => void
  remove: (id: string) => void
}

export async function hashPin(salt: string, staffId: string, pin: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${staffId}:${pin}`))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export const initialsOf = (name: string) => name.trim().split(/\s+/).map((w) => w[0] ?? '').join('').slice(0, 2).toUpperCase() || 'ST'

const sampleStaff = staffList.map((x) => ({ ...x }))

/** Screens that read the plain `staff` list from data/seed see the live directory (or the sample team in the demo). */
function mirror(list: StaffMember[]) {
  if (!list.length) return void staffList.splice(0, staffList.length, ...sampleStaff.map((x) => ({ ...x })))
  staffList.splice(0, staffList.length, ...list.filter((m) => m.active).map(({ id, name, role, initials, perms, screens }) => ({ id, name, role, initials, perms, screens })))
}

export const useDirectory = create<State>()(
  persist(
    (set) => ({
      staff: [],
      salt: '',
      setAll: (list, salt) => set((s) => ({ staff: list, salt: salt ?? s.salt })),
      upsert: (m) => set((s) => ({ staff: s.staff.some((x) => x.id === m.id) ? s.staff.map((x) => (x.id === m.id ? m : x)) : [...s.staff, m] })),
      remove: (id) => set((s) => ({ staff: s.staff.map((x) => (x.id === id ? { ...x, active: false } : x)) }))
    }),
    { name: 'bitechez-dir', version: 1, storage: createJSONStorage(() => appStorage), onRehydrateStorage: () => (s) => s && mirror(s.staff) }
  )
)

useDirectory.subscribe((s, prev) => {
  if (s.staff !== prev.staff) mirror(s.staff)
})

/** Checks a PIN. The sample restaurant (live demo) uses 1234 for everyone. */
export async function checkPin(staffId: string, pin: string, demo: boolean) {
  if (demo) return pin === '1234'
  const { staff, salt } = useDirectory.getState()
  const m = staff.find((x) => x.id === staffId && x.active)
  if (!m || !m.pinHash) return false
  return (await hashPin(salt, staffId, pin)) === m.pinHash
}
