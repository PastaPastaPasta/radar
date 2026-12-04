import type { MessageDescriptor } from '@lingui/core'
import { msg, plural } from '@lingui/core/macro'
import { useLingui } from '@lingui/react/macro'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import type { ColumnDef } from '@tanstack/react-table'
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useDecentralizedOnly } from '@/data/health'
import { peQueries } from '@/data/pe/queries'
import type { PeIdentity } from '@/data/pe/schemas'
import { sdkQueries } from '@/data/sdk/queries'
import { IdentityRef, PageFrame, ScrollList, useNetwork, pagePosition } from '@/features/entity'
import { nameLabel } from '../identity/common'
import { FilterPanel } from '../blocks/list-chrome'
import { usePeScroll } from '../pe-scroll'
import { readIdentityInput } from '../identity/ids'
import { formatInt } from '@/lib/format'
import {
  ActiveFilters,
  Amount,
  Badge,
  Card,
  DataTable,
  DateRangeFilter,
  Empty,
  RangeFilter,
  SegFilter,
  TableTools,
  Time,
  Unavailable,
} from '@/ui'
import {
  IDENTITY_TYPES,
  inDateRange,
  peIdentitiesQuery,
  rangeText,
  sortIdentityRows,
  type IdentitiesFilters,
} from './params'

export function IdentitiesPage({ search }: { search: IdentitiesFilters }) {
  const { t } = useLingui()
  const decentralized = useDecentralizedOnly()
  return (
    <PageFrame
      path="/identities"
      title={t`Identities`}
      eyebrow={t`Platform`}
      layer="platform"
      lede={t`Every identity Platform Explorer has indexed, with its balance and activity.`}
    >
      {decentralized ? <FindIdentity /> : <IdentityList search={search} />}
    </PageFrame>
  )
}

function useSetFilters() {
  const navigate = useNavigate()
  return (patch: Record<string, unknown>) =>
    void navigate({
      to: '.',
      search: ((prev: Record<string, unknown>) => ({
        ...prev,
        page: undefined,
        ...patch,
      })) as never,
      replace: true,
      resetScroll: false,
    })
}

const TYPE_LABELS: Record<string, MessageDescriptor> = {
  regular: msg`Regular`,
  masternode: msg`Masternode`,
  masternode_voting: msg`Voting`,
  masternode_operator: msg`Operator`,
}

