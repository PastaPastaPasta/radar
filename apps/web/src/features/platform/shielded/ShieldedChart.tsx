import { useLingui } from '@lingui/react/macro'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import type { EChartsOption } from 'echarts'
import { useMemo } from 'react'
import { useDecentralizedOnly } from '@/data/health'
import { peQueries } from '@/data/pe/queries'
import { useNetwork } from '@/features/entity'
import { formatNumber } from '@/lib/format'
import { isDevnet } from '@/lib/network'
import type { ChartRangeSearch } from '@/lib/chart-range'
import { Card, Chart, Empty, Unavailable, queryView, stampsOf } from '@/ui'
import { RangePicker, untilKnown, useChartWindow } from '../home/chart-range'
import { keepWithinNetwork } from '../home/queries'
import { poolSeries } from './pool-series'

/** The index's shield and unshield history: the complement to the proved state above, behind Platform Explorer. */
export function ShieldedChart({ range }: { range: ChartRangeSearch }) {
  const { t } = useLingui()
  const net = useNetwork()
  const off = useDecentralizedOnly()
  const navigate = useNavigate()
  const indexed = !off && !isDevnet(net)
  const win = useChartWindow(range, indexed)
  const span = win.span ?? range.range
  const keep = {
    placeholderData: keepWithinNetwork(net),
    enabled: indexed && win.span !== undefined,
  }
  const shield = useQuery({
    ...untilKnown(peQueries.shieldHistory(net, span), win.span !== undefined),
    ...keep,
  })
  const unshield = useQuery({
    ...untilKnown(peQueries.unshieldHistory(net, span), win.span !== undefined),
    ...keep,
  })
  const { label, phrase } = win
  const pool = useMemo(
    () => poolSeries(shield.data?.data ?? [], unshield.data?.data ?? []),
    [shield.data, unshield.data],
  )
  const dashText = (v: number) => t`${formatNumber(v, { maximumFractionDigits: 2 })} DASH`
  const option = useMemo<EChartsOption>(
    () => ({
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      grid: { left: 8, right: 12, top: 16, bottom: 28, containLabel: true },
      xAxis: { type: 'category', data: pool.times.map(label) },
      yAxis: {
        type: 'value',
        axisLabel: { formatter: (v: number) => formatNumber(v, { notation: 'compact' }) },
      },
      series: [
        { type: 'bar', name: t`Shielded`, stack: 'total', data: pool.shielded },
        { type: 'bar', name: t`Unshielded`, stack: 'total', data: pool.unshielded },
      ],
    }),
    [pool, label, t],
  )
  return (
    <section id="shield-history" className="rx-sec" aria-labelledby="shield-history-title">
      <div className="rx-sec__head">
        <h2 className="rx-sec__title" id="shield-history-title">
          {t`Shield and unshield history`}
        </h2>
      </div>
      {off ? (
        <Unavailable
          source="pe"
          title={t`The history of shielding and unshielding needs Platform Explorer’s index`}
        />
      ) : isDevnet(net) ? (
        <Empty kind="unsupported-network" title={t`Platform Explorer doesn’t index devnets`} />
      ) : (
        <Card
          id="chart-shielded"
          layer="platform"
          title={t`Shielded and unshielded`}
          subtitle={t`In DASH, ${phrase}.`}
          source={stampsOf(shield.data, unshield.data)}
          actions={
            <RangePicker
              value={range}
              chartWindow={win}
              fallback="1w"
              onChange={(next) => {
                void navigate({
                  to: '/shielded',
                  replace: true,
                  search: ((s: Record<string, unknown>) => ({
                    ...s,
                    from: undefined,
                    to: undefined,
                    ...next,
                  })) as never,
                })
              }}
            />
          }
          {...(win.ahead
            ? { state: 'ready' as const }
            : win.failed
              ? { state: 'error' as const, error: win.failed.error, onRetry: win.failed.retry }
              : {
                  ...queryView(shield),
                  error: shield.error ?? unshield.error,
                  onRetry: () => {
                    void shield.refetch()
                    void unshield.refetch()
                  },
                })}
        >
          {win.ahead ? (
            <Empty
              kind="none-yet"
              title={t`These days are still to come, so there is nothing to draw yet.`}
            />
          ) : pool.times.length === 0 && shield.data && unshield.data ? (
            <Empty kind="none-yet" title={t`Nothing was shielded or unshielded in this range.`} />
          ) : (
            <Chart
              option={option}
              height={260}
              label={t`Shielded and unshielded amounts, ${phrase}`}
              loading={!shield.data || !unshield.data}
              updating={
                shield.isPlaceholderData ||
                unshield.isPlaceholderData ||
                (win.span === undefined && !win.ahead)
              }
              table={{
                columns: [t`Time`, t`Shielded`, t`Unshielded`],
                rows: pool.times.map((ms, i) => [
                  label(ms),
                  dashText(pool.shielded[i] ?? 0),
                  dashText(pool.unshielded[i] ?? 0),
                ]),
              }}
            />
          )}
        </Card>
      )}
    </section>
  )
}
