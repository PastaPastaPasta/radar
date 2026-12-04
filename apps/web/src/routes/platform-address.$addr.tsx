import { createFileRoute, stripSearchParams } from '@tanstack/react-router'
import { z } from 'zod'
import { throwRedirect } from '@/app/redirect'
import { routePrefetch } from '@/app/route-loader'
import { zDefault, zPage } from '@/app/search'
import { PlatformAddressPage } from '@/features/platform'
import { platformAddressFromBase58 } from '@/lib/address'

const defaults = { page: 1 } as const

const platformAddressSearch = z.object({
  page: zDefault(zPage, defaults.page),
})

export const Route = createFileRoute('/platform-address/$addr')({
  validateSearch: platformAddressSearch,
  search: { middlewares: [stripSearchParams(defaults)] },
  beforeLoad: ({ params, search }) => {
    const addr = platformAddressFromBase58(params.addr)
    if (addr) throwRedirect({ to: '/platform-address/$addr', params: { addr }, search }, search)
  },
  loaderDeps: ({ search }) => search,
  loader: routePrefetch('p-token', 'platformAddressPrefetch'),
  component: PlatformAddressPageRoute,
})

function PlatformAddressPageRoute() {
  const { addr } = Route.useParams()
  const { page } = Route.useSearch()
  return <PlatformAddressPage addr={addr} page={page} />
}
