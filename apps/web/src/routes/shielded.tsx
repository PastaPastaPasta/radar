import { createFileRoute, stripSearchParams } from '@tanstack/react-router'
import { z } from 'zod'
import { routePrefetch } from '@/app/route-loader'
import { zOpt } from '@/app/search'
import { chartRangeFields, settleChartRange } from '@/lib/chart-range'
import { ShieldedPage } from '@/features/platform'

const defaults = { range: '1w' } as const

const shieldedSearch = z
  .object({
    ...chartRangeFields(defaults.range),
    nf: zOpt(z.string()),
  })
  .transform(settleChartRange(defaults.range))

export const Route = createFileRoute('/shielded')({
  validateSearch: shieldedSearch,
  search: { middlewares: [stripSearchParams(defaults)] },
  loaderDeps: ({ search }) => search,
  loader: routePrefetch('p-chain', 'shieldedPrefetch'),
  component: ShieldedPage,
})
