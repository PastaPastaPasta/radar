import { createMemoryHistory } from '@tanstack/react-router'
import { fireEvent, render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import type * as ClientModule from '@/data/core/client'
import { App } from '@/app'
import type { ContractFullDto } from '@/data/sdk/methods'
import { FixtureSdkTransport, installFixtureSdk } from '@/test/msw/sdk-transport'
import { TEMPLATES, type ContractDraft } from './templates'

vi.mock('@/data/core/client', async (original) => {
  const actual = await original<typeof ClientModule>()
  const { fixtureCore } = await import('@/test/core-client')
  return { ...actual, core: fixtureCore().core }
})

const DPNS = 'GWRSAVFMjXx8HpQFaNJMqBV7MBgMK4br5UESsB4S31Ec'
const GROUP_TOKEN = '49PJEnNx7ReCitzkLdkDNr4s6RScGsnNexcdSZJ1ph5N'
const OTHER_GROUP_TOKEN = '8vLiDsbJXzJUjHGmgrGMw1VQryLW8Tsc8Mn2PaXq6FBt'
const STRANGER = 'BjixEUbqeUZK7BRdqtLgjzwFBovx4BRwS2iwhMriiYqp'
const LARGE_TESTNET = '5ofyNoMo8YriuoEFW4aTt1vkhyecurXso1Yyif324rfV'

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

afterEach(async () => {
  vi.restoreAllMocks()
  await installFixtureSdk()
})

describe('the create-a-contract page', () => {
  it('opens on the notes template and hands it to Bridge on mainnet @PE-16 @X-11', async () => {
    await installFixtureSdk()
    renderAt('/contracts/new')
    await waitFor(() => {
      expect(anchor('[data-open-bridge]')).not.toBeNull()
    })
    expect(document.querySelectorAll('[data-template]')).toHaveLength(4)
    expect(anchor('[data-template="notes"]')).toHaveAttribute('aria-current', 'page')
    expect(handOff('[data-open-bridge]')).toEqual({
      mode: 'contract',
      network: 'mainnet',
      contract: TEMPLATES.notes.draft,
    })
    expect(handOff('[data-blank-bridge]')).toEqual({
      mode: 'contract',
      network: 'mainnet',
      contract: null,
    })
  })

  it('hands the chosen template to Bridge on testnet', async () => {
    await installFixtureSdk()
    renderAt('/contracts/new?template=registry&network=testnet')
    await waitFor(() => {
      expect(anchor('[data-template="registry"]')).toHaveAttribute('aria-current', 'page')
    })
    expect(handOff('[data-open-bridge]')).toEqual({
      mode: 'contract',
      network: 'testnet',
      contract: TEMPLATES.registry.draft,
    })
  })

  it('starts from an existing contract’s document types', async () => {
    await installFixtureSdk()
    renderAt(`/contracts/new?from=${DPNS}`)
    await waitFor(() => {
      expect(anchor('[data-open-bridge]')).not.toBeNull()
    })
    expect(document.querySelector('[data-from]')).toHaveTextContent(DPNS)
    expect(document.querySelector('[data-template][aria-current]')).toBeNull()
    const { contract } = handOff('[data-open-bridge]')
    expect(Object.keys(contract!.documentSchemas)).toEqual(['domain', 'preorder'])
    expect(contract).not.toHaveProperty('id')
    expect(contract).not.toHaveProperty('ownerId')
  })

  it('hands a copied token contract to its new owner and says what changed', async () => {
    await installFixtureSdk()
    renderAt(`/contracts/new?from=${GROUP_TOKEN}&network=testnet`)
    await waitFor(() => {
      expect(anchor('[data-open-bridge]')).not.toBeNull()
    })
    const said = [...document.querySelectorAll('[data-claim-change]')].map((e) =>
      e.getAttribute('data-claim-change'),
    )
    expect(said).toEqual(['groups', 'mainControlGroup', 'takers', 'destination'])
    expect(document.querySelector('[data-foreign-identities]')).toBeNull()
    const { contract } = handOff('[data-open-bridge]')
    expect(contract!.groups).toBeUndefined()
    expect(JSON.stringify(contract)).not.toContain('5DbLwAxGBzUzo81VewMUwn4b5P4bpv9FNFybi25XB5Bk')
  })

  it('keeps a copy that still names an identity out of the link and lists it', async () => {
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
      if (method !== 'contracts.fetch' || !answer.ok || !answer.data) return answer
      const data = structuredClone(answer.data) as ContractFullDto
      data.tokens[0]!.config.futureRule = { holders: [STRANGER] }
      return { ...answer, data }
    })
    renderAt(`/contracts/new?from=${OTHER_GROUP_TOKEN}&network=testnet`)
    await waitFor(() => {
      expect(document.querySelector('[data-foreign-identities]')).toHaveTextContent(STRANGER)
    })
    expect(anchor('[data-open-bridge]')).toBeNull()
    expect(document.querySelector('[data-handoff]')).toHaveAttribute('data-handoff', 'paste')
    expect(document.querySelector('[data-copy-contract]')).not.toBeNull()
  })

  it('does not warn about identities for a contract without tokens or groups', async () => {
    await installFixtureSdk()
    renderAt(`/contracts/new?from=${DPNS}`)
    await waitFor(() => {
      expect(anchor('[data-open-bridge]')).not.toBeNull()
    })
    expect(document.querySelector('[data-foreign-identities]')).toBeNull()
    expect(document.querySelector('[data-claimed]')).toBeNull()
    expect(anchor('[data-open-bridge]')).toHaveTextContent('Open in Bridge with this contract')
  })

  it('offers copy and paste when the contract is too long for a link', async () => {
    await installFixtureSdk()
    renderAt(`/contracts/new?from=${LARGE_TESTNET}&network=testnet`)
    await waitFor(() => {
      expect(document.querySelector('[data-too-long]')).not.toBeNull()
    })
    expect(document.querySelector('[data-handoff]')).toHaveAttribute('data-handoff', 'paste')
    expect(anchor('[data-open-bridge]')).toBeNull()
    expect(document.querySelector('[data-copy-contract]')).toHaveTextContent('Copy contract JSON')
    Object.defineProperty(document, 'execCommand', { configurable: true, value: () => false })
    onTestFinished(() => {
      Reflect.deleteProperty(document, 'execCommand')
    })
    fireEvent.click(document.querySelector('[data-copy-contract]')!)
    await waitFor(() => {
      expect(document.querySelector('[data-copy-failed]')).toHaveTextContent('Couldn’t copy')
    })
    const box = document.querySelector<HTMLTextAreaElement>('[data-copy-failed] textarea')!
    expect(JSON.parse(box.value)).toHaveProperty('documentSchemas')
    expect(handOff('[data-blank-bridge]')).toEqual({
      mode: 'contract',
      network: 'testnet',
      contract: null,
    })
  })

  it('says so when the ID cannot be a contract’s', async () => {
    await installFixtureSdk()
    renderAt('/contracts/new?from=nope')
    await waitFor(() => {
      expect(document.body).toHaveTextContent('That isn’t a contract ID.')
    })
    expect(anchor('[data-open-bridge]')).toBeNull()
  })
})

describe('ways in', () => {
  it('marks Contracts in the Platform rail', async () => {
    await installFixtureSdk()
    renderAt('/contracts/new')
    await waitFor(() => {
      expect(
        document.querySelector('[data-section-nav="platform"] [aria-current="page"]'),
      ).toHaveTextContent('Contracts')
    })
  })

  it('links the contract list and a contract’s schema to the page', async () => {
    await installFixtureSdk()
    renderAt(`/contract/${DPNS}?tab=schema`)
    await waitFor(() => {
      expect(anchor('[data-use-template]')).not.toBeNull()
    })
    expect(new URL(anchor('[data-use-template]')!.href).search).toBe(`?from=${DPNS}`)
  })
})
