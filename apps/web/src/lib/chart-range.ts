import { z } from 'zod'
import { zDefault, zIsoDate, zOpt } from './search-schemas'

/** The spans a Platform chart offers: from a day to the whole chain, then days of the reader's own choosing. */
export const CHART_RANGES = ['24h', '3d', '1w', '1m', '3m', '6m', '1y', 'all', 'custom'] as const
export type ChartRange = (typeof CHART_RANGES)[number]

export interface ChartRangeSearch {
  range: ChartRange
  /** The first and last day of a custom range, `2026-10-31`, both included. */
  from?: string | undefined
  to?: string | undefined
}

/** The `range`, `from` and `to` search fields, a bad value of each dropped; pair with `settleChartRange`. */
export const chartRangeFields = (fallback: ChartRange) => ({
  range: zDefault(z.enum(CHART_RANGES), fallback),
  from: zOpt(zIsoDate),
  to: zOpt(zIsoDate),
})

/**
 * A custom range needs both days, in order; without them the address falls back to `fallback`. The days mean nothing
 * to the other ranges, so they are dropped there.
 */
export const settleChartRange =
  (fallback: ChartRange) =>
  <T extends ChartRangeSearch>(s: T): T => {
    if (s.range === 'custom' && s.from !== undefined && s.to !== undefined && s.from <= s.to)
      return s
    const range = s.range === 'custom' ? fallback : s.range
    return { ...s, range, from: undefined, to: undefined }
  }

/** The ranges that are a fixed length back from now. */
export type FixedChartRange = Exclude<ChartRange, 'all' | 'custom'>
export const isFixedRange = (r: ChartRange): r is FixedChartRange => r !== 'all' && r !== 'custom'

const DAY = 86_400_000

/** A custom range's days as instants, in UTC like the lists' date filters: the start of `from` to the end of `to`. */
export const daySpan = (from: string, to: string): { from: number; to: number } => ({
  from: Date.parse(`${from}T00:00:00Z`),
  to: Date.parse(`${to}T00:00:00Z`) + DAY,
})
