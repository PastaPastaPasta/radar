import { projectWorld, WORLD_HEIGHT, WORLD_WIDTH } from '@/ui/world-map'

export const REGIONS = ['world', 'europe', 'americas', 'asia'] as const
export type Region = (typeof REGIONS)[number]

export interface ViewBox {
  x: number
  y: number
  w: number
  h: number
}

/** Each region's longitudes and latitudes. */
const AREAS: Record<
  Exclude<Region, 'world'>,
  [lon0: number, lon1: number, lat0: number, lat1: number]
> = {
  europe: [-12, 36, 34, 64],
  americas: [-128, -32, -42, 56],
  asia: [62, 156, -44, 52],
}

const ASPECT = WORLD_WIDTH / WORLD_HEIGHT

/** A region's own box in the world box, as tight as its longitudes and latitudes. */
export function regionBounds(region: Region): ViewBox {
  if (region === 'world') return { x: 0, y: 0, w: WORLD_WIDTH, h: WORLD_HEIGHT }
  const [lon0, lon1, lat0, lat1] = AREAS[region]
  const xs: number[] = []
  const ys: number[] = []
  for (let i = 0; i <= 8; i++) {
    const lon = lon0 + ((lon1 - lon0) * i) / 8
    const lat = lat0 + ((lat1 - lat0) * i) / 8
    for (const [x, y] of [
      projectWorld(lon, lat0),
      projectWorld(lon, lat1),
      projectWorld(lon0, lat),
      projectWorld(lon1, lat),
    ]) {
      xs.push(x)
      ys.push(y)
    }
  }
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

/** A region widened to the world's own shape: what counts as inside it. */
export function regionBox(region: Region): ViewBox {
  let { x, y, w, h } = regionBounds(region)
  if (w / h > ASPECT) {
    const nh = w / ASPECT
    y -= (nh - h) / 2
    h = nh
  } else {
    const nw = h * ASPECT
    x -= (nw - w) / 2
    w = nw
  }
  return { x, y, w, h }
}

export const inBox = (b: ViewBox, x: number, y: number): boolean =>
  x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h
