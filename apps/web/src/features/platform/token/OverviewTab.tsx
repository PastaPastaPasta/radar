import type { ReactNode } from 'react'
import { useLingui } from '@lingui/react/macro'
import { useQuery } from '@tanstack/react-query'
import { stampOf, type SourceStamp } from '@/data/envelope'
import { useDecentralizedOnly } from '@/data/health'
import { peQueries } from '@/data/pe/queries'
import { sdkBatchers, sdkQueries } from '@/data/sdk/queries'
import { Entity, IdentityRef, PageLink } from '@/features/entity'
import { isDevnet } from '@/lib/network'
import { formatInt } from '@/lib/format'
import { Amount, Badge, Card, Empty, ErrorState, KeyValue, Time, Unavailable } from '@/ui'
import { loadState } from '../identity/common'
import { ByContractForm } from './ByContractForm'
import type { TokenView } from './use-token'

export function OverviewTab({ token }: { token: TokenView }) {
  const { t } = useLingui()
  const { id, net, origin } = token
  const supply = useQuery(sdkQueries['tokens.totalSupply'](net, { tokenId: id }))
  const status = useQuery(sdkBatchers.tokenStatus.queryOptions(net, id))
  const price = useQuery(sdkQueries['tokens.directPurchasePrices'](net, { tokenIds: [id] }))
  const stamps: SourceStamp[] = [
    ...token.stamps,
    ...(supply.data ? [stampOf(supply.data)] : []),
    ...(status.data ? [stampOf(status.data)] : []),
    ...(price.data ? [stampOf(price.data)] : []),
  ]
  const priceOf = price.data?.data.get(id) ?? null

  return (
    <div className="grid gap-6">
      <Card
        title={t`Summary`}
        layer="platform"
        id="token-summary"
        source={stamps}
        state={loadState(supply)}
        error={supply.error}
        onRetry={() => void supply.refetch()}
      >
        <KeyValue
          columns={2}
          items={[
            {
              label: t`Direct purchase price`,
              value: price.isPending ? (
                t`Loading…`
              ) : price.isError ? (
                t`Not available right now`
              ) : priceOf ? (
                <Amount value={priceOf.currentPrice} kind="credits" fiat />
              ) : (
                t`Not for sale`
              ),
              hint:
                priceOf && priceOf.basePrice !== priceOf.currentPrice
                  ? t`Base price ${formatInt(priceOf.basePrice)} credits`
                  : undefined,
            },
            {
              label: t`Status`,
              value: status.isPending ? (
                t`Loading…`
              ) : status.isError ? (
                t`Not available right now`
              ) : status.data?.data?.paused ? (
                <Badge tone="warning">{t`Paused`}</Badge>
              ) : (
                <Badge tone="success">{t({ message: 'Active', context: 'token status' })}</Badge>
              ),
            },
            {
              label: t`Defined by contract`,
              value: origin ? (
                <Entity kind="contract" id={origin.contractId} search={{ tab: 'tokens' }} />
              ) : (
                '—'
              ),
            },
            {
              label: t`Position in the contract`,
              value: origin ? (
                <PageLink to={`/contract/${origin.contractId}`} search={{ tab: 'tokens' }}>
                  {formatInt(origin.position)}
                </PageLink>
              ) : (
                '—'
              ),
            },
          ]}
        />
      </Card>
      <ActivityNote token={token} />
      <Card title={t`Open another token by contract and position`} layer="platform">
        <ByContractForm
          contract={origin?.contractId}
          position={origin ? String(origin.position) : ''}
        />
      </Card>
    </div>
  )
}

/**
 * Holders, activity and the token's digest come from Platform Explorer's index, which Decentralized only mode keeps
 * off and devnets lack. The creator is the defining contract's owner, proved by the SDK, with PE's owner as fallback.
 */
