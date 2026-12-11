import { projectWorld } from '@/ui/world-map'

const point = (lon: number, lat: number): string => {
  const [x, y] = projectWorld(lon, lat)
  return `${x.toFixed(2)} ${y.toFixed(2)}`
}

const meridian = (lon: number, from: number, to: number): string[] => {
  const out: string[] = []
  const step = from < to ? 5 : -5
  for (let lat = from; step > 0 ? lat <= to : lat >= to; lat += step) out.push(point(lon, lat))
  return out
}

let lines: { sphere: string; grid: string } | undefined

/** The globe's outline in the map's projection, and its meridians and parallels every 30 degrees. */
export function graticule(): { sphere: string; grid: string } {
  if (lines) return lines
  const sphere = `M${[...meridian(-180, -90, 90), ...meridian(180, 90, -90)].join('L')}Z`
  const grid: string[] = []
  for (let lon = -150; lon <= 150; lon += 30) grid.push(`M${meridian(lon, -90, 90).join('L')}`)
  for (let lat = -60; lat <= 60; lat += 30) grid.push(`M${point(-180, lat)}L${point(180, lat)}`)
  lines = { sphere, grid: grid.join('') }
  return lines
}
