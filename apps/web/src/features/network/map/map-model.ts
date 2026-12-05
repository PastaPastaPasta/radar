import type { MnFilter } from '@/data/masternodes/filter'
import type { MnRow } from '@/data/masternodes/rows'
import type { RadarGeo, RadarSummary } from '@/data/radar/schemas'
import { byOrg, UNKNOWN } from '../nodes/census-math'

/** What the page counts: enabled masternodes, enabled evonodes, or every node that answered the crawl. */
export type Scope = 'mn' | 'evo' | 'nodes'

export interface MapScopeSearch extends MnFilter {
  layer: 'mn' | 'nodes'
}

export function scopeOf(search: MapScopeSearch): Scope {
  if (search.layer === 'nodes') return 'nodes'
  const type = search.type
  return type?.length === 1 && type[0] === 'evo' ? 'evo' : 'mn'
}

/** The address change that switches to a scope; the masternode filters stay, `type` follows the scope. */
export function scopeChange(scope: Scope): { layer: 'mn' | 'nodes'; type: ['evo'] | undefined } {
  return scope === 'nodes'
    ? { layer: 'nodes', type: undefined }
    : { layer: 'mn', type: scope === 'evo' ? ['evo'] : undefined }
}

/**
 * The filter behind the page's masternodes. A PoSe-banned masternode serves nothing, so it is left out unless the
 * address asks for it with `status`. A link from the old map (`legacy`) counts what that map counted, every status,
 * before its own hidden categories apply: `color=pose&hide=enabled` meant the PoSe-banned ones.
 */
export function populationFilter(filter: MnFilter, legacy = false): MnFilter {
  if (filter.status) return filter
  return { ...filter, status: legacy ? ['enabled', 'pose-banned'] : ['enabled'] }
}

/** Whether the address narrows the masternodes beyond the scope itself (a search, a country, a host, …). */
export function isNarrowed(filter: MnFilter): boolean {
  return (
    filter.q !== undefined ||
    filter.reach !== undefined ||
    (filter.status !== undefined &&
      !(filter.status.length === 1 && filter.status[0] === 'enabled')) ||
    filter.country !== undefined ||
    filter.version !== undefined ||
    filter.host !== undefined ||
    filter.dkg !== undefined ||
    filter.quantum !== undefined ||
    (filter.type?.length === 1 && filter.type[0] === 'regular')
  )
}

/** Why the masternode in the address is, or is not, among the ones the page counts. */
export type Standing =
  | { kind: 'counted'; place: Place }
  | { kind: 'unplaced' }
  | { kind: 'banned' }
  /** Enabled, in a view that counts PoSe-banned masternodes only. */
  | { kind: 'enabled' }
  | { kind: 'type'; type: 'regular' | 'evo' }
  | { kind: 'filtered' }

export function standingOf(
  row: MnRow,
  members: readonly MnRow[],
  places: readonly Place[],
  filter: MnFilter,
  legacy = false,
): Standing {
  if (row.crawl?.lat == null || row.crawl.lon == null) return { kind: 'unplaced' }
  if (members.includes(row)) {
    const place = placeOfRow(places, row)
    if (place) return { kind: 'counted', place }
  }
  const status = populationFilter(filter, legacy).status
  if (status && !status.includes(row.status))
    return row.status === 'pose-banned' ? { kind: 'banned' } : { kind: 'enabled' }
  if (filter.type && !filter.type.includes(row.type)) return { kind: 'type', type: row.type }
  return { kind: 'filtered' }
}

// ---- sizes and shares ----

/** A disc's radius in map units at the world's scale. Its area is proportional to the count. */
export const DISC_K = 0.95
export const discRadius = (n: number): number => DISC_K * Math.sqrt(n)
/** The smallest disc drawn, in screen pixels: a city with a few nodes stays visible and clickable. */
export const MIN_DISC_PX = 2.5

/**
 * A disc's radius on screen, in pixels, given the map's units per pixel and the view's scale. The map and its size
 * key both draw from this, so the key always matches the discs.
 */
export const discPx = (n: number, unitsPerPx: number, scale: number): number =>
  Math.max((discRadius(n) * scale) / unitsPerPx, MIN_DISC_PX)

/** The count below which a disc is drawn at the smallest size rather than to scale. */
export const smallestToScale = (unitsPerPx: number, scale: number): number =>
  Math.ceil(((MIN_DISC_PX * unitsPerPx) / (DISC_K * scale)) ** 2)

/**
 * A share as the fraction to print with `digits` decimals of a percent, never rounded up to the whole when part of
 * it is missing: 199 of 200 prints as 99%, not 100%.
 */
