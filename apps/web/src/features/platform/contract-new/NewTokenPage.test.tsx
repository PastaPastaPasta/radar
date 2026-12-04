import { createMemoryHistory } from '@tanstack/react-router'
import { render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type * as ClientModule from '@/data/core/client'
import { App } from '@/app'
import { FixtureSdkTransport, installFixtureSdk } from '@/test/msw/sdk-transport'
import type { ContractFullDto } from '@/data/sdk/methods'
import { decodeValue } from '@/test/fixtures/sdk-codec'
import { listSdkFixtures } from '@/test/fixtures/sdk-load'
import { claimForOwner } from './claim'
import { draftJson, type ContractDraft } from './templates'
import { TOKEN_TEMPLATES, draftFromToken } from './token-templates'

vi.mock('@/data/core/client', async (original) => {
  const actual = await original<typeof ClientModule>()
  const { fixtureCore } = await import('@/test/core-client')
  return { ...actual, core: fixtureCore().core }
})

const MAINNET_TOKEN = 'AxAYWyXV6mrm8Sq7vc7wEM18wtL8a8rgj64SM3SDmzsB'
const MAINNET_TOKEN_CONTRACT = 'ENDv6HL8MrkAhotcM5vBDaTy4ameZzyHN4MWB7mp13TR'
const TESTNET_TOKEN = '9YxdbQUjJmQsmVPen95HjAU3Esj7tVkWSY2EQWT84ZQP'
const GROUP_TOKEN_CONTRACT = '8vLiDsbJXzJUjHGmgrGMw1VQryLW8Tsc8Mn2PaXq6FBt'
const GROUP_TOKEN = 'FRsKDsmpZkzRuHN9d8nHrvhTeQjRou5h5A5Qw6RXbsrx'
const NOT_A_TOKEN = 'GWRSAVFMjXx8HpQFaNJMqBV7MBgMK4br5UESsB4S31Ec'

const renderAt = (url: string) => {
  render(<App history={createMemoryHistory({ initialEntries: [url] })} />)
}

const anchor = (selector: string) => document.querySelector<HTMLAnchorElement>(selector)

/** The contract and network a Bridge link carries, read the way Bridge reads them. */
function handOff(selector: string) {
  const url = new URL(anchor(selector)!.href)
  const param = url.searchParams.get('contract')
  return {
    mode: url.searchParams.get('mode'),
    network: url.searchParams.get('network'),
    contract: param
      ? (JSON.parse(atob(param.replace(/-/g, '+').replace(/_/g, '/'))) as ContractDraft)
      : null,
  }
}

/** Answers `tokens.contractInfo` for `GROUP_TOKEN` with the first token of the testnet group contract. */
async function withGroupToken() {
  await installFixtureSdk()
  // eslint-disable-next-line @typescript-eslint/unbound-method -- called with the instance below
  const original = FixtureSdkTransport.prototype.call
  vi.spyOn(FixtureSdkTransport.prototype, 'call').mockImplementation(async function (
    this: FixtureSdkTransport,
    net,
    method,
    args,
  ) {
    const answer = await original.call(this, net, method, args)
    if (method !== 'tokens.contractInfo' || (args as { tokenId: string }).tokenId !== GROUP_TOKEN)
      return answer
    return answer.ok
      ? { ...answer, data: { contractId: GROUP_TOKEN_CONTRACT, position: 0 } }
      : answer
  })
}

afterEach(async () => {
  vi.restoreAllMocks()
  await installFixtureSdk()
})

describe('the create-a-token page', () => {
  it('opens on the fixed-supply token and hands it to Bridge on mainnet @PE-24 @X-11', async () => {
    await installFixtureSdk()
    renderAt('/tokens/new')
    await waitFor(() => {
      expect(anchor('[data-open-bridge]')).not.toBeNull()
    })
    expect(document.querySelector('h1')).toHaveTextContent('Create a token')
    expect(document.querySelectorAll('[data-template]')).toHaveLength(4)
    expect(anchor('[data-template="fixed"]')).toHaveAttribute('aria-current', 'page')
    expect(new URL(anchor('[data-template="paused"]')!.href).search).toBe('?template=paused')
    expect(document.querySelector('[data-controls]')).toHaveTextContent('permanent')
    expect(handOff('[data-open-bridge]')).toEqual({
      mode: 'contract',
      network: 'mainnet',
      contract: TOKEN_TEMPLATES.fixed.draft,
    })
  })

  it('hands the chosen template to Bridge on testnet', async () => {
    await installFixtureSdk()
    renderAt('/tokens/new?template=perpetual&network=testnet')
    await waitFor(() => {
      expect(anchor('[data-template="perpetual"]')).toHaveAttribute('aria-current', 'page')
    })
    expect(handOff('[data-open-bridge]')).toEqual({
      mode: 'contract',
      network: 'testnet',
      contract: TOKEN_TEMPLATES.perpetual.draft,
    })
  })

  it('starts from an existing token, alone in a contract without document types', async () => {
    await installFixtureSdk()
    renderAt(`/tokens/new?from=${MAINNET_TOKEN}`)
    await waitFor(() => {
      expect(anchor('[data-open-bridge]')).not.toBeNull()
    })
    const from = document.querySelector('[data-from]')
    expect(from).toHaveTextContent(MAINNET_TOKEN)
    expect(from).toHaveTextContent(MAINNET_TOKEN_CONTRACT)
    expect(document.querySelector('[data-template][aria-current]')).toBeNull()
    expect(anchor('[data-open-bridge]')).toHaveTextContent('Open in Bridge with this token')
    const { contract, network } = handOff('[data-open-bridge]')
    expect(network).toBe('mainnet')
    const recorded = await listSdkFixtures('mainnet', 'contracts.fetch')
    const source = recorded
      .map((f) => decodeValue((f.result as { data: unknown }).data) as ContractFullDto | null)
      .find((c) => c?.id === MAINNET_TOKEN_CONTRACT)!
    const expected = claimForOwner(draftFromToken(source, 0)!).draft
    expect(contract).toEqual(JSON.parse(draftJson(expected)))
    expect(document.querySelector('[data-controls]')).toBeNull()
  })

  it('starts from a testnet token', async () => {
    await installFixtureSdk()
    renderAt(`/tokens/new?from=${TESTNET_TOKEN}&network=testnet`)
    await waitFor(() => {
      expect(anchor('[data-open-bridge]')).not.toBeNull()
    })
    expect(handOff('[data-open-bridge]').network).toBe('testnet')
  })

  it('hands a copied token to its new owner and says what changed', async () => {
    await withGroupToken()
    renderAt(`/tokens/new?from=${GROUP_TOKEN}&network=testnet`)
    await waitFor(() => {
      expect(anchor('[data-open-bridge]')).not.toBeNull()
    })
    const said = [...document.querySelectorAll('[data-claim-change]')].map((e) =>
      e.getAttribute('data-claim-change'),
    )
    expect(said).toEqual(['mainControlGroup', 'takers', 'destination'])
    const { contract } = handOff('[data-open-bridge]')
    expect(contract).not.toHaveProperty('groups')
    expect(JSON.stringify(contract)).not.toContain('"mainGroup"')
    expect(JSON.stringify(contract)).not.toContain('ARJDcyfBJFVvWhVZaX4DhwswABWXjHKDWRnzyNT4CpTa')
  })

  it('says so when no token has the ID', async () => {
    await installFixtureSdk()
    renderAt(`/tokens/new?from=${NOT_A_TOKEN}`)
    await waitFor(() => {
      expect(document.body).toHaveTextContent('No token has this ID on this network.')
    })
    expect(anchor('[data-open-bridge]')).toBeNull()
  })

  it('says so when the ID cannot be a token’s', async () => {
    await installFixtureSdk()
    renderAt('/tokens/new?from=nope')
    await waitFor(() => {
      expect(document.body).toHaveTextContent('That isn’t a token ID.')
    })
    expect(anchor('[data-open-bridge]')).toBeNull()
  })
})

describe('ways in', () => {
  it('marks Tokens in the Platform rail', async () => {
    await installFixtureSdk()
    renderAt('/tokens/new')
    await waitFor(() => {
      expect(
        document.querySelector('[data-section-nav="platform"] [aria-current="page"]'),
      ).toHaveTextContent('Tokens')
    })
  })

  it('links the token list to the page', async () => {
    await installFixtureSdk()
    renderAt('/tokens')
    await waitFor(() => {
      expect(anchor('[data-create-token]')).not.toBeNull()
    })
    expect(new URL(anchor('[data-create-token]')!.href).pathname).toBe('/tokens/new')
  })

  it('links a token’s configuration to the page', async () => {
    await installFixtureSdk()
    renderAt(`/token/${MAINNET_TOKEN}?tab=definition`)
    await waitFor(() => {
      expect(anchor('[data-use-template]')).not.toBeNull()
    })
    const link = new URL(anchor('[data-use-template]')!.href)
    expect(link.pathname + link.search).toBe(`/tokens/new?from=${MAINNET_TOKEN}`)
  })
})
