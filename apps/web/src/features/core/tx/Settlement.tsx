import { useLingui } from '@lingui/react/macro'
import { Link } from '@tanstack/react-router'
import { instantLockView, type InstantLockState } from '@/data/core/lock-state'
import type { DecodedTx } from '@/data/core/types'
import { formatInt } from '@/lib/format'
import { Icon, Time } from '@/ui'
import { Reserve } from '@/ui/lock-badges'
import type { FirstSeen } from './useFirstSeen'

type State = 'done' | 'claimed' | 'pending' | 'skipped' | 'unknown' | 'future'

/** Steps share a row as tall as the tallest: each keeps its lines at the top, so titles line up across them. */
const TOP = { alignContent: 'start' } as const

function Step({
  state,
  title,
  detail,
  name,
}: {
  state: State
  title: React.ReactNode
  detail: React.ReactNode
  name: string
}) {
  return (
    <li
      data-step={name}
      data-state={state}
      className={state === 'pending' ? 'is-now' : state === 'done' ? 'is-done' : undefined}
      style={TOP}
    >
      <b>{title}</b>
      <span>{detail}</span>
    </li>
  )
}

/**
 * Received → InstantSend → mined → ChainLocked. Once the block is ChainLocked the InstantSend lock no longer
 * matters, so its step is left out and the timeline reads Mined → ChainLocked. The received time is the mempool's
 * first sighting, shown while the transaction is pending and for one this page watched arrive. No source keeps it
 * once a transaction is mined, so a mined one opens at the step it has, with one line saying why. A pending
 * transaction is locked while the page is open, so its InstantSend step keeps the room of every wording it may take
 * and nothing moves when the lock arrives.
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
        ? {
            state: 'claimed',
            title: t`InstantSend lock`,
            detail:
              lock.source === 'hyphen'
                ? t`recorded by Hyphen; no second source has confirmed it`
                : t`reported by one node; no second source has confirmed it`,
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
    <>
      <ol className="rx-life">
        {received ? (
          <Step
            name="seen"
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
            state={shown.state}
            title={
              <>
                <Icon name="is" size="sm" />
                <Reserve also={others.map((o) => o.title)}>{shown.title}</Reserve>
              </>
            }
            detail={<Reserve also={others.map((o) => o.detail)}>{shown.detail}</Reserve>}
          />
        )}
        <Step
          name="mined"
          state={mined ? 'done' : 'future'}
          title={
            <>
              <Icon name="block" size="sm" />
              {t`Mined`}
            </>
          }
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
          state={locked ? 'done' : tx.chainLockClaim ? 'claimed' : mined ? 'pending' : 'future'}
          title={
            <>
              <Icon name="cl" size="sm" />
              {locked ? t`ChainLocked` : t`ChainLock`}
            </>
          }
          detail={
            locked
              ? t`the block can't be reorganised`
              : tx.chainLockClaim
                ? t`reported by one node; waiting for a second source to agree`
                : mined
                  ? t`waiting for the masternodes to ChainLock the block`
                  : t`after it is mined`
          }
        />
      </ol>
      {!coinbase && mined && !firstSeen ? (
        <p className="rx-note" data-received-note>
          {t`Mempool arrival times aren’t kept once a transaction is mined.`}
        </p>
      ) : null}
    </>
  )
}
