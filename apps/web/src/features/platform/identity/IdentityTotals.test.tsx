import { waitFor, within } from '@testing-library/react'
import { delay, http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it } from 'vitest'
import fixture from '@/test/fixtures/http/pe/mainnet/identity__BjixEUbqeUZK7BRdqtLgjzwFBovx4BRwS2iwhMriiYqp.json'
import { server } from '@/test/server'
import { renderAt } from './test-utils'

const DEVNET_STORAGE_KEY = 'radar.devnets'
const M = 'BjixEUbqeUZK7BRdqtLgjzwFBovx4BRwS2iwhMriiYqp'
const WITHDRAWAL = '9D71E7A5B8DFF907AF77654BE5FFB8059A9CB8841072A702DA950BE5EEEF1A47'

/** Answers PE's read of the identity with the recorded body, changed by `patch`. */
function answer(patch: Record<string, unknown>) {
  const reads = { count: 0 }
  server.use(
    http.get(`*/identity/${M}`, () => {
      reads.count += 1
      return HttpResponse.json({ ...fixture.body, ...patch })
    }),
  )
  return reads
}

async function totalsCard(text?: string) {
  return waitFor(() => {
    const el = document.getElementById('identity-totals')
    expect(el).not.toBeNull()
    if (text) expect(el).toHaveTextContent(text)
    return el!
  })
}

afterEach(() => {
  localStorage.clear()
})

const field = (card: HTMLElement, name: string) =>
  card.querySelector<HTMLElement>(`[data-field="${name}"]`)

