import { useLingui } from '@lingui/react/macro'
import { useQuery } from '@tanstack/react-query'
import type { ColumnDef } from '@tanstack/react-table'
import { useMemo, useRef, useState } from 'react'
import { stampOf } from '@/data/envelope'
import {
  customPollsArgs,
  POLL_BUCKETS,
  POLLS_PAGE,
  POLL_RANGE_MS,
  upcomingPollsArgs,
} from '@/data/query/prefetch/p-vote'
import type { VotePollDto } from '@/data/sdk/methods'
import { sdkQueries } from '@/data/sdk/queries'
import { PageFrame, PageGroupTabs, useNetwork } from '@/features/entity'
import { formatInt } from '@/lib/format'
import {
  Card,
  DataTable,
  DateRangeFilter,
  Empty,
  SegFilter,
  TableTools,
  Time,
  useListPosition,
  useReveal,
} from '@/ui'
import { useSetSearch } from '../contest/shared'
import { loadState } from '../identity/common'
import { pollContest, pollProposal, PollSubject, useProposalTitles } from './subject'

export type PollRange = '24h' | '7d' | '30d' | '90d' | 'upcoming' | 'custom'

export interface PollsPageSearch {
  range: PollRange
  from?: string | undefined
  to?: string | undefined
  dir: 'asc' | 'desc'
  page: number
}

interface PollRow {
  key: string
  endsAt: number
  poll: VotePollDto
}

const RANGES: PollRange[] = ['24h', '7d', '30d', '90d', 'upcoming', 'custom']

export function PollsPage({ search }: { search: PollsPageSearch }) {
  const { t } = useLingui()
  const net = useNetwork()
  const set = useSetSearch()
  const [now] = useState(() => Date.now())
  const custom = search.range === 'custom'
  const polls = useQuery(
    sdkQueries['voting.votePollsByEndDate'](
      net,
      custom ? customPollsArgs(search.from, search.to) : upcomingPollsArgs(),
    ),
  )
  const buckets = polls.data?.data
  const all = useMemo<PollRow[]>(() => {
    const limit =
      search.range === '24h' ||
      search.range === '7d' ||
      search.range === '30d' ||
      search.range === '90d'
        ? now + POLL_RANGE_MS[search.range]
        : Infinity
    const rows = (buckets ?? [])
      .filter((b) => b.timestampMs <= limit)
      .flatMap((b) =>
        b.polls.map((poll, i) => ({ key: `${b.timestampMs}:${i}`, endsAt: b.timestampMs, poll })),
      )
    return search.dir === 'desc' ? rows.reverse() : rows
  }, [buckets, search.range, search.dir, now])
  const reveal = useReveal({
    total: all.length,
    step: POLLS_PAGE,
    steps: search.page,
    reset: JSON.stringify([search.range, search.from, search.to, search.dir]),
  })
  const rows = all.slice(0, reveal.count)
  const list = useRef<HTMLDivElement>(null)
  useListPosition(list, {
    at: search.page,
    step: POLLS_PAGE,
    count: reveal.count,
    total: all.length,
  })
  const capped = (buckets?.length ?? 0) >= POLL_BUCKETS
  const titles = useProposalTitles(
    net,
    rows.map((r) => r.poll),
  )

  const columns = useMemo<ColumnDef<PollRow>[]>(
    () => [
      {
        id: 'contest',
        header: t`Contest`,
        cell: ({ row }) => <PollSubject poll={row.original.poll} titles={titles} />,
        meta: { phone: 'title' },
      },
      {
        id: 'ends',
        header: t`Voting ends`,
        cell: ({ row }) => <Time ms={row.original.endsAt} mode="both" />,
        meta: { phone: 'primary' },
      },
      {
        id: 'resource',
        header: t`Resource`,
        accessorFn: (r) =>
          r.poll.proposalId
            ? t`Decision proposal · yes/no`
            : `${r.poll.documentTypeName} · ${r.poll.indexName}`,
        meta: { phone: 'secondary' },
      },
    ],
    [t, titles],
  )

  const label = (r: PollRange): string =>
    r === '24h'
      ? t`24h`
      : r === '7d'
        ? t`7d`
        : r === '30d'
          ? t`30d`
          : r === '90d'
            ? t`90d`
            : r === 'upcoming'
              ? t`Upcoming`
              : t`Custom`

  return (
    <PageFrame
      path="/polls"
      title={t`Vote polls`}
      eyebrow={t`Platform`}
      layer="platform"
      lede={t`Upcoming vote polls by end date.`}
    >
      <PageGroupTabs group="voting" />
      <TableTools>
        <SegFilter
          label={t`Ends within`}
          value={search.range}
          onChange={(id) => {
            set({ range: id, ...(id === 'custom' ? {} : { from: undefined, to: undefined }) })
          }}
          options={RANGES.map((r) => ({ id: r, label: label(r) }))}
        />
        {custom ? (
          <DateRangeFilter
            label={t`Ends between`}
            from={search.from}
            to={search.to}
            onChange={(r) => {
              set({ from: r.from, to: r.to })
            }}
          />
        ) : null}
        <SegFilter
          label={t`Order`}
          value={search.dir}
          onChange={(id) => {
            set({ dir: id })
          }}
          options={[
            { id: 'asc', label: t`Soonest first` },
            { id: 'desc', label: t`Latest first` },
          ]}
        />
      </TableTools>
      <Card layer="platform" id="polls-list" source={polls.data ? stampOf(polls.data) : undefined}>
        <div ref={list}>
          <DataTable
            caption={t`Vote polls`}
            columns={columns}
            rows={rows}
            getRowId={(r) => r.key}
            rowLink={(r) => {
              const doc = pollProposal(r.poll)
              if (doc) return { to: '/document/$contract/$type/$id', params: doc } as never
              const c = pollContest(r.poll)
              return { to: '/contest/$label', params: { label: c.id }, search: c.search } as never
            }}
            state={loadState(polls)}
            error={polls.error}
            onRetry={() => void polls.refetch()}
            paging={reveal.paging}
            empty={<Empty kind="none-yet" title={t`No vote polls end in this range.`} />}
          />
        </div>
        {capped ? (
          <p className="rx-dim">
            {t`Showing the first ${formatInt(POLL_BUCKETS)} end dates Platform returned.`}
          </p>
        ) : null}
      </Card>
    </PageFrame>
  )
}
