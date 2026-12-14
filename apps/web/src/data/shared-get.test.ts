import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  enableHyphenBatching,
  HYPHEN_BATCH_MAX,
  resetSharedGetForTests,
  sharedGet,
} from './shared-get'

const ORIGIN = 'http://radar.test'
const BASE = `${ORIGIN}/x/hy/mainnet`
const real = globalThis.fetch
let calls: string[]
let signals: AbortSignal[]
let answer: (url: string) => Response | Promise<Response>

beforeEach(() => {
  resetSharedGetForTests()
  calls = []
  answer = (url) => Response.json({ url })
  signals = []
  globalThis.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    calls.push(url)
    if (init?.signal) signals.push(init.signal)
    return Promise.resolve(answer(url))
  })
})
afterEach(() => {
  globalThis.fetch = real
  resetSharedGetForTests()
})

/** The edge's batch answer: one line per read, in the order given. */
const ndjson = (results: { status: number; body: unknown; headers?: Record<string, string> }[]) =>
  new Response(results.map((r, i) => `${JSON.stringify({ i, ...r })}\n`).join(''), {
    headers: { 'content-type': 'application/x-ndjson' },
  })

const read = (url: string, signal = new AbortController().signal, fragment?: string) =>
  sharedGet(url, { signal, fragment })

