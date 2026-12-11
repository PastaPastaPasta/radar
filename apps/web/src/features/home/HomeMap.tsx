import { useLingui } from '@lingui/react/macro'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { stampOf } from '@/data/envelope'
import { useDecentralizedOnly } from '@/data/health'
import { radarQueries } from '@/data/radar/queries'
import type { RadarGeo } from '@/data/radar/schemas'
import { useNetwork } from '@/features/entity'
import { formatInt } from '@/lib/format'
import { isDevnet } from '@/lib/network'
import { SourceLine, useReducedMotion } from '@/ui'
import { deferred, QuietBoundary } from '@/ui/deferred'
import { projectWorld as project, useWorldLand as useLand, WORLD_FOCUS } from '@/ui/world-map'

type Point = RadarGeo['points'][number]

const HomePings = deferred(() => import('./HomePings').then((m) => m.HomePings))
/** The pings read Radar's whole masternode list: they wait until the page's own reads are under way. */
const PINGS_AFTER_MS = 2500

const savesData = (): boolean =>
  (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true

function radius(n: number): number {
  return 1.6 + Math.sqrt(n) * 0.9
}

const VIEW = `${String(WORLD_FOCUS.x)} ${String(WORLD_FOCUS.y)} ${String(WORLD_FOCUS.w)} ${String(WORLD_FOCUS.h)}`

function place(p: Point): string {
  return [p.city, p.country].filter(Boolean).join(', ')
}

/**
 * The home hero's world map: one disc per city the crawl found masternodes in, sized by how many, and a ping at the
 * city of the masternode each new block pays.
 */
export function HomeMap() {
  const { t } = useLingui()
  const net = useNetwork()
  const off = useDecentralizedOnly()
  const geo = useQuery({ ...radarQueries.geo(net), enabled: !isDevnet(net) && !off })
  const land = useLand()
  const still = useReducedMotion()
  const [pings, setPings] = useState(false)
  useEffect(() => {
    if (still || savesData()) return
    const timer = setTimeout(() => {
      setPings(true)
    }, PINGS_AFTER_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [still])
  const points = useMemo(
    () =>
      (geo.data?.data.points ?? []).filter((p) => p.nodes > 0).sort((a, b) => b.nodes - a.nodes),
    [geo.data],
  )
  const places = useMemo(
    () => points.filter((p) => p.masternodes > 0).sort((a, b) => b.masternodes - a.masternodes),
    [points],
  )
  const masternodes = places.reduce((n, p) => n + p.masternodes, 0)
  // Radar's geo counts every registered masternode's address that answered, PoSe-banned ones too, so it is more than
  // the enabled masternodes the hero and /map count.
  const scope = t`PoSe-banned included`
  const summary =
    points.length > 0
      ? t`${formatInt(masternodes)} answering masternodes in ${formatInt(places.length)} places`
      : t`The node map`

  return (
    <div className="rx-hero__map" data-map={points.length > 0 ? 'nodes' : 'land'}>
      <svg
        className="rx-map"
        viewBox={VIEW}
        role="img"
        aria-label={
          points.length > 0
            ? t`Map of the world with a disc for each place Radar found masternodes. ${summary}, ${scope}.`
            : t`Map of the world with a disc for each place Radar found masternodes. ${summary}.`
        }
      >
        <defs>
          <radialGradient id="rx-map-disc">
            <stop offset="0" stopOpacity="0.62" />
            <stop offset="1" stopOpacity="0.3" />
          </radialGradient>
        </defs>
        {land ? (
          <>
            <path className="land" d={land.land} />
            <path className="border" d={land.border} />
          </>
        ) : null}
        <g>
          {[...points].reverse().map((p) => {
            const [x, y] = project(p.lon, p.lat)
            const cx = x.toFixed(1)
            const cy = y.toFixed(1)
            return (
              <g key={`${p.lat},${p.lon}`}>
                <title>
                  {place(p)}: {t`${formatInt(p.masternodes)} masternodes`}
                </title>
                <circle className="mn mn--all" cx={cx} cy={cy} r={radius(p.nodes).toFixed(2)} />
                {p.masternodes > 0 ? (
                  <circle className="mn" cx={cx} cy={cy} r={radius(p.masternodes).toFixed(2)} />
                ) : null}
              </g>
            )
          })}
        </g>
        {pings && !still && points.length > 0 ? (
          <QuietBoundary>
            <HomePings />
          </QuietBoundary>
        ) : null}
      </svg>
      {points.length > 0 ? (
        <>
          <div className="rx-maplegend" data-src-hover>
            <span className="rx-maplegend__key">
              <i className="d" aria-hidden="true" />
              <span className="rx-maplegend__sum">{summary}</span>
            </span>
            <span className="rx-maplegend__scope" data-map-scope>
              {scope}
            </span>
            <span className="rx-maplegend__key rx-maplegend__key--other">
              <i className="d d--all" aria-hidden="true" />
              <span className="rx-maplegend__long">{t`Other reachable addresses`}</span>
              <span className="rx-maplegend__short">{t`Other addresses`}</span>
            </span>
            {geo.data ? (
              <span className="rx-fig__src">
                <SourceLine stamp={stampOf(geo.data)} compact />
              </span>
            ) : null}
          </div>
          <ul className="dh-sr" aria-label={t`Places with the most masternodes`}>
            {places.slice(0, 8).map((p) => (
              <li key={`${p.lat},${p.lon}`}>
                {place(p)}: {t`${formatInt(p.masternodes)} masternodes`}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  )
}
