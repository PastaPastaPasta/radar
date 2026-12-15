import { useLingui } from '@lingui/react/macro'
import { useQueries, useQuery } from '@tanstack/react-query'
import type { ColumnDef } from '@tanstack/react-table'
import { useMemo, useState, type ReactNode } from 'react'
import { stampOf, type SourceStamp } from '@/data/envelope'
import { useDecentralizedOnly } from '@/data/health'
import { peQueries } from '@/data/pe/queries'
import type { PeContestedResource } from '@/data/pe/schemas'
import {
  contestVoteStateArgs,
  DPNS,
  peContestsQuery,
  type ContestsFilters,
} from '@/data/query/prefetch/p-vote'
import { sdkQueries } from '@/data/sdk/queries'
import {
  chainStamps,
  Entity,
  PageFrame,
  PageGroupTabs,
  ScrollList,
  usePageChain,
  useNetwork,
  cursorPosition,
} from '@/features/entity'
import { formatInt } from '@/lib/format'
import {
  ActiveFilters,
  Badge,
  Card,
  DataTable,
  DateRangeFilter,
  Empty,
  firstReadPending,
  SearchField,
  SegFilter,
  Stat,
  Stats,
  TableTools,
  Time,
  Unavailable,
  useReveal,
  type DataTableProps,
  type LoadState,
} from '@/ui'
import { loadState } from '../identity/common'
import {
  contestOpen,
  CURSOR_PAGE,
  openPolls,
  usePeList,
  useSetSearch,
  useUpcomingPolls,
} from '../contest/shared'
import { TallyText } from '../contest/Tally'

export type ContestsPageSearch = ContestsFilters & {
  /** The name the list of every DPNS contest continues after. */
  after?: string | undefined
}

const lastValue = (values: readonly (string | null)[]): string =>
  values.findLast((v) => v !== null) ?? ''

/** The contest a row names: DPNS contests by label alone, anything else with the place to look it up. */
function contestLink(
  values: readonly (string | null)[],
  contract: string | null | undefined,
  type: string | null | undefined,
  index: string | null | undefined,
) {
  const dpns = !contract || (contract === DPNS.contractId() && type === DPNS.type)
  return {
    id: lastValue(values),
    search: dpns
      ? undefined
      : { contract: contract ?? undefined, type: type ?? undefined, index: index ?? undefined },
  }
}

export function ContestsPage({ search }: { search: ContestsPageSearch }) {
  const { t } = useLingui()
  const decentralized = useDecentralizedOnly()
  const wanted = search.status ?? []
  const onlyFinished = wanted.length > 0 && !wanted.includes('active')
  const status = statusOf(search)
  const lede =
    status === 'active'
      ? t`Name contests still open, with end time, votes and status.`
      : status === 'finished'
        ? t`Name contests that have ended, with their votes and outcome.`
        : t`Every name contest, open ones first, with end time, votes and status.`
  return (
    <PageFrame
      path="/contests"
      title={t`Name contests`}
      eyebrow={t`Platform`}
      layer="platform"
      lede={lede}
    >
      <PageGroupTabs group="voting" />
      <Filters search={search} />
      {onlyFinished ? null : <OpenContests search={search} />}
      {decentralized ? (
        <>
          {search.contract || search.type || wanted.includes('active') ? null : (
            <AllDpnsContests search={search} />
          )}
          <Unavailable
            title={t`Platform Explorer’s totals, full list and date filters need its index`}
          />
        </>
      ) : (
        <>
          <ContestStats />
          <AllContests search={search} />
        </>
      )}
    </PageFrame>
  )
}

const activeFilterCount = (search: ContestsPageSearch): number =>
  [
    statusOf(search) !== '',
    !!search.contract,
    !!search.type,
    Boolean(search.from ?? search.to),
    search.sort === 'oldest',
  ].filter(Boolean).length

const opensWide = (): boolean =>
  typeof window === 'undefined' ||
  typeof window.matchMedia !== 'function' ||
  !window.matchMedia('(max-width: 767px)').matches

