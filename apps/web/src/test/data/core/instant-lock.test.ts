import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { create, fromBinary, toBinary } from '@bufbuild/protobuf'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CoreCache, CachedTx } from '@/data/dapi-core/cache'
import {
  BlockHeadersWithChainLocksResponseSchema,
  GetTransactionRequestSchema,
  GetTransactionResponseSchema,
} from '@/data/dapi-core/gen/core/v0/core_pb'
import type { DapiTransport } from '@/data/dapi-core'
import { createCoreClient } from '@/data/core/client'
import { createCoreDecoder } from '@/data/core/decode'
import { SECOND_SOURCE_MS } from '@/data/core/instant-lock'
import { instantLockView } from '@/data/core/lock-state'
import { SourceError } from '@/data/errors'
import { hyphen } from '@/data/hyphen/client'
import { writeSourceMode } from '@/lib/source-mode'
import { loadDapiManifest } from '@/test/fixtures/dapi-load'
import { server } from '@/test/server'
import { FixtureDapiTransport } from '@/test/msw/dapi-transport'

const wasmPath = resolve(process.cwd(), '../../packages/core-decode/dist/core_decode_bg.wasm')
const decoder = createCoreDecoder(async () => {
  const wasm = await import('@radar/core-decode')
  wasm.initSync({ module: readFileSync(wasmPath) })
  return wasm
})

/**
 * The node that answers next says whatever `locked` holds, as nodes that pruned their locks at different times would.
 * `others` is what a node asked for a second opinion says; left out, it agrees with the first.
 */
function transportSaying(locks: { locked: boolean; others?: boolean }): DapiTransport {
  const fixtures = new FixtureDapiTransport()
  fixtures.holdOpen = false
  return {
    budget: fixtures.budget,
    stream: (...args) => fixtures.stream(...args),
    async unary(net, method, request, opts) {
      const reply = await fixtures.unary(net, method, request, opts)
      if (method !== 'getTransaction') return reply
      const message = fromBinary(GetTransactionResponseSchema, reply.response)
      const second = (opts?.avoidNodes ?? []).length > 0
      message.isInstantLocked = second ? (locks.others ?? locks.locked) : locks.locked
      return { ...reply, response: toBinary(GetTransactionResponseSchema, message) }
    },
  }
}

type InsightTx = NonNullable<Parameters<typeof createCoreClient>[0]>['insight']

/** An Insight that reports `txlock` for every transaction, or has none of them when `txlock` is left out. */
function insightSaying(txlock?: boolean) {
  const tx = vi.fn(() =>
    Promise.resolve({
      source: 'insight' as const,
      asOf: Date.now(),
      fetchedAt: Date.now(),
      proved: false as const,
      data: txlock === undefined ? null : { txlock },
    }),
  )
  return { tx } as unknown as NonNullable<InsightTx> & { tx: typeof tx }
}

function memoryCache(): CoreCache {
  const txs = new Map<string, CachedTx>()
  return {
    getTx: (_net: string, txid: string) => Promise.resolve(txs.get(txid)),
    putTx: (_net: string, tx: CachedTx) => {
      txs.set(tx.txid, tx)
      return Promise.resolve()
    },
    getHeaders: () => Promise.resolve(undefined),
    putHeaders: () => Promise.resolve(),
    getBlockByHash: () => Promise.resolve(undefined),
    getBlockByHeight: () => Promise.resolve(undefined),
    putBlock: () => Promise.resolve(),
  } as unknown as CoreCache
}

function clientOver(
  transport: DapiTransport,
  cache?: CoreCache,
  dapi: 'ok' | 'down' = 'ok',
  insight: { says: NonNullable<InsightTx>; health?: 'ok' | 'down' } = { says: insightSaying() },
) {
  return createCoreClient({
    transport: () => transport,
    decoder,
    hyphen,
    insight: insight.says,
    health: {
      get: (_net: string, source: string) =>
        ({
          state: source === 'dapi' ? dapi : source === 'insight' ? (insight.health ?? 'ok') : 'ok',
        }) as never,
    },
    now: Date.now,
    ...(cache ? { cache: () => Promise.resolve(cache) } : {}),
  })
}

