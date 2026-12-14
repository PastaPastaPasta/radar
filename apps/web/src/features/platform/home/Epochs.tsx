import { useLingui } from '@lingui/react/macro'
import { useQueries, useQuery } from '@tanstack/react-query'
import type { ColumnDef } from '@tanstack/react-table'
import { useMemo, type CSSProperties } from 'react'
import { earlyAnswers } from '@/data/early'
import { stampOf, type Sourced } from '@/data/envelope'
import { useDecentralizedOnly } from '@/data/health'
import { peQueries } from '@/data/pe/queries'
import type { PeEpochDetail } from '@/data/pe/schemas'
import { radarQueries } from '@/data/radar/queries'
import type { EpochDto } from '@/data/sdk/methods'
import { platformTipQuery, sdkQueries } from '@/data/sdk/queries'
import { Entity, PageLink, useNetwork } from '@/features/entity'
import { formatInt } from '@/lib/format'
import { isDevnet } from '@/lib/network'
import { Amount, Card, DataTable, Time, queryView, stampsOf } from '@/ui'

const RECENT = 4
const CELL_SKEL: CSSProperties = {
  display: 'inline-block',
  width: '3.5rem',
  verticalAlign: 'middle',
}

interface Row {
  epoch: EpochDto
  /** Blocks in the epoch: the next epoch's first block less its own; the current epoch counts up to the tip. */
  blocks: number | undefined
  detail: PeEpochDetail | undefined
  detailPending: boolean
  detailError: boolean
  onRetryDetail: () => void
}

