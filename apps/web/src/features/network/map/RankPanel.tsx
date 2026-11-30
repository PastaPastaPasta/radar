import { useLingui } from '@lingui/react/macro'
import { useEffect, useRef, type ReactNode } from 'react'
import { formatInt } from '@/lib/format'
import { useReveal } from '@/ui'
import { InfiniteSentinel } from '@/ui/infinite'
import { segments, type Concentration } from './map-model'

/** Rows each step of the list adds as the reader scrolls. */
export const RANK_STEP = 20

export interface RankItem {
  key: string
  n: number
  name: ReactNode
  /** Plain text of the name, for the bar's hover note. */
  plain: string
}

export interface RankPanelProps {
  /** Ties the heading to the section. */
  id: string
  title: string
  /** The ordered list's accessible name: "Cities, largest first". */
  listLabel: string
  /** One line under the title: "Half in 3 cities". */
  summary: string | undefined
  c: Concentration
  /** `c.ranked` in its order, named. */
  items: readonly RankItem[]
  share: (n: number) => string
  /** What the unknown part is ("No location"). */
  unknown: string
  /** The rule after the rows that hold half. */
  halfLine: string
  /** "Showing 30 of 128 cities", for the live region as rows load. */
  shown: (count: number, total: number) => string
  picked: string | undefined
  /** Picks a row, or unpicks the picked one; rows are plain text without it. */
  onPick: ((key: string | undefined) => void) | undefined
  /** The list scrolls in its own box (a desktop column) rather than with the page. */
  contained: boolean
  /** Marks each row for tests and the map: `data-<rowAttr>="key"`. */
  rowAttr?: string
  children?: ReactNode
}

/**
 * One ranking of the counted nodes (by city, country or hosting provider): the stacked bar of the five largest with a
 * tick at half, then every group, largest first, loading more as the reader scrolls. A row's bar is its count against
 * the largest, so the row's width carries its size rather than empty space.
 */
export function RankPanel({
  id,
  title,
  listLabel,
  summary,
  c,
  items,
  share,
  unknown,
  halfLine,
  shown,
  picked,
  onPick,
  contained,
  rowAttr,
  children,
}: RankPanelProps) {
  const { t } = useLingui()
  const scroll = useRef<HTMLDivElement>(null)
  const reveal = useReveal({ total: items.length, step: RANK_STEP, reset: `${id}:${items.length}` })
  const at = picked ? items.findIndex((it) => it.key === picked) : -1
  const count = Math.max(reveal.count, at + 1)
  const max = Math.max(1, items[0]?.n ?? 1)
  const parts = segments(c)
  const named = new Map(items.slice(0, 5).map((it, i) => [it.key, i + 1]))
  const label = (p: (typeof parts)[number]) =>
    p.share
      ? (items.find((it) => it.key === p.share!.key)?.plain ?? p.share.key)
      : p.kind === 'rest'
        ? t`The rest`
        : unknown

  // A row picked elsewhere (the map) is brought into its column's view, without moving the page.
  useEffect(() => {
    const box = scroll.current
    if (!contained || !box || !picked) return
    const row = box.querySelector<HTMLElement>(`[data-rank-key="${CSS.escape(picked)}"]`)
    if (!row) return
    const top = row.offsetTop - box.offsetTop
    if (top < box.scrollTop || top + row.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTop = Math.max(0, top - box.clientHeight / 3)
    }
  }, [picked, contained])

  const paging = reveal.paging
  return (
    <section className="rx-mrank" aria-labelledby={id} data-ranking={id}>
      <header className="rx-mrank__head">
        <h3 id={id} className="rx-mrank__title">
          {title}
        </h3>
        {summary ? <p className="rx-mrank__summary">{summary}</p> : null}
      </header>
      <div className="rx-mrank__track" aria-hidden="true">
        {parts.map((p) => (
          <span
            key={p.share?.key ?? p.kind}
            className="rx-mrank__seg"
            data-kind={p.kind}
            data-rank={p.kind === 'group' ? p.rank + 1 : undefined}
            title={`${label(p)}: ${formatInt(p.n)} (${share(p.n)})`}
            style={{ width: `${String((p.n / Math.max(1, c.total)) * 100)}%` }}
          />
        ))}
        <i className="rx-mrank__half" />
      </div>
      {children}
      <div
        ref={scroll}
        className="rx-mrank__scroll"
        data-contained={contained ? '' : undefined}
        tabIndex={contained ? 0 : undefined}
        role={contained ? 'region' : undefined}
        aria-labelledby={contained ? id : undefined}
      >
        <ol className="rx-mrank__list" aria-label={listLabel}>
          {items.slice(0, count).map((it, i) => {
            const rank = named.get(it.key)
            const body = (
              <>
                <span className="rx-mrank__n0" aria-hidden="true">
                  {formatInt(i + 1)}
                </span>
                <span className="rx-mrank__name">
                  {rank ? (
                    <i className="rx-mrank__dot" data-rank={rank} aria-hidden="true" />
                  ) : null}
                  {it.name}
                </span>
                <span className="rx-mrank__count">{formatInt(it.n)}</span>
                <span className="rx-mrank__pct">{share(it.n)}</span>
                <span
                  className="rx-mrank__bar"
                  aria-hidden="true"
                  style={{ width: `${String((it.n / max) * 100)}%` }}
                />
              </>
            )
            return (
              <li
                key={it.key}
                className="rx-mrank__item"
                data-rank-key={it.key}
                {...(rowAttr ? { [`data-${rowAttr}`]: it.key } : {})}
              >
                {onPick ? (
                  <button
                    type="button"
                    className="rx-mrank__row"
                    aria-pressed={it.key === picked}
                    onClick={() => {
                      onPick(it.key === picked ? undefined : it.key)
                    }}
                  >
                    {body}
                  </button>
                ) : (
                  <span className="rx-mrank__row">{body}</span>
                )}
                {c.toHalf !== undefined && i + 1 === c.toHalf && c.toHalf < items.length ? (
                  <p className="rx-mrank__halfline" data-half-line>
                    {halfLine}
                  </p>
                ) : null}
              </li>
            )
          })}
        </ol>
        {paging?.kind === 'infinite' ? (
          <InfiniteSentinel
            onNear={paging.fetchNext}
            enabled={paging.hasNext && !paging.fetching}
            loading={paging.fetching}
            status={shown(count, items.length)}
            fallbackLabel={t`Show more`}
            version={count}
            root={contained ? scroll : undefined}
          />
        ) : null}
      </div>
      {c.unknown > 0 ? (
        <p className="rx-mrank__unknown" data-rank-unknown>
          <i className="rx-mrank__dot" data-kind="unknown" aria-hidden="true" />
          <span>{unknown}</span>
          <span className="rx-mrank__count">{formatInt(c.unknown)}</span>
          <span className="rx-mrank__pct">{share(c.unknown)}</span>
        </p>
      ) : null}
    </section>
  )
}
