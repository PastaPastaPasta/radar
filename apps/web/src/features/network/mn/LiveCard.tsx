import { plural } from '@lingui/core/macro'
import { useLingui } from '@lingui/react/macro'
import type { ColumnDef } from '@tanstack/react-table'
import { useMemo, useRef, useState, type ReactNode } from 'react'
import type { SourceStamp } from '@/data/envelope'
import { Entity } from '@/features/entity'
import { formatInt } from '@/lib/format'
import { Amount, Badge, Card, DataTable, Empty, Hash, KeyValue, Time, stampsOf } from '@/ui'
import type { MnContext } from './mn-context'
import { usePlatformLive } from './mn-data'
import { protxToBase58 } from './mn-info'
import {
  compareEpochs,
  rankIn,
  shareOfBlocks,
  withdrawalOf,
  type EpochRow,
  type Withdrawal,
  type WithdrawalStatus,
} from './platform-math'

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e))

/** Withdrawals listed before the reader asks for the rest. */
const WITHDRAWALS_SHOWN = 5

/** An epoch's line in the table: the running epoch first, then each finalized one with what it paid. */
interface Line {
  epoch: number
  now: boolean
  blocks: bigint | undefined
  total: number | null | undefined
  rank: { rank: number; of: number } | null
  paid: bigint | null
  compared: EpochRow | undefined
}

/**
 * An evonode's epochs and withdrawals, read from Platform itself with proofs. Beside the reward estimates it leaves
 * out what they already say; alone (`standalone`) it also gives the balance and the running epoch's blocks.
 */
