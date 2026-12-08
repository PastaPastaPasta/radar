import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { renderInApp } from '@/features/entity/test-utils'
import { FamilyMenu, NetworkMenu, ThemeMenu } from './menus'

afterEach(() => {
  delete document.documentElement.dataset.themePref
})

describe('NetworkMenu', () => {
  it('names the network the reader is on, and offers the others as links to the same page', async () => {
    await renderInApp(<NetworkMenu />, '/?network=testnet')
    const trigger = screen.getByRole('button', { name: 'Network: Testnet' })
    expect(trigger).toHaveAttribute('data-kind', 'test')

    await userEvent.click(trigger)
    const mainnet = await screen.findByRole('menuitem', { name: 'Mainnet' })
    const testnet = screen.getByRole('menuitem', { name: 'Testnet' })
    expect(new URL(mainnet.getAttribute('href') ?? '', location.href).searchParams.get('network')).toBe(
      'mainnet',
    )
    expect(testnet).toHaveAttribute('aria-current', 'true')
    expect(mainnet).not.toHaveAttribute('aria-current')
  })
})

describe('ThemeMenu', () => {
  it('offers light, dark and the device setting, with the reader’s choice checked', async () => {
    document.documentElement.dataset.themePref = 'dark'
    await renderInApp(<ThemeMenu />)
    await userEvent.click(screen.getByRole('button', { name: 'Theme' }))
    const options = await screen.findAllByRole('menuitemradio')
    expect(options.map((o) => o.textContent)).toEqual(['Light', 'Dark', 'Match device'])
    expect(screen.getByRole('menuitemradio', { name: 'Dark' })).toBeChecked()
  })
})

describe('FamilyMenu', () => {
  it('links to the other dashhq tools, with the start-here tools on Testnet as the family menu has them', async () => {
    await renderInApp(<FamilyMenu />)
    await userEvent.click(screen.getByRole('button', { name: 'dashhq tools' }))
    const names = (await screen.findAllByRole('menuitem')).map((i) => i.textContent)
    expect(names).toEqual([
      'Radar',
      'Governance',
      'Explorer',
      'Bridge',
      'Architecture',
      'DAPI console',
      'Faucet',
      'All Dash projects',
    ])
    expect(screen.getByRole('menuitem', { name: 'Governance' })).toHaveAttribute(
      'href',
      'https://gov.dashhq.org',
    )
  })
})
