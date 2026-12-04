import { z } from 'zod'
import { zBigint, zCount, zHex64, zIsoDate } from '../../zod'

export const PeEpochSchema = z.object({
  number: z.number(),
  firstBlockHeight: zCount,
  firstCoreBlockHeight: z.number(),
  startTime: z.number(),
  endTime: z.number(),
  feeMultiplier: zCount.nullish(),
})

export type PeEpoch = z.output<typeof PeEpochSchema>

const BlockRefSchema = z.object({
  height: z.number(),
  hash: zHex64,
  timestamp: zIsoDate,
})

export const PeStatusSchema = z.object({
  epoch: PeEpochSchema,
  transactionsCount: z.number(),
  transfersCount: z.number(),
  dataContractsCount: z.number(),
  documentsCount: z.number(),
  identitiesCount: z.number(),
  totalCredits: zBigint,
  totalCollectedFeesDay: z.number().nullish(),
  network: z.string().nullish(),
  api: z.object({ version: z.string(), block: BlockRefSchema }),
  tenderdash: z.object({ version: z.string(), block: BlockRefSchema }),
  indexer: z.object({ status: z.string(), syncProgress: z.number() }),
  versions: z
    .object({
      software: z.object({
        dapi: z.string().nullish(),
        drive: z.string().nullish(),
        tenderdash: z.string().nullish(),
      }),
      protocol: z.object({
        tenderdash: z.object({ p2p: z.number().nullable(), block: z.number() }),
        drive: z.object({ latest: z.number(), current: z.number() }),
      }),
    })
    .nullish(),
})

export type PeStatus = z.output<typeof PeStatusSchema>

/** PE answers a 503 with only `{ error }` when its backend is down. */

export const PeStatusOrErrorSchema = z.union([PeStatusSchema, z.object({ error: z.unknown() })])

/** Masternode votes split by choice: towards an identity, abstain and lock. */
const PeVoteTallySchema = z.object({
  totalCountTowardsIdentity: z.number(),
  totalCountAbstain: z.number(),
  totalCountLock: z.number(),
})

/**
 * PE's activity in one epoch, counted from its index over blocks timed after the epoch's start and up to the next
 * epoch's start (the expected end while the epoch runs), so one block off the epoch's own range. `totalTxCount` counts
 * every state transition, failed ones included; the document, name and vote counts are transitions that succeeded.
 * `tps` divides the transitions by the whole window, so it is only an average once the epoch has ended. The top voted
 * resource is picked from the epoch's votes, but its tally counts its votes in every epoch.
 */
export const PeEpochDetailSchema = z.object({
  epoch: PeEpochSchema,
  tps: z.number().nullish(),
  totalCollectedFees: zBigint.nullish(),
  bestValidator: zHex64.nullish(),
  totalVotesCount: z.number().nullish(),
  totalTxCount: z.number().nullish(),
  totalCreatedDocumentsCount: z.number().nullish(),
  totalDeletedDocumentsCount: z.number().nullish(),
  totalRegisteredNamesCount: z.number().nullish(),
  totalContestedDocumentsCount: z.number().nullish(),
  avgBlockTime: z.number().nullish(),
  topVotedResource: PeVoteTallySchema.extend({
    resourceValue: z.array(z.unknown()).nullish(),
  }).nullish(),
  bestVoter: PeVoteTallySchema.extend({ identifier: z.string().nullish() }).nullish(),
})

export type PeEpochDetail = z.output<typeof PeEpochDetailSchema>
