import { describe, expect, it } from 'vitest'
import mainnetGeo from '@/test/fixtures/http/radar/mainnet/geo.json'
import testnetGeo from '@/test/fixtures/http/radar/testnet/geo.json'
import { projectWorld } from '@/ui/world-map'
import {
  clusterLevels,
  levelScale,
  markerCount,
  markerPx,
  partedLevel,
  splitScale,
  zoomLevel,
  type Cluster,
  type ClusterPoint,
} from './clusters'

/** A spread like the crawl's: dense knots (a continent's data centres) and loners, counts from 1 to hundreds. */
function scatter(count: number): ClusterPoint[] {
  let seed = 7
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return seed / 2147483648
  }
  const knots = [
    [505, 110],
    [250, 150],
    [820, 240],
    [530, 120],
  ] as const
  return Array.from({ length: count }, (_, i) => {
    const knot = knots[i % knots.length]!
    const loose = i % 5 === 0
    return {
      id: `p${String(i).padStart(3, '0')}`,
      x: loose ? 60 + rand() * 900 : knot[0] + (rand() - 0.5) * 40,
      y: loose ? 20 + rand() * 380 : knot[1] + (rand() - 0.5) * 30,
      n: i % 17 === 0 ? 100 + Math.floor(rand() * 400) : 1 + Math.floor(rand() * rand() * 30),
    }
  })
}

const GAP = 4

/** The recorded crawl's cities as the map draws them: one point per city, counted in reachable addresses. */
function recorded(geo: typeof mainnetGeo): ClusterPoint[] {
  return geo.body.points.map((p, i) => {
    const [x, y] = projectWorld(p.lon, p.lat)
    return { id: `${String(i).padStart(3, '0')} ${p.city}`, x, y, n: p.nodes }
  })
}

function touching(clusters: readonly Cluster[], unitsPerPx: number): [string, string][] {
  const pairs: [string, string][] = []
  for (let i = 0; i < clusters.length; i++)
    for (let j = i + 1; j < clusters.length; j++) {
      const a = clusters[i]!
      const b = clusters[j]!
      const px = Math.hypot(a.x - b.x, a.y - b.y) / unitsPerPx
      if (px < markerPx(a.n) + markerPx(b.n) + GAP - 1e-6) pairs.push([a.id, b.id])
    }
  return pairs
}

const POINTS = scatter(170)
const TOTAL = POINTS.reduce((a, p) => a + p.n, 0)
const SCALES = [0.4, 0.9, 1.4, 3, 8, 20, 60, 200]
const LEVELS = clusterLevels(POINTS, markerPx, GAP)
const at = (scale: number) => LEVELS.at(zoomLevel(scale))

