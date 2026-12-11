import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { core } from '@/data/core/client'
import type { DecodedBlock } from '@/data/core/types'
import { dapiKeys } from '@/data/query'
import { server } from '@/test/server'
import { renderInRouter } from '@/ui/test-utils'
import { projectWorld } from '@/ui/world-map'
import { HomePings } from './HomePings'

const stamped = <T,>(data: T) => ({
  data,
  source: 'dapi' as const,
  asOf: Date.now(),
  fetchedAt: Date.now(),
  proved: false,
})
const tip = (height: number) => stamped({ height, hash: 'ab'.repeat(32), time: Date.now() })

const FALKENSTEIN = { lat: 50.48, lon: 12.37 }
const SINGAPORE = { lat: 1.29, lon: 103.85 }

const mn = (i: number, payout: string, at: { lat: number; lon: number } | null) => ({
  protx: i.toString(16).padStart(64, '0'),
  type: 'Regular',
  status: 'enabled',
  service: `10.0.0.${String(i)}:9999`,
  payout_address: payout,
  registered_height: 1,
  last_paid_height: 1,
  pose_penalty: 0,
  pose_ban_height: -1,
  operator_reward: 0,
  platform_node_id: null,
  reachable: true,
  version: '24.0.0',
  user_agent: '/Dash Core:24.0.0/',
  protocol: 70238,
  latency_ms: 10,
  start_height: 1,
  uptime_7d: 1,
  uptime_30d: 1,
  last_seen: 1_795_000_000,
  last_error: null,
  network: 'ipv4',
  country: 'DE',
  continent: 'EU',
  city: 'Falkenstein',
  lat: at?.lat ?? null,
  lon: at?.lon ?? null,
  asn: 24940,
  as_org: 'Hetzner Online GmbH',
  dkg_readiness: null,
  platform: null,
})

/** Block 100 pays Falkenstein, 101 Singapore, 102 an address two cities share, 103 nobody Radar lists. */
const PAID: Record<number, string> = { 100: 'Xfalkenstein', 101: 'Xsingapore', 102: 'Xshared' }
const blockAt = (height: number) =>
  stamped({
    hash: String(height),
    height,
    time: Date.now(),
    txs: [
      {
        outputs: [
          { value: 1n, scriptPubKey: '', address: 'Xminer' },
          ...(PAID[height] ? [{ value: 1n, scriptPubKey: '', address: PAID[height] }] : []),
        ],
      },
    ],
  } as unknown as DecodedBlock)

function setReducedMotion(on: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: on && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))
}

async function renderPings(at: number) {
  vi.spyOn(core, 'tip').mockResolvedValue(tip(at))
  const block = vi
    .spyOn(core, 'block')
    .mockImplementation((_net, ref) => Promise.resolve(blockAt('height' in ref ? ref.height : 0)))
  server.use(
    http.get('*/mainnet/masternodes', () =>
      HttpResponse.json({
        crawl_id: 1,
        tip: 100,
        masternodes: [
          mn(1, 'Xfalkenstein', FALKENSTEIN),
          mn(2, 'Xsingapore', SINGAPORE),
          mn(3, 'Xshared', FALKENSTEIN),
          mn(4, 'Xshared', SINGAPORE),
        ],
      }),
    ),
  )
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await renderInRouter(
    <QueryClientProvider client={client}>
      <svg>
        <HomePings />
      </svg>
    </QueryClientProvider>,
  )
  return { client, block }
}

const ping = () => document.querySelector<SVGGElement>('[data-ping]')
/** The last ring's animation ends. jsdom's style object makes React listen under the prefixed name. */
function fade() {
  const ring = ping()!.querySelector('circle:last-child')!
  fireEvent.animationEnd(ring)
  if (ping()) fireEvent(ring, new Event('webkitAnimationEnd', { bubbles: true }))
}
const at = ({ lat, lon }: { lat: number; lon: number }) => {
  const [x, y] = projectWorld(lon, lat)
  return `translate(${x.toFixed(1)} ${y.toFixed(1)})`
}

describe('the home map’s pings @RA-01', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('pings the city of the masternode a block paid, then leaves nothing behind', async () => {
    setReducedMotion(false)
    await renderPings(100)
    await waitFor(() => expect(ping()).not.toBeNull())
    expect(ping()).toHaveAttribute('data-ping', '100')
    expect(ping()).toHaveAttribute('transform', at(FALKENSTEIN))
    expect(ping()!.querySelectorAll('circle')).toHaveLength(2)
    fade()
    expect(ping()).toBeNull()
  })

  it('pings again, at the new payee’s city, when the next block arrives', async () => {
    setReducedMotion(false)
    const { client } = await renderPings(100)
    await waitFor(() => expect(ping()).not.toBeNull())
    fade()
    act(() => {
      client.setQueryData(dapiKeys('mainnet', 'tip'), tip(101))
    })
    await waitFor(() => expect(ping()).toHaveAttribute('data-ping', '101'))
    expect(ping()).toHaveAttribute('transform', at(SINGAPORE))
  })

  it('draws nothing for a payee it cannot place: masternodes in two cities sharing the address, or none listed', async () => {
    setReducedMotion(false)
    const { client, block } = await renderPings(102)
    await waitFor(() => expect(block).toHaveBeenCalled())
    await waitFor(() => expect(client.isFetching()).toBe(0))
    expect(ping()).toBeNull()
    act(() => {
      client.setQueryData(dapiKeys('mainnet', 'tip'), tip(103))
    })
    await waitFor(() => expect(block).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(client.isFetching()).toBe(0))
    expect(ping()).toBeNull()
  })

  it('draws nothing and reads nothing for it with reduced motion', async () => {
    setReducedMotion(true)
    const { client, block } = await renderPings(100)
    await waitFor(() => expect(client.isFetching()).toBe(0))
    expect(block).not.toHaveBeenCalled()
    expect(ping()).toBeNull()
  })
})
