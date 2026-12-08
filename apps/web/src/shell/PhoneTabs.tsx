import { useLingui } from '@lingui/react/macro'
import { useRouterState } from '@tanstack/react-router'
import {
  PageLink,
  SECTION_ENTRY,
  sectionLabel,
  sectionOfPath,
  type SiteSection,
} from '@/features/search'
import { CoreIcon, HomeIcon, NetworkIcon, PlatformIcon, SearchIcon } from './icons'

const TABS: { section: SiteSection; icon: () => React.JSX.Element }[] = [
  { section: 'home', icon: HomeIcon },
  { section: 'core', icon: CoreIcon },
  { section: 'network', icon: NetworkIcon },
  { section: 'platform', icon: PlatformIcon },
  { section: 'search', icon: SearchIcon },
]

/** A phone's way between the layers: five tabs in reach of a thumb. Search opens the search page. */
export function PhoneTabs() {
  const { t } = useLingui()
  const section = useRouterState({ select: (s) => sectionOfPath(s.location.pathname) })
  return (
    <nav className="rx-tabbar-phone" aria-label={t`Radar`} data-phone-tabs>
      {TABS.map(({ section: s, icon: TabIcon }) => (
        <PageLink key={s} to={SECTION_ENTRY[s]} aria-current={s === section ? 'page' : undefined}>
          <TabIcon />
          <span>{sectionLabel(s)}</span>
        </PageLink>
      ))}
    </nav>
  )
}
