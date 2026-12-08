import { useLingui } from '@lingui/react/macro'
import * as Menu from '@radix-ui/react-dropdown-menu'
import * as Popover from '@radix-ui/react-popover'
import { useNavigate, useRouter, useRouterState } from '@tanstack/react-router'
import { useState, type MouseEvent, type ReactNode } from 'react'
import { allDevnets, useDevnets } from '@/app/devnets'
import { findPage, recordLabel, useNetwork } from '@/features/search'
import { isDevnet, type NetworkId } from '@/lib/network'
import { Icon } from '@/ui'
import { networkName } from '@/ui/base'
import { directoryHref } from './family'
import { FAMILY_DOORS, familyHref, networkHref } from './family-doors'
import { GridIcon, MonitorIcon, MoonIcon, SunIcon } from './icons'
import { switchTarget } from './network-switch'
import { routerLocation } from './spa-links'
import { setThemePreference, useTheme, useThemePreference, type ThemePreference } from './theme'

const plainClick = (e: MouseEvent) =>
  e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey

function MenuPanel({
  label,
  align = 'end',
  children,
}: {
  label: string
  align?: 'start' | 'end'
  children: ReactNode
}) {
  return (
    <Menu.Portal>
      <Menu.Content
        className="rx-menu"
        align={align}
        sideOffset={6}
        collisionPadding={8}
        aria-label={label}
      >
        {children}
      </Menu.Content>
    </Menu.Portal>
  )
}

/** A popover of links. What it holds are places to go, not commands, so inside it is a navigation landmark. */
function NavPanel({
  label,
  align = 'end',
  children,
}: {
  label: string
  align?: 'start' | 'end'
  children: ReactNode
}) {
  return (
    <Popover.Portal>
      <Popover.Content
        className="rx-menu"
        align={align}
        sideOffset={6}
        collisionPadding={8}
        aria-label={label}
      >
        <nav aria-label={label}>{children}</nav>
      </Popover.Content>
    </Popover.Portal>
  )
}

const kindOf = (net: NetworkId) => (net === 'mainnet' ? 'main' : isDevnet(net) ? 'dev' : 'test')

/** The network the reader is on, and the way to another: the same page where it exists there, a search for the record where it cannot. */
export function NetworkMenu() {
  const { t } = useLingui()
  const net = useNetwork()
  const devnets = useDevnets()
  const router = useRouter()
  const navigate = useNavigate()
  // Re-rendered on every navigation, so each link is built from the address the reader is on now.
  const routeId = useRouterState({
    select: (s) => `${s.location.href}|${s.matches.at(-1)?.routeId ?? ''}`,
  })
  const page = findPage(routeId.slice(routeId.lastIndexOf('|') + 1))
  const record = page && recordLabel(page)
  const network = networkName(net)

  const devs = allDevnets(devnets)
    .map((d): NetworkId => `devnet-${d.name}`)
    .sort()
  const offered = new Set<NetworkId>(['mainnet', 'testnet', ...devs, net])
  const main = [...offered].filter((n) => !isDevnet(n))
  const dev = [...offered].filter(isDevnet).sort()

  const target = (to: NetworkId): URL => {
    const proposed = new URL(networkHref(to))
    const last = router.state.matches.at(-1)
    return last
      ? switchTarget(proposed, { routeId: last.routeId, params: last.params }).url
      : proposed
  }

  const [open, setOpen] = useState(false)
  const item = (to: NetworkId) => {
    const url = target(to)
    return (
      <a
        key={to}
        className="rx-menu__item"
        href={url.href}
        aria-current={to === net ? 'true' : undefined}
        data-network-option={to}
        onClick={(e) => {
          setOpen(false)
          if (!plainClick(e)) return
          e.preventDefault()
          void navigate(routerLocation(target(to)))
        }}
      >
        <span className="rx-menu__tick">{to === net ? <Icon name="check" size="sm" /> : null}</span>
        <span className="rx-netdot" data-kind={kindOf(to)} aria-hidden="true" />
        {networkName(to)}
      </a>
    )
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        className="rx-netbtn"
        data-kind={kindOf(net)}
        data-network-switch
        aria-label={t`Network: ${network}`}
        title={t`Network: ${network}`}
      >
        <span className="rx-netdot" data-kind={kindOf(net)} aria-hidden="true" />
        <span className="rx-netbtn__name">{network}</span>
        <Icon name="chevron" size="sm" />
      </Popover.Trigger>
      <NavPanel label={t`Network`}>
        {main.map(item)}
        {dev.length > 0 ? (
          <>
            <div className="rx-menu__sep" role="separator" />
            <p className="rx-menu__label">{t`Developer networks`}</p>
            {dev.map(item)}
          </>
        ) : null}
        {record ? <p className="rx-menu__note">{t`This ${record} is on ${network}.`}</p> : null}
      </NavPanel>
    </Popover.Root>
  )
}

/** Light, dark, or the device's own setting. The choice is the family's, shared with every dashhq tool. */
export function ThemeMenu() {
  const { t } = useLingui()
  const pref = useThemePreference()
  const resolved = useTheme()
  const options: { value: ThemePreference; label: string; icon: ReactNode }[] = [
    { value: 'light', label: t`Light`, icon: <SunIcon /> },
    { value: 'dark', label: t`Dark`, icon: <MoonIcon /> },
    { value: 'system', label: t`Match device`, icon: <MonitorIcon /> },
  ]
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger className="rx-iconbtn" aria-label={t`Theme`} title={t`Theme`} data-theme-switch>
        {resolved === 'dark' ? <MoonIcon /> : <SunIcon />}
      </Menu.Trigger>
      <MenuPanel label={t`Theme`}>
        <Menu.RadioGroup
          value={pref}
          onValueChange={(value) => {
            setThemePreference(value as ThemePreference)
          }}
        >
          {options.map((o) => (
            <Menu.RadioItem key={o.value} value={o.value} className="rx-menu__item">
              <span className="rx-menu__tick">
                <Menu.ItemIndicator>
                  <Icon name="check" size="sm" />
                </Menu.ItemIndicator>
              </span>
              {o.icon}
              {o.label}
            </Menu.RadioItem>
          ))}
        </Menu.RadioGroup>
      </MenuPanel>
    </Menu.Root>
  )
}

/** The other dashhq tools: Radar is one of a family, and each of them opens on the reader's network. */
export function FamilyMenu({ align = 'end' }: { align?: 'start' | 'end' }) {
  const { t } = useLingui()
  const net = useNetwork()
  return (
    <Popover.Root>
      <Popover.Trigger
        className="rx-iconbtn"
        aria-label={t`dashhq tools`}
        title={t`dashhq tools`}
        data-family-switch
      >
        <GridIcon />
      </Popover.Trigger>
      <NavPanel label={t`dashhq tools`} align={align}>
        <p className="rx-menu__label">{t`dashhq tools`}</p>
        {FAMILY_DOORS.map((door) => (
          <a
            key={door.key}
            className="rx-menu__item"
            href={familyHref(door, net)}
            data-family={door.key}
          >
            {door.name}
          </a>
        ))}
        <div className="rx-menu__sep" role="separator" />
        <a className="rx-menu__item" href={directoryHref()}>
          {t`All Dash projects`}
          <Icon name="ext" size="sm" className="rx-menu__end" />
        </a>
      </NavPanel>
    </Popover.Root>
  )
}
