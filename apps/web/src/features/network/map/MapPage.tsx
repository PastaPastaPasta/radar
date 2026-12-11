import { msg, plural } from '@lingui/core/macro'
import { useLingui } from '@lingui/react/macro'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type { MessageDescriptor } from '@lingui/core'
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react'
import { stampOf, type Sourced } from '@/data/envelope'
import { useDecentralizedOnly } from '@/data/health'
import { mnHostLabels } from '@/data/masternodes/facets'
import { filterMnRows, type MnFilter } from '@/data/masternodes/filter'
import { joinMnRows, type MnRow } from '@/data/masternodes/rows'
import { radarQueries } from '@/data/radar/queries'
import { PageFrame, useNetwork } from '@/features/entity'
import { isCrawlStale } from '@/lib/crawl'
import { formatInt, formatPercent } from '@/lib/format'
import { isDevnet, type NetworkId } from '@/lib/network'
import {
  Empty,
  ErrorState,
  SearchField,
  SectionSources,
  SegFilter,
  Skeleton,
  Time,
  Unavailable,
  useMediaQuery,
  useNow,
} from '@/ui'
import { useSectionSource } from '@/ui/section-source'
import { projectWorld } from '@/ui/world-map'
import { useDebouncedQuery } from '../debounced-query'
import { filterFields } from '../masternodes/filter-fields'
import { countryName, flag } from '../nodes/census-format'
import { isTiny } from '../nodes/census-math'
import { Notice } from '../nodes/parts'
import { legacyHidden, legacyKey, legacyListFilter, listFilterWith } from './legacy-url'
import {
  concentrationsOfNodes,
  concentrationsOfRows,
  findPlace,
  halfForm,
  isNarrowed,
  placesOfGeo,
  placesOfRows,
  populationFilter,
  scopeChange,
  scopeOf,
  shownFraction,
  standingOf,
  type Concentrations,
  type Place,
  type Scope,
  type Share,
  type Standing,
} from './map-model'
import { NodeCard } from './NodeCard'
import { placeText } from './place-text'
import { LiveFeed } from './LiveFeed'
import { useLiveBlocks } from './live-blocks'
import { PlaceMap, type Insets } from './PlaceMap'
import { inBox, regionBox } from './regions'
import { RankPanel } from './RankPanel'
import { useMapSearch, type MapSearchControls } from './use-map-search'
import './map.css'

/**
 * A view too narrow or too short for the panels to lie over the map: the map is a block at the top of a page that
 * scrolls. Otherwise the map is the page. `map.css` lays the page out by the same condition and its exact opposite.
 */
const STACKED = '(width < 860px) or (height < 520px)'

/** The panel's width and its margin, as `map.css` sets them: the world is fitted into what they leave open. */
const PANEL_PX = 360
const RAIL_PX = 320
const EDGE_PX = 12

const STACKED_INSETS: Insets = { top: 52, right: 12, bottom: 16, left: 12 }
/** What the world is fitted into: right of the panel, and low enough that the latest blocks cover no city. */
const fitInsets = (panel: boolean): Insets => ({
  top: 120,
  right: 20,
  bottom: 64,
  left: panel ? PANEL_PX + 2 * EDGE_PX + 8 : 20,
})
/** Where a picked place is brought to: clear of the panel and of the rail with its card. */
const clearInsets = (panel: boolean, rail: boolean): Insets => ({
  ...fitInsets(panel),
  top: 20,
  right: rail ? RAIL_PX + 2 * EDGE_PX + 8 : 20,
})

function useShare(total: number): (n: number) => string {
  const { t } = useLingui()
  return (n) => (isTiny(n, total) ? t`<0.1%` : formatPercent(shownFraction(n, total, 1), 1))
}

interface Board {
  scope: Scope
  narrowed: boolean
  /** Masternode rows, all of them (mn and evo scopes). */
  rows: MnRow[]
  /** The masternodes the page counts. */
  members: MnRow[]
  places: Place[]
  conc: Concentrations | undefined
  /** PoSe-banned masternodes the default leaves out. */
  bannedOut: number
  unplaced: number
  query: UseQueryResult<Sourced<unknown>>
  /** The summary, read for every reachable node's countries and providers. */
  summary: UseQueryResult<Sourced<unknown>> | undefined
  loading: boolean
  tip: number | undefined
  /** Radar's masternode list, which every view reads for the feed's payees: undefined until it is read. */
  payeeRows: MnRow[] | undefined
  rowsError: boolean
  /**
   * An old map link's hidden categories, applied as they were, and the same in the list's filters (`undefined` when
   * the list's filters can't say it).
   */
  legacy: { keyOf: (r: MnRow) => string; hide: string[]; list: MnFilter | undefined } | undefined
}

/** The noun the page counts in: an evonode view says evonodes, whatever else narrows it. */
type Noun = 'mn' | 'evo' | 'nodes'
const nounOf = (b: Pick<Board, 'scope'>): Noun => b.scope

