import { t } from '@lingui/core/macro'
import type { ReactNode } from 'react'
import type { SourceId, SourceStamp } from '@/data/envelope'
import { useNoticedSources, useSourceHealth, type HealthState } from '@/data/health'
import { cx } from './cx'
import { Icon, type IconName } from './icon'
import { useNow } from './hooks'
import { useLiveConnection, useLiveView } from './live-connection'
import { openProofInspector } from './proof'
import { sourceName, sourceView } from './source-labels'
import { Unavailable } from './source-mode'
import { distinctSources, sourceKey } from './source-scope'

export interface SourceLineProps {
  stamp: SourceStamp | SourceStamp[]
  compact?: boolean
  /** The parts each source covers, by `sourceKey`. Shown only on a line that mixes proved and unproved reads. */
  covers?: ReadonlyMap<string, readonly string[]>
}

/** How many figures a mark names before it counts the rest. */
const COVERS_SHOWN = 3

function SourceMark({
  stamp,
  compact,
  covers,
}: {
  stamp: SourceStamp
  compact: boolean
  covers?: readonly string[] | undefined
}) {
  const health = useSourceHealth(stamp.source)
  const now = useNow(!stamp.immutable)
  const live = useLiveConnection()
  const v = sourceView(stamp, health, now, live)
  const names = covers?.slice(0, COVERS_SHOWN) ?? []
  const more = (covers?.length ?? 0) - names.length
  const covered =
    names.length > 0 ? (
      <span className="rx-src__for" data-covers>
        {`: ${names.join(', ')}${more > 0 ? ` +${String(more)}` : ''}`}
      </span>
    ) : null
  const attrs = {
    'data-source': stamp.source,
    'data-proved': String(stamp.proved),
    'data-fallback': stamp.fallback,
    'data-radar-time': stamp.source === 'radar' ? (stamp.radarTime ?? 'crawl') : undefined,
    'data-state': v.variant,
    title: v.title,
  }
  const age = v.spinner ? (
    <span className="dh-spin" aria-hidden="true" />
  ) : v.age ? (
    <time dateTime={new Date(stamp.asOf).toISOString()} title={v.ageTitle}>
      {v.age}
    </time>
  ) : v.lag ? (
    <span className="rx-src__lag" data-lag>
      {v.lag}
    </span>
  ) : null
  const status =
    v.variant === 'stale' ? (
      <span className="dh-sr"> {t`(out of date)`}</span>
    ) : v.variant === 'down' ? (
      <span className="dh-sr"> {t`(source down)`}</span>
    ) : null

  const content = compact ? (
    <>
      <Icon name={v.icon} />
      {v.label}
      {covered}
      {age}
      {status}
    </>
  ) : (
    <>
      <LiveDot state={v.state} bare />
      <span>
        {v.label}
        {age ? <> {age}</> : null}
      </span>
      {status}
    </>
  )
  const className = compact
    ? cx(
        'rx-src',
        v.variant === 'proof' && 'rx-src--proof',
        v.variant === 'stale' && 'rx-src--stale',
        v.variant === 'down' && 'rx-src--down',
      )
    : 'rx-srcline'
  const openable = v.variant === 'proof' ? stamp.proof : undefined
  if (openable) {
    return (
      <button
        type="button"
        className={compact ? className : `${className} rx-srcline--button`}
        {...attrs}
        title={
          v.title
            ? t`Open the proof for this figure · ${v.title}`
            : t`Open the proof for this figure`
        }
        onClick={() => {
          openProofInspector(openable)
        }}
      >
        {content}
      </button>
    )
  }
  return (
    <span className={className} {...attrs}>
      {content}
    </span>
  )
}

/** True for a line a reader cannot split by eye: a proved Platform read beside an unproved one. */
const mixesProof = (stamps: readonly SourceStamp[]): boolean =>
  stamps.some((s) => s.source === 'sdk' && s.proved) &&
  stamps.some((s) => s.source === 'sdk' && !s.proved)

export function SourceLine({ stamp, compact = false, covers }: SourceLineProps) {
  const stamps = distinctSources(Array.isArray(stamp) ? stamp : [stamp])
  const named = covers && mixesProof(stamps) ? covers : undefined
  return (
    <span className={cx('rx-sources', compact && 'rx-sources--compact')}>
      {stamps.map((s, i) => (
        <SourceMark
          key={`${s.source}-${i}`}
          stamp={s}
          compact={compact}
          covers={s.source === 'sdk' ? named?.get(sourceKey(s)) : undefined}
        />
      ))}
    </span>
  )
}

const liveWord = (state: HealthState | 'live'): string => {
  switch (state) {
    case 'live':
    case 'ok':
      return t`Live`
    case 'slow':
      return t`Slow`
    case 'stale':
    case 'degraded':
      return t`Behind`
    case 'down':
      return t`Down`
    case 'unknown':
      return t`Checking`
  }
}

