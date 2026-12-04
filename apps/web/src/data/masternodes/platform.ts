import { base58Decode } from '@/lib/base58'
import { bytesToHex } from '@/lib/hex'
import type { NumericRange } from '@/lib/search-schemas'
import type { PeValidator } from '../pe/schemas'
import type { RadarPlatform } from '../radar/schemas'
import type { EvoFilterSearch } from './filter'
import type { MnRow } from './rows'
import { parseSort, sortItems, type SortValue } from './sort'

export type RadarEvonode = RadarPlatform['evonodes'][number]
export type PlatformFilter = 'all' | 'proposed' | 'not-in-set' | 'vote-not-counted'
export type ValidatorState = 'active' | 'queued' | 'banned'

/** One evonode of the Platform view: its masternode row joined with Radar's Platform record and Platform Explorer's. */
export interface EvoRow {
  protx: string
  row: MnRow
  radar: RadarEvonode | null
  validator: PeValidator | null
  /** `null` while no source has said; PoSe-banned wins over everything else. */
  state: ValidatorState | null
  /** Blocks proposed this epoch: the SDK's count wins over Radar's. */
  blocks: number | null
}

/** The SDK's answer for the rows asked: an evonode it names no block for proposed none. */
export interface ProposedBlocks {
  asked: ReadonlySet<string>
  counts: ReadonlyMap<string, bigint>
}

export interface EvoSources {
  platform?: RadarPlatform | undefined
  /** Platform Explorer's active validators; absent when it was not asked or did not answer. */
  validators?: readonly PeValidator[] | undefined
  /**
   * Platform Explorer's record of single evonodes the list of active validators leaves out (queued ones): their totals
   * fill in the row, but being named here does not put them in a validator set.
   */
  records?: readonly PeValidator[] | undefined
  proposed?: ProposedBlocks | undefined
}

export function buildEvoRows(rows: readonly MnRow[], sources: EvoSources): EvoRow[] {
  const radar = new Map(sources.platform?.evonodes.map((e) => [e.protx, e]))
  const validators = sources.validators
    ? new Map(sources.validators.map((v) => [v.proTxHash, v]))
    : undefined
  const records = sources.records
    ? new Map(sources.records.map((v) => [v.proTxHash, v]))
    : undefined
  return rows
    .filter((r) => r.type === 'evo')
    .map((row) => {
      const record = radar.get(row.protx) ?? null
      const listed = validators?.get(row.protx) ?? null
      const validator = listed ?? records?.get(row.protx) ?? null
      const state: ValidatorState | null =
        row.status === 'pose-banned' ? 'banned' : validators ? (listed ? 'active' : 'queued') : null
      const counted = sources.proposed?.asked.has(row.protx)
        ? Number(sources.proposed.counts.get(row.protx) ?? 0n)
        : null
      return {
        protx: row.protx,
        row,
        radar: record,
        validator,
        state,
        blocks: counted ?? record?.epoch_blocks ?? null,
      }
    })
}

const stateRank: Record<ValidatorState, number> = { active: 3, queued: 2, banned: 1 }
const num = (n: bigint | number | null | undefined): number | null => (n == null ? null : Number(n))

export const EVO_SORT_KEYS = [
  'evonode',
  'node_id',
  'drive',
  'validator',
  'blocks_epoch',
  'blocks_total',
  'last_block',
  'last_epoch',
  'd30',
  'monthly',
  'balance',
  'next',
  'vote',
] as const

export type EvoSortKey = (typeof EVO_SORT_KEYS)[number]

/** The columns that hold a hash: the ProTx, and the Platform node ID. */
const HEX_KEYS: ReadonlySet<EvoSortKey> = new Set(['evonode', 'node_id'])

export const isEvoSortKey = (key: string): key is EvoSortKey =>
  (EVO_SORT_KEYS as readonly string[]).includes(key)