function useBoard(net: NetworkId, controls: MapSearchControls, enabled: boolean): Board {
  const { search, filter, set } = controls
  const scope = scopeOf(search)
  const nodes = scope === 'nodes'
  // Every view reads the masternodes: the feed of latest blocks names the masternode each one paid.
  const mnQ = useQuery({ ...radarQueries.masternodes(net), enabled })
  const geoQ = useQuery({ ...radarQueries.geo(net), enabled: enabled && nodes })
  const sumQ = useQuery({ ...radarQueries.summary(net), enabled: enabled && nodes })

  const rows = useMemo(
    () => (mnQ.data ? (joinMnRows(mnQ.data, undefined)?.data.rows ?? []) : []),
    [mnQ.data],
  )

  // A link from the old map: what its colouring hid stays hidden, and a colouring alone meant nothing to count.
  const hiddenBy = useMemo(
    () =>
      nodes || !search.hide ? undefined : legacyHidden(search.color ?? 'reach', rows, search.hide),
    [nodes, search.hide, search.color, rows],
  )
  useEffect(() => {
    if (search.color !== undefined && search.hide === undefined) set({ color: undefined })
  }, [search.color, search.hide, set])

  const legacy = hiddenBy !== undefined
  const population = useMemo(() => populationFilter(filter, legacy), [filter, legacy])
  const members = useMemo(() => {
    const passed = filterMnRows(rows, population)
    return hiddenBy ? passed.filter((r) => !hiddenBy(r)) : passed
  }, [rows, population, hiddenBy])
  const bannedOut = useMemo(
    () =>
      filter.status || nodes || legacy
        ? 0
        : filterMnRows(rows, { ...filter, status: ['pose-banned'] }).length,
    [rows, filter, nodes, legacy],
  )
  const places = useMemo(
    () => (nodes ? (geoQ.data ? placesOfGeo(geoQ.data.data) : []) : placesOfRows(members)),
    [nodes, geoQ.data, members],
  )
  const conc = useMemo(() => {
    if (nodes)
      return geoQ.data
        ? concentrationsOfNodes(places, geoQ.data.data.unlocated, sumQ.data?.data)
        : undefined
    return mnQ.data ? concentrationsOfRows(members, places) : undefined
  }, [nodes, geoQ.data, sumQ.data, mnQ.data, members, places])

  return {
    scope,
    narrowed: !nodes && (isNarrowed(filter) || hiddenBy !== undefined),
    rows,
    members,
    places,
    conc,
    bannedOut,
    unplaced: nodes ? (geoQ.data?.data.unlocated ?? 0) : (conc?.city.unknown ?? 0),
    query: nodes ? geoQ : mnQ,
    summary: nodes ? sumQ : undefined,
    loading: enabled && (nodes ? geoQ.isPending : mnQ.isPending),
    tip: mnQ.data?.height,
    payeeRows: mnQ.data ? rows : undefined,
    rowsError: mnQ.isError,
    legacy:
      hiddenBy && search.hide
        ? {
            keyOf: legacyKey(search.color ?? 'reach', rows),
            hide: search.hide,
            list: legacyListFilter(search.color ?? 'reach', rows, search.hide),
          }
        : undefined,
  }
}

/** The page's claim: how few cities hold half of what it counts. */
function useClaim(b: Board): string | undefined {
  const { t } = useLingui()
  const c = b.conc?.city
  if (!c || c.total === 0) return undefined
  const form = halfForm(c)
  if (form.kind === 'none') return undefined
  const noun = nounOf(b)
  const claimTotal = c.total
  if (claimTotal === 1) {
    const where = placeText(b.places[0]!)
    if (noun === 'evo') return t`The only evonode counted runs in ${where}`
    if (noun === 'nodes') return t`The only reachable address is in ${where}`
    return t`The only masternode counted runs in ${where}`
  }
  const tot =
    noun === 'evo'
      ? plural(claimTotal, { one: '# evonode', other: '# evonodes' })
      : noun === 'nodes'
        ? plural(claimTotal, { one: '# reachable address', other: '# reachable addresses' })
        : plural(claimTotal, { one: '# masternode', other: '# masternodes' })
  if (form.kind === 'one') {
    const top = b.places.find((p) => p.id === form.share.key)!
    const pct = formatPercent(shownFraction(form.share.n, form.total, 0), 0)
    const where = placeText(top)
    if (noun === 'nodes') return t`${pct} of the ${tot} are in one city, ${where}`
    return b.narrowed
      ? t`${pct} of these ${tot} run in one city, ${where}`
      : t`${pct} of the ${tot} run in one city, ${where}`
  }
  const claimCities = form.k
  const cities = plural(claimCities, { one: '# city', other: '# cities' })
  if (noun === 'nodes') return t`Half of the ${tot} are in ${cities}`
  return b.narrowed
    ? t`Half of these ${tot} run in ${cities}`
    : t`Half of the ${tot} run in ${cities}`
}

/** The rest of the five-second answer: the same half by country and by hosting provider, each of its own total. */
function useAnswer(b: Board): string | undefined {
  const { t } = useLingui()
  const c = b.conc
  if (!c || c.city.total === 0) return undefined
  const pct = (f: { share: Share; total: number }) =>
    formatPercent(shownFraction(f.share.n, f.total, 0), 0)
  const cf = halfForm(c.country)
  const k = cf.kind === 'half' ? cf.k : 0
  const country =
    cf.kind === 'one'
      ? t`${pct(cf)} of them run in one country, ${countryName(cf.share.key)}.`
      : cf.kind === 'half'
        ? plural(k, {
            one: 'Half of them run in # country.',
            other: 'Half of them run in # countries.',
          })
        : undefined
  const pf = halfForm(c.provider)
  const j = pf.kind === 'half' ? pf.k : 0
  const provider =
    pf.kind === 'one'
      ? t`${pct(pf)} run with one hosting provider, ${pf.share.key.replace(/\.$/, '')}.`
      : pf.kind === 'half'
        ? plural(j, {
            one: 'Half run with # hosting provider.',
            other: 'Half run with # hosting providers.',
          })
        : undefined
  const both = [country, provider].filter(Boolean).join(' ')
  return both || undefined
}