const statusOf = (search: ContestsPageSearch): '' | 'active' | 'finished' =>
  search.status?.includes('active')
    ? 'active'
    : search.status && search.status.length > 0
      ? 'finished'
      : ''

function Filters({ search }: { search: ContestsPageSearch }) {
  const { t } = useLingui()
  const setFilters = useSetSearch()
  const decentralized = useDecentralizedOnly()
  const [open, setOpen] = useState(opensWide)
  const count = activeFilterCount(search)
  return (
    <details
      data-contest-filters
      open={open}
      onToggle={(e) => {
        setOpen(e.currentTarget.open)
      }}
    >
      <summary
        className={`rx-filter${count > 0 ? ' is-on' : ''}`}
        style={{ cursor: 'pointer', listStyle: 'none' }}
      >
        {t`Filters`}
        {count > 0 ? <span className="rx-count"> {count}</span> : null}
      </summary>
      <TableTools>
        <SegFilter
          label={t`Status`}
          value={statusOf(search)}
          onChange={(id) => {
            setFilters({ status: id === '' ? undefined : [id] })
          }}
          options={[
            { id: '', label: t`All` },
            { id: 'active', label: t({ message: 'Active', context: 'contest status' }) },
            { id: 'finished', label: t`Finished` },
          ]}
        />
        <ContractTypeForm key={`${search.contract ?? ''}|${search.type ?? ''}`} search={search} />
        {decentralized ? null : (
          <>
            <DateRangeFilter
              label={t`Started`}
              from={search.from}
              to={search.to}
              onChange={(r) => {
                setFilters({ from: r.from, to: r.to })
              }}
            />
            <SegFilter
              label={t`Order`}
              value={search.sort === 'oldest' ? 'oldest' : 'newest'}
              onChange={(id) => {
                setFilters({ sort: id === 'oldest' ? 'oldest' : undefined })
              }}
              options={[
                {
                  id: 'newest',
                  label: t({ message: 'Newest first', context: 'list of contests' }),
                },
                {
                  id: 'oldest',
                  label: t({ message: 'Oldest first', context: 'list of contests' }),
                },
              ]}
            />
          </>
        )}
      </TableTools>
    </details>
  )
}

function ContractTypeForm({ search }: { search: ContestsPageSearch }) {
  const { t } = useLingui()
  const setFilters = useSetSearch()
  const [contract, setContract] = useState(search.contract ?? '')
  const [type, setType] = useState(search.type ?? '')
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        setFilters({ contract: contract.trim() || undefined, type: type.trim() || undefined })
      }}
    >
      <SearchField
        label={t`Contract ID`}
        value={contract}
        onChange={setContract}
        placeholder={t`Contract ID`}
      />
      <SearchField
        label={t`Document type`}
        value={type}
        onChange={setType}
        placeholder={t`Document type`}
      />
      <button type="submit" className="dh-btn dh-btn--sm">
        {t`Apply`}
      </button>
    </form>
  )
}

function ContestStats() {
  const { t } = useLingui()
  const net = useNetwork()
  const stats = useQuery(peQueries.contestedResourcesStats(net))
  const polls = useUpcomingPolls()
  const open = polls.data ? openPolls(polls.data.data) : undefined
  const s = stats.data?.data
  const proved = open?.complete && polls.data ? stampOf(polls.data) : undefined
  const openNow = open?.complete
    ? formatInt(open.count)
    : s
      ? formatInt(s.totalPendingContestedResources)
      : '—'
  return (
    <Card
      layer="platform"
      id="contest-stats"
      title={t`Contests at a glance`}
      source={stats.data ? stampOf(stats.data) : undefined}
      state={loadState(stats)}
      error={stats.error}
      onRetry={() => void stats.refetch()}
    >
      <Stats>
        <Stat label={t`Contests`} value={s ? formatInt(s.totalContestedResources) : '—'} />
        <Stat label={t`Open now`} value={openNow} source={proved} loading={polls.isPending} />
        <Stat label={t`Votes cast`} value={s ? formatInt(s.totalVotesCount) : '—'} />
      </Stats>
    </Card>
  )
}

interface SdkRow {
  key: string
  contractId: string
  type: string
  index: string
  indexValues: string[]
  endsAt?: number | undefined
}

