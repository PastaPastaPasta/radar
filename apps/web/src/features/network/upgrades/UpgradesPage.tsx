import { plural } from '@lingui/core/macro'
import { useLingui } from '@lingui/react/macro'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { useDecentralizedOnly } from '@/data/health'
import { radarQueries } from '@/data/radar/queries'
import type { RadarActivation, RadarPlatform } from '@/data/radar/schemas'
import { upgradeJournal, type Journal } from '@/data/radar/upgrades'
import { PageFrame, PageLink, useNetwork } from '@/features/entity'
import { formatDate, formatDuration, formatInt, formatRelative } from '@/lib/format'
import { isDevnet } from '@/lib/network'
import {
  Empty,
  ErrorState,
  Icon,
  SegFilter,
  Skeleton,
  SourceLine,
  Unavailable,
  stampsOf,
  useNow,
} from '@/ui'
import { Notice } from '../nodes/parts'
import { blockMs, STALE_AFTER_MS } from '../v24/v24-math'
import { flow, status, type Event } from './flow'
import './upgrades.css'

export function UpgradesPage() {
  const { t } = useLingui()
  const net = useNetwork()
  const off = useDecentralizedOnly()
  return (
    <PageFrame path="/upgrades" title={t`Upgrade tracker`} share layer="network">
      {off ? (
        <Unavailable title={t`The activation tracker needs Radar's crawl`} source="radar" />
      ) : isDevnet(net) ? (
        <Empty
          kind="unsupported-network"
          title={t`Radar doesn't crawl devnets.`}
          body={t`The activation tracker reads Radar's view of mainnet and testnet.`}
        />
      ) : (
        <Tracker />
      )}
    </PageFrame>
  )
}

function Tracker() {
  const { t } = useLingui()
  const net = useNetwork()
  const now = useNow()
  const a = useQuery({ ...radarQueries.activation(net), refetchInterval: 60000 })
  const b = useQuery({ ...radarQueries.platform(net), refetchInterval: 60000 })
  const summary = useQuery(radarQueries.summary(net))
  const core = a.data?.data
  const platform = b.data?.data
  const { active, pvActive, d } = status(core, platform)
  const history = useQuery({ ...upgradeJournal(net), enabled: active || pvActive })
  const j = history.data?.data
  if (a.isPending || b.isPending) return <Skeleton shape="block" height={720} />
  const ready = summary.data?.data.dkg_readiness
  const stale =
    (!!core &&
      (now - core.updated > STALE_AFTER_MS ||
        core.error !== null ||
        !d?.consistent ||
        a.isError)) ||
    (!!platform && (now - platform.now.updated > STALE_AFTER_MS || b.isError))
  const behind =
    (!history.isPending && !j?.updated) ||
    history.isError ||
    !!j?.coreError ||
    !!j?.platformError ||
    (!!j?.updated && now - j.updated > STALE_AFTER_MS) ||
    (!!core && !!j?.core && core.tip.height - j.core.through > 11) ||
    (!!platform && !!j?.platform && platform.now.height - j.platform.through > 16)
  return (
    <>
      {[a, b].map((q, i) =>
        !q.data && q.error ? (
          <ErrorState key={i} source="radar" error={q.error} onRetry={() => void q.refetch()} />
        ) : null,
      )}
      {stale ? <Notice tone="warn">{t`Data may be out of date.`}</Notice> : null}
      <Dashboard core={core} platform={platform} now={now} journal={j} stale={!!stale} />
      <div className="up-readings">
        <PageLink to="/nodes" hash="readiness">
          {t`DKG readiness`}{' '}
          <b>
            {ready ? formatInt(ready.overall.pass) + ' / ' + formatInt(ready.masternodes) : '—'}
          </b>
        </PageLink>
        <PageLink to="/blocks">
          Core <b>{core ? '#' + formatInt(core.tip.height) : '—'}</b>
        </PageLink>
        <PageLink to="/platform/blocks">
          Platform <b>{platform ? '#' + formatInt(platform.now.height) : '—'}</b>
        </PageLink>
        <PageLink to="/epochs">
          {platform ? t`Epoch ${formatInt(platform.now.epoch)}` : '—'} · PV
          {platform?.now.protocol_version ?? '—'}
        </PageLink>
      </div>
      <SourceLine stamp={stampsOf(a.data, b.data, summary.data)} compact />
      {active || pvActive ? (
        <div className="up-coverage">
          <Icon name="radar" /> {t`Scanned through`}
          {active ? <b>Hyphen {j?.core ? '#' + formatInt(j.core.through) : '—'}</b> : null}
          {pvActive ? (
            <b>Platform Explorer {j?.platform ? '#' + formatInt(j.platform.through) : '—'}</b>
          ) : null}
          {j?.updated ? formatRelative(j.updated, now) : null}
          {behind ? <strong>{t`Scan delayed`}</strong> : null}
        </div>
      ) : null}
      <Timeline
        events={flow(core, platform, j)}
        journal={j}
        coreActive={active}
        pvActive={pvActive}
      />
      <div className="up-references">
        <a href="https://github.com/dashpay/dash/blob/v24.0.0/doc/release-notes.md">
          Core v24 <Icon name="ext" />
        </a>
        <a href="https://github.com/dashpay/platform/blob/v5.1.1/packages/rs-platform-version/src/version/v15.rs">
          Platform PV15 <Icon name="ext" />
        </a>
      </div>
    </>
  )
}

