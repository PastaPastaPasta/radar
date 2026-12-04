import { useLingui } from '@lingui/react/macro'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import { useDecentralizedOnly } from '@/data/health'
import { PageFrame, PageGroupTabs, PageLink, networkName, useNetwork } from '@/features/entity'
import { formatInt } from '@/lib/format'
import { isChunkFailure, reloadForChunk } from '@/lib/chunk-recovery'
import type { NetworkId } from '@/lib/network'
import { Badge, Card, Copy, Empty, Icon, Skeleton } from '@/ui'
import { CopyAnchor } from './CopyAnchor'
import {
  PE_ISSUES,
  PE_NETWORKS,
  PE_ROUTES,
  PLATFORM_API_GROUPS,
  loadPlatformApiCatalogue,
  loadedPlatformApiCatalogue,
  peApiBase,
  peDocsUrl,
  type PlatformApiCatalogue,
} from './platform-api'
import type { PlatformEndpoint } from './platform-endpoints'

type CatalogueState =
  | { status: 'ready'; catalogue: PlatformApiCatalogue; late: boolean }
  | { status: 'loading' }
  | { status: 'failed'; error: unknown }

/** The endpoint catalogue, a chunk of its own: ready at once when this page has loaded it before. */
function useCatalogue(): { state: CatalogueState; retry: () => void } {
  const [state, setState] = useState<CatalogueState>(() => {
    const catalogue = loadedPlatformApiCatalogue()
    return catalogue ? { status: 'ready', catalogue, late: false } : { status: 'loading' }
  })
  const [attempt, setAttempt] = useState(0)
  const ready = state.status === 'ready'
  useEffect(() => {
    if (ready) return
    let live = true
    loadPlatformApiCatalogue().then(
      (catalogue) => {
        if (live) setState({ status: 'ready', catalogue, late: true })
      },
      (error: unknown) => {
        if (live) setState({ status: 'failed', error })
      },
    )
    return () => {
      live = false
    }
  }, [ready, attempt])
  return {
    state,
    retry: () => {
      if (state.status === 'failed' && isChunkFailure(state.error) && reloadForChunk()) return
      setState({ status: 'loading' })
      setAttempt((n) => n + 1)
    },
  }
}

