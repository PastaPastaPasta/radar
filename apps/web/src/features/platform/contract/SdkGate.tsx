import { useLingui } from '@lingui/react/macro'
import type { ReactNode } from 'react'
import { Card, ErrorState, Skeleton } from '@/ui'

interface GateQuery {
  isPending: boolean
  isError: boolean
  data: unknown
  error: unknown
  refetch: () => unknown
}

/** Structured loading state shown immediately while an SDK-backed Platform record loads. */
export function RecordLoading({ title, rows = 4 }: { title?: string | undefined; rows?: number }) {
  const { t } = useLingui()
  return (
    <Card layer="platform">
      <div className="grid gap-4" role="status" aria-busy="true" data-sdk-loading>
        <div className="flex items-start gap-2.5 text-sm text-ink-2">
          <span className="dh-spin mt-0.5 shrink-0" aria-hidden="true" />
          <div className="grid gap-0.5">
            <span className="font-medium text-ink">{title ?? t`Loading from Dash Platform…`}</span>
            {title ? null : (
              <span className="text-xs text-ink-2">
                {t`Starting Dash Platform — first load can take several seconds.`}
              </span>
            )}
          </div>
        </div>
        <Skeleton shape="line" count={rows} />
      </div>
    </Card>
  )
}

/** Shows `skeleton` while an SDK read is pending and the error with a retry when it failed with nothing to show; otherwise `children`. */
export function SdkGate({
  query,
  skeleton,
  compact,
  children,
}: {
  query: GateQuery
  skeleton: ReactNode
  compact?: boolean
  children: ReactNode
}) {
  if (query.isPending) return skeleton
  if (query.isError && !query.data) {
    return (
      <ErrorState
        error={query.error}
        source="sdk"
        {...(compact ? { compact } : {})}
        onRetry={() => {
          void query.refetch()
        }}
      />
    )
  }
  return children
}
