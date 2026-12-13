import { queryOptions } from '@tanstack/react-query'
import { z } from 'zod'
import type { NetworkId } from '@/lib/network'
import { fetchSourced } from '../http'
import { radarKeys } from '../query/keys'
import { dataClass } from '../query/stale'
import { zHex64 } from '../zod'

const scan = z.object({
  start: z.int().positive(),
  through: z.int().positive(),
  epoch: z.int().positive().optional(),
  hits: z.record(
    z.string(),
    z.object({ height: z.int().positive(), time: z.number().positive(), tx: zHex64.optional() }),
  ),
})
const journal = z.object({
  core: scan.optional(),
  platform: scan.optional(),
  coreError: z.boolean().optional(),
  platformError: z.boolean().optional(),
  updated: z.number().positive().optional(),
})
export type Journal = z.output<typeof journal>

export const upgradeJournal = (net: NetworkId) =>
  queryOptions({
    queryKey: radarKeys(net, 'upgrades'),
    queryFn: ({ signal }) =>
      fetchSourced({
        net,
        source: 'radar',
        url: '/x/upgrades/' + net,
        schema: journal,
        signal,
        asOf: (j, _res, now) => j.updated ?? now,
      }),
    ...dataClass('live'),
    refetchInterval: 60000,
  })
