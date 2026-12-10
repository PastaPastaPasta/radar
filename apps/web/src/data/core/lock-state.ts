import type { DecodedTx, InstantLockSource } from './types'

type LockFacts = Pick<
  DecodedTx,
  | 'height'
  | 'confirmations'
  | 'isChainLocked'
  | 'chainLockClaim'
  | 'isInstantLocked'
  | 'instantLockClaim'
  | 'instantLockSource'
  | 'instantLockKeepDepth'
>

/**
 * - `settled`: the transaction's block is ChainLocked (or, on a network without ChainLocks, buried past the depth at
 *   which nodes prune locks). Its InstantSend lock no longer matters and nothing about it is shown.
 * - `none`: pending or mined, not settled, and the node that answered reports no lock.
 * - `claimed`: one source reports a lock; no second source has agreed.
 * - `corroborated`: two independent sources report the lock, so it carries no claim.
 * - `unknown`: the only answer came from Hyphen, which can't tell "no lock" from "not tracked".
 */
export type InstantLockState = 'settled' | 'none' | 'claimed' | 'corroborated' | 'unknown'

export interface InstantLockView {
  state: InstantLockState
  /** Who reports the lock; set for `claimed` and `corroborated`. */
  source?: InstantLockSource
}

/**
 * Whether InstantSend still says anything about this transaction. A ChainLock one node reports counts as a
 * ChainLock here: the lock state is dropped a moment early at worst, and never shown where nodes have pruned it.
 */
function isSettled(tx: LockFacts): boolean {
  if (tx.height === undefined) return false
  if (tx.isChainLocked === true || tx.chainLockClaim !== undefined) return true
  return (
    tx.instantLockKeepDepth !== undefined &&
    tx.confirmations !== undefined &&
    tx.confirmations >= tx.instantLockKeepDepth
  )
}

/** The one answer every surface shows (settlement step, header chip, hover card). */
export function instantLockView(tx: LockFacts): InstantLockView {
  if (isSettled(tx)) return { state: 'settled' }
  if (tx.isInstantLocked === true) {
    return {
      state: tx.instantLockClaim === undefined ? 'corroborated' : 'claimed',
      source: tx.instantLockSource ?? 'dapi',
    }
  }
  return { state: tx.instantLockSource === 'hyphen' ? 'unknown' : 'none' }
}

/**
 * True while a transaction is not mined and a DAPI node's next answer may still move its lock on: no lock yet, or a
 * lock only one node reports. The masternodes lock a transaction within seconds, so the page looks again soon.
 */
export function awaitsInstantLock(tx: LockFacts): boolean {
  if (tx.height !== undefined) return false
  const view = instantLockView(tx)
  return view.state === 'none' || (view.state === 'claimed' && view.source === 'dapi')
}
