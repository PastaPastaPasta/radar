import { t } from '@lingui/core/macro'
import type { ReactNode } from 'react'
import { Badge } from './badges'
import { Icon } from './icon'

/** A ChainLock is shown only once a second source agrees; until then the block is not called locked. */
export function ChainLockBadge({
  locked,
  unlockedLabel,
  size,
}: {
  locked: boolean
  /** What to say when nothing reports a lock; omit to say nothing. */
  unlockedLabel?: ReactNode
  size?: 'sm'
}) {
  if (locked) {
    return (
      <Badge tone="success" size={size} icon={<Icon name="cl" size="sm" />}>
        {t`ChainLocked`}
      </Badge>
    )
  }
  return unlockedLabel ? (
    <Badge tone="warning" size={size}>
      {unlockedLabel}
    </Badge>
  ) : null
}

const STACKED = { gridArea: '1 / 1' } as const

/**
 * Lays `children` over hidden copies of `also`, so the box is as large as its largest wording and nothing around it
 * moves when the wording changes. For a state that changes while it is on screen.
 */
export function Reserve({ also, children }: { also: readonly ReactNode[]; children: ReactNode }) {
  if (also.length === 0) return children
  return (
    <span style={{ display: 'inline-grid', justifyItems: 'start' }}>
      <span style={STACKED}>{children}</span>
      {also.map((wording, i) => (
        <span key={i} aria-hidden data-reserve style={{ ...STACKED, visibility: 'hidden' }}>
          {wording}
        </span>
      ))}
    </span>
  )
}

type InstantSendState = 'waiting' | 'claimed' | 'locked'

/**
 * A transaction's InstantSend state while its block is not ChainLocked; after that it no longer matters. `locked`:
 * two sources report the lock. `claimed`: one does (the DAPI node that answered, or Hyphen's lock tag when Hyphen
 * stands in); it reads as not locked yet, and the hint says what is still being checked. `waiting`: not mined and
 * no lock yet. `steady` keeps the footprint of every wording, for a page that watches the state change.
 */
export function InstantSendBadge({
  state,
  source = 'dapi',
  size,
  steady = false,
}: {
  state: InstantSendState
  source?: 'dapi' | 'hyphen'
  size?: 'sm'
  steady?: boolean
}) {
  const badge = (of: InstantSendState) => (
    <Badge
      tone={of === 'locked' ? 'success' : 'neutral'}
      size={size}
      icon={<Icon name="is" size="sm" />}
    >
      {of === 'locked' ? t`InstantSend locked` : t`InstantSend`}
    </Badge>
  )
  const hint =
    state === 'locked'
      ? undefined
      : state === 'waiting'
        ? t`waiting for the masternodes to lock it`
        : source === 'hyphen'
          ? t`recorded by Hyphen; no second source has confirmed it`
          : t`checking the lock with a second source`
  const others = (['waiting', 'locked'] as const).filter((of) => of !== state)
  return (
    <span data-instant={state} data-source={state === 'claimed' ? source : undefined} title={hint}>
      <Reserve also={steady ? others.map(badge) : []}>{badge(state)}</Reserve>
    </span>
  )
}

/** A ChainLock in a list or a tile: the lock icon once a second source agrees, and nothing before that. */
export function LockMark({ locked }: { locked: boolean }) {
  if (!locked) return null
  return (
    <span className="rx-lockmark" title={t`ChainLocked`}>
      <Icon name="cl" size="sm" className="rx-lock" />
      <span className="sr-only">{t`ChainLocked`}</span>
    </span>
  )
}