const LIVE_CLASS: Record<HealthState | 'live', string> = {
  live: '',
  ok: '',
  slow: '',
  stale: 'rx-fresh--stale',
  degraded: 'rx-fresh--stale',
  down: 'rx-fresh--down',
  unknown: 'rx-fresh--unknown',
}

export interface LiveDotProps {
  state: HealthState | 'live'
  /** Draw the dot alone: the caller supplies the word. */
  bare?: boolean
}

export function LiveDot({ state, bare = false }: LiveDotProps) {
  const view = useLiveView()
  // An explicit "live" is the page's own claim; the connection can qualify it.
  const shown = state === 'live' ? view.dot : state
  const pulses = shown === 'live' || shown === 'ok'
  const dot = (
    <span
      className={cx('rx-fresh', LIVE_CLASS[shown], pulses && 'is-pulse')}
      aria-hidden="true"
      data-live-dot={shown}
    />
  )
  if (bare) return dot
  return (
    <span
      className="rx-livedot"
      data-state={shown}
      data-connection={state === 'live' ? view.state : undefined}
      title={state === 'live' ? view.title : undefined}
    >
      {dot}
      {state === 'live' ? view.word : liveWord(state)}
    </span>
  )
}

export interface LiveControlProps {
  paused: boolean
  onToggle: () => void
  /** Rows that arrived while paused. */
  newCount?: number
  /** Change to replay the one-ring pulse when data lands. */
  pulseKey?: string | number
  /** What is being paused, as a noun phrase in the active language; the default is "live updates". */
  noun?: string
}

/** The Live/Pause pill every auto-updating feed carries. */
export function LiveControl({ paused, onToggle, newCount = 0, pulseKey, noun }: LiveControlProps) {
  const view = useLiveView()
  const word = paused ? (newCount > 0 ? t`Paused · ${newCount} new` : t`Paused`) : view.word
  const pauseLabel = noun ? t`Pause ${noun}` : t`Pause live updates`
  const resumeLabel = noun ? t`Resume ${noun}` : t`Resume live updates`
  const degraded = !paused && view.dot !== 'live'
  return (
    <span
      className={cx('rx-live', paused && 'is-paused', degraded && `rx-live--${view.dot}`)}
      data-connection={paused ? undefined : view.state}
      title={paused ? undefined : view.title}
    >
      <span
        key={pulseKey}
        className={cx(
          'rx-fresh',
          !paused && view.dot === 'live' && 'is-pulse',
          degraded && LIVE_CLASS[view.dot],
        )}
        aria-hidden="true"
      />
      <span className="rx-live__word">{word}</span>
      <button
        type="button"
        aria-label={paused ? resumeLabel : pauseLabel}
        aria-pressed={paused}
        onClick={onToggle}
      >
        <Icon name={paused ? 'play' : 'pause'} size="sm" />
      </button>
    </span>
  )
}

export interface EmptyProps {
  kind: 'none-yet' | 'no-match' | 'not-found' | 'unsupported-network' | 'blocked'
  title: ReactNode
  body?: ReactNode
  action?: ReactNode
  /** The answer that established the state, such as a proved absence: shown as its source mark. */
  source?: SourceStamp | SourceStamp[] | undefined
}

const EMPTY_ICON: Record<EmptyProps['kind'], IconName> = {
  'none-yet': 'doc',
  'no-match': 'filter',
  'not-found': 'search',
  'unsupported-network': 'globe',
  blocked: 'alert',
}

export function Empty({ kind, title, body, action, source }: EmptyProps) {
  return (
    <div className="rx-empty" data-empty={kind}>
      <span className={cx('rx-empty__tile', kind === 'blocked' && 'rx-empty__tile--warn')}>
        <Icon name={EMPTY_ICON[kind]} />
      </span>
      <p className="rx-empty__t">{title}</p>
      {body ? <p className="rx-empty__b">{body}</p> : null}
      {source ? <SourceLine stamp={source} compact /> : null}
      {action}
    </div>
  )
}

export interface ErrorStateProps {
  error: unknown
  source?: SourceId
  onRetry?: () => void
  compact?: boolean
}

interface ErrorShape {
  source?: SourceId
  kind?: string
  status?: number
  message?: string
}

/**
 * The source of a failure that says it could not answer (the network, a timeout, a rate limit, a 5xx), as opposed to
 * an answer Radar would not take. These are the failures the page's one notice speaks for (`shell/SourceNotice.tsx`).
 */
export function unanswered(error: unknown, source?: SourceId): SourceId | undefined {
  const e: ErrorShape = typeof error === 'object' && error !== null ? error : {}
  const failing =
    e.kind === 'network' ||
    e.kind === 'timeout' ||
    e.kind === 'rate-limited' ||
    (e.kind === 'http' && (e.status ?? 500) >= 500)
  return failing ? (e.source ?? source) : undefined
}

