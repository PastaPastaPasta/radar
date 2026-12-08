import { ErrorBoundary } from '@/app/error-boundary'
import { useNetwork } from '@/features/search'
import { isDevnet, type NetworkId } from '@/lib/network'
import { Icon } from '@/ui'
import { networkName } from '@/ui/base'
import { deferred } from '@/ui/deferred'
import { GridIcon, ThemeIcon } from './icons'

export const networkKind = (net: NetworkId) =>
  net === 'mainnet' ? 'main' : isDevnet(net) ? 'dev' : 'test'

/**
 * The bar's menus load after first paint, so the menu code stays out of the entry chunk. Until it arrives each
 * control is drawn at its final size and says what it will say, so nothing moves when it becomes a button. If the
 * code fails to load, that drawing stays: a menu that cannot open must not take the frame down with it.
 */
function NetworkFace() {
  const net = useNetwork()
  const kind = networkKind(net)
  return (
    <span className="rx-netbtn" data-kind={kind} data-pending>
      <span className="rx-netdot" data-kind={kind} aria-hidden="true" />
      <span className="rx-netbtn__name">{networkName(net)}</span>
      <Icon name="chevron" size="sm" />
    </span>
  )
}

const ThemeFace = (
  <span className="rx-iconbtn" data-pending aria-hidden="true">
    <ThemeIcon />
  </span>
)

const FamilyFace = (
  <span className="rx-iconbtn" data-pending aria-hidden="true">
    <GridIcon />
  </span>
)

const LazyNetwork = deferred(() => import('./menus').then((m) => m.NetworkMenu), <NetworkFace />)
const LazyTheme = deferred(() => import('./menus').then((m) => m.ThemeMenu), ThemeFace)
const LazyFamily = deferred(() => import('./menus').then((m) => m.FamilyMenu), FamilyFace)

export const NetworkMenu = () => (
  <ErrorBoundary fallback={() => <NetworkFace />}>
    <LazyNetwork />
  </ErrorBoundary>
)
export const ThemeMenu = () => (
  <ErrorBoundary fallback={() => ThemeFace}>
    <LazyTheme />
  </ErrorBoundary>
)
export const FamilyMenu = () => (
  <ErrorBoundary fallback={() => FamilyFace}>
    <LazyFamily />
  </ErrorBoundary>
)
