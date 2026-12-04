import { createRootRouteWithContext } from '@tanstack/react-router'
import { mayBePePath } from '@/app/pe-paths'
import { throwRedirect } from '@/app/redirect'
import { activateNetwork, activateSourceMode, networkMiddlewares, rootSearch } from '@/app/search'
import { i18nReady } from '@/i18n'
import { AppShell, NotFoundPage, RootError } from '@/shell'
import type { RouterContext } from '../router'

export const Route = createRootRouteWithContext<RouterContext>()({
  validateSearch: rootSearch,
  search: { middlewares: networkMiddlewares },
  beforeLoad: async ({ search, location, preload }) => {
    if (preload) return
    if (mayBePePath(location.pathname, location.search)) {
      const { peRedirect } = await import('@/app/pe-redirects')
      const pe = peRedirect(location.pathname, location.search)
      if (pe) throwRedirect({ ...pe, search: { ...pe.search, sources: search.sources } }, search)
    }
    activateSourceMode(search)
    activateNetwork(search)
    // Loaders and the data layer build messages (failures, lag details), which Lingui cannot do before a catalog is
    // active. The edge preloads the catalog beside the entry, so this wait is short.
    await i18nReady
  },
  component: AppShell,
  errorComponent: RootError,
  notFoundComponent: NotFoundPage,
})
