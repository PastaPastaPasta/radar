import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import { expectAccessible } from '../helpers/a11y'
import { tabBarHeight } from '../helpers/contrast'
import { settled } from '../helpers/settled'
import { expect, test } from '../helpers/test'
import { sourceLineOf } from '../helpers/sources'
import { CLAIM, H1 } from '../routes/claims'

/** Loads the next part of a list: lists load as the reader nears their end, a few still have a button. */
async function loadMore(page: Page) {
  const button = page.getByRole('button', { name: 'Show more' })
  if (await button.isVisible()) {
    await button.click()
    return
  }
  const sentinel = page.locator('[data-sentinel="end"]').last()
  await sentinel.scrollIntoViewIfNeeded()
  await page.mouse.wheel(0, 120)
}

const HY_FIXTURES = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'apps/web/src/test/fixtures/http/hyphen/mainnet',
)
const recorded = <T>(name: string): T =>
  (JSON.parse(readFileSync(path.join(HY_FIXTURES, name), 'utf8')) as { body: T }).body

const ADDRESS = 'XnT33zjrFKjt3ymfyQZs2FPiKNer3WVj14'
const EMPTY_ADDRESS = 'XbKzysY6LYGbsGwNG8B7K1BRoA1ffLodAT'
const TESTNET_ADDRESS = 'yX6ZaQMNNaMvNEYrpuwYV7BnMJpZaMQpZa'
const PROPOSAL = '0f44c3013cb2703ba00b226457189374c8881f855ec1232b24251fe039d6159c'
const TESTNET_PROPOSAL = '01934d6d5c25ade531176a0283148b3d6aeaef2c0b6d599552e43c2199d2f8cd'

async function expectNoSideScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow, 'horizontal overflow in px').toBeLessThanOrEqual(1)
}

const BUSY = 'XtNfacxAyGM1qfmTifGgLL1Q7JxX7pGXck'
const MINED = '078f9796125159f699ccf18a3f2f627fb83ef35be4316030299ca7a93256ab93'

/**
 * Answers the Hyphen reads of an address the fixtures hold no recording for. `recent` rows appear in the newest
 * transactions from the second read of them on, as if they had just been mined.
 */
function stubAddress({
  address,
  utxos,
  recent,
}: {
  address: string
  utxos: object[]
  recent: { txHash: string; netValue: number }[]
}) {
  const real = window.fetch.bind(window)
  const json = (body: unknown) =>
    Promise.resolve(
      new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } }),
    )
  const row = (txHash: string, netValue: number) => ({
    txHash,
    blockHeight: 2570086,
    blockTime: '2026-11-11T12:00:00Z',
    txType: 'normal',
    valueOut: netValue,
    netValue,
    direction: 'in',
  })
  const old = row('cd'.repeat(32), 1000)
  let reads = 0
  window.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const path = new URL(url, location.href).pathname
    const base = `/x/hy/mainnet/address/${address}`
    if (path === base) {
      return json({
        asOfHeight: 2570085,
        address,
        balance: 1000,
        totalReceived: 5000,
        totalSent: 4000,
        txCount: 3,
        firstSeen: '2016-03-16T07:00:03Z',
        lastSeen: '2026-11-11T12:00:00Z',
      })
    }
    if (path === `${base}/utxos`) {
      return json({ asOfHeight: 2570085, totalCount: utxos.length, value: utxos })
    }
    if (path === `${base}/txs`) {
      const fresh = url.includes('limit=10') && reads++ > 0
      const rows = [...(fresh ? recent.map((r) => row(r.txHash, r.netValue)) : []), old]
      return json({ asOfHeight: 2570085, totalCount: rows.length, value: rows })
    }
    return real(input, init)
  }
}

const sourced = (page: Page) =>
  expect(page.locator('main [data-source="hyphen"]').first()).toBeVisible()