describe('clusterLevels', () => {
  it.each(SCALES)('leaves no two markers touching at %s px per unit', (scale) => {
    expect(touching(at(scale), 1 / scale)).toEqual([])
    expect(touching(at(scale), 1 / levelScale(zoomLevel(scale)))).toEqual([])
  })

  it.each(SCALES)('counts every node once at %s px per unit', (scale) => {
    const clusters = at(scale)
    expect(clusters.reduce((a, c) => a + c.n, 0)).toBe(TOTAL)
    const members = clusters.flatMap((c) => c.members)
    expect(members).toHaveLength(POINTS.length)
    expect(new Set(members).size).toBe(POINTS.length)
    for (const c of clusters) {
      const sum = c.members.reduce((a, id) => a + POINTS.find((p) => p.id === id)!.n, 0)
      expect(c.n).toBe(sum)
      for (const id of c.members) expect(LEVELS.of(zoomLevel(scale), id)).toBe(c)
    }
  })

  it('merges at the world’s scale and splits as the map comes closer', () => {
    const counts = SCALES.map((s) => at(s).length)
    expect(counts[0]).toBeLessThan(POINTS.length / 4)
    for (let i = 1; i < counts.length; i++) expect(counts[i]).toBeGreaterThanOrEqual(counts[i - 1]!)
  })

  it('draws every place on its own from the scale `splitScale` names', () => {
    const scale = splitScale(POINTS, markerPx, GAP)
    expect(Number.isFinite(scale)).toBe(true)
    const apart = LEVELS.at(zoomLevel(scale) + 1)
    expect(apart).toHaveLength(POINTS.length)
    expect(apart.every((c) => c.members.length === 1)).toBe(true)
    for (const c of apart) {
      const p = POINTS.find((q) => q.id === c.id)!
      expect([c.x, c.y, c.n]).toEqual([p.x, p.y, p.n])
    }
    expect(LEVELS.at(zoomLevel(scale) - 1).length).toBeLessThan(POINTS.length)
    expect(LEVELS.at(400)).toBe(apart)
  })

  it('names a marker after its largest member, so it keeps its identity as places join it', () => {
    for (const scale of SCALES) {
      for (const c of at(scale)) {
        const members = c.members.map((id) => POINTS.find((p) => p.id === id)!)
        expect(c.id).toBe(members[0]!.id)
        expect(Math.max(...members.map((m) => m.n))).toBe(members[0]!.n)
      }
    }
    const far = new Set(at(0.9).map((c) => c.id))
    const near = new Set(at(3).map((c) => c.id))
    for (const id of far) expect(near.has(id)).toBe(true)
  })

  it('gives the same markers whatever order the places come in', () => {
    const shuffled = clusterLevels([...POINTS].reverse(), markerPx, GAP)
    for (const scale of [0.9, 3, 20]) {
      expect(shuffled.at(zoomLevel(scale))).toEqual(at(scale))
    }
  })

  it('sets a merged marker at its members’ centre, weighted by their counts', () => {
    const [c] = clusterLevels([
      { id: 'a', x: 0, y: 0, n: 30 },
      { id: 'b', x: 4, y: 8, n: 10 },
    ]).at(0)
    expect(c).toEqual({ id: 'a', x: 1, y: 2, n: 40, members: ['a', 'b'] })
  })

  it('keeps places at the very same spot together at every level, and caps the scale that would part them', () => {
    const same = [
      { id: 'a', x: 10, y: 10, n: 3 },
      { id: 'b', x: 10, y: 10, n: 2 },
      { id: 'c', x: 300, y: 10, n: 2 },
    ]
    expect(splitScale(same, markerPx, GAP, 600)).toBe(600)
    const levels = clusterLevels(same)
    for (const level of [-40, 0, 40, 400]) {
      expect(levels.of(level, 'b')?.members).toContain('a')
    }
    expect(levels.at(40).map((c) => c.members)).toEqual([['a', 'b'], ['c']])
  })

  it('leaves out places that count nothing', () => {
    expect(clusterLevels([{ id: 'a', x: 1, y: 1, n: 0 }]).at(0)).toEqual([])
    const levels = clusterLevels([
      { id: 'a', x: 1, y: 1, n: 0 },
      { id: 'b', x: 1, y: 1, n: 4 },
    ])
    expect(levels.at(-8).map((c) => c.members)).toEqual([['b']])
  })

  it('answers for any level, however far out or close', () => {
    for (const level of [-1e6, -Infinity, 1e6, Infinity, Number.NaN]) {
      expect(LEVELS.at(level).reduce((a, c) => a + c.n, 0)).toBe(TOTAL)
    }
    expect(LEVELS.at(-1e6)).toHaveLength(1)
  })
})

/** Random places: some spread over the map, some in tight knots, some at the very same spot. */
function random(seed: number, count: number): ClusterPoint[] {
  let s = seed
  const rand = () => {
    s = (s * 1103515245 + 12345) % 2147483648
    return s / 2147483648
  }
  const out: ClusterPoint[] = []
  for (let i = 0; i < count; i++) {
    const kind = rand()
    const near = out.length > 0 ? out[Math.floor(rand() * out.length)]! : undefined
    const spread = kind < 0.1 ? 0 : kind < 0.3 ? 0.4 : kind < 0.6 ? 12 : 0
    out.push({
      id: `r${String(i).padStart(3, '0')}`,
      x: near && kind < 0.6 ? near.x + (rand() - 0.5) * spread : 60 + rand() * 900,
      y: near && kind < 0.6 ? near.y + (rand() - 0.5) * spread : 20 + rand() * 380,
      n: rand() < 0.1 ? 50 + Math.floor(rand() * 900) : 1 + Math.floor(rand() * rand() * 40),
    })
  }
  return out
}

