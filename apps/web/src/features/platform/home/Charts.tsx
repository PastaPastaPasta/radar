import { useLingui } from '@lingui/react/macro'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import type { SourceStamp } from '@/data/envelope'
import { peQueries } from '@/data/pe/queries'
import type { PeTxStatistic } from '@/data/pe/schemas'
import { transitionBadgeType, useNetwork } from '@/features/entity'
import { formatInt, formatNumber } from '@/lib/format'
import {
  Card,
  Chart,
  Empty,
  TYPE_META,
  queryView,
  stampsOf,
  type ChartProps,
  type QueryState,
} from '@/ui'
import { poolSeries } from '../shielded/pool-series'
import type { ChartRangeSearch } from '@/lib/chart-range'
import { barsOption, timeOption } from './chart-options'
import { RangePicker, untilKnown, useChartWindow } from './chart-range'
import { keepWithinNetwork } from './queries'

const TYPES_SHOWN = 8

function typeRows(stat: PeTxStatistic, label: (key: string) => string): [string, number][] {
  const rows: [string, number][] = stat.flatMap((s) =>
    s.batchTypes?.length
      ? s.batchTypes.map((b): [string, number] => [
          label(`${s.transactionType}:${b.batchType}`),
          b.count,
        ])
      : [[label(s.transactionType), s.count] as [string, number]],
  )
  return rows.sort((a, b) => b[1] - a[1]).slice(0, TYPES_SHOWN)
}

/** A chart in its card, or the card's empty note when there is nothing to draw. */
function ChartCard({
  id,
  title,
  subtitle,
  view,
  source,
  empty,
  ...chart
}: Omit<ChartProps, 'height'> & {
  id: string
  title: string
  subtitle?: string
  view: QueryState
  source: SourceStamp[]
  /** The note to show instead of the chart; undefined when there is data. */
  empty: string | undefined
}) {
  return (
    <Card id={id} layer="platform" title={title} subtitle={subtitle} {...view} source={source}>
      {empty === undefined ? (
        <Chart height={220} {...chart} />
      ) : (
        <Empty kind="none-yet" title={empty} />
      )}
    </Card>
  )
}

