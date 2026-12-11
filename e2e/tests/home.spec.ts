import type { Page } from '@playwright/test'
import { expectAccessible } from '../helpers/a11y'
import { tabBarHeight } from '../helpers/contrast'
import { pinClockAfterCrawl } from '../helpers/clock'
import { settled } from '../helpers/settled'
import { expectShown, expectTucked, ownMarkOf, RESTING_MARKS } from '../helpers/sources'
import { expect as baseExpect, test } from '../helpers/test'

const expect = baseExpect.configure({ timeout: 15_000 })

interface RadarFixtureWindow {
  __radarFixtures: {
    breakLiveConnection(): void
    restoreLiveConnection(): void
    dapiCalls(method: string): number
  }
  __radarCore: {
    status(
      net: string,
      signal?: AbortSignal,
    ): Promise<{ height?: number; data: { blocks: number; difficulty: number } }>
  }
  __radarQueryClient: {
    getQueryData(key: unknown[]): { data: { height: number } } | undefined
    setQueryData(key: unknown[], data: unknown): void
  }
}

/** A recorded block whose coinbase pays a masternode in Radar's recorded list, in Frankfurt am Main. */
const PAYS_FRANKFURT = 2_570_084

/** Moves the Core tip the page holds to `height`, as the header stream does when a block arrives. */
async function showBlock(page: Page, height: number) {
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as RadarFixtureWindow).__radarQueryClient.getQueryData([
            'mainnet',
            'dapi',
            'tip',
          ]) !== undefined,
      ),
    )
    .toBe(true)
  await page.evaluate((h) => {
    const client = (window as unknown as RadarFixtureWindow).__radarQueryClient
    const key = ['mainnet', 'dapi', 'tip']
    const tip = client.getQueryData(key)!
    client.setQueryData(key, { ...tip, height: h, data: { ...tip.data, height: h } })
  }, height)
}

