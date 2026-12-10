import type { Page, TestInfo } from '@playwright/test'
import { expectAccessible } from '../helpers/a11y'
import { horizontalOverflow, settled } from '../helpers/settled'
import { expect, test } from '../helpers/test'
import { netIds } from '../routes/fixtures'
import { CLAIM } from '../routes/claims'

const isPhone = (info: TestInfo) => info.project.name.startsWith('phone')
const MAINNET = netIds('mainnet')
const REGULAR = MAINNET.id('mn_regular', '0'.repeat(64))
const BANNED = 'a8355582b280be9452f939d34637ab82226ba2c97e1aac15eaf6db878fec0130'

const h1 = (page: Page) => page.getByRole('heading', { level: 1 })
const cities = (page: Page) => page.getByRole('list', { name: 'Cities, largest first' })
const view = (page: Page) => page.locator('[data-map-view]')
const markers = (page: Page) => page.locator('[data-cluster]')
const zoom = async (page: Page) => Number(await view(page).getAttribute('data-zoom'))
/** One ranking's list; the rankings take turns under their tabs, so its tab is picked first. */
async function ranking(page: Page, name: 'Countries' | 'Hosting providers') {
  await page
    .locator('[data-map-bars]')
    .getByRole('group', { name: 'Ranking' })
    .getByRole('button', { name: name === 'Countries' ? 'Countries' : 'Providers' })
    .click()
  return page.getByRole('list', { name: `${name}, largest first` })
}

/** A point of the map nothing lies over: between the panel and the rail on a desktop, the map's middle on a phone. */
async function openSea(page: Page): Promise<{ x: number; y: number }> {
  const map = (await view(page).boundingBox())!
  const panel = await page.locator('[data-map-panel]').boundingBox()
  const rail = await page.locator('[data-map-side]').boundingBox()
  const inside = (b: typeof panel) =>
    b !== null && b.x < map.x + map.width && b.y < map.y + map.height
  const left = inside(panel) ? panel!.x + panel!.width : map.x
  const right = inside(rail) ? rail!.x : map.x + map.width
  return { x: (left + right) / 2, y: map.y + map.height * 0.62 }
}

/** Every pair of markers whose circles touch, by their ids. */
const touching = (page: Page) =>
  page.evaluate(() => {
    const discs = [...document.querySelectorAll('[data-cluster]')].map((g) => {
      const box = (g.querySelector('.rx-pmap__halo') ??
        g.querySelector('.rx-pmap__disc'))!.getBoundingClientRect()
      return {
        id: g.getAttribute('data-cluster'),
        x: box.x + box.width / 2,
        y: box.y + box.height / 2,
        r: box.width / 2,
      }
    })
    const pairs: string[] = []
    for (let i = 0; i < discs.length; i++)
      for (let j = i + 1; j < discs.length; j++) {
        const a = discs[i]!
        const b = discs[j]!
        if (Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r) pairs.push(`${a.id} / ${b.id}`)
      }
    return { count: discs.length, pairs }
  })

/** Opens the map and waits for its claim, its land and its list of cities. */
async function openMap(page: Page, query = '') {
  await page.goto(`/map${query}`)
  await expect(h1(page)).toHaveText(CLAIM.map, { timeout: 30_000 })
  await expect(page.locator('[data-map-view][data-ready]')).toBeAttached({ timeout: 30_000 })
  await settled(page)
}