export function LiveCard({ ctx, standalone = false }: { ctx: MnContext; standalone?: boolean }) {
  const { t } = useLingui()
  const live = usePlatformLive(ctx.net, ctx.protx)
  const { id, current, balance, thisEpoch, finalized, withdrawals, vote } = live
  const [allWithdrawals, setAllWithdrawals] = useState(false)
  const withdrawalsRef = useRef<HTMLDivElement>(null)

  const infos = finalized.data?.data
  const radarEpochs = useMemo(
    () =>
      ctx.d?.platform_rewards?.epochs?.map((e) => ({
        epoch: e.epoch,
        blocks: e.blocks,
        credits: e.credits,
      })),
    [ctx.d],
  )
  const rows = useMemo<EpochRow[]>(
    () => (infos ? compareEpochs(infos, radarEpochs ?? [], ctx.protx) : []),
    [infos, radarEpochs, ctx.protx],
  )
  const sdkOnly = radarEpochs === undefined
  const differing = rows.filter((r) => r.matches === false)
  const checked = rows.filter((r) => r.matches !== null)
  const docs = useMemo<Withdrawal[]>(
    () =>
      (withdrawals.data?.data ?? [])
        .map(withdrawalOf)
        .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)),
    [withdrawals.data],
  )

  const stamps = stampsOf(
    current.data,
    balance.data,
    thisEpoch.data,
    finalized.data,
    withdrawals.data,
  )
  const combined: SourceStamp | null = finalized.data
    ? {
        source: 'local',
        asOf: Math.min(...stamps.map((s) => s.asOf)),
        fetchedAt: Math.max(...stamps.map((s) => s.fetchedAt)),
        proved: false,
      }
    : null

  const failed = (e: unknown): ReactNode => (
    <span className="rx-dim">{t`couldn’t check: ${message(e)}`}</span>
  )
  const proof = <Badge tone="success">{t`proof checked`}</Badge>
  const bal = balance.data?.data.get(id)
  const mine = thisEpoch.data?.data.get(ctx.protx.toLowerCase())

  const protx = ctx.protx.toLowerCase()
  const now = current.data?.data
  const voted = vote.data?.data.get(protx)
  const verdict: ReactNode = finalized.isError ? (
    failed(finalized.error)
  ) : sdkOnly || !finalized.data ? null : checked.length === 0 ? (
    <span className="rx-dim">{t`no epochs to compare yet`}</span>
  ) : differing.length > 0 ? (
    <Badge tone="danger">{t`differ in ${differing.map((r) => r.epoch).join(', ')}`}</Badge>
  ) : (
    <Badge tone="success">{t`match for ${plural(checked.length, { one: '# epoch', other: '# epochs' })}`}</Badge>
  )
  const radarNow = ctx.d?.platform_rewards?.current
  const lines: Line[] = [
    ...(now
      ? [
          {
            epoch: now.index,
            now: true,
            blocks: thisEpoch.data?.data.get(protx) ?? (thisEpoch.data ? 0n : undefined),
            total: radarNow?.blocks_total,
            rank:
              radarNow?.rank != null && radarNow.proposers != null
                ? { rank: radarNow.rank, of: radarNow.proposers }
                : null,
            paid: null,
            compared: undefined,
          },
        ]
      : []),
    ...rows.map((r) => {
      const info = infos?.find((i) => i.index === r.epoch)
      return {
        epoch: r.epoch,
        now: false,
        blocks: r.sdkBlocks,
        total: info?.totalBlocks,
        rank: info ? rankIn(info, protx) : null,
        paid: r.sdkPaid,
        compared: r,
      }
    }),
  ]
  const items = [
    ...(standalone
      ? [
          {
            label: t`Claimable now`,
            value: balance.isError ? (
              failed(balance.error)
            ) : balance.data ? (
              bal === null || bal === undefined ? (
                t`no identity`
              ) : (
                <>
                  <Amount value={bal} kind="credits" /> {proof}
                </>
              )
            ) : (
              '…'
            ),
            hint: t`the evonode’s identity balance`,
          },
          {
            label: t`Blocks this epoch`,
            value: thisEpoch.isError ? (
              failed(thisEpoch.error)
            ) : thisEpoch.data && current.data ? (
              <>
                {t`${formatInt(Number(mine ?? 0n))} in epoch ${formatInt(current.data.data.index)}`}{' '}
                {proof}
              </>
            ) : (
              '…'
            ),
          },
        ]
      : []),
    {
      label: t`Upgrade vote`,
      value: !now ? (
        '…'
      ) : voted === undefined ? (
        <Badge tone="neutral">{t`No vote seen`}</Badge>
      ) : voted > now.protocolVersion ? (
        <Badge tone="success">{t`Votes for protocol ${voted}`}</Badge>
      ) : (
        <Badge tone="neutral">{t`On protocol ${voted}`}</Badge>
      ),
      hint: t`Platform keeps each masternode’s latest vote`,
    },
    {
      label: t`ProTx (base58, its identity)`,
      value: <Hash value={protxToBase58(protx)} display="full" />,
    },
  ]

  /** Radar's own figures are a column only where they disagree with the proofs; agreement is one badge. */
  const disputed = differing.length > 0
  const radarColumns: ColumnDef<Line>[] = [
    {
      id: 'radar',
      header: t`Radar’s record`,
      cell: ({ row }) => {
        const c = row.original.compared
        return c?.radarPaid == null ? (
          '—'
        ) : (
          <>
            <Amount value={c.radarPaid} kind="credits" />
            {', '}
            {formatInt(c.radarBlocks ?? 0)}
          </>
        )
      },
      meta: { align: 'end', numeric: true, phone: 'secondary' },
    },
    {
      id: 'verdict',
      header: t`Verdict`,
      cell: ({ row }) => {
        const c = row.original.compared
        return c?.matches == null ? (
          '—'
        ) : (
          <Badge tone={c.matches ? 'success' : 'danger'}>{c.matches ? t`match` : t`differ`}</Badge>
        )
      },
      meta: { phone: 'hidden' },
    },
  ]
  const epochColumns = useMemo<ColumnDef<Line>[]>(
    () => [
      {
        id: 'epoch',
        header: t`Epoch`,
        cell: ({ row }) => (
          <>
            <Entity
              kind="epoch"
              id={String(row.original.epoch)}
              label={formatInt(row.original.epoch)}
            />
            {row.original.now ? <span className="rx-dim"> · {t`now`}</span> : null}
          </>
        ),
        meta: { phone: 'title' },
      },
      {
        id: 'blocks',
        header: t`Blocks proposed`,
        cell: ({ row }) =>
          row.original.blocks === undefined ? '…' : formatInt(Number(row.original.blocks)),
        meta: { align: 'end', numeric: true },
      },
      {
        id: 'share',
        header: t`Share of blocks`,
        cell: ({ row }) =>
          row.original.blocks === undefined
            ? '—'
            : shareOfBlocks(row.original.blocks, row.original.total),
        meta: { align: 'end', numeric: true, phone: 'hidden' },
      },
      {
        id: 'rank',
        header: t`Rank`,
        cell: ({ row }) =>
          row.original.rank
            ? t`${formatInt(row.original.rank.rank)} of ${formatInt(row.original.rank.of)}`
            : '—',
        meta: { align: 'end', numeric: true, phone: 'secondary' },
      },
      {
        id: 'paid',
        header: t`Paid`,
        cell: ({ row }) =>
          row.original.paid === null ? (
            <span className="rx-dim">{t`so far this epoch`}</span>
          ) : (
            <Amount value={row.original.paid} kind="credits" />
          ),
        meta: { align: 'end', numeric: true, phone: 'primary' },
      },
      ...(disputed ? radarColumns : []),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- radarColumns follows t and disputed
    [t, disputed],
  )

  const statusLabel = (s: WithdrawalStatus): string => {
    switch (s) {
      case 'queued':
        return t({ message: 'Queued', context: 'withdrawal status' })
      case 'pooled':
        return t`Pooled`
      case 'broadcast':
        return t`Broadcast`
      case 'complete':
        return t`Complete`
      case 'expired':
        return t`Expired (refunded)`
      case 'unknown':
        return t`Unknown`
    }
  }
  const withdrawalColumns = useMemo<ColumnDef<Withdrawal>[]>(
    () => [
      {
        id: 'requested',
        header: t`Requested`,
        cell: ({ row }) =>
          row.original.createdAt === null ? (
            '—'
          ) : (
            <Time ms={row.original.createdAt} mode="absolute" />
          ),
        meta: { phone: 'title' },
      },
      {
        id: 'amount',
        header: t`Amount`,
        cell: ({ row }) => <Amount value={row.original.amount} kind="credits" />,
        meta: { align: 'end', numeric: true, phone: 'primary' },
      },
      {
        id: 'status',
        header: t`Status`,
        cell: ({ row }) => (
          <Badge
            tone={
              row.original.status === 'complete'
                ? 'success'
                : row.original.status === 'expired'
                  ? 'danger'
                  : 'neutral'
            }
          >
            {statusLabel(row.original.status)}
          </Badge>
        ),
        meta: { phone: 'secondary' },
      },
      {
        id: 'updated',
        header: t`Updated`,
        cell: ({ row }) =>
          row.original.updatedAt === null ? (
            '—'
          ) : (
            <Time ms={row.original.updatedAt} mode="absolute" />
          ),
        meta: { phone: 'hidden' },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- statusLabel only closes over t
    [t],
  )

  const done = docs.filter((w) => w.status !== 'expired').reduce((sum, w) => sum + w.amount, 0n)
  return (
    <Card
      title={t`Live from Platform`}
      layer="platform"
      source={combined ? [...stamps, combined] : stamps}
      id="platform-live"
      subtitle={t`Read from Platform with proofs, checked in your browser`}
    >
      <div className="grid gap-5">
        <div data-epoch-comparison>
          <h4 className="rx-sm rx-dim flex flex-wrap items-center gap-2">
            {t`The last 12 epochs`}
            {verdict}
          </h4>
          {lines.length > 0 ? (
            <DataTable
              caption={t`Blocks and rewards of the last 12 finalized epochs, from Platform’s proofs`}
              columns={epochColumns}
              rows={lines}
              getRowId={(r) => String(r.epoch)}
              state="ready"
            />
          ) : finalized.isPending || current.isPending ? (
            <p className="rx-dim">{t`Loading the Platform SDK (once per visit)…`}</p>
          ) : finalized.isError || current.isError ? null : (
            <Empty kind="none-yet" title={t`No finalized epochs came back to compare.`} />
          )}
        </div>
        <div data-withdrawals ref={withdrawalsRef} tabIndex={-1}>
          <h4 className="rx-sm rx-dim">{t`Withdrawals`}</h4>
          {withdrawals.isError ? (
            <p className="rx-dim">{t`Couldn’t list withdrawals: ${message(withdrawals.error)}`}</p>
          ) : withdrawals.isPending ? (
            <p className="rx-dim">…</p>
          ) : docs.length === 0 ? (
            <p className="rx-dim">{t`None yet: everything it earned is still claimable.`}</p>
          ) : (
            <>
              <p className="rx-dim rx-sm">
                {t`${plural(docs.length, { one: '# withdrawal', other: '# withdrawals' })}${docs.length >= 100 ? '+' : ''}, `}
                <Amount value={done} kind="credits" /> {t`in total (not counting expired ones).`}
              </p>
              <DataTable
                caption={t`Withdrawals from this evonode’s identity`}
                columns={withdrawalColumns}
                rows={docs.slice(0, allWithdrawals ? 50 : WITHDRAWALS_SHOWN)}
                getRowId={(w) => w.id}
                state="ready"
              />
              {docs.length > WITHDRAWALS_SHOWN && !allWithdrawals ? (
                <button
                  type="button"
                  className="dh-btn dh-btn--sm mt-2"
                  data-withdrawals-all
                  onClick={() => {
                    setAllWithdrawals(true)
                    withdrawalsRef.current?.focus()
                  }}
                >
                  {t`Show ${formatInt(Math.min(docs.length, 50))} withdrawals`}
                </button>
              ) : null}
            </>
          )}
        </div>
        <KeyValue items={items} />
      </div>
    </Card>
  )
}
