import { msg } from '@lingui/core/macro'
import type { MessageDescriptor } from '@lingui/core'
import { useLingui } from '@lingui/react/macro'
import { useRouterState } from '@tanstack/react-router'
import {
  PageLink,
  SECTION_ENTRY,
  sectionOfPath,
  useCommandPalette,
  type SiteSection,
} from '@/features/search'
import { CoreIcon, HomeIcon, NetworkIcon, PlatformIcon, SearchIcon } from './icons'

const TABS: { section: SiteSection; label: MessageDescriptor; icon: () => React.JSX.Element }[] = [
  { section: 'home', label: msg`Home`, icon: HomeIcon },
  { section: 'core', label: msg`Core`, icon: CoreIcon },
  { section: 'network', label: msg`Network`, icon: NetworkIcon },
  { section: 'platform', label: msg`Platform`, icon: PlatformIcon },
  { section: 'search', label: msg`Search`, icon: SearchIcon },
]

/** A phone's way between the layers: five tabs in reach of a thumb. Search opens the palette. */
export function PhoneTabs() {
  const { t, i18n } = useLingui()
  const palette = useCommandPalette()
  const section = useRouterState({ select: (s) => sectionOfPath(s.location.pathname) })
  return (
    <nav className="rx-tabbar-phone" aria-label={t`Main sections`} data-phone-tabs>
      {TABS.map(({ section: s, label, icon: TabIcon }) => (
        <PageLink
          key={s}
          to={SECTION_ENTRY[s]}
          aria-current={s === section ? 'page' : undefined}
          {...(s === 'search'
            ? {
                'data-palette-trigger': '',
                onClick: (e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
                  e.preventDefault()
                  palette.open()
                },
              }
            : {})}
        >
          <TabIcon />
          <span>{i18n._(label)}</span>
        </PageLink>
      ))}
    </nav>
  )
}
