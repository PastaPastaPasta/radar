import { plural } from '@lingui/core/macro'
import { useLingui } from '@lingui/react/macro'
import { useQuery } from '@tanstack/react-query'
import type { ColumnDef } from '@tanstack/react-table'
import { useMemo } from 'react'
import { earlyAnswers } from '@/data/early'
import { stampOf, type Sourced } from '@/data/envelope'
import { useDecentralizedOnly } from '@/data/health'
import { radarQueries } from '@/data/radar/queries'
import { platformTipQuery } from '@/data/sdk/queries'
import { Entity, PageLink, useNetwork } from '@/features/entity'
import { formatInt, formatPercent } from '@/lib/format'
import { isDevnet } from '@/lib/network'
import { Card, DataTable, queryView, stampsOf } from '@/ui'
import { rankDesc } from './rank'
import { homeQueries, type EpochProposers, type Proposer } from './queries'

const TOP = 10

interface Row extends Proposer {
  rank: number
  /** True when another row in the top ten proposed the same number of blocks. */
  tied: boolean
  share: number
}

const byBlocks = (a: Proposer, b: Proposer): number =>
  a.blocks === b.blocks ? (a.proTxHash < b.proTxHash ? -1 : 1) : a.blocks > b.blocks ? -1 : 1

/** NX-02: the ten evonodes that proposed the most blocks this epoch. */
export function Proposers({ active }: { active: boolean }) {
  const { t } = useLingui()
  const net = useNetwork()
  const off = useDecentralizedOnly()
  const early = earlyAnswers() && !off && !isDevnet(net)
  const tip = useQuery({ ...platformTipQuery(net), enabled: active })
  const radar = useQuery({ ...radarQueries.platform(net), enabled: early })
  const epoch = tip.data?.data.epoch.number ?? (early ? radar.data?.data.now.epoch : undefined)
  const query = useQuery({
    ...homeQueries.proposers(net, epoch ?? 0),
    enabled: active && epoch !== undefined,
  })
  const earlyAnswer = useMemo<Sourced<EpochProposers> | undefined>(() => {
    if (!early || query.data || !radar.data) return undefined
    const doc = radar.data.data
    const proposers: Proposer[] = doc.evonodes
      .filter((e) => (e.epoch_blocks ?? 0) > 0)
      .map((e) => ({ proTxHash: e.protx, blocks: BigInt(e.epoch_blocks!) }))
      .sort(byBlocks)
    if (proposers.length === 0 && doc.now.blocks > 0) return undefined
    const total = proposers.reduce((sum, p) => sum + p.blocks, 0n)
    return {
      ...stampOf(radar.data),
      fallback: query.isError || tip.isError ? 'sdk-down' : 'sdk-cold',
      data: { epoch: doc.now.epoch, proposers, total, pages: 0 },
    }
  }, [early, query.data, query.isError, tip.isError, radar.data])
  const sourced = query.data ?? earlyAnswer
  const answer = sourced?.data
  const rows = useMemo<Row[]>(() => {
    if (!answer) return []
    const total = Number(answer.total)
    const ranked = rankDesc(answer.proposers, (p) => Number(p.blocks)).slice(0, TOP)
    return ranked.map(({ item, rank }) => ({
      ...item,
      rank,
      tied: ranked.filter((o) => o.rank === rank).length > 1,
      share: total === 0 ? 0 : Number(item.blocks) / total,
    }))
  }, [answer])
  const columns = useMemo<ColumnDef<Row>[]>(
    () => [
      {
        id: 'rank',
        header: () => (
          <>
            <span aria-hidden="true">#</span>
            <span className="dh-sr">{t`Rank`}</span>
          </>
        ),
        cell: ({ row }) => (
          <span>
            {row.original.rank}
            {row.original.tied ? <span className="dh-sr">{t`, tied`}</span> : null}
          </span>
        ),
        meta: { numeric: true, phone: 'primary' },
      },
      {
        id: 'node',
        header: t`Evonode`,
        cell: ({ row }) => <Entity kind="evonode" id={row.original.proTxHash} />,
        meta: { phone: 'title' },
      },
      {
        id: 'blocks',
        header: t`Blocks`,
        accessorFn: (r) => formatInt(Number(r.blocks)),
        meta: { numeric: true, phone: 'secondary', phoneUnit: t`blocks` },
      },
      {
        id: 'share',
        header: t`Share`,
        accessorFn: (r) => formatPercent(r.share, 1),
        meta: { numeric: true, phone: 'secondary' },
      },
    ],
    [t],
  )
  const pages = answer?.pages ?? 0
  const base = (a: EpochProposers) =>
    t`Epoch ${formatInt(a.epoch)}. Evonodes that proposed a block: ${formatInt(a.proposers.length)}. Blocks proposed: ${formatInt(Number(a.total))}.`
  const view =
    earlyAnswer && !query.data
      ? {
          state: 'ready' as const,
          error: undefined,
          onRetry: () => {
            void query.refetch()
          },
        }
      : queryView(query, tip)
  return (
    <Card
      id="proposers"
      layer="platform"
      title={t`Top proposers`}
      subtitle={
        answer
          ? pages > 1
            ? `${base(answer)} ${plural(pages, {
                one: 'Combined from # proof-checked answer.',
                other: 'Combined from # proof-checked answers.',
              })}`
            : base(answer)
          : t`The evonodes that proposed the most blocks this epoch.`
      }
      source={stampsOf(sourced)}
      actions={
        <PageLink to="/masternodes" search={{ view: 'platform' }} className="rx-go">
          {t`All evonodes`}
        </PageLink>
      }
    >
      <DataTable
        caption={t`Top proposers this epoch`}
        columns={columns}
        rows={rows}
        getRowId={(r) => r.proTxHash}
        {...view}
        empty={t`No evonode has proposed a block in this epoch yet.`}
      />
    </Card>
  )
}