/** PE-03: the current epoch and the three before it. Starts and block counts are proof-checked; totals are the index's. */
export function RecentEpochs({ active }: { active: boolean }) {
  const { t } = useLingui()
  const net = useNetwork()
  const off = useDecentralizedOnly()
  const indexed = !off && !isDevnet(net)
  const early = earlyAnswers() && indexed
  const tip = useQuery({ ...platformTipQuery(net), enabled: active })
  const radar = useQuery({ ...radarQueries.platform(net), enabled: early })
  const current = tip.data?.data.epoch.number ?? (early ? radar.data?.data.now.epoch : undefined)
  const height = tip.data?.data.height ?? (early ? radar.data?.data.now.height : undefined)
  const first = current === undefined ? undefined : Math.max(0, current - (RECENT - 1))
  const infos = useQuery({
    ...sdkQueries['epoch.epochsInfo'](net, { startEpoch: first ?? 0, count: RECENT }),
    enabled: active && first !== undefined,
  })
  // Reuse the prefetched `/epoch` answer for the current epoch instead of fetching `/epoch/<current>` a second time.
  const currentDetail = useQuery({
    ...peQueries.epoch(net),
    enabled: indexed && first !== undefined,
  })
  const currentMismatch =
    current !== undefined &&
    currentDetail.data !== undefined &&
    currentDetail.data.data.epoch.number !== current
  const currentExact = useQuery({
    ...peQueries.epoch(net, current ?? 0, false),
    enabled: active && indexed && currentMismatch,
  })
  const pastIndexes = useMemo(
    () =>
      current === undefined || first === undefined
        ? []
        : Array.from({ length: current - first }, (_, i) => first + i),
    [current, first],
  )
  const pastDetails = useQueries({
    queries: pastIndexes.map((n) => ({
      ...peQueries.epoch(net, n, true),
      enabled: active && indexed,
    })),
  })
  const earlyInfos = useMemo<
    Sourced<{ list: EpochDto[]; blocks: Map<number, number> }> | undefined
  >(() => {
    if (!early || infos.data || !radar.data || current === undefined || first === undefined) {
      return undefined
    }
    const doc = radar.data.data
    const blocks = new Map<number, number>()
    const byIndex = new Map<number, EpochDto>()
    byIndex.set(doc.now.epoch, {
      index: doc.now.epoch,
      firstCoreBlockHeight: doc.now.core_height,
      firstBlockHeight: doc.now.first_height,
      firstBlockTimeMs: doc.now.start,
      feeMultiplierPermille: 1000,
      protocolVersion: doc.now.protocol_version,
    })
    blocks.set(doc.now.epoch, doc.now.blocks)
    for (const e of doc.epochs) {
      if (e.epoch < first || e.epoch > current) continue
      byIndex.set(e.epoch, {
        index: e.epoch,
        firstCoreBlockHeight: 0,
        firstBlockHeight: e.first_height,
        firstBlockTimeMs: e.start,
        feeMultiplierPermille: 1000,
        protocolVersion: e.protocol_version,
      })
      blocks.set(e.epoch, e.blocks)
    }
    const list = [...byIndex.values()].sort((a, b) => a.index - b.index)
    if (list.length === 0) return undefined
    return {
      ...stampOf(radar.data),
      fallback: infos.isError || tip.isError ? 'sdk-down' : 'sdk-cold',
      data: { list, blocks },
    }
  }, [early, infos.data, infos.isError, tip.isError, radar.data, current, first])
  const detailQueries = useMemo(() => {
    const byEpoch = new Map<number, typeof currentDetail>()
    if (current !== undefined) {
      byEpoch.set(current, currentMismatch ? currentExact : currentDetail)
    }
    pastIndexes.forEach((n, i) => {
      const q = pastDetails[i]
      if (q) byEpoch.set(n, q)
    })
    return byEpoch
  }, [current, currentMismatch, currentExact, currentDetail, pastIndexes, pastDetails])
  const rows = useMemo<Row[]>(() => {
    const list = infos.data
      ? [...infos.data.data].sort((a, b) => a.index - b.index)
      : (earlyInfos?.data.list ?? [])
    return list
      .map((epoch, i): Row => {
        const next = list[i + 1]
        const q = detailQueries.get(epoch.index)
        const detail = q?.data?.data.epoch.number === epoch.index ? q.data.data : undefined
        const detailError = indexed && detail === undefined && q?.isError === true
        const detailPending = indexed && detail === undefined && !detailError
        return {
          epoch,
          blocks: infos.data
            ? next
              ? next.firstBlockHeight - epoch.firstBlockHeight
              : height === undefined
                ? undefined
                : height - epoch.firstBlockHeight + 1
            : earlyInfos?.data.blocks.get(epoch.index),
          detail,
          detailPending,
          detailError,
          onRetryDetail: () => {
            void q?.refetch()
          },
        }
      })
      .reverse()
  }, [infos.data, earlyInfos, detailQueries, height, indexed])
  const columns = useMemo<ColumnDef<Row>[]>(
    () => [
      {
        id: 'epoch',
        header: t`Epoch`,
        cell: ({ row }) => <Entity kind="epoch" id={String(row.original.epoch.index)} />,
        meta: { phone: 'title' },
      },
      {
        id: 'started',
        header: t`Started`,
        cell: ({ row }) => <Time ms={row.original.epoch.firstBlockTimeMs} mode="absolute" />,
        meta: { phone: 'primary' },
      },
      {
        id: 'blocks',
        header: t`Blocks`,
        accessorFn: (r) => (r.blocks === undefined ? '—' : formatInt(r.blocks)),
        meta: { numeric: true, phone: 'secondary', phoneUnit: t`blocks` },
      },
      {
        id: 'protocol',
        header: t`Protocol`,
        accessorFn: (r) => `v${r.epoch.protocolVersion}`,
        meta: { numeric: true, phone: 'hidden' },
      },
      ...(indexed
        ? ([
            {
              id: 'transitions',
              header: t`Transitions`,
              cell: ({ row }) => {
                const r = row.original
                if (r.detail?.totalTxCount != null) return formatInt(r.detail.totalTxCount)
                if (r.detailError) {
                  return (
                    <button
                      type="button"
                      className="dh-btn dh-btn--sm rx-cellbtn"
                      onClick={r.onRetryDetail}
                      data-epoch-retry
                    >
                      {t`Retry`}
                    </button>
                  )
                }
                if (r.detailPending) {
                  return (
                    <span
                      className="rx-skel"
                      style={CELL_SKEL}
                      aria-label={t`Loading`}
                      data-epoch-loading
                    />
                  )
                }
                return '—'
              },
              meta: {
                numeric: true,
                phone: 'secondary',
                phoneUnit: (r) => (r.detail?.totalTxCount != null ? t`transitions` : undefined),
              },
            },
            {
              id: 'fees',
              header: t`Fees`,
              cell: ({ row }) => {
                const r = row.original
                if (r.detail?.totalCollectedFees != null) {
                  return <Amount value={r.detail.totalCollectedFees} kind="credits" compact />
                }
                if (r.detailError) {
                  return (
                    <button
                      type="button"
                      className="dh-btn dh-btn--sm rx-cellbtn"
                      onClick={r.onRetryDetail}
                      data-epoch-retry
                    >
                      {t`Retry`}
                    </button>
                  )
                }
                if (r.detailPending) {
                  return (
                    <span
                      className="rx-skel"
                      style={CELL_SKEL}
                      aria-label={t`Loading`}
                      data-epoch-loading
                    />
                  )
                }
                return '—'
              },
              meta: { numeric: true, phone: 'hidden' },
            },
          ] satisfies ColumnDef<Row>[])
        : []),
    ],
    [t, indexed],
  )
  const view =
    earlyInfos && !infos.data
      ? {
          state: 'ready' as const,
          error: undefined,
          onRetry: () => {
            void infos.refetch()
          },
        }
      : queryView(infos, tip)
  return (
    <Card
      id="recent-epochs"
      layer="platform"
      title={t`Recent epochs`}
      subtitle={
        indexed
          ? t`Start times and block counts are proof-checked; transitions and fees come from Platform Explorer.`
          : t`Start times and block counts are proof-checked.`
      }
      source={stampsOf(infos.data ?? earlyInfos, ...[...detailQueries.values()].map((d) => d.data))}
      actions={
        <PageLink to="/epochs" className="rx-go">
          {t`All epochs`}
        </PageLink>
      }
    >
      <DataTable
        caption={t`The current epoch and the three before it`}
        columns={columns}
        rows={rows}
        getRowId={(r) => String(r.epoch.index)}
        {...view}
        rowLink={(r) => ({ to: '/epoch/$n', params: { n: String(r.epoch.index) } })}
      />
    </Card>
  )
}