export function shownFraction(n: number, total: number, digits: number): number {
  if (total <= 0) return 0
  const f = n / total
  const step = 10 ** (digits + 2)
  return f < 1 && Math.round(f * step) >= step ? Math.floor(f * step) / step : f
}

/**
 * How a ranking's half is said: one group named when it alone holds more than half, "half in k groups" otherwise,
 * and nothing when no number of groups holds half. An exact half is never pinned on one group of a tie.
 */
export type HalfForm =
  { kind: 'one'; share: Share; total: number } | { kind: 'half'; k: number } | { kind: 'none' }

export function halfForm(c: Concentration): HalfForm {
  const top = c.ranked[0]
  if (!top || c.toHalf === undefined || c.total === 0) return { kind: 'none' }
  if (c.toHalf === 1 && top.n * 2 > c.total) return { kind: 'one', share: top, total: c.total }
  return { kind: 'half', k: c.toHalf }
}

// ---- places ----

/** One city on the map. Districts the geolocation names apart ("Singapore (Pioneer)") are folded into their city. */
export interface Place {
  id: string
  city: string | null
  country: string | null
  lat: number
  lon: number
  n: number
  /** Masternodes only: how many are evonodes, how many answered the crawl, and who hosts them (largest first). */
  evo: number
  answering: number
  providers: { org: string; n: number }[]
}

/** "Frankfurt am Main (Innenstadt I)" is Frankfurt am Main. */
export const baseCity = (city: string | null | undefined): string | null =>
  city ? city.replace(/\s*\([^)]*\)\s*$/, '').trim() || city : null

const placeId = (
  country: string | null | undefined,
  city: string | null,
  lat: number,
  lon: number,
) => (city ? `${country ?? ''}:${city}` : `${lat.toFixed(2)},${lon.toFixed(2)}`)

interface Builder {
  place: Place
  /** Rows at each exact point, so the place sits where most of them are. */
  points: Map<string, { lat: number; lon: number; n: number }>
  providers: Map<string, number>
}

function addTo(
  builders: Map<string, Builder>,
  at: {
    lat: number
    lon: number
    city: string | null | undefined
    country: string | null | undefined
  },
  n: number,
): Builder {
  const city = baseCity(at.city)
  const id = placeId(at.country, city, at.lat, at.lon)
  let b = builders.get(id)
  if (!b) {
    b = {
      place: {
        id,
        city,
        country: at.country ?? null,
        lat: at.lat,
        lon: at.lon,
        n: 0,
        evo: 0,
        answering: 0,
        providers: [],
      },
      points: new Map(),
      providers: new Map(),
    }
    builders.set(id, b)
  }
  b.place.n += n
  const key = `${at.lat},${at.lon}`
  const p = b.points.get(key) ?? { lat: at.lat, lon: at.lon, n: 0 }
  p.n += n
  b.points.set(key, p)
  return b
}

function finish(builders: Map<string, Builder>): Place[] {
  return [...builders.values()]
    .map(({ place, points, providers }) => {
      const where = [...points.values()].sort((a, b) => b.n - a.n)[0]!
      return {
        ...place,
        lat: where.lat,
        lon: where.lon,
        providers: [...providers]
          .map(([org, n]) => ({ org, n }))
          .sort((a, b) => b.n - a.n || a.org.localeCompare(b.org)),
      }
    })
    .sort(byCount)
}

const byCount = (a: Place, b: Place) =>
  b.n - a.n || (a.city ?? '').localeCompare(b.city ?? '') || a.id.localeCompare(b.id)

/** The cities of these masternodes, largest first. A row the crawl could not place is left out (see `unplaced`). */
export function placesOfRows(rows: readonly MnRow[]): Place[] {
  const builders = new Map<string, Builder>()
  for (const r of rows) {
    const c = r.crawl
    if (c?.lat == null || c.lon == null) continue
    const b = addTo(builders, { lat: c.lat, lon: c.lon, city: c.city, country: c.country }, 1)
    if (r.type === 'evo') b.place.evo++
    if (c.reachable === true) b.place.answering++
    const org = c.as_org ?? UNKNOWN
    b.providers.set(org, (b.providers.get(org) ?? 0) + 1)
  }
  return finish(builders)
}

/** The cities of every node that answered the crawl, from Radar's geo document. */
export function placesOfGeo(geo: RadarGeo): Place[] {
  const builders = new Map<string, Builder>()
  for (const p of geo.points) if (p.nodes > 0) addTo(builders, p, p.nodes)
  return finish(builders)
}

