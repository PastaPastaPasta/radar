import type { EChartsOption } from 'echarts'
import { rangeBounds, type PeRange } from '@/data/pe/params'
import { formatDate, formatInt, formatNumber } from '@/lib/format'

export interface Series {
  name: string
  values: number[]
}

const DAY = 86_400_000

/**
 * How a range names its buckets: the hour within a day, date and hour over a few days, the date for buckets of a day or
 * more, with the year once the range is longer than two months. `utc` names them in UTC whatever the reader prefers,
 * for a range drawn from UTC days.
 */
export function bucketLabeller(
  range: PeRange,
  now: number = Date.now(),
  utc?: boolean,
): (ms: number) => string {
  const b = rangeBounds(range, now)
  const span = b ? b.end - b.start : DAY
  const step = b ? span / b.buckets : DAY
  const zone = utc ? { utc: true, zone: false } : { zone: false }
  if (step < DAY) {
    return span <= DAY
      ? (ms) => formatDate(ms, { ...zone, date: false })
      : (ms) => formatDate(ms, { ...zone, year: false })
  }
  const year = span > 62 * DAY
  return (ms) => formatDate(ms, { ...zone, time: false, year })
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
