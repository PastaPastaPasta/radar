import { i18n } from '@lingui/core'
import { useLingui } from '@lingui/react/macro'
import { HASH, rangeText } from '@/data/pe/blocks-query'
import type { EvoFilterSearch } from '@/data/masternodes/filter'
import type { EvoValueFilterId, ValidatorState } from '@/data/masternodes/platform'
import { formatRelative } from '@/lib/format'
import { DateRangeFilter, FilterPanel, RangeFilter, TextFilter, useNow } from '@/ui'
import { MoreFilters } from '@/ui/more-filters'
import type { MnPageSearch, MnSearchControls } from './use-mn-search'

const STATES: ValidatorState[] = ['active', 'queued', 'banned']

/** The address fields the Platform view's value filters take, all cleared. */
export const EVO_FILTERS_CLEARED: Record<keyof EvoFilterSearch, undefined> = {
  set: undefined,
  blocks: undefined,
  height: undefined,
  from: undefined,
  to: undefined,
  hash: undefined,
}

/** The Platform view's value filters out of the page's address. */
export function evoFilterSearchOf(search: MnPageSearch): EvoFilterSearch {
  const { set, blocks, height, hash } = search
  // A typed or shared address may name the days the wrong way round: the range is the same.
  const [from, to] =
    search.from && search.to && search.from > search.to
      ? [search.to, search.from]
      : [search.from, search.to]
  return Object.fromEntries(
    Object.entries({ set, blocks, height, from, to, hash }).filter(([, v]) => v !== undefined),
  )
}

const clearOf = (id: EvoValueFilterId): Partial<typeof EVO_FILTERS_CLEARED> =>
  id === 'date' ? { from: undefined, to: undefined } : { [id]: undefined }

function useLabels() {
  const { t } = useLingui()
  const filters: Record<EvoValueFilterId, string> = {
    set: t`Validator set`,
    blocks: t`Blocks proposed`,
    height: t`Last block height`,
    date: t`Last block date`,
    hash: t`Last block hash`,
  }
  const states: Record<ValidatorState, string> = {
    active: t({ message: 'Active', context: 'evonode state' }),
    queued: t({ message: 'Queued', context: 'evonode state' }),
    banned: t`PoSe-banned`,
  }
  return { filters, states }
}

/** The tokens of the value filters in force, for the active-filters row, and how to take one away. */
export function useEvoFilterTokens(search: MnPageSearch, controls: MnSearchControls) {
  const { filters, states } = useLabels()
  const { set, blocks, height, from, to, hash } = evoFilterSearchOf(search)
  const value: Record<EvoValueFilterId, string | undefined> = {
    set: set && set.length > 0 ? set.map((s) => states[s]).join(', ') : undefined,
    blocks: rangeText(blocks),
    height: rangeText(height),
    date: from || to ? `${from ?? '…'} – ${to ?? '…'}` : undefined,
    hash: hash ? `${hash.slice(0, 8)}…` : undefined,
  }
  const tokens = (Object.keys(value) as EvoValueFilterId[]).flatMap((id) =>
    value[id] === undefined ? [] : [{ id, label: `${filters[id]}: ${value[id]}` }],
  )
  return {
    tokens,
    remove: (id: string) => {
      controls.filter(clearOf(id as EvoValueFilterId))
    },
  }
}

export interface EvoFiltersProps {
  controls: MnSearchControls
  /** Platform Explorer may be asked: without it only the PoSe-banned (DAPI's own) can be picked out. */
  indexers: boolean
  count: number
}

