import { t } from '@lingui/core/macro'
import { Outlet, useRouterState } from '@tanstack/react-router'
import { useEffect, useState, type ReactNode } from 'react'
import { ErrorBoundary, ROUTE_TITLE_EVENT } from '@/app/error-boundary'
import { GlobalMounts } from '@/app/global-mounts'
import { NetworkGate } from '@/app/network-context'
import { useLiveTip } from '@/app/live-tip'
import { UnitsMount } from '@/app/units-mount'
import { useRenderedNetworkSync } from '@/app/rendered-network'
import { CommandPalette, CommandPaletteProvider } from '@/features/search'
import { I18nProvider, i18n, useLocale } from '@/i18n'
import { deferred } from '@/ui/deferred'
import { useMediaQuery } from '@/ui/hooks'
import { useNavPrefs, WIDE_QUERY } from './nav-state'
import { PhoneTabs } from './PhoneTabs'
import { SectionNav } from './SectionNav'
import { Sidebar } from './Sidebar'
import { SourceModeMark } from './SourceModeMark'
import { ShortcutsProvider } from './shortcuts'
import { TopBar } from './TopBar'
import { useSpaLinks } from './spa-links'
import { TestnetKeyline } from './TestnetKeyline'

/** The drawer is a dialog nobody needs until the menu button is pressed. */
const NavDrawer = deferred(() => import('./NavDrawer').then((m) => m.NavDrawer))
/** The footer is under the page: it loads after first paint, and its line is kept for it until then. */
const footerRoom = <footer className="rx-footer rx-footer--room" aria-hidden="true" />
const ShellFooter = deferred(() => import('./ShellFooter').then((m) => m.ShellFooter), footerRoom)
/** Loads after first paint: until a source fails there is nothing for it to say. */
const SourceNotice = deferred(() => import('./SourceNotice').then((m) => m.SourceNotice))

function RouteAnnouncer() {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const [message, setMessage] = useState('')
  useEffect(() => {
    const id = setTimeout(() => setMessage(document.title), 100)
    return () => clearTimeout(id)
  }, [pathname])
  useEffect(() => {
    const read = () => setMessage(document.title)
    window.addEventListener(ROUTE_TITLE_EVENT, read)
    return () => window.removeEventListener(ROUTE_TITLE_EVENT, read)
  }, [])
  return (
    <p id="route-announcer" aria-live="polite" className="sr-only">
      {message}
    </p>
  )
}

/**
 * The frame of every page: the navigation column, the bar, the page, the footer. `children` stands in for the route's
 * page, as for an error the root route caught.
 */
export function AppShell({ children }: { children?: ReactNode }) {
  const { locale } = useLocale()
  useSpaLinks()
  useRenderedNetworkSync()
  useLiveTip()
  const wide = useMediaQuery(WIDE_QUERY)
  const [prefs, setPrefs] = useNavPrefs()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  // The drawer belongs to the page it was opened on: following any link, or Back, closes it. A screen wide enough for
  // the column forgets it, so narrowing the window again does not open it unasked.
  const [drawerAt, setDrawerAt] = useState<string | null>(null)
  if (wide && drawerAt !== null) setDrawerAt(null)
  const drawer = drawerAt === pathname && !wide
  const closeDrawer = () => setDrawerAt(null)
  const sideShown = wide && prefs.side
  return (
    <I18nProvider i18n={i18n}>
      <UnitsMount>
        <CommandPaletteProvider>
          <ShortcutsProvider>
            <a
              href="#main"
              className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[200] focus:bg-[var(--dh-surface,Canvas)] focus:px-3 focus:py-2"
            >
              {t`Skip to content`}
            </a>
            <TestnetKeyline />
            <div className="rx-app" data-side={sideShown ? 'shown' : 'hidden'}>
              {sideShown ? (
                <aside className="rx-side" data-shell-side>
                  <Sidebar prefs={prefs} onPrefs={setPrefs} />
                </aside>
              ) : null}
              <div className="rx-app__col">
                <TopBar
                  sideShown={sideShown}
                  wide={wide}
                  onMenu={() => {
                    if (wide) setPrefs({ side: !prefs.side })
                    else setDrawerAt(pathname)
                  }}
                />
                <SourceModeMark place="strip" />
                <RouteAnnouncer />
                <main key={locale} id="main" tabIndex={-1} className="rx-app__main dh-container">
                  <SectionNav hidden={sideShown} />
                  <ErrorBoundary>
                    <NetworkGate>{children ?? <Outlet />}</NetworkGate>
                  </ErrorBoundary>
                </main>
                <ErrorBoundary fallback={() => footerRoom}>
                  <ShellFooter pages={!sideShown} />
                </ErrorBoundary>
              </div>
            </div>
            <PhoneTabs />
            <ErrorBoundary fallback={() => null}>
              <SourceNotice />
            </ErrorBoundary>
            {drawer ? (
              <ErrorBoundary fallback={() => null}>
                <NavDrawer
                  open
                  onOpenChange={(open) => {
                    if (!open) closeDrawer()
                  }}
                >
                  <Sidebar prefs={prefs} onPrefs={setPrefs} onNavigate={closeDrawer} />
                </NavDrawer>
              </ErrorBoundary>
            ) : null}
            <ErrorBoundary fallback={() => null}>
              <CommandPalette />
            </ErrorBoundary>
            <GlobalMounts />
          </ShortcutsProvider>
        </CommandPaletteProvider>
      </UnitsMount>
    </I18nProvider>
  )
}
