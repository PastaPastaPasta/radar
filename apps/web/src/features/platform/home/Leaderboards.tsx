import { useLingui } from '@lingui/react/macro'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useState, type CSSProperties, type ReactNode } from 'react'
import type { Sourced } from '@/data/envelope'
import { rangeWindow } from '@/data/pe/params'
import { peQueries } from '@/data/pe/queries'
import { Entity, IdentityRef, PageLink, useNetwork } from '@/features/entity'
import { formatInt } from '@/lib/format'
import { Amount, Card, SegFilter, Time, queryView, stampsOf } from '@/ui'
import { arrangeBoards, type Placement } from './arrange'
import { keepWithinNetwork, SPAN_FRESH_MS, VALIDATOR_SET_PAGE } from './queries'
import { BOARD_PAGE, boardRows, newestFirst, topFloor, type Ranked } from './rank'
import { useTokenName } from '../tokens/token-name'
import { Validators } from './Validators'

const TOP = 10
/** The span the activity boards count over, the one PE's own trend lists use. */
const SPAN = '30d'
/** The newest blocks, the page the blocks list opens on, whose proposers are the recently active validators. */
const NEWEST_BLOCKS = { limit: 25, order: 'desc', page: 1 } as const

interface BoardRow {
  key: string
  who: ReactNode
  /** What the board ranks by. */
  value: bigint | number
}

/** What a board ranks. The page shows one kind at a time, so it reads only that kind's lists. */
const KINDS = ['identities', 'contracts', 'validators', 'tokens'] as const
type Kind = (typeof KINDS)[number]

interface Board {
  id: string
  kind: Kind
  title: string
  unit: string
  query: UseQueryResult<Sourced<unknown>>
  /** The read this board's query waits for, whose failure is the board's. */
  after?: UseQueryResult<unknown>
  /** Every row above zero, merged by key and ranked. */
  ranked: Ranked<BoardRow>[]
  figure: (value: bigint | number) => ReactNode
  /** What the card says when nothing in its span is above zero. */
  none: string
  actions?: ReactNode
  pinned?: boolean
}

function board<T>({
  rows,
  query,
  ...rest
}: Omit<Board, 'query' | 'ranked'> & {
  query: UseQueryResult<Sourced<T>>
  rows: (data: T) => BoardRow[]
}): Board {
  return { ...rest, query, ranked: query.data ? boardRows(rows(query.data.data)) : [] }
}

const count = (v: bigint | number) => formatInt(Number(v))

