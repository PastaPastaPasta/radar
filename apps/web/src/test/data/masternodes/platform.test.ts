import { describe, expect, it } from 'vitest'
import { base58Encode } from '@/lib/base58'
import { hexToBytes } from '@/lib/hex'
import {
  buildEvoRows,
  evoFilterCounts,
  evoValueFilters,
  filterEvoRows,
  matchesValues,
  newestLastBlock,
  protxOfIdentity,
  sortEvoRows,
  splitEvoFilters,
  type EvoRow,
} from '@/data/masternodes/platform'
import { evoFilterSearch } from '@/data/masternodes/filter'
import type { MnRow } from '@/data/masternodes/rows'
import type { PeValidator } from '@/data/pe/schemas'
import type { RadarPlatform } from '@/data/radar/schemas'

const hex = (n: number) => n.toString(16).padStart(64, '0')

const mn = (n: number, over: Partial<MnRow> = {}): MnRow => ({
  protx: hex(n),
  type: 'evo',
  status: 'enabled',
  service: `10.0.0.${n}:9999`,
  host: `10.0.0.${n}`,
  registration: null,
  crawl: null,
  dapi: null,
  radar: null,
  ...over,
})

const radar = (n: number, over: Record<string, unknown> = {}) => ({
  protx: hex(n),
  service: `10.0.0.${n}:9999`,
  status: 'enabled',
  drive: '5.0.3',
  monthly: BigInt(n) * 100n,
  epoch_blocks: n,
  next: null,
  supports: null,
  vote: null,
  ...over,
})

const platform = (evonodes: unknown[]) => ({ evonodes }) as unknown as RadarPlatform
const validator = (n: number) => ({ proTxHash: hex(n), isActive: true }) as unknown as PeValidator

describe('buildEvoRows', () => {
  const rows = [mn(1), mn(2), mn(3, { status: 'pose-banned' }), mn(4, { type: 'regular' })]

  it('keeps only the evonodes', () => {
    expect(buildEvoRows(rows, {}).map((e) => e.protx)).toEqual([hex(1), hex(2), hex(3)])
  })

  it('joins Radar’s record by ProTx and takes its block count', () => {
    const [first, second] = buildEvoRows(rows, { platform: platform([radar(1)]) })
    expect(first).toMatchObject({ blocks: 1, radar: { drive: '5.0.3' } })
    expect(second).toMatchObject({ blocks: null, radar: null })
  })

  it('lets the SDK’s count win, and counts an evonode it names no block for as none', () => {
    const out = buildEvoRows(rows, {
      platform: platform([radar(1), radar(2)]),
      proposed: { asked: new Set([hex(1), hex(2)]), counts: new Map([[hex(1), 9n]]) },
    })
    expect(out[0]?.blocks).toBe(9)
    expect(out[1]?.blocks).toBe(0)
  })

  it('reads the validator set as active, queued or banned, and as unknown without it', () => {
    expect(buildEvoRows(rows, {}).map((e) => e.state)).toEqual([null, null, 'banned'])
    const states = buildEvoRows(rows, { validators: [validator(1)] }).map((e) => e.state)
    expect(states).toEqual(['active', 'queued', 'banned'])
  })
})

describe('protxOfIdentity', () => {
  const protx = 'd353cdcae53071401345c38ab482935cb62442be2174a1d3210ca356c9017eff'
  const identity = base58Encode(hexToBytes(protx))

  it('reads a base58 identity id as the ProTx it is made from', () => {
    expect(protxOfIdentity(identity)).toBe(protx)
  })

  it('refuses text that is not one', () => {
    expect(protxOfIdentity('hello')).toBeUndefined()
    expect(protxOfIdentity(protx)).toBeUndefined()
    expect(protxOfIdentity(`${identity}0`)).toBeUndefined()
  })
})