export const unplaced = (rows: readonly MnRow[]): number =>
  rows.filter((r) => r.crawl?.lat == null || r.crawl.lon == null).length

export const findPlace = (places: readonly Place[], id: string | undefined): Place | undefined =>
  id === undefined ? undefined : places.find((p) => p.id === id)

/** The place a masternode is counted in. */
export function placeOfRow(places: readonly Place[], row: MnRow): Place | undefined {
  const c = row.crawl
  if (c?.lat == null || c.lon == null) return undefined
  return findPlace(places, placeId(c.country, baseCity(c.city), c.lat, c.lon))
}

// ---- concentration ----

/** One group in a share bar: a city, a country or a hosting provider. `filter` narrows the page to it, when it can. */
export interface Share {
  key: string
  n: number
  /** Autonomous system numbers for a provider, so the group can be filtered by `host`. */
  asns?: string[]
}

export interface Concentration {
  /** Every group the crawl could name, largest first. */
  ranked: Share[]
  /** The nodes no group holds: no location (Tor, I2P, no address), or no hosting record. */
  unknown: number
  /** Every node counted, the unknown ones included: the shares' denominator. */
  total: number
  /** The fewest groups that together hold at least half of `total`; undefined when even all of them hold less. */
  toHalf: number | undefined
}

export function concentration(groups: readonly Share[], unknown: number): Concentration {
  const ranked = groups
    .filter((g) => g.n > 0)
    .sort((a, b) => b.n - a.n || a.key.localeCompare(b.key))
  const total = ranked.reduce((a, g) => a + g.n, 0) + unknown
  let held = 0
  let toHalf: number | undefined
  for (let i = 0; i < ranked.length; i++) {
    held += ranked[i]!.n
    if (held * 2 >= total) {
      toHalf = i + 1
      break
    }
  }
  return { ranked, unknown, total, toHalf: total === 0 ? undefined : toHalf }
}

export interface Concentrations {
  city: Concentration
  country: Concentration
  provider: Concentration
}

function counted<K>(items: readonly K[], keyOf: (k: K) => string | null | undefined) {
  const m = new Map<string, number>()
  let unknown = 0
  for (const it of items) {
    const k = keyOf(it)
    if (k) m.set(k, (m.get(k) ?? 0) + 1)
    else unknown++
  }
  return { groups: [...m].map(([key, n]) => ({ key, n })), unknown }
}

/** Cities, countries and hosting providers of these masternodes. */
export function concentrationsOfRows(
  rows: readonly MnRow[],
  places: readonly Place[],
): Concentrations {
  const countries = counted(rows, (r) => (r.crawl?.lat == null ? null : r.crawl.country))
  const asns = new Map<string, Set<string>>()
  const providers = counted(rows, (r) => {
    const org = r.crawl?.as_org
    if (org && r.crawl?.asn != null) {
      const set = asns.get(org) ?? new Set()
      set.add(String(r.crawl.asn))
      asns.set(org, set)
    }
    return org
  })
  return {
    city: concentration(
      places.map((p) => ({ key: p.id, n: p.n })),
      unplaced(rows),
    ),
    country: concentration(countries.groups, countries.unknown),
    provider: concentration(
      providers.groups.map((g) => ({ ...g, asns: [...(asns.get(g.key) ?? [])].sort() })),
      providers.unknown,
    ),
  }
}

/** Every reachable node: cities from the geo document, countries and providers from the crawl's summary. */
export function concentrationsOfNodes(
  places: readonly Place[],
  unlocated: number,
  summary: RadarSummary | undefined,
): Concentrations {
  const dist = summary?.dists.all
  const country = (dist?.country ?? []).filter(([k]) => k !== UNKNOWN)
  const orgs = byOrg(dist?.asn ?? [])
  return {
    city: concentration(
      places.map((p) => ({ key: p.id, n: p.n })),
      unlocated,
    ),
    country: concentration(
      country.map(([key, n]) => ({ key, n })),
      (dist?.country ?? []).filter(([k]) => k === UNKNOWN).reduce((a, [, n]) => a + n, 0),
    ),
    provider: concentration(
      orgs.filter((o) => o.org !== UNKNOWN).map((o) => ({ key: o.org, n: o.n, asns: o.asns })),
      orgs.filter((o) => o.org === UNKNOWN).reduce((a, o) => a + o.n, 0),
    ),
  }
}