export function PlatformApiPage() {
  const { t, i18n } = useLingui()
  const net = useNetwork()
  const hosted = useDecentralizedOnly()
  const search = useSearch({ from: '/api/platform' })
  const navigate = useNavigate()
  const [text, setText] = useState(search.q ?? '')
  const [seenQ, setSeenQ] = useState(search.q)
  if (seenQ !== search.q) {
    setSeenQ(search.q)
    if (text.trim() !== (search.q ?? '')) setText(search.q ?? '')
  }

  const { state, retry } = useCatalogue()
  const catalogue = state.status === 'ready' ? state.catalogue : undefined
  const late = state.status === 'ready' && state.late
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1))
    if (late && id) document.getElementById(id)?.scrollIntoView()
  }, [late])
  const groupTitles = useMemo(
    () => new Map(PLATFORM_API_GROUPS.map((g) => [g.id, i18n._(g.title)])),
    [i18n],
  )
  const shown = useMemo(
    () =>
      catalogue
        ? catalogue.filterEndpoints(catalogue.PLATFORM_ENDPOINTS, search.q, (e) =>
            [groupTitles.get(e.group), e.summary, e.issue?.text ?? ''].join(' '),
          )
        : [],
    [catalogue, search.q, groupTitles],
  )
  const groups = PLATFORM_API_GROUPS.map((g) => ({
    ...g,
    endpoints: shown.filter((e) => e.group === g.id),
  })).filter((g) => g.endpoints.length > 0)

  const setQuery = (value: string) => {
    setText(value)
    void navigate({
      to: '/api/platform',
      search: ((prev: Record<string, unknown>) => ({
        ...prev,
        q: value.trim() || undefined,
      })) as never,
      replace: true,
      resetScroll: false,
    })
  }

  const base = peApiBase(net)
  const total = formatInt(catalogue?.PLATFORM_ENDPOINTS.length ?? 0)
  const count = formatInt(shown.length)

  return (
    <PageFrame
      path="/api/platform"
      title={t`Platform API`}
      eyebrow={t`Tools`}
      layer="neutral"
      lede={t`Platform Explorer's REST API, which Radar reads for Platform lists, search and charts. No key is needed and CORS is open.`}
      actions={
        <a
          className="dh-btn dh-btn--sm"
          href={peDocsUrl(net)}
          target="_blank"
          rel="noopener noreferrer"
          data-pe-docs
        >
          {t`Full documentation`}
          <Icon name="ext" size="sm" />
          <span className="dh-sr"> {t`(opens in a new tab)`}</span>
        </a>
      }
    >
      <PageGroupTabs group="apis" layer="neutral" />
      <div className="grid min-w-0 gap-6">
        <div className="grid gap-2" data-pe-intro>
          {hosted ? (
            <p className="rx-note" data-api-hosted>
              {t`Platform Explorer is a hosted service. Radar doesn't contact it in Decentralized only mode; this page only describes it, and its examples go from your browser or terminal straight to Platform Explorer.`}
            </p>
          ) : null}
          <p className="text-sm text-[var(--dh-ink-2)]">
            {t`Lists take page (from 1), limit (up to 100) and order (asc or desc) and answer with resultSet and pagination; an empty page reports a total of -1. Time windows are ISO 8601 timestamps, and series take intervalsCount (2 to 100). Amounts are in credits (1 DASH = 100,000,000,000 credits). A value PE's schema rejects (a limit over 100, an unknown order) answers 500, not 400.`}
          </p>
        </div>

        <BaseUrls net={net} />

        <Card title={t`Endpoints`} layer="neutral" id="endpoints" level="section">
          <div className="grid min-w-0 gap-4">
            {base === null ? (
              <p className="rx-note" data-pe-devnet>
                {t`Platform Explorer doesn't index ${networkName(net)}, so there is nothing to call there. The paths below are the same on mainnet and testnet; the Evo SDK reads a devnet directly.`}
              </p>
            ) : null}
            <div className="grid gap-1">
              <label htmlFor="pe-api-filter" className="font-medium">
                {t`Filter by path, parameter or description`}
              </label>
              <input
                id="pe-api-filter"
                type="search"
                className="dh-input"
                autoComplete="off"
                value={text}
                onChange={(e) => {
                  setQuery(e.target.value)
                }}
              />
              <p className="text-sm text-[var(--dh-ink-2)]" aria-live="polite" data-pe-count>
                {!catalogue
                  ? state.status === 'failed'
                    ? t`The endpoint list didn't load.`
                    : t`Loading the endpoint list…`
                  : search.q
                    ? t`${count} of ${total} endpoints match.`
                    : t`${total} endpoints. “Radar reads this” marks the ones Radar itself calls.`}
              </p>
            </div>
            {!catalogue ? (
              state.status === 'failed' ? (
                <div data-pe-failed>
                  <button type="button" className="dh-btn" onClick={retry}>
                    {t`Try again`}
                  </button>
                </div>
              ) : (
                <div className="grid min-h-[100svh] content-start gap-3" data-pe-loading>
                  <Skeleton shape="row" count={8} />
                </div>
              )
            ) : groups.length === 0 ? (
              <Empty
                kind="no-match"
                title={t`No endpoint matches this filter.`}
                action={
                  <button
                    type="button"
                    className="dh-btn"
                    onClick={() => {
                      setQuery('')
                    }}
                  >
                    {t`Clear the filter`}
                  </button>
                }
              />
            ) : (
              <>
                <nav aria-label={t`Resources`} data-pe-index>
                  <ul className="flex flex-wrap gap-2">
                    {groups.map((g) => (
                      <li key={g.id}>
                        <a className="dh-btn dh-btn--sm" href={`#group-${g.id}`}>
                          {groupTitles.get(g.id)}
                          <span className="dh-count"> {formatInt(g.endpoints.length)}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </nav>
                {groups.map((g) => (
                  <section
                    key={g.id}
                    className="grid min-w-0 scroll-mt-14 gap-3"
                    id={`group-${g.id}`}
                    aria-labelledby={`group-${g.id}-h`}
                    data-pe-group={g.id}
                  >
                    <h3 id={`group-${g.id}-h`} className="text-base font-semibold">
                      {groupTitles.get(g.id)}
                    </h3>
                    <div className="grid gap-3">
                      {g.endpoints.map((e) => (
                        <Endpoint key={e.id} endpoint={e} net={net} catalogue={catalogue} />
                      ))}
                    </div>
                  </section>
                ))}
              </>
            )}
          </div>
        </Card>

        <WithoutApi />
      </div>
    </PageFrame>
  )
}

function BaseUrls({ net }: { net: NetworkId }) {
  const { t } = useLingui()
  return (
    <Card title={t`Base URLs`} layer="neutral" id="base-urls" level="section">
      <div className="grid gap-3">
        <ul className="grid gap-2" data-pe-bases>
          {PE_NETWORKS.map((n) => {
            const url = peApiBase(n)!
            return (
              <li
                key={n}
                className="flex min-w-0 flex-wrap items-center gap-2"
                data-pe-base={n}
                data-current={String(n === net)}
              >
                <span className="w-20 font-medium">{networkName(n)}</span>
                <code className="min-w-0 break-all">{url}</code>
                <Copy value={url} label={t`Copy the ${networkName(n)} base URL`} />
                {n === net ? <Badge tone="info">{t`This network`}</Badge> : null}
              </li>
            )
          })}
          <li className="flex min-w-0 flex-wrap items-center gap-2" data-pe-base="devnet">
            <span className="w-20 font-medium">{t`Devnets`}</span>
            <span className="text-sm text-[var(--dh-ink-2)]">
              {t`None: Platform Explorer doesn't index devnets.`}
            </span>
          </li>
        </ul>
        <p className="text-sm text-[var(--dh-ink-2)]">
          {t`Response shapes and more examples are in Platform Explorer's own documentation. The routes come from its source code, which this list follows.`}{' '}
          <a className="underline" href={PE_ROUTES} target="_blank" rel="noopener noreferrer">
            {t`Routes in the source`}
            <span className="dh-sr"> {t`(opens in a new tab)`}</span>
          </a>
        </p>
      </div>
    </Card>
  )
}

function Endpoint({
  endpoint: e,
  net,
  catalogue: c,
}: {
  endpoint: PlatformEndpoint
  net: NetworkId
  catalogue: PlatformApiCatalogue
}) {
  const { t } = useLingui()
  const title = c.endpointTitle(e)
  const url = c.exampleUrl(e, net)
  const curl = c.curlCommand(e, net)
  const needs = c.pathParams(e.path)
  const required = new Set(e.required ?? [])
  return (
    <article
      className="rx-card min-w-0 scroll-mt-14 p-4"
      id={e.id}
      data-endpoint={e.id}
      data-method={e.method}
      data-radar={e.radar ? 'true' : undefined}
    >
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <h4 className="min-w-0 break-all font-mono text-sm font-semibold">
          <a href={`#${e.id}`} className="no-underline hover:underline">
            {title}
          </a>
        </h4>
        <div className="flex flex-wrap items-center gap-1">
          {e.radar ? <Badge size="sm">{t`Radar reads this`}</Badge> : null}
          <CopyAnchor id={e.id} title={title} />
        </div>
      </div>
      <p className="mt-2 text-sm text-[var(--dh-ink-2)]" lang="en">
        {e.summary}
      </p>
      {e.query.length > 0 ? (
        <p className="mt-2 text-sm" data-pe-params>
          <span className="text-[var(--dh-ink-2)]">{t`Query:`}</span>{' '}
          {e.query.map((name, i) => (
            <span key={name}>
              {i > 0 ? ', ' : null}
              <code className="text-xs">{name}</code>
              {required.has(name) ? <span> ({t`required`})</span> : null}
            </span>
          ))}
        </p>
      ) : null}
      {e.issue ? (
        <p className="mt-2 flex gap-1.5 text-sm" data-pe-issue>
          <Icon name="alert" size="sm" className="mt-0.5 flex-none text-[var(--dh-warn)]" />
          <span>
            <span className="font-medium">{t`Known issue:`}</span>{' '}
            <span lang="en">{e.issue.text}</span>
            {e.issue.upstream ? (
              <>
                {' '}
                <a
                  className="underline"
                  href={`${PE_ISSUES}/${e.issue.upstream}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  #{e.issue.upstream}
                  <span className="dh-sr"> {t`(opens in a new tab)`}</span>
                </a>
              </>
            ) : null}
          </span>
        </p>
      ) : null}
      {curl ? (
        <div className="mt-3 flex min-w-0 flex-wrap items-start gap-1" data-curl={e.id}>
          <pre className="min-w-0 basis-full whitespace-pre-wrap break-all rounded-[var(--dh-r2)] bg-[var(--dh-sunken)] px-3 py-2 text-xs sm:flex-1 sm:basis-0">
            <code>{curl}</code>
          </pre>
          <Copy value={curl} label={t`Copy the curl command for ${title}`} />
          {url && e.method === 'GET' ? (
            <a
              className="dh-btn dh-btn--sm"
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              data-open={e.id}
            >
              {t`Open`}
              <Icon name="ext" size="sm" />
              <span className="dh-sr"> {t`${title} (opens in a new tab)`}</span>
            </a>
          ) : null}
        </div>
      ) : needs.length > 0 && peApiBase(net) !== null ? (
        <p className="mt-2 text-sm text-[var(--dh-ink-2)]" data-pe-needs>
          {t`Put a value in for ${needs.map((n) => `:${n}`).join(', ')} to call it.`}
        </p>
      ) : null}
    </article>
  )
}

function WithoutApi() {
  const { t } = useLingui()
  return (
    <Card
      title={t`Without a hosted API: the Evo SDK and DAPI`}
      layer="neutral"
      id="sdk"
      level="section"
    >
      <div className="grid gap-3 text-sm">
        <p>
          {t`Platform's state can also be read straight from evonodes over DAPI with the Dash Evo SDK. Each answer comes with a proof that the SDK checks against the quorum's public key, so no single server has to be trusted. Radar does this in your browser for records, and the SDK reference lists which call backs each page.`}
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="grid content-start gap-1" data-pe-proved>
            <h3 className="font-semibold">{t`DAPI proves`}</h3>
            <ul className="grid list-disc gap-1 pl-5">
              <li>{t`Identities: balance, keys, nonces and names`}</li>
              <li>{t`Data contracts, and documents by id or by one of the contract's indexes`}</li>
              <li>{t`Tokens: supply, configuration, balances and prices`}</li>
              <li>{t`Contests: contenders, tallies and each masternode's vote`}</li>
              <li>{t`Epochs, evonodes' blocks in an epoch and the protocol upgrade vote`}</li>
              <li>{t`Platform address balances and the shielded pool`}</li>
            </ul>
          </div>
          <div className="grid content-start gap-1" data-pe-indexed>
            <h3 className="font-semibold">{t`Needs an index such as Platform Explorer`}</h3>
            <ul className="grid list-disc gap-1 pl-5">
              <li>{t`Blocks and state transitions: Platform keeps state, not history`}</li>
              <li>{t`An identity's, contract's, token's or address's transitions`}</li>
              <li>{t`Search across every kind of record`}</li>
              <li>{t`Lists of every identity, contract or token sorted by balance or activity`}</li>
              <li>{t`Charts and statistics over time`}</li>
            </ul>
          </div>
        </div>
        <p>
          <PageLink to="/sdk-reference" className="font-medium">
            {t`SDK reference`}
          </PageLink>
        </p>
      </div>
    </Card>
  )
}