interface RowTable {
  id: string
  title: string
  subtitle: string
  caption: string
  rows: SdkRow[]
  state: LoadState
  error?: unknown
  onRetry?: () => void
  source: SourceStamp[]
  paging: DataTableProps<unknown>['paging']
  empty: ReactNode
}

/** Contests read from Platform: each row's tally and outcome come from its own proof-checked vote state. */
function SdkContestTable(props: RowTable) {
  const { t } = useLingui()
  const net = useNetwork()
  const states = useQueries({
    queries: props.rows.map((r) =>
      sdkQueries['voting.contestedResourceVoteState'](net, contestVoteStateArgs(r)),
    ),
  })
  const rows = props.rows.map((r, i) => ({ ...r, query: states[i]! }))
  const stamps = [...props.source, ...states.flatMap((q) => (q.data ? [stampOf(q.data)] : []))]
  const columns = useMemo<ColumnDef<(typeof rows)[number]>[]>(
    () => [
      {
        id: 'name',
        header: t`Name`,
        cell: ({ row }) => {
          const r = row.original
          const c = contestLink(r.indexValues, r.contractId, r.type, r.index)
          return (
            <Entity
              kind="contest"
              id={c.id}
              search={c.search}
              {...(c.search ? {} : { label: `${c.id}.dash` })}
            />
          )
        },
        enableSorting: false,
        meta: { phone: 'title' },
      },
      {
        id: 'status',
        header: t`Status`,
        cell: ({ row }) => {
          const s = row.original.query.data?.data
          if (!s) return row.original.query.isError ? t`Unavailable` : t`Loading…`
          return s.winner?.kind === 'won' ? (
            <Badge tone="info">{t`Won`}</Badge>
          ) : s.winner?.kind === 'locked' ? (
            <Badge tone="warning">{t`Locked`}</Badge>
          ) : s.winner ? (
            <Badge>{t`Decided`}</Badge>
          ) : (
            <Badge tone="success">{t({ message: 'Active', context: 'contest status' })}</Badge>
          )
        },
        enableSorting: false,
        meta: { phone: 'primary' },
      },
      {
        id: 'tally',
        header: t`Votes`,
        cell: ({ row }) => {
          const s = row.original.query.data?.data
          return s ? <TallyText state={s} /> : '—'
        },
        enableSorting: false,
        meta: { phone: 'secondary' },
      },
      {
        id: 'contenders',
        header: t`Contenders`,
        cell: ({ row }) => {
          const n = row.original.query.data?.data.contenders.length
          return n === undefined ? '—' : formatInt(n)
        },
        enableSorting: false,
        meta: { align: 'end', numeric: true, phone: 'hidden' },
      },
      {
        id: 'ends',
        header: t`Voting ends`,
        cell: ({ row }) =>
          row.original.endsAt ? <Time ms={row.original.endsAt} mode="both" /> : '—',
        enableSorting: false,
        meta: { phone: 'secondary' },
      },
    ],
    [t],
  )
  return (
    <Card
      layer="platform"
      id={props.id}
      title={props.title}
      subtitle={props.subtitle}
      source={stamps.length > 0 ? stamps : undefined}
    >
      <DataTable
        caption={props.caption}
        columns={columns}
        rows={rows}
        getRowId={(r) => r.key}
        rowLink={(r) => {
          const c = contestLink(r.indexValues, r.contractId, r.type, r.index)
          return { to: '/contest/$label', params: { label: c.id }, search: c.search } as never
        }}
        state={props.state}
        error={props.error}
        onRetry={props.onRetry}
        paging={props.paging}
        empty={props.empty}
      />
    </Card>
  )
}