function Emblem() {
  return (
    <svg className="up-emblem" viewBox="0 0 200 160" aria-hidden="true" fill="none">
      <g stroke="currentColor">
        {[0, 1, 2].map((i) => (
          <path
            key={i}
            opacity={0.4 - i * 0.1}
            transform={`translate(0 ${i * 7})`}
            d="M0 84h22l78-45 78 45h22M22 84l78 45 78-45"
          />
        ))}
      </g>
      {['core', 'platform'].map((chain, i) => (
        <g key={chain} transform={`translate(${i ? 130 : 70} ${i ? 66 : 45})`} data-track={chain}>
          <path fill="var(--rx-plate)" stroke="currentColor" d="M-30 0 0-17 30 0v36L0 53l-30-17Z" />
          <path fill="currentColor" d="M-30 0 0-17 30 0 0 17Z" />
          <path fill="currentColor" opacity=".47" d="M0 17 30 0v36L0 53Z" />
          <path fill="currentColor" opacity=".18" d="M0 17 -30 0v36L0 53Z" />
          <path
            stroke="currentColor"
            strokeWidth="2"
            d="M-30 23 0 40 30 23M-30 29 0 46 30 29M0 17v36"
          />
          <path stroke="var(--rx-plate)" strokeWidth="3" d="m-10 2 10-6 10 6" />
        </g>
      ))}
      <path
        stroke="currentColor"
        strokeWidth="2"
        d="M132 17v14m-7-7h14m-94 83v10m-5-5h10m111-76v9m-4-5h8"
      />
    </svg>
  )
}