test.describe('address page', () => {
  test('summary, history, QR code and the live notice @IN-06 @HY-08', async ({ page }) => {
    await page.goto(`/address/${ADDRESS}`)
    await expect(page.getByRole('heading', { level: 1, name: 'Address' })).toBeVisible()
    await expect(page.getByText(ADDRESS).first()).toBeVisible()

    const summary = page.locator('[data-address-summary]')
    await expect(summary).toContainText('Balance')
    await expect(summary).toContainText('Total received')
    await expect(summary).toContainText('Total sent')
    await expect(summary).toContainText(/DASH/)

    await expect(page.getByRole('table', { name: /Transactions/ })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Show QR code' })).toHaveCount(0)
    await expect(page.getByRole('img', { name: /QR code of the address/ })).toBeVisible()
    await expect(page.locator('[data-live]')).toBeVisible()
    await sourced(page)
    await expectAccessible(page)
    await expectNoSideScroll(page)
  })

  test('tells the viewer when a new transaction arrives for the address, from DAPI @IN-06', async ({
    page,
  }) => {
    // The recorded transaction stream replays the tip block, where BUSY receives 078f9796…, then the mempool, where
    // f96fddff… pays BUSY 631,511 duffs and spends that output.
    await page.addInitScript(stubAddress, {
      address: BUSY,
      utxos: [{ txHash: MINED, vout: 0, value: 1000, height: 2570085, scriptPubKey: '76' }],
      recent: [],
    })
    await page.goto(`/address/${BUSY}`)
    const notice = page.locator('[data-new-transaction]')
    await expect(notice).toBeVisible({ timeout: 20_000 })
    await expect(notice).toContainText('Unconfirmed transaction')
    await expect(notice.locator('a[href*="f96fddff"]')).toBeVisible()
    await expect(page.locator('[data-arrived]')).toContainText(
      '1 transaction seen since you opened',
    )
    await expect(page.locator('[data-pending]')).toContainText('Unconfirmed')
    await expect(page.locator('[data-pending] a[href*="078f9796"]')).toHaveCount(0)
    await expectAccessible(page)
  })

  test('falls back to the address history when the DAPI feed is down @IN-06', async ({ page }) => {
    test.slow()
    const id = 'ab'.repeat(32)
    await page.addInitScript(stubAddress, {
      address: BUSY,
      utxos: [],
      recent: [{ txHash: id, netValue: 250000000 }],
    })
    await page.goto(`/address/${BUSY}`)
    const notice = page.locator('[data-new-transaction]')
    await expect(notice.locator('a[href*="f96fddff"]')).toBeVisible({ timeout: 20_000 })
    await page.evaluate(() =>
      (
        window as unknown as { __radarFixtures: { breakLiveConnection(): void } }
      ).__radarFixtures.breakLiveConnection(),
    )
    await expect(notice.locator(`a[href*="${id}"]`)).toBeVisible({ timeout: 60_000 })
    await expect(notice).toContainText('New transaction')
    await expect(page.locator('[data-arrived]')).toContainText(
      '2 transactions seen since you opened',
    )
    await expect(page.locator('[data-pending] a[href*="f96fddff"]')).toHaveCount(1)
    await expect(page.locator('[data-pending] a[href*="ababab"]')).toHaveCount(0)
  })

  test('keeps the live line, its cadence and the arrival notice readable at phone widths @IN-06', async ({
    page,
  }) => {
    test.slow()
    test.skip((page.viewportSize()?.width ?? 1000) > 640, 'phone layout only')
    await page.addInitScript(stubAddress, {
      address: BUSY,
      utxos: [],
      recent: [{ txHash: 'ab'.repeat(32), netValue: 250000000 }],
    })
    await page.goto(`/address/${BUSY}`)
    const notice = page.locator('[data-new-transaction]')
    await expect(notice.locator('a[href*="f96fddff"]')).toBeVisible({ timeout: 20_000 })
    await page.evaluate(() =>
      (
        window as unknown as { __radarFixtures: { breakLiveConnection(): void } }
      ).__radarFixtures.breakLiveConnection(),
    )
    await expect(notice.locator(`a[href*="${'ab'.repeat(32)}"]`)).toBeVisible({ timeout: 60_000 })
    const live = page.locator('main [data-live]')
    await expect(live.locator('[data-arrived]')).toBeVisible()
    for (const width of [320, 390, 430]) {
      await page.setViewportSize({ width, height: 800 })
      const word = live.locator('.rx-livedot')
      await expect(word).toContainText('Checking every 30 s')
      const wordBox = (await word.boundingBox())!
      expect(wordBox.height, `${width}: the cadence is one line`).toBeLessThan(24)
      const text = (await live.locator('p > span.min-w-0').boundingBox())!
      expect(text.height, `${width}: the status reads in at most two lines`).toBeLessThan(48)
      const arrived = (await live.locator('[data-arrived]').boundingBox())!
      expect(arrived.height, `${width}: the notice reads in at most two lines`).toBeLessThan(48)
      expect(arrived.width, `${width}: the notice is not squeezed into a column`).toBeGreaterThan(
        width * 0.6,
      )
      const head = (await live.locator('p').boundingBox())!
      expect(arrived.y, `${width}: the notice sits below the status`).toBeGreaterThanOrEqual(
        head.y + head.height - 1,
      )
      await expectNoSideScroll(page)
    }
  })

  test('pages the history by cursor and keeps what is already shown @IN-06', async ({ page }) => {
    await page.goto(`/address/${ADDRESS}`)
    const table = page.getByRole('table', { name: /Transactions/ })
    await expect(table).toBeVisible()
    const before = await table.getByRole('row').count()
    await loadMore(page)
    await expect.poll(async () => table.getByRole('row').count()).toBeGreaterThan(before)
  })

  test('an address with no activity is empty, not an error @IN-06', async ({ page }) => {
    await page.goto(`/address/${EMPTY_ADDRESS}`)
    await expect(
      page.getByText('No transactions seen for this address on this network.'),
    ).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test('says what is wrong with something that is not an address @IN-06', async ({ page }) => {
    await page.goto('/address/not-an-address')
    await expect(page.getByText('That isn’t a Dash address.')).toBeVisible()
  })

  test('works on testnet and offers testnet for a testnet address on mainnet @IN-16 @HY-19', async ({
    page,
  }) => {
    await page.goto(`/address/${TESTNET_ADDRESS}?network=testnet`)
    await expect(page.locator('[data-testnet-keyline="test"]')).toBeAttached()
    await expect(page.locator('[data-address-summary]')).toContainText(/tDASH/)
    await expect(page.locator('main [data-source="insight"]').first()).toBeVisible()

    await page.goto(`/address/${TESTNET_ADDRESS}`)
    await expect(page.getByText('This is a testnet address.')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Open it on testnet' })).toHaveAttribute(
      'href',
      /network=testnet/,
    )
  })

  test('reads a testnet address from Insight while Hyphen trails, with the Insight label @IN-16 @HY-19 @IN-06', async ({
    page,
  }) => {
    await page.goto(`/address/${TESTNET_ADDRESS}?network=testnet`)
    const summary = page.locator('[data-address-summary]')
    await expect(summary).toContainText(/tDASH/)
    await expect(summary).toContainText('Balance')
    await expect(page.locator('main [data-source="insight"]').first()).toBeVisible()
    await expect(page.locator('main [data-source="hyphen"]')).toHaveCount(0)
    await expect(page.getByText('Indexed by Insight').first()).toBeVisible()
    await expectNoSideScroll(page)
  })

  test('shows the Hyphen label for a mainnet address, whose index is current @IN-06', async ({
    page,
  }) => {
    await page.goto(`/address/${ADDRESS}`)
    await expect(page.locator('[data-address-summary]')).toContainText('Balance')
    await expect(page.locator('main [data-source="hyphen"]').first()).toBeVisible()
    await expect(page.locator('main [data-source="insight"]')).toHaveCount(0)
  })

  test('shows one notice on a stale analytics page and no per-section warning @IN-03 @HY-19', async ({
    page,
  }) => {
    const phone = (page.viewportSize()?.width ?? 1000) <= 640
    for (const path of ['/rich-list', '/charts', '/mempool']) {
      await page.goto(`${path}?network=testnet`)
      await expect(page.locator('[data-stale-index]')).toHaveCount(1, { timeout: 15_000 })
      const notice = page.locator('[data-stale-index]')
      if (phone) {
        await expect(notice.locator('[data-stale-elsewhere]')).toBeHidden()
        const box = (await notice.boundingBox())!
        expect(box.height, `${path}: the notice stays compact on a phone`).toBeLessThan(
          path === '/mempool' ? 120 : 100,
        )
      } else {
        await expect(notice.locator('[data-stale-elsewhere]')).toHaveText(
          /Blocks, transactions and addresses elsewhere in Radar are current\./,
        )
      }
      await expect(
        page.locator('[data-stale-index]').getByRole('link', { name: 'See the sources' }),
      ).toHaveAttribute('href', /\/status/)
      await expect(page.locator('.rx-card__lag')).toHaveCount(0)
    }
  })

  test('shows balances in the unit that was chosen @IN-12', async ({ page }) => {
    await page.goto('/settings')
    await page
      .getByRole('group', { name: 'Unit for amounts' })
      .getByRole('button', { name: 'duffs', exact: true })
      .click()
    await page.goto(`/address/${ADDRESS}`)
    await expect(page.locator('[data-address-summary]')).toContainText(/duffs/)
  })

  test('copies the address and says so @IN-14', async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'clipboard permissions are Chromium only')
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.goto(`/address/${ADDRESS}`)
    await page.getByRole('button', { name: 'Copy full value' }).first().click()
    await expect(page.getByText(/Copied/).first()).toBeVisible()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(ADDRESS)
  })
})

test.describe('mempool', () => {
  test('summary and a pageable list of pending transactions @HY-06', async ({ page }) => {
    await page.goto('/mempool')
    await expect(page.getByRole('heading', { level: 1, name: CLAIM.mempool })).toBeVisible()
    await expect(page.getByRole('table', { name: /Pending transactions/ })).toBeVisible()
    await sourced(page)
    await expectAccessible(page)
    await expectNoSideScroll(page)
  })

  test('fills the page from DAPI’s live feed while the testnet index trails the chain, and says so @HY-19', async ({
    page,
  }) => {
    await page.goto('/mempool?network=testnet')
    const view = page.locator('[data-mempool-view="seen"]')
    await expect(view).toBeVisible({ timeout: 15_000 })
    await expect(view).toContainText('It is not the whole mempool')
    const notice = page.locator('[data-stale-index]')
    await expect(notice).toHaveCount(1)
    await expect(notice).toContainText('live feed has delivered since you opened it')
    const pending = page.getByRole('table', {
      name: 'Pending transactions seen since you opened this page, newest first',
    })
    await expect(pending.locator('a[href^="/tx/"]').first()).toBeVisible()
    await expect(page.locator('[data-mempool-summary="seen"]')).toContainText(
      'Seen and still pending',
    )
    await expect(page.locator('.rx-page__src [data-source="dapi"]').first()).toBeVisible()
    await expect(page.locator('main [data-source="hyphen"]')).toHaveCount(0)
    await expect(page.getByText('Refreshes with each new block.')).toHaveCount(0)
    await expectNoSideScroll(page)
  })

  test('says it refreshes when the mainnet index is current @HY-19', async ({ page }) => {
    await page.goto('/mempool')
    await expect(page.getByText('Refreshes with each new block.')).toBeVisible()
    await expect(page.locator('[data-stale-index]')).toHaveCount(0)
  })

  test('works on testnet @IN-16 @HY-19', async ({ page }) => {
    await page.goto('/mempool?network=testnet')
    await expect(page.getByRole('heading', { level: 1, name: H1.mempool })).toBeVisible()
    await expect(page.locator('[data-testnet-keyline="test"]')).toBeAttached()
  })
})

/** The ranked addresses: a table on wider screens, a compact list on a phone. */
const rankedList = (page: Page) =>
  page
    .getByRole('table', { name: /Addresses ranked by balance/ })
    .or(page.getByRole('list', { name: 'Addresses ranked by balance' }))

test.describe('rich list', () => {
  test('ranks balances and charts how concentrated they are @HY-09', async ({ page }) => {
    await page.goto('/rich-list')
    await expect(page.getByRole('heading', { level: 1, name: 'Rich list' })).toBeVisible()
    const ranked = rankedList(page)
    await expect(ranked).toBeVisible()
    await expect(page.getByText('Supply concentration')).toBeVisible()
    const items = ranked.getByRole('row').or(ranked.getByRole('listitem'))
    const before = await items.count()
    await loadMore(page)
    await expect.poll(async () => items.count()).toBeGreaterThan(before)
    await sourced(page)
    await expectAccessible(page)
    await expectNoSideScroll(page)
  })

  test('audits the figures after they have rolled in, not while they are part-transparent @HY-09', async ({
    page,
  }) => {
    await page.goto('/rich-list')
    await expect(rankedList(page)).toBeVisible()
    await settled(page)
    await page.evaluate(() => {
      const slow = new CSSStyleSheet()
      slow.replaceSync(
        '.rx-tick.is-new { animation-duration: 2s; animation-timing-function: linear; }',
      )
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, slow]
    })
    await loadMore(page)
    await expect(page.locator('.rx-tick.is-new').first()).toBeVisible()
    await expectAccessible(page)
  })

  test('divides each share by the circulating supply the Charts page shows, and says so @HY-09', async ({
    page,
  }) => {
    await page.goto('/rich-list')
    await expect(rankedList(page)).toBeVisible()
    const notes = page.locator('[data-share-basis="circulating"]')
    const phone = (page.viewportSize()?.width ?? 1000) <= 640
    await expect(notes).toHaveCount(phone ? 1 : 2)
    if (phone) await notes.first().locator('summary').click()
    for (const note of await notes.all()) {
      await expect(note).toBeVisible()
      await expect(note).toContainText('Shares are of the circulating supply, 13.17 M DASH')
      await expect(note.locator('[data-source]')).toHaveCount(0)
    }
    const line = sourceLineOf(rankedList(page))
    await expect(line.locator('[data-source="hyphen"]')).toBeVisible()
    await expect(line.locator('[data-source]')).toHaveCount(1)
    const first = recorded<{ value: { balance: number }[] }>('balances--limit-25.json').value[0]!
    const share =
      first.balance /
      recorded<{ circulatingSupply: number }>('metrics__latest.json').circulatingSupply
    const firstRow = phone
      ? rankedList(page).getByRole('listitem').first()
      : rankedList(page).getByRole('row').nth(1)
    await expect(firstRow).toContainText(`${(share * 100).toFixed(2)}%`)
    await page.goto('/charts')
    await expect(page.locator('[data-charts-now]')).toContainText('13.17 M')
  })

  test('shows a concentration chart whose six bands can be read without the table on a phone @HY-09', async ({
    page,
  }) => {
    test.skip((page.viewportSize()?.width ?? 1000) > 640, 'phone layout only')
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto('/rich-list')
      const canvas = page.locator('#concentration .rx-chart__canvas')
      await expect(canvas.locator('canvas')).toBeVisible()
      const box = (await canvas.boundingBox())!
      expect(box.height, 'six rows need room to be labelled').toBeGreaterThanOrEqual(170)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
      await expectNoSideScroll(page)
    }
  })

  test('lists two-line rows on a phone with nothing behind a tap and the summary in reach @HY-09', async ({
    page,
  }) => {
    test.skip((page.viewportSize()?.width ?? 1000) > 640, 'phone layout only')
    await page.goto('/rich-list')
    const list = page.getByRole('list', { name: 'Addresses ranked by balance' })
    await expect(list.getByRole('listitem')).toHaveCount(25)
    await expect(page.getByRole('table', { name: /Addresses ranked by balance/ })).toHaveCount(0)
    const first = list.getByRole('listitem').first()
    const row = await first.boundingBox()
    expect(row!.height, 'a row is two lines').toBeLessThan(110)
    await expect(page.getByText('Tap a row')).toHaveCount(0)
    await expect(list.getByRole('button')).toHaveCount(0)
    for (const label of ['Received', 'Sent']) {
      await expect(first.getByText(label, { exact: false }).first()).toBeVisible()
    }
    await expect(first).toContainText(/\d[\d,]* tx/)
    await loadMore(page)
    await expect(list.getByRole('listitem')).toHaveCount(50)
    const before = await page.evaluate(() => window.scrollY)
    const back = page.getByRole('link', { name: 'Back to summary' })
    await expect(back).toBeVisible()
    // A real click scrolls the link, and the sentinel beside it, into view, which asks for an unrecorded third page.
    await back.dispatchEvent('click')
    await expect(page.getByText('Supply concentration')).toBeInViewport()
    expect(await page.evaluate(() => window.scrollY)).toBeLessThan(before)
    await expectNoSideScroll(page)
  })

  test('keeps every rich-list row inside the screen at 320, 360, 390 and 430 px with a 44 px address link @HY-09', async ({
    page,
  }, testInfo) => {
    test.skip(!testInfo.project.name.startsWith('phone'), 'phone only')
    for (const width of [320, 360, 390, 430]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto('/rich-list')
      const list = page.getByRole('list', { name: 'Addresses ranked by balance' })
      await expect(list.getByRole('listitem')).toHaveCount(25)
      await settled(page)
      for (const index of [0, 1, 24]) {
        const item = list.getByRole('listitem').nth(index)
        for (const part of [item.locator('.rx-rich-flow'), item.getByRole('link')]) {
          const box = (await part.boundingBox())!
          expect(box.x + box.width, `row ${index + 1} stays inside ${width}px`).toBeLessThanOrEqual(
            width,
          )
        }
        const link = (await item.getByRole('link').boundingBox())!
        expect(link.height, 'address link tap target').toBeGreaterThanOrEqual(44)
      }
      await expectNoSideScroll(page)
    }
  })

  test('keeps received, sent and transactions on every row, desktop @HY-09', async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) <= 640, 'tables are for wider screens')
    await page.goto('/rich-list')
    const first = page
      .getByRole('table', { name: /Addresses ranked by balance/ })
      .locator('tbody tr')
      .first()
    for (const label of ['Received', 'Sent', 'Transactions']) {
      await expect(first.locator(`td[data-l="${label}"]`)).toBeVisible()
    }
    await loadMore(page)
    const rows = page
      .getByRole('table', { name: /Addresses ranked by balance/ })
      .locator('tbody tr')
    await expect(rows).toHaveCount(50)
    await expect(rows.nth(40).locator('td[data-l="Sent"]')).toBeVisible()
  })

  test('works on testnet @IN-16 @HY-19', async ({ page }) => {
    await page.goto('/rich-list?network=testnet')
    await expect(rankedList(page)).toBeVisible()
  })
})

