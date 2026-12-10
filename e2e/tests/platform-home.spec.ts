import type { Page } from '@playwright/test'
import { expectAccessible } from '../helpers/a11y'
import { pinClockToCharts, pinClockToFixtures, pinClockToPolls } from '../helpers/clock'
import { horizontalOverflow, settled } from '../helpers/settled'
import { expectReports, expectShown, expectTucked, ownMarkOf } from '../helpers/sources'
import { expect, test } from '../helpers/test'
import { CLAIM, H1 } from '../routes/claims'

const card = (page: Page, id: string) => page.locator(`#${id}`)

/** The leaderboards show one kind at a time. */
async function leaders(
  page: Page,
  kind: 'Identities' | 'Contracts' | 'Validators' | 'Tokens',
): Promise<void> {
  const kinds = page.getByRole('group', { name: 'Leaders among' })
  await kinds.scrollIntoViewIfNeeded()
  await kinds.getByRole('button', { name: kind, exact: true }).click()
  await settled(page)
}

const heading = (page: Page) => page.getByRole('heading', { level: 1, name: H1.platform })

async function open(
  page: Page,
  url = '/platform',
  pin: (page: Page) => Promise<Date> = pinClockToFixtures,
): Promise<void> {
  await pin(page)
  await page.goto(url)
  await expect(heading(page)).toBeVisible()
  await settled(page)
}

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1440) < 700

