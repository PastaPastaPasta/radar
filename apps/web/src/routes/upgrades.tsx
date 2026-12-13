import { createFileRoute, stripSearchParams } from '@tanstack/react-router'
import { z } from 'zod'
import { routePrefetch } from '@/app/route-loader'
import { zDefault } from '@/app/search'
import { UpgradesPage } from '@/features/network'

const defaults = { show: 'all' } as const
export const Route = createFileRoute('/upgrades')({
  validateSearch: z.object({
    show: zDefault(
      z.enum(['all', 'pending', 'done', 'core', 'platform', 'mn', 'keys']),
      defaults.show,
    ),
  }),
  search: { middlewares: [stripSearchParams(defaults)] },
  loaderDeps: ({ search }) => search,
  loader: routePrefetch('net-a', 'upgradesPrefetch'),
  component: UpgradesPage,
})
