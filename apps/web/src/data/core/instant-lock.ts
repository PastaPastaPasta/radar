import { txidOfBytes } from '@/lib/core/verify'
import type { NetworkId } from '@/lib/network'
import type { DapiCallOptions, DapiRpc } from '../dapi-core'
import { abortedError, isSourceError } from '../errors'

/** How long each second source has to answer. Past it the lock stays one node's claim until the next read. */
export const SECOND_SOURCE_MS = 1_500
/** Nodes asked after the first: one that has not heard of a fresh lock yet says "no" for a second or two. */
const SECOND_NODES = 2
const UNNAMED = 'unknown'

/** Insight's transaction read, whose `txlock` is its lock flag. */
type InsightTx = (
  net: NetworkId,
  txid: string,
  signal?: AbortSignal,
) => Promise<{ data: { txlock?: boolean | null } | null }>

/** Locks a second source has already reported, per pool of nodes: they are not asked about again. */
const seconded = new WeakMap<DapiRpc, Set<string>>()

/** Runs `run` for at most `SECOND_SOURCE_MS`, or until the caller leaves; either way it rejects as aborted. */
function bounded<T>(
  signal: AbortSignal | undefined,
  run: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const ctrl = new AbortController()
  return new Promise<T>((resolve, reject) => {
    const stop = () => {
      ctrl.abort()
      reject(abortedError('dapi'))
    }
    const timer = setTimeout(stop, SECOND_SOURCE_MS)
    signal?.addEventListener('abort', stop, { once: true })
    run(ctrl.signal)
      .then(resolve, reject)
      .finally(() => {
        clearTimeout(timer)
        signal?.removeEventListener('abort', stop)
      })
  })
}

async function anotherNodeAgrees(
  rpc: DapiRpc,
  net: NetworkId,
  txid: string,
  first: string | undefined,
  outer: AbortSignal | undefined,
  priority: DapiCallOptions['priority'],
): Promise<boolean> {
  const avoidNodes = first ? [first] : []
  return bounded(outer, async (signal) => {
    for (let asked = 0; asked < SECOND_NODES; asked++) {
      let node: string | undefined
      try {
        const answer = await rpc.transaction(net, txid, { signal, priority, avoidNodes })
        node = answer.node
        // A pool with no other node hands the first one back, and its second answer is no second claimant.
        if ((node ?? UNNAMED) === (first ?? UNNAMED)) return false
        const { isInstantLocked, transaction } = answer.message
        if (isInstantLocked && txidOfBytes(transaction) === txid) return true
      } catch (e) {
        if (signal.aborted) throw e
        node = isSourceError(e) ? e.node : undefined
      }
      if (!node) return false
      avoidNodes.push(node)
    }
    return false
  })
}

/**
 * Whether a second, independent source also reports the InstantSend lock that `first` (a DAPI node) reported for
 * `txid`: another DAPI node, or Insight (`insight`, false where it may not be asked) when no other node says so.
 * Like a ChainLock, a lock is one node's claim until two claimants agree. Nothing here fails the read: a source that
 * is slow, down or silent leaves the claim as it was, and only the caller leaving is an error. A lock two sources
 * reported is remembered while the page is open, so it is not taken back when a later second read fails.
 */
export async function instantLockSeconded(
  rpc: DapiRpc,
  insight: false | { tx: InsightTx },
  net: NetworkId,
  txid: string,
  first: string | undefined,
  signal?: AbortSignal,
  priority?: DapiCallOptions['priority'],
): Promise<boolean> {
  let known = seconded.get(rpc)
  if (!known) seconded.set(rpc, (known = new Set<string>()))
  const key = `${net}:${txid}`
  if (known.has(key)) return true
  const asks = [
    () => anotherNodeAgrees(rpc, net, txid, first, signal, priority),
    ...(insight
      ? [
          () =>
            bounded(signal, (s) => insight.tx(net, txid, s).then((r) => r.data?.txlock === true)),
        ]
      : []),
  ]
  for (const ask of asks) {
    if (signal?.aborted) throw abortedError('dapi')
    if (await ask().catch(() => false)) {
      known.add(key)
      return true
    }
  }
  if (signal?.aborted) throw abortedError('dapi')
  return false
}
