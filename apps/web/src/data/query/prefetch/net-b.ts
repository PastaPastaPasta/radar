// NET-B: what each route reads before its page renders (ARCHITECTURE §6.3, §11.5). Loaded on demand by the route's loader.
import { radarQueries } from '../../radar/queries'
import { prefetchItem } from '../loader'
import type { NoParams, Prefetch, RouteSearch } from './types'

export interface MasternodesSearch extends RouteSearch {
  q?: string | undefined
  type?: ('regular' | 'evo')[] | undefined
  status?: ('enabled' | 'pose-banned')[] | undefined
  reach?: 'reachable' | 'unreachable' | undefined
  country?: string[] | undefined
  version?: string[] | undefined
  host?: string[] | undefined
  dkg?: string[] | undefined
  quantum?: ('safe' | 'exposed' | 'unknown' | 'keyless')[] | undefined
  sort: string
  view: 'list' | 'platform'
  pf: 'all' | 'proposed' | 'not-in-set' | 'vote-not-counted'
  page: number
}

export const masternodesPrefetch: Prefetch<NoParams, MasternodesSearch> = (
  net,
  _params,
  search,
) => [
  prefetchItem('http', radarQueries.masternodes(net), { wait: true }),
  ...(search.view === 'platform' ? [prefetchItem('http', radarQueries.platform(net))] : []),
]
