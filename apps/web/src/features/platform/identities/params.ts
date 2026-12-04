import type { PeIdentity } from '@/data/pe/schemas'
import { parseIdentitySort, type NumericRange } from '@/data/query/prefetch/p-id'
export {
  dashToCredits,
  IDENTITY_TYPES,
  parseIdentitySort,
  peIdentitiesQuery,
  type IdentitiesFilters,
  type NumericRange,
} from '@/data/query/prefetch/p-id'

const hasTimestamp = (row: PeIdentity): row is PeIdentity & { timestamp: number } =>
  typeof row.timestamp === 'number' && Number.isFinite(row.timestamp) && row.timestamp > 0

/**
 * PE's default identities sort interleaves undated masternode, voting and operator rows (which have
 * `timestamp: null`) between dated regular identities. For `created` sorts, keep dated rows in
 * chronological order and place undated rows last in both directions.
 */
export function sortIdentityRows(rows: readonly PeIdentity[], sort: string): PeIdentity[] {
  const { id, desc } = parseIdentitySort(sort)
  if (id !== 'created') return rows as PeIdentity[]
  return [...rows].sort((a, b) => {
    const aHas = hasTimestamp(a)
    const bHas = hasTimestamp(b)
    if (aHas !== bHas) return aHas ? -1 : 1
    if (!aHas || !bHas) return 0
    return desc ? b.timestamp - a.timestamp : a.timestamp - b.timestamp
  })
}

export function rangeText(range: NumericRange | undefined): string | undefined {
  if (!range || (range.min === undefined && range.max === undefined)) return undefined
  return `${range.min ?? ''}..${range.max ?? ''}`
}

const DAY = 86_400_000

/** PE has no creation-date filter for identities, so the dates narrow the rows of the page being shown. */
export function inDateRange(
  row: PeIdentity,
  from: string | undefined,
  to: string | undefined,
): boolean {
  if (!from && !to) return true
  const at = row.timestamp
  if (at === null || at === undefined) return false
  if (from && at < Date.parse(`${from}T00:00:00Z`)) return false
  if (to && at >= Date.parse(`${to}T00:00:00Z`) + DAY) return false
  return true
}