export function MapPage() {
  const { t } = useLingui()
  const net = useNetwork()
  const off = useDecentralizedOnly()
  const devnet = isDevnet(net)
  const controls = useMapSearch()
  const board = useBoard(net, controls, !off && !devnet)
  const claim = useClaim(board)
  const answer = useAnswer(board)
  const lede =
    answer ??
    t`Where the network runs, by city, country and hosting provider, from Radar's latest crawl.`
  if (devnet)
    return (
      <PageFrame path="/map" title={t`Map`} layer="network" lede={lede}>
        <Empty
          kind="unsupported-network"
          title={t`Radar doesn't crawl devnets.`}
          body={t`The map is drawn from Radar's crawl of mainnet and testnet.`}
        />
      </PageFrame>
    )
  const head = <Head claim={off ? undefined : claim} lede={lede} />
  return (
    <PageFrame path="/map" title={t`Map`} layer="network" bare>
      {off ? <LandOnly head={head} /> : <MapBoard board={board} controls={controls} head={head} />}
    </PageFrame>
  )
}

/** The page's headline, its second sentence and its one source line: on this page they sit in the panel over the map. */
function Head({ claim, lede }: { claim: string | undefined; lede: string }) {
  const { t } = useLingui()
  return (
    <header className="rx-page__head rx-mappanel__head">
      <h1 data-claim={claim === undefined ? undefined : ''}>{claim ?? t`Map`}</h1>
      <p className="rx-page__lede">{lede}</p>
      <SectionSources className="rx-page__src" />
    </header>
  )
}

/**
 * The map as the page: it fills the view, and the panel and the rail lie over it. On a narrow screen the map is a
 * block at the top and the same parts follow it down the page.
 */
function MapView({
  stacked,
  open,
  onToggle,
  map,
  panel,
  card,
  rail,
}: {
  stacked: boolean
  /** Whether the panel shows; a narrow screen always shows it. */
  open: boolean
  onToggle: (() => void) | undefined
  map: ReactNode
  panel: ReactNode
  /** The picked city or masternode: under the map on a narrow screen, at the head of the rail otherwise. */
  card: ReactNode
  rail: ReactNode
}) {
  const { t } = useLingui()
  const side = (
    <section
      key="panel"
      className="rx-mappanel"
      data-map-panel={open ? 'open' : 'closed'}
      aria-label={t`The network by city, country and hosting provider`}
    >
      {onToggle ? (
        <button
          type="button"
          className="rx-mappanel__toggle"
          aria-expanded={open}
          aria-label={open ? t`Hide the panel` : t`Show the panel`}
          title={open ? t`Hide the panel` : t`Show the panel`}
          onClick={onToggle}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <rect x="2" y="3" width="12" height="10" rx="2" />
            <path d="M6.5 3v10" />
          </svg>
        </button>
      ) : null}
      {panel}
    </section>
  )
  // The page reads in the order it is drawn: over the map the panel comes first, under it the map does.
  return (
    <div className="rx-mapview" data-map-root data-layout={stacked ? 'stacked' : 'overlaid'}>
      {stacked ? null : side}
      <Fragment key="map">{map}</Fragment>
      {stacked && card ? <div className="rx-mapview__lead">{card}</div> : null}
      {stacked ? side : null}
      {(!stacked && card) || rail ? (
        <aside className="rx-maprail" data-map-side aria-label={t`Selection and latest blocks`}>
          {stacked ? null : card}
          {rail}
        </aside>
      ) : null}
    </div>
  )
}

/** Decentralized only mode: the crawl is a hosted service, so the map shows the land and says why it is empty. */
function LandOnly({ head }: { head: ReactNode }) {
  const { t } = useLingui()
  const stacked = useMediaQuery(STACKED)
  const [open, setOpen] = useState(true)
  const shown = stacked || open
  return (
    <MapView
      stacked={stacked}
      open={shown}
      onToggle={
        stacked
          ? undefined
          : () => {
              setOpen(!open)
            }
      }
      map={
        <PlaceMap
          places={[]}
          region="world"
          onRegion={() => undefined}
          selected={undefined}
          marked={undefined}
          onSelect={() => undefined}
          placeName={placeText}
          count={() => ''}
          share={() => ''}
          summary={t`Map of the world. Radar's crawl places the nodes on it, and it is not read in this mode.`}
          labels={0}
          insets={stacked ? STACKED_INSETS : fitInsets(shown)}
          wheelZooms={!stacked}
        />
      }
      panel={
        <>
          {head}
          <div className="rx-mappanel__body" hidden={!shown}>
            <Unavailable title={t`The map needs Radar's crawl`} source="radar" />
          </div>
        </>
      }
      card={null}
      rail={null}
    />
  )
}

