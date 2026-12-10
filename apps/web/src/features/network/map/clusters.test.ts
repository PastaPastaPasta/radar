import { describe, expect, it } from 'vitest'
import {
  clusterPlaces,
  levelScale,
  markerCount,
  markerPx,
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

describe('clusterPlaces', () => {
  it.each(SCALES)('leaves no two markers touching at %s px per unit', (scale) => {
    const clusters = clusterPlaces(POINTS, 1 / scale, markerPx, GAP)
    expect(touching(clusters, 1 / scale)).toEqual([])
  })

  it.each(SCALES)('counts every node once at %s px per unit', (scale) => {
    const clusters = clusterPlaces(POINTS, 1 / scale, markerPx, GAP)
    expect(clusters.reduce((a, c) => a + c.n, 0)).toBe(TOTAL)
    const members = clusters.flatMap((c) => c.members)
    expect(members).toHaveLength(POINTS.length)
    expect(new Set(members).size).toBe(POINTS.length)
    for (const c of clusters) {
      const sum = c.members.reduce((a, id) => a + POINTS.find((p) => p.id === id)!.n, 0)
      expect(c.n).toBe(sum)
    }
  })

  it('merges at the world’s scale and splits as the map comes closer', () => {
    const counts = SCALES.map((s) => clusterPlaces(POINTS, 1 / s).length)
    expect(counts[0]).toBeLessThan(POINTS.length / 4)
    for (let i = 1; i < counts.length; i++) expect(counts[i]).toBeGreaterThanOrEqual(counts[i - 1]!)
  })

  it('draws every place on its own from the scale `splitScale` names', () => {
    const scale = splitScale(POINTS, markerPx, GAP)
    expect(Number.isFinite(scale)).toBe(true)
    const apart = clusterPlaces(POINTS, 1 / (scale * 1.001), markerPx, GAP)
    expect(apart).toHaveLength(POINTS.length)
    expect(apart.every((c) => c.members.length === 1)).toBe(true)
    for (const c of apart) {
      const p = POINTS.find((q) => q.id === c.id)!
      expect([c.x, c.y, c.n]).toEqual([p.x, p.y, p.n])
    }
    const merged = clusterPlaces(POINTS, 1 / (scale * 0.98), markerPx, GAP)
    expect(merged.length).toBeLessThan(POINTS.length)
  })

  it('names a marker after its largest member, so it keeps its identity as places join it', () => {
    for (const scale of SCALES) {
      for (const c of clusterPlaces(POINTS, 1 / scale)) {
        const members = c.members.map((id) => POINTS.find((p) => p.id === id)!)
        expect(c.id).toBe(members[0]!.id)
        expect(Math.max(...members.map((m) => m.n))).toBe(members[0]!.n)
      }
    }
    const far = new Set(clusterPlaces(POINTS, 1 / 0.9).map((c) => c.id))
    const near = new Set(clusterPlaces(POINTS, 1 / 3).map((c) => c.id))
    for (const id of far) expect(near.has(id)).toBe(true)
  })

  it('gives the same markers whatever order the places come in', () => {
    const shuffled = [...POINTS].reverse()
    for (const scale of [0.9, 3, 20]) {
      expect(clusterPlaces(shuffled, 1 / scale)).toEqual(clusterPlaces(POINTS, 1 / scale))
    }
  })

  it('sets a merged marker at its members’ centre, weighted by their counts', () => {
    const [c] = clusterPlaces(
      [
        { id: 'a', x: 0, y: 0, n: 30 },
        { id: 'b', x: 4, y: 8, n: 10 },
      ],
      1,
    )
    expect(c).toEqual({ id: 'a', x: 1, y: 2, n: 40, members: ['a', 'b'] })
  })

  it('keeps places at the very same spot together, and caps the scale that would part them', () => {
    const same = [
      { id: 'a', x: 10, y: 10, n: 3 },
      { id: 'b', x: 10, y: 10, n: 2 },
    ]
    expect(splitScale(same, markerPx, GAP, 600)).toBe(600)
    expect(clusterPlaces(same, 1 / 600)).toHaveLength(1)
  })

  it('leaves out places that count nothing', () => {
    expect(clusterPlaces([{ id: 'a', x: 1, y: 1, n: 0 }], 1)).toEqual([])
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

describe('clusterPlaces at scale', () => {
  it('holds for a thousand places', () => {
    const many = scatter(1000)
    const clusters = clusterPlaces(many, 1 / 0.9, markerPx, GAP)
    expect(touching(clusters, 1 / 0.9)).toEqual([])
    expect(clusters.reduce((a, c) => a + c.n, 0)).toBe(many.reduce((a, p) => a + p.n, 0))
    expect(clusters.flatMap((c) => c.members)).toHaveLength(many.length)
  })
})
