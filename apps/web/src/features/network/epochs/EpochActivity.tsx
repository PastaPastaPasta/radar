import { useLingui } from '@lingui/react/macro'
import { useQuery } from '@tanstack/react-query'
import { useDecentralizedOnly } from '@/data/health'
import { peQueries } from '@/data/pe/queries'
import type { PeEpochDetail } from '@/data/pe/schemas'
import { IdentityRef, useNetwork } from '@/features/entity'
import { formatInt, formatNumber } from '@/lib/format'
import { isDevnet } from '@/lib/network'
import { Card, Empty, KeyValue, Unavailable, queryView, stampsOf, useAfterIdle } from '@/ui'
import { useCurrentEpoch } from './current-epoch'

const count = (n: number | null | undefined) => (n == null ? '—' : formatInt(n))

/**
 * G11: Platform Explorer's per-epoch activity: transitions, documents, names, votes and block time, from its index.
 * While the epoch runs the counts are so far, and the per-second rate (an average over the whole epoch) is left out.
 */
export function EpochActivity({
  index,
  current,
  after,
}: {
  index: number | undefined
  current: boolean
  /** The read the epoch's number comes from: its failure is the card's while the number is unknown. */
  after?: Parameters<typeof queryView>[1]
}) {
  const { t } = useLingui()
  const net = useNetwork()
  const off = useDecentralizedOnly()
  const devnet = isDevnet(net)
  const ready = useAfterIdle()
  const query = useQuery({
    ...peQueries.epoch(net, index ?? 0),
    enabled: ready && index !== undefined && !off && !devnet,
  })
  const detail = !off && !devnet ? query.data?.data : undefined
  return (
    <Card
      id="epoch-activity"
      layer="network"
      title={current ? t`Activity so far` : t`Activity`}
      subtitle={
        current
          ? t`Platform Explorer’s counts from its index, not proof-checked. The rate per second comes once the epoch ends.`
          : t`Platform Explorer’s counts from its index, not proof-checked.`
      }
      source={off || devnet ? [] : stampsOf(query.data)}
      {...(off || devnet ? {} : queryView(query, after))}
    >
      {off ? (
        <Unavailable compact source="pe" />
      ) : devnet ? (
        <Empty kind="unsupported-network" title={t`Platform Explorer doesn’t index devnets`} />
      ) : detail ? (
        <Figures detail={detail} current={current} />
      ) : null}
    </Card>
  )
}

/** The current epoch's activity so far, for /epochs. */
export function CurrentEpochActivity() {
  const net = useNetwork()
  const ready = useAfterIdle()
  const tip = useCurrentEpoch(net, ready)
  return <EpochActivity index={tip.data?.data.index} current after={tip} />
}

function Figures({ detail, current }: { detail: PeEpochDetail; current: boolean }) {
  const { t } = useLingui()
  const voter = detail.bestVoter
  const resource = detail.topVotedResource
  const tally = (v: NonNullable<PeEpochDetail['bestVoter']>) =>
    t`${formatInt(v.totalCountTowardsIdentity)} towards, ${formatInt(v.totalCountAbstain)} abstain, ${formatInt(v.totalCountLock)} lock`
  const allTime = (v: NonNullable<PeEpochDetail['topVotedResource']>) =>
    t`Its votes in every epoch: ${formatInt(v.totalCountTowardsIdentity)} towards, ${formatInt(v.totalCountAbstain)} abstain, ${formatInt(v.totalCountLock)} lock`
  return (
    <KeyValue
      columns={2}
      items={[
        {
          label: t`Transitions`,
          value: count(detail.totalTxCount),
          hint: t`Every state transition, failed ones included`,
        },
        ...(current
          ? []
          : [
              {
                label: t`Transitions per second`,
                value:
                  detail.tps == null
                    ? '—'
                    : formatNumber(detail.tps, { maximumSignificantDigits: 3 }),
                hint: t`Averaged over the whole epoch`,
              },
            ]),
        {
          label: t`Average block time`,
          value:
            detail.avgBlockTime == null
              ? '—'
              : t`${formatNumber(detail.avgBlockTime / 1000, { maximumFractionDigits: 1 })} s`,
        },
        {
          label: t`Documents created`,
          value: count(detail.totalCreatedDocumentsCount),
          hint: t`Document creates that succeeded, deleted documents included`,
        },
        {
          label: t`Documents deleted`,
          value: count(detail.totalDeletedDocumentsCount),
          hint: t`Document deletes that succeeded`,
        },
        {
          label: t`Names registered`,
          value: count(detail.totalRegisteredNamesCount),
          hint: t`DPNS name creates that succeeded, names put to a vote included`,
        },
        {
          label: t`Contested creates`,
          value: count(detail.totalContestedDocumentsCount),
          hint: t`Document creates that entered a contest, in any contract`,
        },
        {
          label: t`Masternode votes`,
          value: count(detail.totalVotesCount),
          hint: t`Vote transitions that succeeded`,
        },
        {
          label: t`Top voter`,
          value: voter?.identifier ? <IdentityRef id={voter.identifier} /> : '—',
          hint: voter?.identifier ? tally(voter) : undefined,
        },
        {
          label: t`Most-voted resource`,
          value: resource?.resourceValue?.length ? (
            <span className="rx-mono">{resource.resourceValue.map(String).join(' / ')}</span>
          ) : (
            '—'
          ),
          hint: resource?.resourceValue?.length ? allTime(resource) : undefined,
        },
      ]}
    />
  )
}