function MapBoard({
  board: b,
  controls,
  head,
}: {
  board: Board
  controls: MapSearchControls
  head: ReactNode
}) {
  const { t } = useLingui()
  const net = useNetwork()
  const { search, filter, set } = controls
  const stacked = useMediaQuery(STACKED)
  const [open, setOpen] = useState(true)
  const panelShown = stacked || open
  const total = b.conc?.city.total ?? 0
  const share = useShare(total)
  const live = useLiveBlocks(net, b.payeeRows, {
    count: stacked ? 4 : 3,
    enabled: !b.query.isError,
  })
  useSectionSource([
    b.query.data ? stampOf(b.query.data) : undefined,
    b.summary?.data ? stampOf(b.summary.data) : undefined,
  ])

  const noun = nounOf(b)
  const count = (n: number): string =>
    noun === 'nodes'
      ? plural(n, { one: '# reachable address', other: '# reachable addresses' })
      : noun === 'evo'
        ? plural(n, { one: '# evonode', other: '# evonodes' })
        : plural(n, { one: '# masternode', other: '# masternodes' })

  const failed = b.query.isError
  /** What the map draws: nothing once the read has failed, whatever an earlier read left behind. */
  const drawn = failed ? [] : b.places
  const largest = drawn
    .slice(0, 5)
    .map((p) => `${placeText(p)} ${formatInt(p.n)}`)
    .join('; ')
  const all = count(total)
  const summary = largest
    ? t`Map with a circle for each city, or for cities close together, with its count: ${all}. Largest: ${largest}.`
    : t`Map of the land. No city is marked.`

  const region = search.region ?? 'world'
  const selected = findPlace(b.places, search.place)
  const node = search.protx ? b.rows.find((r) => r.protx === search.protx) : undefined
  const single = !node && search.q && b.members.length === 1 ? b.members[0] : undefined
  const shown = node ?? single
  const standing = shown
    ? standingOf(shown, b.members, b.places, filter, b.legacy !== undefined)
    : undefined
  const marked =
    shown?.crawl?.lat != null && shown.crawl.lon != null
      ? {
          lat: shown.crawl.lat,
          lon: shown.crawl.lon,
          place: standing?.kind === 'counted' ? standing.place.id : undefined,
        }
      : undefined
  const select = (id: string | undefined) => {
    if (id === undefined) {
      set({ place: undefined })
      return
    }
    const p = findPlace(b.places, id)
    const off = p && !inBox(regionBox(region), ...projectWorld(p.lon, p.lat))
    set({ place: id, protx: undefined, rank: undefined, ...(off ? { region: undefined } : {}) })
  }
  const clear = () => {
    set(clearedFilters(b.scope))
  }
  // A payee is a masternode: opening one from every reachable address counts masternodes, so its card's counts are.
  const openNode = (protx: string) => {
    set({
      ...(b.scope === 'nodes' ? scopeChange('mn') : {}),
      protx: protx === search.protx ? undefined : protx,
      place: undefined,
    })
  }

  const card =
    shown && standing ? (
      <NodePanel
        row={shown}
        tip={live.tip ?? b.tip}
        paidAt={live.paid.get(shown.protx)}
        standing={standing}
        share={share}
        onClose={
          node
            ? () => {
                set({ protx: undefined })
              }
            : undefined
        }
        onCountBanned={() => {
          set({ status: ['enabled', 'pose-banned'], place: undefined })
        }}
        onCountTypes={() => {
          set({ type: undefined, place: undefined })
        }}
        onClear={clear}
      />
    ) : selected ? (
      <PlaceCard
        place={selected}
        board={b}
        count={count}
        share={share}
        filter={filter}
        onClose={() => {
          set({ place: undefined })
        }}
      />
    ) : null

  const dot =
    noun === 'nodes'
      ? t`A dot is one reachable address. A circle is a city, or cities close together, with its count.`
      : noun === 'evo'
        ? t`A dot is one evonode. A circle is a city, or cities close together, with its count.`
        : t`A dot is one masternode. A circle is a city, or cities close together, with its count.`
  return (
    <MapView
      stacked={stacked}
      open={panelShown}
      onToggle={
        stacked
          ? undefined
          : () => {
              setOpen(!open)
            }
      }
      map={
        <PlaceMap
          places={drawn}
          region={region}
          onRegion={(r) => {
            set({ region: r === 'world' ? undefined : r })
          }}
          selected={selected?.id}
          marked={marked}
          onSelect={select}
          placeName={placeText}
          count={count}
          share={share}
          summary={summary}
          labels={stacked ? 4 : 10}
          insets={stacked ? STACKED_INSETS : fitInsets(panelShown)}
          clear={stacked ? STACKED_INSETS : clearInsets(panelShown, !failed)}
          wheelZooms={!stacked}
        />
      }
      panel={
        <>
          {head}
          <div className="rx-mappanel__body" hidden={!panelShown}>
            <Toolbar board={b} controls={controls} />
            <Notes board={b} controls={controls} />
            {failed ? (
              <ErrorState
                error={b.query.error}
                source="radar"
                compact
                onRetry={() => void b.query.refetch()}
              />
            ) : (
              <>
                <Rankings
                  board={b}
                  controls={controls}
                  contained={!stacked}
                  visible={panelShown}
                  onPlace={select}
                />
                <p className="rx-mappanel__key" data-map-key>
                  {dot} {t`A city is where the address is registered, a data centre's region.`}
                </p>
              </>
            )}
          </div>
        </>
      }
      card={failed ? null : card}
      rail={
        failed ? null : (
          <LiveFeed
            tip={live.tip}
            blocks={live.blocks}
            listError={b.rowsError}
            crawlTip={b.tip}
            onNode={openNode}
            selected={search.protx}
          />
        )
      }
    />
  )
}