function ActivityNote({ token }: { token: TokenView }) {
  const { t } = useLingui()
  const decentralized = useDecentralizedOnly()
  const peOn = !decentralized && !isDevnet(token.net)
  const indexed = useQuery({ ...peQueries.token(token.net, token.id), enabled: peOn })
  const record = indexed.data?.data ?? undefined
  const contractId = token.origin?.contractId ?? ''
  const peContract = useQuery({
    ...peQueries.dataContract(token.net, contractId),
    enabled: peOn && contractId !== '',
  })
  const sameTransition =
    record?.timestamp != null && peContract.data?.data?.timestamp === record.timestamp
  const created = sameTransition ? peContract.data : undefined
  const proved = token.contract.data?.data?.ownerId
  const sdkWaiting = token.contract.isPending
  const creatorId = proved ?? (sdkWaiting ? undefined : record?.owner?.identifier)
  const stamps: SourceStamp[] = [
    ...(peOn && indexed.data ? [stampOf(indexed.data)] : []),
    ...(created?.data?.txHash ? [stampOf(created)] : []),
    ...(proved && token.contract.data ? [stampOf(token.contract.data)] : []),
  ]
  const creator = {
    label: t`Creator`,
    value: creatorId ? (
      <IdentityRef id={creatorId} />
    ) : sdkWaiting || (peOn && indexed.isPending) ? (
      t`Loading…`
    ) : (
      t`Not available right now`
    ),
    hint: proved
      ? t`Owner of the contract that defines the token`
      : creatorId
        ? t`From Platform Explorer`
        : undefined,
  }
  if (!peOn) {
    return (
      <Card
        title={t`Holders and activity`}
        layer="platform"
        id="token-activity-note"
        source={stamps}
      >
        <KeyValue items={[creator]} />
        {decentralized ? (
          <Unavailable
            source="pe"
            title={t`Platform keeps no list of a token's holders or transfers; this needs Platform Explorer's index`}
          />
        ) : (
          <Empty kind="unsupported-network" title={t`Platform Explorer doesn't index devnets`} />
        )}
      </Card>
    )
  }
  const pending = indexed.isPending
  const failed = indexed.isError
  const pe = (value: ReactNode, known: boolean) =>
    pending ? t`Loading…` : failed ? t`Not available right now` : known ? value : '—'
  const count = (n: number | null | undefined) => pe(formatInt(n ?? 0), n != null)
  const gas = record?.totalGasUsed
  const txHash = created?.data?.txHash
  const reserved = '\u00a0'
  return (
    <Card
      title={t`Holders and activity`}
      layer="platform"
      id="token-activity-note"
      source={stamps}
      busy={pending}
    >
      <KeyValue
        columns={2}
        items={[
          {
            label: t`Transitions recorded`,
            value: count(record?.totalTransitionsCount),
            hint: (
              <>
                <PageLink to={`/token/${token.id}`} search={{ tab: 'activity' }}>
                  {t`See the activity`}
                </PageLink>
                {' · '}
                <PageLink to={`/token/${token.id}`} search={{ tab: 'holders' }}>
                  {t`See the holders`}
                </PageLink>
              </>
            ),
          },
          {
            label: t`Gas spent on transitions`,
            value: pe(gas != null ? <Amount value={gas} kind="credits" /> : null, gas != null),
            hint: pending
              ? reserved
              : gas != null && !failed
                ? t`${formatInt(gas)} credits, not counting the token's registration`
                : undefined,
          },
          { label: t`Burn transitions`, value: count(record?.totalBurnTransitionsCount) },
          { label: t`Freeze transitions`, value: count(record?.totalFreezeTransitionsCount) },
          {
            label: t`Created`,
            value: pe(
              record?.timestamp != null ? <Time ms={record.timestamp} mode="both" /> : null,
              record?.timestamp != null,
            ),
            hint: txHash ? (
              <Entity kind="transition" id={txHash} />
            ) : peContract.isPending && contractId !== '' ? (
              reserved
            ) : undefined,
          },
          creator,
        ]}
      />
      {failed ? (
        <ErrorState
          error={indexed.error}
          source="pe"
          onRetry={() => void indexed.refetch()}
          compact
        />
      ) : null}
    </Card>
  )
}
