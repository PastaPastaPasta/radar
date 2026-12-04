import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { sdk } from '@/data/sdk'
import { writeSourceMode } from '@/lib/source-mode'
import { SourceError } from '@/data/errors'
import { server } from '@/test/server'
import { renderAt } from '../identity/test-utils'
import peToken from '@/test/fixtures/http/pe/mainnet/token__AxAYWyXV6mrm8Sq7vc7wEM18wtL8a8rgj64SM3SDmzsB.json'

const TOKEN = 'AxAYWyXV6mrm8Sq7vc7wEM18wtL8a8rgj64SM3SDmzsB'
const ABSENT = '7fTiLgNCANR7Wf4D7ZuHBje9nrbrgnZpTDXuRdVdv5Ds'
const HOLDER = '3NQNyo6DAtXxdWjG4pKxyi51yis9k19UgbtYxZSmFrAh'
const OTHER = 'BjixEUbqeUZK7BRdqtLgjzwFBovx4BRwS2iwhMriiYqp'
const TESTNET_PADDR = 'tdash1kpgz9hk6tkn5zj3653s8qkjmk9439qkf0gt229dv'
const TESTNET_PADDR_BASE58 = 'yTdAgPuFgiByksqV1Hhwgxbw3EdJRKQBwb'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  writeSourceMode('all')
})

const asked = (call: { mock: { calls: unknown[][] } }) =>
  call.mock.calls.map((c) => [c[1], c[2]] as const)

describe('Token page @NX-30', () => {
  it('shows the supply and where the token comes from on the overview @NX-30', async () => {
    renderAt(`/token/${TOKEN}`)
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument()
    await waitFor(() => {
      expect(document.querySelector('[data-token-supply]')).not.toBeNull()
    })
    expect(document.querySelector('#token-summary')).not.toBeNull()
  })

  it('says a malformed ID is not a token ID, and asks nothing @NX-30', async () => {
    const call = vi.spyOn(sdk, 'call')
    renderAt('/token/not-a-token')
    expect(await screen.findByText('That isn’t a token ID.')).toBeInTheDocument()
    expect(asked(call)).toEqual([])
  })

  it('asks for no supply of a token that is not there @NX-30', async () => {
    const call = vi.spyOn(sdk, 'call')
    renderAt(`/token/${ABSENT}`)
    expect(await screen.findByText('No token with this ID on mainnet.')).toBeInTheDocument()
    expect(asked(call).map(([method]) => method)).not.toContain('tokens.totalSupply')
  })

  it('reads the rules from the contract on the definition tab @NX-31', async () => {
    renderAt(`/token/${TOKEN}?tab=definition`)
    await waitFor(() => {
      expect(document.querySelector('#token-rules')).not.toBeNull()
    })
    expect(document.querySelector('#token-names')).not.toBeNull()
    expect(document.querySelector('#token-raw')).not.toBeNull()
  })

  it('says a token without a perpetual distribution has no claims to look up @NX-32', async () => {
    renderAt(`/token/${TOKEN}?tab=distribution`)
    expect(await screen.findByText('This token has no perpetual distribution.')).toBeInTheDocument()
  })

  it('shows one identity’s balance on the balance tab @NX-59', async () => {
    renderAt(`/token/${TOKEN}?tab=balance&who=${HOLDER}`)
    await waitFor(() => {
      expect(document.querySelector('[data-field="token-balance"]')).not.toBeNull()
    })
  })

  it('asks for an identity before showing a balance @NX-59', async () => {
    renderAt(`/token/${TOKEN}?tab=balance`)
    expect(
      await screen.findByText(
        'Enter an identity ID or a DPNS name to see its balance of this token.',
      ),
    ).toBeInTheDocument()
  })

  it('says the activity and holder tabs need Platform Explorer, in Decentralized only mode @PE-24', async () => {
    writeSourceMode('decentralized')
    renderAt(`/token/${TOKEN}?tab=activity`)
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument()
    await waitFor(() => {
      expect(document.querySelectorAll('[data-unavailable="mode"]').length).toBe(1)
    })
  })
})