/** The share bar's segments: the `top` largest groups, then the rest together, then the unknown. */
export function segments(
  c: Concentration,
  top = 5,
): { kind: 'group' | 'rest' | 'unknown'; share: Share | undefined; n: number; rank: number }[] {
  const named = c.ranked.slice(0, top).map((share, rank) => ({
    kind: 'group' as const,
    share,
    n: share.n,
    rank,
  }))
  const rest = c.ranked.slice(top).reduce((a, g) => a + g.n, 0)
  return [
    ...named,
    ...(rest > 0 ? [{ kind: 'rest' as const, share: undefined, n: rest, rank: top }] : []),
    ...(c.unknown > 0
      ? [{ kind: 'unknown' as const, share: undefined, n: c.unknown, rank: top + 1 }]
      : []),
  ]
}

// ---- the map's labels ----

export interface LabelBox {
  id: string
  /** The disc: centre and radius, in map units. */
  x: number
  y: number
  r: number
  /** The label's size in map units. */
  w: number
  h: number
}

export interface PlacedLabel {
  id: string
  /** Top-left corner of the label, in map units. */
  x: number
  y: number
  anchor: 'start' | 'middle' | 'end'
}

const overlaps = (
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
  padX = 0,
  padY = 0,
) =>
  a.x - padX < b.x + b.w &&
  b.x - padX < a.x + a.w &&
  a.y - padY < b.y + b.h &&
  b.y - padY < a.y + a.h

/** The keep-clear square around a disc: a label may not cover another city's disc. */
const disc = (o: LabelBox) => {
  const h = Math.max(o.r * 0.85, 1.5)
  return { x: o.x - h, y: o.y - h, w: 2 * h, h: 2 * h }
}

/**
 * Labels the largest places first, beside their disc (right, left, above, below, or diagonal), skipping any that
 * would cover a label already placed or another city's disc, or run off the map. The rest are named on hover and in the list.
 */
export function placeLabels(
  boxes: readonly LabelBox[],
  bounds: { x: number; y: number; w: number; h: number },
  max: number,
  options?: { strictDiscs?: boolean },
): PlacedLabel[] {
  const placed: (PlacedLabel & { w: number; h: number })[] = []
  const discs = boxes.map((o) => ({ id: o.id, r: o.r, box: disc(o) }))
  const minR = boxes.reduce((m, o) => Math.min(m, o.r), Infinity)
  const significant = discs.filter((o) => o.r > minR * 1.15)
  const strictDiscs = options?.strictDiscs === true
  for (const b of boxes) {
    if (placed.length >= max) break
    const gap = b.r * 0.25 + b.h * 0.2
    const side = b.r + gap
    const diag = b.r * 0.72 + gap
    const padX = b.h * 0.35
    const padY = b.h * 0.25
    const tries: PlacedLabel[] = [
      { id: b.id, x: b.x + side, y: b.y - b.h / 2, anchor: 'start' },
      { id: b.id, x: b.x - side - b.w, y: b.y - b.h / 2, anchor: 'end' },
      { id: b.id, x: b.x - b.w / 2, y: b.y - side - b.h, anchor: 'middle' },
      { id: b.id, x: b.x - b.w / 2, y: b.y + side, anchor: 'middle' },
      { id: b.id, x: b.x + diag, y: b.y - diag - b.h, anchor: 'start' },
      { id: b.id, x: b.x - diag - b.w, y: b.y - diag - b.h, anchor: 'end' },
      { id: b.id, x: b.x + diag, y: b.y + diag, anchor: 'start' },
      { id: b.id, x: b.x - diag - b.w, y: b.y + diag, anchor: 'end' },
    ]
    const fits = (p: PlacedLabel, avoid: typeof discs) => {
      const box = { x: p.x, y: p.y, w: b.w, h: b.h }
      const inside =
        box.x >= bounds.x &&
        box.y >= bounds.y &&
        box.x + box.w <= bounds.x + bounds.w &&
        box.y + box.h <= bounds.y + bounds.h
      return (
        inside &&
        !placed.some((q) => overlaps(box, q, padX, padY)) &&
        !avoid.some((o) => o.id !== b.id && overlaps(box, o.box))
      )
    }
    // Prefer a spot clear of every disc; for major cities ringed by tiny dots, still avoid all significant discs unless strictDiscs is requested.
    const fit =
      tries.find((p) => fits(p, discs)) ??
      (!strictDiscs && b.r > minR * 1.15 ? tries.find((p) => fits(p, significant)) : undefined)
    if (fit) placed.push({ ...fit, w: b.w, h: b.h })
  }
  return placed.map(({ id, x, y, anchor }) => ({ id, x, y, anchor }))
}