test.describe('Home', () => {
  test('opens on the claim from the crawl, a figure for each layer and the node map @IN-01 @HY-01 @RA-01', async ({
    page,
  }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      '2,190 masternodes answered the last crawl',
    )
    const core = page.locator('[data-pulse="core"]')
    await expect(core).toContainText('2,570,085')
    await expect(page.locator('[data-pulse="platform"]')).toContainText(/Epoch \d+/)
    await expect(page.locator('[data-pulse="census"]')).toContainText(/\d%/)
    const map = page.locator('[data-map="nodes"]')
    await expect(map.locator('circle.mn').first()).toBeVisible()
    await expect(map.locator('.rx-callout')).toHaveCount(0)
    await expect(page.getByText(/not loaded yet|Arrives with the network pages/)).toHaveCount(0)
    await expectAccessible(page)
  })

  test('pings the city of the masternode a new block paid, then leaves the map as it was @RA-01', async ({
    page,
  }) => {
    await page.goto('/')
    const map = page.locator('[data-map="nodes"]')
    await expect(map.locator('circle.mn').first()).toBeVisible()
    const ping = map.locator('[data-ping]')
    // The page's own tip reads can put the recorded tip back before the block is read: the block is shown again.
    await expect(async () => {
      await showBlock(page, PAYS_FRANKFURT)
      await expect(ping).toBeAttached({ timeout: 2_000 })
    }).toPass({ timeout: 25_000 })
    await expect(ping).toHaveAttribute('data-ping', String(PAYS_FRANKFURT))
    await expect(ping.locator('circle')).toHaveCount(2)
    const stroke = await ping
      .locator('circle')
      .first()
      .evaluate((el) => getComputedStyle(el).stroke)
    const core = await page.evaluate(() => {
      const probe = document.createElement('i')
      probe.style.color = 'color-mix(in srgb, var(--rx-core-line) 70%, var(--dh-ink))'
      document.body.append(probe)
      const color = getComputedStyle(probe).color
      probe.remove()
      return color
    })
    expect(stroke, 'in the Core blue, lifted towards the ink so it reads over the discs').toBe(core)
    const spot = await ping.evaluate((g) => {
      const box = g.getBoundingClientRect()
      const frame = g.closest('svg')!.getBoundingClientRect()
      return {
        x: (box.x + box.width / 2 - frame.x) / frame.width,
        y: (box.y + box.height / 2 - frame.y) / frame.height,
      }
    })
    expect(spot.x, 'over central Europe').toBeGreaterThan(0.4)
    expect(spot.x).toBeLessThan(0.6)
    expect(spot.y).toBeLessThan(0.4)
    await expect(ping, 'and it is gone once it has faded').toHaveCount(0, { timeout: 15_000 })
  })

  test('draws no ping with reduced motion, and none for a payee Radar’s list does not hold @RA-01', async ({
    page,
  }) => {
    await page.goto('/')
    const map = page.locator('[data-map="nodes"]')
    await expect(map.locator('circle.mn').first()).toBeVisible()
    await settled(page)
    // The recorded tip pays a masternode the recorded list does not have.
    await page.waitForTimeout(6_000)
    await expect(map.locator('[data-ping]')).toHaveCount(0)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await showBlock(page, PAYS_FRANKFURT)
    await page.waitForTimeout(4_000)
    await expect(map.locator('[data-ping]')).toHaveCount(0)
  })

  test('says each source once in the hero, and a figure shows its own on hover and on focus @IN-09 @IN-01', async ({
    page,
  }) => {
    await page.goto('/')
    const core = page.locator('[data-pulse="core"]')
    await expect(core).toContainText('2,570,085')
    const line = page.locator('.rx-hero [data-section-sources]')
    await expect(line).toHaveCount(1)
    for (const source of ['radar', 'dapi', 'sdk']) {
      await expect(line.locator(`[data-source="${source}"]`)).toHaveCount(1)
      await expect(line.locator(`[data-source="${source}"]`)).toBeVisible()
    }
    await expect(line.locator('[data-source="sdk"]')).toHaveAttribute('data-proved', 'true')
    await settled(page)
    await expect(page.locator(`.rx-hero ${RESTING_MARKS}`)).toHaveCount(3)

    const own = ownMarkOf(core)
    await expect(own.locator('[data-source="dapi"]')).toHaveCount(1)
    await expectTucked(own)
    await core.hover()
    await expectShown(own)
    await page.mouse.move(0, 0)
    await expectTucked(own)
    await core.getByRole('link').focus()
    await expectShown(own)
    const platform = page.locator('[data-pulse="platform"]')
    await platform.getByRole('link').focus()
    await expectShown(ownMarkOf(platform))
    await expect(ownMarkOf(platform).locator('[data-source="sdk"]')).toHaveAttribute(
      'data-proved',
      'true',
    )
  })

  test('no source mark looks out of date after the page has been open for five minutes @IN-09', async ({
    page,
  }) => {
    await pinClockAfterCrawl(page, 3 * 60_000)
    await page.goto('/')
    await expect(page.locator('[data-pulse="platform"]')).toContainText(/Epoch \d+/)
    await expect(page.getByRole('table', { name: 'Pending transactions' })).toBeVisible()
    await settled(page)
    await page.clock.fastForward(5 * 60_000)
    await settled(page)
    const mark = (within: string, source: string) =>
      page.locator(`${within} [data-section-sources] [data-source="${source}"]`)
    await expect(mark('.rx-hero', 'radar')).toHaveAttribute('data-state', 'ok')
    await expect(mark('.rx-hero', 'dapi')).toHaveAttribute('data-state', 'ok')
    await expect(mark('.rx-hero', 'sdk')).toHaveAttribute('data-state', 'proof')
    await expect(page.locator('.rx-hero [data-state="stale"]')).toHaveCount(0)
    // Hyphen's recorded figures are 72 blocks below the recorded tip, so its mark is rightly out of date here.
    await expect(mark('#core', 'dapi')).toHaveAttribute('data-state', 'ok')
    await expect(mark('#platform', 'pe')).toHaveAttribute('data-state', 'ok')
  })

  test('lists the latest Core blocks and pending transactions, each opening its page @HY-03 @IN-01', async ({
    page,
  }) => {
    await page.goto('/')
    const blocks = page.getByRole('table', { name: 'Latest Core blocks' })
    await expect(blocks.locator('a[href="/block/2570085"]').first()).toBeVisible()
    await expect(page.getByRole('table', { name: 'Pending transactions' })).toBeVisible()
    const link = blocks.locator('a[href="/block/2570085"]').first()
    await link.focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/block\/2570085/)
  })

  test('shows height, difficulty, hash rate, supply and size, each once @HY-01', async ({
    page,
  }) => {
    await page.goto('/')
    await expect(page.locator('[data-pulse="core"]')).toContainText('2,570,085')
    const headline = page.locator('[data-headline]')
    await expect(headline).toContainText('Difficulty')
    // 106,426,839.80 × 2³² ÷ 150 s
    await expect(headline.locator('[data-hashrate]')).toContainText('3.05 PH/s')
    await expect(headline.locator('[data-hashrate]')).toContainText('Estimated from the difficulty')
    await expect(headline).toContainText('Circulating supply')
    await expect(headline).toContainText('Blockchain size')
    await expect(headline).not.toContainText('2,570,085')
    await expect(page.locator('[data-pulse="core"]')).toHaveCount(1)
  })

  test('puts the height and difficulty on the page as soon as DAPI answers @HY-01', async ({
    page,
  }) => {
    await page.goto('/')
    await expect(page.locator('[data-pulse="core"]')).toContainText('2,570,085')
    await expect(page.locator('[data-headline]')).toContainText(/Difficulty.*106,426,839\.80/)
  })

  test('opens a block from search by height @IN-10', async ({ page }) => {
    await page.goto('/')
    await page.locator('.rx-hero [data-palette-trigger]').click()
    await page.locator('[data-palette] input').fill('2570085')
    await page
      .getByRole('option', { name: /Core block 2,570,085/ })
      .first()
      .click()
    await expect(page).toHaveURL(/\/block\/2570085/)
  })

  test('says there is no match for nonsense @IN-10', async ({ page }) => {
    await page.goto('/search?q=hello+nobody')
    await expect(page.getByText(/No match|no results|Nothing found/i).first()).toBeVisible()
  })

  test('shows the current height and no stopped-updates notice while the connection is up @IN-15', async ({
    page,
  }) => {
    await page.goto('/')
    await expect(page.locator('[data-pulse="core"]')).toContainText('2,570,085')
    await expect(page.locator('[data-live-notice]')).toHaveCount(0)
    await expect(page.locator('.rx-hero [data-section-sources] [data-source="dapi"]')).toBeVisible()
  })

  test('says live updates stopped when the connection is cut, and clears once it is back @IN-15', async ({
    page,
  }) => {
    await page.goto('/')
    await expect(page.locator('[data-pulse="core"]')).toContainText('2,570,085')
    await expect(page.locator('[data-live-notice]')).toHaveCount(0)

    await page.evaluate(() =>
      (window as unknown as RadarFixtureWindow).__radarFixtures.breakLiveConnection(),
    )
    const notice = page.locator('[data-live-notice]')
    await expect(notice).toContainText('Live updates have stopped.')

    await notice.getByRole('button', { name: 'Try again' }).click()
    await expect(notice).toContainText('Live updates have stopped.')

    await page.evaluate(() =>
      (window as unknown as RadarFixtureWindow).__radarFixtures.restoreLiveConnection(),
    )
    await expect(notice).toHaveCount(0)
    await expect(page.locator('[data-pulse="core"]')).toContainText('2,570,085')
  })

  test('reads the Core figures again when a new block arrives @HY-01', async ({ page }) => {
    await page.goto('/')
    const difficulty = page.locator('[data-headline] .rx-fig').filter({ hasText: /^\s*Difficulty/ })
    await expect(difficulty).toContainText(/\d/)
    await expect(difficulty).not.toHaveAttribute('aria-busy', 'true')
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (window as unknown as RadarFixtureWindow).__radarQueryClient.getQueryData([
              'mainnet',
              'dapi',
              'tip',
            ]) !== undefined,
        ),
      )
      .toBe(true)
    const shown = (await difficulty.locator('.rx-fig__value').innerText()).trim()

    await page.evaluate(() => {
      const w = window as unknown as RadarFixtureWindow
      const original = w.__radarCore.status.bind(w.__radarCore)
      w.__radarCore.status = async (net, signal) => {
        const read = await original(net, signal)
        return {
          ...read,
          height: (read.height ?? 0) + 1,
          data: { ...read.data, blocks: read.data.blocks + 1, difficulty: 123_456_789.5 },
        }
      }
      const key = ['mainnet', 'dapi', 'tip']
      const tip = w.__radarQueryClient.getQueryData(key)!
      w.__radarQueryClient.setQueryData(key, {
        ...tip,
        height: tip.data.height + 1,
        data: { ...tip.data, height: tip.data.height + 1 },
      })
    })

    await expect(difficulty.locator('.rx-fig__value')).toHaveText('123,456,789.50')
    expect(shown).not.toBe('123,456,789.50')
    await expect(page.locator('#core [data-section-sources] [data-source="dapi"]')).toHaveAttribute(
      'data-state',
      'ok',
    )
  })

  test('keeps the Core height and ChainLock in the header while scrolling @IN-15', async ({
    page,
  }) => {
    await page.goto('/')
    const tip = page.locator('[data-header-tip]')
    await expect(tip).toContainText('2,570,085')
    await expect(tip.locator('.rx-hdrtip__lock')).toBeVisible()
    await page.getByRole('heading', { name: 'Dash Platform' }).scrollIntoViewIfNeeded()
    await expect(tip).toBeInViewport()
    await expect(tip).toContainText('2,570,085')
    await page.goto('/status')
    await expect(page.locator('[data-header-tip]')).toContainText('2,570,085')
  })

  test('qualifies Live as soon as the browser goes offline, and recovers @IN-15', async ({
    page,
    context,
  }) => {
    // The hero word is Live only while the crawl it sits over is fresh.
    await pinClockAfterCrawl(page, 3 * 60_000)
    await page.goto('/')
    await expect(page.locator('[data-pulse="core"]')).toContainText('2,570,085')
    const word = page.locator('[data-live-word]')
    const tip = page.locator('[data-header-tip]')
    await expect(word).toHaveText('Live')
    await expect(tip).toHaveAttribute('data-connection', 'live')

    await context.setOffline(true)
    await expect(word).toHaveText(/^Stopped since \d\d:\d\d$/)
    await expect(tip).toHaveAttribute('data-connection', 'stopped')
    await expect(tip).toContainText('Stopped since')
    await expect(tip.locator('.rx-hdrtip__state:visible, .rx-hdrtip__short:visible')).toContainText(
      'Stopped',
    )
    await expect(page.locator('#core .rx-live')).toContainText('Stopped since')

    await context.setOffline(false)
    await expect(word).toHaveText('Live')
    await expect(tip).toHaveAttribute('data-connection', 'live')
    await expect(page.locator('#core .rx-live')).toContainText('Live')
  })

  test('does not say Live while the live connection is cut @IN-15', async ({ page }) => {
    await pinClockAfterCrawl(page, 3 * 60_000)
    await page.goto('/')
    await expect(page.locator('[data-pulse="core"]')).toContainText('2,570,085')
    await expect(page.locator('[data-live-word]')).toHaveText('Live')
    await page.evaluate(() =>
      (window as unknown as RadarFixtureWindow).__radarFixtures.breakLiveConnection(),
    )
    await expect(page.locator('[data-live-word]')).not.toHaveText('Live')
    await expect(page.locator('[data-header-tip]')).toHaveAttribute(
      'data-connection',
      /reconnecting|polling|stopped/,
    )
    await page.evaluate(() =>
      (window as unknown as RadarFixtureWindow).__radarFixtures.restoreLiveConnection(),
    )
    await expect(page.locator('[data-live-word]')).toHaveText('Live')
  })

  test('fits the circulating supply and its USD companion inside the card at every width @HY-01', async ({
    page,
  }) => {
    for (const width of [1440, 1180, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/')
      const supply = page
        .locator('[data-headline] .rx-fig')
        .filter({ hasText: 'Circulating supply' })
      await expect(supply.locator('.rx-fiat')).toBeVisible()
      await settled(page)
      const fits = await supply.evaluate((card) => {
        const box = card.getBoundingClientRect()
        return [...card.querySelectorAll('.rx-fig__value, .rx-amt, .rx-fiat')].every((el) => {
          const r = el.getBoundingClientRect()
          return r.left >= box.left - 0.5 && r.right <= box.right + 0.5
        })
      })
      expect(fits, `supply card at ${width}px`).toBe(true)
    }
  })

  test('names each source once for the Dash Core section, with no mark on a card @IN-09', async ({
    page,
  }) => {
    await page.goto('/')
    await expect(page.locator('[data-headline] .rx-fig')).toHaveCount(4)
    await expect(page.getByRole('table', { name: 'Pending transactions' })).toBeVisible()
    const line = page.locator('#core [data-section-sources]')
    await expect(line.locator('[data-source="hyphen"]')).toHaveCount(1)
    await expect(line.locator('[data-source="dapi"]')).toHaveCount(1)
    await settled(page)
    await expect(page.locator(`#core ${RESTING_MARKS}`)).toHaveCount(2)
    await expect(page.locator(`#platform ${RESTING_MARKS}`)).toHaveCount(1)
    await expect(page.locator('.rx-home .rx-card__head [data-source]')).toHaveCount(0)
  })

  test('works on testnet @IN-16 @HY-19', async ({ page }) => {
    await page.goto('/?network=testnet')
    await expect(page.locator('[data-pulse="core"]')).toContainText('1,589,232')
    await expect(page.locator('[data-network-switch]')).toHaveAttribute('data-kind', 'test')
    await expect(page.locator('[data-headline]')).toContainText('Best ChainLock')
    await expect(page.locator('[data-hyphen-lag]')).toContainText(
      /Testnet index is behind the chain/,
    )
  })

  test('keeps the tab bar below the content on a phone @HY-18', async ({ page }, testInfo) => {
    test.skip(!testInfo.project.name.startsWith('phone'), 'phone only')
    await page.goto('/')
    const bar = page.locator('[data-shell-bar]')
    await expect(bar).toBeVisible()
    await page.getByRole('heading', { name: 'Dash Core' }).scrollIntoViewIfNeeded()
    await expect(page.locator('[data-pulse="core"]')).toBeVisible()
  })
})

