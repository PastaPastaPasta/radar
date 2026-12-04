import type { Page } from '@playwright/test'
import { expectAccessible } from '../helpers/a11y'
import { horizontalOverflow, settled } from '../helpers/settled'
import { expect as baseExpect, test } from '../helpers/test'

const expect = baseExpect.configure({ timeout: 15_000 })

const MAINNET_TOKEN = 'AxAYWyXV6mrm8Sq7vc7wEM18wtL8a8rgj64SM3SDmzsB'
const TESTNET_TOKEN = '9YxdbQUjJmQsmVPen95HjAU3Esj7tVkWSY2EQWT84ZQP'
const H1 = 'Create a token'

interface Draft {
  documentSchemas: Record<string, unknown>
  tokens?: Record<string, { baseSupply: number; startAsPaused: boolean }>
}

/** What a Bridge link carries, decoded the way Bridge's `?contract=` deep link decodes it. */
async function handOff(page: Page, selector: string) {
  const href = await page.locator(selector).getAttribute('href')
  const url = new URL(href!)
  const param = url.searchParams.get('contract')
  return {
    host: url.host,
    mode: url.searchParams.get('mode'),
    network: url.searchParams.get('network'),
    contract: param
      ? (JSON.parse(
          Buffer.from(param.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('latin1'),
        ) as Draft)
      : null,
  }
}

test.describe('create a token', () => {
  test('the token list leads to the page, and a template goes to Bridge @PE-24 @X-11', async ({
    page,
  }) => {
    await page.goto('/tokens')
    await page.locator('[data-create-token]').first().click()
    await expect(page).toHaveURL(/\/tokens\/new$/)
    await expect(page.getByRole('heading', { level: 1, name: H1 })).toBeVisible()
    await settled(page)
    await expect(page.locator('[data-controls]')).toContainText('permanent')

    const fixed = await handOff(page, '[data-open-bridge]')
    expect(fixed).toMatchObject({ host: 'bridge.dashhq.org', mode: 'contract', network: 'mainnet' })
    expect(fixed.contract!.documentSchemas).toEqual({})
    expect(fixed.contract!.tokens!['0']!.startAsPaused).toBe(false)

    await page.locator('[data-template="paused"]').click()
    await expect(page).toHaveURL(/\?template=paused$/)
    await expect(page.locator('[data-template="paused"]')).toHaveAttribute('aria-current', 'page')
    const paused = await handOff(page, '[data-open-bridge]')
    expect(paused.contract!.tokens!['0']!.startAsPaused).toBe(true)
    await expectAccessible(page)
  })

  test('a token’s configuration starts a new token @X-11', async ({ page }) => {
    await page.goto(`/token/${MAINNET_TOKEN}?tab=definition`)
    await page.locator('[data-use-template]').click()
    await expect(page).toHaveURL(new RegExp(`/tokens/new\\?from=${MAINNET_TOKEN}$`))
    await settled(page)
    await expect(page.locator('[data-from]')).toContainText(MAINNET_TOKEN)
    await expect(page.locator('[data-section-nav="platform"] [aria-current="page"]')).toHaveText(
      'Tokens',
    )
    const draft = await handOff(page, '[data-open-bridge]')
    expect(draft.contract!.documentSchemas).toEqual({})
    expect(Object.keys(draft.contract!.tokens!)).toEqual(['0'])
  })

  test('a testnet token starts a new token on testnet', async ({ page }) => {
    await page.goto(`/tokens/new?from=${TESTNET_TOKEN}&network=testnet`)
    await expect(page.locator('[data-from]')).toContainText(TESTNET_TOKEN)
    expect((await handOff(page, '[data-open-bridge]')).network).toBe('testnet')
  })

  test('fits a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/tokens/new?template=perpetual')
    await expect(page.getByRole('heading', { level: 1, name: H1 })).toBeVisible()
    await settled(page)
    expect(await horizontalOverflow(page)).toBe(0)
  })
})
