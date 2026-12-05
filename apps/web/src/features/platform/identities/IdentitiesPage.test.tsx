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
const colCells = (headerName: string) => {
  const headers = Array.from(document.querySelectorAll('#identities-list thead th'))
  const idx = headers.findIndex((th) => th.textContent?.trim().startsWith(headerName))
  expect(idx).toBeGreaterThanOrEqual(0)
  return Array.from(document.querySelectorAll(`#identities-list tbody tr td:nth-child(${idx + 1})`))
}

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

  it('places undated identities last across pages 1 and 2 under Created descending and labels phone transitions @PE-14', async () => {
    const user = userEvent.setup()
    renderAt('/identities')
    await waitFor(() => {
      expect(rows().length).toBe(25)
    })
    const assertDatedBeforeUndated = (cells: Element[]) => {
      const texts = cells.map((c) => c.textContent?.trim() ?? '')
      const firstUndated = texts.indexOf('—')
      expect(firstUndated).toBeGreaterThan(0)
      expect(texts.slice(0, firstUndated).every((text) => text !== '—')).toBe(true)
      expect(texts.slice(firstUndated).every((text) => text === '—')).toBe(true)
    }

    assertDatedBeforeUndated(colCells('Created'))

    const txCells = colCells('Transitions')
    expect(txCells.length).toBe(25)
    for (const cell of txCells) {
      const count = Number((cell.textContent ?? '').replace(/,/g, ''))
      expect(cell.getAttribute('data-u')).toBe(count === 1 ? 'transition' : 'transitions')
    }

    // Loading page 2 keeps every dated row across both pages strictly ahead of every undated (`—`) row.
    await user.click(await screen.findByRole('button', { name: 'Show more' }))
    await waitFor(() => {
      expect(rows().length).toBe(50)
    })
    assertDatedBeforeUndated(colCells('Created'))
  })

  it('re-anchors and preserves dated-before-undated order when prepending page 1 from ?page=2 @PE-14', async () => {
    const user = userEvent.setup()
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const id = this.dataset.rowId
      if (id) {
        const all = Array.from(rows())
        const index = all.indexOf(this)
        if (index >= 0) {
          const top = 100 + index * 44
          return {
            top,
            bottom: top + 44,
            left: 0,
            right: 800,
            width: 800,
            height: 44,
            x: 0,
            y: top,
            toJSON: () => ({}),
          }
        }
      }
      return {
        top: 0,
        bottom: 0,
        left: 0,
        right: 0,
        width: 0,
        height: 0,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }
    })
    renderAt('/identities?page=2')
    await waitFor(() => {
      expect(rows().length).toBe(25)
    })
    // Record the first visible dated row of page 2 as the scroll anchor.
    window.dispatchEvent(new Event('scroll'))
    await new Promise((resolve) => requestAnimationFrame(resolve))
    expect(document.documentElement.style.overflowAnchor).toBe('none')

    await user.click(await screen.findByRole('button', { name: 'Show earlier rows' }))
    await waitFor(() => {
      expect(rows().length).toBe(50)
    })
    const texts = colCells('Created').map((c) => c.textContent?.trim() ?? '')
    const firstUndated = texts.indexOf('—')
    expect(firstUndated).toBeGreaterThan(0)
    expect(texts.slice(0, firstUndated).every((text) => text !== '—')).toBe(true)
    expect(texts.slice(firstUndated).every((text) => text === '—')).toBe(true)
    // Prepending page 1's dated rows above page 2's anchored row must trigger scroll compensation.
    expect(scrollBy.mock.calls.some(([dx, dy]) => dx === 0 && Number(dy) > 0)).toBe(true)
  })

  it('opens More filters popover for Documents and Contracts and closes on Escape @PE-14', async () => {
    const user = userEvent.setup()
    renderAt('/identities')
    await waitFor(() => {
      expect(rows().length).toBe(25)
    })
    const toggle = screen.getByRole('button', { name: /More filters/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    const docsMin = screen.getByRole('textbox', { name: 'Documents minimum' })
    expect(docsMin).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Contracts minimum' })).toBeInTheDocument()
    docsMin.focus()
    await user.keyboard('{Escape}')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveFocus()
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
