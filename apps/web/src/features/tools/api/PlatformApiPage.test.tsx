import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { writeSourceMode } from '@/lib/source-mode'
import { PLATFORM_API_SAMPLES, PLATFORM_ENDPOINTS, endpointTitle } from './platform-endpoints'
import { renderAt, saveDevnet } from '../test-utils'

afterEach(() => {
  writeSourceMode('all')
  localStorage.clear()
})

/** The page and its lazily loaded endpoint catalogue. */
async function heading() {
  await screen.findByRole('heading', { level: 1, name: 'Platform API' })
  await waitFor(() => expect(document.querySelector('[data-endpoint]')).not.toBeNull())
  expect(document.querySelector('[data-pe-loading]')).toBeNull()
}

describe('the Platform API page', () => {
  it('lists every endpoint by resource, with an anchor, a mainnet curl command and an Open link @PE-39', async () => {
    renderAt('/api/platform')
    await heading()
    for (const e of PLATFORM_ENDPOINTS) {
      const card = document.getElementById(e.id)
      expect(card, e.id).not.toBeNull()
      expect(within(card!).getByRole('heading', { level: 4 })).toHaveTextContent(endpointTitle(e))
      expect(card!.querySelector(`a[href="#${e.id}"]`)).not.toBeNull()
    }
    expect(document.querySelectorAll('[data-pe-group]')).toHaveLength(12)
    expect(document.querySelectorAll('[data-radar="true"]')).toHaveLength(
      PLATFORM_ENDPOINTS.filter((e) => e.radar).length,
    )
    const identity = document.getElementById('identity')!
    const curl = `curl 'https://api.pe.dashhq.org/identity/${PLATFORM_API_SAMPLES.mainnet.identity}'`
    expect(identity.querySelector('[data-curl] code')).toHaveTextContent(curl)
    expect(within(identity).getByRole('button', { name: /Copy the curl command/ })).toHaveAttribute(
      'data-copy',
      curl,
    )
    expect(identity.querySelector('[data-open]')).toHaveAttribute(
      'href',
      `https://api.pe.dashhq.org/identity/${PLATFORM_API_SAMPLES.mainnet.identity}`,
    )
    expect(document.getElementById('verify')!.querySelector('[data-open]')).toBeNull()
    expect(document.getElementById('verify')!.querySelector('[data-curl]')).toHaveTextContent(
      'curl -X POST',
    )
    expect(document.getElementById('quorum')!.querySelector('[data-pe-needs]')).toHaveTextContent(
      ':hash',
    )
    expect(
      within(document.getElementById('validators')!).getByRole('link', { name: /#915/ }),
    ).toHaveAttribute('href', 'https://github.com/pshenmic/platform-explorer/issues/915')
    expect(document.querySelector('[data-pe-base="mainnet"]')).toHaveAttribute(
      'data-current',
      'true',
    )
    expect(document.querySelector('[data-pe-docs]')).toHaveAttribute(
      'href',
      'https://pe.dashhq.org/api',
    )
    expect(document.querySelector('[data-api-hosted]')).toBeNull()
  })

  it('sits next to the Radar API under APIs, and points to the SDK reference @PE-39', async () => {
    renderAt('/api/platform')
    await heading()
    const tabs = screen.getByRole('navigation', { name: 'Sections' })
    expect(within(tabs).getByRole('link', { name: 'Radar API' })).toHaveAttribute('href', '/api')
    expect(within(tabs).getByRole('link', { name: 'Platform API' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    const sdk = document.getElementById('sdk')!
    expect(within(sdk).getByRole('link', { name: 'SDK reference' })).toHaveAttribute(
      'href',
      '/sdk-reference',
    )
    expect(sdk.querySelector('[data-pe-proved] li')).not.toBeNull()
    expect(sdk.querySelector('[data-pe-indexed] li')).not.toBeNull()
  })

  it('keeps endpoint descriptions in English, like PE’s own docs, and marks them so @PE-39', async () => {
    renderAt('/api/platform')
    await heading()
    const summary = document.querySelector('#status [lang="en"]')
    expect(summary).toHaveTextContent(/The indexer's and the network's state/)
  })

  it('filters by ?q= and as you type, and clears a filter that matches nothing @PE-39', async () => {
    const user = userEvent.setup()
    renderAt('/api/platform?q=holders')
    await heading()
    expect(document.querySelectorAll('[data-endpoint]')).toHaveLength(1)
    expect(document.getElementById('token-holders')).not.toBeNull()
    expect(document.querySelector('[data-pe-count]')).toHaveTextContent(
      `1 of ${PLATFORM_ENDPOINTS.length} endpoints match.`,
    )
    const input = screen.getByLabelText('Filter by path, parameter or description')
    expect(input).toHaveValue('holders')
    await user.clear(input)
    await user.type(input, 'zzzz-nothing')
    await screen.findByText('No endpoint matches this filter.')
    await user.click(screen.getByRole('button', { name: 'Clear the filter' }))
    await waitFor(() =>
      expect(document.querySelectorAll('[data-endpoint]')).toHaveLength(PLATFORM_ENDPOINTS.length),
    )
    expect(input).toHaveValue('')
  })

  it('uses testnet’s base URL and ids on testnet @PE-39', async () => {
    renderAt('/api/platform?network=testnet')
    await heading()
    const token = document.getElementById('token')!
    expect(token.querySelector('[data-curl] code')).toHaveTextContent(
      `curl 'https://api.testnet.pe.dashhq.org/token/${PLATFORM_API_SAMPLES.testnet.token}'`,
    )
    expect(document.querySelector('[data-pe-base="testnet"]')).toHaveAttribute(
      'data-current',
      'true',
    )
    expect(document.querySelector('[data-pe-docs]')).toHaveAttribute(
      'href',
      'https://testnet.pe.dashhq.org/api',
    )
  })

  it('says a devnet has no Platform Explorer and offers nothing to call @PE-39', async () => {
    saveDevnet('ruby')
    renderAt('/api/platform?network=devnet-ruby')
    await heading()
    expect(document.querySelector('[data-pe-devnet]')).not.toBeNull()
    expect(document.querySelectorAll('[data-endpoint]')).toHaveLength(PLATFORM_ENDPOINTS.length)
    expect(document.querySelector('[data-curl]')).toBeNull()
    expect(document.querySelector('[data-open]')).toBeNull()
    expect(document.querySelector('[data-pe-needs]')).toBeNull()
  })

  it('says PE is a hosted service in Decentralized only mode, and still documents it @PE-39 @X-05', async () => {
    writeSourceMode('decentralized')
    renderAt('/api/platform')
    await heading()
    expect(document.querySelector('[data-api-hosted]')).not.toBeNull()
    expect(document.querySelector('[data-unavailable]')).toBeNull()
    expect(document.querySelectorAll('[data-endpoint]')).toHaveLength(PLATFORM_ENDPOINTS.length)
  })

  it('copies a link to one endpoint that keeps the filter @PE-39', async () => {
    const user = userEvent.setup()
    renderAt('/api/platform?q=search')
    await heading()
    const card = document.getElementById('search')!
    await user.click(within(card).getByRole('button', { name: /Copy link to GET \/search/ }))
    await waitFor(async () => {
      expect(await navigator.clipboard.readText()).toMatch(/\/api\/platform\?q=search#search$/)
    })
  })
})
