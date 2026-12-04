import type { Page } from '@playwright/test'
import { expectAccessible } from '../helpers/a11y'
import { horizontalOverflow, settled } from '../helpers/settled'
import { expect as baseExpect, test } from '../helpers/test'

const expect = baseExpect.configure({ timeout: 15_000 })

const DPNS = 'GWRSAVFMjXx8HpQFaNJMqBV7MBgMK4br5UESsB4S31Ec'
const LARGE_TESTNET = '5ofyNoMo8YriuoEFW4aTt1vkhyecurXso1Yyif324rfV'
const GROUP_TOKEN = '49PJEnNx7ReCitzkLdkDNr4s6RScGsnNexcdSZJ1ph5N'
const GROUP_MEMBER = '5DbLwAxGBzUzo81VewMUwn4b5P4bpv9FNFybi25XB5Bk'
const H1 = 'Create a data contract'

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
        ) as { documentSchemas: Record<string, unknown> })
      : null,
  }
}

test.describe('create a data contract', () => {
  test('the contract list leads to the page, and a template goes to Bridge @PE-16 @X-11', async ({
    page,
  }) => {
    await page.goto('/contracts')
    await page.locator('[data-create-contract]').first().click()
    await expect(page).toHaveURL(/\/contracts\/new$/)
    await expect(page.getByRole('heading', { level: 1, name: H1 })).toBeVisible()
    await settled(page)

    const notes = await handOff(page, '[data-open-bridge]')
    expect(notes).toMatchObject({ host: 'bridge.dashhq.org', mode: 'contract', network: 'mainnet' })
    expect(Object.keys(notes.contract!.documentSchemas)).toEqual(['note'])

    await page.locator('[data-template="registry"]').click()
    await expect(page).toHaveURL(/\?template=registry$/)
    await expect(page.locator('[data-template="registry"]')).toHaveAttribute('aria-current', 'page')
    const registry = await handOff(page, '[data-open-bridge]')
    expect(Object.keys(registry.contract!.documentSchemas)).toEqual(['entry'])
    await expect(page.locator('[data-open-bridge]')).toHaveAttribute('target', '_blank')
    await expectAccessible(page)
  })

  test('a contract’s schema starts a new contract on testnet @X-11', async ({ page }) => {
    await page.goto(`/contract/${DPNS}?tab=schema&network=testnet`)
    await page.locator('[data-use-template]').click()
    await expect(page).toHaveURL(new RegExp(`/contracts/new\\?from=${DPNS}&network=testnet$`))
    await settled(page)
    await expect(page.locator('[data-from]')).toContainText(DPNS)
    const draft = await handOff(page, '[data-open-bridge]')
    expect(draft.network).toBe('testnet')
    expect(Object.keys(draft.contract!.documentSchemas)).toEqual(['domain', 'preorder'])
  })

  test('a copied token contract answers to its new owner @X-11', async ({ page }) => {
    await page.goto(`/contracts/new?from=${GROUP_TOKEN}&network=testnet`)
    await expect(page.locator('[data-claimed]')).toBeVisible()
    await expect(page.locator('[data-claim-change="groups"]')).toBeVisible()
    await expect(page.locator('[data-section-nav="platform"] [aria-current="page"]')).toHaveText(
      'Contracts',
    )
    const draft = await handOff(page, '[data-open-bridge]')
    expect(draft.contract).not.toHaveProperty('groups')
    expect(JSON.stringify(draft.contract)).not.toContain(GROUP_MEMBER)
  })

  test('a contract too long for a link is copied instead', async ({ page }) => {
    await page.goto(`/contracts/new?from=${LARGE_TESTNET}&network=testnet`)
    await expect(page.locator('[data-too-long]')).toBeVisible()
    await expect(page.locator('[data-open-bridge]')).toHaveCount(0)
    await expect(page.locator('[data-copy-contract]')).toBeVisible()
    expect(await handOff(page, '[data-blank-bridge]')).toMatchObject({
      network: 'testnet',
      contract: null,
    })
  })

  test('fits a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/contracts/new?template=profile')
    await expect(page.getByRole('heading', { level: 1, name: H1 })).toBeVisible()
    await settled(page)
    expect(await horizontalOverflow(page)).toBe(0)
  })
})
