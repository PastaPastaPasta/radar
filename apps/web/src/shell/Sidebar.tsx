import { useLingui } from '@lingui/react/macro'
import { useRouterState } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import {
  PageLink,
  findPage,
  railEntries,
  sectionLabel,
  sectionOfPath,
  type SiteSection,
} from '@/features/search'
import { Icon } from '@/ui'
import {
  CoreIcon,
  HomeIcon,
  NetworkIcon,
  PlatformIcon,
  RadarMark,
  ToolsIcon,
  YouIcon,
} from './icons'
import { FamilyMenu, ThemeMenu } from './menus.lazy'
import type { NavPrefs } from './nav-state'
import { UnitSwitch } from './UnitSwitch'

const GROUPS: { section: SiteSection; icon: () => ReactNode }[] = [
  { section: 'core', icon: CoreIcon },
  { section: 'network', icon: NetworkIcon },
  { section: 'platform', icon: PlatformIcon },
  { section: 'tools', icon: ToolsIcon },
  { section: 'you', icon: YouIcon },
]

const LAYERED = new Set<SiteSection>(['core', 'network', 'platform'])

/** Radar's name and mark, linking home. */
export function Brand() {
  const { t } = useLingui()
  return (
    <PageLink to="/" className="rx-brand" aria-label={t`Radar home`}>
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
  const toggle = (s: SiteSection) => {
    const folded = prefs.folded.includes(s)
      ? prefs.folded.filter((f) => f !== s)
      : [...prefs.folded, s]
    onPrefs({ folded })
  }
  return (
    <div className="rx-side__in">
      <div className="rx-side__head">
        <Brand />
      </div>
      <nav className="rx-side__nav" aria-label={t`Radar`} data-site-nav>
        <PageLink
          to="/"
          className="rx-navlink rx-navlink--top"
          aria-current={section === 'home' ? 'page' : undefined}
          onClick={onNavigate}
        >
          <HomeIcon />
          {t`Home`}
        </PageLink>
        {GROUPS.map(({ section: s, icon: GroupIcon }) => {
          const here = s === section
          const open = here || !prefs.folded.includes(s)
          const listId = `rx-nav-${s}`
          return (
            <div
              key={s}
              className="rx-navgroup"
              data-layer={LAYERED.has(s) ? s : undefined}
              data-open={open}
              data-here={here || undefined}
            >
              <button
                type="button"
                className="rx-navgroup__head"
                aria-expanded={open}
                aria-controls={listId}
                // The section the reader is in stays open, so its pages never vanish from under them.
                aria-disabled={here || undefined}
                onClick={() => {
                  if (!here) toggle(s)
                }}
              >
                <GroupIcon />
                <span>{sectionLabel(s)}</span>
                {here ? null : <Icon name="chevron" size="sm" className="rx-navgroup__chev" />}
              </button>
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
        <UnitSwitch className="rx-unit--side" />
        <div className="rx-side__tools">
          <ThemeMenu />
          <FamilyMenu align="start" />
        </div>
      </div>
    </div>
  )
}
