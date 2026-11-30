import { useQueries, useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { core } from '@/data/core/client'
import { coreQueries } from '@/data/core/queries'
import type { MnRow } from '@/data/masternodes/rows'
import { dataClass, queryDefaults, viewKeys } from '@/data/query'
import { radarQueries } from '@/data/radar/queries'
import { useRefetchOnRise } from '@/features/entity'
import type { NetworkId } from '@/lib/network'
import { byPayout, payeeOf, type Payee } from './payee'

/** A block at or below the tip that nodes don't serve yet is asked for again this often, this many times. */
const NOT_YET_MS = 4_000
const NOT_YET_READS = 4

class NotYet extends Error {
  constructor() {
    super('No node serves this block yet')
  }
}

const { retry: baseRetry, retryDelay: baseDelay } = queryDefaults.queries as {
  retry: (failures: number, error: Error) => boolean
  retryDelay: (attempt: number, error: Error) => number
}

export interface LiveBlock {
  height: number
  /** ms; undefined until the block is read. */
  time: number | undefined
  /** Undefined until the block and Radar's list are both read. */
  payee: Payee | undefined
  failed: boolean
}

export interface LiveBlocks {
  /** The live Core tip, which the shell's header stream keeps current. */
  tip: number | undefined
  /** Newest first. */
  blocks: LiveBlock[]
  /** The newest block seen paying each masternode since the page opened, by ProTx, kept after it leaves `blocks`. */
  paid: ReadonlyMap<string, number>
}

/**
 * The map's live part. The newest `count` blocks, each with the masternode it paid, follow the tip as the shell's
 * stream raises it. Each new block also asks Radar's small status document again: when it names a finished crawl,
 * every older crawl document on the page is read again (`watchCrawls`), so the map moves to the new crawl within a
 * block instead of waiting out the five-minute poll of the 2 MB list. `rows` is undefined until that list is read,
 * and no payee is named before then.
 */
export function useLiveBlocks(
  net: NetworkId,
  rows: readonly MnRow[] | undefined,
  { count, enabled }: { count: number; enabled: boolean },
): LiveBlocks {
  const tipQ = useQuery({ ...coreQueries.tip(net), enabled })
  const tip = tipQ.data?.data.height
  const status = radarQueries.status(net)
  useQuery({ ...status, enabled })
  useRefetchOnRise(net, enabled ? tip : undefined, { keys: [status.queryKey] })

  const heights = useMemo(
    () =>
      tip === undefined
        ? []
        : Array.from({ length: count }, (_, i) => tip - i).filter((h) => h >= 0),
    [tip, count],
  )
  const reads = useQueries({
    queries: heights.map((height) => ({
      ...dataClass('live'),
      // Its own entry: here a missing block is one a node doesn't serve yet (its header came first), not a miss.
      queryKey: viewKeys(net, 'map-block', { height }),
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const got = await core.block(net, { height }, signal, { priority: 'prefetch' })
        if (got.data === null) throw new NotYet()
        return { ...got, data: got.data }
      },
      retry: (failures: number, error: Error) =>
        error instanceof NotYet ? failures < NOT_YET_READS : baseRetry(failures, error),
      retryDelay: (attempt: number, error: Error) =>
        error instanceof NotYet ? NOT_YET_MS : baseDelay(attempt, error),
      enabled,
    })),
  })
  const payouts = useMemo(() => (rows ? byPayout(rows) : undefined), [rows])
  const blocks = heights.map((height, i): LiveBlock => {
    const q = reads[i]
    const block = q?.data?.data
    return {
      height,
      time: block?.time,
      payee: block && payouts ? payeeOf(block, payouts) : undefined,
      failed: q?.isError === true,
    }
  })

  const seen = blocks
    .flatMap((b) => (b.payee?.kind === 'one' ? [`${b.payee.row.protx}@${String(b.height)}`] : []))
    .join(' ')
  const [paid, setPaid] = useState<{
    net: NetworkId
    seen: string
    by: ReadonlyMap<string, number>
  }>(() => ({ net, seen: '', by: new Map() }))
  let current = paid
  if (paid.net !== net || paid.seen !== seen) {
    const by = new Map(paid.net === net ? paid.by : [])
    for (const pair of seen ? seen.split(' ') : []) {
      const [protx, at] = pair.split('@') as [string, string]
      if ((by.get(protx) ?? -1) < Number(at)) by.set(protx, Number(at))
    }
    current = { net, seen, by }
    setPaid(current)
  }
  return { tip, blocks, paid: current.by }
}
