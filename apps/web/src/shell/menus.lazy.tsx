import { useNetwork } from '@/features/search'
import { isDevnet } from '@/lib/network'
import { Icon } from '@/ui'
import { networkName } from '@/ui/base'
import { deferred } from '@/ui/deferred'
import { GridIcon, MoonIcon, SunIcon } from './icons'
import { useTheme } from './theme'

/**
 * The bar's menus load after first paint, so the menu code stays out of the entry chunk. Until it arrives each
 * control is drawn at its final size and says what it will say, so nothing moves when it becomes a button.
 */
function NetworkFace() {
  const net = useNetwork()
  const kind = net === 'mainnet' ? 'main' : isDevnet(net) ? 'dev' : 'test'
  return (
    <span className="rx-netbtn" data-kind={kind} data-pending>
      <span className="rx-netdot" data-kind={kind} aria-hidden="true" />
      <span className="rx-netbtn__name">{networkName(net)}</span>
      <Icon name="chevron" size="sm" />
    </span>
  )
}

function ThemeFace() {
  return (
    <span className="rx-iconbtn" data-pending aria-hidden="true">
      {useTheme() === 'dark' ? <MoonIcon /> : <SunIcon />}
    </span>
  )
}

const FamilyFace = (
  <span className="rx-iconbtn" data-pending aria-hidden="true">
    <GridIcon />
  </span>
)

export const NetworkMenu = deferred(
  () => import('./menus').then((m) => m.NetworkMenu),
  <NetworkFace />,
)
export const ThemeMenu = deferred(() => import('./menus').then((m) => m.ThemeMenu), <ThemeFace />)
export const FamilyMenu = deferred<{ align?: 'start' | 'end' }>(
  () => import('./menus').then((m) => m.FamilyMenu),
  FamilyFace,
)
