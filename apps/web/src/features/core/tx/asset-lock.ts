import { useQueries, useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { stampOf } from '@/data/envelope'
import { useDecentralizedOnly } from '@/data/health'
import { peQueries } from '@/data/pe/queries'
import type { PeTransaction } from '@/data/pe/schemas'
import { peTypeNumber } from '@/data/pe/transitions-query'
import type { StateTransitionDecodedDto } from '@/data/sdk/methods/p-blocks'
import { sdkQueries } from '@/data/sdk/queries'
import { useNetwork } from '@/features/entity'
import { hexToBytes } from '@/lib/hex'
import { isDevnet } from '@/lib/network'
import { fundingOf, isRecord } from '@/lib/transition-fields'

const HOUR = 3_600_000
export const FUNDING_TYPES = [
  'identity-create',
  'identity-top-up',
  'address-funding-from-asset-lock',
  'shield-from-asset-lock',
] as const
const typeNumbers = FUNDING_TYPES.map((type) => String(peTypeNumber(type)))

export function fundingCandidates(rows: PeTransaction[], txid: string) {
  const outpoint = String.fromCharCode(...hexToBytes(txid).reverse())
  return rows.filter((row) => {
    if (row.status !== 'SUCCESS' || !row.data) return false
    try {
      return atob(row.data).includes(outpoint)
    } catch {
      return false
    }
  })
}

export function matchFunding(
  row: PeTransaction,
  decoded: StateTransitionDecodedDto,
  txid: string,
  count: number,
) {
  const type = FUNDING_TYPES.find((name) => peTypeNumber(name) === decoded.typeNumber)
  if (
    !type ||
    row.status !== 'SUCCESS' ||
    decoded.hash.toLowerCase() !== row.hash ||
    !isRecord(decoded.body)
  )
    return
  const proof = fundingOf(decoded.body.assetLockProof)
  const index = proof?.vout
  if (
    proof?.txid !== txid ||
    index === undefined ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= count
  )
    return
  const balance = decoded.body.valueBalance
  const amount =
    typeof balance === 'number' && Number.isSafeInteger(balance) && balance >= 0
      ? BigInt(balance)
      : row.amount
  const fee =
    row.gasUsed != null && Number.isSafeInteger(row.gasUsed) && row.gasUsed > 0
      ? BigInt(row.gasUsed)
      : undefined
  return { index, type, hash: row.hash, height: row.blockHeight, amount, fee }
}

export function useAssetLock(txid: string, count: number, time: number | undefined) {
  const net = useNetwork()
  const off = useDecentralizedOnly()
  const enabled =
    !off && !isDevnet(net) && count > 0 && time !== undefined && Math.abs(time) < 8.64e15 - HOUR
  const list = useQuery({
    ...peQueries.transactions(net, {
      transaction_type: typeNumbers,
      status: 'SUCCESS',
      limit: 50,
      timestamp_start: enabled ? new Date(time - HOUR).toISOString() : undefined,
      timestamp_end: enabled ? new Date(time + HOUR).toISOString() : undefined,
    }),
    enabled,
    refetchInterval: (query) =>
      enabled &&
      Math.abs(Date.now() - time) < HOUR &&
      !fundingCandidates(query.state.data?.data.items ?? [], txid).length
        ? 30_000
        : false,
  })
  const candidates = useMemo(
    () => (enabled && list.data ? fundingCandidates(list.data.data.items, txid).slice(0, 8) : []),
    [enabled, list.data, txid],
  )
  const decoded = useQueries({
    queries: candidates.map((row) => ({
      ...sdkQueries['stateTransitions.decode'](net, { data: row.data! }),
      staleTime: Infinity,
      retry: false,
    })),
  })
  const matches = candidates.flatMap((row, position) => {
    const answer = decoded[position]?.data?.data
    return answer ? (matchFunding(row, answer, txid, count) ?? []) : []
  })
  return {
    matches,
    destination: count === 1 && matches.length === 1 ? matches[0] : undefined,
    source: enabled && list.data ? stampOf(list.data) : undefined,
    pending: enabled && (list.isPending || decoded.some((query) => query.isPending)),
    failed: enabled && (list.isError || decoded.some((query) => query.isError)),
  }
}

export type AssetLock = ReturnType<typeof useAssetLock>
