import { createMemoryHistory } from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import { App } from '@/app'
import { I18nProvider, i18n } from '@/i18n'
import { EvoFilterNotes, EvoFilters } from './EvoFilters'
import type { MnSearchControls } from './use-mn-search'
import { fixtureBody } from '@/test/fixtures/load'
import { server } from '@/test/server'

vi.mock('@/ui/chart-view', () => ({ default: () => null }))

interface Listed {
  masternodes: { protx: string; type: string }[]
}
interface Active {
  resultSet: { proTxHash: string }[]
}

describe('Evonodes on Platform @PE-22', () => {
  it('fills the totals of a queued evonode from Platform Explorer’s record of it', async () => {
    const [radar, active] = await Promise.all([
      fixtureBody<Listed>('radar', 'mainnet', 'masternodes'),
      fixtureBody<Active>('pe', 'mainnet', 'validators--isActive-true,limit-100'),
    ])
    const inSet = new Set(active.resultSet.map((v) => v.proTxHash.toLowerCase()))
    const queued = radar.masternodes.find((m) => m.type === 'Evo' && !inSet.has(m.protx))!.protx
    server.use(
      http.get(`*/validator/${queued}`, () =>
        HttpResponse.json({
          proTxHash: queued.toUpperCase(),
          isActive: false,
          proposedBlocksAmount: 1585,
          lastProposedBlockHeader: {
            hash: 'A'.repeat(64),
            height: 471483,
            timestamp: '2026-11-14T10:00:00.000Z',
            blockVersion: 14,
            appVersion: 11,
            l1LockedHeight: 2572000,
            validator: queued.toUpperCase(),
            totalGasUsed: 0,
            appHash: 'B'.repeat(64),
            quorumHash: 'C'.repeat(64),
          },
        }),
      ),
    )
    render(
      <App
        history={createMemoryHistory({
          initialEntries: [`/masternodes?type=evo&view=platform&q=${queued}`],
        })}
      />,
    )
    const table = await screen.findByRole('table', { name: 'Evonodes' })
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(2))
    const row = within(table).getAllByRole('row')[1]!
    await waitFor(() => expect(row).toHaveTextContent('1,585'))
    expect(row).toHaveTextContent('471,483')
    expect(row.querySelector('.rx-lastblock time')).toBeNull()
    expect(row.querySelector('[data-entity="platform-block"] button')).toBeNull()
    expect(row.querySelector('.rx-evonode')).not.toBeNull()
    expect(document.querySelector('[class*="overflow-x-auto"]')).toBeNull()
    expect(row).toHaveTextContent('Queued')
  })
})

interface Validator {
  proTxHash: string
  isActive: boolean
  proposedBlocksAmount?: number
  lastProposedBlockHeader?: { hash: string; height: number; timestamp: string } | null
}

/** Platform Explorer's whole list: one queued evonode with its own totals, over two pages unless `total` says otherwise. */
async function wholeList(total = 101) {
  const [radar, active] = await Promise.all([
    fixtureBody<Listed>('radar', 'mainnet', 'masternodes'),
    fixtureBody<{ resultSet: Validator[] }>('pe', 'mainnet', 'validators--isActive-true,limit-100'),
  ])
  const inSet = new Set(active.resultSet.map((v) => v.proTxHash.toLowerCase()))
  const queued = radar.masternodes.find((m) => m.type === 'Evo' && !inSet.has(m.protx))!.protx
  const header = active.resultSet[0]!.lastProposedBlockHeader!
  const record: Validator = {
    ...active.resultSet[0]!,
    proTxHash: queued.toUpperCase(),
    isActive: false,
    proposedBlocksAmount: 123_456,
    lastProposedBlockHeader: {
      ...header,
      hash: 'E'.repeat(64),
      height: 1,
      timestamp: '2025-01-02T03:04:05.000Z',
    },
  }
  const pages = [
    Array.from({ length: 100 }, () => ({ ...record, proTxHash: 'F'.repeat(64) })),
    [record],
  ]
  const asked: string[] = []
  server.use(
    http.get('https://api.pe.dashhq.org/validators', ({ request }) => {
      const url = new URL(request.url)
      if (url.searchParams.has('isActive')) return undefined
      asked.push(url.search)
      const page = Number(url.searchParams.get('page'))
      return HttpResponse.json({
        resultSet: pages[page - 1] ?? [],
        pagination: { page, limit: 100, total },
      })
    }),
  )
  return { queued, asked, active: active.resultSet }
}

const renderAt = (url: string) => {
  const history = createMemoryHistory({ initialEntries: [url] })
  render(<App history={history} />)
  return history
}

