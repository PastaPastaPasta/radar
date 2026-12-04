import { useLingui } from '@lingui/react/macro'
import { useQuery } from '@tanstack/react-query'
import { rangeBounds, type PeRange } from '@/data/pe/params'
import { peQueries } from '@/data/pe/queries'
import { useNetwork } from '@/features/entity'
import {
  CHART_RANGES,
  daySpan,
  isFixedRange,
  type ChartRange,
  type ChartRangeSearch,
} from '@/lib/chart-range'
import { formatDate } from '@/lib/format'
import { DateRangeFilter, SegFilter, useNow } from '@/ui'
import { bucketLabeller } from './chart-options'

export interface ChartWindow {
  /** What the reads ask PE for; undefined until the first block's time is known, or for days still to come. */
  span: PeRange | undefined
  /** The days chosen all lie ahead, so there is nothing to draw yet. */
  ahead: boolean
  /** How the range is said after "Transitions per interval," and the like. */
  phrase: string
  label: (ms: number) => string
  /** The first block's time could not be read, so an "all time" chart cannot start. */
  failed?: { error: unknown; retry: () => void } | undefined
}

const isoDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10)

/** The window a chart range stands for, with its wording and the name of each bucket. */
export function useChartWindow(
  { range, from, to }: ChartRangeSearch,
  active: boolean,
): ChartWindow {
  const { t } = useLingui()
  const now = useNow(false)
  const net = useNetwork()
  const names = useRangeNames()
  const genesis = useQuery({ ...peQueries.genesisTime(net), enabled: active && range === 'all' })
  if (range === 'custom' && from !== undefined && to !== undefined) {
    const days = daySpan(from, to)
    const ahead = days.from >= now
    const day = (ms: number) => formatDate(ms, { time: false, utc: true })
    return {
      span: ahead ? undefined : days,
      ahead,
      phrase: t`from ${day(days.from)} to ${day(days.to - 1)} (UTC)`,
      label: bucketLabeller(days, now, true),
    }
  }
  if (range === 'all' || range === 'custom') {
    const first = genesis.data?.data
    const span = first === undefined ? undefined : { from: first }
    return {
      span,
      ahead: false,
      phrase: t`since the first block`,
      label: bucketLabeller(span ?? '1y', now),
      failed:
        genesis.isError && span === undefined
          ? { error: genesis.error, retry: () => void genesis.refetch() }
          : undefined,
    }
  }
  return {
    span: range,
    ahead: false,
    phrase: t`over the last ${names[range]}`,
    label: bucketLabeller(range, now),
  }
}

function useRangeNames(): Record<ChartRange, string> {
  const { t } = useLingui()
  return {
    '24h': t`24 h`,
    '3d': t`3 d`,
    '1w': t`1 w`,
    '1m': t`1 m`,
    '3m': t`3 m`,
    '6m': t`6 m`,
    '1y': t`1 y`,
    all: t`All`,
    custom: t`Custom`,
  }
}

/**
 * The range buttons, and the two date boxes of a custom range. Choosing "Custom" starts from the days the chart
 * already shows, up to today.
 */
export function RangePicker({
  value,
  window,
  fallback,
  onChange,
}: {
  value: ChartRangeSearch
  window: ChartWindow
  fallback: ChartRange
  onChange: (next: ChartRangeSearch) => void
}) {
  const { t } = useLingui()
  const names = useRangeNames()
  const startOf = (now: number): number | undefined => {
    if (isFixedRange(value.range)) return rangeBounds(value.range, now)?.start
    const span = window.span
    return span === undefined || typeof span === 'string' ? undefined : span.from
  }
  return (
    <div className="flex flex-wrap items-center gap-3" data-range-picker>
      <SegFilter
        label={t`Range`}
        value={value.range}
        options={CHART_RANGES.map((r) => ({ id: r, label: names[r] }))}
        onChange={(id) => {
          const range = id as ChartRange
          if (range === value.range) return
          if (range !== 'custom') {
            onChange({ range })
            return
          }
          const now = Date.now()
          onChange({ range, from: isoDay(startOf(now) ?? now - 29 * 86_400_000), to: isoDay(now) })
        }}
      />
      {value.range === 'custom' ? (
        <div className="[&_input[type=date]]:w-[9.5rem]">
          <DateRangeFilter
            label={t`Dates (UTC)`}
            from={value.from}
            to={value.to}
            onChange={({ from, to }) => {
              if (from === undefined && to === undefined) onChange({ range: fallback })
              else if (from !== undefined && to !== undefined)
                onChange({ range: 'custom', from, to })
            }}
          />
        </div>
      ) : null}
    </div>
  )
}
