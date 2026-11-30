import type { DecodedBlock } from '@/data/core/types'
import type { MnRow } from '@/data/masternodes/rows'

/** Who a block paid, as far as Radar's list can tell from the coinbase's outputs. */
export type Payee =
  /** One listed masternode pays out to the address the coinbase paid. */
  | { kind: 'one'; row: MnRow }
  /** Several listed masternodes share the paid address and the list can't tell which; `rows` are all of them. */
  | { kind: 'shared'; rows: MnRow[] }
  /** No output goes to a payout address Radar lists. */
  | { kind: 'unknown' }

/** Every enabled crawled masternode by the address it is paid at: a PoSe-banned one is not paid. */
export function byPayout(rows: readonly MnRow[]): Map<string, MnRow[]> {
  const m = new Map<string, MnRow[]>()
  for (const r of rows) {
    const a = r.crawl?.payout_address
    if (!a || r.status !== 'enabled') continue
    const list = m.get(a)
    if (list) list.push(r)
    else m.set(a, [r])
  }
  return m
}

/**
 * The masternode a block paid: the coinbase output whose address an enabled masternode is paid at. Core pays one
 * masternode a block (an evonode four in a row). The first output is the miner's, so it names the payee only when no
 * later output does. Of masternodes sharing the address, the one the crawl saw paid at this very height is it.
 */
export function payeeOf(block: DecodedBlock, payouts: ReadonlyMap<string, MnRow[]>): Payee {
  const outputs = block.txs[0]?.outputs ?? []
  const matched = outputs
    .map((o) => (o.address ? payouts.get(o.address) : undefined))
    .filter((rows): rows is MnRow[] => rows !== undefined && rows.length > 0)
  const rows =
    matched.length > 1 && payouts.get(outputs[0]?.address ?? '') === matched[0]
      ? matched[1]
      : matched[0]
  if (!rows) return { kind: 'unknown' }
  if (rows.length === 1) return { kind: 'one', row: rows[0]! }
  const seen = rows.filter((r) => r.crawl?.last_paid_height === block.height)
  return seen.length === 1 ? { kind: 'one', row: seen[0]! } : { kind: 'shared', rows }
}
