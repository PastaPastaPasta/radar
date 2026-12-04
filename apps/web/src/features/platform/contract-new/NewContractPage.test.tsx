import { createMemoryHistory } from '@tanstack/react-router'
import { render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type * as ClientModule from '@/data/core/client'
import { App } from '@/app'
import { installFixtureSdk } from '@/test/msw/sdk-transport'
import { TEMPLATES, type ContractDraft } from './templates'

vi.mock('@/data/core/client', async (original) => {
  const actual = await original<typeof ClientModule>()
  const { fixtureCore } = await import('@/test/core-client')
  return { ...actual, core: fixtureCore().core }
})

const DPNS = 'GWRSAVFMjXx8HpQFaNJMqBV7MBgMK4br5UESsB4S31Ec'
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

  it('warns that a copied token contract still names the original identities', async () => {
    await installFixtureSdk()
    renderAt('/contracts/new?from=49PJEnNx7ReCitzkLdkDNr4s6RScGsnNexcdSZJ1ph5N&network=testnet')
    await waitFor(() => {
      expect(document.querySelector('[data-foreign-identities]')).not.toBeNull()
    })
    const { contract } = handOff('[data-open-bridge]')
    expect(Object.keys(contract!.groups ?? {})).toEqual(['0'])
  })

  it('does not warn about identities for a contract without tokens or groups', async () => {
    await installFixtureSdk()
    renderAt(`/contracts/new?from=${DPNS}`)
    await waitFor(() => {
      expect(anchor('[data-open-bridge]')).not.toBeNull()
    })
    expect(document.querySelector('[data-foreign-identities]')).toBeNull()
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
  it('links the contract list and a contract’s schema to the page', async () => {
    await installFixtureSdk()
    renderAt(`/contract/${DPNS}?tab=schema`)
    await waitFor(() => {
      expect(anchor('[data-use-template]')).not.toBeNull()
    })
    expect(new URL(anchor('[data-use-template]')!.href).search).toBe(`?from=${DPNS}`)
  })
})
