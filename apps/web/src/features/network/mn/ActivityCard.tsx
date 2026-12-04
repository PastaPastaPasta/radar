import { Trans, useLingui } from '@lingui/react/macro'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useMemo, useRef, useState, type ReactNode } from 'react'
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
import { formatInt } from '@/lib/format'
import { Card, Empty, SegFilter, Skeleton, TableTools } from '@/ui'
import { observerAvailable, useNear } from '@/ui/infinite'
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
 * The blocks with every transition the pages read so far list for them: a block whose pairs straddle two pages comes
 * back on both, each time with part of its transitions. `seen` keeps them once a page leaves the chain's window.
 */
export function withAllTxs(
  rows: readonly PeBlockSummary[],
  pages: readonly { data: Sourced<Page<PeBlockSummary>> | undefined }[],
  seen = new Map<number, Set<unknown>>(),
): PeBlockSummary[] {
  for (const page of pages) {
    for (const b of page.data?.data.items ?? []) {
      const txs = seen.get(b.header.height) ?? new Set()
      b.txs.forEach((tx) => txs.add(tx))
      seen.set(b.header.height, txs)
    }
  }
  return rows.map((b) => ({ ...b, txs: [...(seen.get(b.header.height) ?? b.txs)] }))
}

const morePages = <Row,>(page: Page<Row>, n: number) =>
  page.total === undefined ? page.items.length >= ACTIVITY_PAGE : n * ACTIVITY_PAGE < page.total

/** The page after `n` of an activity list, or none at its end. */
const nextOf =
  <Row,>(more: (page: Page<Row>, n: number) => boolean) =>
  (p: Sourced<Page<Row>>, n: number) =>
    more(p.data, n) ? n + 1 : undefined

const prev = (n: number) => (n > 1 ? n - 1 : undefined)

type CountState =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'none' }
  | { kind: 'n'; n: number; atLeast: boolean }

/**
 * What a list's count query says: still loading, failed, not asked, or a number. Platform Explorer gives an empty list
 * no total; a list with rows and no total counts the rows on its first page, as a lower bound.
 */
export function countState(
  query: { isError: boolean; data: Sourced<Page<unknown>> | undefined },
  asked: boolean,
): CountState {
  if (!asked) return { kind: 'none' }
  if (query.isError && !query.data) return { kind: 'failed' }
  if (!query.data) return { kind: 'loading' }
  const { total, items } = query.data.data
  return total === undefined
    ? { kind: 'n', n: items.length, atLeast: items.length > 0 }
    : { kind: 'n', n: total, atLeast: false }
}

/**
 * A switch label with its count. The count's slot is there from the start, so the label doesn't grow as counts
 * arrive; a count Platform Explorer didn't answer is marked rather than left out.
 */
function Counted({ label, count }: { label: string; count: CountState }) {
  const { t } = useLingui()
  return (
    <>
      {label}
      <span className="dh-count" data-count={count.kind}>
        {' '}
        {count.kind === 'n' ? (
          `${formatInt(count.n)}${count.atLeast ? '+' : ''}`
        ) : count.kind === 'failed' ? (
          <>
            <span aria-hidden="true">!</span>
            <span className="dh-sr">{t`count unavailable`}</span>
          </>
        ) : (
          <span aria-hidden="true">{count.kind === 'loading' ? '…' : '—'}</span>
        )}
      </span>
    </>
  )
}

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
  const ref = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(() => !observerAvailable())
  useNear(ref, () => setNear(true), !near)
  const current: MnActivity = list ?? 'blocks'
  const identity = protxToBase58(ctx.protx)
  // Until DAPI's list answers, the voting key may be newer than Radar's crawl says.
  const votingAddress = ctx.dapiSettled
    ? (ctx.f?.votingAddress ?? ctx.d?.voting_address ?? null)
    : null
  const voter = votingAddress ? voterIdentity(ctx.protx, votingAddress) : null
  const q = queriesOf(ctx.net, ctx.protx, identity, voter)
  const blocks = useQuery({ ...q.blocks(1), enabled: near })
  const votes = useQuery({ ...q.votes(1), enabled: near && voter !== null })
  const transitions = useQuery({ ...q.transitions(1), enabled: near })
  const counts: Record<MnActivity, CountState> = {
    blocks: countState(blocks, true),
    votes: ctx.dapiSettled ? countState(votes, voter !== null) : { kind: 'loading' },
    transitions: countState(transitions, true),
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
      <div ref={ref} className="grid grid-cols-1 gap-3" data-activity={current}>
        <TableTools>
          <div className="max-w-full min-w-0 overflow-x-auto [&_.rx-seg]:flex-nowrap [&_.rx-seg_button]:shrink-0 [&_.rx-seg_button]:whitespace-nowrap">
            <SegFilter
              label={t`Activity`}
              value={current}
              options={options.map((o) => ({
                id: o.id,
                label: <Counted label={o.label} count={counts[o.id]} />,
              }))}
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
          </div>
        </TableTools>
        {notes[current] ? (
          <p className="m-0 text-ink-2 text-sm" data-activity-note>
            {notes[current]}
          </p>
        ) : null}
        {!near ? (
          <div className="min-h-[400px]" data-activity-waiting />
        ) : current === 'blocks' ? (
          <Blocks query={q.blocks} protx={ctx.protx} />
        ) : current === 'votes' ? (
          voter ? (
            <Votes query={q.votes} voter={voter} />
          ) : !ctx.dapiSettled ? (
            <Skeleton shape="block" height={400} />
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
  // Transitions of blocks already read, kept for the evonode while the list is open.
  const seen = useMemo(() => (protx ? new Map<number, Set<unknown>>() : undefined), [protx])
  return (
    <ScrollList chain={chain}>
      <PlatformBlockTable
        rows={withAllTxs(chain.rows, chain.pages, seen)}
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