const bodyRows = async () => {
  const table = await screen.findByRole('table', { name: 'Evonodes' })
  return () =>
    within(table)
      .queryAllByRole('row')
      .filter((r) => r.hasAttribute('data-row-id'))
}
const idsOf = (rows: HTMLElement[]) => rows.map((r) => r.getAttribute('data-row-id'))

describe('Platform Explorer’s validator filters on the Platform view @PE-22', () => {
  const path = '/masternodes?type=evo&view=platform'

  it('reads every page of Platform Explorer’s validators for a blocks-proposed range, queued ones included', async () => {
    const { queued, asked } = await wholeList()
    renderAt(`${path}&blocks=100000..200000`)
    const rows = await bodyRows()
    await waitFor(() => expect(idsOf(rows())).toEqual([queued]))
    expect(rows()[0]).toHaveTextContent('123,456')
    expect(asked.map((q) => new URLSearchParams(q).get('page'))).toEqual(['1', '2'])
    expect(
      screen.getByRole('button', { name: /Remove filter Blocks proposed: 100000\.\.200000/ }),
    ).toBeInTheDocument()
  })

  it('finds the evonode whose last block has the hash, and says so when none has', async () => {
    const { queued } = await wholeList()
    const history = renderAt(`${path}&hash=${'e'.repeat(64)}`)
    const rows = await bodyRows()
    await waitFor(() => expect(idsOf(rows())).toEqual([queued]))
    history.push(`${path}&hash=${'f'.repeat(64)}`)
    expect(await screen.findByText('No evonode last proposed this block')).toBeInTheDocument()
  })

  it('keeps the validator set or the queue', async () => {
    const { queued } = await wholeList()
    const history = renderAt(`${path}&set=queued&q=${queued}`)
    const rows = await bodyRows()
    await waitFor(() => expect(idsOf(rows())).toEqual([queued]))
    history.push(`${path}&set=active&q=${queued}`)
    expect(await screen.findByText('No evonodes match')).toBeInTheDocument()
  })

  it('narrows the list by the last block’s days, either way round, and says Platform Explorer’s record is behind', async () => {
    const { queued } = await wholeList()
    renderAt(`${path}&from=2025-01-03&to=2025-01-01`)
    const rows = await bodyRows()
    await waitFor(() => expect(idsOf(rows())).toEqual([queued]))
    expect(document.querySelector('[data-pe-stale]')).toHaveTextContent(
      /Platform Explorer’s newest last block is from/,
    )
  })

  it('holds back the filters when Platform Explorer’s list is longer than Radar reads', async () => {
    const { queued } = await wholeList(50_000)
    renderAt(`${path}&blocks=100000..&q=${queued}`)
    const note = await waitFor(() => {
      const el = document.querySelector('[data-filters-held="partial"]')
      expect(el).not.toBeNull()
      return el!
    })
    expect(note).toHaveTextContent('came back incomplete: Blocks proposed.')
    const rows = await bodyRows()
    await waitFor(() => expect(idsOf(rows())).toEqual([queued]))
  })

  const activeWithoutTotal = async (empty: boolean) => {
    const active = await fixtureBody<Active>('pe', 'mainnet', 'validators--isActive-true,limit-100')
    server.use(
      http.get('https://api.pe.dashhq.org/validators', ({ request }) =>
        new URL(request.url).searchParams.get('isActive') === 'true'
          ? HttpResponse.json({
              resultSet: empty ? [] : active.resultSet,
              pagination: { page: 1, limit: 100, total: -1 },
            })
          : undefined,
      ),
      http.get('https://api.pe.dashhq.org/validator/:hash', ({ params }) =>
        HttpResponse.json({ proTxHash: String(params.hash), isActive: false }),
      ),
    )
    return active.resultSet[0]!.proTxHash.toLowerCase()
  }

  it('takes a short active list with no total as the whole set', async () => {
    await activeWithoutTotal(false)
    renderAt(`${path}&set=active`)
    const rows = await bodyRows()
    await waitFor(() => expect(rows().length).toBeGreaterThan(0))
    expect(document.querySelector('[data-filters-held]')).toBeNull()
  })

  it('holds the set filter when the active list comes back empty with no total', async () => {
    // One evonode, so the SDK's proposed-blocks read stays within the recorded ones.
    const one = await activeWithoutTotal(true)
    renderAt(`${path}&set=active&q=${one}`)
    await waitFor(() =>
      expect(document.querySelector('[data-filters-held="partial"]')).not.toBeNull(),
    )
  })

  it('does not apply a filter Platform Explorer did not answer for, and says so', async () => {
    const { queued } = await wholeList()
    server.use(
      http.get(`*/validator/${queued}`, () =>
        HttpResponse.json({ proTxHash: queued, isActive: false }),
      ),
      http.get('https://api.pe.dashhq.org/validators', ({ request }) =>
        new URL(request.url).searchParams.has('isActive')
          ? undefined
          : HttpResponse.json({ error: 'backend is not available' }, { status: 503 }),
      ),
    )
    renderAt(`${path}&blocks=100000..&q=${queued}`)
    const note = await waitFor(
      () => {
        const el = document.querySelector('[data-filters-held="error"]')
        expect(el).not.toBeNull()
        return el!
      },
      { timeout: 20000 },
    )
    expect(note).toHaveTextContent(
      'Not applied, as Platform Explorer did not answer: Blocks proposed.',
    )
    expect(within(note as HTMLElement).getByRole('button', { name: 'Retry' })).toBeInTheDocument()
    const rows = await bodyRows()
    await waitFor(() => expect(idsOf(rows())).toEqual([queued]))
  }, 30000)

  it('in Decentralized only mode offers only the PoSe-banned and says the rest are held back @RA-20', async () => {
    const filter = vi.fn()
    const controls = {
      search: { sort: '-monthly', view: 'platform', pf: 'all', page: 1, blocks: { min: 1 } },
      filter,
      sort: vi.fn(),
      page: vi.fn(),
    } as unknown as MnSearchControls
    render(
      <I18nProvider i18n={i18n}>
        <EvoFilters controls={controls} indexers={false} count={1} />
        <EvoFilterNotes
          held={[
            { id: 'blocks', reason: 'mode' },
            { id: 'date', reason: 'mode' },
          ]}
        />
      </I18nProvider>,
    )
    const set = document.querySelector<HTMLElement>('[data-evo-filter="set"]')!
    const boxes = within(set).getAllByRole('checkbox')
    expect(boxes.map((c) => c.closest('label')!.textContent)).toEqual(['PoSe-banned'])
    expect(screen.queryByRole('group', { name: 'Blocks proposed' })).toBeNull()
    expect(document.querySelector('[data-filters-held="mode"]')).toHaveTextContent(
      'Not applied in Decentralized only mode, as they need Platform Explorer: Blocks proposed and Last block date.',
    )
    await userEvent.click(boxes[0]!)
    expect(filter).toHaveBeenCalledWith({ set: ['banned'] })
  })

  it('offers the range, date and hash filters with Platform Explorer, and checks a hash before it reaches the address', async () => {
    const filter = vi.fn()
    const controls = {
      search: { sort: '-monthly', view: 'platform', pf: 'all', page: 1 },
      filter,
      sort: vi.fn(),
      page: vi.fn(),
    } as unknown as MnSearchControls
    render(
      <I18nProvider i18n={i18n}>
        <EvoFilters controls={controls} indexers count={0} />
      </I18nProvider>,
    )
    const user = userEvent.setup()
    const set = document.querySelector<HTMLElement>('[data-evo-filter="set"]')!
    expect(within(set).getAllByRole('checkbox')).toHaveLength(3)
    const blocks = screen.getByRole('group', { name: 'Blocks proposed' })
    await user.type(within(blocks).getAllByRole('textbox')[0]!, '100{Enter}')
    expect(filter).toHaveBeenLastCalledWith({ blocks: '100..' })
    const hash = within(screen.getByRole('group', { name: 'Last block hash' })).getByRole('textbox')
    await user.type(hash, 'abc{Enter}')
    expect(screen.getByRole('alert')).toHaveTextContent(
      'A block hash is 64 hexadecimal characters.',
    )
    await user.clear(hash)
    await user.type(hash, `${'AB'.repeat(32)}{Enter}`)
    expect(filter).toHaveBeenLastCalledWith({ hash: 'ab'.repeat(32) })
    const more = screen.getByRole('button', { name: /More filters/ })
    expect(more).toHaveAttribute('aria-expanded', 'false')
    await user.click(more)
    expect(more).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('group', { name: 'Last block height' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Last block date' })).toBeInTheDocument()
  })
  it('says apart the filters that wait, that failed and that read a cut-short list', () => {
    render(
      <I18nProvider i18n={i18n}>
        <EvoFilterNotes
          held={[
            { id: 'set', reason: 'partial' },
            { id: 'blocks', reason: 'error' },
            { id: 'hash', reason: 'pending' },
          ]}
          onRetry={() => undefined}
        />
      </I18nProvider>,
    )
    expect(document.querySelector('[data-filters-held="partial"]')).toHaveTextContent(
      'Not applied, as Platform Explorer’s list of validators came back incomplete: Validator set.',
    )
    const error = document.querySelector<HTMLElement>('[data-filters-held="error"]')!
    expect(error).toHaveTextContent('did not answer: Blocks proposed.')
    expect(within(error).getByRole('button', { name: 'Retry' })).toBeInTheDocument()
    expect(document.querySelector('[data-filters-held="pending"]')).toHaveTextContent(
      'Waiting for Platform Explorer to apply: Last block hash.',
    )
  })
})
