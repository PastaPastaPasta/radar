import { useSyncExternalStore } from 'react'

export type ResolvedTheme = 'light' | 'dark'

interface ThemeApi {
  resolved?: ResolvedTheme
  set?(pref: 'system' | 'light' | 'dark'): void
}

function api(): ThemeApi | undefined {
  return (window as unknown as { dashhq?: { theme?: ThemeApi } }).dashhq?.theme
}

export function currentTheme(): ResolvedTheme {
  const fromShell = api()?.resolved
  if (fromShell) return fromShell
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
}

function subscribe(cb: () => void): () => void {
  document.addEventListener('dashhq-theme', cb)
  return () => document.removeEventListener('dashhq-theme', cb)
}

/** The resolved theme, following the family's `dh_theme` choice. Charts and maps read this. */
export function useTheme(): ResolvedTheme {
  return useSyncExternalStore(subscribe, currentTheme, () => 'light')
}

export type ThemePreference = 'system' | 'light' | 'dark'

function currentPreference(): ThemePreference {
  const pref = document.documentElement.dataset.themePref
  return pref === 'light' || pref === 'dark' ? pref : 'system'
}

/** The reader's choice, where `useTheme` gives what it resolves to. */
export function useThemePreference(): ThemePreference {
  return useSyncExternalStore(subscribe, currentPreference, () => 'system')
}

export function setThemePreference(pref: 'system' | 'light' | 'dark'): void {
  api()?.set?.(pref)
}