const CREATOR = '3sL6q6eVCR6y8Ld6Gr14cedhJWNBPmBp3S5VtRcckxzE'
const CONTRACT = 'ENDv6HL8MrkAhotcM5vBDaTy4ameZzyHN4MWB7mp13TR'
const CREATED_IN = '3d05d9031e629867d91122a39c6c5eb617f6bb3ddeb38b55b78b1c231bf92203'

const digest = async () => {
  const card = await waitFor(() => {
    const el = document.getElementById('token-activity-note')
    expect(el?.getAttribute('aria-busy')).toBeNull()
    expect(el?.textContent).not.toContain('Loading…')
    return el!
  })
  const row = (label: string) => {
    const dt = within(card).getByText(label, { selector: 'dt' })
    return dt.nextElementSibling as HTMLElement
  }
  return { card, row }
}

describe('Token digest @PE-25', () => {
  it('shows the gas, burns, freezes, creation and the proved creator @PE-25', async () => {
    renderAt(`/token/${TOKEN}`)
    const { card, row } = await digest()
    expect(row('Transitions recorded').textContent).toContain('252')
    expect(row('Burn transitions').textContent).toBe('0')
    expect(row('Freeze transitions').textContent).toBe('0')
    expect(row('Gas spent on transitions').textContent?.replace(/\s/g, ' ')).toContain(
      '0.1835 DASH',
    )
    expect(row('Gas spent on transitions').textContent).toContain(
      "18,345,124,599 credits, not counting the token's registration",
    )
    expect(row('Created').querySelector('time')).not.toBeNull()
    await waitFor(() => {
      expect(card.querySelector(`a[href*="${CREATED_IN}"]`)).not.toBeNull()
    })
    expect(row('Creator').querySelector(`a[href*="${CREATOR}"]`)).not.toBeNull()
    expect(card.textContent).toContain('Owner of the contract that defines the token')
  })

  it('marks the card busy and draws every row while Platform Explorer is still answering @PE-25', async () => {
    let answer: () => void = () => undefined
    const held = new Promise<void>((resolve) => {
      answer = resolve
    })
    server.use(
      http.get(`https://api.pe.dashhq.org/token/${TOKEN}`, async () => {
        await held
        return HttpResponse.json(peToken.body)
      }),
    )
    renderAt(`/token/${TOKEN}`)
    const card = await waitFor(() => {
      const el = document.getElementById('token-activity-note')
      expect(el?.getAttribute('aria-busy')).toBe('true')
      return el!
    })
    const labels = () => [...card.querySelectorAll('dt')].map((dt) => dt.textContent)
    const before = labels()
    expect(before).toContain('Burn transitions')
    expect(within(card).getAllByText('Loading…').length).toBeGreaterThan(0)
    answer()
    await digest()
    expect(labels()).toEqual(before)
  })

  it('shows a dash, never zero, for a digest Platform Explorer left out @PE-25', async () => {
    server.use(
      http.get(`https://api.pe.dashhq.org/token/${TOKEN}`, () =>
        HttpResponse.json({
          ...peToken.body,
          totalGasUsed: null,
          totalBurnTransitionsCount: null,
          totalFreezeTransitionsCount: null,
          timestamp: null,
        }),
      ),
    )
    renderAt(`/token/${TOKEN}`)
    const { row } = await digest()
    expect(row('Burn transitions').textContent).toBe('—')
    expect(row('Freeze transitions').textContent).toBe('—')
    expect(row('Gas spent on transitions').textContent).toBe('—')
    expect(row('Created').textContent).toContain('—')
  })

  it('names Platform Explorer as the source of the creator when the SDK cannot read the contract @PE-25', async () => {
    const real = sdk.call.bind(sdk)
    vi.spyOn(sdk, 'call').mockImplementation((net, method, args, signal) =>
      method === 'contracts.fetch'
        ? Promise.reject(new SourceError({ source: 'sdk', kind: 'unavailable', message: 'down' }))
        : real(net, method, args, signal),
    )
    renderAt(`/token/${TOKEN}`)
    const { row } = await digest()
    await waitFor(() => {
      expect(row('Creator').querySelector(`a[href*="${CREATOR}"]`)).not.toBeNull()
    })
    expect(row('Creator').textContent).toContain('From Platform Explorer')
  })

  it('keeps the proved creator and asks Platform Explorer nothing, in Decentralized only mode @PE-25', async () => {
    writeSourceMode('decentralized')
    const asked: string[] = []
    const onStart = ({ request }: { request: Request }) => {
      asked.push(request.url)
    }
    server.events.on('request:start', onStart)
    try {
      renderAt(`/token/${TOKEN}`)
      const { card, row } = await digest()
      await waitFor(() => {
        expect(row('Creator').querySelector(`a[href*="${CREATOR}"]`)).not.toBeNull()
      })
      expect(card.querySelector('[data-unavailable="mode"]')).not.toBeNull()
      expect(within(card).queryByText('Burn transitions')).toBeNull()
      expect(asked.filter((u) => u.startsWith('https://api.pe.dashhq.org/'))).toEqual([])
    } finally {
      server.events.removeListener('request:start', onStart)
    }
  })

  it('says Platform Explorer failed, offers a retry and keeps the proved creator @PE-25', async () => {
    server.use(
      http.get(`https://api.pe.dashhq.org/token/${TOKEN}`, () =>
        HttpResponse.json({ error: 'down' }, { status: 500 }),
      ),
    )
    renderAt(`/token/${TOKEN}`)
    const card = await waitFor(
      () => {
        const el = document.getElementById('token-activity-note')
        expect(el?.querySelector('[role="alert"][data-source="pe"]')).toBeTruthy()
        return el!
      },
      { timeout: 10_000 },
    )
    expect(within(card).getByRole('button', { name: 'Retry' })).toBeInTheDocument()
    const burns = within(card).getByText('Burn transitions', { selector: 'dt' })
    expect(burns.nextElementSibling?.textContent).toBe('Not available right now')
    await waitFor(() => {
      expect(card.querySelector(`a[href*="${CREATOR}"]`)).not.toBeNull()
    })
  })

  it('links no creating transition when the token came after the contract was created @PE-25', async () => {
    const body = (await (
      await fetch(`https://api.pe.dashhq.org/dataContract/${CONTRACT}`)
    ).json()) as Record<string, unknown>
    server.use(
      http.get(`https://api.pe.dashhq.org/dataContract/${CONTRACT}`, () =>
        HttpResponse.json({ ...body, version: 2, timestamp: '2025-08-01T00:00:00.000Z' }),
      ),
    )
    renderAt(`/token/${TOKEN}`)
    const { card, row } = await digest()
    await waitFor(() => {
      expect(row('Created').textContent).not.toContain('\u00a0')
    })
    expect(row('Created').querySelector('time')).not.toBeNull()
    expect(card.querySelector(`a[href*="${CREATED_IN}"]`)).toBeNull()
  })
})

