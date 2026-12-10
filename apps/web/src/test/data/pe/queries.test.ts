import { QueryClient } from '@tanstack/query-core'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { peQueries } from '@/data/pe/queries'
import type { PeEpochDetail } from '@/data/pe/schemas'
import { REFETCH_ON_FOCUS } from '@/data/query/stale'
import { fixtureBody } from '@/test/fixtures/load'
import { server } from '@/test/server'

describe('peQueries.verifyTransaction', () => {
  it('is a dry run that is sent once, not again on focus, reconnect or failure', () => {
    const options = peQueries.verifyTransaction('mainnet', 'AAEC')
    expect(options).toMatchObject({
      staleTime: Infinity,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      retry: false,
    })
  })
})

const HOUR = 60 * 60_000

describe('peQueries.epoch', () => {
  it('reads a running epoch as index data: stale in 30 s, read again on focus, not persisted', () => {
    const running = peQueries.epoch('mainnet', 88)
    expect(running.staleTime).toBe(30_000)
    expect(running.refetchOnWindowFocus).toBe(true)
    expect(running.meta).toEqual({ dataClass: 'index' })
    expect(peQueries.epoch('mainnet').queryKey).toEqual(
      peQueries.epoch('mainnet', undefined).queryKey,
    )
  })

  it('keeps an ended epoch as immutable: persisted, a day in memory, never read again on focus', () => {
    const ended = peQueries.epoch('mainnet', 87, true)
    expect(ended.meta).toEqual({ persist: true, dataClass: 'immutable' })
    expect(ended.gcTime).toBe(24 * HOUR)
    expect(ended.refetchOnWindowFocus).toBeUndefined()
    expect(REFETCH_ON_FOCUS.has('immutable')).toBe(false)
  })

  it('keys an ended epoch apart from what was read while it ran', () => {
    expect(peQueries.epoch('mainnet', 87, true).queryKey).not.toEqual(
      peQueries.epoch('mainnet', 87).queryKey,
    )
    expect(peQueries.epoch('mainnet', 87, true).queryKey).toEqual(
      peQueries.epoch('mainnet', 87, true).queryKey,
    )
  })

  it('reads an ended epoch once more when it was read within minutes of its end', async () => {
    const body = await fixtureBody<PeEpochDetail>('pe', 'mainnet', 'epoch__86')
    let endTime = Date.now() - 60_000
    let asked = 0
    server.use(
      http.get('https://api.pe.dashhq.org/epoch/86', () => {
        asked++
        return HttpResponse.json({ ...body, epoch: { ...body.epoch, endTime } })
      }),
    )
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const options = peQueries.epoch('mainnet', 86, true)
    await client.fetchQuery(options)
    const query = client.getQueryCache().find({ queryKey: options.queryKey })!
    const staleTime = options.staleTime as unknown as (q: typeof query) => number
    expect(staleTime(query)).toBe(10 * 60_000)

    endTime = Date.now() - HOUR
    await client.fetchQuery({ ...options, staleTime: 0 })
    expect(asked).toBe(2)
    expect(staleTime(query)).toBe(Infinity)
  })
})