describe('a transaction in a ChainLocked block carries no InstantSend state @IN-05 @HY-07 @DATA-02', () => {
  const find = async () => {
    const manifest = await loadDapiManifest('mainnet')
    return manifest.entries.find(
      (e) => e.tags.includes('transfer') && e.tags.includes('chain-locked'),
    )!.txid!
  }

  it.each([true, false])('whether the node says locked=%s', async (locked) => {
    const txid = await find()
    const tx = (await clientOver(transportSaying({ locked })).tx('mainnet', txid)).data!
    expect(tx.isChainLocked === true || tx.chainLockClaim !== undefined).toBe(true)
    expect(tx).not.toHaveProperty('isInstantLocked')
    expect(tx).not.toHaveProperty('instantLockClaim')
    expect(instantLockView(tx)).toEqual({ state: 'settled' })
  })

  it('remembers no lock between reads or visits', async () => {
    const txid = await find()
    const cache = memoryCache()
    const locks = { locked: true }
    const core = clientOver(transportSaying(locks), cache)
    await core.tx('mainnet', txid)
    expect(Object.keys((await cache.getTx('mainnet', txid))!).sort()).toEqual(['bytes', 'txid'])
    locks.locked = false
    const again = (await core.tx('mainnet', txid)).data!
    const later = (await clientOver(transportSaying(locks), cache).tx('mainnet', txid)).data!
    for (const tx of [again, later]) {
      expect(tx).not.toHaveProperty('instantLockRemembered')
      expect(instantLockView(tx)).toEqual({ state: 'settled' })
    }
  })
})

/** A network that has no ChainLock: the transaction is mined `confirmations` deep and nothing is ChainLocked. */
function withoutChainLocks(
  locks: { locked: boolean; others?: boolean },
  confirmations: number,
): DapiTransport {
  const inner = transportSaying(locks)
  return {
    budget: inner.budget,
    unary: async (net, method, request, opts) => {
      const reply = await inner.unary(net, method, request, opts)
      if (method !== 'getTransaction') return reply
      const message = fromBinary(GetTransactionResponseSchema, reply.response)
      message.isChainLocked = false
      message.confirmations = confirmations
      return { ...reply, response: toBinary(GetTransactionResponseSchema, message) }
    },
    stream: (net, method, request, opts) => {
      const handle = inner.stream(net, method, request, opts)
      return {
        node: handle.node,
        messages: (async function* () {
          for await (const bytes of handle.messages) {
            const m = fromBinary(BlockHeadersWithChainLocksResponseSchema, bytes)
            if (m.responses.case !== 'chainLock') yield bytes
          }
        })(),
      }
    },
  }
}

describe('a network without ChainLocks shows the node’s answer up to its keep depth @IN-05 @DATA-02', () => {
  const read = async (locked: boolean, confirmations: number) => {
    const manifest = await loadDapiManifest('mainnet')
    const txid = manifest.entries.find((e) => e.id === 'tx-normal-multi')!.txid!
    return (await clientOver(withoutChainLocks({ locked }, confirmations)).tx('mainnet', txid))
      .data!
  }

  it('shows a lock two nodes report as locked while the transaction is above the keep depth', async () => {
    const tx = await read(true, 5)
    expect(tx.instantLockKeepDepth).toBe(24)
    expect(instantLockView(tx)).toEqual({ state: 'corroborated', source: 'dapi' })
  })

  it('shows a lock only the answering node reports as its claim', async () => {
    const manifest = await loadDapiManifest('mainnet')
    const txid = manifest.entries.find((e) => e.id === 'tx-normal-multi')!.txid!
    const transport = withoutChainLocks({ locked: true, others: false }, 5)
    const tx = (await clientOver(transport).tx('mainnet', txid)).data!
    expect(instantLockView(tx)).toEqual({ state: 'claimed', source: 'dapi' })
  })

  it('shows the node’s "no lock" while the transaction is above the keep depth', async () => {
    expect(instantLockView(await read(false, 5))).toEqual({ state: 'none' })
  })

  it.each([true, false])(
    'shows nothing once the transaction is deep enough for the lock to be pruned (locked=%s)',
    async (locked) => {
      expect(instantLockView(await read(locked, 30))).toEqual({ state: 'settled' })
    },
  )
})

