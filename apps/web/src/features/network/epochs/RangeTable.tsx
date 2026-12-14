import { useLingui } from '@lingui/react/macro'
import { useQueries, useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import type { ColumnDef } from '@tanstack/react-table'
import { useMemo, useState, type CSSProperties, type FormEvent } from 'react'
import { useDecentralizedOnly } from '@/data/health'
import { peQueries } from '@/data/pe/queries'
import type { PeEpochDetail } from '@/data/pe/schemas'
import type { EpochDto } from '@/data/sdk/methods'
import { sdkQueries } from '@/data/sdk/queries'
import { Entity, useNetwork } from '@/features/entity'
import { formatInt } from '@/lib/format'
import { isDevnet } from '@/lib/network'
import {
  Amount,
  Card,
  DataTable,
  firstReadPending,
  Time,
  queryView,
  stampsOf,
  useAfterIdle,
} from '@/ui'
import { formatMultiplier } from './CurrentEpoch'
import { epochLengthMs } from '@/lib/epoch-length'

/** Drive answers at most this many epochs per call. */
export const EPOCH_REQUEST_CAP = 100
/** How many epochs the table shows when no range is asked for. */
export const DEFAULT_COUNT = 20
const NONE = {} as const

/**
 * The epochs a range shows, newest first, and the request for each chunk of them. A request also asks for the epoch
 * after its newest one, so that epoch's end (the next one's start) is known: a chunk shows at most 99 epochs.
 */
export function epochChunks(from: number, to: number): { first: number; shown: number }[] {
  const chunk = EPOCH_REQUEST_CAP - 1
  const out: { first: number; shown: number }[] = []
  for (let hi = to; hi >= from; hi -= chunk) {
    const first = Math.max(from, hi - chunk + 1)
    out.push({ first, shown: hi - first + 1 })
  }
  return out
}

/** The range a search asks for, held to the epochs that exist: an absent end is the current epoch or twenty back. */
export function resolveRange(
  current: number,
  from: number | undefined,
  to: number | undefined,
): { from: number; to: number; custom: boolean; clamped: boolean } {
  const hi = Math.min(current, to ?? current)
  const lo = Math.min(from ?? Math.max(0, hi - DEFAULT_COUNT + 1), current)
  const a = Math.min(lo, hi)
  const clamped = (to !== undefined && to > current) || (from !== undefined && from > current)
  return { from: a, to: Math.max(lo, hi), custom: from !== undefined || to !== undefined, clamped }
}

const CELL_SKEL: CSSProperties = {
  display: 'inline-block',
  width: '3.5rem',
  verticalAlign: 'middle',
}

interface Row {
  epoch: EpochDto
  /** The next epoch's first block time; absent for the current epoch. */
  endsAt: number | undefined
  blocks: number | undefined
  detail: PeEpochDetail | undefined
  detailPending: boolean
  detailError: boolean
  onRetryDetail: () => void
}

/** NX-52: start, end and fee multiplier of a range of epochs, the latest twenty unless a range is asked for. */
export function RangeTable({ from, to }: { from?: number | undefined; to?: number | undefined }) {
  const { t } = useLingui()
  const net = useNetwork()
  const navigate = useNavigate()
  const ready = useAfterIdle()
  const [loaded, setLoaded] = useState(1)
  const tip = useQuery({ ...sdkQueries['epoch.current'](net, NONE), enabled: ready })
  const current = tip.data?.data.index
  const range = current === undefined ? undefined : resolveRange(current, from, to)
  const chunks = useMemo(() => (range ? epochChunks(range.from, range.to) : []), [range])
  const shownChunks = chunks.slice(0, loaded)
  const infos = useQueries({
    queries: shownChunks.map((c) => ({
      ...sdkQueries['epoch.epochsInfo'](net, {
        startEpoch: c.first,
        count: Math.min(EPOCH_REQUEST_CAP, c.shown + 1),
      }),
      enabled: ready,
    })),
  })
  const off = useDecentralizedOnly()
  const indexed = !off && !isDevnet(net)
  const shownIndexes = useMemo(() => {
    if (!range) return []
    const out: number[] = []
    // Newest first, as the rows are shown: Platform Explorer is asked for a few at a time, in this order.
    for (const c of shownChunks) for (let n = c.first + c.shown - 1; n >= c.first; n--) out.push(n)
    return out
  }, [range, shownChunks])
  const details = useQueries({
    queries: shownIndexes.map((n) => ({
      ...peQueries.epoch(net, n, current !== undefined && n < current),
      enabled: ready && indexed,
    })),
  })
  const rows = useMemo<Row[]>(() => {
    if (!range) return []
    const queryOf = new Map<number, (typeof details)[number]>()
    shownIndexes.forEach((n, i) => {
      const q = details[i]
      if (q) queryOf.set(n, q)
    })
    const byIndex = new Map<number, EpochDto>()
    for (const q of infos) for (const e of q.data?.data ?? []) byIndex.set(e.index, e)
    const out: Row[] = []
    for (let n = range.to; n >= range.from; n--) {
      const epoch = byIndex.get(n)
      if (!epoch) continue
      const next = byIndex.get(n + 1)
      const q = queryOf.get(n)
      const detail = q?.data?.data.epoch.number === n ? q.data.data : undefined
      const detailError = indexed && detail === undefined && q?.isError === true
      const detailPending = indexed && detail === undefined && !detailError
      out.push({
        epoch,
        endsAt: next?.firstBlockTimeMs,
        blocks: next ? next.firstBlockHeight - epoch.firstBlockHeight : undefined,
        detail,
        detailPending,
        detailError,
        onRetryDetail: () => {
          void q?.refetch()
        },
      })
    }
    return out
  }, [infos, details, shownIndexes, range, indexed])
  const length = epochLengthMs(net)
  const columns = useMemo<ColumnDef<Row>[]>(
    () => [
      {
        id: 'epoch',
        header: t`Epoch`,
        cell: ({ row }) => <Entity kind="epoch" id={String(row.original.epoch.index)} />,
        meta: { phone: 'title' },
      },
      {
        id: 'start',
        header: t`Start`,
        cell: ({ row }) => <Time ms={row.original.epoch.firstBlockTimeMs} mode="absolute" />,
        meta: { phone: 'primary' },
      },
      {
        id: 'end',
        header: t`End`,
        cell: ({ row }) =>
          row.original.endsAt !== undefined ? (
            <Time ms={row.original.endsAt} mode="absolute" />
          ) : length !== undefined ? (
            <span>
              <Time ms={row.original.epoch.firstBlockTimeMs + length} mode="absolute" />{' '}
              <span className="rx-dim">{t`(estimated)`}</span>
            </span>
          ) : (
            '—'
          ),
        meta: { phone: 'secondary' },
      },
      {
        id: 'blocks',
        header: t`Blocks`,
        accessorFn: (r) => (r.blocks === undefined ? '—' : formatInt(r.blocks)),
        meta: { numeric: true, phone: 'hidden' },
      },
      {
        id: 'multiplier',
        header: t`Fee multiplier`,
        accessorFn: (r) => formatMultiplier(r.epoch.feeMultiplierPermille),
        meta: { numeric: true, phone: 'secondary' },
      },
      {
        id: 'transitions',
        header: t`Transitions`,
        cell: ({ row }) => {
          const r = row.original
          if (r.detail?.totalTxCount != null) {
            return r.endsAt === undefined ? (
              <span>
                {formatInt(r.detail.totalTxCount)} <span className="rx-dim">{t`(so far)`}</span>
              </span>
            ) : (
              formatInt(r.detail.totalTxCount)
            )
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
    ],
    [t, length],
  )
  const pending = infos.some((q) => q.data === undefined && !q.isError)
  const failed = infos.find((q) => q.isError && q.data === undefined)
  // A chunk loaded by scrolling holds the next one back until its Explorer reads are in too, so one chunk of reads runs
  // at a time; the first chunk's are not a load the reader asked for, so they never show as one.
  const reading = pending || (loaded > 1 && firstReadPending([...infos, ...details]))
  const moreChunks = loaded < chunks.length
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const num = (name: string): number | undefined => {
      const value = data.get(name)
      const raw = typeof value === 'string' ? value.trim() : ''
      return /^\d+$/.test(raw) ? Number(raw) : undefined
    }
    setLoaded(1)
    void navigate({
      to: '/epochs',
      search: ((prev: Record<string, unknown>) => ({
        ...prev,
        from: num('from'),
        to: num('to'),
      })) as never,
    })
  }
  return (
    <Card
      level="section"
      id="range"
      layer="platform"
      title={t`Epochs`}
      subtitle={
        range
          ? range.clamped
            ? t`Epochs ${formatInt(range.from)} to ${formatInt(range.to)}; the latest epoch is ${formatInt(range.to)}, so the range stops there.`
            : range.custom
              ? t`Epochs ${formatInt(range.from)} to ${formatInt(range.to)}.`
              : t`The latest ${formatInt(DEFAULT_COUNT)} epochs.`
          : undefined
      }
      source={stampsOf(...infos.map((q) => q.data), ...details.map((q) => q.data))}
      actions={
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={submit}
          aria-label={t`Choose a range of epochs`}
        >
          <label className="grid gap-1 text-sm">
            <span>{t`From epoch`}</span>
            <input
              className="dh-input dh-input--sm"
              name="from"
              inputMode="numeric"
              pattern="[0-9]*"
              defaultValue={from ?? ''}
              key={`from-${from ?? ''}`}
              size={7}
            />
          </label>
          <label className="grid gap-1 text-sm">
            <span>{t`To epoch`}</span>
            <input
              className="dh-input dh-input--sm"
              name="to"
              inputMode="numeric"
              pattern="[0-9]*"
              defaultValue={to ?? ''}
              key={`to-${to ?? ''}`}
              size={7}
            />
          </label>
          <button type="submit" className="dh-btn dh-btn--sm">
            {t`Show`}
          </button>
          {from !== undefined || to !== undefined ? (
            <button
              type="button"
              className="dh-btn dh-btn--sm"
              onClick={() => {
                setLoaded(1)
                void navigate({
                  to: '/epochs',
                  search: ((prev: Record<string, unknown>) => ({
                    ...prev,
                    from: undefined,
                    to: undefined,
                  })) as never,
                })
              }}
            >
              {t`Latest ${formatInt(DEFAULT_COUNT)}`}
            </button>
          ) : null}
        </form>
      }
    >
      <DataTable
        caption={t`Epochs with their start, end, fee multiplier, transitions and fees`}
        columns={columns}
        rows={rows}
        getRowId={(r) => String(r.epoch.index)}
        {...(rows.length === 0 && failed
          ? { ...queryView(failed) }
          : { state: pending && rows.length === 0 ? ('loading' as const) : ('ready' as const) })}
        rowLink={(r) => ({ to: '/epoch/$n', params: { n: String(r.epoch.index) } })}
        empty={t`No epochs in this range.`}
        paging={
          moreChunks
            ? {
                kind: 'infinite',
                hasNext: true,
                fetching: reading,
                failed: failed !== undefined,
                fetchNext: () => {
                  if (failed) void failed.refetch()
                  else setLoaded((n) => n + 1)
                },
              }
            : undefined
        }
      />
    </Card>
  )
}
