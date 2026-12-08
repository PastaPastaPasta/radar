import { useEffect, useState } from 'react'

/** The land's box: 1000 units wide, Equal Earth. The home map and the network map share it. */
export const WORLD_WIDTH = 1000
export const WORLD_HEIGHT = 425.2
const TOP = 11.796436682503357

const A1 = 1.340264
const A2 = -0.081106
const A3 = 0.000893
const A4 = 0.003796
const M = Math.sqrt(3) / 2

/** Equal Earth, scaled to the land layer's 1000-unit-wide box. */
export function projectWorld(lon: number, lat: number): [number, number] {
  const l = (lon * Math.PI) / 180
  const t = Math.asin(M * Math.sin((lat * Math.PI) / 180))
  const t2 = t * t
  const t6 = t2 * t2 * t2
  const x = (l * Math.cos(t)) / (M * (A1 + 3 * A2 * t2 + t6 * (7 * A3 + 9 * A4 * t2)))
  const y = t * (A1 + A2 * t2 + t6 * (A3 + A4 * t2))
  return [((x + 2.7064) / 5.4128) * WORLD_WIDTH, ((1.3173 - y) / 2.6346) * 487 - TOP]
}

export interface ViewBox {
  x: number
  y: number
  w: number
  h: number
}

/** The world without the empty Pacific margins: what a map shows before anyone moves it. */
export const WORLD_FOCUS: ViewBox = { x: 62, y: 4, w: 926, h: 400 }

/** The smallest box of the given shape (width over height) that holds `box`, centred on it. */
export function fitBox(box: ViewBox, aspect: number): ViewBox {
  if (box.w / box.h > aspect) {
    const h = box.w / aspect
    return { x: box.x, y: box.y - (h - box.h) / 2, w: box.w, h }
  }
  const w = box.h * aspect
  return { x: box.x - (w - box.w) / 2, y: box.y, w, h: box.h }
}

export interface WorldLand {
  land: string
  border: string
}

let landPromise: Promise<WorldLand> | undefined

/** The land and its borders are ~95 kB of path data: they load after the page, so nothing waits for them. */
export function useWorldLand(): WorldLand | undefined {
  const [land, setLand] = useState<WorldLand>()
  useEffect(() => {
    let cancelled = false
    landPromise ??= import('./world-land').then((m) => ({
      land: m.LAND_PATH,
      border: m.BORDER_PATH,
    }))
    void landPromise.then((d) => {
      if (!cancelled) setLand(d)
    })
    return () => {
      cancelled = true
    }
  }, [])
  return land
}
