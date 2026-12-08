import { i18n } from '@lingui/core'
import { t } from '@lingui/core/macro'
import { useRouterState } from '@tanstack/react-router'
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { PageLink, sectionLabel, findPage, railEntries, sectionOfPath } from '@/features/search'
import { Icon } from '@/ui'
import { UnitSwitch } from './UnitSwitch'

/** Matches `--cut-start` / `--cut-end` (22px) in `radar-shell.css`. */
const CUT_PX = 22

/** Marks which edges of the rail have more links beyond them and hides edge-clipped partial labels. */
function markOverflow(el: HTMLElement) {
  const max = el.scrollWidth - el.clientWidth
  const moreStart = el.scrollLeft > 1
  const moreEnd = max > 1 && el.scrollLeft < max - 1
  el.dataset.moreStart = String(moreStart)
  el.dataset.moreEnd = String(moreEnd)
  const items = el.querySelectorAll<HTMLElement>('li')
  if (max <= 1) {
    for (const li of items) delete li.dataset.clipped
    return
  }
  const railRect = el.getBoundingClientRect()
  const visStart = railRect.left + (moreStart ? CUT_PX : 0)
  const visEnd = railRect.right - (moreEnd ? CUT_PX : 0)
  for (const li of items) {
    const r = li.getBoundingClientRect()
    const isCurrent = li.querySelector('[aria-current="page"]') !== null
    // Only hide items partially straddling an edge; fully offscreen items are already clipped by overflow-x
    // and stay unobscured for programmatic scrollIntoView/click.
    const inRail = r.right > railRect.left + 1 && r.left < railRect.right - 1
    const clipped = !isCurrent && inRail && (r.left < visStart - 1 || r.right > visEnd + 1)
    if (clipped) li.dataset.clipped = 'true'
    else delete li.dataset.clipped
  }
}

/**
 * The other pages of this section, as a rail above the page. `hidden` leaves it out where the navigation column is
 * showing: the column lists the same pages.
 */
export function SectionNav({ hidden = false }: { hidden?: boolean }) {
  const { pathname, routeId } = useRouterState({
    select: (s) => ({ pathname: s.location.pathname, routeId: s.matches.at(-1)?.routeId ?? '' }),
  })
  const section = sectionOfPath(pathname)
  const current = findPage(routeId)
  const railRef = useRef<HTMLElement>(null)
  const update = useCallback(() => {
    if (railRef.current) markOverflow(railRef.current)
  }, [])

  useLayoutEffect(() => {
    const rail = railRef.current
    const active = rail?.querySelector<HTMLElement>('[aria-current="page"]')
    if (rail && active && rail.scrollWidth > rail.clientWidth + 1) {
      const items = [...rail.querySelectorAll<HTMLElement>('li')]
      const activeLeft = active.offsetLeft - rail.offsetLeft
      const ideal = Math.max(0, activeLeft - (rail.clientWidth - active.offsetWidth) / 2)
      // Snap to a whole-item left edge (offset past the start chevron when scrolled) so labels never start mid-word;
      // fall back to centering the active item if no whole-item edge can keep it fully visible.
      let chosen: number | undefined
      for (const li of items) {
        const edge = Math.max(0, li.offsetLeft - rail.offsetLeft - CUT_PX)
        if (edge <= ideal && activeLeft + active.offsetWidth <= edge + rail.clientWidth - CUT_PX) {
          chosen = edge
        }
      }
      rail.scrollLeft = chosen ?? ideal
    }
    update()
  }, [current?.path, section, update, hidden])

  useEffect(() => {
    const rail = railRef.current
    if (!rail || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(rail)
    return () => {
      observer.disconnect()
    }
  }, [section, update, hidden])

  if (hidden || section === 'home' || section === 'search') return null
  const entries = railEntries(section)
  return (
    <div className="rx-secbar">
      <div className="rx-secrail">
        <nav
          ref={railRef}
          aria-label={t`${sectionLabel(section)} pages`}
          data-section-nav={section}
          data-layer={
            section === 'core' || section === 'network' || section === 'platform'
              ? section
              : undefined
          }
          onScroll={update}
        >
          <ul className="flex gap-x-4 gap-y-1 whitespace-nowrap sm:gap-x-5">
            {entries.map((entry) => (
              <li key={entry.key}>
                <PageLink
                  to={entry.href ?? entry.to}
                  activeOptions={{ exact: true, includeSearch: false }}
                  aria-current={current && entry.pages.includes(current.path) ? 'page' : undefined}
                  className="inline-block py-2"
                >
                  {i18n._(entry.title)}
                </PageLink>
              </li>
            ))}
          </ul>
        </nav>
        {(['start', 'end'] as const).map((edge) => (
          <span
            key={edge}
            className={`rx-secrail__hint rx-secrail__hint--${edge}`}
            aria-hidden="true"
            data-rail-hint={edge}
          >
            <Icon name="chevron" size="sm" />
          </span>
        ))}
      </div>
      <UnitSwitch className="rx-unit--rail" />
    </div>
  )
}
