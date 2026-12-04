import { describe, expect, it } from 'vitest'
import { rangeBounds, rangeQuery, rangeWindow, spanBuckets } from './params'

const NOW = Date.UTC(2026, 10, 14, 22, 33, 41)
const HOUR = 3_600_000

function windowOf(range: string) {
  const q = rangeQuery(range, NOW)
  return {
    hours: (Date.parse(String(q.timestamp_end)) - Date.parse(String(q.timestamp_start))) / HOUR,
    buckets: q.intervalsCount,
    end: q.timestamp_end,
    timeframe: q.timeframe,
  }
}

describe('rangeQuery @PE-04', () => {
  it('sends a time window and a bucket count, never the timeframe PE ignores', () => {
    for (const range of ['24h', '3d', '1w', '1m']) {
      expect(windowOf(range).timeframe).toBeUndefined()
    }
  })

  it('cuts each range into buckets a chart can read', () => {
    expect(windowOf('24h')).toMatchObject({ hours: 24, buckets: 24 })
    expect(windowOf('3d')).toMatchObject({ hours: 72, buckets: 12 })
    expect(windowOf('1w')).toMatchObject({ hours: 168, buckets: 7 })
    expect(windowOf('1m')).toMatchObject({ hours: 720, buckets: 30 })
    expect(windowOf('3m')).toMatchObject({ hours: 91 * 24, buckets: 13 })
    expect(windowOf('6m')).toMatchObject({ hours: 182 * 24, buckets: 26 })
    expect(windowOf('1y')).toMatchObject({ hours: 364 * 24, buckets: 52 })
  })

  it('cuts the long ranges into whole weeks', () => {
    for (const range of ['3m', '6m', '1y']) {
      const { hours, buckets } = windowOf(range)
      expect(hours / Number(buckets)).toBe(7 * 24)
    }
  })

  it('reads a span from its start to its end', () => {
    expect(rangeQuery({ from: Date.UTC(2026, 9, 1), to: Date.UTC(2026, 9, 21) }, NOW)).toEqual({
      timestamp_start: '2026-10-01T00:00:00.000Z',
      timestamp_end: '2026-10-21T00:00:00.000Z',
      intervalsCount: 20,
    })
  })

  it('runs a span without an end to now, then on to a whole minute per bucket, so PE answers every bucket', () => {
    const from = Date.UTC(2024, 7, 27, 21, 52, 12)
    const b = rangeBounds({ from }, NOW)!
    expect(b.start).toBe(from)
    expect(b.buckets).toBe(27)
    expect((b.end - b.start) % (b.buckets * 60_000)).toBe(0)
    const grid = Date.parse('2026-11-14T22:30:00.000Z')
    expect(b.end).toBeGreaterThanOrEqual(grid)
    expect(b.end - grid).toBeLessThan(b.buckets * 60_000)
  })

  it('stops a span at now, because PE answers for days still to come', () => {
    const b = rangeBounds({ from: Date.UTC(2026, 10, 10), to: Date.UTC(2026, 10, 20) }, NOW)!
    const grid = Date.parse('2026-11-14T22:30:00.000Z')
    expect(b.end - grid).toBeLessThan(b.buckets * 60_000)
    expect((b.end - b.start) % (b.buckets * 60_000)).toBe(0)
  })

  it('cuts a span into hours, quarter days, days, weeks or months, at most 60', () => {
    expect(spanBuckets(HOUR)).toBe(1)
    expect(spanBuckets(24 * HOUR)).toBe(24)
    expect(spanBuckets(48 * HOUR)).toBe(48)
    expect(spanBuckets(3 * 24 * HOUR)).toBe(12)
    expect(spanBuckets(20 * 24 * HOUR)).toBe(20)
    expect(spanBuckets(60 * 24 * HOUR)).toBe(60)
    expect(spanBuckets(61 * 24 * HOUR)).toBe(9)
    expect(spanBuckets(400 * 24 * HOUR)).toBe(58)
    expect(spanBuckets(830 * 24 * HOUR)).toBe(28)
    expect(spanBuckets(20 * 365 * 24 * HOUR)).toBe(60)
  })

  it('ends every window on the same 5-minute mark, so reads made a moment apart agree', () => {
    expect(rangeQuery('1w', NOW).timestamp_end).toBe('2026-11-14T22:30:00.000Z')
    expect(rangeQuery('1w', NOW + 60_000).timestamp_end).toBe('2026-11-14T22:30:00.000Z')
    expect(rangeQuery('1w', NOW).timestamp_start).toBe('2026-11-07T22:30:00.000Z')
  })

  it('lets a caller name the bucket count', () => {
    expect(rangeQuery('24h', NOW, 6).intervalsCount).toBe(6)
  })

  it('passes a name it does not know through as it was given', () => {
    expect(rangeQuery('5y', NOW)).toEqual({ timeframe: '5y' })
  })

  it('gives a window alone for the reads that total a range', () => {
    expect(rangeWindow('3d', NOW)).toEqual({
      timestamp_start: '2026-11-11T22:30:00.000Z',
      timestamp_end: '2026-11-14T22:30:00.000Z',
    })
  })
})