describe('an InstantSend lock is called locked once a second source reports it @IN-05 @DATA-02', () => {
  const NODE_DOWN = new SourceError({ source: 'dapi', kind: 'network', message: 'unreachable' })

  /** A pending transfer, and a transport whose first node and other nodes each say what `answer` holds. */
  async function pending(answer: { instantLocked: boolean; otherNodesLocked?: boolean }) {
    const manifest = await loadDapiManifest('mainnet')
    const txid = manifest.entries.find(
      (e) => e.tags.includes('transfer') && e.tags.includes('chain-locked'),
    )!.txid!
    const transport = new FixtureDapiTransport()
    transport.holdOpen = false
    transport.answerAsUnmined(txid, answer)
    const asked = () => transport.calls.filter((c) => c.method === 'getTransaction').length
    return { txid, transport, asked }
  }

  /** `transport`, except that a node asked for a second opinion answers as `second` does. */
  function withSecondNode(
    transport: FixtureDapiTransport,
    second: (
      ...args: Parameters<DapiTransport['unary']>
    ) => ReturnType<DapiTransport['unary']> | undefined,
  ): DapiTransport {
    return {
      budget: transport.budget,
      stream: (...args) => transport.stream(...args),
      unary: (net, method, request, opts) =>
        (method === 'getTransaction' && (opts?.avoidNodes ?? []).length > 0
          ? second(net, method, request, opts)
          : undefined) ?? transport.unary(net, method, request, opts),
    }
  }

  afterEach(() => {
    vi.useRealTimers()
    writeSourceMode('all')
  })

  it('asks a different node and drops the claim when it agrees', async () => {
    const { txid, transport, asked } = await pending({ instantLocked: true })
    const insight = insightSaying(true)
    const tx = await clientOver(transport, undefined, 'ok', { says: insight }).tx('mainnet', txid)
    expect(tx.data).toMatchObject({ isInstantLocked: true, instantLockSource: 'dapi' })
    expect(tx.data).not.toHaveProperty('instantLockClaim')
    expect(tx.data).not.toHaveProperty('height')
    expect(instantLockView(tx.data!)).toEqual({ state: 'corroborated', source: 'dapi' })
    expect(asked()).toBe(2)
    expect(insight.tx).not.toHaveBeenCalled()
  })

  it('asks no second source where the node reports no lock', async () => {
    const { txid, transport, asked } = await pending({ instantLocked: false })
    const insight = insightSaying(true)
    const tx = await clientOver(transport, undefined, 'ok', { says: insight }).tx('mainnet', txid)
    expect(instantLockView(tx.data!)).toEqual({ state: 'none' })
    expect(asked()).toBe(1)
    expect(insight.tx).not.toHaveBeenCalled()
  })

  it('keeps the lock one node’s claim while no other source reports it', async () => {
    const { txid, transport, asked } = await pending({
      instantLocked: true,
      otherNodesLocked: false,
    })
    const insight = insightSaying(false)
    const tx = await clientOver(transport, undefined, 'ok', { says: insight }).tx('mainnet', txid)
    expect(tx.data!.instantLockClaim).toBe('one-node')
    expect(instantLockView(tx.data!)).toEqual({ state: 'claimed', source: 'dapi' })
    expect(asked()).toBe(3)
    expect(insight.tx).toHaveBeenCalledTimes(1)
  })

  it('takes Insight’s lock flag as the second source when no other node reports the lock', async () => {
    const { txid, transport } = await pending({ instantLocked: true, otherNodesLocked: false })
    const core = clientOver(transport, undefined, 'ok', { says: insightSaying(true) })
    expect(instantLockView((await core.tx('mainnet', txid)).data!)).toEqual({
      state: 'corroborated',
      source: 'dapi',
    })
  })

  it('takes Insight’s lock flag when no other node can be reached', async () => {
    const { txid, transport } = await pending({ instantLocked: true })
    const cut = withSecondNode(transport, () => Promise.reject(NODE_DOWN))
    const locked = clientOver(cut, undefined, 'ok', { says: insightSaying(true) })
    expect(instantLockView((await locked.tx('mainnet', txid)).data!).state).toBe('corroborated')
    const alone = clientOver(cut, undefined, 'ok', { says: insightSaying() })
    expect(instantLockView((await alone.tx('mainnet', txid)).data!).state).toBe('claimed')
  })

  it.each([
    ['Insight is down', 'all' as const, 'down' as const],
    ['Decentralized only mode keeps hosted sources off', 'decentralized' as const, 'ok' as const],
  ])('does not ask Insight while %s', async (_name, mode, health) => {
    writeSourceMode(mode)
    const { txid, transport } = await pending({ instantLocked: true, otherNodesLocked: false })
    const insight = insightSaying(true)
    const core = clientOver(transport, undefined, 'ok', { says: insight, health })
    expect(instantLockView((await core.tx('mainnet', txid)).data!).state).toBe('claimed')
    expect(insight.tx).not.toHaveBeenCalled()
  })

  it('does not count the same node’s second answer as a second source', async () => {
    const { txid, transport } = await pending({ instantLocked: true })
    const oneNode: DapiTransport = {
      budget: transport.budget,
      stream: (...args) => transport.stream(...args),
      unary: async (...args) => ({ ...(await transport.unary(...args)), node: '203.0.113.7:443' }),
    }
    const tx = (await clientOver(oneNode).tx('mainnet', txid)).data!
    expect(instantLockView(tx)).toEqual({ state: 'claimed', source: 'dapi' })
  })

  it('does not count a node that answers with another transaction', async () => {
    const { txid, transport } = await pending({ instantLocked: true })
    const other = (await loadDapiManifest('mainnet')).entries.find(
      (e) => e.id === 'tx-coinbase',
    )!.txid!
    const lying = withSecondNode(transport, async (net, method, _request, opts) => {
      const decoy = toBinary(
        GetTransactionRequestSchema,
        create(GetTransactionRequestSchema, { id: other }),
      )
      const reply = await transport.unary(net, method, decoy, opts)
      const message = fromBinary(GetTransactionResponseSchema, reply.response)
      message.isInstantLocked = true
      return { ...reply, response: toBinary(GetTransactionResponseSchema, message) }
    })
    const tx = (await clientOver(lying).tx('mainnet', txid)).data!
    expect(instantLockView(tx).state).toBe('claimed')
  })

  it('waits a bounded time for a second node that never answers, then shows the claim', async () => {
    const { txid, transport } = await pending({ instantLocked: true })
    const silent = withSecondNode(
      transport,
      (_net, _method, _request, opts) =>
        new Promise((_, reject) => {
          opts?.signal?.addEventListener('abort', () =>
            reject(new SourceError({ source: 'dapi', kind: 'aborted', message: 'aborted' })),
          )
        }),
    )
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const core = clientOver(silent, undefined, 'ok', { says: insightSaying(), health: 'down' })
    const read = core.tx('mainnet', txid)
    let done = false
    void read.then(() => (done = true))
    await vi.advanceTimersByTimeAsync(SECOND_SOURCE_MS - 100)
    expect(done).toBe(false)
    await vi.advanceTimersByTimeAsync(200)
    expect(instantLockView((await read).data!)).toEqual({ state: 'claimed', source: 'dapi' })
  })

  it('fails the read only when the caller leaves while the second node is asked', async () => {
    const { txid, transport } = await pending({ instantLocked: true })
    const leaving = new AbortController()
    const silent = withSecondNode(transport, () => {
      queueMicrotask(() => leaving.abort())
      return new Promise(() => undefined)
    })
    const error = await clientOver(silent)
      .tx('mainnet', txid, leaving.signal)
      .catch((e: unknown) => e)
    expect(error).toMatchObject({ kind: 'aborted' })
  })

  it('remembers a lock two sources reported: it is not asked about again, nor taken back', async () => {
    const { txid, transport, asked } = await pending({ instantLocked: true })
    let othersDown = false
    const flaky = withSecondNode(transport, () =>
      othersDown ? Promise.reject(NODE_DOWN) : undefined,
    )
    const core = clientOver(flaky)
    expect(instantLockView((await core.tx('mainnet', txid)).data!).state).toBe('corroborated')
    expect(asked()).toBe(2)
    othersDown = true
    expect(instantLockView((await core.tx('mainnet', txid)).data!).state).toBe('corroborated')
    expect(asked()).toBe(3)
    const fresh = clientOver(withSecondNode(transport, () => Promise.reject(NODE_DOWN)))
    expect(instantLockView((await fresh.tx('mainnet', txid)).data!).state).toBe('claimed')
  })
})