function BoardCard({
  board: { id, title, unit, query, after, ranked, figure, none, actions },
  place: { group, order, span, shown },
}: {
  board: Board
  place: Placement
}) {
  const { t } = useLingui()
  return (
    <div className="rx-boards__cell" data-group={group} data-span={span} style={{ order }}>
      <Card
        id={id}
        layer="platform"
        title={title}
        subtitle={unit}
        {...queryView(query, after)}
        source={stampsOf(query.data)}
        actions={actions}
        className="rx-board"
      >
        {ranked.length === 0 ? (
          <p className="rx-board__none" data-board-none>
            {none}
          </p>
        ) : (
          <ol
            className="rx-board__list"
            data-board={id}
            data-layout={span === 2 ? 'wide' : 'half'}
            style={{ '--rows': Math.ceil(Math.min(shown, ranked.length) / 2) } as CSSProperties}
          >
            {ranked.slice(0, shown).map(({ item, rank, tied }) => (
              <li key={item.key} className="rx-board__row" data-tied={tied || undefined}>
                <span className="rx-board__rank rx-num">
                  {tied ? <span aria-hidden="true">=</span> : null}
                  {rank}
                  {tied ? <span className="dh-sr">{t`, tied`}</span> : null}
                </span>
                <span className="rx-board__who">{item.who}</span>
                <span className="rx-board__fig rx-num">{figure(item.value)}</span>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  )
}

/**
 * PE-05: who and what is busiest on Platform, one kind at a time. The richest list switches between balance and
 * transition count.
 */
export function Leaderboards({ rich, active }: { rich: 'balance' | 'txs'; active: boolean }) {
  const { t } = useLingui()
  const net = useNetwork()
  const navigate = useNavigate()
  const tokenName = useTokenName()
  const [kind, setKind] = useState<Kind>('identities')
  const on = (k: Kind) => active && kind === k
  const span = { ...BOARD_PAGE, ...rangeWindow(SPAN) }
  const settled = { staleTime: SPAN_FRESH_MS, refetchOnWindowFocus: false }
  const recent = { ...settled, placeholderData: keepWithinNetwork(net) }
  const activeIds = useQuery({
    ...peQueries.activeIdentities(net, span),
    ...recent,
    enabled: on('identities'),
  })
  const contracts = useQuery({
    ...peQueries.contractActivity(net, span),
    ...recent,
    enabled: on('contracts'),
  })
  const tokens = useQuery({ ...peQueries.tokenRating(net, span), ...recent, enabled: on('tokens') })
  const richest = useQuery({
    ...peQueries.identities(net, {
      ...BOARD_PAGE,
      order_by: rich === 'txs' ? 'tx_count' : 'balance',
    }),
    enabled: on('identities'),
  })
  const documents = useQuery({
    ...peQueries.dataContracts(net, { limit: TOP, order: 'desc', order_by: 'documents_count' }),
    ...settled,
    enabled: on('contracts'),
  })
  const currentSet = useQuery({
    ...peQueries.validators(net, VALIDATOR_SET_PAGE),
    ...settled,
    enabled: on('validators'),
  })
  const floor = currentSet.data
    ? topFloor(
        currentSet.data.data.items.map((v) => v.proposedBlocksAmount ?? 0),
        TOP,
      )
    : undefined
  const mostBlocks = useQuery({
    ...peQueries.validatorsWithBlocks(net, floor ?? 1),
    ...recent,
    enabled: on('validators') && floor !== undefined,
  })
  const newest = useQuery({ ...peQueries.blocks(net, NEWEST_BLOCKS), enabled: on('validators') })
  const quiet = t`No activity in the last 30 days.`
  const evonodes = (
    <PageLink to="/masternodes" search={{ view: 'platform' }} className="rx-go">
      {t`All evonodes`}
    </PageLink>
  )
  const byBlocks = (v: { proTxHash: string; proposedBlocksAmount?: number | null }) => ({
    key: v.proTxHash.toLowerCase(),
    who: <Entity kind="evonode" id={v.proTxHash} />,
    value: v.proposedBlocksAmount ?? 0,
  })

  const boards = [
    board({
      id: 'board-active-identities',
      kind: 'identities',
      title: t`Most active identities`,
      unit: t`By transitions sent in the last 30 days`,
      query: activeIds,
      rows: (page) =>
        page.items.map((r) => ({
          key: r.identifier,
          who: <IdentityRef id={r.identifier} />,
          value: r.transactionsCount,
        })),
      figure: count,
      none: quiet,
      actions: (
        <PageLink to="/identities" className="rx-go">
          {t`All identities`}
        </PageLink>
      ),
    }),
    board({
      id: 'board-richest',
      kind: 'identities',
      title: rich === 'txs' ? t`Busiest identities` : t`Richest identities`,
      unit: rich === 'txs' ? t`By transition count` : t`By credit balance`,
      query: richest,
      rows: (page) =>
        page.items.map((r) => ({
          key: r.identifier,
          who: <IdentityRef id={r.identifier} />,
          value: rich === 'txs' ? (r.totalTxs ?? 0) : (r.balance ?? 0n),
        })),
      figure: (v) =>
        typeof v === 'bigint' ? <Amount value={v} kind="credits" compact /> : formatInt(v),
      none: t`Nothing ranked yet`,
      pinned: true,
      actions: (
        <SegFilter
          label={t`Richest identities by`}
          value={rich}
          options={[
            { id: 'balance', label: t`Balance` },
            { id: 'txs', label: t`Transitions` },
          ]}
          onChange={(r) => {
            void navigate({
              to: '/platform',
              search: ((s: Record<string, unknown>) => ({ ...s, rich: r })) as never,
              replace: true,
            })
          }}
        />
      ),
    }),
    board({
      id: 'board-contracts',
      kind: 'contracts',
      title: t`Busiest contracts`,
      unit: t`By document and token actions in the last 30 days`,
      query: contracts,
      rows: (page) =>
        page.items.map((r) => ({
          key: r.identifier,
          who: <Entity kind="contract" id={r.identifier} />,
          value: r.transitionsCount,
        })),
      figure: count,
      none: quiet,
      actions: (
        <PageLink to="/contracts" className="rx-go">
          {t`All contracts`}
        </PageLink>
      ),
    }),
    board({
      id: 'board-contract-documents',
      kind: 'contracts',
      title: t`Most documents`,
      unit: t`By documents ever created, deleted ones included`,
      query: documents,
      rows: (page) =>
        page.items.map((r) => ({
          key: r.identifier,
          who: <Entity kind="contract" id={r.identifier} />,
          value: r.documentsCount ?? 0,
        })),
      figure: count,
      none: t`No contract has documents yet.`,
      actions: (
        <PageLink to="/contracts" search={{ sort: '-docs' }} className="rx-go">
          {t`All contracts`}
        </PageLink>
      ),
    }),
    board({
      id: 'board-tokens',
      kind: 'tokens',
      title: t`Trending tokens`,
      unit: t`By token actions in the last 30 days`,
      query: tokens,
      rows: (page) =>
        page.items.map((r) => ({
          key: r.tokenIdentifier,
          who: (
            <Entity
              kind="token"
              id={r.tokenIdentifier}
              label={tokenName(r.tokenIdentifier, r.localizations)}
            />
          ),
          value: r.transitionCount,
        })),
      figure: count,
      none: quiet,
      actions: (
        <PageLink to="/tokens" className="rx-go">
          {t`All tokens`}
        </PageLink>
      ),
    }),
    board({
      id: 'board-validator-blocks',
      kind: 'validators',
      title: t`Most blocks proposed`,
      unit: t`Every validator Platform Explorer has seen, by blocks proposed`,
      query: mostBlocks,
      after: currentSet,
      rows: (validators) => validators.map(byBlocks),
      figure: count,
      none: t`No validator has proposed a block yet.`,
      actions: evonodes,
    }),
    board({
      id: 'board-validator-set',
      kind: 'validators',
      title: t`Current validator set`,
      unit: t`The validators active now, by blocks ever proposed`,
      query: currentSet,
      rows: (page) => page.items.map(byBlocks),
      figure: count,
      none: t`No validator in the current set has proposed a block yet.`,
      actions: evonodes,
    }),
    board({
      id: 'board-validator-recent',
      kind: 'validators',
      title: t`Recently active validators`,
      unit: t`By the newest block they proposed`,
      query: newest,
      rows: (page) =>
        newestFirst(page.items.map((b) => b.header)).map((h) => ({
          key: h.validator.toLowerCase(),
          who: <Entity kind="evonode" id={h.validator} />,
          value: h.timestamp,
        })),
      figure: (ms) => <Time ms={Number(ms)} />,
      none: t`Platform Explorer has indexed no block yet.`,
      actions: evonodes,
    }),
  ]

  const shown = boards.filter((b) => b.kind === kind)
  const places = arrangeBoards(
    shown.map((b) => ({
      ...b,
      rows: b.query.data === undefined ? undefined : b.ranked.length,
    })),
    TOP,
  )
  const kinds: Record<Kind, string> = {
    identities: t`Identities`,
    contracts: t`Contracts`,
    validators: t`Validators`,
    tokens: t`Tokens`,
  }

  return (
    <div className="rx-pile" data-leaders={kind}>
      <SegFilter
        label={t`Leaders among`}
        value={kind}
        options={KINDS.map((k) => ({ id: k, label: kinds[k] }))}
        onChange={(k) => {
          setKind(k as Kind)
        }}
      />
      <div className="rx-boards" data-leaderboards>
        {shown.map((b) => (
          <BoardCard key={b.id} board={b} place={places.get(b.id)!} />
        ))}
      </div>
      {kind === 'validators' ? <Validators active={active} /> : null}
    </div>
  )
}
