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
  members: ClusterPoint[]
}

/**
 * The markers for one zoom level. Places whose markers would come within `gapPx` of each other are merged, the pair
 * that overlaps most first, until no two markers touch. `unitsPerPx` is the map's scale; `radiusPx` gives a marker's
 * radius for a count. The result depends on the scale alone, never on where the map is panned to.
 */
export function clusterPlaces(
  points: readonly ClusterPoint[],
  unitsPerPx: number,
  radiusPx: (n: number) => number = markerPx,
  gapPx = 4,
): Cluster[] {
  const groups: (Group | undefined)[] = [...points]
    .filter((p) => p.n > 0)
    .sort(larger)
    .map((p) => ({ x: p.x, y: p.y, n: p.n, r: radiusPx(p.n), members: [p] }))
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
  for (;;) {
    let a = -1
    for (let i = 0; i < groups.length; i++) {
      if (groups[i] && partner[i]! >= 0 && (a < 0 || depth[i]! > depth[a]!)) a = i
    }
    if (a < 0) break
    const b = partner[a]!
    const g = groups[a]!
    const o = groups[b]!
    const n = g.n + o.n
    const merged: Group = {
      x: (g.x * g.n + o.x * o.n) / n,
      y: (g.y * g.n + o.y * o.n) / n,
      n,
      r: radiusPx(n),
      members: [...g.members, ...o.members],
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
  return groups
    .filter((g) => g !== undefined)
    .map((g) => {
      const members = [...g.members].sort(larger)
      return { id: members[0]!.id, x: g.x, y: g.y, n: g.n, members: members.map((m) => m.id) }
    })
    .sort((p, q) => q.n - p.n || (p.id < q.id ? -1 : 1))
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
    for (let j = i + 1; j < points.length; j++) {
      const q = points[j]!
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
