import { createElement } from 'react'
import { deferred } from '@/ui/deferred'
export { AppShell } from './AppShell'
export { RootError } from './RootError'
export { useTheme, setThemePreference, currentTheme } from './theme'
export type { ResolvedTheme } from './theme'

/** A page nobody lands on by following Radar's own links: its code loads when it is needed. */
const NotFound = deferred(() => import('./NotFound').then((m) => m.NotFoundPage))
export const NotFoundPage = () => createElement(NotFound)
