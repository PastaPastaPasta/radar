import { useLingui } from '@lingui/react/macro'
import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { earlyAnswers } from '@/data/early'
import { useDecentralizedOnly } from '@/data/health'
import { joinMnRows, mnRowsQuery, type MnRow } from '@/data/masternodes/rows'
import { radarQueries } from '@/data/radar/queries'
import { PageFrame, useNetwork } from '@/features/entity'
import { isDevnet, type NetworkId } from '@/lib/network'
import { Empty, ErrorState, SegFilter, Skeleton, Unavailable } from '@/ui'
import { masternodesClaim } from './claim'
import { EVO_FILTERS_CLEARED } from './EvoFilters'
import { ListActions, ListView, useMnMatches } from './ListView'
import { PlatformView } from './PlatformView'
import { useMnSearch } from './use-mn-search'

export function MasternodesPage() {
  const { t } = useLingui()
  const net = useNetwork()
  const controls = useMnSearch()
  const { search } = controls
  const mode = useDecentralizedOnly()
  const list = useQuery(mnRowsQuery(net))
  const early = useCrawlFirst(
    net,
    earlyAnswers() && !isDevnet(net) && list.data === undefined && !list.isError && !mode,
  )
  const data = (list.data ?? early)?.data
  const crawl = data?.radar != null && data.rows.some((r) => r.crawl)
  const stamps = useMemo(
    () => (data ? [data.dapi, data.radar].flatMap((s) => (s ? [s] : [])) : []),
    [data],
  )
  const matches = useMnMatches(data?.rows, search)
  const listed = data !== undefined && data.rows.length > 0

  return (
    <PageFrame
      path="/masternodes"
      title={t`Masternodes`}
      claim={listed ? <Claim rows={data.rows} /> : undefined}
      eyebrow={t`Network`}
      layer="network"
      lede={t`Every masternode and evonode, and whether it answers.`}
      actions={
        <div className="rx-page__actions">
          <SegFilter
            label={t`View`}
            value={search.view}
            onChange={(view) => {
              controls.sort({
                view: view as 'list' | 'platform',
                sort: undefined,
                pf: undefined,
                ...EVO_FILTERS_CLEARED,
              })
            }}
            options={[
              { id: 'list', label: t`Masternodes` },
              { id: 'platform', label: t`Evonodes on Platform` },
            ]}
          />
          {listed && search.view === 'list' ? (
            <ListActions data={data} net={net} search={search} matches={matches} />
          ) : null}
        </div>
      }
    >
      <div className="rx-mnlist">
        {data && !crawl && !(mode && search.view === 'platform') ? (
          mode ? (
            <Unavailable
              compact
              source="radar"
              title={t`Country, hosting, version, uptime, payments and readiness need Radar’s crawl`}
            />
          ) : (
            <p className="rx-note" data-crawl-missing>
              {t`Radar’s crawl did not answer, so country, hosting, version, uptime, payments and readiness are missing. DAPI’s list is shown.`}
            </p>
          )
        ) : null}
        {list.isPending && !data ? (
          <Skeleton shape="row" count={8} />
        ) : list.isError || !data ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : data.rows.length === 0 ? (
          <Empty kind="none-yet" title={t`No masternodes yet`} />
        ) : search.view === 'platform' ? (
          <PlatformView data={data} net={net} controls={controls} indexers={!mode} />
        ) : (
          <ListView data={data} controls={controls} matches={matches} stamps={stamps} />
        )}
      </div>
    </PageFrame>
  )
}

/**
 * Index for the set (rule 4): Radar's crawl lists every masternode in one request, while DAPI's list is a stream of a
 * megabyte or more. Until DAPI's lands, the crawl's rows stand alone, stamped as Radar's (`joinMnRows` without a list);
 * the joined rows replace them.
 */
function useCrawlFirst(net: NetworkId, wanted: boolean) {
  const crawl = useQuery({ ...radarQueries.masternodes(net), enabled: wanted })
  return useMemo(
    () => (wanted && crawl.data ? joinMnRows(crawl.data, undefined) : undefined),
    [wanted, crawl.data],
  )
}

function Claim({ rows }: { rows: readonly MnRow[] }) {
  const { kind, text } = masternodesClaim(rows)
  return <span data-mn-claim={kind}>{text}</span>
}