/** The contests still open: Platform schedules every one's end in its poll tree, so that list is exact. */
function OpenContests({ search }: { search: ContestsPageSearch }) {
  const { t } = useLingui()
  const net = useNetwork()
  const contractId = search.contract ?? DPNS.contractId()
  const type = search.type ?? DPNS.type
  const polls = useUpcomingPolls()
  const all: SdkRow[] = (polls.data?.data ?? []).flatMap((bucket) =>
    bucket.polls
      .filter((p) => p.contractId === contractId && p.documentTypeName === type)
      .map((p) => ({
        key: `${bucket.timestampMs}:${p.indexValues.join('/')}`,
        contractId,
        type,
        index: p.indexName,
        indexValues: p.indexValues.map(String),
        endsAt: bucket.timestampMs,
      })),
  )
  // `page` belongs to the list of every contest below, so this list always opens at its top. The rows revealed last
  // read their vote states before the next ones are revealed; these observers share the table's reads, and an enabled
  // one reports a read as on its way in the very render its row arrives.
  const [busy, setBusy] = useState(false)
  const reveal = useReveal({
    total: all.length,
    step: search.limit,
    reset: `${contractId}/${type}`,
    busy,
  })
  const rows = all.slice(0, reveal.count)
  const reading = useQueries({
    queries: rows.map((r) =>
      sdkQueries['voting.contestedResourceVoteState'](net, contestVoteStateArgs(r)),
    ),
    combine: firstReadPending,
  })
  if (reading !== busy) setBusy(reading)
  return (
    <SdkContestTable
      id="contests-active"
      title={t`Open contests`}
      subtitle={t`Read from Platform and proof-checked: the contests still open, with their current tallies.`}
      caption={t`Open contests`}
      rows={rows}
      state={loadState(polls)}
      error={polls.error}
      onRetry={() => void polls.refetch()}
      source={polls.data ? [stampOf(polls.data)] : []}
      paging={reveal.paging}
      empty={<Empty kind="none-yet" title={t`No contest is open.`} />}
    />
  )
}

/** Every DPNS contest ever held, A to Z, from Platform alone: for when no index is in use. */
function AllDpnsContests({ search }: { search: ContestsPageSearch }) {
  const { t } = useLingui()
  const net = useNetwork()
  const list = usePageChain({
    listKey: 'dpns-contests',
    start: search.after,
    query: (cursor: string | undefined) =>
      sdkQueries['group.contestedResources'](net, {
        contractId: DPNS.contractId(),
        type: DPNS.type,
        index: DPNS.index,
        prefix: [DPNS.tld],
        limit: CURSOR_PAGE + 1,
        ...(cursor ? { startAt: cursor, startAtIncluded: false } : {}),
      }),
    rows: (q) => q.data.slice(0, CURSOR_PAGE),
    getRowId: (label) => label,
    next: (q) => (q.data.length > CURSOR_PAGE ? q.data[CURSOR_PAGE - 1] : undefined),
  })
  const rows: SdkRow[] = list.rows.map((label) => ({
    key: label,
    contractId: DPNS.contractId(),
    type: DPNS.type,
    index: DPNS.index,
    indexValues: [DPNS.tld, label],
  }))
  return (
    <ScrollList chain={list} position={cursorPosition('after')}>
      <SdkContestTable
        id="contests-sdk-all"
        title={t`All name contests`}
        subtitle={t`Every contest Platform still holds, in name order. A contest’s end time is shown while it is open.`}
        caption={t`All name contests`}
        rows={rows}
        state={list.state}
        error={list.error}
        onRetry={list.onRetry}
        source={chainStamps(list.pages)}
        paging={list.paging}
        empty={<Empty kind="none-yet" title={t`No contests on record.`} />}
      />
    </ScrollList>
  )
}

const contestId = (r: PeContestedResource) =>
  `${r.dataContractIdentifier ?? ''}/${(r.resourceValue ?? []).join('/')}`