const valueOf: Record<EvoSortKey, (e: EvoRow) => SortValue> = {
  evonode: (e) => e.protx,
  node_id: (e) => e.row.registration?.platformNodeId ?? null,
  drive: (e) => e.radar?.drive ?? null,
  validator: (e) => (e.state ? stateRank[e.state] : null),
  blocks_epoch: (e) => e.blocks,
  blocks_total: (e) => e.validator?.proposedBlocksAmount ?? null,
  last_block: (e) => e.validator?.lastProposedBlockHeader?.height ?? null,
  last_epoch: (e) => num(e.radar?.last_epoch),
  d30: (e) => num(e.radar?.d30),
  monthly: (e) => num(e.radar?.monthly),
  balance: (e) => num(e.radar?.balance),
  next: (e) => e.radar?.next ?? null,
  vote: (e) => e.radar?.vote ?? null,
}

/** Radar's default for this table is the estimated monthly earnings, highest first. */
export const DEFAULT_EVO_SORT = '-monthly'

export const parseEvoSort = (sort: string, fallback = DEFAULT_EVO_SORT) =>
  parseSort(sort, isEvoSortKey, parseSort(fallback, isEvoSortKey, { key: 'evonode', desc: false }))

export function sortEvoRows(rows: readonly EvoRow[], sort: string, fallback?: string): EvoRow[] {
  const { key, desc } = parseEvoSort(sort, fallback)
  return sortItems(rows, desc, valueOf[key], (e) => e.protx, HEX_KEYS.has(key))
}

/** An evonode's identity id is its ProTx in base58: the ProTx a base58 id stands for, if the text is one. */
export function protxOfIdentity(text: string): string | undefined {
  if (!/^[1-9A-HJ-NP-Za-km-z]{42,44}$/.test(text)) return undefined
  try {
    const bytes = base58Decode(text)
    return bytes.length === 32 ? bytesToHex(bytes) : undefined
  } catch {
    return undefined
  }
}

export interface EvoFilter {
  q?: string | undefined
  pf: PlatformFilter
  /** The protocol version being voted for, while an upgrade vote is open. */
  candidate?: number | null | undefined
  /** The value filters to apply: pass only those `splitEvoFilters` found ready. */
  values?: EvoFilterSearch | undefined
}

export function filterEvoRows(rows: readonly EvoRow[], filter: EvoFilter): EvoRow[] {
  const q = filter.q?.trim()
  const lower = q?.toLowerCase()
  const identity = q ? protxOfIdentity(q) : undefined
  return rows.filter((e) => {
    if (filter.pf === 'proposed' && !hasProposed(e)) return false
    if (filter.pf === 'not-in-set' && !notInSet(e)) return false
    if (filter.pf === 'vote-not-counted' && !voteNotCounted(e, filter.candidate)) return false
    if (filter.values && !matchesValues(e, filter.values)) return false
    if (!lower) return true
    return (
      e.protx.includes(lower) ||
      (identity !== undefined && e.protx === identity) ||
      (e.row.service ?? '').includes(lower) ||
      (e.radar?.drive ?? '').toLowerCase().includes(lower) ||
      (e.validator?.identity ?? '').toLowerCase().includes(lower)
    )
  })
}

function hasProposed(e: EvoRow): boolean {
  return (e.blocks ?? 0) > 0
}

/** Enabled, and either Platform Explorer lists it as queued or Radar sees no turn coming for it. */
function notInSet(e: EvoRow): boolean {
  if (e.row.status !== 'enabled') return false
  return e.state === null ? e.radar !== null && !e.radar.next : e.state === 'queued'
}

function voteNotCounted(e: EvoRow, candidate: number | null | undefined): boolean {
  return (
    candidate != null &&
    e.row.status === 'enabled' &&
    (e.radar?.supports ?? 0) >= candidate &&
    e.radar?.vote !== candidate
  )
}

/** How many rows each filter option would show, for the option labels. */
export function evoFilterCounts(rows: readonly EvoRow[], candidate?: number | null) {
  return {
    all: rows.length,
    proposed: rows.filter(hasProposed).length,
    'not-in-set': rows.filter(notInSet).length,
    'vote-not-counted': rows.filter((e) => voteNotCounted(e, candidate)).length,
  } satisfies Record<PlatformFilter, number>
}

