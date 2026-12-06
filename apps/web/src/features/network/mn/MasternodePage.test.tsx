import { createMemoryHistory } from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from '@/app'
import { core } from '@/data/core/client'
import { NotInBuildError, SourceError } from '@/data/errors'
import { fixtureBody } from '@/test/fixtures/load'
import { server } from '@/test/server'
import { QUANTUM_PREVIEW_KEY } from '@/lib/preview'

vi.mock('@/ui/chart-view', () => ({ default: () => null }))

const MAINNET = {
  regular: '219edddca6b0973d4b9fd24ae62d9b8a8c4addd0d1c44de577e1ef127f37fb32',
  listed: '9c663ed039e98d055af0e1dbd30a7b702e77fce302708114915cf2ede9f85874',
  evo: 'd353cdcae53071401345c38ab482935cb62442be2174a1d3210ca356c9017eff',
  banned: 'a8355582b280be9452f939d34637ab82226ba2c97e1aac15eaf6db878fec0130',
}
const TESTNET = {
  regular: '51238bb9e2b68fc822e8eb15d415e97ebc86f769a72c15e0a6e25d9ea8d38475',
  evo: '05b687978344fa2433b2aa99d41f643e2d8581a789cdc23084889ceca5244ea8',
}
const MISSING = '0'.repeat(64)

