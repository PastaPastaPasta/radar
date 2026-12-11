import { useLingui } from '@lingui/react/macro'
import { Link } from '@tanstack/react-router'
import { instantLockView, type InstantLockState } from '@/data/core/lock-state'
import type { DecodedTx } from '@/data/core/types'
import { formatInt } from '@/lib/format'
import { Icon, Time, type IconName } from '@/ui'
import { Reserve } from '@/ui/lock-badges'
import type { FirstSeen } from './useFirstSeen'

type State = 'done' | 'pending' | 'skipped' | 'unknown' | 'future'

function Step({
  state,
  icon,
  title,
  detail,
  name,
}: {
  state: State
  icon: IconName
  title: React.ReactNode
  detail: React.ReactNode
  name: string
}) {
  return (
    <li data-step={name} data-state={state}>
      <span className="rx-life__node" aria-hidden="true">
        <Icon name={state === 'done' ? 'check' : icon} size="sm" />
      </span>
      <b>{title}</b>
      <span>{detail}</span>
    </li>
  )
}

/**
 * Whether the settlement steps say anything the page's header does not: a transaction whose block is ChainLocked is
 * settled, and the header already carries its block, its time and the lock. An index's early answer knows a mined
 * transaction's block but not its lock, so it decides nothing: the node's answer does, a moment later.
 */
export function settlementToShow(
  tx: Pick<DecodedTx, 'height' | 'isChainLocked'>,
  early = false,
): boolean {
  if (tx.height === undefined) return true
  return !early && tx.isChainLocked !== true
}

/**
 * Received → InstantSend → mined → ChainLocked, for a transaction that is still on its way. Each step spans an equal
 * share of the row; a step is green only once it happened, the one in progress is ringed, and the rest are hollow. A
 * lock only one source reports is not a lock yet: its step stays in progress. A pending transaction is locked while
 * the page is open, so its InstantSend step keeps the room of every wording it may take and nothing moves when the
 * lock arrives.
 */
export function Settlement({
  tx,
  coinbase,
  firstSeen,
}: {
  tx: DecodedTx
  coinbase: boolean
  firstSeen?: FirstSeen
}) {
  const { t } = useLingui()
  const mined = tx.height !== undefined
  const locked = tx.isChainLocked === true
  const lock = instantLockView(tx)
  const instant = lock.state
  const received = !coinbase && (firstSeen !== undefined || !mined)
  const instantStep = (of: InstantLockState): { state: State; title: string; detail: string } =>
    of === 'corroborated'
      ? {
          state: 'done',
          title: t`InstantSend locked`,
          detail: t`masternodes locked its inputs; final from here`,
        }
      : of === 'claimed'
        ? lock.source === 'hyphen'
          ? {
              state: 'unknown',
              title: t`InstantSend`,
              detail: t`recorded by Hyphen; no second source has confirmed it`,
            }
          : {
              state: 'pending',
              title: t`InstantSend`,
              detail: t`checking the lock with a second source`,
            }
        : of === 'unknown'
          ? {
              state: 'unknown',
              title: t`InstantSend`,
              detail: t`not known from this source: Hyphen only reports locks its node relayed while it was watching`,
            }
          : {
              state: mined ? 'skipped' : 'pending',
              title: t`InstantSend`,
              detail: mined
                ? t`No InstantSend lock was seen`
                : t`waiting for the masternodes to lock it`,
            }
  const shown = instantStep(instant)
  const arriving = !mined && instant !== 'unknown' && lock.source !== 'hyphen'
  const others = arriving
    ? (['none', 'claimed', 'corroborated'] as const).filter((of) => of !== instant).map(instantStep)
    : []
  return (
    <ol className="rx-life">
      {received ? (
        <Step
          name="seen"
          icon="clock"
          state="done"
          title={t`Received`}
          detail={
            firstSeen ? (
              <>
                <Time ms={firstSeen.at} mode="absolute" seconds /> {t`first seen in the mempool`}
              </>
            ) : (
              t`in the mempool`
            )
          }
        />
      ) : null}
      {coinbase || instant === 'settled' ? null : (
        <Step
          name="instantsend"
          icon="is"
          state={shown.state}
          title={<Reserve also={others.map((o) => o.title)}>{shown.title}</Reserve>}
          detail={<Reserve also={others.map((o) => o.detail)}>{shown.detail}</Reserve>}
        />
      )}
      <Step
        name="mined"
        icon="block"
        state={mined ? 'done' : 'future'}
        title={t`Mined`}
        detail={
          tx.height !== undefined ? (
            <>
              {tx.time ? <Time ms={tx.time} mode="absolute" seconds /> : null}{' '}
              <Link to="/block/$id" params={{ id: tx.blockHash ?? String(tx.height) }}>
                {t`block ${formatInt(tx.height)}`}
              </Link>
            </>
          ) : (
            t`not in a block yet`
          )
        }
      />
      <Step
        name="chainlocked"
        icon="cl"
        state={locked ? 'done' : mined ? 'pending' : 'future'}
        title={locked ? t`ChainLocked` : t`ChainLock`}
        detail={
          locked
            ? t`the block can't be reorganised`
            : mined
              ? t`waiting for the masternodes to ChainLock the block`
              : t`after it is mined`
        }
      />
    </ol>
  )
}
