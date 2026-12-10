import { useLingui } from '@lingui/react/macro'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { coreQueries } from '@/data/core/queries'
import { stampOf } from '@/data/envelope'
import { viewKeys } from '@/data/query/keys'
import { sdkQueries } from '@/data/sdk/queries'
import { Entity, useNetwork } from '@/features/entity'
import { formatInt } from '@/lib/format'
import { systemContract } from '@/lib/well-known'
import { Badge, Card, KeyValue } from '@/ui'
import { scriptAddressOf } from './decoded'
import {
  BLOCKS_SEARCHED,
  BROADCAST,
  COMPLETE,
  EXPIRED,
  POOLED,
  QUEUED,
  STATUSES,
  findAssetUnlock,
  num,
  pickWithdrawal,
} from './withdrawal'

/** More withdrawals than one identity gets into one block. */
const SAME_BLOCK = 10

function base64Of(v: unknown): string | undefined {
  if (typeof v === 'string') return v
  if (v instanceof Uint8Array) return btoa(String.fromCharCode(...v))
  return undefined
}

/**
 * Where a credit withdrawal went on Core. The transition makes a document in the Withdrawals contract at its block's
 * time; that document carries the withdrawal's index and the Core height it was signed at, and the Core transaction
 * that pays it (an asset unlock with the same index) is in one of the blocks after that height.
 */
export function WithdrawalOnCore({
  owner,
  at,
  amount,
}: {
  owner: string
  at: number
  amount: unknown
}) {
  const { t } = useLingui()
  const net = useNetwork()
  const client = useQueryClient()
  const contractId = systemContract('withdrawals').id

  const found = useQuery({
    queryKey: viewKeys(net, 'ptx-withdrawal', { owner, at, amount: String(amount) }),
    queryFn: async () => {
      const reads = await Promise.all(
        STATUSES.map((status) =>
          client.fetchQuery(
            sdkQueries['documents.query'](net, {
              contractId,
              type: 'withdrawal',
              where: [
                ['$ownerId', '==', owner],
                ['status', '==', status],
                ['$createdAt', '==', at],
              ],
              orderBy: [
                ['status', 'asc'],
                ['$createdAt', 'asc'],
              ],
              limit: SAME_BLOCK,
            }),
          ),
        ),
      )
      const picked = pickWithdrawal(
        reads.flatMap((read, i) =>
          read.data.map((document) => ({ document, status: STATUSES[i]!, stamp: stampOf(read) })),
        ),
        amount,
      )
      return picked ?? null
    },
    staleTime: 30_000,
    retry: 1,
  })
  const document = found.data?.document
  const status = found.data?.status
  const index = num(document?.data.transactionIndex)
  const signed = num(document?.data.transactionSignHeight)
  const script = base64Of(document?.data.outputScript)
  const address = script ? scriptAddressOf(script, net) : undefined
  const sent = status === COMPLETE || status === BROADCAST

  const paid = useQuery({
    queryKey: viewKeys(net, 'ptx-withdrawal-core', { index, signed }),
    enabled: sent && index !== undefined && signed !== undefined,
    queryFn: ({ signal }) =>
      findAssetUnlock(
        async (height) => {
          signal.throwIfAborted()
          const block = await client.fetchQuery(coreQueries.block(net, { height }))
          return block.data ? { txs: block.data.txs, stamp: stampOf(block) } : null
        },
        index ?? 0,
        signed ?? 0,
      ),
    staleTime: (query) => (query.state.data?.kind === 'found' ? Infinity : 30_000),
    retry: false,
  })
  const onCore = paid.data?.kind === 'found' ? paid.data : undefined

  if (found.isSuccess && !document) return null

  const statusBadge =
    status === COMPLETE ? (
      <Badge tone="success">{t`Complete`}</Badge>
    ) : status === BROADCAST ? (
      <Badge>{t`Broadcast`}</Badge>
    ) : status === POOLED ? (
      <Badge>{t`Pooled`}</Badge>
    ) : status === QUEUED ? (
      <Badge>{t({ message: 'Queued', context: 'withdrawal status' })}</Badge>
    ) : status === EXPIRED ? (
      <Badge tone="warning">{t`Expired`}</Badge>
    ) : (
      '…'
    )
  const coreTx = !sent ? (
    status === EXPIRED ? (
      t`None yet: Core did not mine it in time, and Platform signs it again.`
    ) : status === undefined ? (
      '…'
    ) : (
      t`Not sent to Core yet`
    )
  ) : onCore ? (
    <Entity kind="tx" id={onCore.txid} />
  ) : paid.isLoading ? (
    t`Looking for it on Core…`
  ) : signed === undefined || !paid.data ? (
    '—'
  ) : paid.data.kind === 'tip' ? (
    t`Not mined yet`
  ) : (
    t`Not found in the ${formatInt(BLOCKS_SEARCHED)} Core blocks after block ${formatInt(signed)}, where it was signed.`
  )
  const failed = found.isError ? found : paid.isError ? paid : undefined

  return (
    <div data-withdrawal-on-core={onCore ? 'found' : (status ?? 'pending')}>
      <Card
        layer="core"
        title={t`On Core`}
        subtitle={t`The Core transaction that pays this withdrawal out.`}
        source={[found.data?.stamp, onCore?.stamp].filter((x) => x !== undefined)}
        state={failed ? 'error' : 'ready'}
        error={failed?.error}
        onRetry={() => void failed?.refetch()}
      >
        <KeyValue
          columns={2}
          items={[
            { label: t`Core transaction`, value: coreTx },
            { label: t`Withdrawal`, value: statusBadge },
            ...(onCore
              ? [
                  {
                    label: t`Core block`,
                    value: (
                      <Entity
                        kind="block"
                        id={String(onCore.height)}
                        label={formatInt(onCore.height)}
                      />
                    ),
                  },
                ]
              : []),
            ...(address
              ? [{ label: t`Paid to`, value: <Entity kind="address" id={address} /> }]
              : []),
            ...(document
              ? [
                  {
                    label: t`Withdrawal index`,
                    value: index === undefined ? '—' : formatInt(index),
                    hint: (
                      <Entity
                        kind="document"
                        id={`${contractId}/withdrawal/${document.id}`}
                        label={t`Withdrawal document`}
                      />
                    ),
                  },
                ]
              : []),
          ]}
        />
      </Card>
    </div>
  )
}
