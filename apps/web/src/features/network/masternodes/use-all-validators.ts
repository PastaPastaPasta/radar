import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useMemo } from 'react'
import { stampOf, type Sourced, type SourceStamp } from '@/data/envelope'
import { peQueries } from '@/data/pe/queries'
import type { Page } from '@/data/page'
import type { PeValidator } from '@/data/pe/schemas'
import type { NetworkId } from '@/lib/network'

const PAGE = 100
/** Mainnet's inactive list holds every evonode ever registered but not in the set (about 600); past this many pages the rest is left out. */
const MAX_PAGES = 12
/** Seven pages of a few hundred kilobytes: read again only after a while, and not on every return to the tab. */
const WHOLE_LIST_STALE_MS = 5 * 60 * 1000

type Result = UseQueryResult<Sourced<Page<PeValidator>>>

/**
 * How far a read of Platform Explorer's validators got: `partial` when every page answered but the pages do not hold
 * the whole list (more than Radar reads, or no total and a full last page).
 */
export type ReadState = 'pending' | 'error' | 'partial' | 'done'

export interface AllValidators {
  items: PeValidator[]
  state: ReadState
  /** The pages that failed with nothing to show, for a retry. */
  failed: Result[]
  stamps: SourceStamp[]
}

/** A page with an answer counts as answered, even when a later refresh of it failed: its rows are still the last word. */
export const answered = (r: UseQueryResult<unknown>): boolean => r.data !== undefined
/** A page that failed and has no earlier answer to fall back on. */
export const failedOutright = (r: UseQueryResult<unknown>): boolean =>
  r.isError && r.data === undefined

function readStateOf(failed: boolean, answered: boolean, whole: boolean): ReadState {
  if (failed) return 'error'
  if (!answered) return 'pending'
  return whole ? 'done' : 'partial'
}

/** The state of a read made of two: a failure or a wait in either is the whole one's. */
export function bothStates(a: ReadState, b: ReadState): ReadState {
  for (const s of ['error', 'pending', 'partial'] as const) if (a === s || b === s) return s
  return 'done'
}

const combine = (results: readonly Result[]) => ({
  items: results.flatMap((r) => r.data?.data.items ?? []),
  answered: results.every(answered),
  failed: results.filter(failedOutright),
  lastSize: results.at(-1)?.data?.data.items.length,
  stamps: results.flatMap((r) => (r.data ? [stampOf(r.data)] : [])),
})

const pageQuery = (net: NetworkId, page: number) => ({
  ...peQueries.validators(net, { isActive: false, limit: PAGE, page }),
  staleTime: WHOLE_LIST_STALE_MS,
  refetchOnWindowFocus: false,
})

/**
 * Every validator Platform Explorer has a record of outside the active set (queued, banned, gone), a hundred a page,
 * asked only while `enabled`: with the active list, the filters and sorts on blocks proposed and the last block read the
 * whole set.
 */
export function useAllValidators(net: NetworkId, enabled: boolean): AllValidators {
  const first = useQuery({ ...pageQuery(net, 1), enabled })
  const total = first.data?.data.total
  const pages = total === undefined ? 1 : Math.max(1, Math.min(MAX_PAGES, Math.ceil(total / PAGE)))
  const read = useQueries({
    queries: Array.from({ length: pages }, (_, i) => ({
      ...pageQuery(net, i + 1),
      enabled: enabled && (i === 0 || first.data !== undefined),
    })),
    combine,
  })
  const whole =
    total !== undefined
      ? pages * PAGE >= total
      : read.lastSize !== undefined && read.lastSize < PAGE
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
