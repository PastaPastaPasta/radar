import { useLingui } from '@lingui/react/macro'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { coreQueries } from '@/data/core/queries'
import { formatInt } from '@/lib/format'
import { Icon, LiveDot } from '@/ui'
import { useLiveView } from '@/ui/live-connection'
import { useLiveConnectionFeed } from './live-connection'
import { useNetwork } from './network'
import { PageLink } from './PageLink'

/** Grace period before showing a warning pill if the initial live-stream handshake hangs. */
const CONNECTING_GRACE_MS = 8_000

/**
 * The persistent header's live Core height with its ChainLock state and the connection's state, on every page (IN-15).
 * It also feeds the connection state to every other "Live" on the page.
 */
export function HeaderTip() {
  const { t } = useLingui()
  const net = useNetwork()
  useLiveConnectionFeed(net)
  const view = useLiveView()
  const isConnecting = view.state === 'connecting'
  const [slowConnect, setSlowConnect] = useState(false)
  const [wasConnecting, setWasConnecting] = useState(isConnecting)
  const [wasNet, setWasNet] = useState(net)
  if (isConnecting !== wasConnecting || net !== wasNet) {
    setWasConnecting(isConnecting)
    setWasNet(net)
    if (!isConnecting || net !== wasNet) setSlowConnect(false)
  }
  useEffect(() => {
    if (!isConnecting) return
    const id = setTimeout(() => {
      setSlowConnect(true)
    }, CONNECTING_GRACE_MS)
    return () => {
      clearTimeout(id)
    }
  }, [isConnecting, net])
  const tip = useQuery(coreQueries.tip(net))
  // Passive cache read: when a page already fetched status, show its block height immediately without an extra request.
  const status = useQuery({ ...coreQueries.status(net), enabled: false })
  const lock = useQuery(coreQueries.chainLock(net))
  const height = tip.data?.data.height ?? status.data?.data.blocks
  const covers = height !== undefined && lock.data ? lock.data.data.height >= height : undefined
  const claim = lock.data?.data.claim
  const locked = covers === undefined ? undefined : covers && !claim
  const lockWord =
    covers === undefined
      ? undefined
      : locked
        ? t`ChainLocked`
        : covers
          ? t`ChainLock reported by one node`
          : t`Not ChainLocked yet`
  const degraded = view.state !== 'live' && (view.state !== 'connecting' || slowConnect)
  return (
    <div
      className="rx-hdrtip"
      data-header-tip
      data-connection={view.state}
      data-up={view.up ? 'true' : 'false'}
    >
      <PageLink
        to={height === undefined ? '/blocks' : `/block/${height}`}
        className="rx-hdrtip__link"
        title={view.title}
      >
        <LiveDot state="live" bare />
        <span className="rx-hdrtip__label">{t`Core`}</span>
        <b className="rx-hdrtip__height rx-num" data-tip="header">
          {height === undefined ? '—' : formatInt(height)}
        </b>
        {locked ? <Icon name="cl" size="sm" className="rx-hdrtip__lock" /> : null}
        <span className="dh-sr">
          {t`Core block height`}
          {lockWord ? `, ${lockWord}` : ''}
        </span>
      </PageLink>
      {degraded ? (
        <>
          <span className="rx-hdrtip__state" aria-hidden="true">
            {view.word}
          </span>
          <span className="rx-hdrtip__short" aria-hidden="true">
            {view.short || view.word}
          </span>
        </>
      ) : null}
      <span className="dh-sr" aria-live="polite" aria-atomic="true" data-live-state={view.state}>
        {degraded ? view.title : ''}
      </span>
    </div>
  )
}
