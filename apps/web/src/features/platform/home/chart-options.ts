import type { EChartsOption } from 'echarts'
import { rangeBounds, type PeRange } from '@/data/pe/params'
import { formatDate, formatInt, formatNumber } from '@/lib/format'

export interface Series {
  name: string
  values: number[]
}

const DAY = 86_400_000

/** How a range names its buckets: the hour, date and hour, date, or date with the year. */
export type LabelStyle = 'hour' | 'datetime' | 'day' | 'year'

/**
 * The style for a range, from the length of its buckets alone: the hour within a day, date and hour over a few days,
 * the date for buckets of a day or more, with the year once the range is longer than two months.
 */
export function labelStyle(range: PeRange, now: number = Date.now()): LabelStyle {
  const b = rangeBounds(range, now)
  if (!b) return 'day'
  const span = b.end - b.start
  if (span / b.buckets < DAY) return span <= DAY ? 'hour' : 'datetime'
  return span > 62 * DAY ? 'year' : 'day'
}

/** Names a bucket by its start; `utc` names it in UTC whatever the reader prefers, for a range drawn from UTC days. */
export function bucketLabeller(style: LabelStyle, utc?: boolean): (ms: number) => string {
  const zone = utc ? { utc: true, zone: false } : { zone: false }
  switch (style) {
    case 'hour':
      return (ms) => formatDate(ms, { ...zone, date: false })
    case 'datetime':
      return (ms) => formatDate(ms, { ...zone, year: false })
    case 'day':
      return (ms) => formatDate(ms, { ...zone, time: false, year: false })
    case 'year':
      return (ms) => formatDate(ms, { ...zone, time: false })
  }
}

const compact = (v: number): string =>
  formatNumber(v, { notation: 'compact', maximumFractionDigits: 1 })

/** Buckets over time: a line for a running total, bars for a count per bucket. */
export function timeOption(
  times: readonly number[],
  label: (ms: number) => string,
  series: readonly Series[],
  shape: 'line' | 'bar',
  format: (v: number) => string = (v) => formatInt(Math.round(v)),
): EChartsOption {
  return {
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: shape === 'bar' ? 'shadow' : 'line' },
      valueFormatter: (v) => format(Number(v)),
    },
    grid: { left: 8, right: 12, top: 16, bottom: 28, containLabel: true },
    xAxis: {
      type: 'category',
      boundaryGap: shape === 'bar',
      data: times.map(label),
    },
    yAxis: {
      type: 'value',
      scale: shape === 'line',
      axisLabel: { formatter: (v: number) => compact(v) },
    },
    series: series.map((s) =>
      shape === 'bar'
        ? {
            type: 'bar',
            name: s.name,
            stack: series.length > 1 ? 'total' : undefined,
            data: s.values,
          }
        : { type: 'line', name: s.name, areaStyle: {}, data: s.values },
    ),
  }
}

/** One horizontal bar per category, the largest first. */
export function barsOption(labels: readonly string[], values: readonly number[]): EChartsOption {
  return {
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      valueFormatter: (v) => formatInt(Number(v)),
    },
    grid: { left: 8, right: 16, top: 8, bottom: 8, containLabel: true },
    xAxis: { type: 'value', axisLabel: { formatter: (v: number) => compact(v) } },
    yAxis: { type: 'category', inverse: true, data: [...labels] },
    series: [{ type: 'bar', data: [...values] }],
  }
}
