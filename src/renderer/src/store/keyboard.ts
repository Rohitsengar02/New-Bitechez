import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import { appStorage } from '@/lib/platform'

// On-screen keyboard for touch counters. Settings are per device (More tools › Keyboard).

export type KbLayout = 'qwerty' | 'abc' | 'hindi'
export type KbTheme = 'light' | 'dark' | 'green' | 'saffron' | 'ocean'
export type KbSize = 's' | 'm' | 'l'

export interface KbSettings {
  enabled: boolean
  /** 'always': every tap or click on a text box. 'touch': only when the box was touched (not clicked with a mouse). */
  showOn: 'always' | 'touch'
  layout: KbLayout
  /** Number pad for price, quantity and phone boxes. */
  numpad: boolean
  theme: KbTheme
  size: KbSize
  sound: boolean
  vibrate: boolean
  /** Bar above the keys: quick phrases, cursor keys, next box, and the POS shortcut panel. */
  shortcuts: boolean
  /** Small arrow at the bottom centre that opens the keyboard. */
  handle: boolean
  autoCaps: boolean
  phrases: string[]
}

export const kbDefaults: KbSettings = {
  enabled: true,
  showOn: 'always',
  layout: 'qwerty',
  numpad: true,
  theme: 'light',
  size: 'm',
  sound: true,
  vibrate: true,
  shortcuts: true,
  handle: true,
  autoCaps: true,
  phrases: ['Less spicy', 'No onion', 'No garlic', 'Jain', 'Extra cheese', 'Less oil', 'Parcel', 'Urgent']
}

interface KbState extends KbSettings {
  set: (p: Partial<KbSettings>) => void
  reset: () => void
}

export const useKeyboard = create<KbState>()(
  persist(
    (set) => ({
      ...kbDefaults,
      set: (p) => set(p),
      reset: () => set(kbDefaults)
    }),
    { name: 'bitechez-keyboard', version: 1, storage: createJSONStorage(() => appStorage) }
  )
)
