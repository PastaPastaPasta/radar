/** Drive's withdrawal statuses. */
export const QUEUED = 0
export const POOLED = 1
export const BROADCAST = 2
export const COMPLETE = 3
export const EXPIRED = 4
export const STATUSES = [QUEUED, POOLED, BROADCAST, COMPLETE, EXPIRED] as const

/** Core refuses a signed withdrawal 48 blocks after the height it was signed at, so it is in one of those or in none. */
export const BLOCKS_SEARCHED = 48

export const num = (v: unknown): number | undefined =>
  typeof v === 'bigint' || typeof v === 'number' ? Number(v) : undefined

const credits = (v: unknown): string | undefined => {
  if (typeof v === 'bigint') return v.toString()
  if (typeof v === 'number' && Number.isSafeInteger(v)) return String(v)
  if (typeof v === 'string' && /^\d+$/.test(v)) return v.replace(/^0+(?=\d)/, '')
  return undefined
}

/**
 * The one withdrawal a transition made, among the documents its identity made at the same block time. An identity can
 * send several withdrawals in one block, so the amount has to tell them apart: with none or more than one left there
 * is no claim to make.
 */
export function pickWithdrawal<M extends { document: { data: Record<string, unknown> } }>(
  found: readonly M[],
  amount: unknown,
): M | undefined {
  const sent = credits(amount)
  const matches =
    sent === undefined ? found : found.filter((x) => credits(x.document.data.amount) === sent)
  return matches.length === 1 ? matches[0] : undefined
}

interface BlockRead<S> {
  txs: readonly { txid: string; payload?: Record<string, unknown> | null }[]
  stamp: S
}

export type AssetUnlockSearch<S> =
  | { kind: 'found'; txid: string; height: number; stamp: S }
  /** Core's chain ends before the transaction turned up: it is not mined yet. */
  | { kind: 'tip'; height: number }
  | { kind: 'missing' }

/**
 * The Core transaction that pays a withdrawal: the asset unlock with the withdrawal's index, in a block after the one
 * it was signed at. `read` answers `null` for a height Core has not reached, and throws when Core cannot be read.
 */
export async function findAssetUnlock<S>(
  read: (height: number) => Promise<BlockRead<S> | null>,
  index: number,
  signed: number,
  span = BLOCKS_SEARCHED,
): Promise<AssetUnlockSearch<S>> {
  for (let height = signed + 1; height <= signed + span; height++) {
    const block = await read(height)
    if (!block) return { kind: 'tip', height }
    const tx = block.txs.find(
      (x) => x.payload?.kind === 'assetUnlockTx' && num(x.payload.index) === index,
    )
    if (tx) return { kind: 'found', txid: tx.txid, height, stamp: block.stamp }
  }
  return { kind: 'missing' }
}
