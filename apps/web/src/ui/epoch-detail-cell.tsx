import { useLingui } from '@lingui/react/macro'
import type { CSSProperties, ReactNode } from 'react'
import { formatInt } from '@/lib/format'

const CELL_SKEL: CSSProperties = {
  display: 'inline-block',
  width: '3.5rem',
  verticalAlign: 'middle',
}

export interface EpochDetailState {
  detailPending: boolean
  detailError: boolean
  onRetryDetail: () => void
}

/** Renders a Platform Explorer epoch figure, an inline skeleton while pending, or an accessible Retry button on failure. */
export function EpochDetailCell({
  epochIndex,
  value,
  detailPending,
  detailError,
  onRetryDetail,
}: EpochDetailState & {
  epochIndex: number
  value: ReactNode | null | undefined
}) {
  const { t } = useLingui()
  if (value != null) return <>{value}</>
  if (detailError) {
    const label = formatInt(epochIndex)
    return (
      <button
        type="button"
        className="dh-btn dh-btn--sm rx-cellbtn"
        aria-label={t`Retry epoch ${label} totals`}
        onClick={onRetryDetail}
        data-epoch-retry
      >
        {t`Retry`}
      </button>
    )
  }
  if (detailPending) {
    return (
      <>
        <span className="rx-skel" style={CELL_SKEL} aria-hidden="true" data-epoch-loading />
        <span className="dh-sr">{t`Loading`}</span>
      </>
    )
  }
  return '—'
}