function AllContests({ search }: { search: ContestsPageSearch }) {
  const { t } = useLingui()
  const net = useNetwork()
  const polls = useUpcomingPolls()
  const open = useMemo(() => (polls.data ? openPolls(polls.data.data) : undefined), [polls.data])
  const list = usePeList(
    JSON.stringify(peContestsQuery(search, 1)),
    search,
    (page, limit) => peQueries.contestedResources(net, peContestsQuery({ ...search, limit }, page)),
    contestId,
  )
  const columns = useMemo<ColumnDef<PeContestedResource>[]>(
    () => [
      {
        id: 'value',
        header: t`Value`,
        cell: ({ row }) => {
          const r = row.original
          const c = contestLink(
            r.resourceValue ?? [],
            r.dataContractIdentifier,
            r.documentTypeName,
            r.indexName,
          )
          return <Entity kind="contest" id={c.id} search={c.search} />
        },
        enableSorting: false,
        meta: { phone: 'title' },
      },
      {
        id: 'status',
        header: t`Status`,
        cell: ({ row }) =>
          contestOpen(row.original, open, net === 'mainnet').open ? (
            <Badge tone="success">{t({ message: 'Active', context: 'contest status' })}</Badge>
          ) : (
            <Badge>{t`Finished`}</Badge>
          ),
        enableSorting: false,
        meta: { phone: 'primary' },
      },
      {
        id: 'contract',
        header: t`Contract`,
        cell: ({ row }) =>
          row.original.dataContractIdentifier ? (
            <Entity kind="contract" id={row.original.dataContractIdentifier} />
          ) : (
            '—'
          ),
        enableSorting: false,
        meta: { phone: 'hidden' },
      },
      {
        id: 'index',
        header: t`Index`,
        accessorFn: (r) => r.indexName ?? '',
        enableSorting: false,
        meta: { phone: 'hidden' },
      },
      {
        id: 'type',
        header: t`Type`,
        accessorFn: (r) => r.documentTypeName ?? '',
        enableSorting: false,
        meta: { phone: 'hidden' },
      },
      {
        id: 'votes',
        header: t`Votes`,
        cell: ({ row }) => formatInt(row.original.totalCountVotes ?? 0),
        enableSorting: false,
        meta: { align: 'end', numeric: true, phone: 'secondary' },
      },
      {
        id: 'end',
        header: t`Ends`,
        cell: ({ row }) => {
          const { endsAt } = contestOpen(row.original, open, net === 'mainnet')
          return endsAt ? <Time ms={endsAt} mode="absolute" /> : '—'
        },
        enableSorting: false,
        meta: { phone: 'secondary' },
      },
    ],
    [t, open, net],
  )
  const setFilters = useSetSearch()
  const status = statusOf(search)
  const tokens = [
    ...(search.contract ? [{ id: 'contract', label: t`Contract: ${search.contract}` }] : []),
    ...(search.type ? [{ id: 'type', label: t`Type: ${search.type}` }] : []),
    ...(status
      ? [{ id: 'status', label: status === 'active' ? t`Status: Active` : t`Status: Finished` }]
      : []),
    ...(search.from || search.to
      ? [{ id: 'dates', label: t`Started ${search.from ?? ''}–${search.to ?? ''}` }]
      : []),
  ]
  return (
    <>
      {tokens.length > 0 ? (
        <ActiveFilters
          matches={list.total ?? list.rows.length}
          tokens={tokens}
          onRemove={(id) => {
            setFilters(id === 'dates' ? { from: undefined, to: undefined } : { [id]: undefined })
          }}
          onClear={() => {
            setFilters({
              contract: undefined,
              type: undefined,
              status: undefined,
              from: undefined,
              to: undefined,
            })
          }}
        />
      ) : null}
      <Card
        layer="platform"
        id="contests-all"
        title={t`All contests`}
        subtitle={t`From Platform Explorer’s index: every contest that has been held, with its vote count.`}
        source={polls.data ? [...list.stamps, stampOf(polls.data)] : list.stamps}
      >
        {/* `page` also places the open contests above, so the list does not write it back as it scrolls. */}
        <ScrollList chain={list}>
          <DataTable
            caption={t`All contests`}
            columns={columns}
            rows={list.rows}
            getRowId={contestId}
            rowLink={(r) => {
              const c = contestLink(
                r.resourceValue ?? [],
                r.dataContractIdentifier,
                r.documentTypeName,
                r.indexName,
              )
              return { to: '/contest/$label', params: { label: c.id }, search: c.search } as never
            }}
            state={list.state}
            error={list.error}
            onRetry={list.onRetry}
            paging={list.paging}
            empty={<Empty kind="no-match" title={t`No contests match.`} />}
          />
        </ScrollList>
      </Card>
    </>
  )
}