test.describe('Platform overview', () => {
  test('shows the proof-checked vital signs and says what is not proved @NX-01', async ({
    page,
  }) => {
    await open(page)
    const vitals = card(page, 'vitals')
    const figure = (label: string) => vitals.locator('.rx-stat', { hasText: label })
    for (const label of ['Protocol version', 'Platform height', 'Total credits']) {
      await expectReports(figure(label), 'sdk:proved')
      await expect(
        ownMarkOf(figure(label)).locator('[data-source="sdk"][data-proved="true"]'),
        label,
      ).toHaveCount(1)
    }
    const quorums = figure('Active quorums')
    await expect(quorums).toContainText('Not proof-checked')
    await expectReports(quorums, 'sdk')
    await expect(
      ownMarkOf(quorums).locator('[data-source="sdk"][data-proved="false"]'),
    ).toHaveCount(1)
    await expect(vitals.locator('[role="meter"]'), 'the epoch leads the page instead').toHaveCount(
      0,
    )
    await expectAccessible(page)
  })

  test('leads with the epoch: how far it is, its pool and what a block pays, before the vital signs @NX-01 @RA-60', async ({
    page,
  }) => {
    await open(page)
    await expect(page.getByRole('heading', { level: 1, name: CLAIM.platform })).toBeVisible()
    const lead = card(page, 'epoch-now')
    await expect(lead.locator('[role="meter"]')).toBeVisible()
    const rewards = lead.locator('[data-epoch-rewards]')
    for (const label of ['Pool so far', 'Last pool', 'Per block', 'Median monthly earnings']) {
      await expect(rewards.locator('.rx-stat', { hasText: label })).toBeVisible()
    }
    await expectReports(rewards.locator('.rx-stat', { hasText: 'Pool so far' }), 'radar')
    for (const label of ['Last pool', 'Per block']) {
      await expect(
        rewards.locator('.rx-stat', { hasText: label }),
        'the epoch that just ended',
      ).toContainText('Epoch 87')
    }
    const [epoch, vitals] = await Promise.all(
      [lead, card(page, 'vitals')].map((l) => l.boundingBox()),
    )
    expect(epoch!.y).toBeLessThan(vitals!.y)
    expect(epoch!.y, 'the epoch starts on the first screen').toBeLessThan(isPhone(page) ? 420 : 320)
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
  })

  test('a figure’s own source opens from the keyboard and from a tap @NX-01', async ({ page }) => {
    await open(page)
    const height = card(page, 'vitals').locator('.rx-stat', { hasText: 'Platform height' })
    const own = ownMarkOf(height)
    await expectTucked(own)
    await expect(height).toHaveAttribute('tabindex', '0')
    await expect(height).toHaveAttribute('aria-describedby', (await own.getAttribute('id'))!)
    if (isPhone(page)) {
      await height.tap()
    } else {
      await height.focus()
      await expect(height).toBeFocused()
    }
    await expectShown(own)
    await expect(own.locator('[data-source="sdk"][data-proved="true"]')).toBeVisible()
    const box = await own.boundingBox()
    const width = page.viewportSize()!.width
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.x + box!.width).toBeLessThanOrEqual(width)
  })

  test('a right-hand figure’s source stays inside the phone screen when tapped @NX-01', async ({
    page,
  }) => {
    test.skip(!isPhone(page), 'the popover is anchored differently on a wide screen')
    await open(page)
    const width = page.viewportSize()!.width
    const figures = page.locator('.rx-stat[data-src-hover]')
    const count = await figures.count()
    let right = 0
    for (let i = 0; i < count; i++) {
      const figure = figures.nth(i)
      await figure.scrollIntoViewIfNeeded()
      const box = await figure.boundingBox()
      if (!box || box.x < width / 2 - 20) continue
      right++
      await figure.tap()
      const own = ownMarkOf(figure)
      await expectShown(own)
      const shown = await own.boundingBox()
      expect(shown!.x, `figure ${i}`).toBeGreaterThanOrEqual(0)
      expect(shown!.x + shown!.width, `figure ${i}`).toBeLessThanOrEqual(width)
      expect(await horizontalOverflow(page), `figure ${i} widens the page`).toBe(0)
      const spill = await own.evaluate((el) => el.scrollWidth - el.clientWidth)
      expect(spill, `figure ${i}'s text runs past its popover`).toBeLessThanOrEqual(0)
    }
    expect(right).toBeGreaterThan(0)
  })

  test('ranks the ten evonodes with the most blocks and opens each one @NX-02', async ({
    page,
  }) => {
    await open(page)
    const proposers = card(page, 'proposers')
    await proposers.scrollIntoViewIfNeeded()
    await expect(proposers.getByRole('row')).toHaveCount(isPhone(page) ? 10 : 11)
    await expect(proposers).toContainText(/Combined from \d+ proof-checked answers/)
    const first = proposers.locator('a[href^="/mn/"]').first()
    const href = await first.getAttribute('href')
    await first.click()
    await expect.poll(() => new URL(page.url()).pathname + new URL(page.url()).search).toBe(href)
  })

  test('goes straight to an epoch from the quick entry @NX-03', async ({ page }) => {
    await open(page)
    await page
      .getByRole('textbox', { name: /Identity ID, name.dash, token ID or epoch number/ })
      .fill('86')
    await page.getByRole('button', { name: 'Go', exact: true }).click()
    await expect(page).toHaveURL(/\/epoch\/86/)
    await expect(page.getByRole('heading', { level: 1, name: 'Epoch 86' })).toBeVisible()
  })

  test('sends text it cannot place to the search page and withholds a recovery phrase @NX-03', async ({
    page,
  }) => {
    await open(page)
    const input = page.getByRole('textbox', {
      name: /Identity ID, name.dash, token ID or epoch number/,
    })
    const requests: string[] = []
    page.on('request', (r) => requests.push(r.url()))
    await input.fill(
      'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about',
    )
    await page.getByRole('button', { name: 'Go', exact: true }).click()
    await expect(card(page, 'quick-entry')).toContainText('It was not sent anywhere')
    await expect(page).toHaveURL(/\/platform/)
    expect(requests.filter((u) => u.includes('abandon'))).toEqual([])

    await input.fill('zzzz-not-a-real-core-thing-12345')
    await page.getByRole('button', { name: 'Go', exact: true }).click()
    await expect(page).toHaveURL(/\/search\?q=zzzz-not-a-real-core-thing-12345/)
  })

  test('groups quorums by size, counts the polls and names the contracts @NX-04', async ({
    page,
  }) => {
    await open(page, '/platform', pinClockToPolls)
    await card(page, 'quorums').scrollIntoViewIfNeeded()
    await expect(card(page, 'quorums').locator('[data-quorum-sizes]')).toBeVisible()
    await expect(card(page, 'polls').locator('[data-poll-count]')).toBeVisible()
    await expect(card(page, 'contracts')).toContainText('DPNS')
    await expect(card(page, 'contracts')).toContainText(/version \d/)
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    await expectAccessible(page)
  })

  test('shows the indexer pulse and five of the newest blocks and transitions @PE-01 @PE-02', async ({
    page,
  }) => {
    await open(page)
    const pulse = card(page, 'pulse')
    await expect(pulse.locator('[data-pulse="indexer"]')).toContainText('In sync')
    await expect(pulse.locator('[data-pulse="height"]')).toBeVisible()
    await expect(card(page, 'newest-blocks').getByRole('row')).toHaveCount(isPhone(page) ? 5 : 6)
    await expect(
      card(page, 'newest-transitions').locator('[data-list="transitions"]'),
    ).toBeVisible()
  })

  test('holds a list still while the pointer is over it and while focus is in it @PE-02', async ({
    page,
  }) => {
    await open(page)
    const blocks = card(page, 'newest-blocks')
    const list = blocks.locator('[data-list="blocks"]')
    const hint = blocks.locator('[data-paused]')
    await expect(list).toHaveAttribute('data-held', 'false')
    if (!isPhone(page)) {
      await list.hover()
      await expect(list).toHaveAttribute('data-held', 'true')
      await expect(hint).toHaveText('Paused')
      await blocks.getByRole('heading', { name: 'Newest blocks' }).hover()
      await expect(list).toHaveAttribute('data-held', 'true')
      await page.mouse.move(0, 0)
      await expect(list).toHaveAttribute('data-held', 'false')
      await expect(hint).toHaveText('')
    }
    await blocks.getByRole('link', { name: 'All blocks' }).focus()
    await expect(list).toHaveAttribute('data-held', 'true')
    await expect(hint).toHaveText('Paused')
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await expect(list).toHaveAttribute('data-held', 'false')
  })

  test('a new block that arrives while the pointer is on the card waits until it leaves @PE-02', async ({
    page,
  }) => {
    test.skip(isPhone(page), 'needs a pointer')
    await open(page)
    const blocks = card(page, 'newest-blocks')
    const heights = () => blocks.locator('tbody tr a[href*="/platform/block/"]').allTextContents()
    const before = await heights()
    expect(before.length).toBeGreaterThan(0)
    await blocks.getByRole('heading', { name: 'Newest blocks' }).hover()
    await page.evaluate(() => {
      ;(
        window as unknown as { __radarFixtures: { addPlatformBlocks(n: number): void } }
      ).__radarFixtures.addPlatformBlocks(1)
    })
    await expect(blocks.locator('[data-paused]')).toHaveText('Paused · 1 newer', {
      timeout: 30_000,
    })
    expect(await heights()).toEqual(before)
    await page.mouse.move(0, 0)
    await expect(blocks.locator('[data-paused]')).toHaveText('')
    await expect.poll(heights).not.toEqual(before)
    expect((await heights())[0]).not.toEqual(before[0])
  })

  test('lists the current epoch and the three before it @PE-03', async ({ page }) => {
    await open(page)
    const epochs = card(page, 'recent-epochs')
    await epochs.scrollIntoViewIfNeeded()
    await expect(epochs.locator('a[href^="/epoch/"]')).toHaveCount(4)
  })

  test('draws the four charts with a table equivalent and keeps the range in the address @PE-04', async ({
    page,
  }) => {
    await open(page)
    const charts = page.locator('[data-charts]')
    await charts.scrollIntoViewIfNeeded()
    await expect(page.getByRole('button', { name: '24 h' })).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: '1 w' }).click()
    await expect(page).toHaveURL(/range=1w/)
    await expect(page.getByRole('button', { name: '1 w' })).toHaveAttribute('aria-pressed', 'true')
    await settled(page)
    for (const id of ['chart-transitions', 'chart-identities', 'chart-types', 'chart-shielded']) {
      await expect(card(page, id)).toBeVisible()
    }
    await expect(charts.getByRole('button', { name: 'Show as a table' }).first()).toBeVisible()

    await page.reload()
    await expect(page.getByRole('button', { name: '1 w' })).toHaveAttribute('aria-pressed', 'true')
    await page.goBack()
    await expect(page).not.toHaveURL(/range=1w/)
  })

  test('reaches back a year, to the first block and over chosen days, with the range in the address @PE-04', async ({
    page,
  }) => {
    await open(page, '/platform', pinClockToCharts)
    const charts = page.locator('[data-charts]')
    await charts.scrollIntoViewIfNeeded()
    const range = page.getByRole('group', { name: 'Range' })
    const rows = (id: string) => card(page, id).locator('tbody tr')

    await range.getByRole('button', { name: '1 y' }).click()
    await expect(page).toHaveURL(/range=1y/)
    await expect(rows('chart-transitions')).toHaveCount(52)
    await expect(card(page, 'chart-types').getByRole('img')).toHaveAttribute(
      'aria-label',
      'Transitions by type over the last year',
    )

    await range.getByRole('button', { name: 'All' }).click()
    await expect(page).toHaveURL(/range=all/)
    await expect(rows('chart-identities').first()).toContainText('2024')

    await range.getByRole('button', { name: 'Custom' }).click()
    await expect(page).toHaveURL(/from=2024-08-27&range=custom/)
    const dates = page.getByRole('group', { name: 'Dates (UTC)' })
    await dates.getByLabel('Dates (UTC) from').fill('2026-10-01')
    await dates.getByLabel('Dates (UTC) to').fill('2026-10-31')
    await expect(page).toHaveURL(/from=2026-10-01/)
    await expect(page).toHaveURL(/to=2026-10-31/)
    await expect(rows('chart-transitions')).toHaveCount(31)
    await expect(card(page, 'chart-transitions').locator('figure')).not.toHaveAttribute(
      'aria-busy',
      'true',
    )
    await expectAccessible(page, { include: '[data-range-picker]' })

    await page.reload()
    await expect(range.getByRole('button', { name: 'Custom' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(dates.getByLabel('Dates (UTC) from')).toHaveValue('2026-10-01')
  })

  test('ranks identities by balance or by transitions @PE-05', async ({ page }) => {
    await open(page)
    const boards = page.locator('[data-leaderboards]')
    await boards.scrollIntoViewIfNeeded()
    await expect(card(page, 'board-richest')).toBeVisible()
    const ranked = card(page, 'board-richest').locator('[data-board] li:visible')
    await expect(ranked).toHaveCount(isPhone(page) ? 5 : 10)
    await boards.getByRole('button', { name: 'Transitions' }).click()
    await expect(page).toHaveURL(/rich=txs/)
    await expect(boards.getByRole('button', { name: 'Transitions' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await settled(page)
    await expect(card(page, 'board-richest').locator('[data-board]')).toBeVisible()
    await expectAccessible(page)
  })

  test('ranks contracts by documents and validators by blocks, now and by their newest block @PE-05', async ({
    page,
  }) => {
    await open(page)
    const boards = page.locator('[data-leaderboards]')
    await boards.scrollIntoViewIfNeeded()
    await leaders(page, 'Contracts')
    const docs = card(page, 'board-contract-documents')
    await expect(docs.locator('[data-board] li:visible')).toHaveCount(isPhone(page) ? 5 : 10)
    await expect(docs.locator('[data-board] li').first()).toContainText('DPNS')
    await expect(docs.getByRole('link', { name: 'All contracts' })).toHaveAttribute(
      'href',
      '/contracts?sort=-docs',
    )
    await leaders(page, 'Validators')
    for (const id of ['board-validator-blocks', 'board-validator-set', 'board-validator-recent']) {
      const board = card(page, id)
      await board.scrollIntoViewIfNeeded()
      await expect(board).toHaveAttribute('data-state', 'ready')
      await expect(board.locator('[data-board] li:visible')).toHaveCount(isPhone(page) ? 5 : 10)
      await expect(board.locator('[data-board] li a[href^="/mn/"]').first()).toHaveAttribute(
        'href',
        /^\/mn\/[0-9a-f]{64}\?tab=platform$/i,
      )
    }
    const top = async (id: string) =>
      Number(
        (await card(page, id).locator('.rx-board__fig').first().textContent())!.replace(/,/g, ''),
      )
    expect(await top('board-validator-blocks')).toBeGreaterThanOrEqual(
      await top('board-validator-set'),
    )
    await expectAccessible(page)
  })

  test('counts validators, linking to the platform masternode view @PE-06', async ({ page }) => {
    await open(page)
    await leaders(page, 'Validators')
    const validators = card(page, 'validators')
    await validators.scrollIntoViewIfNeeded()
    await expect(validators).toContainText('681')
    await validators.getByRole('link', { name: 'All evonodes' }).click()
    await expect(page).toHaveURL(/\/masternodes\?.*view=platform/)
  })

  test('names the newest indexed block, who proposed it and the quorum that signed it @PE-06', async ({
    page,
  }) => {
    await open(page)
    await leaders(page, 'Validators')
    const block = card(page, 'latest-block')
    await block.scrollIntoViewIfNeeded()
    await expect(block).toHaveAttribute('data-state', 'ready')
    const facts = block.locator('[data-last-proposer]')
    await expect(facts.locator('[data-entity="platform-block"]')).toBeVisible()
    await expect(facts.locator('[data-entity="evonode"]')).toBeVisible()
    await expect(facts.locator('[data-signing-quorum] [data-entity="quorum"]')).toBeVisible()
    await expect(page.locator('#quorum-list')).toHaveCount(0)
  })

  for (const net of ['mainnet', 'testnet'] as const) {
    test(`the leaderboards and network panels leave no column empty at 390, 768, 1024 and 1440 px on ${net} @PE-05 @PE-06`, async ({
      page,
    }) => {
      test.skip(isPhone(page), 'walks the widths from the desktop project')
      await open(page, net === 'mainnet' ? '/platform' : '/platform?network=testnet')
      const boards = page.locator('[data-leaderboards]')
      await leaders(page, 'Validators')
      for (const width of [1440, 1024, 768, 390]) {
        await page.setViewportSize({ width, height: 900 })
        await boards.scrollIntoViewIfNeeded()
        await page.locator('[data-validators]').scrollIntoViewIfNeeded()
        await settled(page)
        await expect(boards.locator('[aria-busy="true"]')).toHaveCount(0)
        const shape = await page.evaluate(() => {
          const rect = (el: Element) => el.getBoundingClientRect()
          // the full boards that share a row, in page order
          const full = [
            ...document.querySelectorAll<HTMLElement>(
              '.rx-boards__cell[data-group="full"][data-span="1"]',
            ),
          ].sort((a, b) => Number(a.style.order) - Number(b.style.order))
          const panels = ['#validators', '#latest-block'].map((sel) =>
            Math.round(rect(document.querySelector(sel)!).bottom),
          )
          const wide = document.querySelector('[data-board][data-layout="wide"]')
          const lefts = (list: Element | null) =>
            new Set([...(list?.children ?? [])].map((li) => Math.round(rect(li).left))).size
          const keys = [...document.querySelectorAll('[data-board] li [data-id]')].map(
            (el) =>
              `${el.closest('[data-board]')!.getAttribute('data-board')}/${el.getAttribute('data-id')}`,
          )
          const stats = [...document.querySelectorAll('#validators .rx-stat')].map((el) =>
            Math.round(rect(el).top),
          )
          return {
            pairBottoms: full.map((el) => Math.round(rect(el).bottom)),
            pairTops: full.map((el) => Math.round(rect(el).top)),
            wideColumns: lefts(wide),
            figures: [...document.querySelectorAll('.rx-board__fig')].map((el) => el.textContent),
            duplicates: keys.length - new Set(keys).size,
            statRows: new Set(stats).size,
            panelGap: Math.abs(panels[0]! - panels[1]!),
          }
        })
        expect(shape.duplicates, `${width}: a row twice`).toBe(0)
        expect(shape.figures, `${width}: a row at zero`).not.toContain('0')
        if (width >= 1024) {
          for (let i = 0; i + 1 < shape.pairTops.length; i += 2) {
            expect(shape.pairTops[i + 1], `${width}: pair ${i / 2} starts together`).toBe(
              shape.pairTops[i],
            )
            expect(
              Math.abs(shape.pairBottoms[i + 1]! - shape.pairBottoms[i]!),
              `${width}: pair ${i / 2} ends together`,
            ).toBeLessThanOrEqual(2)
          }
        }
        if (width >= 1024)
          expect(
            shape.panelGap,
            `${width}: validator and block cards end together`,
          ).toBeLessThanOrEqual(48)
        if (width > 640 && shape.wideColumns > 0) expect(shape.wideColumns).toBe(2)
        expect(shape.statRows, `${width}: validator counts`).toBe(
          width > 640 && width < 1024 ? 1 : 2,
        )
        expect(await horizontalOverflow(page), `${width}: sideways overflow`).toBeLessThanOrEqual(0)
      }
    })
  }

  test('on mainnet the two moving tokens share the short row and every contract is named once @PE-05', async ({
    page,
  }) => {
    await open(page)
    const boards = page.locator('[data-leaderboards]')
    await boards.scrollIntoViewIfNeeded()
    await leaders(page, 'Tokens')
    await expect(page.locator('[data-group="short"] #board-tokens')).toBeVisible()
    await expect(page.locator('#board-tokens li')).toHaveCount(2)
    await leaders(page, 'Contracts')
    await expect(page.locator('[data-board="board-contracts"]')).toHaveAttribute(
      'data-layout',
      'half',
    )
    await leaders(page, 'Validators')
    await expect(page.locator('[data-board="board-validator-recent"]')).toHaveAttribute(
      'data-layout',
      'wide',
    )
    await expect(page.locator('#board-contracts-rated, [data-quiet-boards]')).toHaveCount(0)
    await expectAccessible(page)
  })

  test('switching network keeps /platform with its range and rich, and shows no stale data @PE-36', async ({
    page,
  }) => {
    await open(page, '/platform?range=1w&rich=txs')
    const proposersBefore = await card(page, 'vitals').innerText()
    // the boards have loaded before the switch
    const boards = page.locator('[data-leaderboards]')
    await boards.scrollIntoViewIfNeeded()
    await expect(card(page, 'board-active-identities').locator('li').first()).toBeVisible()
    const mainnetIds = await card(page, 'board-active-identities')
      .locator('[data-board] [data-id]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-id')!))
    const stale = () =>
      boards.evaluate(
        (el, ids) => ids.filter((id) => el.querySelector(`[data-id="${id}"]`)).length,
        mainnetIds,
      )
    await page.getByRole('button', { name: /Network: Mainnet/ }).click()
    await page
      .getByRole('navigation', { name: 'Network' })
      .getByRole('link', { name: 'Testnet' })
      .click()
    await expect(page).toHaveURL(/\/platform\?/)
    await expect(page).toHaveURL(/network=testnet/)
    // once the page draws as testnet, no board may still show mainnet's rows while testnet answers
    await expect(page.locator('[data-testnet-keyline]').first()).toBeAttached()
    expect(await stale(), 'mainnet identities on the testnet boards').toBe(0)
    await expect(page).toHaveURL(/range=1w/)
    await expect(page).toHaveURL(/rich=txs/)
    await expect(heading(page)).toBeVisible()
    await settled(page)
    await expect(page.getByRole('button', { name: '1 w' })).toHaveAttribute('aria-pressed', 'true')
    await expect(card(page, 'vitals')).not.toHaveText(proposersBefore)
    await expect(page.locator('[data-network-kind="main"]')).toHaveCount(0)
    await expect(page.locator('[data-source][data-network="mainnet"]')).toHaveCount(0)
  })

  test('on a phone the zones stack, the charts fit and nothing scrolls sideways @PE-04', async ({
    page,
  }) => {
    test.skip(!isPhone(page), 'phone layout')
    await open(page)
    await page.locator('[data-charts]').scrollIntoViewIfNeeded()
    await settled(page)
    expect(await horizontalOverflow(page), 'sideways overflow').toBeLessThanOrEqual(0)
    const boxes = await page
      .locator('#epoch-now, #vitals')
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect()))
    expect(boxes[0]!.bottom).toBeLessThanOrEqual(boxes[1]!.top + 1)
    const chart = await card(page, 'chart-transitions').boundingBox()
    expect(chart!.width).toBeLessThanOrEqual(390)
  })

  test('a long name on a leaderboard shortens inside the board instead of widening the page @NX-01 @X-08', async ({
    page,
  }) => {
    test.skip(!isPhone(page), 'phone layout')
    await open(page, '/platform?network=testnet')
    const board = card(page, 'board-richest')
    await expect(board.locator('li').filter({ hasText: 'atlanta-degen-for-life' })).toBeVisible()
    const edge = (await board.boundingBox())!
    for (const right of await board
      .locator('li')
      .evaluateAll((rows) => rows.map((r) => r.getBoundingClientRect().right)))
      expect(right).toBeLessThanOrEqual(edge.x + edge.width)
    expect(await horizontalOverflow(page), 'sideways overflow').toBeLessThanOrEqual(0)
  })
})

