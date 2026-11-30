import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { core } from '@/data/core/client'
import type { DecodedBlock } from '@/data/core/types'
import { dapiKeys } from '@/data/query'
import { I18nProvider, i18n } from '@/i18n'
import { server } from '@/test/server'
import { renderInRouter } from '@/ui/test-utils'
import { useLiveBlocks } from './live-blocks'
import { LiveFeed } from './LiveFeed'
import { row } from './test-rows'

const stamped = <T,>(data: T) => ({
  data,
  source: 'dapi' as const,
  asOf: Date.now(),
  fetchedAt: Date.now(),
  proved: false,
})
const tip = (height: number) => stamped({ height, hash: 'ab'.repeat(32), time: Date.now() })

const ROWS = [
  row('a'.repeat(64), {}, { payout_address: 'Xfalkenstein' }),
  row(
    'b'.repeat(64),
    { type: 'evo' },
    { payout_address: 'Xsingapore', city: 'Singapore', country: 'SG', as_org: 'OVH SAS' },
  ),
]
/** Even blocks pay the Falkenstein masternode, odd ones the Singapore evonode. */
const blockAt = (height: number) =>
  stamped({
    hash: String(height),
    height,
    time: Date.now(),
    txs: [
      {
        outputs: [
          { value: 1n, scriptPubKey: '', address: 'Xminer' },
          { value: 1n, scriptPubKey: '', address: height % 2 ? 'Xsingapore' : 'Xfalkenstein' },
        ],
      },
    ],
  } as unknown as DecodedBlock)

function Feed() {
  const live = useLiveBlocks('mainnet', ROWS, true)
  return (
    <LiveFeed
      tip={live.tip}
      blocks={live.blocks}
      crawlTip={100}
      onNode={() => undefined}
      selected={undefined}
    />
  )
}

const feedHeights = () =>
  [...document.querySelectorAll<HTMLElement>('[data-feed-block]')].map((li) =>
    Number(li.dataset.feedBlock),
  )

describe('the map’s latest blocks @RA-50', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('names where each block’s payee runs, takes in each new block, and asks Radar for a newer crawl', async () => {
    vi.spyOn(core, 'tip').mockResolvedValue(tip(102))
    vi.spyOn(core, 'block').mockImplementation((_net, ref) =>
      Promise.resolve(blockAt('height' in ref ? ref.height : 0)),
    )
    let statusReads = 0
    const count = ({ request }: { request: Request }) => {
      if (new URL(request.url).pathname === '/api/v1/status') statusReads++
    }
    server.events.on('request:start', count)
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    await renderInRouter(
      <I18nProvider i18n={i18n}>
        <QueryClientProvider client={client}>
          <Feed />
        </QueryClientProvider>
      </I18nProvider>,
    )
    await waitFor(() => expect(feedHeights()).toEqual([102, 101, 100, 99, 98, 97, 96, 95]))
    await waitFor(() => expect(screen.getAllByText('Falkenstein, Germany')).toHaveLength(4))
    expect(screen.getByText(/Radar’s list is 2 blocks behind the chain/)).toBeInTheDocument()
    const newest = document.querySelector('[data-newest]')!
    expect(newest).toHaveTextContent('Falkenstein, Germany')
    expect(newest).toHaveTextContent('Hetzner Online GmbH')
    await waitFor(() => expect(statusReads).toBe(1))

    act(() => {
      client.setQueryData(dapiKeys('mainnet', 'tip'), tip(103))
    })
    await waitFor(() => expect(feedHeights()[0]).toBe(103))
    expect(feedHeights()).toHaveLength(8)
    await waitFor(() =>
      expect(document.querySelector('[data-newest]')).toHaveTextContent('Singapore'),
    )
    expect(document.querySelector('[data-newest]')).toHaveTextContent('Evo')
    await waitFor(() => expect(statusReads).toBe(2))
    server.events.removeListener('request:start', count)
  })
})