describe('Identity activity totals', () => {
  it('shows the credits received, withdrawals and gas Platform Explorer indexed, stamped with it @NX-10', async () => {
    renderAt(`/identity/${M}`)
    const card = await totalsCard('Average gas spent')
    await waitFor(() => expect(field(card, 'received')).not.toBeNull())
    expect(field(card, 'received')).toHaveTextContent('DASH')
    expect(field(card, 'received')?.querySelector('[data-amount="1059100100000"]')).not.toBeNull()
    expect(card).toHaveTextContent('Includes its funding and incoming transfers')
    expect(card.querySelector('.rx-fiat'), 'no lifetime total is priced at today’s rate').toBeNull()
    expect(field(card, 'withdrawals')).toHaveTextContent('None')
    expect(field(card, 'last-withdrawal')).toHaveTextContent('None')
    expect(card.textContent?.split('Never withdrew')).toHaveLength(2)
    expect(field(card, 'gas-total')).toHaveTextContent('1,089,100,821 credits')
    expect(field(card, 'gas-average')).toHaveTextContent('49,504,583 credits')
    expect(card).toHaveAttribute('data-reports', 'pe')
    expect(document.getElementById('identity-summary')).not.toBeNull()
  })

  it('links the last withdrawal to its state transition, with the transition’s own time @NX-10', async () => {
    answer({
      totalTopUpsAmount: 0,
      totalWithdrawalsAmount: '2857221397949',
      lastWithdrawalHash: WITHDRAWAL,
      lastWithdrawalTimestamp: '2026-11-30T10:00:00.000Z',
    })
    renderAt(`/identity/${M}`)
    const card = await totalsCard('2,857,221,397,949 credits')
    expect(field(card, 'received')).toHaveTextContent('None')
    expect(card).toHaveTextContent('Never received credits')
    const link = within(field(card, 'last-withdrawal')!).getByRole('link')
    expect(link).toHaveAttribute(
      'href',
      expect.stringContaining(`/platform/tx/${WITHDRAWAL.toLowerCase()}`),
    )
    await waitFor(() =>
      expect(card.querySelector('time')).toHaveAttribute(
        'datetime',
        expect.stringContaining('2026-12-04'),
      ),
    )
  })

  it('says when Platform Explorer has no record of the last withdrawal’s transition @NX-10', async () => {
    answer({ totalWithdrawalsAmount: 5000, lastWithdrawalHash: WITHDRAWAL })
    server.use(
      http.get(`*/transaction/${WITHDRAWAL.toLowerCase()}`, () =>
        HttpResponse.json({ message: 'not found' }, { status: 404 }),
      ),
    )
    renderAt(`/identity/${M}`)
    await totalsCard('Time not indexed')
  })

  it('marks a total past 2^53 as approximate @NX-10', async () => {
    answer({ totalWithdrawalsAmount: 2 ** 60 })
    renderAt(`/identity/${M}`)
    const card = await totalsCard('Average gas spent')
    await waitFor(() => expect(field(card, 'withdrawals')).toHaveTextContent('≈'))
    expect(field(card, 'gas-total')).not.toHaveTextContent('≈')
  })

  it('shows a dash and “Not indexed” for totals Platform Explorer leaves out @NX-10', async () => {
    answer({
      totalGasSpent: null,
      averageGasSpent: undefined,
      totalTopUpsAmount: null,
      totalWithdrawalsAmount: 'garbled',
    })
    renderAt(`/identity/${M}`)
    const card = await totalsCard('Not indexed')
    await waitFor(() => expect(field(card, 'gas-total')).not.toBeNull())
    for (const name of ['received', 'withdrawals', 'gas-total', 'gas-average']) {
      expect(field(card, name)).toHaveTextContent('—')
    }
  })

  it('says an identity with no transitions spent no gas, and an unread withdrawal hash is not “never” @NX-10', async () => {
    answer({
      totalGasSpent: 0,
      averageGasSpent: 0,
      totalWithdrawalsAmount: 5000,
      lastWithdrawalHash: null,
    })
    renderAt(`/identity/${M}`)
    const card = await totalsCard('No transitions yet')
    expect(field(card, 'gas-total')).toHaveTextContent('None')
    expect(field(card, 'gas-average')).toHaveTextContent('None')
    expect(field(card, 'last-withdrawal')).toHaveTextContent('—')
    expect(card).not.toHaveTextContent('Never withdrew')
  })

  it('keeps the card’s rows while the index is answering, so nothing moves when it does @NX-10', async () => {
    server.use(
      http.get(`*/identity/${M}`, async () => {
        await delay('infinite')
        return HttpResponse.json(null)
      }),
    )
    renderAt(`/identity/${M}`)
    const card = await totalsCard('Total credits received')
    expect(card.querySelectorAll('dt')).toHaveLength(5)
    expect(card.querySelectorAll('[data-skeleton]')).toHaveLength(10)
    expect(field(card, 'received')).toBeNull()
  })

  it('says Platform Explorer has no record of an identity it hasn’t indexed @NX-10', async () => {
    server.use(
      http.get(`*/identity/${M}`, () =>
        HttpResponse.json({ message: 'not found' }, { status: 404 }),
      ),
    )
    renderAt(`/identity/${M}`)
    await totalsCard('Platform Explorer has no record of this identity yet.')
  })

  it('shows Platform Explorer’s failure in the card only, with a retry @NX-10', async () => {
    server.use(
      http.get(`*/identity/${M}`, () => HttpResponse.json({ message: 'boom' }, { status: 500 })),
    )
    renderAt(`/identity/${M}`)
    const card = await waitFor(
      () => {
        const el = document.getElementById('identity-totals')
        expect(el?.querySelector('[role="alert"]') ?? null).not.toBeNull()
        return el!
      },
      { timeout: 10_000 },
    )
    expect(within(card).getByRole('button', { name: 'Retry' })).toBeInTheDocument()
    await waitFor(() =>
      expect(document.getElementById('identity-summary')).toHaveTextContent('pshenmic.dash'),
    )
  })

  it('says the totals need the index in Decentralized only mode, without asking for it @NX-10 @X-05', async () => {
    const reads = answer({})
    renderAt(`/identity/${M}?sources=decentralized`)
    const card = await totalsCard('These totals need Platform Explorer’s index')
    expect(card.querySelector('[data-unavailable="mode"]')).not.toBeNull()
    await waitFor(() =>
      expect(document.getElementById('identity-summary')).toHaveTextContent('pshenmic.dash'),
    )
    expect(reads.count).toBe(0)
  })

  it('says Platform Explorer doesn’t index devnets, without asking it @NX-10', async () => {
    localStorage.setItem(
      DEVNET_STORAGE_KEY,
      JSON.stringify([{ name: 'paloma', dapiAddresses: ['192.0.2.10:1443'] }]),
    )
    const reads = answer({})
    renderAt(`/identity/${M}?network=devnet-paloma`)
    const card = await totalsCard("Platform Explorer doesn't index devnets")
    expect(card.querySelector('[data-empty="unsupported-network"]')).not.toBeNull()
    expect(reads.count).toBe(0)
  })
})
