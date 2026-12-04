import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { writeSourceMode } from '@/lib/source-mode'
import { renderAt } from '../identity/test-utils'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  writeSourceMode('all')
})

const rows = () => document.querySelectorAll('#identities-list tbody tr')

describe('Identity list @PE-14', () => {
  it('lists identities with type, balance and counts, each linking to its page @PE-14', async () => {
    renderAt('/identities')
    const table = await screen.findByRole('table', { name: /Identities/ })
    for (const head of [
      'Identity',
      'Type',
      'Balance',
      'Transitions',
      'Documents',
      'Contracts',
      'Created',
    ]) {
      expect(within(table).getByRole('columnheader', { name: head })).toBeInTheDocument()
    }
    await waitFor(() => {
      expect(rows().length).toBe(25)
    })
    expect(rows()[0]?.querySelector('a[href^="/identity/"]')).not.toBeNull()
  })

  it('places undated identities last under Created descending and labels phone transitions @PE-14', async () => {
    renderAt('/identities')
    await waitFor(() => {
      expect(rows().length).toBe(25)
    })
    const createdCells = Array.from(
      document.querySelectorAll('#identities-list tbody tr td:nth-child(7)'),
    ).map((c) => c.textContent?.trim() ?? '')
    const firstUndated = createdCells.indexOf('—')
    expect(firstUndated).toBeGreaterThan(0)
    // Every row before the first undated row has a timestamp; every row from firstUndated onward is undated.
    expect(createdCells.slice(0, firstUndated).every((text) => text !== '—')).toBe(true)
    expect(createdCells.slice(firstUndated).every((text) => text === '—')).toBe(true)

    const txCells = Array.from(
      document.querySelectorAll('#identities-list tbody tr td:nth-child(4)'),
    )
    expect(txCells.length).toBe(25)
    for (const cell of txCells) {
      const count = Number((cell.textContent ?? '').replace(/,/g, ''))
      expect(cell.getAttribute('data-u')).toBe(count === 1 ? 'transition' : 'transitions')
    }
  })

  it('opens More filters popover for Documents and Contracts @PE-14', async () => {
    const user = userEvent.setup()
    renderAt('/identities')
    await waitFor(() => {
      expect(rows().length).toBe(25)
    })
    const toggle = screen.getByRole('button', { name: /More filters/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('textbox', { name: 'Documents minimum' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Contracts minimum' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
  })

  it('shows a USD estimate on every balance @PE-37', async () => {
    renderAt('/identities')
    await waitFor(() => {
      expect(rows().length).toBe(25)
    })
    await waitFor(() => {
      expect(document.querySelectorAll('#identities-list tbody .rx-fiat').length).toBe(25)
    })
  })

  it('narrows to one type and names the filter @PE-14', async () => {
    const user = userEvent.setup()
    renderAt('/identities')
    await waitFor(() => {
      expect(rows().length).toBe(25)
    })
    await user.click(
      within(screen.getByRole('group', { name: 'Identity type' })).getByRole('button', {
        name: 'Masternode',
      }),
    )
    await waitFor(() => {
      const types = Array.from(
        document.querySelectorAll('#identities-list tbody tr td:nth-child(2)'),
      ).map((c) => c.textContent)
      expect(types.length).toBeGreaterThan(0)
      expect(new Set(types)).toEqual(new Set(['Masternode']))
    })
    expect(screen.getByText('Type: Masternode')).toBeInTheDocument()
  })

  it('scrolls, with no pages to choose, and loads the next page at the end of the list @PE-14', async () => {
    const user = userEvent.setup()
    localStorage.setItem('radar.list.identities', JSON.stringify({ mode: 'pages', limit: 10 }))
    renderAt('/identities')
    await waitFor(() => {
      expect(rows().length).toBe(25)
    })
    expect(screen.queryByRole('group', { name: 'List view' })).toBeNull()
    expect(screen.queryByRole('link', { name: /Next|Older/ })).toBeNull()
    await user.click(await screen.findByRole('button', { name: 'Show more' }))
    await waitFor(() => {
      expect(rows().length).toBe(50)
    })
  })

  it('is one notice and a search by ID or name in Decentralized only mode @PE-14', async () => {
    writeSourceMode('decentralized')
    renderAt('/identities')
    await screen.findByLabelText('Identity ID or name')
    expect(document.querySelectorAll('[data-unavailable="mode"]').length).toBe(1)
    expect(rows().length).toBe(0)
  })
})