test.describe('Platform overview with Platform Explorer down', () => {
  test.use({ allowFixtureMisses: true })

  test('with Platform Explorer down, the validator and block cards say so in a few lines @PE-06 @X-09', async ({
    page,
  }) => {
    test.skip(isPhone(page), 'the 1024–1279 px widths')
    await page.addInitScript(() => sessionStorage.setItem('radar.fixture.down', '["pe"]'))
    await open(page)
    await leaders(page, 'Validators')
    for (const width of [1024, 1279]) {
      await page.setViewportSize({ width, height: 900 })
      const panels = page.locator('[data-validators]')
      await panels.scrollIntoViewIfNeeded()
      await settled(page)
      const heights: number[] = []
      for (const id of ['validators', 'latest-block']) {
        await expect(card(page, id)).toHaveAttribute('data-state', 'error')
        heights.push((await card(page, id).boundingBox())!.height)
      }
      // the kit's error state in both cards, side by side, not four counts wrapping a sentence each
      expect(Math.max(...heights), `${width}: card height`).toBeLessThanOrEqual(300)
      expect(
        Math.abs(heights[0]! - heights[1]!),
        `${width}: cards end together`,
      ).toBeLessThanOrEqual(8)
      expect(await horizontalOverflow(page), `${width}: sideways overflow`).toBeLessThanOrEqual(0)
    }
  })
})

