import type { Page } from '@playwright/test'
import { expectAccessible } from '../helpers/a11y'
import { answerAsUnmined } from '../helpers/fixtures'
import { settled as pageSettled } from '../helpers/settled'
import { expect as baseExpect, test } from '../helpers/test'

const expect = baseExpect.configure({ timeout: 15_000 })

const TRANSFER = '8acce06e01135b73f1acc26c8cb1084917e9bcf4a83ef1d1068df96a7c427a90'
const NO_SUCH = '0000000000000000000000000000000000000000000000000000000000000001'
const ASSET_LOCK = '2972859ef7fdc7a52397b7f844d69888414e22dcaa2be2b6e432a81c7b812cf6'
const MNHF = '46a47fe65c9fd29e9379f3f74020df33dabb1d4095c8da6b1fa05e508b74a491'

/** Insight's recording says this transfer is locked, and Insight may second a lock: a spec about a lone claim takes it away. */
const withoutInsight = (page: Page) =>
  page.addInitScript(() => sessionStorage.setItem('radar.fixture.down', '["insight"]'))

const PAYLOADS: { name: string; txid: string; kind: string; shows: string }[] = [
  {
    name: 'a coinbase payload',
    txid: 'ea25cc59f4fe3a7bac8873d0a722d995eb5ea37b47f1f83511bf2f1e888daae9',
    kind: 'cbTx',
    shows: 'Masternode list root',
  },
  {
    name: 'a quorum commitment',
    txid: '4fa48aca80dfcf1e7fa0c59eb36e15ae7470195d79185a0b9fd3f4e5c10be76b',
    kind: 'qcTx',
    shows: 'Null commitment',
  },
  {
    name: 'a masternode registration',
    txid: 'af68cf8494b8064085187efbb933c3a58b189ec9ef770510db7d791ea8d45251',
    kind: 'proRegTx',
    shows: 'Collateral',
  },
  {
    name: 'a masternode service update',
    txid: 'e788264d6b8e02fbb029503c43d568093e73d0119f639102410db46cc822eb51',
    kind: 'proUpServTx',
    shows: 'New service address',
  },
  {
    name: 'a masternode registrar update',
    txid: '188e7232b8f73723bb3d893a9ffd84cbdce20f859f4d42c312fad559a9fb11b7',
    kind: 'proUpRegTx',
    shows: 'New operator key',
  },
  {
    name: 'a masternode revocation',
    txid: '9f827f91edb38bffff9f4a324cde6f6c071f25d500e343401e99d028e8cb17d4',
    kind: 'proUpRevTx',
    shows: 'Reason',
  },
  {
    name: 'an asset lock',
    txid: '2972859ef7fdc7a52397b7f844d69888414e22dcaa2be2b6e432a81c7b812cf6',
    kind: 'assetLockTx',
    shows: 'Credited on Platform',
  },
  {
    name: 'an asset unlock',
    txid: '5d0c5900e0e0d260c7b952f2cf0496d274d538c755b1f56e21a72f42c315a63a',
    kind: 'assetUnlockTx',
    shows: 'Withdrawal index',
  },
]

/** A ProUpRegTx whose block is ChainLocked, with no InstantSend lock in DAPI's answer. */
const NEVER_LOCKED = '188e7232b8f73723bb3d893a9ffd84cbdce20f859f4d42c312fad559a9fb11b7'
const REVOCATION = '9f827f91edb38bffff9f4a324cde6f6c071f25d500e343401e99d028e8cb17d4'
const COINBASE = 'ff1ebb495704b3ef38bc23c85076b3282af81bcc564c8aea492b0413ab290328'
const PROREG = 'af68cf8494b8064085187efbb933c3a58b189ec9ef770510db7d791ea8d45251'
/** Block 2,574,458: one input and one bare OP_RETURN output of 0 DASH. Hyphen's txType is "data". */
const DATA_ONLY = '05ae6f4ccbb3faa242da965f1dc33ee73f63527ef9c9c896184dc2c22829b1cc'
const TESTNET_TRANSFER = '92fe2c05fde07f7cb7d1e2189b352e2003f76b536e6b81d78458ac096c1e9cf6'

