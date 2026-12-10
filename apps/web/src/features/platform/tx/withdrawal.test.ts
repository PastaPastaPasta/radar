import { describe, expect, it } from 'vitest'
import { COMPLETE, BROADCAST, findAssetUnlock, pickWithdrawal } from './withdrawal'

const doc = (id: string, amount: unknown) => ({ id, data: { amount } })

describe('pickWithdrawal', () => {
  it('takes the only withdrawal the identity made at that time', () => {
    const only = { document: doc('a', 190000n), status: COMPLETE }
    expect(pickWithdrawal([only], 190000)).toBe(only)
    expect(pickWithdrawal([only], '190000')).toBe(only)
    expect(pickWithdrawal([only], undefined)).toBe(only)
  })

  it('tells two withdrawals of one block apart by their amounts', () => {
    const first = { document: doc('a', 190000n), status: COMPLETE }
    const second = { document: doc('b', 250000n), status: BROADCAST }
    expect(pickWithdrawal([first, second], 250000)).toBe(second)
    expect(pickWithdrawal([first, second], 190000n)).toBe(first)
  })

  it('makes no claim when none matches or more than one does', () => {
    const first = { document: doc('a', 190000n), status: COMPLETE }
    const twin = { document: doc('b', 190000n), status: COMPLETE }
    expect(pickWithdrawal([], 190000)).toBeUndefined()
    expect(pickWithdrawal([first], 5)).toBeUndefined()
    expect(pickWithdrawal([first, twin], 190000)).toBeUndefined()
    expect(pickWithdrawal([first, twin], undefined)).toBeUndefined()
  })
})

describe('findAssetUnlock', () => {
  const unlock = (txid: string, index: number) => ({
    txid,
    payload: { kind: 'assetUnlockTx', index: BigInt(index) },
  })
  const chain = (blocks: Record<number, { txid: string; payload?: unknown }[]>) => {
    const asked: number[] = []
    const read = (height: number) => {
      asked.push(height)
      const txs = blocks[height]
      return Promise.resolve(txs ? { txs: txs as never, stamp: `block ${String(height)}` } : null)
    }
    return { read, asked }
  }

  it('finds the unlock with the withdrawal index in a block after the one it was signed at', async () => {
    const { read, asked } = chain({
      100: [unlock('signed-height', 7)],
      101: [{ txid: 'coinbase' }, unlock('other', 6)],
      102: [{ txid: 'coinbase' }, unlock('paid', 7)],
    })
    expect(await findAssetUnlock(read, 7, 100)).toEqual({
      kind: 'found',
      txid: 'paid',
      height: 102,
      stamp: 'block 102',
    })
    expect(asked).toEqual([101, 102])
  })

  it('says the chain ended when Core has not mined it yet', async () => {
    const { read } = chain({ 101: [{ txid: 'coinbase' }] })
    expect(await findAssetUnlock(read, 7, 100)).toEqual({ kind: 'tip', height: 102 })
  })

  it('says it is missing only after every block Core could have mined it in', async () => {
    const { read, asked } = chain(
      Object.fromEntries(Array.from({ length: 60 }, (_, i) => [101 + i, [{ txid: 'coinbase' }]])),
    )
    expect(await findAssetUnlock(read, 7, 100)).toEqual({ kind: 'missing' })
    expect(asked).toHaveLength(48)
    expect(asked.at(-1)).toBe(148)
  })

  it('does not turn a failed read into an answer', async () => {
    const read = () => Promise.reject(new Error('Core is down'))
    await expect(findAssetUnlock(read, 7, 100)).rejects.toThrow('Core is down')
  })
})