interface Inputs {
  core?: RadarActivation
  platform?: RadarPlatform
  journal?: Journal
  now: number
  stale: boolean
}
function Dashboard({ core, platform, journal, now, stale }: Inputs) {
  const { t } = useLingui()
  const { d, active, locked, failed, activation, pvActive, pvLocked, upgrade, votes, first } =
    status(core, platform)
  const block = activation?.height
  const epoch =
    first?.epoch ??
    journal?.platform?.epoch ??
    (pvLocked && platform ? platform.now.epoch + 1 : undefined)
  const labels = {
    active: t({ message: 'Active', context: 'upgrade state' }),
    locked: t`Locked in`,
    unknown: t`Unavailable`,
  }
  let coreState = labels.unknown
  let progress = 0
  let coreDetail = '—'
  if (d && core) {
    if (failed) coreState = t`Failed`
    else if (active) {
      coreState = labels.active
      progress = 1
      if (block) coreDetail = '+' + formatInt(core.tip.height - block)
    } else if (locked) {
      coreState = labels.locked
      if (block && block > d.since) {
        progress = (core.tip.height - d.since) / (block - d.since)
        coreDetail = plural(Math.max(0, block - core.tip.height), {
          one: '# block to go',
          other: '# blocks to go',
        })
      }
    } else {
      coreState = d.state === 'started' ? t`Signalling` : t`Not started`
      coreDetail = t`Earliest activation`
      if (d.window?.threshold) progress = d.window.count / d.window.threshold
    }
  }
  let platformState = labels.unknown
  let pvProgress = 0
  if (platform && upgrade) {
    if (pvActive) {
      platformState = labels.active
      pvProgress = 1
    } else if (pvLocked) {
      platformState = labels.locked
      const { start, ends } = platform.now
      if (ends > start) pvProgress = (now - start) / (ends - start)
    } else {
      platformState = t`Voting`
      if (upgrade.required) pvProgress = votes / upgrade.required
    }
  }
  const firstHeight = first?.first_height ?? journal?.platform?.start
  const panels = [
    {
      id: 'core',
      name: 'Core v24',
      state: coreState,
      href: '/v24',
      progress,
      when: blockMs(activation),
      done: active,
      primary: !d || failed ? '—' : block ? t`Block ${formatInt(block)}` : t`Masternode signal`,
      detail: coreDetail,
    },
    {
      id: 'platform',
      name: 'Platform PV15',
      state: platformState,
      href: '/protocol',
      progress: pvProgress,
      when: pvLocked ? platform?.now.ends : (first?.start ?? journal?.platform?.hits.pvBlock?.time),
      done: pvActive,
      primary: epoch ? t`Epoch ${formatInt(epoch)}` : platform && !pvActive ? t`Upgrade vote` : '—',
      detail: pvActive
        ? firstHeight
          ? '#' + formatInt(firstHeight)
          : 'PV' + platform?.now.protocol_version
        : upgrade
          ? t`${plural(votes, { one: '# vote', other: '# votes' })} · ${formatInt(upgrade.required)} needed`
          : '—',
    },
  ] as const
  return (
    <section className="rx-plate up-hero">
      {panels.map((panel, i) => (
        <PageLink key={panel.id} to={panel.href} data-track={panel.id} className="up-panel">
          <span className="up-kicker">
            <Icon name={i ? 'plat' : 'block'} />
            {panel.name} <span>{panel.state}</span>
          </span>
          <strong>{panel.primary}</strong>
          <span className="up-meter" title={i && pvLocked ? t`Epoch progress` : panel.state}>
            <span style={{ width: Math.max(0, Math.min(100, panel.progress * 100)) + '%' }} />
          </span>
          <span className="up-meta">
            {panel.detail}
            <Icon name="arrow" />
          </span>
          <span className="up-eta">
            {panel.when ? (
              <>
                {panel.done ? '' : '≈ '}
                {formatDate(panel.when, { year: false })}
                {!stale && !panel.done && panel.when > now
                  ? ' · ' + formatDuration(panel.when - now)
                  : null}
              </>
            ) : (
              '—'
            )}
          </span>
        </PageLink>
      ))}
      <Emblem />
    </section>
  )
}

function marker(e: Event) {
  if (e.done) return 'check'
  if (e.gated) return 'cl'
  if (e.time) return 'clock'
  if (e.topic === 'keys') return 'key'
  return e.chain === 'core' ? 'block' : 'plat'
}