function IdentityList({ search }: { search: IdentitiesFilters }) {
  const { t, i18n } = useLingui()
  const typeLabel = useCallback(
    (type: string): string => {
      const d = TYPE_LABELS[type]
      return d ? i18n._(d) : type
    },
    [i18n],
  )
  const net = useNetwork()
  const setFilters = useSetFilters()
  const list = usePeScroll({
    listKey: [JSON.stringify(peIdentitiesQuery(search, 1)), search.from, search.to].join('\u0000'),
    start: search.page,
    limit: search.limit,
    page: (page) => peQueries.identities(net, peIdentitiesQuery(search, page)),
    getRowId: (r: PeIdentity) => r.identifier,
    keep: (r) => inDateRange(r, search.from, search.to),
    order: (items) => sortIdentityRows(items, search.sort),
  })
  const { rows, total, stamps } = list

  const columns = useMemo<ColumnDef<PeIdentity>[]>(
    () => [
      {
        id: 'identity',
        header: t`Identity`,
        cell: ({ row }) => <IdentityRef id={row.original.identifier} />,
        enableSorting: false,
        meta: { phone: 'title' },
      },
      {
        id: 'type',
        header: t`Type`,
        cell: ({ row }) =>
          row.original.type ? <Badge>{typeLabel(row.original.type)}</Badge> : '—',
        enableSorting: false,
        meta: { phone: 'secondary' },
      },
      {
        id: 'balance',
        header: t`Balance`,
        accessorFn: (r) => r.balance ?? 0n,
        cell: ({ row }) =>
          row.original.balance === null || row.original.balance === undefined ? (
            '—'
          ) : (
            <Amount value={row.original.balance} kind="credits" fiat />
          ),
        meta: { align: 'end', numeric: true, phone: 'primary' },
      },
      {
        id: 'txs',
        header: t`Transitions`,
        accessorFn: (r) => r.totalTxs ?? 0,
        cell: ({ row }) => formatInt(row.original.totalTxs ?? 0),
        meta: {
          align: 'end',
          numeric: true,
          phone: 'secondary',
          phoneUnit: (r) => plural(r.totalTxs ?? 0, { one: 'transition', other: 'transitions' }),
        },
      },
      {
        id: 'docs',
        header: t`Documents`,
        accessorFn: (r) => r.totalDocuments ?? 0,
        cell: ({ row }) => formatInt(row.original.totalDocuments ?? 0),
        enableSorting: false,
        meta: { align: 'end', numeric: true, phone: 'hidden' },
      },
      {
        id: 'contracts',
        header: t`Contracts`,
        accessorFn: (r) => r.totalDataContracts ?? 0,
        cell: ({ row }) => formatInt(row.original.totalDataContracts ?? 0),
        enableSorting: false,
        meta: { align: 'end', numeric: true, phone: 'hidden' },
      },
      {
        id: 'created',
        header: t`Created`,
        accessorFn: (r) => r.timestamp ?? 0,
        cell: ({ row }) =>
          row.original.timestamp ? <Time ms={row.original.timestamp} mode="absolute" /> : '—',
        meta: { phone: 'secondary' },
      },
    ],
    [t, typeLabel],
  )

  const type = search.type?.[0] ?? ''
  const tokens = [
    ...(type ? [{ id: 'type', label: t`Type: ${typeLabel(type)}` }] : []),
    ...(search.bal ? [{ id: 'bal', label: t`Balance ${rangeText(search.bal) ?? ''} DASH` }] : []),
    ...(search.txs ? [{ id: 'txs', label: t`Transitions ${rangeText(search.txs) ?? ''}` }] : []),
    ...(search.docs ? [{ id: 'docs', label: t`Documents ${rangeText(search.docs) ?? ''}` }] : []),
    ...(search.contracts
      ? [{ id: 'contracts', label: t`Contracts ${rangeText(search.contracts) ?? ''}` }]
      : []),
    ...(search.from || search.to
      ? [{ id: 'dates', label: t`Created ${search.from ?? ''}–${search.to ?? ''}` }]
      : []),
  ]
  const clear = (id: string) => {
    if (id === 'dates') setFilters({ from: undefined, to: undefined })
    else setFilters({ [id]: undefined })
  }
  const moreCount = (search.docs ? 1 : 0) + (search.contracts ? 1 : 0)
  const panelCount =
    (search.bal ? 1 : 0) + (search.txs ? 1 : 0) + moreCount + (search.from || search.to ? 1 : 0)
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <div>
        <TableTools>
          <SegFilter
            label={t`Identity type`}
            value={type}
            onChange={(id) => {
              setFilters({ type: id === '' ? undefined : [id] })
            }}
            options={[
              { id: '', label: t`All` },
              ...IDENTITY_TYPES.map((x) => ({ id: x, label: typeLabel(x) })),
            ]}
          />
        </TableTools>
        <FilterPanel count={panelCount}>
          <RangeFilter
            label={t`Balance (DASH)`}
            value={rangeText(search.bal)}
            onChange={(v) => {
              setFilters({ bal: v })
            }}
          />
          <RangeFilter
            label={t`Transitions`}
            value={rangeText(search.txs)}
            onChange={(v) => {
              setFilters({ txs: v })
            }}
          />
          <DateRangeFilter
            label={t`Created`}
            from={search.from}
            to={search.to}
            onChange={(r) => {
              setFilters({ from: r.from, to: r.to })
            }}
          />
          <MoreFilters count={moreCount}>
            <RangeFilter
              label={t`Documents`}
              value={rangeText(search.docs)}
              onChange={(v) => {
                setFilters({ docs: v })
              }}
            />
            <RangeFilter
              label={t`Contracts`}
              value={rangeText(search.contracts)}
              onChange={(v) => {
                setFilters({ contracts: v })
              }}
            />
          </MoreFilters>
        </FilterPanel>
      </div>
      {tokens.length > 0 ? (
        <ActiveFilters
          matches={total ?? rows.length}
          tokens={tokens}
          onRemove={clear}
          onClear={() => {
            setFilters({
              type: undefined,
              bal: undefined,
              txs: undefined,
              docs: undefined,
              contracts: undefined,
              from: undefined,
              to: undefined,
            })
          }}
        >
          {search.from || search.to ? t`The dates narrow the identities as they load.` : null}
        </ActiveFilters>
      ) : null}
      <Card layer="platform" id="identities-list" source={stamps.length > 0 ? stamps : undefined}>
        <ScrollList chain={list} position={pagePosition}>
          <DataTable
            caption={t`Identities`}
            columns={columns}
            rows={rows}
            getRowId={list.getRowId}
            rowLink={(r) => ({ to: '/identity/$id', params: { id: r.identifier } }) as never}
            state={list.state}
            error={list.error}
            onRetry={list.onRetry}
            sort={{
              value: search.sort,
              onChange: (sort) => {
                setFilters({ sort })
              },
            }}
            paging={list.paging}
            empty={<Empty kind="no-match" title={t`No identities match.`} />}
          />
        </ScrollList>
      </Card>
    </div>
  )
}

