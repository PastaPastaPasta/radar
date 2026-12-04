import { expectAccessible } from '../helpers/a11y'
import { horizontalOverflow } from '../helpers/settled'
import { expect, test } from '../helpers/test'

const MAIN = 'https://api.pe.dashhq.org'
const TEST = 'https://api.testnet.pe.dashhq.org'

test.describe('The Platform API page', () => {
  test('lists the endpoints by resource with a curl command and an Open link for this network @PE-39', async ({
    page,
  }) => {
    await page.goto('/api/platform')
    await expect(page.getByRole('heading', { level: 1, name: 'Platform API' })).toBeVisible()
    await expect(page.locator('[data-pe-group]')).toHaveCount(12)
    await expect.poll(() => page.locator('[data-endpoint]').count()).toBeGreaterThan(70)
    const blocks = page.locator('article#blocks')
    await expect(blocks).toContainText('GET /blocks')
    await expect(blocks.locator('[data-curl] code')).toHaveText(
      `curl '${MAIN}/blocks?limit=10&order=desc'`,
    )
    await expect(blocks.locator('[data-open]')).toHaveAttribute(
      'href',
      `${MAIN}/blocks?limit=10&order=desc`,
    )
    await expect(page.locator('article#validators [data-pe-issue]')).toContainText('#915')
    await expect(page.locator('[data-pe-base="mainnet"]')).toHaveAttribute('data-current', 'true')
    await expect(page.locator('#sdk').getByRole('link', { name: 'SDK reference' })).toBeVisible()
    expect(await horizontalOverflow(page), 'sideways overflow').toBeLessThanOrEqual(0)
    await expectAccessible(page)
  })

  test('is one tab of APIs, next to the Radar API @PE-39 @RA-90', async ({ page }) => {
    await page.goto('/api')
    const tabs = page.getByRole('navigation', { name: 'Sections' })
    await tabs.getByRole('link', { name: 'Platform API' }).click()
    await expect(page).toHaveURL(/\/api\/platform$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Platform API' })).toBeVisible()
    await expect(tabs.getByRole('link', { name: 'Platform API' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  test('filters by ?q= and opens an endpoint by its anchor @PE-39', async ({ page }) => {
    await page.goto('/api/platform?q=token#token-holders')
    await expect(page.locator('article#token-holders')).toBeInViewport()
    await expect(page.getByLabel('Filter by path, parameter or description')).toHaveValue('token')
    await expect(page.locator('[data-pe-loading]')).toHaveCount(0)
    const count = await page.locator('[data-endpoint]').count()
    expect(count).toBeGreaterThan(3)
    expect(count).toBeLessThan(20)
    await page.getByLabel('Filter by path, parameter or description').fill('voter_identity')
    await expect(page).toHaveURL(/q=voter_identity/)
    await expect(page.locator('[data-endpoint]')).toHaveCount(1)
    await expect(page.locator('article#masternode-votes')).toBeVisible()
  })

  test('uses testnet’s API and ids on testnet @PE-39', async ({ page }) => {
    await page.goto('/api/platform?network=testnet')
    await expect(page.locator('[data-pe-base="testnet"]')).toHaveAttribute('data-current', 'true')
    await expect(page.locator('article#status [data-curl] code')).toHaveText(
      `curl '${TEST}/status'`,
    )
    await expect(page.locator('[data-pe-docs]')).toHaveAttribute(
      'href',
      'https://testnet.pe.dashhq.org/api',
    )
  })

  test('copies a link to one endpoint @PE-39', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.goto('/api/platform')
    await page
      .locator('article#identity')
      .getByRole('button', { name: /Copy link to GET \/identity\/:identifier$/ })
      .click()
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toMatch(/\/api\/platform#identity$/)
  })

  test('still documents the API in Decentralized only mode @PE-39 @X-05', async ({ page }) => {
    await page.goto('/api/platform?sources=decentralized')
    await expect(page.locator('[data-api-hosted]')).toBeVisible()
    await expect(page.locator('[data-unavailable="mode"]')).toHaveCount(0)
    await expect.poll(() => page.locator('[data-endpoint]').count()).toBeGreaterThan(70)
  })
})