test.describe('The map', () => {
  test('answers how concentrated the network is in its claim, its map and its list of cities @RA-50', async ({
    page,
  }, info) => {
    await openMap(page)
    await expect(h1(page)).toHaveText('Half of the 130 masternodes run in 2 cities')
    await expect(page.locator('.rx-page__lede')).toHaveText(
      '60% of them run in one country, Germany. Half run with 3 hosting providers.',
    )
    const rows = cities(page).getByRole('button')
    await expect(rows.nth(0)).toContainText('Falkenstein')
    await expect(rows.nth(0)).toContainText('49')
    await expect(rows.nth(1)).toContainText('Frankfurt am Main')
    await expect(cities(page).locator('[data-half-line]')).toHaveCount(1)
    await expect(markers(page).first()).toBeVisible()
    await expect(page.locator('[data-left-out]')).toContainText(
      '20 PoSe-banned masternodes are not counted',
    )
    // the map and the start of the list are on the first screen
    const map = (await page.locator('[data-map-view]').boundingBox())!
    expect(map.y, 'the map starts on the first screen').toBeLessThan(page.viewportSize()!.height)
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)
    await expect(page.locator('[data-map-bars] [data-ranking]')).toHaveCount(1)
    if (!isPhone(info)) {
      const panel = (await page.locator('[data-map-panel]').boundingBox())!
      const feed = (await page.locator('[data-map-feed]').boundingBox())!
      const within = (b: typeof panel) =>
        b.x >= map.x &&
        b.y >= map.y &&
        b.x + b.width <= map.x + map.width + 1 &&
        b.y + b.height <= map.y + map.height + 1
      expect(within(panel), 'the panel lies over the map').toBe(true)
      expect(within(feed), 'and so do the latest blocks').toBe(true)
      expect(feed.x, 'on the other side from the panel').toBeGreaterThan(panel.x + panel.width)
    }
    await expectAccessible(page)
  })

  test('picks a city from the list or the map, and keeps it in the address @RA-50 @RA-52', async ({
    page,
  }) => {
    await openMap(page)
    await cities(page).getByRole('button').nth(0).click()
    await expect(page).toHaveURL(/place=DE%3AFalkenstein|place=DE:Falkenstein/)
    const card = page.locator('[data-place-card]')
    await expect(card).toContainText('49 masternodes')
    await expect(card).toContainText('Hetzner Online GmbH')
    await expect(page.locator('[data-selected]')).toBeAttached()
    await page.reload()
    await expect(page.locator('[data-place-card]')).toContainText('Falkenstein', {
      timeout: 30_000,
    })
    await card.getByRole('button', { name: 'Close' }).click()
    await expect(page).not.toHaveURL(/place=/)
    await page.locator('.rx-pmap__marker[data-place="DE:Falkenstein"]').dispatchEvent('click')
    await expect(card).toContainText('Falkenstein')
    const list = card.getByRole('link', { name: 'Open them in the masternode list' })
    await expect(list).toHaveAttribute('href', /\/masternodes\?.*country=DE/)
    await list.click()
    await expect(page).toHaveURL(/\/masternodes\?.*q=Falkenstein/)
  })

  test('narrows to a country or a provider from the share bars, and filters by text @RA-51', async ({
    page,
  }) => {
    await openMap(page)
    await (await ranking(page, 'Countries')).getByRole('button', { name: /Germany/ }).click()
    await expect(page).toHaveURL(/country=DE/)
    await expect(h1(page)).toHaveText(/^\d+% of these 78 masternodes run in one city, Falkenstein/)
    await page.getByRole('button', { name: 'Remove the filter Country: Germany' }).click()
    await expect(page).not.toHaveURL(/country=/)
    await (
      await ranking(page, 'Hosting providers')
    )
      .getByRole('button', { name: /Hetzner Online GmbH/ })
      .click()
    await expect(page).toHaveURL(/host=/)
    await page.getByRole('button', { name: /Remove the filter Hosting/ }).click()
    await page.getByRole('searchbox', { name: 'Filter masternodes' }).fill('zzzz-nothing')
    await expect(page.getByText('No masternode matches these filters.')).toBeVisible()
    await page.getByRole('button', { name: 'Clear the filters' }).click()
    await expect(h1(page)).toHaveText('Half of the 130 masternodes run in 2 cities')
  })

  test('counts evonodes or every reachable node instead @RA-51', async ({ page }) => {
    await openMap(page)
    await page.getByRole('button', { name: 'Evonodes', exact: true }).click()
    await expect(page).toHaveURL(/type=evo/)
    await expect(h1(page)).toHaveText(/of the 12 evonodes run in/)
    await page.getByRole('button', { name: 'All reachable addresses' }).click()
    await expect(page).toHaveURL(/layer=nodes/)
    await expect(h1(page)).toHaveText(/reachable addresses are in/)
    await expect(page.locator('[data-left-out]')).toContainText('on Tor or I2P')
    await expect(page.locator('[data-left-out]')).toContainText(
      'A node reachable on both IPv4 and IPv6 counts at each address.',
    )
    await expect(page.locator('main')).not.toContainText(/reachable nodes?\b/)
    await expect(page.getByRole('searchbox')).toHaveCount(0)
  })

  test('keeps what an old map link hid hidden, and shows it as a filter @RA-52', async ({
    page,
  }) => {
    await page.goto('/map?color=reach&hide=unreachable,unchecked&country=DE')
    const chip = page.getByRole('button', {
      name: 'Remove the filter Left out by an old map link: Did not answer the crawl, Not checked',
    })
    await expect(chip).toBeVisible({ timeout: 30_000 })
    await expect(page).toHaveURL(/hide=/)
    await expect(h1(page)).toHaveText(/these \d+ masternodes/)
    await chip.click()
    await expect(page).not.toHaveURL(/hide=|color=/)
  })

  test('keeps an old link’s exclusion when a city card opens the masternode list @RA-52', async ({
    page,
  }) => {
    await page.goto('/map?color=pose&hide=enabled')
    await expect(
      page.getByRole('button', { name: 'Remove the filter Left out by an old map link: Enabled' }),
    ).toBeVisible({ timeout: 30_000 })
    await cities(page).getByRole('button').nth(0).click()
    const card = page.locator('[data-place-card]')
    const n = Number(
      (/[\d,]+/.exec(await card.locator('.rx-mapcard__lead b').innerText())?.[0] ?? '').replaceAll(
        ',',
        '',
      ),
    )
    const list = card.getByRole('link', { name: 'Open them in the masternode list' })
    await expect(list).toHaveAttribute('href', /[?&]status=pose-banned(&|$)/)
    await list.click()
    await expect(page).toHaveURL(/\/masternodes\?.*status=pose-banned/)
    await expect(h1(page)).toBeVisible()
    expect(n).toBeGreaterThan(0)
  })

  test('says a PoSe-banned masternode in the address is not counted and rings its own spot @RA-52', async ({
    page,
  }) => {
    await openMap(page, `?protx=${BANNED}`)
    const panel = page.locator('[data-map-node]')
    await expect(panel).toHaveAttribute('data-standing', 'banned')
    await expect(panel).toContainText('It is PoSe-banned, so it is not counted here.')
    await expect(page.locator('[data-marked]')).toHaveAttribute('data-marked', 'spot')
    await panel.getByRole('button', { name: 'Count PoSe-banned masternodes too' }).click()
    await expect(page).toHaveURL(/status=enabled%2Cpose-banned|status=enabled,pose-banned/)
    await expect(panel).toHaveAttribute('data-standing', 'counted')
  })

  test('opens the masternode in the address, rings its city and leaves the map on Back @RA-52', async ({
    page,
  }) => {
    await page.goto('/masternodes')
    await openMap(page, `?protx=${REGULAR}`)
    const card = page.locator(`[data-map-card="${REGULAR}"]`)
    await expect(card).toBeVisible()
    await expect(card).toContainText('146.190.33.135:9999')
    await expect(page.locator('[data-map-node]')).toContainText(/It shares|It is the only/)
    await expect(page.locator('[data-marked]')).toBeAttached()
    await page.getByRole('button', { name: 'Evonodes', exact: true }).click()
    await page.goBack()
    await expect(page).not.toHaveURL(/\/map/)
  })

  test('follows the chain: the newest blocks, each with its payee, newest first @RA-50', async ({
    page,
  }) => {
    await openMap(page)
    const feed = page.locator('[data-map-feed]')
    await expect(feed.locator('[data-feed-block]').first()).toBeVisible({ timeout: 30_000 })
    const tip = Number(await feed.locator('[data-feed-tip]').getAttribute('data-feed-tip'))
    await expect(feed.locator('[data-feed-block]').first()).toHaveAttribute(
      'data-feed-block',
      String(tip),
    )
    await expect(feed.locator('[data-feed-block] .rx-skel')).toHaveCount(0, { timeout: 30_000 })
  })

  test('loads more of a ranking as it is scrolled, not by page @RA-50', async ({ page }) => {
    await openMap(page)
    const rows = cities(page).getByRole('listitem')
    const first = await rows.count()
    expect(first).toBeLessThan(130)
    await rows.last().scrollIntoViewIfNeeded()
    await page.mouse.wheel(0, 400)
    await expect.poll(() => rows.count(), { timeout: 15_000 }).toBeGreaterThan(first)
    await expect(page.getByRole('button', { name: /Show all/ })).toHaveCount(0)
    const pastTheFrame = await page.evaluate(() => {
      const frame = document.querySelector('.rx-app')?.getBoundingClientRect().height ?? 0
      return Math.round(document.documentElement.scrollHeight - frame)
    })
    expect(pastTheFrame, 'page height past the end of the frame, in px').toBeLessThanOrEqual(1)
  })

  test('fits a phone: one column, no sheet and no sideways scroll @RA-52', async ({
    page,
  }, info) => {
    test.skip(!isPhone(info), 'phone only')
    await openMap(page)
    const vw = page.viewportSize()!.width
    const map = (await page.locator('[data-map-view]').boundingBox())!
    const list = (await cities(page).boundingBox())!
    expect(map.width, 'the map takes the screen’s width').toBeGreaterThanOrEqual(vw - 1)
    expect(list.y, 'the list follows the map').toBeGreaterThan(map.y + map.height)
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)
    await page.getByRole('button', { name: 'Europe' }).click()
    await expect(page).toHaveURL(/region=europe/)
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)
  })

  test('asks nothing hosted in Decentralized only mode: the land is drawn and it says once that the crawl is needed @RA-50', async ({
    page,
  }) => {
    await page.goto('/map?sources=decentralized')
    await expect(h1(page)).toHaveText('Map')
    await expect(page.locator('[data-unavailable="mode"]')).toHaveCount(1)
    await expect(page.locator('[data-map-view][data-ready]')).toBeAttached({ timeout: 30_000 })
    await expect(markers(page)).toHaveCount(0)
    await expect(page.locator('[data-ranking]')).toHaveCount(0)
    await expectAccessible(page)
  })

  test('is the page on a desktop: the map fills the view and nothing scrolls it @RA-50', async ({
    page,
  }, info) => {
    test.skip(isPhone(info), 'desktop only')
    await openMap(page)
    const map = (await view(page).boundingBox())!
    const { width, height } = page.viewportSize()!
    const side = (await page.locator('[data-shell-side]').boundingBox())!
    const bar = (await page.locator('.rx-topbar').boundingBox())!
    expect(Math.abs(map.x - (side.x + side.width)), 'from the navigation column').toBeLessThan(2)
    expect(Math.abs(map.y - (bar.y + bar.height)), 'from under the bar').toBeLessThan(2)
    expect(Math.abs(map.x + map.width - width), 'to the right edge').toBeLessThan(2)
    expect(Math.abs(map.y + map.height - height), 'to the bottom edge').toBeLessThan(2)
    const scroll = await page.evaluate(() => {
      const el = document.documentElement
      return { tall: el.scrollHeight - el.clientHeight, wide: el.scrollWidth - el.clientWidth }
    })
    expect(scroll, 'the page itself does not scroll').toEqual({ tall: 0, wide: 0 })
    await page.getByRole('button', { name: 'Hide the panel' }).click()
    const folded = (await page.locator('[data-map-panel]').boundingBox())!
    expect(folded.width, 'the panel folds to a button').toBeLessThan(60)
    await expect(h1(page)).toHaveText('Half of the 130 masternodes run in 2 cities')
    await expect(cities(page)).toHaveCount(0)
    await expectAccessible(page)
    await page.getByRole('button', { name: 'Show the panel' }).click()
    await expect(cities(page)).toBeVisible()
  })

  test('zooms with a plain scroll over the map, and scrolls a panel under the pointer instead @RA-50', async ({
    page,
  }, info) => {
    test.skip(isPhone(info), 'desktop only')
    await openMap(page)
    const before = await zoom(page)
    const at = await openSea(page)
    await page.mouse.move(at.x, at.y)
    await page.mouse.wheel(0, -300)
    await expect.poll(() => zoom(page), 'no key is held').toBeGreaterThan(before)
    const closer = await zoom(page)
    const list = page.locator('.rx-mrank__scroll')
    const box = (await list.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.wheel(0, 240)
    await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
    expect(await zoom(page), 'the map stays where it was').toBe(closer)
    await page.mouse.move(at.x, at.y)
    await page.mouse.wheel(0, 2000)
    await expect.poll(() => zoom(page)).toBeLessThanOrEqual(before)
  })

  test('draws markers that never touch, and parts a merged one when it is clicked @RA-50', async ({
    page,
  }) => {
    await openMap(page)
    await expect(markers(page).first()).toBeVisible()
    const world = await touching(page)
    expect(world.count).toBeGreaterThan(1)
    expect(world.pairs, 'at the world’s scale').toEqual([])
    const total = await markers(page).evaluateAll((els) =>
      els.reduce((a, g) => a + Number(g.getAttribute('data-n')), 0),
    )
    expect(total, 'every masternode with a location is in one marker').toBe(130)
    const merged = page.locator('[data-cluster]:not([data-place])').first()
    await expect(merged, 'close cities share a marker').toBeAttached()
    await expect(merged.locator('text')).toHaveText(/^\d/)
    const cities = Number(await merged.getAttribute('data-cities'))
    const id = await merged.getAttribute('data-cluster')
    const before = await zoom(page)
    await merged.dispatchEvent('click')
    await expect.poll(() => zoom(page), 'the map comes closer').toBeGreaterThan(before)
    await expect
      .poll(async () => {
        const same = page.locator(`[data-cluster="${id!}"]`)
        return (await same.count()) === 0 ? 0 : Number(await same.getAttribute('data-cities'))
      }, 'and the marker holds fewer cities')
      .toBeLessThan(cities)
    await expect.poll(async () => (await touching(page)).count).toBeGreaterThan(world.count)
    expect((await touching(page)).pairs, 'closer in').toEqual([])
    await expect(page, 'a merged marker picks no city').not.toHaveURL(/place=/)
    await expect(page.locator('.rx-pmap__names text').first()).toBeVisible()
  })

  test('names a marker under the pointer, and stops when the pointer leaves it @RA-50', async ({
    page,
  }, info) => {
    test.skip(isPhone(info), 'desktop only')
    await openMap(page)
    await page.getByRole('button', { name: 'Hide the panel' }).click()
    const disc = page.locator('[data-cluster]:not([data-place])').first().locator('.rx-pmap__disc')
    const tip = page.locator('.rx-pmap__tip')
    // The map glides to its new fit when the panel folds: the marker is found again until it holds still.
    await expect(async () => {
      const box = (await disc.boundingBox())!
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await expect(tip).toContainText(/\d+ masternodes in \d+ cities/, { timeout: 1_000 })
    }).toPass({ timeout: 15_000 })
    await expect(tip).toContainText('Largest: ')
    const box = (await disc.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height + 60)
    await expect(tip).toHaveCount(0)
  })

  test('rings nothing for the newest block: the pings are the home map’s @RA-50', async ({
    page,
  }) => {
    await openMap(page)
    const feed = page.locator('[data-map-feed]')
    await expect(feed.locator('[data-feed-block] .rx-skel')).toHaveCount(0, { timeout: 30_000 })
    await expect(feed.locator('[data-feed-block]').first()).toBeVisible()
    await expect(page.locator('[data-flash], .rx-pmap__flash, [data-ping]')).toHaveCount(0)
    await expect(feed).not.toContainText('ringed')
    await expect(page.locator('[data-key-n]')).toHaveCount(0)
    await expect(page.locator('.rx-pmap__credit')).toContainText('DB-IP (CC BY 4.0)')
  })
})
