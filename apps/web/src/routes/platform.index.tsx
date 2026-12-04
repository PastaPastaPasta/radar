import { createFileRoute, stripSearchParams } from '@tanstack/react-router'
import { z } from 'zod'
import { throwRedirect } from '@/app/redirect'
import { routePrefetch } from '@/app/route-loader'
import { zDefault } from '@/app/search'
import { chartRangeFields, settleChartRange } from '@/lib/chart-range'
import { PlatformHomePage } from '@/features/platform'

const LEGACY_ANCHORS: Record<string, '/epochs' | '/protocol' | '/validators'> = {
  now: '/epochs',
  next: '/epochs',
  epochs: '/epochs',
  upgrade: '/protocol',
  all: '/validators',
}

const defaults = { range: '24h', rich: 'balance' } as const

const platformSearch = z
  .object({
    ...chartRangeFields(defaults.range),
    rich: zDefault(z.enum(['balance', 'txs']), defaults.rich),
  })
  .transform(settleChartRange(defaults.range))

export const Route = createFileRoute('/platform/')({
  validateSearch: platformSearch,
  search: { middlewares: [stripSearchParams(defaults)] },
  beforeLoad: ({ location, search }) => {
    const to = LEGACY_ANCHORS[location.hash]
    if (to) throwRedirect({ to }, search)
  },
  loaderDeps: ({ search }) => search,
  loader: routePrefetch('p-home', 'platformHomePrefetch'),
  component: PlatformHomeRoute,
})

function PlatformHomeRoute() {
  const { range, from, to, rich } = Route.useSearch()
  return <PlatformHomePage range={{ range, from, to }} rich={rich} />
}
