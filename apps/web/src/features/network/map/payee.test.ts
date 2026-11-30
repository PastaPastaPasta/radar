import { describe, expect, it } from 'vitest'
import type { DecodedBlock } from '@/data/core/types'
import { byPayout, payeeOf } from './payee'
import { row } from './test-rows'

const block = (...addresses: (string | undefined)[]): DecodedBlock =>
  ({
    hash: 'h',
    height: 10,
    txs: [{ outputs: addresses.map((address) => ({ value: 1n, scriptPubKey: '', address })) }],
  }) as unknown as DecodedBlock

describe('payeeOf', () => {
  const a = row('a', {}, { payout_address: 'Xa' })
  const b = row('b', {}, { payout_address: 'Xshared', city: 'Helsinki' })
  const c = row('c', {}, { payout_address: 'Xshared' })
  const payouts = byPayout([a, b, c, row('d', {}, null)])

  it('names the one masternode paid at a coinbase output, past the miner’s output', () => {
    expect(payeeOf(block('Xminer', undefined, 'Xa'), payouts)).toEqual({
      kind: 'one',
      row: a,
      address: 'Xa',
    })
  })

  it('says when several masternodes share the paid address', () => {
    const p = payeeOf(block('Xminer', 'Xshared'), payouts)
    expect(p.kind).toBe('shared')
    expect(p.kind === 'shared' && p.rows.map((r) => r.protx)).toEqual(['b', 'c'])
  })

  it('says it doesn’t know when no output goes to a listed payout address', () => {
    expect(payeeOf(block('Xminer'), payouts)).toEqual({ kind: 'unknown' })
    expect(payeeOf({ ...block(), txs: [] }, payouts)).toEqual({ kind: 'unknown' })
  })
})
