import { useLingui } from '@lingui/react/macro'
import { useQueryClient, type Query, type QueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import type { SourceId } from '@/data/envelope'
import { setNoticedSources, useAllSourceHealth } from '@/data/health'
import { Icon } from '@/ui'
import { sourceName } from '@/ui/source-labels'
import { unanswered } from '@/ui/states'

/** The hosted sources a page's panels read. The price feed is left out: the footer's note covers it. */
const SOURCES: readonly SourceId[] = ['radar', 'pe', 'hyphen', 'insight']
/** While a source's reads stay failed, one of them is tried again after this long, then twice as long each time. */
export const RECHECK_MS = 30_000
const RECHECK_MAX_MS = 5 * 60_000
/** The least time between two rounds of reading a source's failed panels again on their own. */
export const RECOVER_GAP_MS = 10_000

interface Failure {
  source: SourceId
  kind?: string
  slow?: boolean
}

/** A hosted source that could not answer, as opposed to an answer Radar would not take. */
function outage(error: unknown): Failure | undefined {
  const source = unanswered(error)
  return source && SOURCES.includes(source) ? (error as Failure) : undefined
}

const loaded = (e: Failure): boolean =>
  e.slow === true || e.kind === 'timeout' || e.kind === 'rate-limited'

export interface Trouble {
  source: SourceId
  /** The failures say the source is under load, not gone. */
  slow: boolean
  /** A panel has nothing to show until the source answers. */
  waiting: boolean
  /** The page's reads of the source that ended in a failure, one being read again included. */
  errored: Query[]
}

const idle = (queries: readonly Query[]): Query[] =>
  queries.filter((q) => q.state.fetchStatus === 'idle')

/**
 * What the page in view cannot get from each hosted source: the reads its panels are making that failed, or that are
 * being tried again after a slow failure. `before` holds the failure of each read that had failed when last looked
 * at: one being read again starts from nothing, and its panel is still waiting. A source that is down is named for as
 * long as the page reads it at all.
 */
export function sourceTroubles(
  client: QueryClient,
  down: ReadonlySet<SourceId>,
  before?: ReadonlyMap<Query, Failure>,
): Trouble[] {
  const found = new Map<SourceId, Trouble>()
  const of = (source: SourceId): Trouble => {
    let trouble = found.get(source)
    if (!trouble)
      found.set(source, (trouble = { source, slow: false, waiting: false, errored: [] }))
    return trouble
  }
  for (const query of client.getQueryCache().getAll()) {
    const keyed = query.queryKey[1] as SourceId | 'health'
    if (keyed === 'health' || !query.isActive()) continue
    const { status, error, fetchStatus, fetchFailureReason, data } = query.state
    const failed = status === 'error' ? outage(error) : undefined
    const reading = fetchStatus === 'fetching'
    const retried = reading ? outage(fetchFailureReason) : undefined
    const failure =
      failed ??
      (retried && loaded(retried) ? retried : undefined) ??
      (reading && before?.get(query))
    if (failure) {
      const trouble = of(failure.source)
      trouble.slow ||= loaded(failure)
      trouble.waiting ||= data === undefined
      if (failed) trouble.errored.push(query)
    } else if (down.has(keyed)) of(keyed)
  }
  return SOURCES.flatMap((s) => found.get(s) ?? [])
}

interface Memory {
  down: boolean
  recoveredAt: number
  recheckAt: number
  gap: number
}

interface View {
  key: string
  troubles: Trouble[]
}

const NONE: View = { key: '', troubles: [] }

/**
 * One notice for the page in view when a hosted source keeps its panels waiting, in place of a block in every panel
 * (`Card` and `ErrorState` keep to one quiet line while a source is named here). It floats in a corner, so nothing on
 * the page moves when it comes or goes, and it goes when the panels have their answers. It also brings them back
 * without a click: when the source answers again every failed read is made again, and while nothing else asks the
 * source one failed read is tried every so often.
 */
export function SourceNotice() {
  const { t } = useLingui()
  const client = useQueryClient()
  const health = useAllSourceHealth()
  const downNow = SOURCES.filter((s) => health.find((h) => h.source === s)?.state === 'down')
  const downKey = downNow.join()
  const [view, setView] = useState(NONE)
  const [dismissed, setDismissed] = useState('')
  const memory = useRef(new Map<SourceId, Memory>())
  const failures = useRef(new Map<Query, Failure>())

  useEffect(() => {
    const down = new Set(downKey ? (downKey.split(',') as SourceId[]) : [])
    const again = (queries: readonly Query[]) => {
      const wanted = new Set(queries)
      if (wanted.size > 0) void client.refetchQueries({ predicate: (q) => wanted.has(q) })
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    let queued = false
    let mounted = true
    const read = () => {
      queued = false
      if (!mounted) return
      clearTimeout(timer)
      const troubles = sourceTroubles(client, down, failures.current)
      const answers = new Set<SourceId>()
      for (const [query, failure] of failures.current) {
        if (query.state.status === 'success') answers.add(failure.source)
        if (query.state.fetchStatus !== 'fetching') failures.current.delete(query)
      }
      for (const { errored } of troubles) {
        for (const query of errored) failures.current.set(query, outage(query.state.error)!)
      }
      const now = Date.now()
      let next = Infinity
      for (const source of SOURCES) {
        const errored = troubles.find((x) => x.source === source)?.errored ?? []
        let m = memory.current.get(source)
        if (!m) {
          m = { down: false, recoveredAt: 0, recheckAt: 0, gap: RECHECK_MS }
          memory.current.set(source, m)
        }
        const answered = (m.down && !down.has(source)) || answers.has(source)
        m.down = down.has(source)
        const failed = idle(errored)
        if (answered && failed.length > 0 && now - m.recoveredAt >= RECOVER_GAP_MS) {
          m.recoveredAt = now
          again(failed)
        } else if (failed.length > 0 && failed.length === errored.length) {
          if (m.recheckAt === 0) m.recheckAt = now + m.gap
          if (m.recheckAt <= now) {
            m.recheckAt = 0
            m.gap = Math.min(m.gap * 2, RECHECK_MAX_MS)
            again(failed.slice(0, 1))
          } else next = Math.min(next, m.recheckAt)
        } else {
          m.recheckAt = 0
          if (errored.length === 0) m.gap = RECHECK_MS
        }
      }
      if (next !== Infinity) timer = setTimeout(read, next - now)
      const key = troubles
        .map((x) => `${x.source}:${Number(x.slow)}${Number(x.waiting)}${idle(x.errored).length}`)
        .join()
      setView((v) => (v.key === key ? v : { key, troubles }))
      setNoticedSources(troubles.map((x) => x.source))
      if (troubles.length === 0) setDismissed('')
    }
    // A cache event can come while React renders, and many come together: one reading after them all.
    const later = () => {
      if (queued) return
      queued = true
      queueMicrotask(read)
    }
    later()
    const unsubscribe = client.getQueryCache().subscribe(later)
    return () => {
      mounted = false
      unsubscribe()
      clearTimeout(timer)
    }
  }, [client, downKey])
  useEffect(() => () => setNoticedSources([]), [])

  const names = view.troubles.map((x) => x.source).join()
  const failed = view.troubles.flatMap((x) => idle(x.errored))
  return (
    <div className="rx-notice" aria-live="polite" data-source-notice>
      {names !== '' && dismissed !== names ? (
        <div className="rx-notice__box">
          <Icon name="alert" />
          <div className="rx-notice__text">
            {view.troubles.map((x) => {
              const name = sourceName(x.source)
              return (
                <p key={x.source} data-source={x.source}>
                  <strong>
                    {x.slow && !downNow.includes(x.source)
                      ? t`${name} is slow to answer`
                      : t`${name} isn't answering`}
                  </strong>
                  {x.waiting ? <span>{t`Some panels are waiting for it.`}</span> : null}
                </p>
              )
            })}
          </div>
          <button
            type="button"
            className="dh-btn dh-btn--sm"
            disabled={failed.length === 0}
            onClick={() => {
              const wanted = new Set(failed)
              void client.refetchQueries({ predicate: (q) => wanted.has(q) })
            }}
          >
            {t`Retry`}
          </button>
          <button
            type="button"
            className="dh-btn dh-btn--quiet dh-btn--sm"
            aria-label={t`Dismiss`}
            onClick={() => setDismissed(names)}
          >
            <Icon name="x" size="sm" />
          </button>
        </div>
      ) : null}
    </div>
  )
}