describe('filterEvoRows', () => {
  const REAL = 'd353cdcae53071401345c38ab482935cb62442be2174a1d3210ca356c9017eff'
  const evo = buildEvoRows([mn(1), mn(2), mn(3), mn(4), { ...mn(5), protx: REAL }], {
    platform: platform([
      radar(1, { next: 10, epoch_blocks: 0 }),
      radar(2, { next: null, epoch_blocks: 3, drive: '4.9.0' }),
      radar(3, { next: 5, epoch_blocks: 2, supports: 24, vote: 23 }),
      radar(4, { next: null, epoch_blocks: 0, supports: 24, vote: 24 }),
    ]),
  })
  const ids = (out: EvoRow[]) => out.map((e) => Number(`0x${e.protx}`))

  it('keeps those that proposed this epoch', () => {
    expect(ids(filterEvoRows(evo, { pf: 'proposed' }))).toEqual([2, 3])
  })

  it('keeps the enabled ones Radar sees no turn coming for', () => {
    expect(ids(filterEvoRows(evo, { pf: 'not-in-set' }))).toEqual([2, 4])
  })

  it('keeps those that support an upgrade and have not voted for it, only while a vote is open', () => {
    expect(ids(filterEvoRows(evo, { pf: 'vote-not-counted' }))).toEqual([])
    expect(ids(filterEvoRows(evo, { pf: 'vote-not-counted', candidate: 24 }))).toEqual([3])
  })

  it('searches ProTx, IP, Drive version and identity', () => {
    expect(ids(filterEvoRows(evo, { pf: 'all', q: '10.0.0.2' }))).toEqual([2])
    expect(ids(filterEvoRows(evo, { pf: 'all', q: '4.9' }))).toEqual([2])
    expect(ids(filterEvoRows(evo, { pf: 'all', q: hex(3).slice(-4) }))).toEqual([3])
    const identity = base58Encode(hexToBytes(REAL))
    expect(filterEvoRows(evo, { pf: 'all', q: identity }).map((e) => e.protx)).toEqual([REAL])
  })

  it('counts what each option would show', () => {
    expect(evoFilterCounts(evo, 24)).toEqual({
      all: 5,
      proposed: 2,
      'not-in-set': 2,
      'vote-not-counted': 1,
    })
  })
})

describe('records of single validators', () => {
  const queued = { proTxHash: hex(2), isActive: false, proposedBlocksAmount: 1585 } as PeValidator

  it('fill the totals of a queued evonode without putting it in a validator set', () => {
    const rows = buildEvoRows([mn(1), mn(2)], {
      validators: [validator(1)],
      records: [queued],
    })
    const two = rows.find((e) => e.protx === hex(2))!
    expect(two.validator?.proposedBlocksAmount).toBe(1585)
    expect(two.state).toBe('queued')
    expect(rows.find((e) => e.protx === hex(1))!.state).toBe('active')
  })

  it('leave a row alone that the active list already names', () => {
    const rows = buildEvoRows([mn(1)], {
      validators: [{ ...validator(1), proposedBlocksAmount: 7 }],
      records: [{ ...queued, proTxHash: hex(1), proposedBlocksAmount: 1 }],
    })
    expect(rows[0]!.validator?.proposedBlocksAmount).toBe(7)
  })
})

describe('sortEvoRows', () => {
  const evo = buildEvoRows([mn(1), mn(2), mn(3)], {
    platform: platform([radar(1), radar(3)]),
  })
  const ids = (out: EvoRow[]) => out.map((e) => Number(`0x${e.protx}`))

  it('sorts by earnings first, highest first, and leaves the unrecorded last', () => {
    expect(ids(sortEvoRows(evo, '-monthly'))).toEqual([3, 1, 2])
    expect(ids(sortEvoRows(evo, 'monthly'))).toEqual([1, 3, 2])
  })

  it('sorts the ProTx as plain hex', () => {
    const ids16 = ['0a1d', '001c', '0a5d'].map((h) => ({ ...mn(1), protx: h }))
    const out = sortEvoRows(buildEvoRows(ids16, {}), 'evonode')
    expect(out.map((e) => e.protx)).toEqual(['001c', '0a1d', '0a5d'])
  })

  it('falls back to the earnings order for a key the evonode table does not have', () => {
    expect(ids(sortEvoRows(evo, '-status'))).toEqual([3, 1, 2])
  })
})