test.describe('Platform overview in Decentralized only mode', () => {
  test('keeps the SDK zones, shows one notice and asks no hosted source @NX-01 @NX-02 @NX-04 @PE-01', async ({
    page,
  }) => {
    const hosted: string[] = []
    page.on('request', (r) => {
      const u = new URL(r.url())
      if (u.hostname.endsWith('pe.dashhq.org') || u.hostname === 'radar.dashhq.org')
        hosted.push(r.url())
    })
    await pinClockToFixtures(page)
    await page.goto('/platform?sources=decentralized')
    await expect(heading(page)).toBeVisible()
    await settled(page)
    await expect(card(page, 'vitals')).toContainText('Platform height')
    await expect(page.getByRole('heading', { level: 1, name: CLAIM.platform })).toBeVisible()
    await expect(card(page, 'epoch-now').locator('[role="meter"]')).toBeVisible()
    await expect(card(page, 'epoch-now').locator('[data-epoch-rewards]')).toHaveCount(0)
    await card(page, 'proposers').scrollIntoViewIfNeeded()
    await expect(card(page, 'proposers').getByRole('row')).toHaveCount(isPhone(page) ? 10 : 11)
    await expect(card(page, 'contracts')).toContainText('DPNS')
    await expect(page.locator('[data-unavailable="mode"]')).toHaveCount(1)
    await expect(card(page, 'pulse')).toHaveCount(0)
    await expect(card(page, 'newest-blocks')).toHaveCount(0)
    // From the top of the page: a link that scrolled under the sticky bar counts as an obscured target.
    await page.evaluate(() => {
      window.scrollTo(0, 0)
    })
    await expectAccessible(page)
    expect(hosted, 'requests to the indexer').toEqual([])
  })
})