test.describe('Home on a phone', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) > 600, 'phone layout only')

  for (const [name, path, locked] of [
    ['mainnet', '/', true],
    ['testnet', '/?network=testnet', false],
  ] as const) {
    for (const width of [320, 390, 430]) {
      test(`shows the Core height and its lock state above the tab bar at ${width} px on ${name} @HY-18 @IN-01 @HY-01 @HY-19`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 844 })
        await page.goto(path)
        const core = page.locator('[data-pulse="core"]')
        await expect(core.locator('.rx-tick')).toContainText(/\d/)
        await expect(core.locator('.rx-fig__note time')).toHaveText(/\S/)
        await settled(page)
        expect(await page.evaluate(() => window.scrollY)).toBe(0)
        const barTop = 844 - (await tabBarHeight(page))
        for (const part of [
          core,
          core.locator('.rx-fig__value'),
          core.locator('.rx-fig__note'),
          ...(locked ? [core.locator('.rx-ok')] : []),
        ]) {
          const box = await part.boundingBox()
          expect(box, 'the Core figure is laid out').not.toBeNull()
          expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(barTop)
        }
      })
    }
  }

  for (const width of [320, 390, 430]) {
    test(`keys the map beside the masternode count, under the map and inside the screen at ${width} px @HY-18`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 })
      await page.goto('/')
      const legend = page.locator('.rx-maplegend')
      await expect(legend.locator('.rx-maplegend__sum')).toContainText(/masternodes in/)
      await settled(page)
      const filled = legend.locator('.rx-maplegend__key').first().locator('i.d')
      const hollow = legend.locator('.rx-maplegend__key--other i.d--all')
      await expect(filled).toBeVisible()
      await expect(hollow).toBeVisible()
      await expect(legend.locator('.rx-maplegend__key--other')).toContainText(/\S/)
      await expect(legend.locator('.rx-maplegend__key--other .rx-maplegend__long')).toBeHidden()
      const sum = await legend.locator('.rx-maplegend__sum').boundingBox()
      const dot = await filled.boundingBox()
      expect(Math.abs(dot!.y + dot!.height / 2 - (sum!.y + sum!.height / 2))).toBeLessThan(8)
      const other = await hollow.boundingBox()
      const follows = other!.x > sum!.x || other!.y > sum!.y + sum!.height / 2
      expect(follows, 'the hollow key follows the count, on its line or the next').toBe(true)
      const box = await legend.boundingBox()
      expect(box!.x + box!.width).toBeLessThanOrEqual(width)
      const map = await page.locator('.rx-hero__map .rx-map').boundingBox()
      expect(box!.y, 'the key sits under the map, not over it').toBeGreaterThanOrEqual(
        map!.y + map!.height - 1,
      )
    })
  }

  test('puts the Core figures before the Core lists @HY-01', async ({ page }) => {
    await page.goto('/')
    await settled(page)
    const supply = await page.getByText('Circulating supply').boundingBox()
    const lists = await page.locator('#core .rx-home__lists').boundingBox()
    expect(supply?.y ?? Infinity).toBeLessThan(lists?.y ?? 0)
  })

  for (const width of [320, 390, 430]) {
    for (const [name, path] of [
      ['mainnet', '/'],
      ['testnet', '/?network=testnet'],
    ] as const) {
      test(`keeps the brand whole in every connection state at ${width} px on ${name} @HY-18 @IN-15`, async ({
        page,
        context,
      }) => {
        await page.setViewportSize({ width, height: 800 })
        await page.goto(path)
        const tip = page.locator('[data-header-tip]')
        const lockup = page.locator('[data-shell-bar] .rx-brand')
        const whole = async (state: string) => {
          const box = await lockup.boundingBox()
          const [scroll, client] = await lockup.evaluate((el) => [el.scrollWidth, el.clientWidth])
          expect(box?.width ?? 0, `${state}: brand width`).toBeGreaterThanOrEqual(36)
          expect(scroll, `${state}: brand is not clipped`).toBeLessThanOrEqual(client)
        }
        await expect(tip).toHaveAttribute('data-connection', 'live')
        await whole('live')

        await page.evaluate(() =>
          (window as unknown as RadarFixtureWindow).__radarFixtures.breakLiveConnection(),
        )
        await expect(tip).toHaveAttribute('data-connection', /reconnecting|polling/)
        await whole('retrying')

        await context.setOffline(true)
        await expect(tip).toHaveAttribute('data-connection', 'stopped')
        await whole('stopped')
        await expect(tip.locator('[data-live-state]')).toContainText(/stopped/)
      })
    }
  }
})