describe('the Platform view’s value filters @PE-22', () => {
  const at = (day: string) => Date.parse(day)
  const pe = (n: number, blocks: number, height: number, time: string): PeValidator =>
    ({
      proTxHash: hex(n),
      isActive: n === 1,
      proposedBlocksAmount: blocks,
      lastProposedBlockHeader: { hash: hex(1000 + n), height, timestamp: at(time) },
    }) as unknown as PeValidator
  const evo = buildEvoRows([mn(1), mn(2), mn(3, { status: 'pose-banned' }), mn(4)], {
    validators: [pe(1, 500, 900, '2026-12-03T12:00:00Z')],
    records: [pe(2, 20, 400, '2026-12-01T23:59:59Z'), pe(3, 0, 10, '2026-11-01T00:00:00Z')],
  })
  const ids = (out: EvoRow[]) => out.map((e) => Number(`0x${e.protx}`))
  const only = (f: Parameters<typeof matchesValues>[1]) =>
    ids(evo.filter((e) => matchesValues(e, f)))

  it('reads the address forms, and drops a value that is not one', () => {
    expect(
      evoFilterSearch.parse({
        set: 'queued,active,nope',
        blocks: '10..',
        height: '..500',
        from: '2026-12-01',
        to: '2026-13-01',
        hash: 'AB'.repeat(32),
      }),
    ).toEqual({
      set: ['active', 'queued'],
      blocks: { min: 10 },
      height: { max: 500 },
      from: '2026-12-01',
      hash: 'ab'.repeat(32),
    })
    expect(evoFilterSearch.parse({ blocks: '9..1', hash: 'xyz' })).toEqual({})
  })

  it('keeps the set, the queue or the banned', () => {
    expect(only({ set: ['active'] })).toEqual([1])
    expect(only({ set: ['queued'] })).toEqual([2, 4])
    expect(only({ set: ['banned', 'active'] })).toEqual([1, 3])
  })

  it('keeps blocks proposed and the last block’s height within a range, both ends included', () => {
    expect(only({ blocks: { min: 20 } })).toEqual([1, 2])
    expect(only({ blocks: { max: 20 } })).toEqual([2, 3])
    expect(only({ height: { min: 10, max: 400 } })).toEqual([2, 3])
  })

  it('keeps a last block within the UTC days given, the last day whole', () => {
    expect(only({ from: '2026-12-01', to: '2026-12-01' })).toEqual([2])
    expect(only({ from: '2026-12-02' })).toEqual([1])
    expect(only({ to: '2026-11-30' })).toEqual([3])
  })

  it('finds the evonode whose last block has the hash', () => {
    expect(only({ hash: hex(1002) })).toEqual([2])
    expect(only({ hash: hex(9) })).toEqual([])
  })

  it('leaves out an evonode Platform Explorer has no word on', () => {
    expect(only({ blocks: { min: 0 } })).toEqual([1, 2, 3])
    expect(only({ from: '2000-01-01' })).toEqual([1, 2, 3])
  })

  it('names the filters in force, the date once for both its ends', () => {
    expect(evoValueFilters({})).toEqual([])
    expect(evoValueFilters({ set: [], to: '2026-12-01', hash: hex(1) })).toEqual(['date', 'hash'])
  })

  it('holds back a filter on what Platform Explorer has not answered, and applies DAPI’s PoSe-banned alone', () => {
    const f = { set: ['banned' as const], blocks: { min: 1 }, from: '2026-12-01' }
    expect(splitEvoFilters(f, { set: false, totals: false })).toEqual({
      applied: { set: ['banned'] },
      held: ['blocks', 'date'],
    })
    expect(
      splitEvoFilters({ set: ['banned', 'queued'] }, { set: false, totals: false }).held,
    ).toEqual(['set'])
    expect(
      splitEvoFilters({ set: ['queued'], blocks: { min: 1 } }, { set: true, totals: false }),
    ).toEqual({ applied: { set: ['queued'] }, held: ['blocks'] })
    expect(splitEvoFilters(f, { set: true, totals: true })).toEqual({ applied: f, held: [] })
  })

  it('applies the value filters with the presets and the search', () => {
    expect(ids(filterEvoRows(evo, { pf: 'all', values: { blocks: { min: 1 } } }))).toEqual([1, 2])
    expect(
      ids(filterEvoRows(evo, { pf: 'all', q: '10.0.0.2', values: { set: ['queued'] } })),
    ).toEqual([2])
  })

  it('reads how far Platform Explorer’s record runs from the newest last block', () => {
    expect(newestLastBlock(evo)).toBe(at('2026-12-03T12:00:00Z'))
    expect(newestLastBlock(buildEvoRows([mn(1)], {}))).toBeUndefined()
  })

  it('sorts by the last block and by blocks proposed, queued records included', () => {
    expect(ids(sortEvoRows(evo, '-last_block'))).toEqual([1, 2, 3, 4])
    expect(ids(sortEvoRows(evo, 'last_block'))).toEqual([3, 2, 1, 4])
    expect(ids(sortEvoRows(evo, 'blocks_total'))).toEqual([3, 2, 1, 4])
  })

  it('keeps the totals of an evonode that left the active set after the whole list was read', () => {
    const left = { ...pe(1, 500, 900, '2026-12-03T12:00:00Z'), isActive: true }
    const rows = buildEvoRows([mn(1), mn(2)], {
      // The active list, read again, no longer names evonode 1; the whole list, read before, names it as active.
      validators: [pe(2, 20, 400, '2026-12-01T23:59:59Z')],
      records: [left, pe(2, 20, 400, '2026-12-01T23:59:59Z')],
    })
    const one = rows.find((e) => e.protx === hex(1))!
    expect(one.state).toBe('queued')
    expect(one.validator?.proposedBlocksAmount).toBe(500)
    expect(
      rows.filter((e) => matchesValues(e, { blocks: { min: 100 } })).map((e) => e.protx),
    ).toEqual([hex(1)])
  })
})