test.describe('charts', () => {
  test('hash rate and transactions with a range, each with a table beside it @HY-02', async ({
    page,
  }) => {
    await page.goto('/charts')
    await expect(page.getByRole('heading', { level: 1, name: 'Charts' })).toBeVisible()
    await expect(page.getByRole('table', { name: /Hash rate by block height/ })).toBeAttached()
    await expect(
      page.getByRole('table', { name: /Transactions processed by block height/ }),
    ).toBeAttached()

    const range = page.getByRole('group', { name: 'Range' })
    await range.getByRole('button', { name: '1 w' }).click()
    await expect(range.getByRole('button', { name: '1 w' })).toHaveAttribute('aria-pressed', 'true')
    await expect(page).toHaveURL(/range=1w/)
    await sourced(page)
    await expectAccessible(page)
    await expectNoSideScroll(page)
  })

  test('starts the first chart in the first phone screen, with the figures in two columns @HY-02', async ({
    page,
  }, testInfo) => {
    test.skip(!testInfo.project.name.startsWith('phone'), 'phone only')
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/charts')
    await expect(page.getByRole('heading', { level: 1, name: 'Charts' })).toBeVisible()
    await settled(page)
    const stats = page.locator('[data-charts-now] .rx-stat')
    await expect(stats).toHaveCount(6)
    const first = await stats.nth(0).boundingBox()
    const second = await stats.nth(1).boundingBox()
    expect(second!.y, 'the first two figures share a row').toBeCloseTo(first!.y, 0)
    expect(second!.x).toBeGreaterThan(first!.x + first!.width / 2)
    const barTop = 844 - (await tabBarHeight(page))
    const chart = await page.locator('[data-chart-hue]').first().boundingBox()
    expect(chart!.y, 'the first chart starts above the tab bar').toBeLessThanOrEqual(barTop - 24)
    await expectNoSideScroll(page)
  })

  test('draws every metric in the layer colour, legible on the page ground @HY-02', async ({
    page,
  }) => {
    await page.goto('/charts')
    const hues = page.locator('[data-chart-hue]')
    await expect(hues).toHaveCount(6)
    const colours = await hues.evaluateAll((els) => {
      const parse = (c: string): [number, number, number] => {
        const m = c.match(/[\d.]+/g)!.map(Number)
        return [m[0]!, m[1]!, m[2]!]
      }
      const lum = ([r, g, b]: [number, number, number]) => {
        const f = (v: number) => {
          const s = v / 255
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
        }
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
      }
      const ground = parse(getComputedStyle(document.body).backgroundColor)
      return els.map((el) => {
        const probe = document.createElement('i')
        probe.style.color = getComputedStyle(el).getPropertyValue('--rx-l')
        el.appendChild(probe)
        const line = parse(getComputedStyle(probe).color)
        probe.remove()
        const [hi, lo] = [lum(line), lum(ground)].sort((a, b) => b - a) as [number, number]
        return { line: line.join(','), contrast: (hi + 0.05) / (lo + 0.05) }
      })
    })
    expect(new Set(colours.map((c) => c.line)).size, 'one colour for all six').toBe(1)
    for (const c of colours) expect(c.contrast, c.line).toBeGreaterThanOrEqual(3)
  })

  test('works on testnet @IN-16 @HY-19', async ({ page }) => {
    await page.goto('/charts?network=testnet')
    await expect(page.getByRole('table', { name: /Hash rate by block height/ })).toBeAttached()
  })

  test('network internals: chain state, mempool pressure, versions and peers @HY-12', async ({
    page,
  }) => {
    await page.goto('/status')
    await page.getByRole('link', { name: /^Network internals: peers/ }).click()
    await expect(page).toHaveURL(/\/internals$/)
    await expect(page.locator('[data-internals-chain]')).toContainText('Chain size')
    if ((page.viewportSize()?.width ?? 1000) <= 640) {
      await settled(page)
      const height = page.viewportSize()!.height
      const barTop = height - (await tabBarHeight(page))
      const chain = await page.locator('[data-internals-chain]').boundingBox()
      expect(chain!.height, 'the chain figures stay compact on a phone').toBeLessThan(260)
      const mempool = await page.locator('#mempool-pressure').boundingBox()
      expect(mempool!.y, 'the next card starts in the first screen').toBeLessThan(barTop - 60)
    }
    await expect(page.getByRole('heading', { name: /^Mempool pressure/ })).toBeVisible()
    await expect(page.getByRole('heading', { name: /^Transaction velocity/ })).toBeVisible()
    await expect(page.locator('[data-internals-versions]')).toBeVisible()
    await expect(
      page.getByRole('table', { name: /Peers of the node Hyphen indexes from/ }),
    ).toBeVisible()
    await sourced(page)
    await expectAccessible(page)
    await expectNoSideScroll(page)
  })
})

