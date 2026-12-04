import { describe, expect, it } from 'vitest'
import { rangeBounds, rangeQuery, rangeWindow, spanStep } from './params'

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

  it('starts all time at the midnight before the first block and cuts it into whole 30-day buckets', () => {
    const b = rangeBounds({ from: Date.UTC(2024, 7, 27, 21, 52, 12) }, NOW)!
    expect(new Date(b.start).toISOString()).toBe('2024-08-27T00:00:00.000Z')
    expect((b.end - b.start) / b.buckets).toBe(30 * 24 * HOUR)
    expect(b.end).toBeGreaterThanOrEqual(Date.parse('2026-11-14T22:30:00.000Z'))
    expect(b.end - 30 * 24 * HOUR).toBeLessThan(Date.parse('2026-11-14T22:30:00.000Z'))
  })

  it('gives a custom range ending today a bar per whole day, today included, at a mid-day clock', () => {
    const midday = Date.UTC(2026, 11, 4, 13, 17)
    const q = rangeQuery({ from: Date.UTC(2026, 10, 5), to: Date.UTC(2026, 11, 5) }, midday)
    expect(q).toEqual({
      timestamp_start: '2026-11-05T00:00:00.000Z',
      timestamp_end: '2026-12-05T00:00:00.000Z',
      intervalsCount: 30,
    })
  })

  it('cuts every span into buckets of whole minutes, so PE answers every bucket', () => {
    for (const from of [Date.UTC(2024, 7, 27, 21, 52, 12), Date.UTC(2026, 10, 14, 1, 3, 7)]) {
      const b = rangeBounds({ from }, NOW)!
      expect(((b.end - b.start) / b.buckets) % 60_000).toBe(0)
    }
  })

  it('picks a whole step for a span first: hours, quarter days, days, weeks, then months, at most 60', () => {
    const DAY = 24 * HOUR
    expect(spanStep(HOUR)).toBe(HOUR)
    expect(spanStep(2 * DAY)).toBe(HOUR)
    expect(spanStep(3 * DAY)).toBe(6 * HOUR)
    expect(spanStep(20 * DAY)).toBe(DAY)
    expect(spanStep(60 * DAY)).toBe(DAY)
    expect(spanStep(61 * DAY)).toBe(7 * DAY)
    expect(spanStep(400 * DAY)).toBe(7 * DAY)
    expect(spanStep(830 * DAY)).toBe(30 * DAY)
    const long = 20 * 365 * DAY
    expect(long / spanStep(long)).toBeLessThanOrEqual(60)
    expect(spanStep(long) % DAY).toBe(0)
  })

  it('gives a window alone for the reads that total a range', () => {
    expect(rangeWindow('3d', NOW)).toEqual({
      timestamp_start: '2026-11-11T22:30:00.000Z',
      timestamp_end: '2026-11-14T22:30:00.000Z',
    })
  })
})
