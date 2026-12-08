import { useLingui } from '@lingui/react/macro'
import { useRouterState } from '@tanstack/react-router'
import { useEffect, useRef, type ReactNode } from 'react'
import {
  PageLink,
  SECTION_ENTRY,
  findPage,
  railEntries,
  sectionLabel,
  sectionOfPath,
  useNetwork,
  type SiteSection,
} from '@/features/search'
import { Icon } from '@/ui'
import {
  CoreIcon,
  GearIcon,
  HomeIcon,
  NetworkIcon,
  PlatformIcon,
  RadarMark,
  ToolsIcon,
  YouIcon,
} from './icons'
import { FamilyMenu, ThemeMenu } from './menus.lazy'
import type { NavPrefs } from './nav-state'

const GROUPS: { section: SiteSection; icon: () => ReactNode }[] = [
  { section: 'core', icon: CoreIcon },
  { section: 'network', icon: NetworkIcon },
  { section: 'platform', icon: PlatformIcon },
  { section: 'tools', icon: ToolsIcon },
  { section: 'you', icon: YouIcon },
]

const LAYERED = new Set<SiteSection>(['core', 'network', 'platform'])

/** Radar's name and mark, linking home. */
export function Brand({ onNavigate }: { onNavigate?: (() => void) | undefined }) {
  return (
    // Named here, not by its wordmark: the narrowest bar shows the mark alone.
    <PageLink to="/" className="rx-brand" aria-label="Radar" onClick={onNavigate}>
      <RadarMark />
      <span className="rx-brand__name">Radar</span>
    </PageLink>
  )
}

export interface SidebarProps {
  prefs: NavPrefs
  onPrefs: (next: Partial<NavPrefs>) => void
  /** Called when a link is followed, so a drawer can close. */
  onNavigate?: () => void
}

/**
 * Every page of Radar, grouped by layer. The section the reader is in is always open; the others fold, and the
 * browser remembers which.
 */
export function Sidebar({ prefs, onPrefs, onNavigate }: SidebarProps) {
  const { t, i18n } = useLingui()
  const { pathname, routeId } = useRouterState({
    select: (s) => ({ pathname: s.location.pathname, routeId: s.matches.at(-1)?.routeId ?? '' }),
  })
  const section = sectionOfPath(pathname)
  const current = findPage(routeId)
  const navRef = useRef<HTMLElement>(null)
  // The page the reader is on stays in sight: the column scrolls by itself when a link elsewhere leads to a page far
  // down the list. Only the column moves, never the page.
  useEffect(() => {
    const nav = navRef.current
    const here = nav?.querySelector<HTMLElement>('.rx-navlink[aria-current="page"]')
    if (!nav || !here) return
    const box = nav.getBoundingClientRect()
    const at = here.getBoundingClientRect()
    if (at.top < box.top) nav.scrollTop -= box.top - at.top + 8
    else if (at.bottom > box.bottom) nav.scrollTop += at.bottom - box.bottom + 8
  }, [current?.path, section])
  const net = useNetwork()
  const entryHref = (s: SiteSection) =>
    net === 'mainnet' ? SECTION_ENTRY[s] : `${SECTION_ENTRY[s]}?network=${net}`
  const toggle = (s: SiteSection) => {
    const folded = prefs.folded.includes(s)
      ? prefs.folded.filter((f) => f !== s)
      : [...prefs.folded, s]
    onPrefs({ folded })
  }
  return (
    <div className="rx-side__in">
      <div className="rx-side__head">
        <Brand onNavigate={onNavigate} />
      </div>
      <nav ref={navRef} className="rx-side__nav" aria-label={t`Radar`} data-site-nav>
        <PageLink
          to="/"
          className="rx-navlink rx-navlink--top"
          aria-current={section === 'home' ? 'page' : undefined}
          onClick={onNavigate}
        >
          <HomeIcon />
          {sectionLabel('home')}
        </PageLink>
        {GROUPS.map(({ section: s, icon: GroupIcon }) => {
          const here = s === section
          const open = here || !prefs.folded.includes(s)
          const listId = `rx-nav-${s}`
          const pages = t`${sectionLabel(s)} pages`
          return (
            <div
              key={s}
              className="rx-navgroup"
              role="group"
              aria-label={pages}
              data-layer={LAYERED.has(s) ? s : undefined}
              data-open={open}
              data-here={here || undefined}
              // The section the reader is in is the page's section navigation, as the rail is where the column is not showing.
              data-section-nav={here ? s : undefined}
            >
              <div className="rx-navgroup__head">
                {/* A plain link, which the app still follows in place: a router link would mark itself the current page
                    on the section's first page, beside that page's own entry. */}
                <a href={entryHref(s)} className="rx-navgroup__link" onClick={onNavigate}>
                  <GroupIcon />
                  <span>{sectionLabel(s)}</span>
                </a>
                {/* The section the reader is in stays open, so its pages never vanish from under them. */}
                {here ? null : (
                  <button
                    type="button"
                    className="rx-navgroup__toggle"
                    aria-label={pages}
                    aria-expanded={open}
                    aria-controls={listId}
                    onClick={() => {
                      toggle(s)
                    }}
                  >
                    <Icon name="chevron" size="sm" className="rx-navgroup__chev" />
                  </button>
                )}
              </div>
              <ul id={listId} hidden={!open}>
                {railEntries(s).map((entry) => (
                  <li key={entry.key}>
                    <PageLink
                      to={entry.href ?? entry.to}
                      className="rx-navlink"
                      activeOptions={{ exact: true, includeSearch: false }}
                      aria-current={
                        current && entry.pages.includes(current.path) ? 'page' : undefined
                      }
                      onClick={onNavigate}
                    >
                      {i18n._(entry.title)}
                    </PageLink>
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </nav>
      <div className="rx-side__foot">
        <div className="rx-side__tools">
          <PageLink
            to="/settings"
            className="rx-iconbtn"
            aria-label={t`Settings`}
            title={t`Settings`}
            aria-current={current?.path === '/settings' ? 'page' : undefined}
            onClick={onNavigate}
          >
            <GearIcon />
          </PageLink>
          <ThemeMenu />
          <FamilyMenu />
        </div>
      </div>
    </div>
  )
}
