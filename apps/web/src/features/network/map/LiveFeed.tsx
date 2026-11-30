import { plural } from '@lingui/core/macro'
import { useLingui } from '@lingui/react/macro'
import { Link } from '@tanstack/react-router'
import type { MnRow } from '@/data/masternodes/rows'
import { formatInt } from '@/lib/format'
import { Badge, LiveDot, Time } from '@/ui'
import { countryName, flag } from '../nodes/census-format'
import type { LiveBlock } from './live-blocks'

/** Where a paid masternode runs, as the feed names it: "Falkenstein, Germany". */
function whereOf(row: MnRow): string | undefined {
  const c = row.crawl
  if (!c) return undefined
  const country = c.country ? countryName(c.country) : undefined
  const city = c.city?.replace(/\s*\([^)]*\)\s*$/, '')
  return [city, country !== city ? country : undefined].filter(Boolean).join(', ') || undefined
}

/**
 * The newest blocks as they arrive, each with the masternode it paid and where that masternode runs. A row opens the
 * masternode on the map; the newest one's city is ringed there.
 */
export function LiveFeed({
  tip,
  blocks,
  crawlTip,
  onNode,
  selected,
  listError,
}: {
  tip: number | undefined
  /** Radar's list failed, so no payee can be named. */
  listError: boolean
  blocks: readonly LiveBlock[]
  /** The block Radar's list was read at, so the feed can say how far the chain has moved since. */
  crawlTip: number | undefined
  onNode: (protx: string) => void
  selected: string | undefined
}) {
  const { t } = useLingui()
  const since = tip !== undefined && crawlTip !== undefined ? tip - crawlTip : undefined
  return (
    <section className="rx-feed" aria-labelledby="map-feed" data-map-feed>
      <header className="rx-feed__head">
        <h2 id="map-feed" className="rx-feed__title">{t`Latest blocks`}</h2>
        {tip !== undefined ? (
          <span className="rx-feed__tip" data-feed-tip={tip}>
            <LiveDot state="live" bare /> {t`Block ${formatInt(tip)}`}
          </span>
        ) : null}
      </header>
      <p className="rx-feed__lede">
        {t`Each block pays one masternode. The newest one’s city is ringed on the map.`}
        {since !== undefined && since > 0 ? (
          <>
            {' '}
            {plural(since, {
              one: 'Radar’s list is # block behind the chain.',
              other: 'Radar’s list is # blocks behind the chain.',
            })}
          </>
        ) : null}
      </p>
      {listError ? (
        <p className="rx-feed__wait rx-dim" data-feed-no-list>
          {t`Radar’s masternode list couldn’t be read, so the payees aren’t named.`}
        </p>
      ) : null}
      {blocks.length === 0 ? (
        <p className="rx-feed__wait rx-dim">{t`Waiting for the chain’s tip…`}</p>
      ) : (
        <ol className="rx-feed__list" aria-label={t`Latest blocks, newest first`}>
          {blocks.map((b, i) => (
            <FeedRow
              key={b.height}
              block={b}
              newest={i === 0}
              listError={listError}
              onNode={onNode}
              selected={selected}
            />
          ))}
        </ol>
      )}
    </section>
  )
}

function FeedRow({
  block: b,
  newest,
  onNode,
  selected,
  listError,
}: {
  block: LiveBlock
  newest: boolean
  listError: boolean
  onNode: (protx: string) => void
  selected: string | undefined
}) {
  const { t } = useLingui()
  const p = b.payee
  let body
  if (!p) {
    body = listError ? null : b.failed ? (
      <span className="rx-dim">{t`This block couldn’t be read.`}</span>
    ) : (
      <>
        <span className="rx-skel rx-feed__skel" aria-hidden="true" />
        <span className="dh-sr">{t`Reading the block…`}</span>
      </>
    )
  } else if (p.kind === 'unknown') {
    body = <span className="rx-dim">{t`Paid a masternode Radar’s list doesn’t have yet.`}</span>
  } else {
    const row = p.kind === 'one' ? p.row : p.rows[0]!
    const where = whereOf(row)
    const sameCity = p.kind === 'one' || p.rows.every((r) => whereOf(r) === where)
    const f = sameCity && row.crawl?.country ? flag(row.crawl.country) : ''
    body = (
      <button
        type="button"
        className="rx-feed__payee"
        aria-pressed={p.kind === 'one' && selected === row.protx}
        onClick={() => {
          onNode(row.protx)
        }}
      >
        <span className="rx-feed__where">
          {f ? <span aria-hidden="true">{f} </span> : null}
          {sameCity ? (where ?? t`No location`) : t`Several cities`}
          {row.type === 'evo' && p.kind === 'one' ? <Badge tone="info">{t`Evo`}</Badge> : null}
        </span>
        <span className="rx-feed__who">
          {p.kind === 'shared'
            ? plural(p.rows.length, {
                one: 'One of # masternodes paid at this address',
                other: 'One of # masternodes paid at this address',
              })
            : (row.crawl?.as_org ?? t`No provider on record`)}
        </span>
      </button>
    )
  }
  return (
    <li className="rx-feed__row" data-feed-block={b.height} data-newest={newest ? '' : undefined}>
      <span className="rx-feed__meta">
        <Link to="/block/$id" params={{ id: String(b.height) }} className="rx-feed__height">
          {formatInt(b.height)}
        </Link>
        {b.time !== undefined ? (
          <span className="rx-feed__time">
            <Time ms={b.time} mode="relative" live />
          </span>
        ) : null}
      </span>
      {body}
    </li>
  )
}
