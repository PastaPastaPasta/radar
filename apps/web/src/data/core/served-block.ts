import type { NetworkId } from '@/lib/network'
import { dataClass, queryDefaults, viewKeys } from '../query'
import { core } from './client'

/** A block at or below the tip that nodes don't serve yet is asked for again this often, this many times. */
const NOT_YET_MS = 4_000
const NOT_YET_READS = 4
const NOT_YET = 'NotYet'

function notYet(): Error {
  const error = new Error('No node serves this block yet')
  error.name = NOT_YET
  return error
}

const base = () =>
  queryDefaults.queries as {
    retry: (failures: number, error: Error) => boolean
    retryDelay: (attempt: number, error: Error) => number
  }

/**
 * A block near the tip, read as soon as a node serves it. Its header comes first, so a block that is not there yet is
 * asked for again rather than taken as missing. The map's feed and the home map's pings share the entry.
 */
export function servedBlockQuery(net: NetworkId, height: number) {
  return {
    ...dataClass('live'),
    queryKey: viewKeys(net, 'map-block', { height }),
    queryFn: async ({ signal }: { signal: AbortSignal }) => {
      const got = await core.block(net, { height }, signal, { priority: 'prefetch' })
      if (got.data === null) throw notYet()
      return { ...got, data: got.data }
    },
    retry: (failures: number, error: Error) =>
      error.name === NOT_YET ? failures < NOT_YET_READS : base().retry(failures, error),
    retryDelay: (attempt: number, error: Error) =>
      error.name === NOT_YET ? NOT_YET_MS : base().retryDelay(attempt, error),
  }
}
