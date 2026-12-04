import { useLingui } from '@lingui/react/macro'
import type { UseQueryResult } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { stampOf, type Sourced } from '@/data/envelope'
import type { PeIdentity } from '@/data/pe/schemas'
import { Entity } from '@/features/entity'
import { formatInt } from '@/lib/format'
import { Amount, Card, Empty, ErrorState, KeyValue, Skeleton, Time, Unavailable } from '@/ui'

/** Why the totals can't be read here, if they can't. */
export type TotalsBlock = 'decentralized' | 'devnet' | undefined

/**
 * Platform Explorer's running totals for an identity: what it topped up and withdrew, its last withdrawal, and the
 * gas its transitions spent. Platform keeps none of these, so they come from the index or not at all.
 */
export function IdentityTotals({
  indexed,
  blocked,
}: {
  indexed: UseQueryResult<Sourced<PeIdentity | null>>
  blocked: TotalsBlock
}) {
  const { t } = useLingui()
  const title = t`Activity totals`
  if (blocked === 'decentralized') {
    return (
      <Card title={title} layer="platform" id="identity-totals">
        <Unavailable compact title={t`These totals need Platform Explorer’s index`} />
      </Card>
    )
  }
  if (blocked === 'devnet') {
    return (
      <Card title={title} layer="platform" id="identity-totals">
        <Empty kind="unsupported-network" title={t`Platform Explorer doesn't index devnets`} />
      </Card>
    )
  }
  if (indexed.isError && indexed.data === undefined) {
    return (
      <Card title={title} layer="platform" id="identity-totals">
        <ErrorState error={indexed.error} source="pe" onRetry={() => void indexed.refetch()} />
      </Card>
    )
  }
  const record = indexed.data?.data
  if (indexed.data && record === null) {
    return (
      <Card title={title} layer="platform" id="identity-totals" source={stampOf(indexed.data)}>
        <Empty kind="none-yet" title={t`Platform Explorer has no record of this identity yet.`} />
      </Card>
    )
  }
  const none = t`None`
  const missing = t`Not indexed`
  const row = (
    label: string,
    field: string,
    value: ReactNode,
    hint: ReactNode,
  ): { label: string; value: ReactNode; hint: ReactNode } => ({
    label,
    value: record ? <span data-field={field}>{value}</span> : <Skeleton shape="line" width="60%" />,
    hint: record ? hint : <Skeleton shape="line" width="40%" />,
  })
  const credits = (n: bigint) => t`${formatInt(n)} credits`
  const amount = (n: bigint | null | undefined, never: string) =>
    n === null || n === undefined
      ? (['—', missing] as const)
      : n === 0n
        ? ([none, never] as const)
        : ([<Amount key="a" value={n} kind="credits" fiat />, credits(n)] as const)
  const topUps = amount(record?.totalTopUpsAmount, t`Never topped up`)
  const withdrawals = amount(record?.totalWithdrawalsAmount, t`Never withdrew`)
  const last = record?.lastWithdrawalHash
  const lastAt = record?.lastWithdrawalTimestamp
  const gas = record?.totalGasSpent
  const average = record?.averageGasSpent

  return (
    <Card
      title={title}
      layer="platform"
      id="identity-totals"
      source={indexed.data ? stampOf(indexed.data) : undefined}
    >
      <KeyValue
        columns={2}
        items={[
          row(t`Total top-ups`, 'top-ups', topUps[0], topUps[1]),
          row(t`Total withdrawals`, 'withdrawals', withdrawals[0], withdrawals[1]),
          row(
            t`Last withdrawal`,
            'last-withdrawal',
            last ? <Entity kind="transition" id={last} /> : none,
            last ? (
              lastAt !== null && lastAt !== undefined ? (
                <Time ms={lastAt} mode="both" />
              ) : (
                t`Time not indexed`
              )
            ) : (
              t`Never withdrew`
            ),
          ),
          row(
            t`Total gas spent`,
            'gas-total',
            gas === null || gas === undefined ? '—' : credits(gas),
            gas === null || gas === undefined ? missing : <Amount value={gas} kind="credits" />,
          ),
          row(
            t`Average gas spent`,
            'gas-average',
            average === null || average === undefined ? '—' : credits(average),
            average === null || average === undefined ? missing : t`Per transition`,
          ),
        ]}
      />
    </Card>
  )
}
