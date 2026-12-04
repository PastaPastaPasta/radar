import { createMemoryHistory } from '@tanstack/react-router'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { delay, http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it } from 'vitest'
import { App } from '@/app'
import { writeSourceMode } from '@/lib/source-mode'
import { server } from '@/test/server'

const DPNS = 'GWRSAVFMjXx8HpQFaNJMqBV7MBgMK4br5UESsB4S31Ec'
const DOC = 'FXyN2NZAdRFADgBQfb1XM1Qq7pWoEcgSWj1GaiQJqcrS'
const UNKNOWN = '5DbLwAxGBzUzo81VewMUwn4b5P4bpv9FNFybi25XB5Bk'

afterEach(() => {
  cleanup()
  writeSourceMode('all')
  localStorage.clear()
})

function open(url: string) {
  const history = createMemoryHistory({ initialEntries: [url] })
  render(<App history={history} />)
  return history
}

describe('Document by its ID alone', () => {
  it('finds the contract and type in Platform Explorer and replaces the address with the document page', async () => {
    const history = open(`/document/${DOC}?tab=meta`)
    await waitFor(() => {
      expect(history.location.pathname).toBe(`/document/${DPNS}/domain/${DOC}`)
    })
    expect(history.location.search).toBe('?tab=meta')
    expect(history.length).toBe(1)
    expect(await screen.findByRole('heading', { level: 1, name: 'domain' })).toBeInTheDocument()
  })

  it('keeps the network on testnet', async () => {
    const history = open(`/document/${DOC}?network=testnet`)
    await waitFor(() => {
      expect(history.location.pathname).toBe(`/document/${DPNS}/domain/${DOC}`)
    })
    expect(history.location.search).toBe('?network=testnet')
  })

  it('holds the document band and a placeholder while the lookup runs', async () => {
    server.use(
      http.get('https://api.pe.dashhq.org/search', async () => {
        await delay('infinite')
        return HttpResponse.json({})
      }),
    )
    open(`/document/${DOC}`)
    const lookup = await waitFor(() => {
      const el = document.querySelector('[data-document-lookup]')
      expect(el).not.toBeNull()
      return el!
    })
    expect(lookup.getAttribute('aria-busy')).toBe('true')
    expect(document.querySelector('[data-record="document"]')).not.toBeNull()
  })

  it('says Platform Explorer has no such document, with a way to search', async () => {
    const history = open(`/document/${UNKNOWN}`)
    expect(
      await screen.findByText('Platform Explorer has no document with this ID.'),
    ).toBeInTheDocument()
    expect(history.location.pathname).toBe(`/document/${UNKNOWN}`)
    expect(screen.getByRole('link', { name: /Search for this ID/ }).getAttribute('href')).toContain(
      `/search?q=${UNKNOWN}`,
    )
  })

  it('treats an ID that names something other than a document as not found', async () => {
    server.use(
      http.get('https://api.pe.dashhq.org/search', () =>
        HttpResponse.json({ identities: [{ identifier: DOC }] }),
      ),
    )
    open(`/document/${DOC}`)
    expect(
      await screen.findByText('Platform Explorer has no document with this ID.'),
    ).toBeInTheDocument()
  })

  it('shows the error with a retry when Platform Explorer fails', async () => {
    server.use(
      http.get('https://api.pe.dashhq.org/search', () =>
        HttpResponse.json({ message: 'down' }, { status: 500 }),
      ),
    )
    open(`/document/${DOC}`)
    expect(await screen.findByRole('button', { name: /retry|try again/i })).toBeInTheDocument()
  })

  it('says the contract and type are needed in Decentralized only mode, and asks nothing of Platform Explorer', async () => {
    writeSourceMode('decentralized')
    let asked = false
    server.use(
      http.get('https://api.pe.dashhq.org/search', () => {
        asked = true
        return HttpResponse.json({})
      }),
    )
    const history = open(`/document/${DOC}`)
    expect(
      await screen.findByText(/Opening a document needs its contract and type/),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Search for this ID/ })).toBeInTheDocument()
    expect(history.location.pathname).toBe(`/document/${DOC}`)
    expect(asked).toBe(false)
  })

  it('says Platform Explorer does not index devnets, and asks it nothing', async () => {
    localStorage.setItem(
      'radar.devnets',
      JSON.stringify([{ name: 'paloma', dapiAddresses: ['192.0.2.10:1443'] }]),
    )
    let asked = false
    server.use(
      http.get(/pe\.dashhq\.org\/search/, () => {
        asked = true
        return HttpResponse.json({})
      }),
    )
    open(`/document/${DOC}?network=devnet-paloma`)
    expect(await screen.findByText("Platform Explorer doesn't index devnets")).toBeInTheDocument()
    expect(asked).toBe(false)
  })

  it('rejects an address that is not a document ID', async () => {
    open('/document/not-an-id')
    expect(await screen.findByText('That isn’t a document address.')).toBeInTheDocument()
  })
})