/** The filters off, the view kept: an evonode view stays one. */
const clearedFilters = (scope: Scope) =>
  ({
    q: undefined,
    status: undefined,
    reach: undefined,
    country: undefined,
    version: undefined,
    host: undefined,
    dkg: undefined,
    quantum: undefined,
    type: scope === 'evo' ? (['evo'] as ['evo']) : undefined,
    color: undefined,
    hide: undefined,
    place: undefined,
    protx: undefined,
  }) as const

/** Nothing to count: say why, and offer the way back only where a filter is the reason. */
function NoneCounted({ board: b, onClear }: { board: Board; onClear: () => void }) {
  const { t } = useLingui()
  const noun = nounOf(b)
  if (noun === 'nodes')
    return <Empty kind="none-yet" title={t`The latest crawl placed no reachable address.`} />
  if (!b.narrowed)
    return (
      <Empty
        kind="none-yet"
        title={
          noun === 'evo'
            ? t`The crawl lists no enabled evonode.`
            : t`The crawl lists no enabled masternode.`
        }
      />
    )
  return (
    <Empty
      kind="no-match"
      title={
        noun === 'evo'
          ? t`No evonode matches these filters.`
          : t`No masternode matches these filters.`
      }
      body={
        <button type="button" className="rx-maplink" onClick={onClear}>
          {t`Clear the filters`}
        </button>
      }
    />
  )
}

function PlaceName({ place }: { place: Place }) {
  const f = place.country ? flag(place.country) : ''
  return (
    <>
      {f ? (
        <span className="rx-flag" aria-hidden="true">
          {f}{' '}
        </span>
      ) : null}
      <span className="rx-places__city">{place.city ?? placeText(place)}</span>
      {place.city && place.country && countryName(place.country) !== place.city ? (
        <span className="rx-places__country">{countryName(place.country)}</span>
      ) : null}
    </>
  )
}

function Toolbar({ board: b, controls }: { board: Board; controls: MapSearchControls }) {
  const { t } = useLingui()
  const { search, set } = controls
  const [text, setText] = useDebouncedQuery(search.q, (q) => {
    set({ q, protx: undefined, place: undefined })
  })
  return (
    <div className="rx-maptools" data-map-tools>
      <SegFilter
        label={t`What to count`}
        options={[
          { id: 'mn', label: t`Masternodes` },
          { id: 'evo', label: t`Evonodes` },
          { id: 'nodes', label: t`All reachable addresses` },
        ]}
        value={b.scope}
        onChange={(id) => {
          set({ ...scopeChange(id as Scope), place: undefined, protx: undefined })
        }}
      />
      {b.scope === 'nodes' ? null : (
        <SearchField
          label={t`Filter masternodes`}
          placeholder={t`ProTx, IP, city or provider`}
          value={text}
          onChange={setText}
        />
      )}
    </div>
  )
}

/** What an old map link's colouring called each category. */
const LEGACY_LABEL: Record<string, MessageDescriptor> = {
  reachable: msg`Answered the crawl`,
  unreachable: msg`Did not answer the crawl`,
  unchecked: msg`Not checked`,
  enabled: msg`Enabled`,
  banned: msg`PoSe-banned`,
  regular: msg`Regular masternodes`,
  evo: msg`Evonodes`,
  other: msg`Other versions`,
  unknown: msg`Unknown version`,
}

/** The old legends' order; versions sit between `evo` and `other`. */
const LEGACY_ORDER = [
  'reachable',
  'unreachable',
  'unchecked',
  'enabled',
  'banned',
  'regular',
  'evo',
  'other',
  'unknown',
]

interface Chip {
  key: keyof MnFilter | 'hide'
  label: string
}

/** The masternode filters in the address, each as a chip's words. */
function useChips(b: Board, filter: MnFilter): Chip[] {
  const { t, i18n } = useLingui()
  const hosts = useMemo(() => mnHostLabels(b.rows), [b.rows])
  const chips: Chip[] = []
  if (filter.q) chips.push({ key: 'q', label: t`Search: ${filter.q}` })
  for (const c of filter.country ?? [])
    chips.push({ key: 'country', label: t`Country: ${countryName(c)}` })
  for (const h of filter.host ?? [])
    chips.push({ key: 'host', label: t`Hosting: ${hosts[h] ?? `AS${h}`}` })
  for (const v of filter.version ?? []) chips.push({ key: 'version', label: t`Version: ${v}` })
  if (filter.reach)
    chips.push({
      key: 'reach',
      label: filter.reach === 'reachable' ? t`Answered the crawl` : t`Did not answer the crawl`,
    })
  if (filter.status && !(filter.status.length === 1 && filter.status[0] === 'enabled'))
    chips.push({
      key: 'status',
      label: filter.status.includes('enabled') ? t`PoSe-banned counted too` : t`PoSe-banned only`,
    })
  for (const d of filter.dkg ?? []) chips.push({ key: 'dkg', label: t`DKG: ${d}` })
  for (const q of filter.quantum ?? [])
    chips.push({
      key: 'quantum',
      label:
        q === 'safe'
          ? t`Quantum safe`
          : q === 'exposed'
            ? t`Public key on chain`
            : q === 'keyless'
              ? t`No key of its own`
              : t`Quantum safety unknown`,
    })
  if (filter.type?.length === 1 && filter.type[0] === 'regular')
    chips.push({ key: 'type', label: t`Regular masternodes only` })
  if (b.legacy) {
    // The address sorts its lists; the old map's legend order reads better.
    const rank = (k: string) => {
      const i = LEGACY_ORDER.indexOf(k)
      return i < 0 ? LEGACY_ORDER.length : i
    }
    const names = [...b.legacy.hide]
      .sort((x, y) => rank(x) - rank(y))
      .map((k) => {
        const d = LEGACY_LABEL[k]
        return d ? i18n._(d) : k
      })
      .join(', ')
    chips.push({ key: 'hide', label: t`Left out by an old map link: ${names}` })
  }
  return chips
}