function renderAt(url: string) {
  render(<App history={createMemoryHistory({ initialEntries: [url] })} />)
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Masternode page', () => {
  it('says Radar’s crawl is missing when only DAPI’s list has the masternode @X-09', async () => {
    server.use(
      http.get(`*/masternodes/${MAINNET.listed}`, () => new HttpResponse(null, { status: 400 })),
    )
    vi.spyOn(core, 'masternodeList').mockResolvedValue({
      data: new Map([
        [
          MAINNET.listed,
          {
            type: 0,
            isValid: true,
            service: '146.190.33.135:9999',
            votingAddress: 'XqAJRzmwb8nUzpT5zWhbjESQdkd3eKFWTc',
            pubKeyOperator: '05'.repeat(48),
          },
        ],
      ]),
      source: 'dapi',
      asOf: Date.now(),
      fetchedAt: Date.now(),
      proved: false,
    } as unknown as Awaited<ReturnType<typeof core.masternodeList>>)
    renderAt(`/mn/${MAINNET.listed}`)

    expect(await screen.findByText(/Radar isn.t answering/)).toBeInTheDocument()
    expect(document.querySelector('[data-masternode-header]')).toHaveTextContent(
      'Valid on DAPI’s list',
    )
  })

  it('says DAPI’s list is missing when only Radar’s crawl has the masternode @X-09', async () => {
    vi.spyOn(core, 'masternodeList').mockRejectedValue(
      new SourceError({ source: 'dapi', kind: 'unavailable', message: 'No node answered' }),
    )
    renderAt(`/mn/${MAINNET.regular}`)

    expect(await screen.findByText(/DAPI isn.t available here/)).toBeInTheDocument()
    expect(document.querySelector('[data-masternode-header]')).toHaveTextContent(
      'Enabled, no PoSe penalty',
    )
  })

  it('shows DAPI’s outage, not “needs an indexer”, when its list fails in Decentralized only mode @X-09', async () => {
    vi.spyOn(core, 'masternodeList').mockRejectedValue(
      new SourceError({ source: 'dapi', kind: 'network', message: 'No node answered' }),
    )
    renderAt(`/mn/${MAINNET.regular}?sources=decentralized`)
    expect(await screen.findByRole('alert', {}, { timeout: 10_000 })).toHaveTextContent(
      /DAPI isn.t answering/,
    )
    expect(screen.queryByText('Masternode records need an indexer')).toBeNull()
  })

  it.each([
    [
      'the list stream closed without a list',
      'The node closed the masternode list stream without sending a list',
    ],
    ['no DAPI node is known', 'No DAPI node is known for this network'],
  ])('shows DAPI’s outage when %s in Decentralized only mode @X-09', async (_case, message) => {
    vi.spyOn(core, 'masternodeList').mockRejectedValue(
      new SourceError({ source: 'dapi', kind: 'unavailable', message }),
    )
    renderAt(`/mn/${MAINNET.regular}?sources=decentralized`)
    expect(await screen.findByRole('alert', {}, { timeout: 10_000 })).toHaveTextContent(/DAPI/)
    expect(screen.queryByText('Masternode records need an indexer')).toBeNull()
  })

  it('says masternode records need an indexer when this build has no DAPI client @X-05', async () => {
    vi.spyOn(core, 'masternodeList').mockRejectedValue(
      new NotInBuildError('dapi', 'The DAPI client is not available in this build'),
    )
    renderAt(`/mn/${MAINNET.regular}?sources=decentralized`)
    expect(
      await screen.findByText('Masternode records need an indexer', {}, { timeout: 10_000 }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows type, status, PoSe, version, uptime, last paid and earnings for a regular masternode @RA-30', async () => {
    renderAt(`/mn/${MAINNET.regular}`)
    const header = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('[data-masternode-header]')
      expect(el).not.toBeNull()
      return el!
    })
    expect(header).toHaveTextContent('Regular masternode')
    expect(header).toHaveTextContent('85.209.241.228')
    expect(header).toHaveTextContent(':9999')
    expect(header).toHaveTextContent('Enabled, no PoSe penalty')
    expect(header).toHaveTextContent('24.0.0')
    const kpis = document.querySelector<HTMLElement>('[data-masternode-kpis]')!
    expect(kpis).toHaveTextContent('Uptime for 13 days')
    expect(kpis).toHaveTextContent('100%')
    expect(kpis).toHaveTextContent('Last paid')
    expect(kpis).toHaveTextContent('2,568,655')
    expect(kpis).toHaveTextContent('Earned on Core, 90 days')
    expect(kpis).toHaveTextContent('PoSe penalty')
  })

  it('lists the registration with payout, owner and voting addresses linked to their pages, keys, collateral and PoSe @RA-31', async () => {
    renderAt(`/mn/${MAINNET.regular}`)
    const card = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('#registration')
      expect(el).not.toBeNull()
      return el!
    })
    for (const label of [
      'Payout',
      'Owner',
      'Voting',
      'Operator key',
      'Collateral',
      'Registered',
      'PoSe',
    ]) {
      expect(within(card).getByText(label)).toBeInTheDocument()
    }
    const hrefs = within(card)
      .getAllByRole('link')
      .map((a) => a.getAttribute('href'))
    expect(hrefs).toContain('/address/Xt77nU5qc5wquYng2om1fRSHsnmUB3WL1Z')
    expect(hrefs.filter((h) => h === '/address/XtqJ5rnqadDmgRmZQ769UN6y9zYjMDhBMf')).toHaveLength(2)
    expect(card).toHaveTextContent('Same as the owner address')
    expect(card).toHaveTextContent('1,028,165')
    expect(card).toHaveTextContent('No penalty')
  })

  it('keeps the quantum verdict hidden unless the preview is on @RA-14', async () => {
    renderAt(`/mn/${MAINNET.regular}`)
    const card = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('#registration')
      expect(el).not.toBeNull()
      return el!
    })
    await waitFor(() => expect(within(card).getByText('Collateral address')).toBeInTheDocument())
    expect(within(card).queryByText('Quantum safe')).toBeNull()
  })

  it('says whether the collateral key is quantum safe, and what put its public key on chain @RA-14', async () => {
    localStorage.setItem(QUANTUM_PREVIEW_KEY, '1')
    renderAt(`/mn/${MAINNET.regular}`)
    const card = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('#registration')
      expect(el).not.toBeNull()
      return el!
    })
    const row = within(card).getByText('Quantum safe').closest('div')!
    expect(row).toHaveTextContent('No')
    expect(row).toHaveTextContent('A ProRegTx signed with the collateral key')
    const address = within(card).getByText('Collateral address').closest('div')!
    expect(within(address).getByRole('link')).toHaveAttribute(
      'href',
      '/address/Xt77nU5qc5wquYng2om1fRSHsnmUB3WL1Z',
    )
  })

  it.each([
    [{ safe: true, exposed_by: [] }, 'Yes', 'has never been on chain'],
    [{ safe: null, exposed_by: [] }, 'Not known yet', 'no recent answer'],
    [{ safe: null, exposed_by: [], keyless: true }, 'No key of its own', 'A shared collateral'],
    [
      { safe: false, exposed_by: ['spent', 'key_reuse'] },
      'No',
      'has spent, which shows the public key · The collateral key is also another masternode’s owner or voting key',
    ],
  ])('says %j as %s @RA-14', async (quantum, value, hint) => {
    localStorage.setItem(QUANTUM_PREVIEW_KEY, '1')
    const body = await fixtureBody<Record<string, unknown>>(
      'radar',
      'mainnet',
      `masternodes__${MAINNET.regular}`,
    )
    server.use(
      http.get(`*/masternodes/${MAINNET.regular}`, () => HttpResponse.json({ ...body, quantum })),
    )
    renderAt(`/mn/${MAINNET.regular}`)
    const row = await waitFor(() => {
      const card = document.querySelector<HTMLElement>('#registration')
      expect(card).not.toBeNull()
      return within(card!).getByText('Quantum safe').closest('div')!
    })
    expect(row.querySelector('dd')!.firstChild).toHaveTextContent(value)
    expect(row).toHaveTextContent(hint)
  })

  it('names Radar’s crawl once, in the record header, for every card under it @RA-30', async () => {
    renderAt(`/mn/${MAINNET.regular}`)
    await waitFor(() => expect(document.querySelector('#registration')).not.toBeNull())
    const header = document.querySelector<HTMLElement>('[data-masternode-header]')!
    await waitFor(() =>
      expect(header.querySelectorAll('[data-section-sources] [data-source="radar"]')).toHaveLength(
        1,
      ),
    )
    expect(header.querySelector('[data-section-sources]')).toHaveTextContent(/Radar/)
    for (const id of ['uptime', 'registration']) {
      expect(document.getElementById(id)!.querySelector('[data-source]')).toBeNull()
    }
  })

  it('names the days the uptime is over, not 30 when Radar has fewer @RA-30', async () => {
    const body = await fixtureBody<{ uptime_daily: unknown[] }>(
      'radar',
      'mainnet',
      `masternodes__${MAINNET.regular}`,
    )
    server.use(
      http.get(`*/masternodes/${MAINNET.regular}`, () =>
        HttpResponse.json({ ...body, uptime_daily: body.uptime_daily.slice(-5) }),
      ),
    )
    renderAt(`/mn/${MAINNET.regular}`)
    const kpis = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('[data-masternode-kpis]')
      expect(el).not.toBeNull()
      return el!
    })
    await waitFor(() => expect(kpis).toHaveTextContent('Uptime for 5 days'))
    expect(kpis).not.toHaveTextContent('Uptime for 13 days')
  })

  const leftRecord = async () => {
    const body = await fixtureBody<Record<string, unknown>>(
      'radar',
      'mainnet',
      `masternodes__${MAINNET.regular}`,
    )
    server.use(
      http.get(`*/masternodes/${MAINNET.regular}`, () =>
        HttpResponse.json({
          ...body,
          reachable: null,
          removed: 1_795_024_928,
          changes: [
            {
              field: 'removed',
              height: 2_574_457,
              ts: 1_795_024_928,
              old: '85.209.241.228:9999',
              new: null,
            },
          ],
        }),
      ),
    )
  }
  const leftChip = () =>
    waitFor(() => {
      const el = document.querySelector<HTMLElement>('[data-left-list]')
      expect(el).not.toBeNull()
      return el!
    })

  it('reads as removed everywhere once DAPI’s list has answered without it, with no vote link', async () => {
    await leftRecord()
    vi.spyOn(core, 'masternodeList').mockResolvedValue({
      data: new Map(),
      source: 'dapi',
      asOf: Date.now(),
      fetchedAt: Date.now(),
      proved: false,
    } as unknown as Awaited<ReturnType<typeof core.masternodeList>>)
    renderAt(`/mn/${MAINNET.regular}`)
    const status = await leftChip()
    await waitFor(() => expect(status).toHaveAttribute('data-left-list', 'confirmed'))
    expect(status).toHaveTextContent('Left the list at block 2,574,457')
    const header = document.querySelector<HTMLElement>('[data-masternode-header]')!
    expect(header).not.toHaveTextContent('Enabled')
    expect(header).not.toHaveTextContent('Not checked yet')
    expect(screen.queryByRole('link', { name: /Vote in Governance/ })).toBeNull()
    expect(document.querySelector('[data-left-notice]')).toHaveTextContent(
      /left the masternode list on .+, so it isn’t paid and can’t vote\. What follows is Radar’s last record of it, at 85\.209\.241\.228:9999\./,
    )
    expect(document.getElementById('registration')).toHaveTextContent('No, it left the list')
  })

  it.each([
    [
      'fails',
      () =>
        vi
          .spyOn(core, 'masternodeList')
          .mockRejectedValue(
            new SourceError({ source: 'dapi', kind: 'network', message: 'No node answered' }),
          ),
    ],
    [
      'has not answered yet',
      () => vi.spyOn(core, 'masternodeList').mockReturnValue(new Promise(() => undefined)),
    ],
  ])(
    'keeps a departure Radar’s claim, with the vote link, while DAPI’s list %s',
    async (_case, dapi) => {
      await leftRecord()
      dapi()
      renderAt(`/mn/${MAINNET.regular}`)
      const status = await leftChip()
      expect(status).toHaveAttribute('data-left-list', 'unconfirmed')
      expect(status).toHaveTextContent('Radar’s last record says it left at block 2,574,457')
      expect(document.querySelector('[data-left-notice]')).toHaveTextContent(
        'DAPI’s list hasn’t answered, so that isn’t confirmed: it may still be listed.',
      )
      expect(await screen.findByRole('link', { name: /Vote in Governance/ })).toBeInTheDocument()
      expect(document.getElementById('registration')).toHaveTextContent('Not confirmed')
      expect(document.getElementById('registration')).not.toHaveTextContent('No, it left the list')
    },
  )

  it('shows the operator reward as the percentage the operator takes @RA-31', async () => {
    renderAt(`/mn/${TESTNET.regular}?network=testnet`)
    const card = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('#registration')
      expect(el).not.toBeNull()
      return el!
    })
    expect(card).toHaveTextContent('Operator reward10%')
    expect(card).not.toHaveTextContent('0.10%')
  })

  it('names Hyphen’s special transactions as the kit does, not by their raw ids @HY-11', async () => {
    renderAt(`/mn/${MAINNET.listed}?tab=history`)
    const special = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('#special-txs')
      expect(el).not.toBeNull()
      expect(el!.querySelectorAll('tbody tr').length).toBeGreaterThan(1)
      return el!
    })
    expect(special).toHaveTextContent('ProRegTx')
    expect(special).toHaveTextContent('ProUpServTx')
    expect(special).not.toHaveTextContent(/provider[_ ](register|update)/)
  })

  it('draws the uptime strip with a tone for each day', async () => {
    renderAt(`/mn/${MAINNET.regular}`)
    const strip = await waitFor(() => {
      const el = document.querySelector('[data-uptime-strip]')
      expect(el).not.toBeNull()
      return el!
    })
    expect(strip.querySelectorAll('i').length).toBe(13)
  })

  it('lists recent payments on the payments tab @RA-35', async () => {
    renderAt(`/mn/${MAINNET.regular}?tab=payments`)
    const table = await screen.findByRole('table', { name: 'Recent payments to this masternode' })
    expect(within(table).getAllByRole('row').length).toBeGreaterThan(5)
  })

  it('shows an evonode’s Platform endpoints with certificate, height, versions and daily health @RA-40', async () => {
    renderAt(`/mn/${MAINNET.evo}?tab=network`)
    const card = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('#platform')
      expect(el).not.toBeNull()
      return el!
    })
    expect(document.querySelector('[data-masternode-header]')).toHaveTextContent('Evonode')
    expect(card).toHaveTextContent('HTTPS (DAPI)')
    expect(card).toHaveTextContent('P2P (Tenderdash)')
    expect(card).toHaveTextContent('TLS certificate')
    expect(card).toHaveTextContent('ZeroSSL GmbH')
    expect(card).toHaveTextContent('468,958')
    expect(card).toHaveTextContent('DAPI 5.0.3')
    expect(card).toHaveTextContent('Tenderdash 1.8.2')
    expect(card.querySelector('[data-platform-daily] [data-uptime-strip]')).not.toBeNull()
  })

  it('gives an evonode’s share of an epoch with the blocks it is of @NX-53', async () => {
    renderAt(
      `/mn/${'b5c4d7bba1b11f98497c419c4d81b72a525fe30ae788028c570dd4eb77255e77'}?tab=platform`,
    )
    const card = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('#epoch-record')
      expect(el).not.toBeNull()
      expect(el!.textContent).toMatch(/Share of blocks/)
      return el!
    })
    await waitFor(() =>
      expect(card).toHaveTextContent(/Share of blocks\d+\.\d\d% \(\d+ \/ [\d,]+\)/),
    )
  })

  describe('reward windows for an evonode younger than its windows @RA-38', () => {
    const EVO = 'b5c4d7bba1b11f98497c419c4d81b72a525fe30ae788028c570dd4eb77255e77'
    const withHistory = async (history: Record<string, unknown>) => {
      const body = await fixtureBody<{ platform_rewards: Record<string, unknown> }>(
        'radar',
        'mainnet',
        `masternodes__${EVO}`,
      )
      server.use(
        http.get(`*/masternodes/${EVO}`, () =>
          HttpResponse.json({
            ...body,
            platform_rewards: { ...body.platform_rewards, ...history },
          }),
        ),
      )
      renderAt(`/mn/${EVO}?tab=platform`)
      return waitFor(() => {
        const el = document.querySelector<HTMLElement>('#platform-rewards')
        expect(el).not.toBeNull()
        expect(el!.textContent).toContain('Earned on Platform')
        return el!
      })
    }

    it('names the days and start of a record under 30 days instead of 30-day figures', async () => {
      const card = await withHistory({
        history_days: 17,
        since: 1_795_003_200,
        d30_percentile: 0.5,
        d30_of: 300,
      })
      expect(card).toHaveTextContent('Since 18 Nov (17 days)')
      expect(card).toHaveTextContent('0 of 28 turns, since 18 Nov')
      expect(card).not.toHaveTextContent(/Last (30|90|365) days/)
      expect(card).not.toHaveTextContent('last 30 days')
      await waitFor(() =>
        expect(card).toHaveTextContent(
          'It registered 17 days ago, so it isn’t ranked over 30 days yet.',
        ),
      )
      expect(card).not.toHaveTextContent('Over the last 30 days')
    })

    it('shows only the windows a 42-day record covers whole', async () => {
      const card = await withHistory({ history_days: 42, since: 1_792_843_200 })
      expect(card).toHaveTextContent('Last 30 days')
      expect(card).not.toHaveTextContent(/Last (90|365) days/)
      expect(card).toHaveTextContent('Since 24 Oct (42 days)')
      await waitFor(() => expect(card).toHaveTextContent('Over the last 30 days, more than'))
      expect(card).not.toHaveTextContent('Since epoch 34')
      expect(card).toHaveTextContent('0 of 28 turns, last 30 days')
    })

    describe('under two days', () => {
      const SINCE = Date.UTC(2026, 11, 5, 20)
      afterEach(() => vi.useRealTimers())

      it('gives the time since registration, not “today”, for a node registered the evening before', async () => {
        vi.useFakeTimers({ toFake: ['Date'], now: SINCE + 14 * 3_600_000 })
        const card = await withHistory({ history_days: 0, since: SINCE / 1000 })
        expect(card).toHaveTextContent(/Since \d+ Dec \(14 h\)/)
        expect(card).not.toHaveTextContent('today')
        await waitFor(() =>
          expect(card).toHaveTextContent(
            'It registered less than a day ago, so it isn’t ranked over 30 days yet.',
          ),
        )
      })

      it('gives days and hours past the first day', async () => {
        vi.useFakeTimers({ toFake: ['Date'], now: SINCE + 30 * 3_600_000 })
        const card = await withHistory({ history_days: 1, since: SINCE / 1000 })
        expect(card).toHaveTextContent(/Since \d+ Dec \(1 d 6 h\)/)
        await waitFor(() =>
          expect(card).toHaveTextContent(
            'It registered 1 day ago, so it isn’t ranked over 30 days yet.',
          ),
        )
      })
    })

    it('counts days from the second day on', async () => {
      expect(await withHistory({ history_days: 2, since: 1_795_003_200 })).toHaveTextContent(
        'Since 18 Nov (2 days)',
      )
    })

    it.each([
      [29, [], ['Last 30 days', 'Last 90 days', 'Last 365 days']],
      [30, ['Last 30 days'], ['Last 90 days', 'Last 365 days']],
      [89, ['Last 30 days'], ['Last 90 days', 'Last 365 days']],
      [90, ['Last 30 days', 'Last 90 days'], ['Last 365 days']],
      [364, ['Last 30 days', 'Last 90 days'], ['Last 365 days', 'Since epoch 34']],
      [365, ['Last 30 days', 'Last 90 days', 'Last 365 days', 'Since epoch 34'], []],
    ])('shows the right windows at %i days', async (days, shown, hidden) => {
      const card = await withHistory({ history_days: days, since: 1_760_000_000 })
      for (const text of shown) expect(card).toHaveTextContent(text)
      for (const text of hidden) expect(card).not.toHaveTextContent(text)
      if (days < 365) expect(card).toHaveTextContent(`(${days} days)`)
    })

    it('does not rank a record under 30 days over 30 days when its start is unknown', async () => {
      const card = await withHistory({
        history_days: 17,
        since: null,
        d30_percentile: 0.5,
        d30_of: 300,
      })
      expect(card).not.toHaveTextContent(/Last (30|90|365) days/)
      expect(card).toHaveTextContent('Since epoch 34')
      await waitFor(() =>
        expect(card).toHaveTextContent(
          'It registered 17 days ago, so it isn’t ranked over 30 days yet.',
        ),
      )
      expect(card).not.toHaveTextContent('Over the last 30 days')
    })

    it('keeps every window and the 30-day wording when the backend gives no history length', async () => {
      const card = await withHistory({ history_days: undefined, since: undefined })
      expect(card).toHaveTextContent('Last 30 days')
      expect(card).toHaveTextContent('Last 365 days')
      expect(card).toHaveTextContent('Since epoch 34')
      expect(card).toHaveTextContent('0 of 28 turns, last 30 days')
    })

    it('keeps every window for a record a year or longer', async () => {
      const card = await withHistory({ history_days: 400, since: 1_760_000_000 })
      expect(card).toHaveTextContent('Last 30 days')
      expect(card).toHaveTextContent('Last 90 days')
      expect(card).toHaveTextContent('Last 365 days')
      expect(card).toHaveTextContent('Since epoch 34')
    })
  })

  describe('validator record on the Platform tab @RA-38 @W2-09', () => {
    const EVO = 'b5c4d7bba1b11f98497c419c4d81b72a525fe30ae788028c570dd4eb77255e77'
    const record = async () =>
      waitFor(() => {
        const el = document.querySelector<HTMLElement>('#validator-record')
        expect(el).not.toBeNull()
        expect(el!.textContent).toContain('Rewards, all time')
        return el!
      })

    it('shows no figure Radar already shows on the same tab, and says what Platform Explorer’s are', async () => {
      renderAt(`/mn/${EVO}?tab=platform`)
      const card = await record()
      expect(card).not.toHaveTextContent('Rewards this epoch')
      expect(card).toHaveTextContent('In a validator set')
      expect(card).not.toHaveTextContent('Not in a validator set')
      expect(card).toHaveTextContent('No penalty')
      expect(card).toHaveTextContent('bans at 2,990')
      expect(card).toHaveTextContent('Blocks proposed, all time')
      expect(card).toHaveTextContent(/Platform Explorer’s, over the evonode’s whole life/)
    })

    it('titles each chart and says so when a series is empty', async () => {
      server.use(
        http.get('*/validator/*/stats', () => HttpResponse.json([])),
        http.get('*/validator/*/rewards/stats', () => HttpResponse.json([])),
      )
      renderAt(`/mn/${EVO}?tab=platform`)
      const card = await record()
      await waitFor(() => expect(card).toHaveTextContent('No blocks proposed in this range.'))
      expect(card).toHaveTextContent('No rewards in this range.')
      const titles = [...card.querySelectorAll('[data-validator-chart] h4')].map(
        (h) => h.textContent,
      )
      expect(titles).toEqual(['Blocks proposed', 'Rewards'])
      expect(card.querySelectorAll('[data-validator-chart] [data-empty]')).toHaveLength(2)
    })
  })

  describe('activity lists on the Platform tab', () => {
    const EVO = 'b5c4d7bba1b11f98497c419c4d81b72a525fe30ae788028c570dd4eb77255e77'
    const card = async () =>
      waitFor(() => {
        const el = document.querySelector<HTMLElement>('#validator-activity')
        expect(el).not.toBeNull()
        return el!
      })
    const segment = (el: HTMLElement, name: RegExp) =>
      within(within(el).getByRole('group', { name: 'Activity' })).getByRole('button', { name })

    it('lists the blocks the evonode proposed, each linking to its block, with every list’s size', async () => {
      renderAt(`/mn/${EVO}?tab=platform`)
      const el = await card()
      const link = await within(el).findByRole('link', { name: '486,079' })
      expect(link).toHaveAttribute('href', expect.stringContaining('/platform/block/486079'))
      expect(segment(el, /Blocks proposed/)).toHaveAttribute('aria-pressed', 'true')
      await waitFor(() => expect(segment(el, /Blocks proposed/)).toHaveTextContent('1,625'))
      await waitFor(() => expect(segment(el, /Votes/)).toHaveTextContent('507'))
      await waitFor(() => expect(segment(el, /Transitions/)).toHaveTextContent('85'))
      expect(within(el).queryByRole('columnheader', { name: 'Gas' })).toBeNull()
    })

    it('lists the votes cast as its voting identity, linking the contest and the transition', async () => {
      renderAt(`/mn/${EVO}?tab=platform&activity=votes`)
      const el = await card()
      expect(segment(el, /Votes/)).toHaveAttribute('aria-pressed', 'true')
      const contests = await within(el).findAllByRole('link', { name: 'market' })
      expect(contests[0]).toHaveAttribute('href', expect.stringContaining('/contest/market'))
      expect(
        el.querySelector(
          'a[href*="/platform/tx/83a94cb5e4729f46e1b6fcde95a8432ae4be1b2c751f1d3abe028edbd44ebc34"]',
        ),
      ).not.toBeNull()
      expect(
        el.querySelector(
          '[data-activity-note] a[href*="/identity/e73ZaW2airbBZ7saALtPDJEjpWHGn3Fx4FjzDf5Fwvz"]',
        ),
      ).not.toBeNull()
      expect(el).toHaveTextContent(/votes cast with an earlier key aren’t listed/)
    })

    it('lists its identity’s transitions, each linking to the transition', async () => {
      renderAt(`/mn/${EVO}?tab=platform&activity=transitions`)
      const el = await card()
      await waitFor(() =>
        expect(
          el.querySelector(
            'a[href*="/platform/tx/3b91c8c30a81d1f5da302933563882f085e00924a400fbc750c81c324b7c8362"]',
          ),
        ).not.toBeNull(),
      )
      expect(
        el.querySelector(
          '[data-activity-note] a[href*="/identity/DEYt9zNpCuA1GPrRNbSKqWFdBzE4t4sSkMd36cQxKk7p"]',
        ),
      ).not.toBeNull()
    })

    it('marks a count Platform Explorer didn’t give, keeping its place in the switch', async () => {
      server.use(
        http.get('*/identity/*/transactions', () => new HttpResponse(null, { status: 500 })),
      )
      renderAt(`/mn/${EVO}?tab=platform`)
      const el = await card()
      await waitFor(
        () => expect(segment(el, /Transitions/)).toHaveTextContent('count unavailable'),
        { timeout: 15_000 },
      )
      expect(segment(el, /Transitions/).querySelector('[data-count="failed"]')).not.toBeNull()
      await waitFor(() => expect(segment(el, /Blocks proposed/)).toHaveTextContent('1,625'))
    })

    it('switches lists from the address', async () => {
      renderAt(`/mn/${EVO}?tab=platform`)
      const el = await card()
      segment(el, /Transitions/).click()
      await waitFor(() =>
        expect(document.querySelector('[data-activity="transitions"]')).not.toBeNull(),
      )
    })

    it('says the lists need Platform Explorer in Decentralized only mode', async () => {
      vi.spyOn(core, 'masternodeList').mockResolvedValue({
        data: new Map([
          [
            EVO,
            {
              type: 1,
              isValid: true,
              service: '1.2.3.4:9999',
              votingAddress: 'XqAJRzmwb8nUzpT5zWhbjESQdkd3eKFWTc',
              pubKeyOperator: '05'.repeat(48),
            },
          ],
        ]),
        source: 'dapi',
        asOf: Date.now(),
        fetchedAt: Date.now(),
        proved: false,
      } as unknown as Awaited<ReturnType<typeof core.masternodeList>>)
      renderAt(`/mn/${EVO}?tab=platform&sources=decentralized`)
      expect(
        await screen.findByText(
          'Reward estimates, endpoint health, and Platform Explorer’s record and activity lists need indexers',
          {},
          { timeout: 10_000 },
        ),
      ).toBeInTheDocument()
      expect(document.querySelector('#validator-activity')).toBeNull()
    })
  })

  it('has no Platform card or tab for a regular masternode', async () => {
    renderAt(`/mn/${MAINNET.regular}?tab=network`)
    await waitFor(() => expect(document.querySelector('#port-check')).not.toBeNull())
    expect(document.querySelector('#platform')).toBeNull()
    expect(
      within(screen.getByRole('navigation', { name: 'Sections' })).queryByRole('link', {
        name: 'Platform',
      }),
    ).toBeNull()
  })

  it('shows the Platform tab for an evonode only', async () => {
    renderAt(`/mn/${MAINNET.evo}`)
    const tabs = await screen.findByRole('navigation', { name: 'Sections' })
    expect(within(tabs).getByRole('link', { name: 'Platform' })).toBeInTheDocument()
  })

  it('lists the DKG checks with fix text and a link to the rule @RA-36', async () => {
    renderAt(`/mn/${MAINNET.regular}`)
    const card = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('#readiness')
      expect(el).not.toBeNull()
      return el!
    })
    expect(card).toHaveTextContent('Ready')
    for (const id of ['protocol', 'relay', 'filters', 'reachable']) {
      await waitFor(() => expect(card.querySelector(`[data-check="${id}"]`)).not.toBeNull())
    }
    expect(card.querySelector('a[data-rule]')).toHaveAttribute(
      'href',
      expect.stringContaining('dkgsession.cpp'),
    )
  })

  it('shows the port check and links the location to the map and the host to its list @RA-32 @RA-33', async () => {
    renderAt(`/mn/${MAINNET.regular}?tab=network`)
    const check = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('#port-check')
      expect(el).not.toBeNull()
      return el!
    })
    for (const label of ['Latest port check', 'User agent', 'Protocol', 'Latency']) {
      expect(check).toHaveTextContent(label)
    }
    expect(within(check).getByRole('button', { name: 'Check now' })).toBeInTheDocument()
    const map = await screen.findByRole('link', { name: 'Show on map' })
    expect(map.getAttribute('href')).toContain(`protx=${MAINNET.regular}`)
    expect(document.querySelector('a[data-host-filter]')?.getAttribute('href')).toMatch(/host=\d+/)
  })

  it('marks a PoSe-banned masternode as banned', async () => {
    renderAt(`/mn/${MAINNET.banned}`)
    const status = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('[data-status]')
      expect(el).not.toBeNull()
      return el!
    })
    expect(status).toHaveTextContent('PoSe banned')
  })

  it('links to Governance for voting, on the matching network', async () => {
    renderAt(`/mn/${MAINNET.regular}`)
    const link = await screen.findByRole('link', { name: /Vote in Governance/ })
    expect(link).toHaveAttribute('href', 'https://gov.dashhq.org/masternodes')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('works on testnet @HY-19', async () => {
    renderAt(`/mn/${TESTNET.regular}?network=testnet`)
    const header = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('[data-masternode-header]')
      expect(el).not.toBeNull()
      return el!
    })
    expect(header).toHaveTextContent('Regular masternode')
    expect(await screen.findByRole('link', { name: /Vote in Governance/ })).toHaveAttribute(
      'href',
      'https://gov.dashhq.org/masternodes?network=testnet',
    )
  })

  it('offers the other network for a ProTx registered only there @RA-41', async () => {
    renderAt(`/mn/${TESTNET.regular}`)
    const link = await screen.findByRole('link', { name: 'Open it on testnet' })
    expect(link).toHaveAttribute('data-other-network', 'testnet')
    expect(link.getAttribute('href')).toContain(`/mn/${TESTNET.regular}`)
    expect(link.getAttribute('href')).toContain('network=testnet')
  })

  it('offers the mainnet for a mainnet ProTx opened on testnet @RA-41', async () => {
    renderAt(`/mn/${MAINNET.regular}?network=testnet`)
    expect(await screen.findByRole('link', { name: 'Open it on mainnet' })).toBeInTheDocument()
  })

  it('offers search for a ProTx nobody lists @RA-41', async () => {
    renderAt(`/mn/${MISSING}`)
    expect(await screen.findByText('No masternode with this ProTx on mainnet.')).toBeInTheDocument()
    expect(
      document.querySelector('[data-empty="not-found"] .rx-sources [data-source="radar"]'),
    ).not.toBeNull()
    const offer = await waitFor(() => {
      const el = document.querySelector('[data-search-offer]')
      expect(el).not.toBeNull()
      return el!
    })
    expect(offer.getAttribute('href')).toContain('/search')
  })

  it('says a malformed ProTx is not one, without asking Radar', async () => {
    renderAt('/mn/not-a-protx')
    expect(await screen.findByText('That isn’t a ProTx hash.')).toBeInTheDocument()
  })
})
