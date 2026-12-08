import { fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { renderInApp } from '@/features/entity/test-utils'
import { railEntries } from '@/features/search'
import { i18n } from '@/i18n'
import { useNavPrefs } from './nav-state'
import { Sidebar } from './Sidebar'

function Harness() {
  const [prefs, setPrefs] = useNavPrefs()
  return <Sidebar prefs={prefs} onPrefs={setPrefs} />
}

const nav = () => screen.getByRole('navigation', { name: 'Radar' })

afterEach(() => {
  localStorage.clear()
})

describe('Sidebar', () => {
  it('lists every page of the layers, so no page is more than one click away', async () => {
    await renderInApp(<Harness />)
    for (const section of ['core', 'network', 'platform'] as const) {
      for (const entry of railEntries(section)) {
        const links = within(nav()).getAllByRole('link', { name: i18n._(entry.title) })
        expect(links.some((a) => a.getAttribute('href')?.startsWith(entry.href ?? entry.to))).toBe(
          true,
        )
      }
    }
  })

  it('marks Home as the page you are on at the root', async () => {
    await renderInApp(<Harness />)
    expect(within(nav()).getByRole('link', { name: 'Home' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  it('folds Tools and You away until asked, and remembers what the reader opened', async () => {
    await renderInApp(<Harness />)
    const tools = within(nav()).getByRole('button', { name: 'Tools' })
    expect(tools).toHaveAttribute('aria-expanded', 'false')
    expect(within(nav()).queryByRole('link', { name: 'Query' })).toBeNull()

    fireEvent.click(tools)
    expect(tools).toHaveAttribute('aria-expanded', 'true')
    expect(within(nav()).getByRole('link', { name: 'Query' })).toHaveAttribute('href', '/query')
    expect(JSON.parse(localStorage.getItem('radar.nav') ?? '{}')).toMatchObject({ folded: ['you'] })
  })

  it('folds a layer the reader is not in', async () => {
    await renderInApp(<Harness />)
    const core = within(nav()).getByRole('button', { name: 'Core' })
    expect(within(nav()).getByRole('link', { name: 'Mempool' })).toBeInTheDocument()
    fireEvent.click(core)
    expect(core).toHaveAttribute('aria-expanded', 'false')
    expect(within(nav()).queryByRole('link', { name: 'Mempool' })).toBeNull()
  })
})
