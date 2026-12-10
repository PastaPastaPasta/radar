import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { prefetchForRoute, prefetchItem, routeNetwork } from '@/data/query'
import { InternalsPage } from '@/features/core'
import { isDevnet } from '@/lib/network'

const internalsSearch = z.object({
  range: z.enum(['1h', '1d', '1w', '1m', '1y', 'all']).optional().catch(undefined),
})

export const Route = createFileRoute('/internals')({
  validateSearch: internalsSearch,
  loaderDeps: ({ search }) => ({ network: search.network, net: search.net }),
  loader: async ({ context, deps, preload }) => {
    const net = routeNetwork(deps)
    if (isDevnet(net)) return
    const { hyQueries } = await import('@/data/hyphen/queries')
    await prefetchForRoute(
      context.queryClient,
      net,
      [prefetchItem('http', hyQueries.metricsLatest(net), { wait: true })],
      { preload },
    )
  },
  component: InternalsRoute,
})

function InternalsRoute() {
  const { range } = Route.useSearch()
  return <InternalsPage range={range} />
}