function MoreFilters({ count, children }: { count: number; children: ReactNode }) {
  const { t } = useLingui()
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const panel = panelRef.current
    if (!open || !panel) return
    const update = () => {
      const btn = buttonRef.current?.getBoundingClientRect()
      if (!btn) return
      const width = panel.getBoundingClientRect().width
      const margin = 16
      const overflowsRight = btn.left + width > window.innerWidth - margin
      const fitsLeft = btn.right - width >= margin
      if (overflowsRight && fitsLeft) panel.dataset.align = 'end'
      else delete panel.dataset.align
    }
    update()
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('resize', update)
      delete panel.dataset.align
    }
  }, [open])

  useEffect(() => {
    const root = rootRef.current
    if (!open || !root) return
    const onClick = (e: MouseEvent) => {
      const target = e.target
      if (!(target instanceof Node) || !target.isConnected) return
      if (root.contains(target)) return
      setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setOpen(false)
      buttonRef.current?.focus()
    }
    document.addEventListener('click', onClick)
    root.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('click', onClick)
      root.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div
      ref={rootRef}
      className="rx-moref"
      onBlur={(e) => {
        const next = e.relatedTarget
        if (open && next instanceof Node && !rootRef.current?.contains(next)) {
          setOpen(false)
        }
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        className={`rx-filter rx-hide-sm${open || count > 0 ? ' is-on' : ''}`}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setOpen((v) => !v)
        }}
      >
        {t`More filters`}
        {count > 0 ? <span className="rx-count"> {count}</span> : null}
      </button>
      <div
        ref={panelRef}
        id={panelId}
        className="rx-moref__panel"
        data-open={open ? '' : undefined}
      >
        {children}
      </div>
    </div>
  )
}

function FindIdentity() {
  const { t } = useLingui()
  const net = useNetwork()
  const navigate = useNavigate()
  const client = useQueryClient()
  const [draft, setDraft] = useState('')
  const [problem, setProblem] = useState<string>()
  const [busy, setBusy] = useState(false)
  const open = (id: string) =>
    void navigate({
      to: '/identity/$id',
      params: { id },
      search: ((prev: Record<string, unknown>) => ({
        network: prev.network,
        sources: prev.sources,
      })) as never,
    })
  return (
    <div className="grid gap-4">
      <Unavailable title={t`Platform keeps no list of identities, so the list needs an indexer`} />
      <Card title={t`Open an identity`} layer="platform">
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            const value = draft.trim()
            const input = readIdentityInput(value)
            if (input.kind !== 'invalid') {
              open(input.id)
              return
            }
            const name = nameLabel(value)
            if (!/^[A-Za-z0-9-]{3,63}$/.test(name)) {
              setProblem(t`Enter an identity ID or a name such as alice.dash.`)
              return
            }
            setProblem(undefined)
            setBusy(true)
            void client
              .fetchQuery(sdkQueries['dpns.getUsernameByName'](net, { name }))
              .then((found) => {
                if (found.data) open(found.data.identityId)
                else setProblem(t`No identity owns the name ${name}.`)
              })
              .catch(() => {
                setProblem(t`The name couldn’t be looked up right now.`)
              })
              .finally(() => {
                setBusy(false)
              })
          }}
        >
          <label className="flex flex-wrap items-center gap-2">
            <span>{t`Identity ID or name`}</span>
            <input
              className="dh-input"
              value={draft}
              spellCheck={false}
              autoComplete="off"
              aria-invalid={problem ? true : undefined}
              onChange={(e) => {
                setDraft(e.target.value)
              }}
            />
          </label>
          <button type="submit" className="dh-btn" disabled={busy}>
            {t`Open`}
          </button>
          {problem ? (
            <span role="alert" className="text-bad">
              {problem}
            </span>
          ) : null}
        </form>
      </Card>
    </div>
  )
}
