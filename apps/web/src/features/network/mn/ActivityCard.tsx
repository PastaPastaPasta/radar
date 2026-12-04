import { Trans, useLingui } from '@lingui/react/macro'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import type { Sourced } from '@/data/envelope'
import type { Page } from '@/data/page'
import type { PeQuery } from '@/data/pe/params'
import { peQueries } from '@/data/pe/queries'
import type { PeBlockSummary } from '@/data/pe/schemas'
import {
  chainStamps,
  IdentityRef,
  PlatformBlockTable,
  ScrollList,
  TransitionTable,
  usePageChain,
  VoteTable,
  voteRowId,
} from '@/features/entity'
import type { NetworkId } from '@/lib/network'
import { Card, Empty, SegFilter, TableTools } from '@/ui'
import type { MnContext } from './mn-context'
import { protxToBase58, voterIdentity, type MnActivity } from './mn-info'

/** Rows per page of the activity lists. */
export const ACTIVITY_PAGE = 25

/** Platform Explorer's query for page `n` of an activity list, newest first; page 1 sends no `page`. */
export const activityQuery = (n: number, extra: PeQuery = {}): PeQuery => ({
  limit: ACTIVITY_PAGE,
  order: 'desc',
  ...(n > 1 ? { page: n } : {}),
  ...extra,
})

/**
 * Platform Explorer pages a validator's blocks by block and transition pairs, so a page holds fewer blocks than its
 * limit when they carry transitions; a page that used every pair has another after it.
 */
export function moreBlocks(page: Page<PeBlockSummary>): boolean {
  return page.items.reduce((n, b) => n + Math.max(1, b.txs.length), 0) >= ACTIVITY_PAGE
}

/**
 * The blocks with every transition the loaded pages list for them: a block whose pairs straddle two pages comes back on
 * both, each time with part of its transitions.
 */
export function withAllTxs(
  rows: readonly PeBlockSummary[],
  pages: readonly { data: Sourced<Page<PeBlockSummary>> | undefined }[],
): PeBlockSummary[] {
  const txs = new Map<number, Set<unknown>>()
  for (const page of pages) {
    for (const b of page.data?.data.items ?? []) {
      const seen = txs.get(b.header.height) ?? new Set()
      b.txs.forEach((tx) => seen.add(tx))
      txs.set(b.header.height, seen)
    }
  }
  return rows.map((b) => ({ ...b, txs: [...(txs.get(b.header.height) ?? b.txs)] }))
}

const morePages = <Row,>(page: Page<Row>, n: number) =>
  page.total === undefined ? page.items.length >= ACTIVITY_PAGE : n * ACTIVITY_PAGE < page.total

/** The page after `n` of an activity list, or none at its end. */
const nextOf =
  <Row,>(more: (page: Page<Row>, n: number) => boolean) =>
  (p: Sourced<Page<Row>>, n: number) =>
    more(p.data, n) ? n + 1 : undefined

const prev = (n: number) => (n > 1 ? n - 1 : undefined)

/** A list's size from its first page: Platform Explorer gives an empty list no total. */
const countOf = (first: Sourced<Page<unknown>> | undefined): number | undefined =>
  first === undefined
    ? undefined
    : (first.data.total ?? (first.data.items.length === 0 ? 0 : undefined))

function queriesOf(net: NetworkId, protx: string, identity: string, voter: string | null) {
  return {
    blocks: (n: number) => peQueries.validatorBlocks(net, protx, activityQuery(n)),
    votes: (n: number) =>
      peQueries.masternodeVotes(net, activityQuery(n, { voter_identity: voter ?? '' })),
    transitions: (n: number) => peQueries.identityTransactions(net, identity, activityQuery(n)),
  }
}

/**
 * The blocks this evonode proposed, the votes it cast and its identity's transitions, from Platform Explorer. The tab
 * leaves it out in Decentralized only mode, where its notice names these lists.
 */
