import { describe, expect, it } from 'vitest'
import type { PeContestedResource } from '@/data/pe/schemas'
import { DPNS, POLL_BUCKETS } from '@/data/query/prefetch/p-vote'
import type { VotePollsByEndDateDto } from '@/data/sdk/methods'
import { contestOpen, openPolls } from './shared'

const dpnsPoll = (label: string) => ({
  contractId: DPNS.contractId(),
  documentTypeName: DPNS.type,
  indexName: DPNS.index,
  indexValues: [DPNS.tld, label],
})
const proposalPoll = { contractId: '', documentTypeName: '', indexName: '', indexValues: [] }

const peRow = (label: string, finished: boolean): PeContestedResource => ({
  resourceValue: [DPNS.tld, label],
  indexName: DPNS.index,
  dataContractIdentifier: DPNS.contractId(),
  documentTypeName: DPNS.type,
  timestamp: Date.UTC(2026, 11, 11, 10, 54),
  endTimestamp: Date.UTC(2026, 11, 25, 10, 54),
  finished,
})

const sdkEnd = Date.UTC(2026, 11, 19, 7, 57)
const testnetPolls: VotePollsByEndDateDto[] = [
  { timestampMs: Date.UTC(2026, 11, 23, 20, 59), polls: [proposalPoll] },
  { timestampMs: Date.UTC(2026, 11, 23, 21, 8), polls: [proposalPoll] },
]
const fullPolls: VotePollsByEndDateDto[] = Array.from({ length: POLL_BUCKETS }, (_, i) => ({
  timestampMs: sdkEnd + i,
  polls: [dpnsPoll(i === 0 ? 'quadrat' : `name${i}`)],
}))

describe('open contests from the poll tree', () => {
  it('counts only DPNS contests, and knows a short answer holds every open poll', () => {
    expect(openPolls(testnetPolls)).toMatchObject({ count: 0, complete: true })
    expect(openPolls(fullPolls)).toMatchObject({ count: POLL_BUCKETS, complete: false })
  })

  it('takes an answer as cut short once it holds as many polls as the limit, however they share end times', () => {
    const shared: VotePollsByEndDateDto[] = Array.from({ length: POLL_BUCKETS / 4 }, (_, i) => ({
      timestampMs: sdkEnd + i,
      polls: [dpnsPoll(`a${i}`), dpnsPoll(`b${i}`), dpnsPoll(`c${i}`), proposalPoll],
    }))
    expect(openPolls(shared)).toMatchObject({ count: (POLL_BUCKETS / 4) * 3, complete: false })
  })

  it('takes a contest Platform Explorer calls active as finished when a whole poll tree leaves it out', () => {
    expect(contestOpen(peRow('test1ngc0n', false), openPolls(testnetPolls))).toEqual({
      open: false,
      endsAt: undefined,
    })
  })

  it('takes the end time from the poll tree for a contest it lists', () => {
    expect(contestOpen(peRow('quadrat', false), openPolls(fullPolls))).toEqual({
      open: true,
      endsAt: sdkEnd,
    })
  })

  it('keeps Platform Explorer’s word when the poll tree may have left a contest out, or isn’t read yet', () => {
    const row = peRow('later', false)
    expect(contestOpen(row, openPolls(fullPolls))).toEqual({ open: true, endsAt: row.endTimestamp })
    expect(contestOpen(row, undefined)).toEqual({ open: true, endsAt: row.endTimestamp })
    const done = peRow('done', true)
    expect(contestOpen(done, openPolls(testnetPolls))).toEqual({
      open: false,
      endsAt: done.endTimestamp,
    })
  })

  it('leaves contests outside DPNS to Platform Explorer', () => {
    const row = { ...peRow('x', false), documentTypeName: 'electedCharter' }
    expect(contestOpen(row, openPolls(testnetPolls)).open).toBe(true)
  })
})
