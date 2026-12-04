import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { routePrefetch } from '@/app/route-loader'
import { zOpt } from '@/app/search'
import { PlatformApiPage } from '@/features/tools'

const platformApiSearch = z.object({
  q: zOpt(z.string()),
})

export const Route = createFileRoute('/api/platform')({
  validateSearch: platformApiSearch,
  loaderDeps: ({ search }) => search,
  loader: routePrefetch('net-d', 'platformApiPrefetch'),
  component: PlatformApiPage,
})