function describeError(error: unknown, source?: SourceId): { title: string; body: string } {
  const e: ErrorShape = typeof error === 'object' && error !== null ? error : {}
  const from = e.source ?? source
  const name = from ? sourceName(from) : undefined
  const rest = t`The rest of this page still works.`
  switch (e.kind) {
    case 'rate-limited':
      return {
        title: name ? t`${name} is busy` : t`The source is busy`,
        body: t`Try again in a moment. ${rest}`,
      }
    case 'invalid-response':
      return {
        title: name
          ? t`${name} sent something Radar couldn't read`
          : t`The source sent something Radar couldn't read`,
        body: t`This is a Radar bug, not your connection. ${rest}`,
      }
    case 'proof-failed':
      return {
        title: t`A proof didn't verify`,
        body: t`Radar won't show the figure as proof-checked. ${rest}`,
      }
    case 'unavailable':
      return {
        title: name ? t`${name} isn't available here` : t`This source isn't available here`,
        body: rest,
      }
    case 'network':
    case 'timeout':
    case 'http':
      return {
        title: name ? t`${name} isn't answering` : t`The source isn't answering`,
        body: rest,
      }
    default:
      return {
        title: name ? t`${name} isn't answering` : t`Something went wrong`,
        body: rest,
      }
  }
}

export function ErrorState({ error, source, onRetry, compact }: ErrorStateProps) {
  const shape: ErrorShape = typeof error === 'object' && error !== null ? error : {}
  const noticed = useNoticedSources()
  if (shape.kind === 'disabled-by-mode') {
    return <Unavailable source={shape.source ?? source} compact={compact} />
  }
  const { title, body } = describeError(error, source)
  const detail = error instanceof Error ? error.message : undefined
  const retry = onRetry ? (
    <button type="button" className="dh-btn dh-btn--sm" onClick={onRetry}>
      {t`Retry`}
    </button>
  ) : null
  // The page's one notice names this source (`shell/SourceNotice.tsx`), so the failure is one quiet line here, not a
  // block in every panel, and it does not interrupt a screen reader again.
  const from = unanswered(error, source)
  const quiet = from !== undefined && noticed.has(from)
  if (compact || quiet) {
    return (
      <div
        className="rx-errrow"
        role={quiet ? undefined : 'alert'}
        data-compact="1"
        data-quiet={quiet || undefined}
        data-source={source}
      >
        <Icon name="alert" />
        <span title={detail}>{title}</span>
        {retry}
      </div>
    )
  }
  return (
    <div className="rx-empty rx-empty--error" role="alert" data-source={source}>
      <span className="rx-empty__tile">
        <Icon name="alert" />
      </span>
      <p className="rx-empty__t" title={detail}>
        {title}
      </p>
      <p className="rx-empty__b">{body}</p>
      {retry}
    </div>
  )
}

export interface SkeletonProps {
  shape: 'line' | 'block' | 'stat' | 'row' | 'chip' | 'chart'
  count?: number
  width?: string
  height?: number
  /** Only holds the room the loading rows took, for what stands in their place: nothing here says it is loading. */
  room?: boolean
}

const LINE_WIDTHS = ['70%', '90%', '55%', '80%', '62%']
const BAR_HEIGHTS = [38, 62, 48, 80, 55, 70, 44, 88, 52, 66, 40, 58]

function SkeletonOne({ shape, index, width, height }: SkeletonProps & { index: number }) {
  switch (shape) {
    case 'line':
      return (
        <span
          className="rx-skel"
          style={{ width: width ?? LINE_WIDTHS[index % LINE_WIDTHS.length] }}
        />
      )
    case 'block':
      return (
        <span
          className="rx-skel rx-skel--block"
          style={{ width: width ?? '100%', height: height ?? 96 }}
        />
      )
    case 'stat':
      return (
        <span className="rx-skel-stat" style={{ width }}>
          <span className="rx-skel" style={{ width: '45%' }} />
          <span className="rx-skel rx-skel--value" />
        </span>
      )
    case 'row':
      return (
        <span className="rx-skel-row" style={{ height: height ?? 44, width }}>
          {[18, 34, 14, 22, 12].map((w, i) => (
            <span key={i} className="rx-skel" style={{ width: `${w - (index % 3) * 2}%` }} />
          ))}
        </span>
      )
    case 'chip':
      return (
        <span className="rx-skel-chip" style={{ width }}>
          <span className="rx-skel rx-skel--glyph" />
          <span className="rx-skel" style={{ width: 80 }} />
        </span>
      )
    case 'chart':
      return (
        <span className="rx-skel-chart" style={{ height: height ?? 200, width: width ?? '100%' }}>
          {BAR_HEIGHTS.map((h, i) => (
            <span key={i} className="rx-skel" style={{ height: `${h}%` }} />
          ))}
        </span>
      )
  }
}

export function Skeleton({ shape, count = 1, width, height, room }: SkeletonProps) {
  return (
    <span
      className={cx('rx-skels', `rx-skels--${shape}`)}
      aria-hidden="true"
      {...(room ? { 'data-room': '' } : { 'data-skeleton': shape })}
    >
      {Array.from({ length: count }, (_, i) => (
        <SkeletonOne key={i} shape={shape} index={i} width={width} height={height} />
      ))}
    </span>
  )
}
