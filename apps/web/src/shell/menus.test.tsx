import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { FamilyMenu, NetworkMenu, ThemeMenu } from './menus'
import { renderInShell } from './test-utils'

afterEach(() => {
  delete document.documentElement.dataset.themePref
})

describe('NetworkMenu', () => {
  it('names the network the reader is on, and offers the others as links to the same page', async () => {
    await renderInShell(<NetworkMenu />, '/?network=testnet')
    const trigger = screen.getByRole('button', { name: 'Network: Testnet' })
    expect(trigger).toHaveAttribute('data-kind', 'test')

    await userEvent.click(trigger)
    const mainnet = await screen.findByRole('link', { name: 'Mainnet' })
    const testnet = screen.getByRole('link', { name: 'Testnet' })
    expect(
      new URL(mainnet.getAttribute('href') ?? '', location.href).searchParams.get('network'),
    ).toBe('mainnet')
    expect(testnet).toHaveAttribute('aria-current', 'true')
    expect(mainnet).not.toHaveAttribute('aria-current')
  })
  it('closes on the network the reader is already on, and goes nowhere', async () => {
    await renderInShell(<NetworkMenu />, '/?network=testnet')
    const trigger = screen.getByRole('button', { name: 'Network: Testnet' })
    await userEvent.click(trigger)
    const before = window.location.href
    await userEvent.click(screen.getByRole('link', { name: 'Testnet' }))
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(window.location.href).toBe(before)
  })
})

describe('ThemeMenu', () => {
  it('offers light, dark and the device setting, with the reader’s choice pressed', async () => {
    document.documentElement.dataset.themePref = 'dark'
    await renderInShell(<ThemeMenu />)
    await userEvent.click(screen.getByRole('button', { name: 'Theme' }))
    const options = within(screen.getByRole('group', { name: 'Theme' })).getAllByRole('button')
    expect(options.map((o) => o.textContent)).toEqual(['Light', 'Dark', 'Match device'])
    expect(options.map((o) => o.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false'])
  })

  it('closes on Escape and gives the focus back to its button', async () => {
    await renderInShell(<ThemeMenu />)
    const trigger = screen.getByRole('button', { name: 'Theme' })
    await userEvent.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    await userEvent.keyboard('{Escape}')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('group', { name: 'Theme' })).toBeNull()
    expect(trigger).toHaveFocus()
  })
})

describe('FamilyMenu', () => {
  it('links to the other dashhq tools, with the start-here tools on Testnet as the family menu has them', async () => {
    await renderInShell(<FamilyMenu />)
    await userEvent.click(screen.getByRole('button', { name: 'dashhq tools' }))
    const names = within(screen.getByRole('navigation', { name: 'dashhq tools' }))
      .getAllByRole('link')
      .map((i) => i.textContent)
    expect(names).toEqual([
      'Radar',
      'Governance',
      'Explorer',
      'Bridge',
      'Architecture',
      'DAPI console',
      'Faucet',
      'dashhq.org',
    ])
    expect(screen.getByRole('link', { name: 'Governance' })).toHaveAttribute(
      'href',
      'https://gov.dashhq.org',
    )
  })
})
