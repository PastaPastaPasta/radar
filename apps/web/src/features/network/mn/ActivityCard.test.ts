import { describe, expect, it } from 'vitest'
import type { PeBlockSummary } from '@/data/pe/schemas'
import { ACTIVITY_PAGE, activityQuery, countState, moreBlocks, withAllTxs } from './ActivityCard'

const block = (txs: number) => ({ header: {}, txs: Array.from({ length: txs }, (_, i) => i) })
const page = (blocks: number[]) => ({
  items: blocks.map(block) as unknown as PeBlockSummary[],
  total: 10_000,
})

describe('activity lists', () => {
  it('asks for the newest rows first, naming the page only after the first', () => {
    expect(activityQuery(1)).toEqual({ limit: ACTIVITY_PAGE, order: 'desc' })
    expect(activityQuery(3, { voter_identity: 'x' })).toEqual({
      limit: ACTIVITY_PAGE,
      order: 'desc',
      page: 3,
      voter_identity: 'x',
    })
  })

  it('reads on past a page of blocks whose transitions used up its rows', () => {
    expect(moreBlocks(page([2, ...Array<number>(23).fill(0)]))).toBe(true)
    expect(moreBlocks(page(Array<number>(25).fill(1)))).toBe(true)
  })

  it('stops at a page with fewer rows than the limit', () => {
    expect(moreBlocks(page(Array<number>(24).fill(0)))).toBe(false)
    expect(moreBlocks(page([]))).toBe(false)
  })

  it('shows a block split across two pages with the transitions of both', () => {
    const at = (height: number, txs: string[]) =>
      ({ header: { height }, txs }) as unknown as PeBlockSummary
    const pages = [
      { data: { data: { items: [at(9, []), at(8, ['a'])] } } },
      { data: { data: { items: [at(8, ['b']), at(7, ['c'])] } } },
      { data: undefined },
    ] as unknown as Parameters<typeof withAllTxs>[1]
    const rows = withAllTxs([at(9, []), at(8, ['a']), at(7, ['c'])], pages)
    expect(rows.map((b) => b.txs)).toEqual([[], ['a', 'b'], ['c']])
  })

  it('keeps a split block’s transitions after its first page leaves the window', () => {
    const at = (height: number, txs: string[]) =>
      ({ header: { height }, txs }) as unknown as PeBlockSummary
    const seen = new Map<number, Set<unknown>>()
    const first = [{ data: { data: { items: [at(8, ['a'])] } } }] as unknown as Parameters<
      typeof withAllTxs
    >[1]
    const second = [{ data: { data: { items: [at(8, ['b'])] } } }] as unknown as Parameters<
      typeof withAllTxs
    >[1]
    withAllTxs([at(8, ['a'])], first, seen)
    expect(withAllTxs([at(8, ['b'])], second, seen)[0]!.txs).toEqual(['a', 'b'])
  })

  it('counts a list with no total by its first page’s rows, as a lower bound', () => {
    const data = (items: unknown[], total?: number) =>
      ({ data: { items, ...(total === undefined ? {} : { total }) } }) as never
    expect(countState({ isError: false, data: undefined }, true)).toEqual({ kind: 'loading' })
    expect(countState({ isError: false, data: data([]) }, true)).toEqual({
      kind: 'n',
      n: 0,
      atLeast: false,
    })
    expect(countState({ isError: false, data: data([1, 2]) }, true)).toEqual({
      kind: 'n',
      n: 2,
      atLeast: true,
    })
    expect(countState({ isError: false, data: data([1], 9) }, true)).toEqual({
      kind: 'n',
      n: 9,
      atLeast: false,
    })
    expect(countState({ isError: true, data: undefined }, true)).toEqual({ kind: 'failed' })
  })
})
