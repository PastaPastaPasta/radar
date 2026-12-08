import type { NetworkId } from '@/lib/network'
import type { InstantLockSource } from './types'

/**
 * The InstantSend fields of a transaction whose block is not ChainLocked, from the source that answered. A lock is
 * one source's claim until `seconded`: a second, independent source reports it too.
 */
export function instantLockFields(
  isInstantLocked: boolean | undefined,
  source: InstantLockSource = 'dapi',
  seconded = false,
) {
  if (isInstantLocked) {
    return {
      isInstantLocked: true,
      ...(seconded ? {} : { instantLockClaim: 'one-node' as const }),
      instantLockSource: source,
    }
  }
  // Hyphen has no record of "no lock": its lock map is live state filled from the node's ZMQ feed while the daemon
  // runs, and empty after a restart or when the feed is off. Its `false` is therefore silence.
  return source === 'hyphen'
    ? { isInstantLocked: false, instantLockSource: source }
    : { isInstantLocked: false }
}

/**
 * Core prunes InstantSend locks this many blocks under the tip when ChainLocks are off: 24 on mainnet, 6 elsewhere.
 * On a network with ChainLocks it drops them once the block is ChainLocked instead.
 */
export const instantLockKeepDepth = (net: NetworkId) => (net === 'mainnet' ? 24 : 6)