describe('Hyphen standing in for DAPI @IN-05 @HY-07', () => {
  const txid = '8acce06e01135b73f1acc26c8cb1084917e9bcf4a83ef1d1068df96a7c427a90'
  const recorded = () =>
    JSON.parse(
      readFileSync(
        resolve(process.cwd(), `src/test/fixtures/http/hyphen/mainnet/tx__${txid}.json`),
        'utf8',
      ),
    ) as {
      body: { blockHeight: number | null; asOfHeight: number; live: { tags: { islock: boolean } } }
    }

  it('reads a lock Hyphen reports for a mined transaction that is not ChainLocked as its claim', async () => {
    const core = clientOver(transportSaying({ locked: false }), undefined, 'down')
    expect(instantLockView((await core.tx('mainnet', txid)).data!)).toEqual({
      state: 'claimed',
      source: 'hyphen',
    })
  })

  it('carries no InstantSend state once the block is final under Hyphen’s index', async () => {
    const core = clientOver(transportSaying({ locked: false }), undefined, 'down')
    const body = recorded().body
    body.asOfHeight = body.blockHeight! + 30
    server.use(http.get(`*/x/hy/mainnet/tx/${txid}`, () => HttpResponse.json(body)))
    const tx = (await core.tx('mainnet', txid)).data!
    expect(tx.isChainLocked).toBe(true)
    expect(tx).not.toHaveProperty('isInstantLocked')
    expect(instantLockView(tx)).toEqual({ state: 'settled' })
  })

  it('reads its true as one source’s claim and its false as not known while the transaction is pending', async () => {
    const core = clientOver(transportSaying({ locked: false }), undefined, 'down')
    const body = recorded().body
    body.blockHeight = null
    server.use(http.get(`*/x/hy/mainnet/tx/${txid}`, () => HttpResponse.json(body)))
    expect(instantLockView((await core.tx('mainnet', txid)).data!)).toEqual({
      state: 'claimed',
      source: 'hyphen',
    })
    body.live.tags.islock = false
    expect(instantLockView((await core.tx('mainnet', txid)).data!)).toEqual({ state: 'unknown' })
  })
})
