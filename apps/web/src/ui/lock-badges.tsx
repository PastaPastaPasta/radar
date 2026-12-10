import { t } from '@lingui/core/macro'
import type { ReactNode } from 'react'
import { Badge } from './badges'
import { Icon } from './icon'

/**
 * A ChainLock is shown as locked only once a second source agrees. One node's word is shown as exactly that,
 * and an unlocked block is not called locked at all.
 */
export function ChainLockBadge({
  locked,
  claim,
  unlockedLabel,
  size,
}: {
  locked: boolean
  claim: 'one-node' | undefined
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
  if (claim) {
    return (
      <span data-claim="one-node">
        <Badge tone="warning" size={size} icon={<Icon name="cl" size="sm" />}>
          {t`ChainLock reported by one node`}
        </Badge>
      </span>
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
 * stands in), and the hint says which. `waiting`: not mined and no lock yet. `steady` keeps the footprint of every
 * wording, for a page that watches the state change.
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
      tone={of === 'locked' ? 'success' : of === 'claimed' ? 'warning' : 'neutral'}
      size={size}
      icon={<Icon name="is" size="sm" />}
    >
      {of === 'locked'
        ? t`InstantSend locked`
        : of === 'claimed'
          ? t`InstantSend lock`
          : t`InstantSend`}
    </Badge>
  )
  const hint =
    state === 'locked'
      ? undefined
      : state === 'waiting'
        ? t`waiting for the masternodes to lock it`
        : source === 'hyphen'
          ? t`recorded by Hyphen; no second source has confirmed it`
          : t`reported by one node; no second source has confirmed it`
  const others = (['waiting', 'claimed', 'locked'] as const).filter((of) => of !== state)
  return (
    <span
      data-instant={state}
      data-claim={state === 'claimed' ? 'one-node' : undefined}
      data-source={state === 'claimed' ? source : undefined}
      title={hint}
    >
      <Reserve also={steady ? others.map(badge) : []}>{badge(state)}</Reserve>
    </span>
  )
}

/**
 * A ChainLock in a list or a tile: the lock icon only once a second source agrees, "reported by one node" when
 * only one has said so, and nothing otherwise. `compact` is an icon whose words are its label, for a tile.
 */
export function LockMark({
  locked,
  claim,
  compact = false,
}: {
  locked: boolean
  claim: 'one-node' | undefined
  compact?: boolean
}) {
  if (locked) {
    return (
      <span className="rx-lockmark" title={t`ChainLocked`}>
        <Icon name="cl" size="sm" className="rx-lock" />
        <span className="sr-only">{t`ChainLocked`}</span>
      </span>
    )
  }
  if (!claim) return null
  const words = t`ChainLock reported by one node`
  return compact ? (
    <span className="rx-lockmark" data-claim="one-node" title={words}>
      <Icon name="cl" size="sm" />
      <span className="sr-only">{words}</span>
    </span>
  ) : (
    <span className="rx-tag" data-claim="one-node">
      {words}
    </span>
  )
}