describe('Token holders page @PE-25', () => {
  it('asks the node once for the chosen identities and lists each balance @PE-25', async () => {
    const real = sdk.call.bind(sdk)
    const call = vi.spyOn(sdk, 'call').mockImplementation((...a) => real(...a))
    renderAt(`/token/${TOKEN}/holders?ids=${[HOLDER, OTHER].sort().join(',')}`)
    await waitFor(() => {
      expect(document.querySelectorAll('[data-balance-state]').length).toBe(2)
    })
    expect(document.querySelectorAll('[data-balance-state="unknown"]')).toHaveLength(0)
    expect(asked(call).filter(([m]) => m === 'tokens.balances')).toHaveLength(1)
  })

  it('shows Unknown, never zero, for identities the node did not answer for @PE-25', async () => {
    const real = sdk.call.bind(sdk)
    vi.spyOn(sdk, 'call').mockImplementation((net, method, args, signal) =>
      method === 'tokens.balances'
        ? Promise.reject(new Error('node unreachable'))
        : real(net, method, args, signal),
    )
    renderAt(`/token/${TOKEN}/holders?ids=${[HOLDER, OTHER].sort().join(',')}`)
    await waitFor(() => {
      expect(document.querySelectorAll('[data-balance-state="unknown"]').length).toBe(2)
    })
    expect(document.querySelectorAll('[data-balance-state="known"]')).toHaveLength(0)
    expect(within(document.body).getAllByText(/Unknown/).length).toBeGreaterThan(0)
  })

  it('adds an identity from the form and puts it in the address @PE-25', async () => {
    const user = userEvent.setup()
    renderAt(`/token/${TOKEN}/holders`)
    const box = await screen.findByLabelText('Identity IDs or names')
    await user.type(box, HOLDER)
    await user.click(screen.getByRole('button', { name: 'Add' }))
    await waitFor(() => {
      expect(document.querySelectorAll('[data-balance-state]').length).toBe(1)
    })
  })

  it('names a part that is neither an ID nor a name @PE-25', async () => {
    const user = userEvent.setup()
    renderAt(`/token/${TOKEN}/holders`)
    const box = await screen.findByLabelText('Identity IDs or names')
    await user.type(box, '!!')
    await user.click(screen.getByRole('button', { name: 'Add' }))
    expect(await screen.findByText(/is neither an identity ID nor a name/)).toBeInTheDocument()
  })
})

