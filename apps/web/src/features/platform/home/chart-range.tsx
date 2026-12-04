import { select } from '@lingui/core/macro'
import { useLingui } from '@lingui/react/macro'
import { skipToken, useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useRef } from 'react'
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
import { bucketLabeller, labelStyle } from './chart-options'

export interface ChartWindow {
  /** What the reads ask PE for; undefined until the first block's time is known, or for days still to come. */
  span: PeRange | undefined
  /** The days chosen all lie ahead, so there is nothing to draw yet. */
  ahead: boolean
  /** The charts' names and captions, each one whole sentence for this range. */
  words: ChartWords
  label: (ms: number) => string
  /** The first block's time could not be read, so an "all time" chart cannot start. */
  failed?: { error: unknown; retry: () => void } | undefined
}

export interface ChartWords {
  transitions: string
  identities: string
  types: string
  amounts: string
  inDash: string
}

/** A read that cannot run until its window is known: even a retry asks PE nothing. */
export const untilKnown = <T extends object>(options: T, known: boolean): T =>
  known ? options : { ...options, queryFn: skipToken }

/** A date being typed is whole after each digit of its year; the chart waits for the typing to pause. */
const SETTLE_MS = 600

const isoDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10)

/** The window a chart range stands for, with its wording and the name of each bucket. */
export function useChartWindow(
  { range, from, to }: ChartRangeSearch,
  active: boolean,
): ChartWindow {
  const now = useNow()
  const net = useNetwork()
  const genesis = useQuery({ ...peQueries.genesisTime(net), enabled: active && range === 'all' })
  const first = genesis.data?.data
  const fixed = isFixedRange(range)
  const days = !fixed && range === 'custom' && from !== undefined && to !== undefined
  const span = useMemo((): PeRange | undefined => {
    if (fixed) return range
    if (days) return daySpan(from, to)
    return first === undefined ? undefined : { from: first }
  }, [fixed, days, range, from, to, first])
  const style = labelStyle(span ?? '1y', now)
  const label = useMemo(() => bucketLabeller(style, !fixed), [style, fixed])
  const wording = useChartWords(
    fixed ? { kind: 'last', range } : days ? { kind: 'days', from, to } : { kind: 'all' },
  )
  if (days && span !== undefined && typeof span !== 'string') {
    const ahead = span.from >= now
    return { span: ahead ? undefined : span, ahead, words: wording, label }
  }
  if (!fixed) {
    return {
      span,
      ahead: false,
      words: wording,
      label,
      failed:
        genesis.isError && span === undefined
          ? { error: genesis.error, retry: () => void genesis.refetch() }
          : undefined,
    }
  }
  return { span, ahead: false, words: wording, label }
}

type Wording =
  { kind: 'last'; range: string } | { kind: 'all' } | { kind: 'days'; from: string; to: string }

/** Every caption as one whole message per kind of range, the named ones told apart inside it. */
function useChartWords(w: Wording): ChartWords {
  const { t } = useLingui()
  if (w.kind === 'all') {
    return {
      transitions: t`Transitions per interval since the first block`,
      identities: t`Registered identities since the first block`,
      types: t`Transitions by type since the first block`,
      amounts: t`Shielded and unshielded amounts since the first block`,
      inDash: t`In DASH, since the first block.`,
    }
  }
  if (w.kind === 'days') {
    const day = (iso: string) =>
      formatDate(Date.parse(`${iso}T00:00:00Z`), { time: false, utc: true })
    const first = day(w.from)
    const last = day(w.to)
    return {
      transitions: t`Transitions per interval from ${first} to ${last} (UTC)`,
      identities: t`Registered identities from ${first} to ${last} (UTC)`,
      types: t`Transitions by type from ${first} to ${last} (UTC)`,
      amounts: t`Shielded and unshielded amounts from ${first} to ${last} (UTC)`,
      inDash: t`In DASH, from ${first} to ${last} (UTC).`,
    }
  }
  const r = w.range
  return {
    transitions: t`Transitions per interval ${select(r, {
      '24h': 'over the last 24 hours',
      '3d': 'over the last 3 days',
      '1w': 'over the last week',
      '1m': 'over the last 30 days',
      '3m': 'over the last 3 months',
      '6m': 'over the last 6 months',
      other: 'over the last year',
    })}`,
    identities: t`Registered identities ${select(r, {
      '24h': 'over the last 24 hours',
      '3d': 'over the last 3 days',
      '1w': 'over the last week',
      '1m': 'over the last 30 days',
      '3m': 'over the last 3 months',
      '6m': 'over the last 6 months',
      other: 'over the last year',
    })}`,
    types: t`Transitions by type ${select(r, {
      '24h': 'over the last 24 hours',
      '3d': 'over the last 3 days',
      '1w': 'over the last week',
      '1m': 'over the last 30 days',
      '3m': 'over the last 3 months',
      '6m': 'over the last 6 months',
      other: 'over the last year',
    })}`,
    amounts: t`Shielded and unshielded amounts ${select(r, {
      '24h': 'over the last 24 hours',
      '3d': 'over the last 3 days',
      '1w': 'over the last week',
      '1m': 'over the last 30 days',
      '3m': 'over the last 3 months',
      '6m': 'over the last 6 months',
      other: 'over the last year',
    })}`,
    inDash: t`In DASH, ${select(r, {
      '24h': 'over the last 24 hours',
      '3d': 'over the last 3 days',
      '1w': 'over the last week',
      '1m': 'over the last 30 days',
      '3m': 'over the last 3 months',
      '6m': 'over the last 6 months',
      other: 'over the last year',
    })}.`,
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
  chartWindow,
  fallback,
  onChange,
}: {
  value: ChartRangeSearch
  chartWindow: ChartWindow
  fallback: ChartRange
  onChange: (next: ChartRangeSearch) => void
}) {
  const { t } = useLingui()
  const names = useRangeNames()
  const typing = useRef<number>(undefined)
  useEffect(() => () => window.clearTimeout(typing.current), [])
  const startOf = (now: number): number | undefined => {
    if (isFixedRange(value.range)) return rangeBounds(value.range, now)?.start
    const span = chartWindow.span
    return span === undefined || typeof span === 'string' ? undefined : span.from
  }
  return (
    <div className="flex flex-wrap items-center gap-3" data-range-picker>
      <SegFilter
        label={t`Range`}
        value={value.range}
        options={CHART_RANGES.map((r) => ({ id: r, label: names[r] }))}
        onChange={(id) => {
          window.clearTimeout(typing.current)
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
              window.clearTimeout(typing.current)
              if (from === undefined && to === undefined) onChange({ range: fallback })
              else if (from !== undefined && to !== undefined)
                typing.current = window.setTimeout(() => {
                  onChange({ range: 'custom', from, to })
                }, SETTLE_MS)
            }}
          />
        </div>
      ) : null}
    </div>
  )
}