const SETS: [string, ClusterPoint[]][] = [
  ['the recorded mainnet crawl', recorded(mainnetGeo)],
  ['the recorded testnet crawl', recorded(testnetGeo)],
  ['the scatter', POINTS],
  ...[3, 11, 42, 2026].map((seed): [string, ClusterPoint[]] => [
    `random places (seed ${String(seed)})`,
    random(seed, 60 + (seed % 7) * 25),
  ]),
]
/** From a phone's whole world (about 0.25 px per map unit) to well past the deepest zoom. */
const RANGE = { from: -10, to: 44 }

describe('clusterLevels, level against level', () => {
  it('parts a marker as the map comes closer and never joins one: the three places on one latitude', () => {
    // Worked out from the places at each scale alone, 596 and 546 share a marker at level -4 and 546 and 511 at -3.
    const levels = clusterLevels([
      { id: 'a', x: 596, y: 100, n: 50 },
      { id: 'b', x: 546, y: 100, n: 2 },
      { id: 'c', x: 511, y: 100, n: 2 },
    ])
    const members = (level: number) => levels.at(level).map((c) => c.members)
    expect(members(-5)).toEqual([['a', 'b', 'c']])
    expect(members(-4)).toEqual([['a', 'b', 'c']])
    expect(members(-3)).toEqual([['a'], ['b', 'c']])
    expect(members(-2)).toEqual([['a'], ['b', 'c']])
    expect(members(-1)).toEqual([['a'], ['b'], ['c']])
    for (const id of ['a', 'b', 'c']) {
      let alone = false
      for (let level = -8; level <= 4; level++) {
        const now = levels.of(level, id)!.members.length === 1
        expect(alone && !now, `${id} joins a marker again at level ${String(level)}`).toBe(false)
        alone = now
      }
    }
  })

  it.each(SETS)(
    'makes each level’s markers of whole markers of the next closer level: %s',
    (_, points) => {
      const levels = clusterLevels(points, markerPx, GAP)
      const counted = points.filter((p) => p.n > 0)
      for (let level = RANGE.from; level < RANGE.to; level++) {
        const closer = levels.at(level + 1)
        expect(closer.flatMap((c) => c.members)).toHaveLength(counted.length)
        for (const c of closer) {
          const parent = levels.of(level, c.id)!
          const inParent = new Set(parent.members)
          expect(c.members.every((id) => inParent.has(id))).toBe(true)
        }
        for (const c of levels.at(level)) {
          const parts = new Set(c.members.map((id) => levels.of(level + 1, id)!))
          const n = [...parts].reduce((a, part) => a + part.n, 0)
          const held = [...parts].reduce((a, part) => a + part.members.length, 0)
          expect([n, held]).toEqual([c.n, c.members.length])
          expect([...parts].map((part) => part.id)).toContain(c.id)
        }
      }
    },
  )

  it.each(SETS)('keeps a place alone once it stands alone: %s', (_, points) => {
    const levels = clusterLevels(points, markerPx, GAP)
    for (const p of points) {
      if (p.n <= 0) continue
      let held = Infinity
      for (let level = RANGE.from; level <= RANGE.to; level++) {
        const now = levels.of(level, p.id)!.members.length
        expect(now, `${p.id} at level ${String(level)}`).toBeLessThanOrEqual(held)
        held = now
      }
    }
  })

  it.each(SETS)('leaves no two markers touching at any level: %s', (_, points) => {
    const levels = clusterLevels(points, markerPx, GAP)
    const total = points.reduce((a, p) => a + p.n, 0)
    for (let level = RANGE.from; level <= RANGE.to; level++) {
      const clusters = levels.at(level)
      expect(touching(clusters, 1 / levelScale(level)), `level ${String(level)}`).toEqual([])
      expect(clusters.reduce((a, c) => a + c.n, 0)).toBe(total)
    }
  })
})