test.describe('governance', () => {
  test('lists proposals, expands one, and links out to vote @HY-13', async ({ page }) => {
    await page.goto('/governance')
    await expect(page.getByRole('heading', { level: 1, name: CLAIM.governance })).toBeVisible()
    const row = page.getByRole('button', { name: 'DashDaoGrowthEngine' })
    await row.click()
    await expect(row).toHaveAttribute('aria-expanded', 'true')
    const vote = page
      .locator('[data-proposal-details]')
      .getByRole('link', { name: /Vote in Governance/ })
    await expect(vote).toHaveAttribute('href', `https://gov.dashhq.org/p/h/${PROPOSAL}`)
    await expect(vote).toHaveAttribute('rel', 'noopener noreferrer')
    await sourced(page)
    await page.evaluate(() => window.scrollTo(0, 0))
    await expectAccessible(page)
    await expectNoSideScroll(page)
  })

  test('shows the governance cycle: next superblock, countdown, voting deadline, budget and the last superblocks @HY-13', async ({
    page,
  }) => {
    await page.goto('/governance')
    const cycle = page.locator('#cycle')
    await expect(cycle.locator('[data-next-superblock]')).toContainText('#2,575,480', {
      timeout: 15_000,
    })
    await expect(cycle.locator('[data-superblock-eta] [data-countdown]')).toHaveText(
      /\d+ (d|h|min) /,
    )
    await expect(cycle.locator('[data-voting-deadline]')).toHaveAttribute(
      'data-voting-deadline',
      '2573818',
    )
    await expect(cycle.locator('[data-cycle-budget]')).toContainText('6,828.26')
    const rows = cycle.locator('[data-past-superblocks] tr[data-superblock]')
    await expect(rows).toHaveCount(3)
    await expect(rows.first().locator('[data-paid]')).toContainText('5,393')
    await expect(rows.nth(1).locator('[data-paid]')).toContainText('6,810')
    await expect(cycle.locator('[data-cycle-use] [data-cycle-left]')).toBeVisible()
    await settled(page)
    await expectAccessible(page)
    await expectNoSideScroll(page)
  })

  test('shows a chevron on each proposal name that turns when it opens, with a hover and focus style @HY-13', async ({
    page,
  }) => {
    await page.goto('/governance')
    const name = page.locator('tbody[data-proposal] .rx-propname').first()
    const chevron = name.locator('.rx-propname__chevron')
    await expect(chevron).toBeVisible()
    await settled(page)
    const turn = () => chevron.evaluate((el) => getComputedStyle(el).transform)
    const closed = await turn()
    await name.click()
    await expect(name).toHaveAttribute('aria-expanded', 'true')
    await expect.poll(turn).not.toBe(closed)
    await page.mouse.move(0, 0)
    const rest = await name.evaluate((el) => getComputedStyle(el).color)
    await name.focus()
    await page.keyboard.press('Tab')
    await name.focus()
    expect(
      await name.evaluate((el) => getComputedStyle(el).color),
      'focus colours the name',
    ).not.toBe(rest)
  })

  test('shows each proposal’s end date and time on a desktop @HY-13', async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) <= 640, 'the phone vote line keeps the date')
    await page.goto('/governance')
    const first = page.locator('tbody[data-proposal] td.rx-propends time').first()
    await expect(first).toHaveText(/\d{2}:\d{2}/)
  })

  test('leads each row with the proposal name and colours its leading edge by status @HY-13', async ({
    page,
  }) => {
    await page.goto('/governance')
    const rows = page.locator('tbody[data-proposal]')
    await expect(rows.first()).toBeVisible()
    const name = rows.first().locator('.rx-propname')
    const hash = rows.first().locator('[data-proposal-hash]')
    if ((page.viewportSize()?.width ?? 1000) > 640) {
      await expect(hash).toBeVisible()
      const nameLook = await name.evaluate((el) => {
        const css = getComputedStyle(el)
        return { weight: Number(css.fontWeight), size: parseFloat(css.fontSize) }
      })
      const hashLook = await hash.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
      expect(nameLook.weight).toBeGreaterThanOrEqual(500)
      expect(hashLook).toBeLessThan(nameLook.size)
    }
    const edges = await rows.evaluateAll((all) =>
      all.map((el) => ({
        status: el.getAttribute('data-status'),
        edge: getComputedStyle(el.querySelector('.rx-propcell')!, '::before').backgroundColor,
      })),
    )
    expect(edges.length).toBeGreaterThan(5)
    const byStatus = new Map(edges.map((e) => [e.status, e.edge]))
    expect(byStatus.size, 'more than one status is on the page').toBeGreaterThan(1)
    expect(new Set(byStatus.values()).size, 'each status has its own edge').toBe(byStatus.size)
    for (const [status, edge] of byStatus)
      expect(edge, status ?? undefined).not.toBe('rgba(0, 0, 0, 0)')
    await expect(page.getByRole('group', { name: 'Filter proposals by status' })).toBeVisible()
    if ((page.viewportSize()?.width ?? 1000) > 640) {
      await expect(page.getByRole('columnheader', { name: 'Votes', exact: true })).toBeVisible()
    }
  })

  test('measures proposals against Dash Core’s threshold: a tenth of the weighted masternode votes @HY-13', async ({
    page,
  }) => {
    await page.goto('/governance')
    const note = page.locator('#proposals [data-funding-threshold]')
    // The note says the figure isn't known yet until DAPI's masternode list answers.
    await expect(note).toHaveAttribute('data-funding-threshold', /^\d+$/)
    const text = await note.innerText()
    const [votes, weighted, regular, evonodes] = [...text.matchAll(/(\d[\d,]*)/g)].map((m) =>
      Number(m[1]!.replace(/,/g, '')),
    )
    expect(weighted, 'an evonode counts four times').toBe(regular! + 4 * evonodes!)
    expect(votes, 'a tenth of the weighted count, rounded down').toBe(Math.floor(weighted! / 10))
    await expect(note).toHaveAttribute('data-funding-threshold', String(votes))
    // Every proposal is measured against it, not Hyphen's unweighted figure.
    const shown = await page.locator('tbody[data-proposal] td.rx-votes--last').allInnerTexts()
    expect(shown.length).toBeGreaterThan(5)
    for (const cell of shown) expect(cell).toContain(`/ ${votes!.toLocaleString('en-US')}`)
    const passing = await page
      .locator(
        'tbody[data-proposal][data-status="passing"], tbody[data-proposal][data-status="funded"]',
      )
      .count()
    const nets = await page
      .locator(
        'tbody[data-proposal]:not([data-status="ended"]):not([data-status="invalid"]) td.rx-votes--last',
      )
      .allInnerTexts()
    expect(passing).toBe(
      nets.filter((n) => Number(n.split('/')[0]!.replace(/[^\d-]/g, '')) >= votes!).length,
    )
  })

  test('the proposal page has the votes and the vote history @HY-13', async ({ page }) => {
    await page.goto(`/governance/${PROPOSAL}`)
    await expect(page.getByRole('heading', { level: 1, name: 'Proposal' })).toBeVisible()
    await expect(page.locator('[data-votes]')).toBeVisible()
    await expect(
      page.getByRole('table', { name: /Masternode votes on this proposal/ }),
    ).toBeVisible()
    await expect(page.getByRole('link', { name: /Vote in Governance/ })).toHaveAttribute(
      'href',
      `https://gov.dashhq.org/p/h/${PROPOSAL}`,
    )
    await expectAccessible(page)
    await expectNoSideScroll(page)
  })

  test('reads testnet proposals from Insight while Hyphen trails @IN-16 @HY-19 @IN-03', async ({
    page,
  }) => {
    await page.goto('/governance?network=testnet')
    await expect(page.getByRole('button', { name: 'test', exact: true })).toBeVisible()
    await expect(page.locator('main [data-source="insight"]').first()).toBeVisible()
    await expect(page.locator('[data-stale-index]')).toHaveCount(0)
  })

  test('testnet proposals link to the testnet Governance @IN-16 @HY-19', async ({ page }) => {
    await page.goto(`/governance/${TESTNET_PROPOSAL}?network=testnet`)
    await expect(page.getByRole('link', { name: /Vote in Governance/ })).toHaveAttribute(
      'href',
      /network=testnet/,
    )
  })

  test('says when no proposal has the hash @HY-13', async ({ page }) => {
    await page.goto(`/governance/${'0'.repeat(64)}`)
    await expect(page.getByText('No proposal with this hash on this network.')).toBeVisible()
  })
})

test.describe('phone layout', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) > 600, 'phone layout only')

  for (const path of [
    `/address/${ADDRESS}`,
    '/mempool',
    '/rich-list',
    '/charts',
    '/internals',
    '/governance',
    `/governance/${PROPOSAL}`,
  ]) {
    test(`${path} fits the screen and its tables scroll inside themselves @HY-18`, async ({
      page,
    }) => {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await page.waitForLoadState('networkidle')
      await expectNoSideScroll(page)
    })
  }
})

test.describe('search suggestions from Hyphen', () => {
  test('an address in the search box gets a hit that says its balance and transactions @HY-14', async ({
    page,
  }) => {
    await page.goto(`/search?q=${ADDRESS}`)
    const hit = page.getByRole('link', { name: new RegExp(`${ADDRESS}.*189 transactions`) })
    await expect(hit).toBeVisible()
  })

  test('a name is looked up in Hyphen too @HY-14', async ({ page }) => {
    await page.goto('/search?q=DashDaoGrowthEngine')
    await expect(page.getByRole('link', { name: /DashDaoGrowthEngine/ }).first()).toBeVisible()
  })
})