test.describe('Platform status on /status', () => {
  test('shows what the answering evonode says about Platform, with a verdict @NX-54', async ({
    page,
  }) => {
    await pinClockToFixtures(page)
    await page.goto('/status')
    const platform = card(page, 'platform')
    await expect(platform.getByRole('heading', { name: 'Dash Platform' })).toBeVisible()
    await expect(platform.locator('[data-platform="height"]')).toBeVisible()
    await expect(platform.locator('[data-platform="chainlocked"]')).toBeVisible()
    await expect(platform.locator('[data-platform="core-tip"]')).toBeVisible()
    await expect(platform.locator('[data-platform="last-block"]')).toBeVisible()
    await expect(platform.locator('[data-platform-state]')).toHaveAttribute(
      'data-platform-state',
      /^(live|lagging|stalled)$/,
    )
    await settled(page)
    await expectAccessible(page)
  })

  test('is there on testnet too and keeps the phone layout whole @NX-54', async ({ page }) => {
    await pinClockToFixtures(page)
    await page.goto('/status?network=testnet')
    await expect(card(page, 'platform').locator('[data-platform="height"]')).toBeVisible()
    await settled(page)
    expect(await horizontalOverflow(page), 'sideways overflow').toBeLessThanOrEqual(0)
  })
})