export function ActivityCard({ ctx, list }: { ctx: MnContext; list: MnActivity | undefined }) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const current: MnActivity = list ?? 'blocks'
  const identity = protxToBase58(ctx.protx)
  const votingAddress = ctx.f?.votingAddress ?? ctx.d?.voting_address ?? null
  const voter = votingAddress ? voterIdentity(ctx.protx, votingAddress) : null
  const q = queriesOf(ctx.net, ctx.protx, identity, voter)
  const counts = {
    blocks: countOf(useQuery(q.blocks(1)).data),
    votes: countOf(useQuery({ ...q.votes(1), enabled: voter !== null }).data),
    transitions: countOf(useQuery(q.transitions(1)).data),
  }
  const options: { id: MnActivity; label: string }[] = [
    { id: 'blocks', label: t`Blocks proposed` },
    { id: 'votes', label: t`Votes` },
    { id: 'transitions', label: t`Transitions` },
  ]
  const notes: Record<MnActivity, ReactNode> = {
    blocks: t`The Platform blocks this evonode proposed, newest first.`,
    votes: voter ? (
      <Trans>
        Contested-resource votes cast as its voting identity <IdentityRef id={voter} />. That
        identity comes from the current voting key, so votes cast with an earlier key aren’t listed.
      </Trans>
    ) : null,
    transitions: (
      <Trans>
        Transitions its Platform identity <IdentityRef id={identity} /> sent or received. Platform
        credits its rewards without a transition, so they aren’t listed here.
      </Trans>
    ),
  }
  return (
    <Card
      title={t`Activity`}
      layer="platform"
      id="validator-activity"
      subtitle={t`From Platform Explorer’s index of Platform.`}
    >
      <div className="grid gap-3" data-activity={current}>
        <TableTools>
          <SegFilter
            label={t`Activity`}
            value={current}
            options={options.map((o) => ({ ...o, count: counts[o.id] }))}
            onChange={(id) => {
              void navigate({
                to: '.',
                search: ((prev: Record<string, unknown>) => ({
                  ...prev,
                  activity: id === 'blocks' ? undefined : id,
                })) as never,
                replace: true,
                resetScroll: false,
              })
            }}
          />
        </TableTools>
        {notes[current] ? (
          <p className="m-0 text-ink-2 text-sm" data-activity-note>
            {notes[current]}
          </p>
        ) : null}
        {current === 'blocks' ? (
          <Blocks query={q.blocks} protx={ctx.protx} />
        ) : current === 'votes' ? (
          voter ? (
            <Votes query={q.votes} voter={voter} />
          ) : (
            <Empty
              kind="none-yet"
              title={t`Radar doesn’t know this evonode’s voting key, so it can’t name the identity it votes as.`}
            />
          )
        ) : (
          <Transitions query={q.transitions} identity={identity} />
        )}
      </div>
    </Card>
  )
}

type Queries = ReturnType<typeof queriesOf>

function Blocks({ query, protx }: { query: Queries['blocks']; protx: string }) {
  const { t } = useLingui()
  const chain = usePageChain({
    listKey: `validator-blocks\u0000${protx}`,
    start: 1,
    query,
    rows: (p) => p.data.items,
    getRowId: (b) => String(b.header.height),
    next: nextOf(moreBlocks),
    prev,
  })
  return (
    <ScrollList chain={chain}>
      <PlatformBlockTable
        rows={withAllTxs(chain.rows, chain.pages)}
        state={chain.state}
        error={chain.error}
        onRetry={chain.onRetry}
        paging={chain.paging}
        source={chainStamps(chain.pages)}
        columns={['height', 'hash', 'transitions', 'time']}
        caption={t`Blocks proposed`}
        empty={<Empty kind="none-yet" title={t`This evonode hasn’t proposed a block yet.`} />}
      />
    </ScrollList>
  )
}

function Votes({ query, voter }: { query: Queries['votes']; voter: string }) {
  const { t } = useLingui()
  const chain = usePageChain({
    listKey: `validator-votes\u0000${voter}`,
    start: 1,
    query,
    rows: (p) => p.data.items,
    getRowId: voteRowId,
    next: nextOf(morePages),
    prev,
  })
  return (
    <ScrollList chain={chain}>
      <VoteTable
        rows={chain.rows}
        state={chain.state}
        error={chain.error}
        onRetry={chain.onRetry}
        paging={chain.paging}
        source={chainStamps(chain.pages)}
        columns={['resource', 'choice', 'towards', 'power', 'transition', 'time']}
        caption={t`Votes`}
        empty={
          <Empty
            kind="none-yet"
            title={t`No contested-resource votes were cast as this voting identity.`}
          />
        }
      />
    </ScrollList>
  )
}

function Transitions({ query, identity }: { query: Queries['transitions']; identity: string }) {
  const { t } = useLingui()
  const chain = usePageChain({
    listKey: `validator-transitions\u0000${identity}`,
    start: 1,
    query,
    rows: (p) => p.data.items,
    getRowId: (r) => r.hash,
    next: nextOf(morePages),
    prev,
  })
  return (
    <ScrollList chain={chain}>
      <TransitionTable
        rows={chain.rows}
        state={chain.state}
        error={chain.error}
        onRetry={chain.onRetry}
        paging={chain.paging}
        source={chainStamps(chain.pages)}
        columns={['type', 'hash', 'status', 'block', 'time']}
        caption={t`Transitions`}
        empty={<Empty kind="none-yet" title={t`This evonode’s identity has no transitions yet.`} />}
      />
    </ScrollList>
  )
}
