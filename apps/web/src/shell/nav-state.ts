import { useCallback, useState } from 'react'
import type { SiteSection } from '@/features/search'

const KEY = 'radar.nav'

/** From this width the navigation is a column beside the page; below it, a drawer the menu button opens. */
export const WIDE_QUERY = '(min-width: 1180px)'

export interface NavPrefs {
  /** The column is shown on a wide screen. */
  side: boolean
  /** Sections whose pages are folded away. */
  folded: SiteSection[]
}

const DEFAULTS: NavPrefs = { side: true, folded: ['tools', 'you'] }

function read(): NavPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<NavPrefs> | null
    if (!raw || typeof raw !== 'object') return DEFAULTS
    return {
      side: typeof raw.side === 'boolean' ? raw.side : DEFAULTS.side,
      folded: Array.isArray(raw.folded) ? raw.folded : DEFAULTS.folded,
    }
  } catch {
    return DEFAULTS
  }
}

/** The reader's navigation layout, kept in this browser. */
export function useNavPrefs(): [NavPrefs, (next: Partial<NavPrefs>) => void] {
  const [prefs, setPrefs] = useState(read)
  const update = useCallback((next: Partial<NavPrefs>) => {
    setPrefs((prev) => {
      const merged = { ...prev, ...next }
      try {
        localStorage.setItem(KEY, JSON.stringify(merged))
      } catch {
        // a browser that refuses storage keeps the choice for this visit
      }
      return merged
    })
  }, [])
  return [prefs, update]
}