test.describe('Transaction page', () => {
  test('shows the fee, flow and both lists, with no settlement section once ChainLocked @IN-05', async ({
    page,
  }) => {
    await page.goto(`/tx/${TRANSFER}`)
    await expect(page.getByRole('heading', { level: 1, name: /Transaction/ })).toBeVisible()
    await expect(page.getByText('Fee').first()).toBeVisible()
    await expect(page.locator('#flow')).toBeVisible()
    await expect(
      page.locator('.rx-rec__meta').getByText('ChainLocked', { exact: true }),
    ).toBeVisible()
    await expect(page.locator('#settlement')).toHaveCount(0)
    await expect(page.locator('[data-step]')).toHaveCount(0)
    await expect(
      page.getByRole('navigation', { name: 'On this page' }).getByRole('link', {
        name: 'Settlement',
      }),
    ).toHaveCount(0)
    await expect(page.locator('#in-0')).toBeVisible()
    await expect(page.locator('#out-0')).toBeVisible()
    await expect(page.locator('[data-source="dapi"]').first()).toBeVisible()
    await expectAccessible(page)
  })

  test('calls a transaction that only carries OP_RETURN data “Data”, not a payment @IN-05', async ({
    page,
  }) => {
    await page.goto(`/tx/${DATA_ONLY}`)
    const badge = page.locator('.rx-rec__kicker .rx-type').first()
    await expect(badge).toHaveAttribute('data-type', 'data')
    await expect(badge).toHaveText('Data')
    await expect(page.locator('#out-0')).toBeVisible()
  })

  test('calls a CoinJoin mix “CoinJoin”, not a payment, and says why it pays no fee @IN-05', async ({
    page,
  }) => {
    await page.goto(`/tx/${TRANSFER}`)
    const badge = page.locator('.rx-rec__kicker .rx-type').first()
    await expect(badge).toHaveAttribute('data-type', 'coinjoin')
    await expect(badge).toHaveText('CoinJoin')
    const note = page.locator('[data-coinjoin-note]')
    await expect(note).toContainText('A CoinJoin mix.')
    await expect(note).toContainText('without a fee')
    await expect(page.locator('.rx-kpis')).toContainText('CoinJoin mixes pay none')
    await expectAccessible(page)
  })

  test('labels the CoinJoin mixes in a block’s transaction list @IN-04', async ({ page }) => {
    await page.goto('/block/2570010')
    const badge = page
      .locator(`a[href="/tx/${TRANSFER}"]`)
      .first()
      .locator('xpath=ancestor::*[.//*[contains(@class, "rx-type")]][1]')
      .locator('.rx-type')
    await expect(badge).toHaveAttribute('data-type', 'coinjoin')
    await expect(page.locator('.rx-type[data-type="coinjoin"]').first()).toHaveText('CoinJoin')
  })

  test('opens at an output named in the link @IN-05', async ({ page }) => {
    await page.goto(`/tx/${TRANSFER}#out-1`)
    const row = page.locator('#out-1')
    await expect(row).toBeVisible()
    await expect(row).toHaveAttribute('data-anchor', 'on')
  })

  test('copies the transaction id with feedback @IN-14', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => undefined)
    await page.goto(`/tx/${TRANSFER}`)
    const copy = page.locator('.rx-rec__meta').getByRole('button', { name: /Copy/ }).first()
    await copy.click()
    await expect(copy).toHaveClass(/is-done/)
    await expect(page.getByRole('status').filter({ hasText: 'Copied' })).toBeAttached()
  })

  test('flips the flow to a table on request @HY-07', async ({ page }) => {
    await page.goto(`/tx/${TRANSFER}`)
    await page.getByRole('button', { name: /Show as a table/ }).click()
    const table = page.locator('#flow').getByRole('table').first()
    await expect(table).toBeVisible()
    await expect(table.getByRole('link').first()).toHaveAttribute('href', /^\/address\/X\w{33}$/)
  })

  test('links the address labels in the value flow diagram to their address pages @HY-07', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/tx/${TRANSFER}`)
    const svg = page.locator('#flow svg.rx-flow')
    await expect(svg).toBeVisible()
    await expect(svg).toHaveAttribute('role', 'group')
    const label = svg.locator('a[href^="/address/"]').first()
    await expect(label).toBeVisible()
    await expect(label).toHaveText(/^(#\d+ )?X\w{5}…\w{4}/)
    const href = (await label.getAttribute('href'))!
    expect(href).toMatch(/^\/address\/X\w{33}$/)
    await label.click()
    await expect(page).toHaveURL(new RegExp(`${href}$`))
  })

  for (const p of PAYLOADS) {
    test(`explains ${p.name} @HY-07 @IN-05`, async ({ page }) => {
      await page.goto(`/tx/${p.txid}`)
      const payload = page.locator(`[data-payload="${p.kind}"]`)
      await expect(payload).toBeVisible()
      await expect(payload).toContainText(p.shows)
    })
  }

  test('cuts a payload hash in the middle on a phone and keeps the txid whole @IN-05', async ({
    page,
  }) => {
    const phone = (page.viewportSize()?.width ?? 1000) <= 640
    await page.goto(`/tx/${PAYLOADS[0]!.txid}`)
    const payload = page.locator('[data-payload="cbTx"]')
    await expect(payload).toContainText('Masternode list root')
    await expect(page.locator('.rx-rec__meta .rx-hash[data-display="full"] code')).toHaveText(
      PAYLOADS[0]!.txid,
    )
    const cuts = payload.locator('.rx-hash-toggle')
    if (!phone) {
      await expect(cuts).toHaveCount(0)
      return
    }
    await expect(cuts.first()).toHaveText(/^[0-9a-f]{8}…[0-9a-f]{6}$/)
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)
  })

  for (const [name, url] of [
    ['a quorum commitment', `/tx/${PAYLOADS[1]!.txid}`],
    ['a hard-fork signal', `/tx/${MNHF}?network=testnet`],
  ] as const) {
    test(`gives ${name} a zero fee and no value ribbon @HY-07`, async ({ page }) => {
      await page.goto(url)
      const fee = page.locator('.rx-stat').filter({ hasText: /^Fee/ })
      await expect(fee).toContainText('0 duffs a byte')
      await expect(fee).not.toContainText('Show all inputs')
      const flow = page.locator('#flow')
      await expect(flow).toContainText('No value moves in this transaction')
      await expect(flow.locator('svg.rx-flow')).toHaveCount(0)
      await expect(flow).not.toContainText('Credit pool')
    })
  }

  test('keeps the credit-pool ribbon on an asset unlock @HY-07', async ({ page }) => {
    await page.goto('/tx/5d0c5900e0e0d260c7b952f2cf0496d274d538c755b1f56e21a72f42c315a63a')
    await expect(page.locator('#flow svg.rx-flow')).toBeAttached()
    await expect(page.locator('#flow')).toContainText('Credit pool')
  })

  test('puts a no-break space between the size and its unit @IN-05', async ({ page }) => {
    await page.goto(`/tx/${TRANSFER}`)
    await expect(page.locator('.rx-kpis')).toContainText(/[\d,]+\u00a0bytes/)
  })

  test('puts a no-break space between every amount and its unit @IN-05', async ({ page }) => {
    await page.goto(`/tx/${TRANSFER}`)
    await expect(page.locator('#io')).toBeVisible()
    const run = await page.locator('main').evaluate((main) => {
      const text = (main as HTMLElement).innerText
      return text.match(/\d(DASH|tDASH|mDASH|µDASH|duffs|bytes|kB|MB)\b/g) ?? []
    })
    expect(run, 'a value running into its unit').toEqual([])
  })

  test('explains a hard-fork signal on testnet @HY-07 @IN-16 @HY-19', async ({ page }) => {
    await page.goto(`/tx/${MNHF}?network=testnet`)
    await expect(page.locator('[data-payload="mnhfTx"]')).toContainText('Version bit')
  })

  test('says a transaction is not there and offers the other network @IN-05 @IN-16', async ({
    page,
  }) => {
    await page.goto(`/tx/${NO_SUCH}`)
    await expect(page.getByText('Not found on Mainnet')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Search Testnet' })).toBeVisible()
  })

  test('links a spent output to the transaction that spent it, at its input @IN-05', async ({
    page,
  }) => {
    await page.goto(`/tx/${REVOCATION}#out-0`)
    const link = page.locator('#out-0').getByRole('link', { name: /^in [0-9a-f]{4}…[0-9a-f]{4}/ })
    await expect(link).toBeVisible()
    await expect(link).toHaveAttribute(
      'href',
      '/tx/a1782604010574eeafc6c667602a6826832a6a9e3d9752b8b559a4732ea32cee#in-0',
    )
    await expectAccessible(page)
  })

  test('gives each coinbase output the state its address’s current list backs @HY-07 @IN-05', async ({
    page,
  }) => {
    await page.goto(`/tx/${COINBASE}`)
    await expect(page.locator('#out-1')).toContainText('Unspendable')
    await expect(page.locator('#out-0 [data-spend="spent"]')).toBeVisible()
    await expect(page.locator('#out-2 [data-spend="unspent"]')).toBeVisible()
    await expect(page.locator('#io [data-spend="unknown"]')).toHaveCount(0)
    await expect(page.locator('#out-0')).not.toContainText('finding where')
  })

  test('shows a mined, ChainLocked transaction’s block and time in its figures, with no settlement steps @HY-07', async ({
    page,
  }) => {
    await page.goto(`/tx/${PROREG}`)
    const mined = page.locator('.rx-kpis .rx-stat').filter({ hasText: /^Mined/ })
    await expect(mined).toContainText(/2026/)
    await expect(mined.getByRole('link', { name: /^block [\d,]+$/ })).toHaveAttribute(
      'href',
      /^\/block\/[0-9a-f]{64}$/,
    )
    await expect(
      page.locator('.rx-rec__meta').getByText('ChainLocked', { exact: true }),
    ).toBeVisible()
    await expect(page.locator('#io')).toBeVisible()
    await expect(page.locator('#settlement')).toHaveCount(0)
    await expect(page.locator('[data-step]')).toHaveCount(0)
    await expect(page.locator('[data-received-note]')).toHaveCount(0)
    await expect(page.locator('main')).not.toContainText('Mempool arrival times')
    await expect(page.locator('main')).not.toContainText('How it settled')
    await expect(page.locator('main')).not.toContainText('not recorded')
  })

  test('shows a step green only if it happened, and a lock still being checked neither green nor amber @HY-07', async ({
    page,
  }) => {
    await withoutInsight(page)
    await answerAsUnmined(page, TRANSFER, { instantLocked: true, otherNodesLocked: false })
    await page.goto(`/tx/${TRANSFER}`)
    const settled = page.locator('#settlement')
    await expect(settled.getByRole('heading', { name: 'Settlement' })).toBeVisible()
    await expect(
      settled
        .locator('[data-step="instantsend"]')
        .getByText('checking the lock with a second source'),
    ).toBeVisible()
    const look = (name: string) =>
      settled.locator(`[data-step="${name}"]`).evaluate((el) => {
        const node = getComputedStyle(el.querySelector('.rx-life__node')!)
        const line = getComputedStyle(el, '::after')
        return {
          state: el.getAttribute('data-state'),
          dot: node.backgroundColor,
          ring: node.borderTopColor,
          line: line.backgroundColor,
        }
      })
    const amber = await page.evaluate(() => {
      const probe = document.createElement('span')
      probe.style.color = 'var(--dh-warn)'
      document.body.append(probe)
      const color = getComputedStyle(probe).color
      probe.remove()
      return color
    })
    const instant = await look('instantsend')
    const seen = await look('seen')
    const mined = await look('mined')
    expect(instant.state).toBe('pending')
    expect(seen.state).toBe('done')
    expect(mined.state).toBe('future')
    expect(seen.ring, 'a step that happened is filled').toBe(seen.dot)
    expect(instant.dot, 'a lock being checked has no green dot').not.toBe(seen.dot)
    expect(instant.ring, 'nor a green ring').not.toBe(seen.dot)
    expect(instant.ring, 'nor an amber one').not.toBe(amber)
    expect(instant.ring, 'the step in progress is ringed, unlike one still to come').not.toBe(
      mined.ring,
    )
    expect(instant.line, 'nor a green line').not.toBe(seen.dot)
    expect(seen.line, 'and the line into it is not green either').not.toBe(seen.dot)
    await expect(settled.locator('[data-state="claimed"]')).toHaveCount(0)
  })

  test('shows no InstantSend state and no settlement steps once the block is ChainLocked @IN-05 @HY-07', async ({
    page,
  }) => {
    for (const txid of [REVOCATION, ASSET_LOCK, TRANSFER, NEVER_LOCKED]) {
      await page.goto(`/tx/${txid}`)
      await expect(
        page.locator('.rx-rec__meta').getByText('ChainLocked', { exact: true }),
      ).toBeVisible()
      await expect(page.locator('#io')).toBeVisible()
      await expect(page.locator('#settlement')).toHaveCount(0)
      await expect(page.locator('[data-step]')).toHaveCount(0)
      await expect(page.locator('main').getByText(/InstantSend/)).toHaveCount(0)
      await expect(page.locator('main').getByText(/not known/)).toHaveCount(0)
    }
    await expectAccessible(page)
  })

  test('says a pending transaction is InstantSend locked once a second node agrees @IN-05 @HY-07', async ({
    page,
  }) => {
    await answerAsUnmined(page, TRANSFER, { instantLocked: true })
    await page.goto(`/tx/${TRANSFER}`)
    await expect(page.getByText('Unconfirmed').first()).toBeVisible()
    const chip = page.locator('.rx-rec__meta [data-instant]')
    await expect(chip).toHaveAttribute('data-instant', 'locked')
    await expect(chip.getByText('InstantSend locked', { exact: true })).toBeVisible()
    const step = page.locator('#settlement [data-step="instantsend"]')
    await expect(step).toHaveAttribute('data-state', 'done')
    await expect(step.getByText('masternodes locked its inputs; final from here')).toBeVisible()
    await expect(page.locator('[data-claim="one-node"]')).toHaveCount(0)
    await expect(page.locator('#settlement [data-step="mined"]')).toHaveAttribute(
      'data-state',
      'future',
    )
    await expectAccessible(page)
  })

  test('reads a lock only one node reports as InstantSend still being checked, not as locked @IN-05 @HY-07', async ({
    page,
  }) => {
    await withoutInsight(page)
    await answerAsUnmined(page, TRANSFER, { instantLocked: true, otherNodesLocked: false })
    await page.goto(`/tx/${TRANSFER}`)
    await expect(page.getByText('Unconfirmed').first()).toBeVisible()
    const chip = page.locator('.rx-rec__meta [data-instant]')
    await expect(chip).toHaveAttribute('data-instant', 'claimed')
    await expect(chip).not.toHaveAttribute('data-claim')
    await expect(chip).toHaveAttribute('title', 'checking the lock with a second source')
    const shown = chip.locator('[data-tone]').locator('visible=true')
    await expect(shown).toHaveCount(1)
    await expect(shown).toHaveText('InstantSend')
    await expect(shown).toHaveAttribute('data-tone', 'neutral')
    const step = page.locator('#settlement [data-step="instantsend"]')
    await expect(step).toHaveAttribute('data-state', 'pending')
    await expect(step.getByText('checking the lock with a second source')).toBeVisible()
    await expect(page.locator('[data-claim="one-node"]')).toHaveCount(0)
    await expect(
      page.getByText(/InstantSend locked|reported by one node/).locator('visible=true'),
    ).toHaveCount(0)
    await expectAccessible(page)
  })

  test('takes Insight’s lock flag as the second source when no other node reports the lock @IN-05', async ({
    page,
  }) => {
    await answerAsUnmined(page, TRANSFER, { instantLocked: true, otherNodesLocked: false })
    await page.goto(`/tx/${TRANSFER}`)
    await expect(page.locator('.rx-rec__meta [data-instant]')).toHaveAttribute(
      'data-instant',
      'locked',
    )
    await expect(page.locator('#settlement [data-step="instantsend"]')).toHaveAttribute(
      'data-state',
      'done',
    )
  })

  test('moves a waiting transaction to locked without a reload, and nothing on the page moves @IN-05 @HY-07', async ({
    page,
  }) => {
    await answerAsUnmined(page, TRANSFER, { instantLocked: true, unlockedReads: 4 })
    await page.goto(`/tx/${TRANSFER}`)
    const chip = page.locator('.rx-rec__meta [data-instant]')
    const step = page.locator('#settlement [data-step="instantsend"]')
    await expect(chip).toHaveAttribute('data-instant', 'waiting')
    await expect(chip.getByText('InstantSend', { exact: true })).toBeVisible()
    await expect(step).toHaveAttribute('data-state', 'pending')
    await expect(step.getByText('waiting for the masternodes to lock it')).toBeVisible()
    // The inputs' amounts arrive after the transaction and size the figures and the flow: measure once they are in.
    await expect(page.locator('.rx-kpis')).not.toContainText('Loading inputs')
    await expect(page.locator('#flow svg').first()).toBeVisible()
    await pageSettled(page)
    const places = () =>
      page.evaluate(() => ({
        chips: [...document.querySelectorAll('.rx-rec__meta > *')]
          .slice(0, 2)
          .map((el) => Math.round(el.getBoundingClientRect().x)),
        // The last section's own rows fill in as its lookups answer, so only where it starts is compared.
        blocks: ['.rx-rec__meta', '.rx-kpis', '#settlement', '#io'].map((selector) => {
          const box = document.querySelector(selector)!.getBoundingClientRect()
          return [
            selector,
            Math.round(box.y + scrollY),
            selector === '#io' ? 0 : Math.round(box.height),
          ]
        }),
        steps: [...document.querySelectorAll('#settlement [data-step]')].map((el) =>
          Math.round(el.getBoundingClientRect().height),
        ),
      }))
    const before = await places()
    await expect(chip).toHaveAttribute('data-instant', 'waiting')

    await expect(chip).toHaveAttribute('data-instant', 'locked')
    await expect(chip.getByText('InstantSend locked', { exact: true })).toBeVisible()
    await expect(step).toHaveAttribute('data-state', 'done')
    await expect(step.getByText('masternodes locked its inputs; final from here')).toBeVisible()
    expect(await places()).toEqual(before)
    await expectAccessible(page)
  })

  test('says a pending transaction with no lock is waiting for one @IN-05', async ({ page }) => {
    await answerAsUnmined(page, TRANSFER, { instantLocked: false })
    await page.goto(`/tx/${TRANSFER}`)
    const step = page.locator('#settlement [data-step="instantsend"]')
    await expect(step).toHaveAttribute('data-state', 'pending')
    await expect(step.getByText('waiting for the masternodes to lock it')).toBeVisible()
    await expect(page.locator('.rx-rec__meta [data-instant]')).toHaveAttribute(
      'data-instant',
      'waiting',
    )
    await expect(page.locator('[data-claim="one-node"]')).toHaveCount(0)
    await expect(
      page.getByText(/InstantSend locked|reported by one node/).locator('visible=true'),
    ).toHaveCount(0)
  })

  test('shows the numeric code beside a revocation reason and says whose names they are @HY-07', async ({
    page,
  }) => {
    await page.goto(`/tx/${REVOCATION}`)
    const reason = page.locator('[data-payload="proUpRevTx"] [data-reason]')
    await expect(reason).toHaveText('Termination of service (reason 1)')
    await expect(page.locator('[data-payload="proUpRevTx"]')).toContainText(
      'Names follow Dash Core’s definitions',
    )
  })

  test('links a testnet output to the transaction that spent it, from Insight @IN-05 @IN-16 @HY-19', async ({
    page,
  }) => {
    await page.goto(`/tx/${TESTNET_TRANSFER}?network=testnet`)
    await expect(page.locator('#out-0 [data-spend="spent"]')).toBeVisible()
    await expect(page.locator('#out-0 a[href^="/tx/0666a44a"]')).toBeVisible()
    await expect(page.locator('#out-1 a[href^="/tx/85ff0299"]')).toBeVisible()
    await expect(page.locator('#io [data-spend="unknown"]')).toHaveCount(0)
    await expect(page.locator('#io [data-source="insight"]').first()).toBeVisible()
    await expect(page.getByText('Indexed by Insight').first()).toBeVisible()
  })

  test('has a single Core section navigation @IN-03', async ({ page }) => {
    await page.goto(`/tx/${TRANSFER}`)
    await expect(page.getByRole('heading', { level: 1, name: /Transaction/ })).toBeVisible()
    await expect(page.getByRole('navigation').filter({ hasText: 'Mempool' })).toHaveCount(1)
  })

  test('names every testnet amount in tDASH @IN-16', async ({ page }) => {
    await page.goto(`/tx/${TESTNET_TRANSFER}?network=testnet`)
    const kpis = page.locator('.rx-kpis')
    await expect(kpis).toContainText('tDASH to other addresses')
    const text = (await kpis.textContent()) ?? ''
    expect(text).not.toMatch(/(^|[^t])DASH/)
    expect((await page.locator('#io').textContent()) ?? '').not.toMatch(/(^|[^t])DASH/)
  })

  test('names the spender of a recent transaction’s outputs, and the one still unspent @IN-05', async ({
    page,
  }) => {
    await page.goto(`/tx/${TRANSFER}`)
    await expect(page.locator('#io [data-spend="spent"]')).toHaveCount(8)
    await expect(page.locator('#out-8 [data-spend="unspent"]')).toBeVisible()
    await expect(page.locator('#io [data-spend="unknown"]')).toHaveCount(0)
    await expect(
      page.locator('#out-0').getByRole('link', { name: /^in 653f…82a4/ }),
    ).toHaveAttribute(
      'href',
      '/tx/653ff05aacefc2c93e664f8cc41b3a71f5ab2a6b6f6315f8108de696182482a4#in-14',
    )
  })

  for (const [name, txid] of [
    ['an asset lock', ASSET_LOCK],
    ['a payment with nine outputs', TRANSFER],
  ] as const) {
    test(`keeps the flow's amounts and identities apart at every width: ${name} @HY-07`, async ({
      page,
    }) => {
      for (const width of [1440, 1100, 901]) {
        await page.setViewportSize({ width, height: 900 })
        await page.goto(`/tx/${txid}`)
        const svg = page.locator('#flow svg.rx-flow')
        await expect(svg).toBeVisible()
        const boxes = await svg
          .locator('text')
          .evaluateAll((els) =>
            els
              .map((e) => e.getBoundingClientRect())
              .map((r): [number, number, number, number] => [r.left, r.top, r.right, r.bottom]),
          )
        expect(boxes.length).toBeGreaterThan(3)
        for (let a = 0; a < boxes.length; a++) {
          for (let b = a + 1; b < boxes.length; b++) {
            const [al, at, ar, ab] = boxes[a]!
            const [bl, bt, br, bb] = boxes[b]!
            const overlaps = al < br - 0.5 && bl < ar - 0.5 && at < bb - 0.5 && bt < ab - 0.5
            expect(overlaps, `${width}px: label ${a} overlaps label ${b}`).toBe(false)
          }
        }
      }
      await page.setViewportSize({ width: 700, height: 900 })
      await expect(page.locator('#flow svg.rx-flow')).toBeHidden()
      await expect(page.locator('#flow .rx-flowsm')).toBeVisible()
    })
  }
})
