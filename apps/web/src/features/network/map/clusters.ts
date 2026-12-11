/** One place to draw, in map units, with how many nodes it stands for. */
export interface ClusterPoint {
  id: string
  x: number
  y: number
  n: number
}

/** One marker: a place on its own, or places whose markers would touch at this zoom, drawn as one. */
export interface Cluster {
  /** Its largest member's id, so a marker keeps its identity while smaller places join or leave it. */
  id: string
  /** Map units: the members' centre, weighted by their counts. */
  x: number
  y: number
  n: number
  /** Member ids, largest first. */
  members: string[]
}

/** A lone node's dot. */
export const DOT_PX = 4.5
export const MARKER_MAX_PX = 27

/**
 * A marker's radius on screen. It does not follow the zoom, and it grows gently with the count: the number written in
 * the marker carries the size, the circle only hints at it.
 */
export function markerPx(n: number): number {
  return n <= 1 ? DOT_PX : Math.min(MARKER_MAX_PX, 9 + 2.4 * Math.log(n))
}

/** The count as a marker writes it: whole up to 999, then "1.6K", then "12K". */
export function markerCount(n: number): string {
  if (n < 1000) return String(n)
  if (n < 9950) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K`
  return `${String(Math.round(n / 1000))}K`
}

const larger = (a: ClusterPoint, b: ClusterPoint) => b.n - a.n || (a.id < b.id ? -1 : 1)

interface Group {
  x: number
  y: number
  n: number
  r: number
  /** Largest first. */
  members: ClusterPoint[]
}

const largerGroup = (a: Group, b: Group) => b.n - a.n || larger(a.members[0]!, b.members[0]!)

/**
 * Merges the pair of markers that overlaps most, again and again, until no two come within `gapPx` of each other at
 * this scale. Markers that touch nothing are left as they are, so the result is made of whole markers of `from`.
 */
function mergeTouching(
  from: readonly Group[],
  unitsPerPx: number,
  radiusPx: (n: number) => number,
  gapPx: number,
): readonly Group[] {
  const groups: (Group | undefined)[] = [...from]
  const overlap = (g: Group, o: Group): number =>
    (g.r + o.r + gapPx) * unitsPerPx - Math.hypot(g.x - o.x, g.y - o.y)
  /** For each marker, the one it overlaps most and by how much: the next merge is the deepest of these. */
  const partner: number[] = []
  const depth: number[] = []
  const seek = (i: number) => {
    const g = groups[i]!
    partner[i] = -1
    depth[i] = 0
    for (let j = 0; j < groups.length; j++) {
      const o = groups[j]
      if (!o || j === i) continue
      const by = overlap(g, o)
      if (by > depth[i]) {
        depth[i] = by
        partner[i] = j
      }
    }
  }
  for (let i = 0; i < groups.length; i++) seek(i)
  let changed = false
  for (;;) {
    let a = -1
    for (let i = 0; i < groups.length; i++) {
      if (groups[i] && partner[i]! >= 0 && (a < 0 || depth[i]! > depth[a]!)) a = i
    }
    if (a < 0) break
    changed = true
    const b = partner[a]!
    const g = groups[a]!
    const o = groups[b]!
    const n = g.n + o.n
    const merged: Group = {
      x: (g.x * g.n + o.x * o.n) / n,
      y: (g.y * g.n + o.y * o.n) / n,
      n,
      r: radiusPx(n),
      members: [...g.members, ...o.members].sort(larger),
    }
    groups[a] = merged
    groups[b] = undefined
    seek(a)
    for (let i = 0; i < groups.length; i++) {
      const other = groups[i]
      if (!other || i === a) continue
      if (partner[i] === a || partner[i] === b) {
        seek(i)
        continue
      }
      const by = overlap(other, merged)
      if (by > depth[i]!) {
        depth[i] = by
        partner[i] = a
      }
    }
  }
  return changed ? groups.filter((g) => g !== undefined).sort(largerGroup) : from
}

/**
 * The scale (pixels per map unit) from which every place stands alone: where the two places hardest to tell apart
 * stop touching. Places at the very same spot never part, so the answer is capped.
 */
export function splitScale(
  points: readonly ClusterPoint[],
  radiusPx: (n: number) => number = markerPx,
  gapPx = 4,
  cap = 600,
): number {
  let need = 0
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!
    if (p.n <= 0) continue
    for (let j = i + 1; j < points.length; j++) {
      const q = points[j]!
      if (q.n <= 0) continue
      const d = Math.hypot(p.x - q.x, p.y - q.y)
      const s = d > 0 ? (radiusPx(p.n) + radiusPx(q.n) + gapPx) / d : Infinity
      if (s > need) need = s
    }
  }
  return Math.min(cap, need)
}

/** Zoom levels are quarter octaves of the scale: the markers are worked out once per level, not per frame. */
const LEVELS_PER_OCTAVE = 4

/**
 * The level a scale belongs to, rounded down: markers worked out for a level are drawn at that scale or closer, where
 * they sit further apart on screen, so they still never touch.
 */
export const zoomLevel = (pxPerUnit: number): number =>
  Math.floor(Math.log2(pxPerUnit) * LEVELS_PER_OCTAVE + 1e-9)

export const levelScale = (level: number): number => 2 ** (level / LEVELS_PER_OCTAVE)

/** The markers of every zoom level. */
export interface ClusterLevels {
  /** The markers of a level, largest first. */
  at: (level: number) => readonly Cluster[]
  /** The marker a place is drawn in at a level. */
  of: (level: number, id: string) => Cluster | undefined
}

/** The markers are worked out from this level down to its negative: 4,096 pixels per map unit, and one pixel per 4,096 units. */
const TOP_LEVEL = 12 * LEVELS_PER_OCTAVE

/**
 * The markers for every zoom level, nested. At the closest level places whose markers would come within `gapPx` of
 * each other are merged, the pair that overlaps most first, until no two markers touch; each level further out does
 * the same to the markers of the level before it. So a marker is made of whole markers of the next closer level: it
 * only ever parts as the map comes closer, a place that stands alone at one level stands alone at every closer one,
 * and no two markers touch at any level. `radiusPx` gives a marker's radius for a count. A level depends on its scale
 * alone, never on where the map is panned to; it is worked out the first time it is asked for, and kept.
 */
export function clusterLevels(
  points: readonly ClusterPoint[],
  radiusPx: (n: number) => number = markerPx,
  gapPx = 4,
): ClusterLevels {
  const places = [...points]
    .filter((p) => p.n > 0)
    .sort(larger)
    .map((p): Group => ({ x: p.x, y: p.y, n: p.n, r: radiusPx(p.n), members: [p] }))
  const apart = Math.log2(splitScale(points, radiusPx, gapPx, Infinity)) * LEVELS_PER_OCTAVE
  const top = Math.max(-TOP_LEVEL, Math.min(TOP_LEVEL, Math.ceil(apart)))
  const groups = new Map([[top, mergeTouching(places, 1 / levelScale(top), radiusPx, gapPx)]])
  let lowest = top
  const groupsAt = (level: number): readonly Group[] => {
    const l = level < top ? Math.max(level, -TOP_LEVEL) : top
    while (lowest > l) {
      const closer = groups.get(lowest)!
      lowest -= 1
      groups.set(lowest, mergeTouching(closer, 1 / levelScale(lowest), radiusPx, gapPx))
    }
    return groups.get(l)!
  }
  const drawn = new Map<readonly Group[], { list: Cluster[]; of: Map<string, Cluster> }>()
  const markersAt = (level: number) => {
    const g = groupsAt(level)
    let m = drawn.get(g)
    if (!m) {
      const list = g.map((c): Cluster => ({
        id: c.members[0]!.id,
        x: c.x,
        y: c.y,
        n: c.n,
        members: c.members.map((p) => p.id),
      }))
      const of = new Map<string, Cluster>()
      for (const c of list) for (const id of c.members) of.set(id, c)
      m = { list, of }
      drawn.set(g, m)
    }
    return m
  }
  return {
    at: (level) => markersAt(level).list,
    of: (level, id) => markersAt(level).of.get(id),
  }
}

/**
 * The first level from `from` up to `deepest` at which a place's marker holds no more places than it does at the
 * deepest zoom: where it stands alone, or with only the places it never parts from.
 */
export function partedLevel(
  levels: ClusterLevels,
  id: string,
  from: number,
  deepest: number,
): number {
  const held = (level: number) => levels.of(level, id)?.members.length ?? 1
  const fewest = held(deepest)
  if (from >= deepest || held(from) <= fewest) return from
  let lo = from
  let hi = deepest
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2)
    if (held(mid) <= fewest) hi = mid
    else lo = mid
  }
  return hi
}
