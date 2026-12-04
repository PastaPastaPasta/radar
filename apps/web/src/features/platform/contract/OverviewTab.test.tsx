import { cleanup, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it } from 'vitest'
import { server } from '@/test/server'
import { renderAt } from '../identity/test-utils'

const DPNS = 'GWRSAVFMjXx8HpQFaNJMqBV7MBgMK4br5UESsB4S31Ec'
const TOKEN_ONLY = 'ENDv6HL8MrkAhotcM5vBDaTy4ameZzyHN4MWB7mp13TR'
const TOP = 'CFfgyqMohQ7eJqqwXcbSgwp35AaodNBcF3kHg1qUc6xX'

afterEach(() => {
  cleanup()
  localStorage.clear()
})

const activity = () => document.querySelector<HTMLElement>('#activity')

/** The value next to a label in the Activity card, once the card has stopped loading. */
async function valueOf(label: string): Promise<HTMLElement> {
  let found: HTMLElement | null = null
  await waitFor(() => {
    const card = activity()
    expect(card).not.toBeNull()
    expect(card!.querySelector('[data-skeleton]')).toBeNull()
    const dt = within(card!).getByText(label, { selector: 'dt' })
    found = dt.parentElement!.querySelector('dd')
    expect(found).not.toBeNull()
  })
  return found!
}

describe('Contract overview activity digest', () => {
  it('shows total transitions, the top identity and gas totals from Platform Explorer', async () => {
    renderAt(`/contract/${DPNS}`)
    expect((await valueOf('Total transitions')).textContent).toBe('9,465')
    const top = await valueOf('Top identity')
    expect(top.querySelector('a')?.getAttribute('href')).toContain(`/identity/${TOP}`)
    const total = (await valueOf('Total gas spent')).querySelector('[data-amount]')
    expect(total?.getAttribute('data-amount')).toBe('347161115028')
    const average = (await valueOf('Average gas spent')).querySelector('[data-amount]')
    expect(average?.getAttribute('data-amount')).toBe('36787233')
  })

  it('says a token-only contract has no top identity, and still shows its transitions and gas', async () => {
    renderAt(`/contract/${TOKEN_ONLY}`)
    expect((await valueOf('Top identity')).textContent).toBe('None')
    expect((await valueOf('Total transitions')).textContent).toBe('253')
    expect((await valueOf('Documents')).textContent).toBe('0')
    expect(
      (await valueOf('Total gas spent'))
        .querySelector('[data-amount]')
        ?.getAttribute('data-amount'),
    ).toBe('50201677520')
  })

  it('shows dashes when Platform Explorer leaves the digest out, and when the transitions total is unknown', async () => {
    server.use(
      http.get(`*/dataContract/${DPNS}`, () =>
        HttpResponse.json({
          identifier: DPNS,
          name: 'DPNS',
          documentsCount: null,
          totalGasUsed: null,
          topIdentity: null,
        }),
      ),
      http.get(`*/dataContract/${DPNS}/transactions`, () =>
        HttpResponse.json({ resultSet: [], pagination: { page: 1, limit: 25, total: -1 } }),
      ),
    )
    renderAt(`/contract/${DPNS}`)
    expect((await valueOf('Total transitions')).textContent).toBe('—')
    expect((await valueOf('Top identity')).textContent).toBe('—')
    expect((await valueOf('Total gas spent')).textContent).toBe('—')
    expect((await valueOf('Average gas spent')).textContent).toBe('—')
    expect((await valueOf('Registered')).textContent).toBe('—')
  })

  it('keeps the card in place and says so when Platform Explorer has no record of the contract', async () => {
    server.use(
      http.get(`*/dataContract/${DPNS}`, () =>
        HttpResponse.json({ message: 'not found' }, { status: 404 }),
      ),
    )
    renderAt(`/contract/${DPNS}`)
    await waitFor(() => {
      expect(activity()?.querySelector('[data-empty="none-yet"]')).toBeTruthy()
    })
    expect(activity()!.textContent).toContain(
      'Platform Explorer has no record of this contract yet.',
    )
  })

  it('shows an error in the card when Platform Explorer fails', async () => {
    server.use(
      http.get(`*/dataContract/${DPNS}`, () =>
        HttpResponse.json({ message: 'boom' }, { status: 500 }),
      ),
    )
    renderAt(`/contract/${DPNS}`)
    await waitFor(
      () => {
        expect(activity()?.getAttribute('data-state')).toBe('error')
      },
      { timeout: 15_000 },
    )
    expect(within(activity()!).queryByText('Total gas spent')).toBeNull()
  })

  it('shows a dash for total transitions when that read fails', async () => {
    server.use(
      http.get(`*/dataContract/${DPNS}/transactions`, () =>
        HttpResponse.json({ message: 'boom' }, { status: 500 }),
      ),
    )
    renderAt(`/contract/${DPNS}`)
    await waitFor(
      async () => {
        expect((await valueOf('Total transitions')).textContent).toBe('—')
      },
      { timeout: 15_000 },
    )
    expect((await valueOf('Top identity')).querySelector('a')).not.toBeNull()
  })

  it('keeps the digest behind the Unavailable state in Decentralized only mode', async () => {
    renderAt(`/contract/${DPNS}?sources=decentralized`)
    await waitFor(() => {
      expect(activity()?.querySelector('[data-unavailable="mode"]')).toBeTruthy()
    })
    expect(within(activity()!).queryByText('Total gas spent')).toBeNull()
    expect(within(activity()!).queryByText('Top identity')).toBeNull()
  })
})
