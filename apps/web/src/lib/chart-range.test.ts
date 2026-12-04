import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { chartRangeFields, daySpan, settleChartRange } from './chart-range'

const schema = z.object(chartRangeFields('24h')).transform(settleChartRange('24h'))
const read = (search: Record<string, string | undefined>) => schema.parse(search)

describe('chart range in the address @PE-04', () => {
  it('keeps the ranges it always had, and reads the longer ones', () => {
    for (const range of ['24h', '3d', '1w', '1m', '3m', '6m', '1y', 'all']) {
      expect(read({ range })).toEqual({ range, from: undefined, to: undefined })
    }
    expect(read({})).toMatchObject({ range: '24h' })
    expect(read({ range: '5y' })).toMatchObject({ range: '24h' })
  })

  it('reads a custom range from two ordered days', () => {
    expect(read({ range: 'custom', from: '2026-01-01', to: '2026-03-31' })).toEqual({
      range: 'custom',
      from: '2026-01-01',
      to: '2026-03-31',
    })
    expect(read({ range: 'custom', from: '2026-01-01', to: '2026-01-01' })).toMatchObject({
      range: 'custom',
    })
  })

  it('falls back when a custom range lacks a day, has a bad one or runs backwards', () => {
    for (const bad of [
      { range: 'custom' },
      { range: 'custom', from: '2026-01-01' },
      { range: 'custom', from: '2026-02-30', to: '2026-03-01' },
      { range: 'custom', from: 'yesterday', to: '2026-03-01' },
      { range: 'custom', from: '2026-03-02', to: '2026-03-01' },
    ]) {
      expect(read(bad), JSON.stringify(bad)).toEqual({
        range: '24h',
        from: undefined,
        to: undefined,
      })
    }
  })

  it('drops days that only a custom range uses', () => {
    expect(read({ range: '1w', from: '2026-01-01', to: '2026-03-31' })).toEqual({
      range: '1w',
      from: undefined,
      to: undefined,
    })
  })

  it('turns days into instants from the start of the first to the end of the last, in UTC', () => {
    expect(daySpan('2026-10-01', '2026-10-01')).toEqual({
      from: Date.UTC(2026, 9, 1),
      to: Date.UTC(2026, 9, 2),
    })
  })
})
