import { useEffect, useState } from 'react'
import { usePos, type ScreenId } from '@/store/pos'

/** Tab state for a screen that can also be opened on a specific tab from More tools. */
export function useTab<T extends string>(screen: ScreenId, initial: T): [T, (t: T) => void] {
  const [tab, setTab] = useState<T>(initial)
  const want = usePos((s) => (s.screen === screen ? (s.tab as T | undefined) : undefined))
  useEffect(() => {
    if (want) setTab(want)
  }, [want])
  return [tab, setTab]
}