describe('partedLevel', () => {
  it.each(SETS)('names the first level at which a place stands alone: %s', (_, points) => {
    const levels = clusterLevels(points, markerPx, GAP)
    for (const deepest of [12, 24, RANGE.to]) {
      for (const p of points) {
        if (p.n <= 0) continue
        const fewest = levels.of(deepest, p.id)!.members.length
        for (const from of [RANGE.from, -2, 5, deepest - 1, deepest]) {
          const level = partedLevel(levels, p.id, from, deepest)
          expect(level).toBeGreaterThanOrEqual(from)
          expect(level).toBeLessThanOrEqual(Math.max(from, deepest))
          expect(levels.of(level, p.id)!.members).toHaveLength(fewest)
          if (level > from) {
            expect(levels.of(level - 1, p.id)!.members.length).toBeGreaterThan(fewest)
          }
        }
      }
    }
  })

  it('goes no closer than it takes, and stays where a place already stands alone', () => {
    const levels = clusterLevels([
      { id: 'a', x: 596, y: 100, n: 50 },
      { id: 'b', x: 546, y: 100, n: 2 },
      { id: 'c', x: 511, y: 100, n: 2 },
    ])
    expect(partedLevel(levels, 'a', -8, 30)).toBe(-3)
    expect(partedLevel(levels, 'c', -8, 30)).toBe(-1)
    expect(partedLevel(levels, 'c', 6, 30)).toBe(6)
    expect(levels.of(partedLevel(levels, 'b', -8, 30), 'b')!.members).toEqual(['b'])
  })

  it('stops where a place is with only the places it never parts from', () => {
    const levels = clusterLevels([
      { id: 'a', x: 10, y: 10, n: 3 },
      { id: 'b', x: 10, y: 10, n: 2 },
      { id: 'c', x: 40, y: 10, n: 2 },
    ])
    const level = partedLevel(levels, 'b', -8, 30)
    expect(levels.of(level, 'b')!.members).toEqual(['a', 'b'])
    expect(levels.of(level - 1, 'b')!.members).toEqual(['a', 'b', 'c'])
    expect(partedLevel(levels, 'nowhere', -8, 30)).toBe(-8)
  })
})

describe('markerPx', () => {
  it('is a small dot for one node, clearly larger for hundreds, and capped', () => {
    expect(markerPx(1)).toBeLessThan(6)
    expect(markerPx(2)).toBeGreaterThan(10)
    expect(markerPx(300)).toBeGreaterThan(markerPx(1) * 4)
    expect(markerPx(300)).toBeLessThan(markerPx(2000))
    expect(markerPx(1_000_000)).toBe(markerPx(100_000))
    for (let n = 1; n < 3000; n++) expect(markerPx(n + 1)).toBeGreaterThanOrEqual(markerPx(n))
  })
})

describe('markerCount', () => {
  it('writes the count whole up to 999 and abbreviates from 1,000', () => {
    expect(markerCount(7)).toBe('7')
    expect(markerCount(999)).toBe('999')
    expect(markerCount(1000)).toBe('1K')
    expect(markerCount(1602)).toBe('1.6K')
    expect(markerCount(2082)).toBe('2.1K')
    expect(markerCount(9949)).toBe('9.9K')
    expect(markerCount(9950)).toBe('10K')
    expect(markerCount(12_345)).toBe('12K')
  })
})

describe('zoom levels', () => {
  it('round a scale down to its level, so markers worked out for it are never drawn closer together', () => {
    for (const scale of [0.37, 0.9, 1, 1.19, 5.3, 77]) {
      const at = levelScale(zoomLevel(scale))
      expect(at).toBeLessThanOrEqual(scale + 1e-9)
      expect(levelScale(zoomLevel(scale) + 1)).toBeGreaterThan(scale)
    }
    expect(zoomLevel(levelScale(9))).toBe(9)
  })
})

describe('clusterLevels at scale', () => {
  it('holds for a thousand places', () => {
    const many = scatter(1000)
    const levels = clusterLevels(many, markerPx, GAP)
    for (const scale of [0.9, 6, 40]) {
      const clusters = levels.at(zoomLevel(scale))
      expect(touching(clusters, 1 / scale)).toEqual([])
      expect(clusters.reduce((a, c) => a + c.n, 0)).toBe(many.reduce((a, p) => a + p.n, 0))
      expect(clusters.flatMap((c) => c.members)).toHaveLength(many.length)
    }
  })
})