/** What the page leaves out or narrows to, each with its way back. */
function Notes({ board: b, controls }: { board: Board; controls: MapSearchControls }) {
  const { t } = useLingui()
  const { search, filter, set } = controls
  const now = useNow()
  const asOf = b.query.data?.asOf
  const stale = asOf !== undefined && isCrawlStale(now - asOf) ? asOf : undefined
  const chips = useChips(b, filter)
  const remove = (c: Chip) => {
    set(
      c.key === 'hide'
        ? { hide: undefined, color: undefined, place: undefined, protx: undefined }
        : { [c.key]: undefined, place: undefined, protx: undefined },
    )
  }
  const unplaced = b.unplaced
  return (
    <div className="rx-mapnotes" data-map-notes>
      {stale !== undefined ? (
        <Notice tone="warn" data-stale-crawl>
          <b>{t`The crawl is stale.`}</b> {t`Radar's last crawl finished`}{' '}
          <Time ms={stale} mode="relative" live />
          {t`, so the figures below may be out of date.`}
        </Notice>
      ) : null}
      {chips.length > 0 && b.scope === 'nodes' ? (
        <p className="rx-mapnote" data-filters-off>
          {t`Masternode filters are off while every reachable address is counted: ${chips
            .map((c) => c.label)
            .join('; ')}.`}{' '}
          <button
            type="button"
            className="rx-maplink"
            onClick={() => {
              set(clearedFilters(b.scope))
            }}
          >
            {t`Clear them`}
          </button>
        </p>
      ) : chips.length > 0 ? (
        <ul className="rx-mapchips" aria-label={t`Filters`}>
          {chips.map((c) => (
            <li key={`${c.key}:${c.label}`}>
              <button
                type="button"
                className="rx-mapchip"
                aria-label={t`Remove the filter ${c.label}`}
                onClick={() => {
                  remove(c)
                }}
              >
                {c.label}
                <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
          {chips.length > 1 ? (
            <li>
              <button
                type="button"
                className="rx-maplink"
                onClick={() => {
                  set(clearedFilters(b.scope))
                }}
              >
                {t`Clear all`}
              </button>
            </li>
          ) : null}
        </ul>
      ) : null}
      {!b.loading && (b.bannedOut > 0 || unplaced > 0 || b.scope === 'nodes') ? (
        <p className="rx-mapnote" data-left-out>
          {b.scope === 'nodes' ? (
            <>{t`A node reachable on both IPv4 and IPv6 counts at each address.`} </>
          ) : null}
          {b.bannedOut > 0 ? (
            <>
              {nounOf(b) === 'evo'
                ? plural(b.bannedOut, {
                    one: '# PoSe-banned evonode is not counted: it serves nothing until it is revived.',
                    other:
                      '# PoSe-banned evonodes are not counted: they serve nothing until they are revived.',
                  })
                : plural(b.bannedOut, {
                    one: '# PoSe-banned masternode is not counted: it serves nothing until it is revived.',
                    other:
                      '# PoSe-banned masternodes are not counted: they serve nothing until they are revived.',
                  })}{' '}
              <button
                type="button"
                className="rx-maplink"
                onClick={() => {
                  set({ status: ['enabled', 'pose-banned'], place: undefined })
                }}
              >
                {t`Count them too`}
              </button>{' '}
            </>
          ) : null}
          {unplaced > 0
            ? b.scope === 'nodes'
              ? plural(unplaced, {
                  one: '# reachable address has no place, most likely on Tor or I2P; the shares count it as unknown.',
                  other:
                    '# reachable addresses have no place, most of them on Tor or I2P; the shares count them as unknown.',
                })
              : plural(unplaced, {
                  one: '# has no location the crawl could find; the shares count it as unknown.',
                  other:
                    '# have no location the crawl could find; the shares count them as unknown.',
                })
            : null}
        </p>
      ) : null}
      {search.protx && b.payeeRows && !b.rows.some((r) => r.protx === search.protx) ? (
        <p className="rx-mapnote" role="status" data-node-missing>
          {t`The masternode in the address is not in Radar's list: it may have left the network.`}
        </p>
      ) : null}
    </div>
  )
}

function PlaceCard({
  place,
  board: b,
  count,
  share,
  filter,
  onClose,
}: {
  place: Place
  board: Board
  count: (n: number) => string
  share: (n: number) => string
  filter: MnFilter
  onClose: () => void
}) {
  const { t } = useLingui()
  const providers = place.providers.slice(0, 3)
  const more = place.providers.length - providers.length
  // The list's search is words a row must all hold: the visitor's own search, then the city.
  const q = [filter.q?.trim(), place.city].filter(Boolean).join(' ')
  const listed = b.legacy ? listFilterWith(populationFilter(filter, true), b.legacy.list) : filter
  const listSearch = listed && {
    ...filterFields(b.legacy ? listed : populationFilter(filter)),
    ...(place.country ? { country: [place.country] } : {}),
    ...(q ? { q } : {}),
  }
  return (
    <section className="rx-mapcard" data-place-card={place.id}>
      <header className="rx-mapcard__head">
        <h2 className="rx-mapcard__title">
          <PlaceName place={place} />
        </h2>
        <button type="button" className="rx-mapcard__close" aria-label={t`Close`} onClick={onClose}>
          ×
        </button>
      </header>
      <p className="rx-mapcard__lead" aria-live="polite">
        <b>{count(place.n)}</b> · {t`${share(place.n)} of the total`}
      </p>
      {b.scope === 'nodes' ? null : (
        <dl className="rx-mapcard__facts">
          <div>
            <dt>{t`Answered the last crawl`}</dt>
            <dd>
              {formatInt(place.answering)} / {formatInt(place.n)}
            </dd>
          </div>
          {b.scope === 'mn' ? (
            <div>
              <dt>{t`Evonodes`}</dt>
              <dd>{formatInt(place.evo)}</dd>
            </div>
          ) : null}
          <div>
            <dt>{t`Hosting`}</dt>
            <dd>
              <ul className="rx-mapcard__hosts">
                {providers.map((p) => (
                  <li key={p.org}>
                    <span>{p.org}</span> <span>{formatInt(p.n)}</span>
                  </li>
                ))}
                {more > 0 ? <li>{t`and ${formatInt(more)} more`}</li> : null}
              </ul>
            </dd>
          </div>
        </dl>
      )}
      {b.scope === 'nodes' ? null : listSearch ? (
        <Link className="rx-maplink" to="/masternodes" search={listSearch as never} data-place-list>
          {t`Open them in the masternode list`}
        </Link>
      ) : (
        <p className="rx-note rx-dim" data-place-list-unavailable>
          {t`The masternode list’s filters can’t leave out what the old map link hid. Remove that filter to open these in the list.`}
        </p>
      )}
    </section>
  )
}

function NodePanel({
  row,
  tip,
  standing,
  share,
  onClose,
  onCountBanned,
  onCountTypes,
  onClear,
  paidAt,
}: {
  row: MnRow
  tip: number | undefined
  /** The feed's block that paid it, newer than the crawl's record. */
  paidAt: number | undefined
  standing: Standing
  share: (n: number) => string
  onClose: (() => void) | undefined
  onCountBanned: () => void
  onCountTypes: () => void
  onClear: () => void
}) {
  const { t } = useLingui()
  let where: ReactNode
  let action: { label: string; run: () => void } | undefined
  switch (standing.kind) {
    case 'counted': {
      const place = standing.place
      const others = place.n - 1
      const city = placeText(place)
      const part = share(place.n)
      where =
        others > 0
          ? plural(others, {
              one: `It shares ${city} with # other counted masternode: ${part} of the total run there.`,
              other: `It shares ${city} with # other counted masternodes: ${part} of the total run there.`,
            })
          : t`It is the only counted masternode in ${city}.`
      break
    }
    case 'unplaced':
      where = t`The crawl found no location for it, so it is not on the map.`
      break
    case 'banned':
      where = t`It is PoSe-banned, so it is not counted here. The ring marks where it is.`
      action = { label: t`Count PoSe-banned masternodes too`, run: onCountBanned }
      break
    case 'enabled':
      where = t`It is enabled, and this view counts PoSe-banned masternodes only. The ring marks where it is.`
      action = { label: t`Count enabled masternodes too`, run: onCountBanned }
      break
    case 'type':
      where =
        standing.type === 'regular'
          ? t`It is a regular masternode, and this view counts evonodes. The ring marks where it is.`
          : t`It is an evonode, and this view counts regular masternodes. The ring marks where it is.`
      action = { label: t`Count every masternode`, run: onCountTypes }
      break
    case 'filtered':
      where = t`The filters leave it out, so it is not counted here. The ring marks where it is.`
      action = { label: t`Clear the filters`, run: onClear }
      break
  }
  return (
    <section className="rx-mapcard" data-map-node data-standing={standing.kind}>
      <header className="rx-mapcard__head">
        <h2 className="rx-mapcard__title">{t`This masternode`}</h2>
        {onClose ? (
          <button
            type="button"
            className="rx-mapcard__close"
            aria-label={t`Close`}
            onClick={onClose}
          >
            ×
          </button>
        ) : null}
      </header>
      <p className="rx-mapcard__lead" aria-live="polite">
        {where}
        {action ? (
          <>
            {' '}
            <button type="button" className="rx-maplink" onClick={action.run} data-node-action>
              {action.label}
            </button>
          </>
        ) : null}
      </p>
      <NodeCard row={row} tip={tip} paidAt={paidAt} />
    </section>
  )
}

type RankTab = 'city' | 'country' | 'provider'

/**
 * The rankings by city, country and hosting provider, one at a time under their tabs. In the panel over the map the
 * list scrolls in its own box and loads more as it does; on a narrow screen it runs down the page.
 */
function Rankings({
  board: b,
  controls,
  contained,
  visible,
  onPlace,
}: {
  board: Board
  controls: MapSearchControls
  contained: boolean
  /** Whether the panel that holds the rankings shows. */
  visible: boolean
  onPlace: (id: string | undefined) => void
}) {
  const { t } = useLingui()
  const { search, filter, set } = controls
  const tab: RankTab = search.rank ?? 'city'
  const conc = b.conc
  const cityShare = useShare(conc?.city.total ?? 0)
  const countryShare = useShare(conc?.country.total ?? 0)
  const providerShare = useShare(conc?.provider.total ?? 0)
  const nodes = b.scope === 'nodes'
  const byId = useMemo(() => new Map(b.places.map((p) => [p.id, p])), [b.places])

  const head = (
    <h2 id="map-bars" className="dh-sr">
      {t`Cities, countries and hosting providers`}
    </h2>
  )

  // Every reachable node's countries and providers come from the summary: the cities stay while it loads or fails.
  const summaryState =
    nodes && b.summary?.isError ? 'error' : nodes && b.summary?.isPending ? 'loading' : undefined
  const fromSummary = summaryState ? (
    <section
      className="rx-mrank"
      aria-labelledby="rank-summary"
      data-ranking="rank-summary"
      data-ranking-state={summaryState}
    >
      <h3 id="rank-summary" className="dh-sr">
        {t`Countries and hosting providers`}
      </h3>
      {summaryState === 'error' ? (
        <ErrorState
          error={b.summary!.error}
          source="radar"
          compact
          onRetry={() => void b.summary?.refetch()}
        />
      ) : (
        <Skeleton shape="row" count={6} />
      )}
    </section>
  ) : null

  if (b.loading)
    return (
      <section className="rx-mrankings" aria-labelledby="map-bars" data-map-bars="loading">
        {head}
        <Skeleton shape="row" count={8} />
      </section>
    )
  if (!conc || conc.city.total === 0)
    return (
      <section
        className="rx-mrankings"
        aria-labelledby="map-bars"
        data-map-bars={summaryState ?? 'none'}
      >
        {head}
        <NoneCounted board={b} onClear={() => set(clearedFilters(b.scope))} />
        {summaryState === 'error' ? fromSummary : null}
      </section>
    )

  const tick = nodes ? t`The tick marks half of every reachable address.` : t`The tick marks half.`
  const panel =
    tab === 'city' ? (
      <RankPanel
        id="rank-city"
        title={t`Cities`}
        listLabel={t`Cities, largest first`}
        hint={`${tick} ${t`Pick a city to ring it on the map.`}`}
        c={conc.city}
        items={conc.city.ranked.map((s) => {
          const p = byId.get(s.key)
          return {
            key: s.key,
            n: s.n,
            name: p ? <PlaceName place={p} /> : s.key,
            plain: p ? placeText(p) : s.key,
          }
        })}
        share={cityShare}
        unknown={nodes ? t`No place (mostly Tor and I2P)` : t`No location`}
        shown={(n, all) => t`Showing ${formatInt(n)} of ${formatInt(all)} cities`}
        picked={search.place}
        onPick={onPlace}
        contained={contained}
        visible={visible}
        rowAttr="place-row"
      />
    ) : (
      (fromSummary ??
      (tab === 'country' ? (
        <RankPanel
          id="rank-country"
          title={t`Countries`}
          listLabel={t`Countries, largest first`}
          hint={nodes ? tick : `${tick} ${t`Pick a country to count only its masternodes.`}`}
          c={conc.country}
          items={conc.country.ranked.map((s) => ({
            key: s.key,
            n: s.n,
            name: (
              <>
                <span aria-hidden="true">{flag(s.key)} </span>
                {countryName(s.key)}
              </>
            ),
            plain: countryName(s.key),
          }))}
          share={countryShare}
          unknown={nodes ? t`No location (mostly Tor and I2P)` : t`No location`}
          shown={(n, all) => t`Showing ${formatInt(n)} of ${formatInt(all)} countries`}
          picked={filter.country?.length === 1 ? filter.country[0] : undefined}
          onPick={
            nodes
              ? undefined
              : (key) => {
                  set({ country: key === undefined ? undefined : [key], place: undefined })
                }
          }
          contained={contained}
          visible={visible}
        />
      ) : (
        <RankPanel
          id="rank-provider"
          title={t`Hosting providers`}
          listLabel={t`Hosting providers, largest first`}
          hint={nodes ? tick : `${tick} ${t`Pick a provider to count only its masternodes.`}`}
          c={conc.provider}
          items={conc.provider.ranked.map((s) => ({
            key: s.key,
            n: s.n,
            name: s.key.replace(/\.$/, ''),
            plain: s.key.replace(/\.$/, ''),
          }))}
          share={providerShare}
          unknown={nodes ? t`No provider on record (mostly Tor and I2P)` : t`No provider on record`}
          shown={(n, all) => t`Showing ${formatInt(n)} of ${formatInt(all)} hosting providers`}
          picked={
            conc.provider.ranked.find((s) => s.asns?.join(',') === filter.host?.join(','))?.key
          }
          onPick={
            nodes
              ? undefined
              : (key) => {
                  const s =
                    key === undefined ? undefined : conc.provider.ranked.find((r) => r.key === key)
                  set({ host: s?.asns?.length ? s.asns : undefined, place: undefined })
                }
          }
          contained={contained}
          visible={visible}
        />
      )))
    )

  return (
    <section className="rx-mrankings" aria-labelledby="map-bars" data-map-bars={summaryState ?? ''}>
      {head}
      <SegFilter
        label={t`Ranking`}
        options={[
          { id: 'city', label: t`Cities` },
          { id: 'country', label: t`Countries` },
          { id: 'provider', label: t`Providers` },
        ]}
        value={tab}
        onChange={(id) => {
          set({ rank: id === 'city' ? undefined : (id as Exclude<RankTab, 'city'>) })
        }}
      />
      <Fragment key={tab}>{panel}</Fragment>
    </section>
  )
}