/** The Platform view's value filters, by the name each goes by in the address (`date` stands for `from` and `to`). */
export type EvoValueFilterId = 'set' | 'blocks' | 'height' | 'date' | 'hash'

/**
 * What Platform Explorer has answered: `set` its list of active validators, which tells the set apart from the queue;
 * `totals` every validator's blocks proposed and last block, queued ones included.
 */
export interface PeCoverage {
  set: boolean
  totals: boolean
}

/** The value filters the address sets, in the order the panel shows them. */
export function evoValueFilters(f: EvoFilterSearch): EvoValueFilterId[] {
  const ids: EvoValueFilterId[] = []
  if (f.set && f.set.length > 0) ids.push('set')
  if (f.blocks) ids.push('blocks')
  if (f.height) ids.push('height')
  if (f.from !== undefined || f.to !== undefined) ids.push('date')
  if (f.hash) ids.push('hash')
  return ids
}

/** The filters that read Platform Explorer. The set's `banned` alone is DAPI's own (PoSe-banned) and needs none. */
export function evoFilterNeedsPe(id: EvoValueFilterId, f: EvoFilterSearch): boolean {
  return id !== 'set' || (f.set ?? []).some((v) => v !== 'banned')
}

const ready = (id: EvoValueFilterId, f: EvoFilterSearch, pe: PeCoverage): boolean =>
  !evoFilterNeedsPe(id, f) || (id === 'set' ? pe.set : pe.totals)

const FIELDS: Record<EvoValueFilterId, (keyof EvoFilterSearch)[]> = {
  set: ['set'],
  blocks: ['blocks'],
  height: ['height'],
  date: ['from', 'to'],
  hash: ['hash'],
}

/**
 * Splits the filters the address sets into those applied and those held back: a filter on what Platform Explorer has
 * not answered is not applied at all, rather than emptying the list of every evonode it has no word on.
 */
export function splitEvoFilters(
  f: EvoFilterSearch,
  pe: PeCoverage,
): { applied: EvoFilterSearch; held: EvoValueFilterId[] } {
  const applied: EvoFilterSearch = {}
  const held: EvoValueFilterId[] = []
  for (const id of evoValueFilters(f)) {
    if (!ready(id, f, pe)) {
      held.push(id)
      continue
    }
    for (const k of FIELDS[id]) Object.assign(applied, { [k]: f[k] })
  }
  return { applied, held }
}

const inRange = (v: number | null | undefined, r: NumericRange | undefined): boolean =>
  r === undefined ||
  (v != null && (r.min === undefined || v >= r.min) && (r.max === undefined || v <= r.max))

const DAY_MS = 86_400_000
const dayStartMs = (day: string) => Date.parse(`${day}T00:00:00.000Z`)

/** An evonode passes when it matches every value filter given; an evonode with no value for a filter does not. */
export function matchesValues(e: EvoRow, f: EvoFilterSearch): boolean {
  const last = e.validator?.lastProposedBlockHeader
  if (f.set && f.set.length > 0 && (e.state === null || !f.set.includes(e.state))) return false
  if (!inRange(e.validator?.proposedBlocksAmount, f.blocks)) return false
  if (!inRange(last?.height, f.height)) return false
  if (f.from !== undefined || f.to !== undefined) {
    const at = last?.timestamp
    if (at == null) return false
    if (f.from !== undefined && at < dayStartMs(f.from)) return false
    if (f.to !== undefined && at >= dayStartMs(f.to) + DAY_MS) return false
  }
  if (f.hash && last?.hash !== f.hash) return false
  return true
}

/** The time of the newest block any of these evonodes last proposed: how far Platform Explorer's record runs. */
export function newestLastBlock(rows: readonly EvoRow[]): number | undefined {
  let newest: number | undefined
  for (const e of rows) {
    const at = e.validator?.lastProposedBlockHeader?.timestamp
    if (at != null && (newest === undefined || at > newest)) newest = at
  }
  return newest
}
