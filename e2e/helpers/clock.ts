import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'

const FIXTURES = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'apps',
  'web',
  'src',
  'test',
  'fixtures',
  'http',
)

let newest: Date | undefined

/** When the newest recorded HTTP fixture was captured: the moment fixture data is "now". */
export function fixturesRecordedAt(): Date {
  if (newest) return newest
  let latest = 0
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.name.endsWith('.json')) {
        const at = Date.parse(
          (JSON.parse(readFileSync(full, 'utf8')) as { recordedAt?: string }).recordedAt ?? '',
        )
        if (at > latest) latest = at
      }
    }
  }
  walk(FIXTURES)
  if (latest === 0) throw new Error(`no recordedAt found under ${FIXTURES}`)
  newest = new Date(latest)
  return newest
}

export async function freezeClock(page: Page, recordedAt: string | number | Date): Promise<void> {
  await page.clock.setFixedTime(new Date(recordedAt))
}

/** Starts the page's clock at the fixtures' `recordedAt`, so relative times and stale marks are stable. */
export async function pinClockToFixtures(page: Page): Promise<Date> {
  const time = fixturesRecordedAt()
  await page.clock.install({ time })
  return time
}

/**
 * Starts the page's clock at the time of Radar's recorded mainnet proposer schedule, inside the epoch the epoch
 * fixtures record, as the unit tests do. A test that needs that epoch to be in progress pins here: the newest
 * recording of all moves on whenever any fixture is recorded again.
 */
export async function pinClockToEpoch(page: Page): Promise<Date> {
  const platform = JSON.parse(
    readFileSync(path.join(FIXTURES, 'radar', 'mainnet', 'platform.json'), 'utf8'),
  ) as { body: { schedule: { ts: number } } }
  const time = new Date(platform.body.schedule.ts * 1000)
  await page.clock.install({ time })
  return time
}

/** Starts the page's clock `afterMs` past Radar's last recorded mainnet crawl, the oldest reading the home page shows. */
export async function pinClockAfterCrawl(page: Page, afterMs: number): Promise<void> {
  const summary = JSON.parse(
    readFileSync(path.join(FIXTURES, 'radar', 'mainnet', 'summary.json'), 'utf8'),
  ) as { body: { crawl: { finished: number } } }
  await page.clock.install({ time: new Date(summary.body.crawl.finished * 1000 + afterMs) })
}

/**
 * Starts the page's clock when the home page's vote-poll list was recorded (the card's own read: 100 by end date,
 * ascending, no bounds), so the polls it lists still end within the card's 30-day window. The newest recording of
 * all moves on whenever any fixture is recorded again, and can pass the last recorded poll's end.
 */
export async function pinClockToPolls(page: Page): Promise<Date> {
  const dir = path.join(FIXTURES, '..', 'sdk', 'mainnet', 'voting.votePollsByEndDate')
  const open = readdirSync(dir)
    .map(
      (f) =>
        JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as {
          args: { limit?: number; startTimeMs?: number }
          recordedAt: string
        },
    )
    .find(
      (r) =>
        r.args.limit === 100 &&
        (r.args as { orderAscending?: boolean }).orderAscending === true &&
        Object.keys(r.args).length === 2,
    )
  if (!open) throw new Error(`no open-ended vote poll recording under ${dir}`)
  const time = new Date(open.recordedAt)
  await page.clock.install({ time })
  return time
}

/**
 * Starts the page's clock when the Platform charts' longest window ("All") was recorded. Its bucket count follows the
 * days since the first block, so it is found only at the clock it was recorded at, not at the newest recording of all.
 */
export async function pinClockToCharts(page: Page): Promise<Date> {
  const dir = path.join(FIXTURES, 'pe', 'mainnet')
  const span = (f: string) => Number(/span-(\d+)h\.json$/.exec(f)?.[1] ?? 0)
  const longest = readdirSync(dir)
    .filter((f) => f.startsWith('transactions__history--'))
    .sort((a, b) => span(b) - span(a))[0]
  if (!longest) throw new Error(`no transitions history recording under ${dir}`)
  const { recordedAt } = JSON.parse(readFileSync(path.join(dir, longest), 'utf8')) as {
    recordedAt: string
  }
  const time = new Date(recordedAt)
  await page.clock.install({ time })
  return time
}
