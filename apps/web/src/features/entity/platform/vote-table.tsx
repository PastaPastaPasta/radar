import { useLingui } from '@lingui/react/macro'
import type { ColumnDef } from '@tanstack/react-table'
import { useMemo, type ReactNode } from 'react'
import type { SourceStamp } from '@/data/envelope'
import type { PeVote } from '@/data/pe/schemas'
import { formatInt } from '@/lib/format'
import { systemContract } from '@/lib/well-known'
import { Badge, DataTable, Time, type DataTableProps, type LoadState } from '@/ui'
import { Entity } from '../Entity'
import { IdentityRef } from './IdentityRef'

export type VoteColumn =
  | 'voter'
  | 'voting-identity'
  | 'choice'
  | 'towards'
  | 'resource'
  | 'power'
  | 'contract'
  | 'transition'
  | 'time'

/** Platform Explorer's numbers for a vote's choice. */
const CHOICE = { abstain: 1, lock: 2 } as const

const VOTE_COLUMNS: readonly VoteColumn[] = [
  'voter',
  'voting-identity',
  'choice',
  'towards',
  'resource',
  'power',
  'contract',
  'time',
]

/** A vote's row id: its transition, or what tells it apart when Platform Explorer gives none. */
export const voteRowId = (v: PeVote) =>
  v.txHash ?? `${v.proTxHash}:${v.timestamp}:${(v.indexValues ?? []).join('/')}`

export interface VoteTableProps {
  rows: PeVote[]
  state: LoadState
  error?: unknown
  onRetry?: () => void
  paging?: DataTableProps<PeVote>['paging']
  /** Which columns to draw, in this order. */
  columns?: readonly VoteColumn[]
  caption?: string
  empty?: ReactNode
  source?: SourceStamp | SourceStamp[]
}

/** Platform Explorer's masternode votes as a table, and as cards on a phone. */
export function VoteTable({
  rows,
  state,
  error,
  onRetry,
  paging,
  columns = VOTE_COLUMNS,
  caption,
  empty,
  source,
}: VoteTableProps) {
  const { t } = useLingui()
  const columnDefs = useMemo(() => {
    const defs: Record<VoteColumn, ColumnDef<PeVote>> = {
      voter: {
        id: 'voter',
        header: t`Voter`,
        cell: ({ row }) => <Entity kind="masternode" id={row.original.proTxHash.toLowerCase()} />,
        enableSorting: false,
        meta: { phone: 'title' },
      },
      'voting-identity': {
        id: 'voting-identity',
        header: t`Voting identity`,
        cell: ({ row }) => <IdentityRef id={row.original.voterIdentifier} />,
        enableSorting: false,
        meta: { phone: 'hidden' },
      },
      choice: {
        id: 'choice',
        header: t`Choice`,
        cell: ({ row }) =>
          row.original.choice === CHOICE.lock ? (
            <Badge tone="danger">{t`Lock`}</Badge>
          ) : row.original.choice === CHOICE.abstain ? (
            <Badge tone="warning">{t`Abstain`}</Badge>
          ) : (
            <Badge>{t`Towards`}</Badge>
          ),
        enableSorting: false,
        meta: { phone: 'primary' },
      },
      towards: {
        id: 'towards',
        header: t`Towards`,
        cell: ({ row }) =>
          row.original.towardsIdentity ? <IdentityRef id={row.original.towardsIdentity} /> : '—',
        enableSorting: false,
        meta: { phone: 'secondary' },
      },
      resource: {
        id: 'resource',
        header: t`Resource`,
        cell: ({ row }) => {
          const v = row.original
          const id = v.indexValues?.[v.indexValues.length - 1]
          if (!id) return '—'
          const dpns =
            v.dataContractIdentifier === systemContract('dpns').id &&
            v.documentTypeName === 'domain'
          return (
            <Entity
              kind="contest"
              id={id}
              search={
                dpns
                  ? undefined
                  : {
                      contract: v.dataContractIdentifier ?? undefined,
                      type: v.documentTypeName ?? undefined,
                      index: v.indexName ?? undefined,
                    }
              }
            />
          )
        },
        enableSorting: false,
        meta: { phone: 'secondary' },
      },
      power: {
        id: 'power',
        header: t`Power`,
        cell: ({ row }) => formatInt(row.original.power ?? 0),
        enableSorting: false,
        meta: { align: 'end', numeric: true, phone: 'secondary' },
      },
      contract: {
        id: 'contract',
        header: t`Contract`,
        cell: ({ row }) =>
          row.original.dataContractIdentifier ? (
            <Entity kind="contract" id={row.original.dataContractIdentifier} />
          ) : (
            '—'
          ),
        enableSorting: false,
        meta: { phone: 'hidden' },
      },
      transition: {
        id: 'transition',
        header: t`Transition`,
        cell: ({ row }) =>
          row.original.txHash ? <Entity kind="transition" id={row.original.txHash} /> : '—',
        enableSorting: false,
        meta: { phone: 'hidden' },
      },
      time: {
        id: 'time',
        header: t`Time`,
        cell: ({ row }) => <Time ms={row.original.timestamp} mode="absolute" />,
        enableSorting: false,
        meta: { phone: 'secondary' },
      },
    }
    return columns.map((c) => defs[c])
  }, [t, columns])
  return (
    <DataTable
      caption={caption ?? t`Masternode votes`}
      columns={columnDefs}
      rows={rows}
      getRowId={voteRowId}
      state={state}
      error={error}
      onRetry={onRetry}
      paging={paging}
      empty={empty}
      source={source}
    />
  )
}