/** PE-04: four charts over one range from the address, the type split included. */
export function PlatformCharts({ range, active }: { range: ChartRangeSearch; active: boolean }) {
  const { t, i18n } = useLingui()
  const net = useNetwork()
  const navigate = useNavigate()
  const win = useChartWindow(range, active)
  const span = win.span ?? range.range
  const on = active && win.span !== undefined
  const keep = {
    placeholderData: keepWithinNetwork(net),
    enabled: on,
  }
  const txs = useQuery({
    ...untilKnown(peQueries.transactionsHistory(net, span), win.span !== undefined),
    ...keep,
  })
  const identities = useQuery({
    ...untilKnown(peQueries.identitiesHistory(net, span), win.span !== undefined),
    ...keep,
  })
  const types = useQuery({
    ...untilKnown(peQueries.transactionsStatistic(net, span), win.span !== undefined),
    ...keep,
  })
  const shield = useQuery({
    ...untilKnown(peQueries.shieldHistory(net, span), win.span !== undefined),
    ...keep,
  })
  const unshield = useQuery({
    ...untilKnown(peQueries.unshieldHistory(net, span), win.span !== undefined),
    ...keep,
  })
  const viewOf = (q: Parameters<typeof queryView>[0]): QueryState =>
    win.failed
      ? { state: 'error', error: win.failed.error, onRetry: win.failed.retry }
      : queryView(q)
  const updating = (...qs: { isPlaceholderData: boolean }[]) =>
    qs.some((q) => q.isPlaceholderData) || (win.span === undefined && !win.ahead)

  const typeLabel = (key: string): string => {
    const [type, batch] = key.split(':')
    const badge = transitionBadgeType(type ?? '', batch)
    return badge
      ? i18n._(TYPE_META[badge].label)
      : (batch ?? type ?? key).toLowerCase().replaceAll('_', ' ')
  }

  const txData = txs.data?.data ?? []
  const idData = identities.data?.data ?? []
  const typeData = types.data ? typeRows(types.data.data, typeLabel) : []
  const pool = poolSeries(shield.data?.data ?? [], unshield.data?.data ?? [])
  const dashText = (v: number) => t`${formatNumber(v, { maximumFractionDigits: 2 })} DASH`
  const { label, phrase } = win

  return (
    <div className="rx-pile" data-charts>
      <RangePicker
        value={range}
        chartWindow={win}
        fallback="24h"
        onChange={(next) => {
          void navigate({
            to: '/platform',
            search: ((s: Record<string, unknown>) => ({
              ...s,
              from: undefined,
              to: undefined,
              ...next,
            })) as never,
            replace: true,
          })
        }}
      />
      {win.ahead ? (
        <Empty
          kind="none-yet"
          title={t`These days are still to come, so there is nothing to draw yet.`}
        />
      ) : (
        <div className="rx-cols">
          <ChartCard
            id="chart-transitions"
            title={t`Transition activity`}
            view={viewOf(txs)}
            source={stampsOf(txs.data)}
            empty={txData.length === 0 ? t`No transitions in this range` : undefined}
            label={t`Transitions per interval, ${phrase}`}
            updating={updating(txs)}
            option={timeOption(
              txData.map((p) => p.t),
              label,
              [{ name: t`Transitions`, values: txData.map((p) => p.txs) }],
              'bar',
            )}
            table={{
              columns: [t`Time`, t`Transitions`],
              rows: txData.map((p) => [label(p.t), formatInt(p.txs)]),
            }}
          />
          <ChartCard
            id="chart-identities"
            title={t`Identity growth`}
            view={viewOf(identities)}
            source={stampsOf(identities.data)}
            empty={idData.length === 0 ? t`No identity history in this range` : undefined}
            label={t`Registered identities, ${phrase}`}
            updating={updating(identities)}
            option={timeOption(
              idData.map((p) => p.t),
              label,
              [{ name: t`Identities`, values: idData.map((p) => p.registeredIdentities) }],
              'line',
            )}
            table={{
              columns: [t`Time`, t`Registered identities`],
              rows: idData.map((p) => [label(p.t), formatInt(p.registeredIdentities)]),
            }}
          />
          <ChartCard
            id="chart-types"
            title={t`Transition types`}
            view={viewOf(types)}
            source={stampsOf(types.data)}
            empty={typeData.length === 0 ? t`No transitions in this range` : undefined}
            label={t`Transitions by type, ${phrase}`}
            updating={updating(types)}
            option={barsOption(
              typeData.map((r) => r[0]),
              typeData.map((r) => r[1]),
            )}
            table={{
              columns: [t`Type`, t`Transitions`],
              rows: typeData.map(([name, count]) => [name, formatInt(count)]),
            }}
          />
          <ChartCard
            id="chart-shielded"
            title={t`Shielded pool`}
            subtitle={t`Shielded and unshielded, in DASH`}
            view={
              win.failed
                ? viewOf(shield)
                : {
                    ...queryView(shield),
                    error: shield.error ?? unshield.error,
                    onRetry: () => {
                      void shield.refetch()
                      void unshield.refetch()
                    },
                  }
            }
            source={stampsOf(shield.data, unshield.data)}
            empty={pool.times.length === 0 ? t`Nothing shielded in this range` : undefined}
            label={t`Shielded and unshielded amounts, ${phrase}`}
            updating={updating(shield, unshield)}
            option={timeOption(
              pool.times,
              label,
              [
                { name: t`Shielded`, values: pool.shielded },
                { name: t`Unshielded`, values: pool.unshielded },
              ],
              'bar',
              dashText,
            )}
            table={{
              columns: [t`Time`, t`Shielded`, t`Unshielded`],
              rows: pool.times.map((ms, i) => [
                label(ms),
                dashText(pool.shielded[i] ?? 0),
                dashText(pool.unshielded[i] ?? 0),
              ]),
            }}
          />
        </div>
      )}
    </div>
  )
}
