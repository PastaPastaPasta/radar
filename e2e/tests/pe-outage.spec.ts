import type { Page } from '@playwright/test'
import { expect as baseExpect, test } from '../helpers/test'

const expect = baseExpect.configure({ timeout: 20_000 })

const NOTICE = '[data-source-notice] .rx-notice__box'
/** A card whose failure is the one quiet line, in the room its loading rows held. */
const FAILED = '.rx-card__failed'

/**
 * Platform Explorer stops answering from the page's side until `__peDown` is cleared: its reads fail at the network,
 * and the edge's batch endpoint is answered as absent, so each of them goes out, and fails, on its own.
 */
async function cutPlatformExplorer(page: Page) {
  await page.addInitScript(() => {
    const state = window as unknown as { __peDown: boolean }
    state.__peDown = true
    const send = window.fetch.bind(window)
    window.fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (new URL(url, location.href).pathname === '/x/batch') {
        return Promise.resolve(new Response('', { status: 404 }))
      }
      if (state.__peDown && /^https:\/\/api\.(testnet\.)?pe\.dashhq\.org\//.test(url)) {
        return Promise.reject(new TypeError('Failed to fetch'))
      }
      return send(input, init)
    }
  })
}

test.describe('Platform Explorer not answering @X-09', () => {
  // Panels that cannot read Platform Explorer try what else they have, which nobody recorded.
  test.use({ allowFixtureMisses: true })

  test('one notice names the source, and each panel keeps to one quiet line @X-09', async ({
    page,
  }) => {
    await page.addInitScript(() => sessionStorage.setItem('radar.fixture.down', '["pe"]'))
    await page.goto('/platform')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const notice = page.locator(NOTICE)
    await expect(notice).toHaveCount(1)
    await expect(notice).toBeVisible()
    await expect(notice).toContainText('Platform Explorer')
    await expect(notice).toContainText('Some panels are waiting for it.')
    await expect(notice.getByRole('button', { name: 'Retry' })).toBeVisible()
    await expect(page.locator('[data-source-notice]')).toHaveAttribute('aria-live', 'polite')

    await expect.poll(() => page.locator(FAILED).count()).toBeGreaterThan(1)
    // No panel repeats it as a block or as a banner, and none is announced on its own.
    await expect(page.locator('.rx-empty--error[data-source="pe"]')).toHaveCount(0)
    await expect(page.locator('.rx-card > .rx-empty--error')).toHaveCount(0)
    await expect(page.locator('.rx-down__msg')).toHaveCount(0)
    await expect(page.locator(`${FAILED} [role="alert"]`)).toHaveCount(0)
    await expect(page.locator(`${FAILED} .rx-errrow`).first()).toContainText(
      "Platform Explorer isn't answering",
    )
    await expect(page.getByText('This page couldn’t be shown')).toHaveCount(0)
  })

  test('the notice floats clear of the bar and of a phone’s tabs, and moves nothing @X-09', async ({
    page,
  }) => {
    await page.addInitScript(() => sessionStorage.setItem('radar.fixture.down', '["pe"]'))
    await page.goto('/platform')
    const notice = page.locator(NOTICE)
    await expect(notice).toBeVisible()
    await expect.poll(() => page.locator(FAILED).count()).toBeGreaterThan(1)
    expect(
      await page.locator('[data-source-notice]').evaluate((el) => getComputedStyle(el).position),
    ).toBe('fixed')
    const box = (await notice.boundingBox())!
    const view = page.viewportSize()!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(view.width)
    const bar = (await page.locator('.rx-topbar').boundingBox())!
    expect(box.y).toBeGreaterThanOrEqual(bar.y + bar.height)
    const tabs = page.locator('[data-phone-tabs]')
    if (await tabs.isVisible()) {
      const tabsBox = (await tabs.boundingBox())!
      expect(box.y + box.height).toBeLessThanOrEqual(tabsBox.y)
    } else {
      expect(box.y + box.height).toBeLessThanOrEqual(view.height)
    }

    // Putting the notice away leaves every panel where and as it was.
    const first = page.locator(FAILED).first()
    const before = (await first.boundingBox())!
    const height = await page.evaluate(() => document.documentElement.scrollHeight)
    await notice.getByRole('button', { name: 'Dismiss' }).click()
    await expect(notice).toHaveCount(0)
    expect(await first.boundingBox()).toEqual(before)
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(height)
    await expect(page.locator('.rx-card > .rx-empty--error')).toHaveCount(0)
  })

  test('Retry reads the failed panels again, and the notice goes when they have their answers @X-09', async ({
    page,
  }) => {
    await cutPlatformExplorer(page)
    await page.goto('/platform')
    const notice = page.locator(NOTICE)
    await expect(notice).toBeVisible()
    await expect.poll(() => page.locator(FAILED).count()).toBeGreaterThan(1)
    await page.evaluate(() => {
      ;(window as unknown as { __peDown: boolean }).__peDown = false
    })
    await notice.getByRole('button', { name: 'Retry' }).click()
    await expect(notice).toHaveCount(0)
    await expect(page.locator(FAILED)).toHaveCount(0)
    await expect(page.locator('.rx-card > .rx-empty--error')).toHaveCount(0)
    await expect(page.locator('[data-source="pe"]').first()).toBeVisible()
  })

  test('the panels come back by themselves when Platform Explorer answers again @X-09', async ({
    page,
  }) => {
    await cutPlatformExplorer(page)
    await page.goto('/platform')
    const notice = page.locator(NOTICE)
    await expect(notice).toBeVisible()
    await expect.poll(() => page.locator(FAILED).count()).toBeGreaterThan(1)
    await page.evaluate(() => {
      ;(window as unknown as { __peDown: boolean }).__peDown = false
    })
    // Nothing is clicked: one failed read is tried again within 30 s (sooner where a panel polls), and its answer
    // brings back the rest.
    await expect(notice).toHaveCount(0, { timeout: 60_000 })
    await expect(page.locator(FAILED)).toHaveCount(0)
    await expect(page.locator('[data-source="pe"]').first()).toBeVisible()
  })
})