function Timeline({
  events,
  journal,
  coreActive,
  pvActive,
}: {
  events: Event[]
  journal?: Journal
  coreActive: boolean
  pvActive: boolean
}) {
  const { t } = useLingui()
  const { show } = useSearch({ from: '/upgrades' })
  const navigate = useNavigate({ from: '/upgrades' })
  const eventState = (event: Event, active: boolean) => {
    if (event.done) return t`Confirmed`
    if (event.gated) return t`Waiting`
    if (!event.observed || !active) return t`Pending`
    if (journal?.[`${event.chain}Error`]) return t`Scan delayed`
    return journal?.[event.chain] ? t`Watching` : t`Awaiting data`
  }
  const options = [
    { id: 'all', label: t`All` },
    { id: 'pending', label: t`Pending` },
    { id: 'done', label: t`Confirmed` },
    { id: 'core', label: 'Core' },
    { id: 'platform', label: 'Platform' },
    { id: 'mn', label: t`Masternodes` },
    { id: 'keys', label: t`Keys` },
  ]
  const visible = events.filter(
    (e) =>
      show === 'all' ||
      show === e.chain ||
      show === e.topic ||
      (show === 'done' && e.done) ||
      (show === 'pending' && !e.done),
  )
  const group = (e: Event) => (e.gated ? 'later' : e.done ? 'done' : 'next')
  const headers = { done: t`Confirmed`, next: t`Up next`, later: t`Separate activation` }
  return (
    <section className="up-flow">
      <div className="up-toolbar">
        <h2>
          {t`Milestones`}{' '}
          <span>
            {formatInt(events.filter((e) => e.done && !e.gated).length)} /{' '}
            {formatInt(events.filter((e) => !e.gated).length)}
          </span>
        </h2>
        <SegFilter
          label={t`Milestones`}
          value={show}
          options={options}
          onChange={(id) =>
            void navigate({
              search: (prev) => ({ ...prev, show: id as typeof show }),
              replace: true,
              resetScroll: false,
            })
          }
        />
      </div>
      <p className="rx-note">{t`First uses are counted from each activation. For batches, only the first action is checked.`}</p>
      {visible.length === 0 ? <p>{t`No milestones yet.`}</p> : null}
      {(['done', 'next', 'later'] as const).map((key) => {
        const rows = visible.filter((e) => group(e) === key)
        if (!rows.length) return null
        return (
          <div key={key} className="up-group">
            <h3>
              {headers[key]} <span>{rows.length}</span>
            </h3>
            <ol>
              {rows.map((e) => {
                const active = e.chain === 'core' ? coreActive : pvActive
                return (
                  <li key={e.id} data-track={e.chain} data-milestone={e.id} data-state={key}>
                    <span className="up-marker">
                      <Icon name={marker(e)} />
                    </span>
                    <span className="up-layer">{e.chain === 'core' ? 'Core' : 'Platform'}</span>
                    <div className="up-event">
                      {e.link ? (
                        <PageLink to={e.link}>
                          {e.label} <Icon name="arrow" size="sm" />
                        </PageLink>
                      ) : (
                        e.label
                      )}
                      {e.note ? <small>{e.note}</small> : null}
                    </div>
                    <div className="up-evidence">
                      {e.height ? (
                        e.done ? (
                          <PageLink
                            to={(e.chain === 'core' ? '/block/' : '/platform/block/') + e.height}
                          >
                            #{formatInt(e.height)}
                          </PageLink>
                        ) : (
                          '#' + formatInt(e.height)
                        )
                      ) : null}
                      {e.tx ? (
                        <PageLink
                          to={(e.chain === 'core' ? '/tx/' : '/platform/tx/') + e.tx}
                          title={e.tx}
                        >
                          <Icon name="tx" /> {e.tx.slice(0, 8)}…
                        </PageLink>
                      ) : null}
                    </div>
                    <div className="up-time">
                      {e.time ? (
                        <time dateTime={new Date(e.time).toISOString()}>
                          {e.done ? '' : '≈ '}
                          {formatDate(e.time, { year: false })}
                        </time>
                      ) : (
                        eventState(e, active)
                      )}
                    </div>
                  </li>
                )
              })}
            </ol>
          </div>
        )
      })}
    </section>
  )
}
