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

/** The length of one bucket of a span of `ms`: a whole hour, quarter day, day, week or month, or whole days past 60 months. */
export function spanStep(ms: number): number {
  const step = STEPS.find(([upTo]) => ms <= upTo)?.[1] ?? 30 * DAY
  return ms / step <= MAX_BUCKETS ? step : Math.ceil(ms / MAX_BUCKETS / DAY) * DAY
}

const GRID = 5 * 60_000

/**
 * Where a range starts and ends in ms and how many buckets it holds; undefined for a name it does not know. A span is
 * cut into whole buckets from its start, a day's or longer starting at midnight UTC; the last bucket runs on past
 * now (or past the span's end), so today has a bucket of its own and every bucket is the same whole length.
 */
export function rangeBounds(
  range: PeRange,
  now: number = Date.now(),
): { start: number; end: number; buckets: number } | undefined {
  const grid = Math.floor(now / GRID) * GRID
  if (typeof range !== 'string') {
    const step = spanStep(Math.max((range.to ?? grid) - range.from, GRID))
    const start = step >= DAY ? Math.floor(range.from / DAY) * DAY : range.from
    const end = Math.min(range.to ?? grid, grid)
    const buckets = Math.max(1, Math.ceil((end - start) / step))
    return { start, end: start + buckets * step, buckets }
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
 * unshield reads, made a moment apart, cut identical buckets. Every bucket is a whole number of minutes long: PE
 * leaves the last bucket out of a window its buckets do not divide into whole seconds.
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
