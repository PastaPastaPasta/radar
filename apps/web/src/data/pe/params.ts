export type PeParamValue = string | number | boolean | readonly string[] | undefined

/** Paging, ordering and filters for a list endpoint, sent as query parameters under PE's own names. */
export type PeQuery = Readonly<Record<string, PeParamValue>>

/** PE timeframe names such as `1h`, `24h`, `3d`, `1w`, `1m`, `30d`. */
export type PeTimeframe = string

export const DEFAULT_PAGE_LIMIT = 25

const HOUR = 3_600_000
const DAY = 24 * HOUR
const WEEK = 7 * DAY

/** How far back each named range reaches and how many buckets it is cut into. */
const RANGE_SPECS: Readonly<Record<string, { span: number; buckets: number }>> = {
  '1h': { span: HOUR, buckets: 12 },
  '24h': { span: DAY, buckets: 24 },
  '3d': { span: 3 * DAY, buckets: 12 },
  '1w': { span: 7 * DAY, buckets: 7 },
  '1m': { span: 30 * DAY, buckets: 30 },
  '30d': { span: 30 * DAY, buckets: 30 },
  '3m': { span: 91 * DAY, buckets: 13 },
  '6m': { span: 182 * DAY, buckets: 26 },
  '1y': { span: 52 * WEEK, buckets: 52 },
}

/** A window between two instants in ms; without `to` it runs to now. */
export interface PeSpan {
  from: number
  to?: number | undefined
}

/** A named timeframe, or a window of its own. */
export type PeRange = PeTimeframe | PeSpan

/** The bucket a span is cut into: hours up to two days, then quarter days, days, weeks and 30-day months. */
const STEPS: readonly (readonly [upTo: number, step: number])[] = [
  [2 * DAY, HOUR],
  [7 * DAY, 6 * HOUR],
  [60 * DAY, DAY],
  [420 * DAY, WEEK],
]
const MAX_BUCKETS = 60

/** How many buckets a span of `ms` is cut into, at most 60. */
export function spanBuckets(ms: number): number {
  const step = STEPS.find(([upTo]) => ms <= upTo)?.[1] ?? 30 * DAY
  return Math.min(MAX_BUCKETS, Math.max(1, Math.ceil(ms / step)))
}

const GRID = 5 * 60_000

/** Where a range starts and ends in ms and how many buckets it holds; undefined for a name it does not know. */
export function rangeBounds(
  range: PeRange,
  now: number = Date.now(),
): { start: number; end: number; buckets: number } | undefined {
  const grid = Math.floor(now / GRID) * GRID
  if (typeof range !== 'string') {
    const end = Math.min(range.to ?? grid, grid)
    const start = Math.min(range.from, end - GRID)
    const buckets = spanBuckets(end - start)
    const whole = buckets * 60_000
    return { start, end: start + Math.ceil((end - start) / whole) * whole, buckets }
  }
  const spec = RANGE_SPECS[range]
  return spec ? { start: grid - spec.span, end: grid, buckets: spec.buckets } : undefined
}

/** A range's window alone, for the reads that total it instead of cutting it into buckets. */
export function rangeWindow(range: PeRange, now: number = Date.now()): PeQuery {
  const b = rangeBounds(range, now)
  if (!b) return { timeframe: range as PeTimeframe }
  return {
    timestamp_start: new Date(b.start).toISOString(),
    timestamp_end: new Date(b.end).toISOString(),
  }
}

/**
 * PE ignores `timeframe` on its history and stats reads (every name answers with the last hour in 5-minute
 * buckets); it honours a time window and a bucket count. The window ends on a 5-minute grid, so the shield and
 * unshield reads, made a moment apart, cut identical buckets. A span ending after now is cut at now, since PE
 * answers for the future too; its end then moves on to a whole minute per bucket, as PE leaves the last bucket out
 * of a window its buckets do not divide into whole seconds.
 */
export function rangeQuery(range: PeRange, now: number = Date.now(), intervals?: number): PeQuery {
  const b = rangeBounds(range, now)
  if (!b) return { timeframe: range as PeTimeframe }
  return { ...rangeWindow(range, now), intervalsCount: intervals ?? b.buckets }
}

/** Key for `/contestedResource/:value`: the resource's index values as base64 JSON. */
export function contestedResourceKey(values: readonly string[]): string {
  const bytes = new TextEncoder().encode(JSON.stringify(values))
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin)
}
