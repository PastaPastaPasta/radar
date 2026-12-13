import { plural } from '@lingui/core/macro'
import { useLingui } from '@lingui/react/macro'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useSearch } from '@tanstack/react-router'
import type { ColumnDef } from '@tanstack/react-table'
import { useMemo } from 'react'
import { stampOf, type Sourced } from '@/data/envelope'
import { useDecentralizedOnly } from '@/data/health'
import { radarQueries } from '@/data/radar/queries'
import type { RadarPlatform } from '@/data/radar/schemas'
import { sdkQueries } from '@/data/sdk/queries'
import { Entity, PageFrame, PageLink, useNetwork } from '@/features/entity'
import { sortRows, useSortedPaging } from '@/features/network/epochs/state'
import { formatInt, formatPercent } from '@/lib/format'
import { isDevnet } from '@/lib/network'
import {
  Card,
  DataTable,
  Empty,
  KeyValue,
  Meter,
  Stat,
  Stats,
  Unavailable,
  queryView,
  stampsOf,
  useAfterIdle,
} from '@/ui'
import {
  ACTIVATION_SHARE,
  protocolQueries,
  thresholdOf,
  voteCensus,
  type VoteRow,
  type Votes,
} from './queries'

type VotesQuery = UseQueryResult<Sourced<Votes>>

const NONE = {} as const
const PAGE = 50

/** RA-61, NX-56: the Platform protocol version and the evonodes' votes for the next one. */
export function ProtocolPage() {
  const { t } = useLingui()
  const net = useNetwork()
  const off = useDecentralizedOnly()
  const devnet = isDevnet(net)
  const ready = useAfterIdle()
  const state = useQuery({
    ...sdkQueries['protocol.versionUpgradeState'](net, NONE),
    enabled: ready,
  })
  const votes = useQuery({ ...protocolQueries.votes(net), enabled: ready })
  const radar = useQuery({ ...radarQueries.platform(net), enabled: !off && !devnet })

  const next = state.data?.data.nextProtocolVersion ?? null
  const current = state.data?.data.currentProtocolVersion
  const tally = votes.data?.data.tally
  const voters = votes.data?.data.rows.length
  const enabledIds = useMemo(() => {
    const list = radar.data?.data.evonodes
    if (!list) return undefined
    return new Set(list.filter((e) => e.status === 'enabled').map((e) => e.protx.toLowerCase()))
  }, [radar.data])
  const census = voteCensus(votes.data?.data.rows ?? [], enabledIds)
  const upgrade = radar.data?.data.upgrade
  const total = upgrade?.enabled_evonodes ?? voters
  const needed = upgrade?.required ?? (voters === undefined ? undefined : thresholdOf(voters))
  const forNext =
    state.data?.data.voteCount != null
      ? Number(state.data.data.voteCount)
      : next !== null && tally
        ? (tally.get(next) ?? 0)
        : tally
          ? 0
          : undefined

  return (
    <PageFrame
      path="/protocol"
      title={t`Protocol`}
      actions={<PageLink to="/upgrades" className="rx-go">{t`Upgrade tracker`}</PageLink>}
      eyebrow={t`Platform`}
      layer="platform"
      lede={t`The Platform protocol version in force, and how the evonodes are voting on the next one.`}
    >
      <Card
        id="vote"
        layer="platform"
        title={t`Upgrade vote`}
        subtitle={
          next === null && state.data
            ? t`No upgrade to a newer protocol version is being voted on.`
            : undefined
        }
        source={stampsOf(state.data, radar.data)}
        {...queryView(state)}
      >
        {state.data ? (
          <div className="grid grid-cols-1 gap-4">
            <Stats>
              <Stat label={t`Current version`} value={`v${current}`} layer="platform" />
              <Stat
                label={t`Next version`}
                value={next === null ? t`None proposed` : `v${next}`}
                layer="platform"
              />
              <Stat
                label={t`Votes for it`}
                value={forNext === undefined ? '…' : formatInt(forNext)}
                note={
                  total !== undefined && needed !== undefined
                    ? t`${formatInt(needed)} of ${formatInt(total)} evonodes are needed`
                    : undefined
                }
                layer="platform"
                source={
                  state.data?.data.voteCount != null
                    ? undefined
                    : votes.data
                      ? stampOf(votes.data)
                      : undefined
                }
              />
            </Stats>
            {forNext !== undefined && total !== undefined && needed !== undefined ? (
              <Meter
                label={next === null ? t`Votes for a newer version` : t`Votes for v${next}`}
                value={forNext}
                max={Math.max(total, 1)}
                format={(v) => t`${formatInt(v)} of ${formatInt(total)}`}
                marker={{ at: needed, label: t`Threshold ${formatInt(needed)}` }}
              />
            ) : null}
            <Threshold
              off={off}
              devnet={devnet}
              upgrade={upgrade}
              voters={voters}
              forNext={forNext}
              needed={needed}
              total={total}
              proposed={next !== null || upgrade?.candidate != null}
              share={
                upgrade && upgrade.enabled_evonodes > 0
                  ? upgrade.required / upgrade.enabled_evonodes
                  : ACTIVATION_SHARE
              }
            />
          </div>
        ) : null}
      </Card>
      <Tally votes={votes} total={total} census={census} />
      <VoteTable votes={votes} />
    </PageFrame>
  )
}

