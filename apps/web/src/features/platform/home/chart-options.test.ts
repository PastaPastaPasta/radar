import { describe, expect, it } from 'vitest'
import { rangeBounds, type PeRange } from '@/data/pe/params'
import { CHART_RANGES, daySpan, isFixedRange } from '@/lib/chart-range'
import { barsOption, bucketLabeller as styled, labelStyle, timeOption } from './chart-options'

const bucketLabeller = (range: PeRange, now: number, utc?: boolean) =>
  styled(labelStyle(range, now), utc)

const NOW = Date.UTC(2026, 10, 14, 22, 33)
const GENESIS = Date.parse('2024-08-27T21:52:12.000Z')

const spanOf = (range: (typeof CHART_RANGES)[number]): PeRange =>
  isFixedRange(range)
    ? range
    : range === 'all'
      ? { from: GENESIS }
      : daySpan('2026-10-01', '2026-10-20')

function bucketStarts(range: PeRange): number[] {
  const b = rangeBounds(range, NOW)!
  const step = (b.end - b.start) / b.buckets
  return Array.from({ length: b.buckets }, (_, i) => b.start + i * step)
}

describe('chart options @PE-04', () => {
  it('labels buckets by the hour for a day and by the day for longer ranges', () => {
    const ms = Date.UTC(2026, 10, 13, 8, 30)
    expect(bucketLabeller('24h', NOW)(ms)).toMatch(/\d/)
    expect(bucketLabeller('1w', NOW)(ms)).not.toEqual(bucketLabeller('24h', NOW)(ms))
  })

  it('labels every bucket of every range differently', () => {
    for (const range of CHART_RANGES) {
      const span = spanOf(range)
      const label = bucketLabeller(span, NOW)
      const labels = bucketStarts(span).map(label)
      expect(new Set(labels).size, `${range}: ${labels.join(' | ')}`).toBe(labels.length)
    }
  })

  it('names the year once a range is longer than two months, and the hour only below a day a bucket', () => {
    const ms = Date.UTC(2025, 11, 4, 10)
    expect(bucketLabeller('1m', NOW)(ms)).not.toMatch(/2025/)
    for (const range of ['3m', '6m', '1y'] as const) {
      expect(bucketLabeller(range, NOW)(ms)).toMatch(/2025/)
      expect(bucketLabeller(range, NOW)(ms)).not.toMatch(/10:00/)
    }
    expect(bucketLabeller({ from: GENESIS }, NOW)(GENESIS)).toMatch(/2024/)
  })

  it('names a custom range by its UTC days, whatever the reader prefers', () => {
    const label = bucketLabeller(daySpan('2026-10-01', '2026-10-20'), NOW, true)
    expect(label(Date.UTC(2026, 9, 1))).toMatch(/1/)
    expect(label(Date.UTC(2026, 9, 1))).toBe(label(Date.UTC(2026, 9, 1, 23, 59)))
    const oneDay = bucketLabeller(daySpan('2026-10-01', '2026-10-01'), NOW, true)
    expect(labelStyle(daySpan('2026-11-05', '2026-12-04'), Date.UTC(2026, 11, 4, 13))).toBe('day')
    expect(labelStyle({ from: GENESIS }, NOW)).toBe(labelStyle({ from: GENESIS }, NOW + 86_400_000))
    expect(oneDay(Date.UTC(2026, 9, 1, 0))).not.toBe(oneDay(Date.UTC(2026, 9, 1, 1)))
  })

  it('draws bars for counts and a line for a running total, one category per bucket', () => {
    const times = [1, 2, 3].map((n) => Date.UTC(2026, 10, n))
    const label = bucketLabeller('1m', NOW)
    const bars = timeOption(times, label, [{ name: 'a', values: [1, 2, 3] }], 'bar')
    const line = timeOption(times, label, [{ name: 'a', values: [1, 2, 3] }], 'line')
    expect((bars.series as { type: string }[])[0]?.type).toBe('bar')
    expect((line.series as { type: string }[])[0]?.type).toBe('line')
    expect((bars.xAxis as { data: string[] }).data).toEqual(times.map(label))
  })

  it('stacks two series and keeps the largest category first', () => {
    const two = timeOption(
      [1, 2],
      bucketLabeller('24h', NOW),
      [
        { name: 'in', values: [1, 2] },
        { name: 'out', values: [0, 1] },
      ],
      'bar',
    )
    expect((two.series as { stack?: string }[]).every((s) => s.stack === 'total')).toBe(true)
    const bars = barsOption(['x', 'y'], [5, 3])
    expect((bars.yAxis as { inverse: boolean }).inverse).toBe(true)
  })
})
