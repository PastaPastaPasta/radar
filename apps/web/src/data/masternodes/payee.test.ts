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
    expect(payeeOf(block('Xminer', undefined, 'Xa'), payouts)).toEqual({ kind: 'one', row: a })
  })

  it('says when several masternodes share the paid address', () => {
    const p = payeeOf(block('Xminer', 'Xshared'), payouts)
    expect(p.kind).toBe('shared')
    expect(p.kind === 'shared' && p.rows.map((r) => r.protx)).toEqual(['b', 'c'])
  })

  it('takes the masternode the crawl saw paid at the height, of several sharing the address', () => {
    const paid = row('e', {}, { payout_address: 'Xshared', last_paid_height: 10 })
    expect(payeeOf(block('Xshared'), byPayout([b, c, paid]))).toEqual({ kind: 'one', row: paid })
  })

  it('leaves out PoSe-banned masternodes, which are not paid', () => {
    const banned = row('f', { status: 'pose-banned' }, { payout_address: 'Xa' })
    expect(payeeOf(block('Xa'), byPayout([a, banned]))).toEqual({ kind: 'one', row: a })
  })

  it('names a later output over the miner’s when both go to a listed address', () => {
    expect(payeeOf(block('Xa', 'Xshared'), payouts).kind).toBe('shared')
    expect(payeeOf(block('Xa'), payouts)).toEqual({ kind: 'one', row: a })
  })

  it('says it doesn’t know when no output goes to a listed payout address', () => {
    expect(payeeOf(block('Xminer'), payouts)).toEqual({ kind: 'unknown' })
    expect(payeeOf({ ...block(), txs: [] }, payouts)).toEqual({ kind: 'unknown' })
  })
})