describe('Platform address page @PE-26', () => {
  it('shows what Platform holds for the address @PE-26', async () => {
    renderAt(`/platform-address/${TESTNET_PADDR}?network=testnet`)
    await waitFor(() => {
      expect(document.querySelector('#paddr-summary')).not.toBeNull()
    })
  })

  it('opens the base58 form of an address as its bech32m form @PE-26', async () => {
    renderAt(`/platform-address/${TESTNET_PADDR_BASE58}?network=testnet`)
    await waitFor(() => {
      expect(document.querySelector('#paddr-summary')).not.toBeNull()
    })
    expect(screen.getByRole('link', { name: /Manage in Bridge/ })).toHaveAttribute(
      'href',
      expect.stringContaining(TESTNET_PADDR),
    )
  })

  it('sends the base58 form of a testnet address opened on mainnet to testnet @PE-26', async () => {
    const call = vi.spyOn(sdk, 'call')
    renderAt(`/platform-address/${TESTNET_PADDR_BASE58}`)
    expect(await screen.findByText(/This is a Testnet address/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Open it on/ })).toHaveAttribute(
      'href',
      expect.stringMatching(new RegExp(`${TESTNET_PADDR}.*network=testnet`)),
    )
    expect(asked(call)).toEqual([])
  })

  it('explains an address that is not a Platform address, and asks nothing @PE-26', async () => {
    const call = vi.spyOn(sdk, 'call')
    renderAt('/platform-address/XnotAnAddress')
    expect(await screen.findByText('That isn’t a Platform address.')).toBeInTheDocument()
    expect(asked(call)).toEqual([])
  })

  it('sends a testnet address opened on mainnet to the other network @PE-26', async () => {
    const call = vi.spyOn(sdk, 'call')
    renderAt(`/platform-address/${TESTNET_PADDR}`)
    expect(await screen.findByText(/This is a Testnet address/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Open it on/ })).toHaveAttribute(
      'href',
      expect.stringContaining('testnet'),
    )
    expect(asked(call)).toEqual([])
  })

  it('says the transitions need an indexer, in Decentralized only mode @PE-26', async () => {
    writeSourceMode('decentralized')
    renderAt(`/platform-address/${TESTNET_PADDR}?network=testnet`)
    await waitFor(() => {
      expect(document.querySelectorAll('[data-unavailable="mode"]').length).toBe(1)
    })
  })
})
