import { useLingui } from '@lingui/react/macro'
import { ErrorBoundary } from '@/app/error-boundary'
import { HeaderTip, SearchTrigger } from '@/features/search'
import { Icon } from '@/ui'
import { MenuIcon, SideIcon } from './icons'
import { NetworkMenu } from './menus.lazy'
import { Brand } from './Sidebar'
import { SourceModeMark } from './SourceModeMark'
import { UnitSwitch } from './UnitSwitch'

export interface TopBarProps {
  /** The navigation column is showing beside the page. */
  sideShown: boolean
  /** The screen is wide enough for the column. */
  wide: boolean
  onMenu: () => void
}

/**
 * The bar over every page: search first, because finding a record is what most visits are for, then what the reader
 * is looking at (the live Core tip, the unit, the network).
 */
export function TopBar({ sideShown, wide, onMenu }: TopBarProps) {
  const { t } = useLingui()
  // One name at every width; `aria-expanded` says whether the column is showing, and the drawer is a dialog.
  const label = t`Navigation`
  return (
    <header className="rx-topbar" data-shell-bar>
      <div className="rx-topbar__in">
        <button
          type="button"
          className="rx-iconbtn rx-topbar__menu"
          aria-label={label}
          title={label}
          aria-expanded={wide ? sideShown : undefined}
          aria-haspopup={wide ? undefined : 'dialog'}
          data-nav-toggle
          onClick={onMenu}
        >
          {wide ? <SideIcon /> : <MenuIcon />}
        </button>
        {sideShown ? null : <Brand />}
        <div className="rx-topbar__search">
          <Icon name="search" className="rx-topbar__searchico" />
          <SearchTrigger
            className="rx-searchbox"
            label={t`Search blocks, transactions, masternodes, names…`}
          />
        </div>
        <div className="rx-topbar__end">
          <SourceModeMark place="bar" />
          <ErrorBoundary fallback={() => null}>
            <HeaderTip />
          </ErrorBoundary>
          <UnitSwitch className="rx-unit--bar" />
          <NetworkMenu />
        </div>
      </div>
    </header>
  )
}
