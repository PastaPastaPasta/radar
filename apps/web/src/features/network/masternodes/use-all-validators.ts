import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useMemo } from 'react'
import { stampOf, type Sourced, type SourceStamp } from '@/data/envelope'
import { peQueries } from '@/data/pe/queries'
import type { Page } from '@/data/page'
import type { PeValidator } from '@/data/pe/schemas'
import type { NetworkId } from '@/lib/network'

const PAGE = 100
/** Mainnet's list holds every evonode ever registered (about 700); past this many pages the rest is left out. */
const MAX_PAGES = 12

type Result = UseQueryResult<Sourced<Page<PeValidator>>>

/**
 * How far a read of Platform Explorer's validators got: `partial` when every page answered but the pages do not hold
 * the whole list (no total, or more than Radar reads).
 */
export type ReadState = 'pending' | 'error' | 'partial' | 'done'

export interface AllValidators {
  items: PeValidator[]
  state: ReadState
  /** The pages that failed, for a retry. */
  failed: Result[]
  stamps: SourceStamp[]
}

function readStateOf(failed: boolean, answered: boolean, whole: boolean): ReadState {
  if (failed) return 'error'
  if (!answered) return 'pending'
  return whole ? 'done' : 'partial'
}

const combine = (results: readonly Result[]) => ({
  items: results.flatMap((r) => r.data?.data.items ?? []),
  answered: results.every((r) => r.isSuccess),
  failed: results.filter((r) => r.isError),
  stamps: results.flatMap((r) => (r.data ? [stampOf(r.data)] : [])),
})

/**
 * Every validator Platform Explorer has a record of, queued ones included, a hundred a page, asked only while
 * `enabled`: the filters and sorts on blocks proposed and the last block read the whole set, not only the active one.
 */
export function useAllValidators(net: NetworkId, enabled: boolean): AllValidators {
  const first = useQuery({ ...peQueries.validators(net, { limit: PAGE, page: 1 }), enabled })
  const total = first.data?.data.total
  const pages = total === undefined ? 1 : Math.max(1, Math.min(MAX_PAGES, Math.ceil(total / PAGE)))
  const read = useQueries({
    queries: Array.from({ length: pages }, (_, i) => ({
      ...peQueries.validators(net, { limit: PAGE, page: i + 1 }),
      enabled: enabled && (i === 0 || first.isSuccess),
    })),
    combine,
  })
  const whole = total !== undefined && pages * PAGE >= total
  return useMemo(
    () => ({
      items: read.items,
      state: readStateOf(read.failed.length > 0, read.answered, whole),
      failed: read.failed,
      stamps: read.stamps,
    }),
    [read, whole],
  )
}
