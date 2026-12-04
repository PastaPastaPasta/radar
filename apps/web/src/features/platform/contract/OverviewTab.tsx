import { useLingui } from '@lingui/react/macro'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { stampOf, type Sourced } from '@/data/envelope'
import type { PeDataContract } from '@/data/pe/schemas'
import { IdentityRef } from '@/features/entity'
import { formatInt } from '@/lib/format'
import { isDevnet } from '@/lib/network'
import { Amount, Card, Empty, KeyValue, Skeleton, Time, Unavailable } from '@/ui'
import type { ContractContext } from './contract-context'
import { contractTransitionsPage, usePeEnabled } from './contract-data'
import { TypesList } from './TypesList'

const NONE = '—'

const count = (n: number | null | undefined): ReactNode => (n == null ? NONE : formatInt(n))

const gas = (n: number | null | undefined): ReactNode =>
  n == null ? NONE : <Amount value={BigInt(Math.round(n))} kind="credits" fiat />

export function OverviewTab({
  ctx,
  pe,
}: {
  ctx: ContractContext
  pe: UseQueryResult<Sourced<PeDataContract | null>>
}) {
  const { t } = useLingui()
  const record = pe.data?.data ?? null
  const peEnabled = usePeEnabled(ctx.net)
  const peUnavailable = !peEnabled && !isDevnet(ctx.net)
  const transitions = useQuery({
    ...contractTransitionsPage(ctx.net, ctx.id),
    enabled: peEnabled && record != null,
  })
  const loading = peEnabled && pe.isPending
  const pending = <Skeleton shape="line" width="10ch" />

  const totalTransitions = transitions.isPending ? pending : count(transitions.data?.data.total)

  const top = record?.topIdentity
  const topIdentity = top?.identifier ? (
    <IdentityRef id={top.identifier} />
  ) : top ? (
    <span className="rx-dim">{t({ message: 'None', context: 'top identity' })}</span>
  ) : (
    NONE
  )

  const tokensOnly = record != null && !record.documentsCount && (record.tokensCount ?? 0) > 0
  const busy = loading || (record != null && transitions.isPending)

  const rows = (r: PeDataContract | null) => [
    {
      label: t`Registered`,
      value: r ? r.timestamp ? <Time ms={r.timestamp} mode="both" /> : NONE : pending,
    },
    {
      label: t`Total transitions`,
      value: r ? totalTransitions : pending,
      source: transitions.data ? stampOf(transitions.data) : undefined,
      hint: t`Each document or token transition in a batch counts once.`,
    },
    { label: t`Documents`, value: r ? count(r.documentsCount) : pending },
    { label: t`Tokens`, value: r ? count(r.tokensCount) : pending },
    { label: t`Identities interacted`, value: r ? count(r.identitiesInteracted) : pending },
    {
      label: t`Top identity`,
      value: r ? topIdentity : pending,
      hint: t`Ranked by the documents it has written to this contract.`,
    },
    {
      label: t`Gas on documents and contract changes`,
      value: r ? gas(r.totalGasUsed) : pending,
      hint: tokensOnly
        ? t`Only this contract’s registration and updates: token transitions aren’t counted.`
        : t`Token transitions aren’t counted.`,
    },
    {
      label: t`Average gas per document or contract change`,
      value: r ? gas(r.averageGasUsed) : pending,
    },
  ]

  return (
    <div className="grid gap-4">
      <Card title={t`Document types`} layer="platform" source={ctx.stamp} id="types">
        <TypesList id={ctx.id} contract={ctx.contract} expanded={false} />
      </Card>
      {peUnavailable ? (
        <Card title={t`Activity`} layer="platform" id="activity">
          <Unavailable source="pe" title={t`Contract activity needs Platform Explorer`} />
        </Card>
      ) : null}
      {peEnabled ? (
        <Card
          title={t`Activity`}
          layer="platform"
          source={record ? pe.data : undefined}
          id="activity"
          state={pe.isError && !record ? 'error' : 'ready'}
          error={pe.error}
          onRetry={() => void pe.refetch()}
        >
          {record || loading ? (
            <div aria-busy={busy || undefined}>
              <KeyValue columns={2} items={rows(record)} />
            </div>
          ) : (
            <Empty
              kind="none-yet"
              title={t`Platform Explorer has no record of this contract yet.`}
            />
          )}
          {record?.description ? (
            <p className="mt-3 text-ink-2" translate="no">
              {record.description}
            </p>
          ) : null}
        </Card>
      ) : null}
    </div>
  )
}
