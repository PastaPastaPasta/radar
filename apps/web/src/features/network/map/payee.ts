import type { DecodedBlock } from '@/data/core/types'
import type { MnRow } from '@/data/masternodes/rows'

/** Who a block paid, as far as Radar's list can tell from the coinbase's outputs. */
export type Payee =
  /** One listed masternode pays out to the address the coinbase paid. */
  | { kind: 'one'; row: MnRow; address: string }
  /** Several listed masternodes share the paid address; `rows` are all of them. */
  | { kind: 'shared'; rows: MnRow[]; address: string }
  /** No output goes to a payout address Radar lists. */
  | { kind: 'unknown' }

/** Every crawled masternode by the address it is paid at. */
export function byPayout(rows: readonly MnRow[]): Map<string, MnRow[]> {
  const m = new Map<string, MnRow[]>()
  for (const r of rows) {
    const a = r.crawl?.payout_address
    if (!a) continue
    const list = m.get(a)
    if (list) list.push(r)
    else m.set(a, [r])
  }
  return m
}

/**
 * The masternode a block paid: the coinbase output whose address a listed masternode is paid at. Core pays one
 * masternode a block (an evonode four in a row), so the first such output names it; the coinbase's other outputs
 * (the miner, an operator's share, a superblock's proposals) go to addresses no masternode is listed at.
 */
export function payeeOf(block: DecodedBlock, payouts: ReadonlyMap<string, MnRow[]>): Payee {
  const coinbase = block.txs[0]
  for (const out of coinbase?.outputs ?? []) {
    const rows = out.address ? payouts.get(out.address) : undefined
    if (!rows?.length) continue
    return rows.length === 1
      ? { kind: 'one', row: rows[0]!, address: out.address! }
      : { kind: 'shared', rows, address: out.address! }
  }
  return { kind: 'unknown' }
}