/** The Platform view's value filters, Platform Explorer's validator filters among them, as a panel above the table. */
export function EvoFilters({ controls, indexers, count }: EvoFiltersProps) {
  const { t } = useLingui()
  const { filters, states } = useLabels()
  const { search } = controls
  const chosen = search.set ?? []
  const days = evoFilterSearchOf(search)
  const offered = indexers ? STATES : (['banned'] as const)
  const moreCount = (search.height ? 1 : 0) + (days.from || days.to ? 1 : 0)
  return (
    <FilterPanel count={count}>
      <fieldset
        className="m-0 inline-flex flex-wrap items-center gap-x-3 gap-y-1 border-0 p-0 text-sm"
        data-evo-filter="set"
      >
        <legend className="float-left mr-1">{filters.set}</legend>
        {offered.map((s) => (
          <label key={s} className="inline-flex items-center gap-1">
            <input
              type="checkbox"
              checked={chosen.includes(s)}
              onChange={() => {
                const next = chosen.includes(s) ? chosen.filter((v) => v !== s) : [...chosen, s]
                controls.filter({ set: next.length > 0 ? next : undefined })
              }}
            />
            {states[s]}
          </label>
        ))}
      </fieldset>
      {indexers ? (
        <>
          <RangeFilter
            label={filters.blocks}
            value={rangeText(search.blocks)}
            onChange={(blocks) => {
              controls.filter({ blocks })
            }}
          />
          <TextFilter
            label={filters.hash}
            placeholder={t`Hash of a Platform block`}
            value={search.hash}
            check={(v) =>
              HASH.test(v) ? undefined : t`A block hash is 64 hexadecimal characters.`
            }
            normalise={(v) => v.toLowerCase()}
            onChange={(hash) => {
              controls.filter({ hash })
            }}
          />
          <MoreFilters count={moreCount}>
            <RangeFilter
              label={filters.height}
              value={rangeText(search.height)}
              onChange={(height) => {
                controls.filter({ height })
              }}
            />
            <DateRangeFilter
              label={filters.date}
              from={days.from}
              to={days.to}
              onChange={({ from, to }) => {
                controls.filter({ from, to })
              }}
            />
          </MoreFilters>
        </>
      ) : null}
    </FilterPanel>
  )
}

export type HeldReason = 'mode' | 'pending' | 'error' | 'partial'

export interface EvoFilterNotesProps {
  /** The filters held back, each with why. */
  held: readonly { id: EvoValueFilterId; reason: HeldReason }[]
  /** The sort reads totals Platform Explorer did not give in full. */
  sortHeld?: boolean
  onRetry?: (() => void) | undefined
  /** The time of the newest last block Platform Explorer holds, while a filter or sort reads its totals. */
  newest?: number | undefined
}

/** Platform blocks come every few seconds, so a newest last block older than this means Explorer's record is behind. */
const PE_STALE_MS = 60 * 60 * 1000

const REASONS: HeldReason[] = ['mode', 'error', 'partial', 'pending']

/** Says which filters wait for, or go without, Platform Explorer, and when its record has fallen behind. */
export function EvoFilterNotes({ held, sortHeld, onRetry, newest }: EvoFilterNotesProps) {
  const now = useNow(newest !== undefined)
  const { t } = useLingui()
  const { filters } = useLabels()
  const list = new Intl.ListFormat(i18n.locale, { type: 'conjunction' })
  const text = (reason: HeldReason, names: string) => {
    switch (reason) {
      case 'mode':
        return t`Not applied in Decentralized only mode, as they need Platform Explorer: ${names}.`
      case 'error':
        return t`Not applied, as Platform Explorer did not answer: ${names}.`
      case 'partial':
        return t`Not applied, as Platform Explorer’s list of validators came back incomplete: ${names}.`
      case 'pending':
        return t`Waiting for Platform Explorer to apply: ${names}.`
    }
  }
  const retry = onRetry ? (
    <>
      {' '}
      <button type="button" className="dh-btn dh-btn--sm" onClick={onRetry}>
        {t`Retry`}
      </button>
    </>
  ) : null
  const since =
    newest !== undefined && now - newest > PE_STALE_MS ? formatRelative(newest, now) : undefined
  return (
    <>
      {REASONS.map((reason) => {
        const ids = held.filter((h) => h.reason === reason).map((h) => filters[h.id])
        return ids.length === 0 ? null : (
          <p key={reason} className="rx-note" role="status" data-filters-held={reason}>
            {text(reason, list.format(ids))}
            {reason === 'error' ? retry : null}
          </p>
        )
      })}
      {sortHeld ? (
        <p className="rx-note" role="status" data-sort-held>
          {t`Platform Explorer did not give every validator’s totals, so evonodes it has no record of sort last.`}
          {held.some((h) => h.reason === 'error') ? null : retry}
        </p>
      ) : null}
      {since === undefined ? null : (
        <p className="rx-note" role="status" data-pe-stale>
          {t`Platform Explorer’s newest last block is from ${since}: blocks proposed and last blocks may be behind.`}
        </p>
      )}
    </>
  )
}