describe('sharedGet', () => {
  it('shares one request between callers of the same URL, a probe included, and each gets its own body', async () => {
    const [a, b] = await Promise.all([
      read('https://radar.test/api/v1/status', undefined, '#radar-probe'),
      read('https://radar.test/api/v1/status'),
    ])
    expect(calls).toEqual(['https://radar.test/api/v1/status#radar-probe'])
    expect(await a.json()).toEqual(await b.json())
    await read('https://radar.test/api/v1/status')
    expect(calls).toHaveLength(2)
  })

  it('lets one caller give up without ending the read for the others', async () => {
    let release: (r: Response) => void = () => undefined
    answer = () => new Promise<Response>((r) => (release = r))
    const quitter = new AbortController()
    const gone = read(`${BASE}/status`, quitter.signal)
    const stays = read(`${BASE}/status`)
    quitter.abort()
    await expect(gone).rejects.toMatchObject({ name: 'AbortError' })
    release(Response.json({ ok: true }))
    expect(await (await stays).json()).toEqual({ ok: true })
  })

  it('cancels the request once every caller has given up', async () => {
    answer = () => new Promise<Response>(() => undefined)
    const a = new AbortController()
    const b = new AbortController()
    const reads = [read(`${BASE}/status`, a.signal), read(`${BASE}/status`, b.signal)]
    a.abort()
    expect(signals[0]!.aborted).toBe(false)
    b.abort()
    expect(signals[0]!.aborted).toBe(true)
    for (const r of reads) await expect(r).rejects.toMatchObject({ name: 'AbortError' })
    void read(`${BASE}/status`)
    expect(calls).toHaveLength(2)
  })

  it('keeps a body arriving for one caller after another has finished and let go, and ends it when both have', async () => {
    let push: (text: string) => void = () => undefined
    let end: () => void = () => undefined
    answer = () =>
      new Response(
        new ReadableStream<Uint8Array>({
          start(c) {
            push = (t) => c.enqueue(new TextEncoder().encode(t))
            end = () => c.close()
          },
        }),
      )
    const a = new AbortController()
    const b = new AbortController()
    const [ra, rb] = await Promise.all([
      read(`${BASE}/status`, a.signal),
      read(`${BASE}/status`, b.signal),
    ])
    a.abort()
    void ra.body?.cancel()
    expect(signals[0]!.aborted).toBe(false)
    const text = rb.text()
    push('{"ok":')
    push('true}')
    end()
    expect(JSON.parse(await text)).toEqual({ ok: true })
    b.abort()
    expect(signals[0]!.aborted).toBe(true)
  })

  it('sends Hyphen reads one by one while batching is off', async () => {
    await Promise.all([read(`${BASE}/status`), read(`${BASE}/block/1`)])
    expect(calls.sort()).toEqual([`${BASE}/block/1`, `${BASE}/status`])
  })

  describe('Platform Explorer’s room', () => {
    const PE = 'https://api.pe.dashhq.org'
    /** Each request waits here until the test answers it. */
    let release: (() => void)[]
    const tick = () => new Promise((r) => setTimeout(r, 0))
    beforeEach(() => {
      release = []
      answer = (url) => new Promise<Response>((r) => release.push(() => r(Response.json({ url }))))
    })

    it('asks for at most six reads at a time, and starts the next as one is answered', async () => {
      const reads = Array.from({ length: 9 }, (_, n) => read(`${PE}/blocks?page=${n}`))
      expect(calls).toHaveLength(6)
      release[0]!()
      await reads[0]
      expect(calls).toHaveLength(7)
      expect(calls[6]).toBe(`${PE}/blocks?page=6`)
      for (let n = 1; n < 9; n++) {
        await tick()
        release[n]!()
      }
      await Promise.all(reads)
      expect(calls).toHaveLength(9)
    })

    it('asks for two epochs at a time, and lets other reads go by the ones that wait', async () => {
      const epochs = Array.from({ length: 5 }, (_, n) => read(`${PE}/epoch/${n}`))
      const status = read(`${PE}/status`)
      expect(calls).toEqual([`${PE}/epoch/0`, `${PE}/epoch/1`, `${PE}/status`])
      release[1]!()
      await epochs[1]
      expect(calls[3]).toBe(`${PE}/epoch/2`)
      release[2]!()
      await status
      expect(calls).toHaveLength(4)
      for (let n = 0; n < 6; n++) {
        await tick()
        release[n]?.()
      }
      await Promise.all(epochs)
      expect(calls).toHaveLength(6)
    })

    it('gives each of its hosts its own room, and makes no other source wait', async () => {
      for (let n = 0; n < 7; n++) void read(`${PE}/blocks?page=${n}`)
      void read('https://api.testnet.pe.dashhq.org/status')
      for (let n = 0; n < 8; n++) void read(`${BASE}/block/${n}`)
      expect(calls).toHaveLength(6 + 1 + 8)
      await tick()
    })

    it('tells a caller when its read goes out, not when it joined the queue', async () => {
      const started: string[] = []
      const go = (path: string) =>
        sharedGet(`${PE}/${path}`, {
          signal: new AbortController().signal,
          onStart: () => started.push(path),
        })
      const first = [go('epoch/1'), go('epoch/2')]
      const queued = go('epoch/3')
      const joined = go('epoch/3')
      expect(started).toEqual(['epoch/1', 'epoch/2'])
      release[0]!()
      await first[0]
      expect(started).toEqual(['epoch/1', 'epoch/2', 'epoch/3', 'epoch/3'])
      const late = go('epoch/3')
      expect(started).toHaveLength(5)
      release[1]!()
      release[2]!()
      await Promise.all([first[1], queued, joined, late])
      expect(calls).toHaveLength(3)
    })

    it('never sends a read its caller gave up while it waited, and frees no room it did not hold', async () => {
      const running = [read(`${PE}/epoch/1`), read(`${PE}/epoch/2`)]
      const quitter = new AbortController()
      const gone = read(`${PE}/epoch/3`, quitter.signal)
      const next = read(`${PE}/epoch/4`)
      quitter.abort()
      await expect(gone).rejects.toMatchObject({ name: 'AbortError' })
      expect(calls).toHaveLength(2)
      release[0]!()
      await running[0]
      expect(calls).toEqual([`${PE}/epoch/1`, `${PE}/epoch/2`, `${PE}/epoch/4`])
      release[1]!()
      release[2]!()
      await Promise.all([running[1], next])
    })

    it('frees a read’s room when it fails or is given up while it runs', async () => {
      answer = (url) => {
        if (url.endsWith('/epoch/1')) return Promise.reject(new TypeError('Failed to fetch'))
        const signal = signals[signals.length - 1]!
        return new Promise<Response>((_, reject) =>
          signal.addEventListener('abort', () => reject(new DOMException('gone', 'AbortError'))),
        )
      }
      const failed = read(`${PE}/epoch/1`)
      const quitter = new AbortController()
      const gone = read(`${PE}/epoch/2`, quitter.signal)
      void read(`${PE}/epoch/3`)
      void read(`${PE}/epoch/4`)
      await expect(failed).rejects.toBeInstanceOf(TypeError)
      await tick()
      expect(calls).toHaveLength(3)
      quitter.abort()
      await expect(gone).rejects.toMatchObject({ name: 'AbortError' })
      await tick()
      expect(calls).toEqual([1, 2, 3, 4].map((n) => `${PE}/epoch/${n}`))
    })
  })

  describe('with batching on', () => {
    beforeEach(() => enableHyphenBatching())

    it('keeps a read that asks to go alone out of the batch', async () => {
      const page = location.origin
      answer = (url) =>
        url.startsWith(`${page}/x/batch?`)
          ? ndjson([
              { status: 200, body: { n: 1 } },
              { status: 200, body: { n: 2 } },
            ])
          : Response.json({ alone: url })
      const [epoch] = await Promise.all([
        sharedGet('https://api.pe.dashhq.org/epoch/88', {
          signal: new AbortController().signal,
          alone: true,
        }),
        read('https://api.pe.dashhq.org/status'),
        read('https://api.pe.dashhq.org/blocks'),
      ])
      expect(await epoch.json()).toEqual({ alone: 'https://api.pe.dashhq.org/epoch/88' })
      expect(calls).toEqual([
        'https://api.pe.dashhq.org/epoch/88',
        `${page}/x/batch?r=${encodeURIComponent('pe/mainnet/status')}&r=${encodeURIComponent('pe/mainnet/blocks')}`,
      ])
    })

    it('sends the reads that leave the queue together as one batch', async () => {
      const page = location.origin
      const done: (() => void)[] = []
      answer = (url) =>
        new Promise<Response>((r) =>
          done.push(() =>
            r(
              ndjson(
                [...new URL(url).searchParams.getAll('r')].map((path) => ({
                  status: 200,
                  body: { path },
                })),
              ),
            ),
          ),
        )
      const reads = Array.from({ length: 8 }, (_, n) =>
        read(`https://api.pe.dashhq.org/blocks?page=${n}`),
      )
      await new Promise((r) => setTimeout(r, 10))
      expect(calls).toHaveLength(1)
      expect(new URL(calls[0]!).searchParams.getAll('r')).toHaveLength(6)
      done[0]!()
      await reads[0]
      await new Promise((r) => setTimeout(r, 10))
      expect(calls).toHaveLength(2)
      expect(new URL(calls[1]!).searchParams.getAll('r')).toEqual([
        'pe/mainnet/blocks?page=6',
        'pe/mainnet/blocks?page=7',
      ])
      expect(calls[1]!.startsWith(`${page}/x/batch?`)).toBe(true)
      done[1]!()
      expect(await (await reads[7]!).json()).toEqual({ path: 'pe/mainnet/blocks?page=7' })
    })

    it('sends Hyphen reads started together as one batch and hands each its own answer', async () => {
      answer = (url) =>
        url.includes('/batch?')
          ? ndjson([
              { status: 200, body: { n: 1 } },
              { status: 404, body: { error: 'not_found' }, headers: { etag: '"x"' } },
            ])
          : Response.json({ unexpected: url })
      const [a, b] = await Promise.all([
        read(`${BASE}/address/Xa/utxos?limit=100`),
        read(`${BASE}/tx/abc`),
      ])
      expect(calls).toEqual([
        `${ORIGIN}/x/batch?r=${encodeURIComponent('hy/mainnet/address/Xa/utxos?limit=100')}&r=${encodeURIComponent('hy/mainnet/tx/abc')}`,
      ])
      expect(await a.json()).toEqual({ n: 1 })
      expect(b.status).toBe(404)
      expect(b.headers.get('etag')).toBe('"x"')
    })

    it('sends a lone read, a probe, the stream, raw bytes by hash and other sources as they are', async () => {
      await read(`${BASE}/status`)
      await read(`${BASE}/status`, undefined, '#radar-probe')
      const hash = 'ab'.repeat(32)
      await Promise.all([
        read(`${BASE}/stream`),
        read(`${BASE}/rawtx/${hash}`),
        read('https://radar.test/api/v1/status'),
      ])
      expect(calls.sort()).toEqual([
        `${BASE}/rawtx/${'ab'.repeat(32)}`,
        `${BASE}/status`,
        `${BASE}/status#radar-probe`,
        `${BASE}/stream`,
        'https://radar.test/api/v1/status',
      ])
    })

    it('sends a probe in a batch with the page’s reads, and keeps its tag on a batch of nothing but probes', async () => {
      answer = (url) => {
        const n = new URL(url).searchParams.getAll('r').length
        return ndjson(Array.from({ length: n }, () => ({ status: 200, body: {} })))
      }
      await Promise.all([read(`${BASE}/status`, undefined, '#radar-probe'), read(`${BASE}/tx/abc`)])
      await Promise.all([
        read(`${BASE}/status`, undefined, '#radar-probe'),
        read('http://radar.test/x/hy/mainnet/metrics/latest', undefined, '#radar-probe'),
      ])
      const hy = (path: string) => `r=${encodeURIComponent(`hy/mainnet/${path}`)}`
      expect(calls).toEqual([
        `${ORIGIN}/x/batch?${hy('status')}&${hy('tx/abc')}&p=0`,
        `${ORIGIN}/x/batch?${hy('status')}&${hy('metrics/latest')}&p=0&p=1#radar-probe`,
      ])
    })

    it('puts Radar and Platform Explorer reads in the same batch, each answered with its own status', async () => {
      const page = location.origin
      answer = (url) =>
        url.startsWith(`${page}/x/batch?`)
          ? ndjson([
              { status: 503, body: { error: 'upstream_error' } },
              { status: 200, body: { usd: 30 } },
              { status: 200, body: { net: 'testnet' } },
            ])
          : Response.json({ unexpected: url })
      const [radar, rate, testnet] = await Promise.all([
        read('https://radar.dashhq.org/api/v1/mainnet/summary'),
        read('https://api.pe.dashhq.org/rate'),
        read('https://api.testnet.pe.dashhq.org/status'),
      ])
      expect(calls).toEqual([
        `${page}/x/batch?r=${encodeURIComponent('radar/mainnet/summary')}&r=${encodeURIComponent('pe/mainnet/rate')}&r=${encodeURIComponent('pe/testnet/status')}`,
      ])
      expect(radar.status).toBe(503)
      expect(await rate.json()).toEqual({ usd: 30 })
      expect(await testnet.json()).toEqual({ net: 'testnet' })
    })

    it('hands each read its answer as its line arrives, before a slower read is done', async () => {
      let finish: () => void = () => undefined
      answer = () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(c) {
              const line = (o: unknown) =>
                c.enqueue(new TextEncoder().encode(`${JSON.stringify(o)}\n`))
              line({ i: 1, status: 200, body: { fast: true } })
              finish = () => {
                line({ i: 0, status: 200, body: { slow: true } })
                c.close()
              }
            },
          }),
          { headers: { 'content-type': 'application/x-ndjson' } },
        )
      // The page's own Hyphen reads share its origin with the batch.
      const slow = read('https://api.pe.dashhq.org/transactions/history')
      const fast = await read(`${location.origin}/x/hy/mainnet/status`)
      expect(await fast.json()).toEqual({ fast: true })
      finish()
      expect(await (await slow).json()).toEqual({ slow: true })
    })

    it('sends a read the edge does not carry on its own, and fails an unreachable source as unreachable', async () => {
      answer = (url) =>
        url.includes('/x/batch?')
          ? ndjson([
              { status: 400, body: { error: 'not_batched' } },
              { status: 502, body: { error: 'upstream_unavailable' } },
              { status: 502, body: { error: 'upstream_unavailable' } },
            ])
          : Response.json({ alone: url })
      const [newer, radar, hy] = await Promise.allSettled([
        read('https://radar.dashhq.org/api/v1/mainnet/something-new'),
        read('https://radar.dashhq.org/api/v1/mainnet/summary'),
        read(`${location.origin}/x/hy/mainnet/status`),
      ])
      expect(newer.status === 'fulfilled' && (await newer.value.json())).toEqual({
        alone: 'https://radar.dashhq.org/api/v1/mainnet/something-new',
      })
      expect(radar.status === 'rejected' && radar.reason instanceof TypeError).toBe(true)
      expect(hy.status === 'fulfilled' && hy.value.status).toBe(502)
    })

    it('stops batching for a host that answers the batch with its HTML', async () => {
      answer = (url) =>
        url.includes('/x/batch?')
          ? new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } })
          : Response.json({ alone: url })
      const [a] = await Promise.all([read(`${BASE}/block/1`), read(`${BASE}/block/2`)])
      expect(await a.json()).toEqual({ alone: `${BASE}/block/1` })
      await Promise.all([read(`${BASE}/block/3`), read(`${BASE}/block/4`)])
      expect(calls.filter((u) => u.includes('/x/batch?'))).toHaveLength(1)
    })

    it('sends Radar’s whole masternode list alone, so it keeps its revalidation', async () => {
      await Promise.all([
        read('https://radar.dashhq.org/api/v1/mainnet/masternodes'),
        read('https://radar.dashhq.org/api/v1/mainnet/masternodes?limit=10'),
      ])
      expect(calls.sort()).toEqual([
        'https://radar.dashhq.org/api/v1/mainnet/masternodes',
        'https://radar.dashhq.org/api/v1/mainnet/masternodes?limit=10',
      ])
    })

    it('leaves Insight, DAPI quorum lists and other hosts out of a batch', async () => {
      await Promise.all([
        read('https://insight.dash.org/insight-api/status'),
        read('https://quorums.mainnet.networks.dash.org/masternodes'),
      ])
      expect(calls.every((u) => !u.includes('/x/batch'))).toBe(true)
      expect(calls).toHaveLength(2)
    })

    it('splits a burst into batches of at most the edge’s limit', async () => {
      answer = (url) => {
        const n = new URL(url).searchParams.getAll('r').length
        return ndjson(Array.from({ length: n }, () => ({ status: 200, body: {} })))
      }
      await Promise.all(
        Array.from({ length: HYPHEN_BATCH_MAX + 2 }, (_, i) => read(`${BASE}/block/${i}`)),
      )
      expect(calls.map((u) => new URL(u).searchParams.getAll('r').length)).toEqual([
        HYPHEN_BATCH_MAX,
        2,
      ])
    })

    it('falls back to one request per read where the edge has no batch endpoint', async () => {
      answer = (url) =>
        url.includes('/batch?') ? new Response('', { status: 404 }) : Response.json({ url })
      const [a, b] = await Promise.all([read(`${BASE}/block/1`), read(`${BASE}/block/2`)])
      expect(await a.json()).toEqual({ url: `${BASE}/block/1` })
      expect(await b.json()).toEqual({ url: `${BASE}/block/2` })
      expect(calls).toHaveLength(3)
    })

    it('hands a refused batch to each read as its own answer, so a 429 keeps its Retry-After', async () => {
      answer = () => new Response('', { status: 429, headers: { 'retry-after': '7' } })
      const [a, b] = await Promise.all([read(`${BASE}/block/1`), read(`${BASE}/block/2`)])
      for (const r of [a, b]) {
        expect(r.status).toBe(429)
        expect(r.headers.get('retry-after')).toBe('7')
      }
    })

    it('stops batching for an edge that answered its first batch with 404', async () => {
      answer = (url) =>
        url.includes('/batch?') ? new Response('', { status: 404 }) : Response.json({ url })
      await Promise.all([read(`${BASE}/block/1`), read(`${BASE}/block/2`)])
      await Promise.all([read(`${BASE}/block/3`), read(`${BASE}/block/4`)])
      expect(calls.filter((u) => u.includes('/batch?'))).toHaveLength(1)
      expect(calls).toHaveLength(5)
    })

    it('routes a lone edge-cacheable Platform Explorer read through /x/batch while keeping uncached ones alone', async () => {
      const page = location.origin
      answer = (url) =>
        url.startsWith(`${page}/x/batch?`)
          ? ndjson([{ status: 200, body: { batched: true } }])
          : Response.json({ alone: url })
      const epoch = await read('https://api.pe.dashhq.org/epoch/90')
      const tokens = await read('https://api.pe.dashhq.org/tokens/rating?limit=50')
      const status = await read('https://api.pe.dashhq.org/status')
      expect(await epoch.json()).toEqual({ batched: true })
      expect(await tokens.json()).toEqual({ batched: true })
      expect(await status.json()).toEqual({ alone: 'https://api.pe.dashhq.org/status' })
      expect(calls).toEqual([
        `${page}/x/batch?r=${encodeURIComponent('pe/mainnet/epoch/90')}`,
        `${page}/x/batch?r=${encodeURIComponent('pe/mainnet/tokens/rating?limit=50')}`,
        'https://api.pe.dashhq.org/status',
      ])
    })

    it('sends a batch early before its address grows too long', async () => {
      answer = (url) => {
        const n = new URL(url).searchParams.getAll('r').length
        return ndjson(Array.from({ length: n }, () => ({ status: 200, body: {} })))
      }
      const cursor = 'ab'.repeat(400)
      await Promise.all(
        Array.from({ length: 10 }, (_, i) => read(`${BASE}/address/X${i}/txs?cursor=${cursor}`)),
      )
      expect(calls.length).toBeGreaterThan(1)
      for (const u of calls) expect(u.length).toBeLessThan(7_000)
    })
  })
})
