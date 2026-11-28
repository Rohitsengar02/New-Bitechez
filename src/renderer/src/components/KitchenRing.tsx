import { useEffect } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { usePos } from '@/store/pos'
import { playAlert } from '@/lib/sound'

// The kitchen bell: rings every few seconds while any KOT is still "New", and stops once the kitchen taps
// Start (Preparing). Every KOT counts: counter, QR and online orders. Set per device, because the kitchen
// tablet should ring and the billing counter usually should not.

export type RingMode = 'kitchen' | 'always' | 'off'
export const RING_LABEL: Record<RingMode, string> = { kitchen: 'On the kitchen screen', always: 'On every screen', off: 'Off' }
const EVERY = 3500
/** Tickets older than this are left alone (an old order nobody cleared should not ring all day). */
const FRESH = 6 * 3600_000

export const useKitchenRing = create<{ mode: RingMode; setMode: (m: RingMode) => void }>()(
  persist((set) => ({ mode: 'kitchen', setMode: (mode) => set({ mode }) }), { name: 'bitechez-kitchen-ring' })
)

/** KOTs still waiting for the kitchen to start them. */
export const waitingKots = (kots: ReturnType<typeof usePos.getState>['kots'], now = Date.now()) => kots.filter((k) => k.status === 'new' && now - k.createdAt < FRESH)

/** True while this device is ringing for new KOTs. */
export function useKitchenRinging() {
  const mode = useKitchenRing((s) => s.mode)
  const screen = usePos((s) => s.screen)
  const n = usePos((s) => waitingKots(s.kots).length)
  return n > 0 && (mode === 'always' || (mode === 'kitchen' && screen === 'kitchen'))
}

export function KitchenRing() {
  const ringing = useKitchenRinging()
  useEffect(() => {
    if (!ringing) return
    playAlert()
    const t = setInterval(() => playAlert(), EVERY)
    return () => clearInterval(t)
  }, [ringing])
  return null
}
