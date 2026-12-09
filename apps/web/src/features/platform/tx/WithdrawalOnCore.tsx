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

/** Drive's withdrawal statuses, the likeliest first: a withdrawal Core has paid is COMPLETE. */
const COMPLETE = 3
const BROADCAST = 2
const POOLED = 1
const QUEUED = 0
const EXPIRED = 4
const STATUSES = [COMPLETE, BROADCAST, POOLED, QUEUED, EXPIRED]

/** Core mines a signed withdrawal within a few blocks, and refuses it after 48: the search stops well inside that. */
const BLOCKS_SEARCHED = 12

const num = (v: unknown): number | undefined =>
  typeof v === 'bigint' || typeof v === 'number' ? Number(v) : undefined

function base64Of(v: unknown): string | undefined {
  if (typeof v === 'string') return v
  if (v instanceof Uint8Array) return btoa(String.fromCharCode(...v))
  return undefined
}

/**
 * Where a credit withdrawal went on Core. The transition makes a document in the Withdrawals contract at its block's
 * time; that document carries the withdrawal's index and the Core height it was signed at, and the Core transaction
 * that pays it (an asset unlock with the same index) is in one of the next blocks.
 */
export function WithdrawalOnCore({ owner, at }: { owner: string; at: number }) {
  const { t } = useLingui()
  const net = useNetwork()
  const client = useQueryClient()
  const contractId = systemContract('withdrawals').id

  const found = useQuery({
    queryKey: viewKeys(net, 'ptx-withdrawal', { owner, at }),
    queryFn: async () => {
      for (const status of STATUSES) {
        const read = await client.fetchQuery(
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
            limit: 1,
          }),
        )
        const document = read.data[0]
        if (document) return { document, status, stamp: stampOf(read) }
      }
      return null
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
    queryFn: async () => {
      if (index === undefined || signed === undefined) return null
      for (let height = signed; height <= signed + BLOCKS_SEARCHED; height++) {
        let block
        try {
          block = await client.fetchQuery(coreQueries.block(net, { height }))
        } catch {
          return null
        }
        if (!block.data) return null
        const tx = block.data.txs.find(
          (x) => x.payload?.kind === 'assetUnlockTx' && num(x.payload.index) === index,
        )
        if (tx) return { txid: tx.txid, height, stamp: stampOf(block) }
      }
      return null
    },
    staleTime: (query) => (query.state.data ? Infinity : 30_000),
    retry: 1,
  })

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
      <Badge tone="danger">{t`Expired (refunded)`}</Badge>
    ) : (
      '…'
    )
  const coreTx = !sent ? (
    status === EXPIRED ? (
      t`None: Core never mined it, and the credits went back to the identity.`
    ) : status === undefined ? (
      '…'
    ) : (
      t`Not sent to Core yet`
    )
  ) : paid.data ? (
    <Entity kind="tx" id={paid.data.txid} />
  ) : paid.isPending ? (
    t`Looking for it on Core…`
  ) : signed === undefined ? (
    '—'
  ) : (
    t`Not found in the ${formatInt(BLOCKS_SEARCHED)} Core blocks after block ${formatInt(signed)}, where it was signed.`
  )

  return (
    <div data-withdrawal-on-core={paid.data ? 'found' : (status ?? 'pending')}>
      <Card
        layer="core"
        title={t`On Core`}
        subtitle={t`The Core transaction that pays this withdrawal out.`}
        source={[found.data?.stamp, paid.data?.stamp].filter((x) => x !== undefined)}
        state={found.isError ? 'error' : 'ready'}
        error={found.error}
        onRetry={() => void found.refetch()}
      >
        <KeyValue
          columns={2}
          items={[
            { label: t`Core transaction`, value: coreTx },
            { label: t`Withdrawal`, value: statusBadge },
            ...(paid.data
              ? [
                  {
                    label: t`Core block`,
                    value: (
                      <Entity
                        kind="block"
                        id={String(paid.data.height)}
                        label={formatInt(paid.data.height)}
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
