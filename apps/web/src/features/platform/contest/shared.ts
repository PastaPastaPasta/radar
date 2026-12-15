import { useQuery, type QueryKey, type UseQueryOptions } from '@tanstack/react-query'
import { useNavigate, type LinkProps } from '@tanstack/react-router'
import type { Page } from '@/data/page'
import type { Sourced } from '@/data/envelope'
import type { PeContestedResource } from '@/data/pe/schemas'
import type { VotePollDto, VotePollsByEndDateDto } from '@/data/sdk/methods'
import { sdkQueries } from '@/data/sdk/queries'
import {
  DPNS,
  POLL_BUCKETS,
  upcomingPollsArgs,
  type ContestKey,
} from '@/data/query/prefetch/p-vote'
import { useNetwork } from '@/features/entity'
import { usePeScroll } from '../pe-scroll'

/** Rows per page of the lists Platform reads by cursor: each page asks for one more, to know whether another follows. */
export const CURSOR_PAGE = 25

const pollKey = (contractId: string, type: string, index: string, values: readonly unknown[]) =>
  `${contractId}|${type}|${index}|${values.map(String).join('\u0000')}`

/** When each open contest ends, from the poll tree: Platform schedules every contest's end there. */
export function pollEnds(polls: readonly VotePollsByEndDateDto[]): Map<string, number> {
  const ends = new Map<string, number>()
  for (const bucket of polls) {
    for (const p of bucket.polls) {
      ends.set(
        pollKey(p.contractId, p.documentTypeName, p.indexName, p.indexValues),
        bucket.timestampMs,
      )
    }
  }
  return ends
}

export const endOf = (ends: Map<string, number>, ref: ContestKey) =>
  ends.get(pollKey(ref.contractId, ref.type, ref.index, ref.indexValues))

// A decision proposal's yes/no poll names no index; once the converter knows them, they carry `proposalId` as well.
const isContestPoll = (p: VotePollDto) => p.indexName !== '' && !('proposalId' in p)

/** The open contests the poll tree proves; `complete` once its answer stops short of the limit, which counts polls of every kind. */
export interface OpenPolls {
  ends: Map<string, number>
  /** `contract|type` of every open contest, for documents whose index values Radar may not spell as Platform Explorer does. */
  kinds: Set<string>
  count: number
  complete: boolean
}

export function openPolls(polls: readonly VotePollsByEndDateDto[]): OpenPolls {
  const contests = polls.map((bucket) => ({ ...bucket, polls: bucket.polls.filter(isContestPoll) }))
  const all = contests.flatMap((bucket) => bucket.polls)
  return {
    ends: pollEnds(contests),
    kinds: new Set(all.map((p) => `${p.contractId}|${p.documentTypeName}`)),
    count: all.length,
    complete: polls.reduce((n, bucket) => n + bucket.polls.length, 0) < POLL_BUCKETS,
  }
}

/**
 * Whether a contest Platform Explorer lists is still open, and when it ends. The poll tree decides where it can:
 * Platform Explorer derives both from mainnet's poll length, so off mainnet its end times are never right.
 */
export function contestOpen(
  r: PeContestedResource,
  open: OpenPolls | undefined,
  peEndsTrusted: boolean,
): { open: boolean; endsAt: number | null | undefined } {
  const contractId = r.dataContractIdentifier ?? DPNS.contractId()
  const type = r.documentTypeName ?? DPNS.type
  const peEnd = peEndsTrusted ? r.endTimestamp : undefined
  const peSays = { open: !r.finished, endsAt: peEnd }
  if (!open) return peSays
  const endsAt = endOf(open.ends, {
    contractId,
    type,
    index: r.indexName ?? DPNS.index,
    indexValues: (r.resourceValue ?? []).map(String),
  })
  if (endsAt !== undefined) return { open: true, endsAt }
  const dpns = contractId === DPNS.contractId() && type === DPNS.type
  if (!open.complete || (!dpns && open.kinds.has(`${contractId}|${type}`))) return peSays
  return { open: false, endsAt: r.finished ? peEnd : undefined }
}

/** The next end dates, shared by the polls page and by every contest that needs its end time. */
export function useUpcomingPolls() {
  const net = useNetwork()
  return useQuery(sdkQueries['voting.votePollsByEndDate'](net, upcomingPollsArgs()))
}

/** A link to the same page with `patch` applied to its search. */
export function searchLink(patch: Record<string, unknown>): LinkProps {
  return {
    to: '.',
    search: ((prev: Record<string, unknown>) => ({ ...prev, ...patch })) as never,
  } as LinkProps
}

/** A link to page `n` of the same list; page 1 leaves `page` out of the search. */
export const pageLink = (n: number): LinkProps => searchLink({ page: n === 1 ? undefined : n })

/** Changes the page's search in place, back at page 1 unless `patch` says otherwise. */
export function useSetSearch() {
  const navigate = useNavigate()
  return (patch: Record<string, unknown>) =>
    void navigate({
      to: '.',
      search: ((prev: Record<string, unknown>) => ({
        ...prev,
        page: undefined,
        ...patch,
      })) as never,
      replace: true,
      resetScroll: false,
    })
}

/**
 * A Platform Explorer list as a table reads it: page after page as the reader scrolls, from the page the address names.
 * `queryFor` builds the query for one page; `listKey` names everything else the list is read with.
 */
export function usePeList<T, K extends QueryKey>(
  listKey: string,
  search: { page: number; limit: number },
  queryFor: (
    page: number,
    limit: number,
  ) => UseQueryOptions<Sourced<Page<T>>, Error, Sourced<Page<T>>, K>,
  getRowId: (row: T) => string,
) {
  return usePeScroll({
    listKey,
    start: search.page,
    limit: search.limit,
    page: (page) => queryFor(page, search.limit),
    getRowId,
  })
}
