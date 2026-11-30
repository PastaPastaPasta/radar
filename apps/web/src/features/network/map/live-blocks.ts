import { useQueries, useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { coreQueries } from '@/data/core/queries'
import type { MnRow } from '@/data/masternodes/rows'
import { radarQueries } from '@/data/radar/queries'
import { useRefetchOnRise } from '@/features/entity'
import type { NetworkId } from '@/lib/network'
import { byPayout, payeeOf, type Payee } from './payee'

/** How many of the newest blocks the feed shows. */
export const FEED_BLOCKS = 8

export interface LiveBlock {
  height: number
  /** ms; undefined until the block is read. */
  time: number | undefined
  /** Undefined until the block is read. */
  payee: Payee | undefined
  failed: boolean
}

export interface LiveBlocks {
  /** The live Core tip, which the shell's header stream keeps current. */
  tip: number | undefined
  /** Newest first. */
  blocks: LiveBlock[]
}

/**
 * The map's live part. The newest blocks, each with the masternode it paid, follow the tip as the shell's stream
 * raises it. Each new block also asks Radar's small status document again: when it names a finished crawl, every
 * older crawl document on the page is read again (`watchCrawls`), so the map moves to the new crawl within a block
 * instead of waiting out the five-minute poll of the 2 MB list.
 */
export function useLiveBlocks(
  net: NetworkId,
  rows: readonly MnRow[],
  enabled: boolean,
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
        : Array.from({ length: FEED_BLOCKS }, (_, i) => tip - i).filter((h) => h >= 0),
    [tip],
  )
  const reads = useQueries({
    queries: heights.map((height) => ({
      ...coreQueries.block(net, { height }, { priority: 'prefetch' }),
      enabled,
    })),
  })
  const payouts = useMemo(() => byPayout(rows), [rows])
  const blocks = heights.map((height, i): LiveBlock => {
    const q = reads[i]
    const b = q?.data?.data ?? undefined
    return {
      height,
      time: b?.time,
      payee: b ? payeeOf(b, payouts) : undefined,
      failed: q?.isError === true || q?.data?.data === null,
    }
  })
  return { tip, blocks }
}