function Threshold({
  off,
  devnet,
  upgrade,
  voters,
  forNext,
  needed,
  total,
  proposed,
  share,
}: {
  off: boolean
  devnet: boolean
  upgrade: RadarPlatform['upgrade'] | undefined
  voters: number | undefined
  forNext: number | undefined
  needed: number | undefined
  total: number | undefined
  /** A newer version is being voted on: only then are there pending votes to count. */
  proposed: boolean
  share: number
}) {
  const { t } = useLingui()
  const pending =
    total !== undefined && forNext !== undefined ? Math.max(0, total - forNext) : undefined
  const missing =
    needed !== undefined && forNext !== undefined ? Math.max(0, needed - forNext) : undefined
  return (
    <div className="grid grid-cols-1 gap-3">
      <KeyValue
        columns={2}
        items={[
          {
            label: t`Activation threshold`,
            value:
              needed === undefined || total === undefined
                ? '…'
                : t`${formatInt(needed)} of ${formatInt(total)} evonodes (${formatPercent(share, 0)})`,
            hint: upgrade
              ? undefined
              : voters === undefined
                ? t`Stated from the protocol’s rule of two thirds of the evonodes that vote.`
                : t`Stated from the protocol’s rule of two thirds of the evonodes that vote, ${formatInt(voters)} now.`,
          },
          ...(proposed
            ? [
                {
                  label: t`Pending votes`,
                  value: pending === undefined ? '…' : formatInt(pending),
                  hint: t`Evonodes not yet voting for it`,
                },
                {
                  label: t`Still needed`,
                  value: missing === undefined ? '…' : formatInt(missing),
                },
              ]
            : []),
          ...(upgrade
            ? [
                { label: t`Phase`, value: upgrade.phase },
                {
                  label: t`Next epoch’s version`,
                  value: upgrade.next_epoch == null ? '—' : `v${upgrade.next_epoch}`,
                  hint:
                    upgrade.next_epoch_reported_by == null
                      ? undefined
                      : total === undefined
                        ? plural(upgrade.next_epoch_reported_by, {
                            one: 'Reported by # evonode',
                            other: 'Reported by # evonodes',
                          })
                        : upgrade.next_epoch_reported_by > total
                          ? t`Reported by ${formatInt(upgrade.next_epoch_reported_by)} evonodes, more than the ${formatInt(total)} enabled now`
                          : t`Reported by ${formatInt(upgrade.next_epoch_reported_by)} of ${formatInt(total)} evonodes`,
                },
                {
                  label: t`Candidate version`,
                  value: upgrade.candidate == null ? t`None` : `v${upgrade.candidate}`,
                },
              ]
            : []),
        ]}
      />
      {off ? (
        <Unavailable
          compact
          source="radar"
          title={t`Radar’s exact threshold, phase and per-candidate counts need Radar’s crawl`}
        />
      ) : devnet ? (
        <Empty kind="unsupported-network" title={t`Radar doesn’t crawl devnets`} />
      ) : null}
    </div>
  )
}

