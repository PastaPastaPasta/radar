import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { coreQueries } from '@/data/core/queries'
import { servedBlockQuery } from '@/data/core/served-block'
import { byPayout, payeeOf, type Payee } from '@/data/masternodes/payee'
import { joinMnRows } from '@/data/masternodes/rows'
import { radarQueries } from '@/data/radar/queries'
import { useNetwork } from '@/features/entity'
import { useReducedMotion } from '@/ui'
import { projectWorld } from '@/ui/world-map'

/** Where a block's payee runs. Masternodes sharing a payout address give one spot only when they share a city too. */
function spotOf(payee: Payee): { lon: number; lat: number } | undefined {
  if (payee.kind === 'unknown') return undefined
  const rows = payee.kind === 'one' ? [payee.row] : payee.rows
  const first = rows[0]?.crawl
  if (first?.lat == null || first.lon == null) return undefined
  const { lat, lon } = first
  return rows.every((r) => r.crawl?.lat === lat && r.crawl.lon === lon) ? { lat, lon } : undefined
}

/**
 * The home map's sign of life: each new block sends two rings out from the city of the masternode it paid, and then
 * nothing is left. With reduced motion nothing is drawn at all.
 */
export function HomePings() {
  const net = useNetwork()
  const still = useReducedMotion()
  const list = useQuery({
    ...radarQueries.masternodes(net),
    enabled: !still,
    refetchInterval: false,
  })
  const payouts = useMemo(() => {
    const rows = list.data ? joinMnRows(list.data, undefined)?.data.rows : undefined
    return rows ? byPayout(rows) : undefined
  }, [list.data])
  const tip = useQuery(coreQueries.tip(net)).data?.data.height
  const block = useQuery({
    ...servedBlockQuery(net, tip ?? 0),
    enabled: tip !== undefined && !still,
  }).data?.data
  const [faded, setFaded] = useState<number>()
  const spot = block && payouts ? spotOf(payeeOf(block, payouts)) : undefined
  if (!block || !spot || still || faded === block.height) return null
  const [x, y] = projectWorld(spot.lon, spot.lat)
  return (
    <g
      key={block.height}
      className="rx-map__ping"
      data-ping={block.height}
      transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}
    >
      <circle r="1" />
      <circle
        r="1"
        onAnimationEnd={() => {
          setFaded(block.height)
        }}
      />
    </g>
  )
}