function Tally({
  votes,
  total,
  census,
}: {
  votes: VotesQuery
  total: number | undefined
  census: ReturnType<typeof voteCensus>
}) {
  const { t } = useLingui()
  const rows = useMemo(
    () => [...(votes.data?.data.tally ?? [])].sort((a, b) => b[0] - a[0]),
    [votes.data],
  )
  const voters = votes.data?.data.rows.length ?? 0
  const { onRecord, enabledWithVote, retired } = census
  const subtitle =
    total === undefined || onRecord === 0 || (retired === 0 && onRecord === total)
      ? t`How many evonodes vote for each protocol version.`
      : retired > 0 || onRecord > total
        ? t`How many evonodes vote for each protocol version. ${formatInt(onRecord)} votes are on record: ${formatInt(retired > 0 ? enabledWithVote : total)} from enabled evonodes and ${formatInt(retired > 0 ? retired : onRecord - total)} from evonodes that are no longer enabled. The shares are of the votes on record; the activation threshold counts all ${formatInt(total)} enabled evonodes.`
        : t`How many evonodes vote for each protocol version. ${formatInt(onRecord)} of the ${formatInt(total)} enabled evonodes have a vote on record, and the shares are of those; the activation threshold counts all ${formatInt(total)}.`
  const columns = useMemo<ColumnDef<[number, number]>[]>(
    () => [
      {
        id: 'version',
        header: t`Version`,
        accessorFn: (r) => `v${r[0]}`,
        meta: { phone: 'title' },
      },
      {
        id: 'evonodes',
        header: t`Evonodes`,
        accessorFn: (r) => formatInt(r[1]),
        meta: { numeric: true, phone: 'primary' },
      },
      {
        id: 'share',
        header: t`Share`,
        accessorFn: (r) => formatPercent(voters === 0 ? 0 : r[1] / voters, 1),
        meta: { numeric: true, phone: 'secondary' },
      },
    ],
    [t, voters],
  )
  return (
    <Card
      id="tally"
      layer="platform"
      title={t`Votes by version`}
      subtitle={subtitle}
      source={stampsOf(votes.data)}
    >
      <DataTable
        caption={t`Evonodes by the protocol version they vote for`}
        columns={columns}
        rows={rows}
        getRowId={(r) => String(r[0])}
        {...queryView(votes)}
        empty={t`No evonode has voted.`}
      />
    </Card>
  )
}

function VoteTable({ votes }: { votes: VotesQuery }) {
  const { t } = useLingui()
  const { sort } = useSearch({ from: '/protocol' })
  const rows = useMemo(
    () =>
      sortRows(votes.data?.data.rows ?? [], sort, {
        version: (r: VoteRow) => r.version,
        node: (r: VoteRow) => r.proTxHash,
      }),
    [votes.data, sort],
  )
  const columns = useMemo<ColumnDef<VoteRow>[]>(
    () => [
      {
        id: 'node',
        header: t`Evonode`,
        accessorFn: (r) => r.proTxHash,
        cell: ({ row }) => <Entity kind="evonode" id={row.original.proTxHash} />,
        meta: { phone: 'title' },
      },
      {
        id: 'version',
        header: t`Votes for`,
        accessorFn: (r) => `v${r.version}`,
        meta: { numeric: true, phone: 'primary' },
      },
    ],
    [t],
  )
  const { shown, onSort, paging } = useSortedPaging(PAGE, rows.length, sort)
  const pages = votes.data?.data.pages ?? 0
  return (
    <Card
      id="vote-table"
      layer="platform"
      title={t`Each evonode’s vote`}
      subtitle={
        pages > 1
          ? plural(pages, {
              one: 'Combined from # proof-checked answer.',
              other: 'Combined from # proof-checked answers.',
            })
          : undefined
      }
      source={stampsOf(votes.data)}
    >
      <DataTable
        caption={t`The protocol version each evonode votes for`}
        columns={columns}
        rows={rows.slice(0, shown)}
        getRowId={(r) => r.proTxHash}
        sort={{ value: sort, onChange: onSort }}
        {...queryView(votes)}
        empty={t`No evonode has voted.`}
        paging={paging}
      />
    </Card>
  )
}
