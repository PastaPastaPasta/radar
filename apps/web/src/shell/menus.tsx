import { useLingui } from '@lingui/react/macro'
import { useNavigate, useRouter, useRouterState } from '@tanstack/react-router'
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react'
import { allDevnets, useDevnets } from '@/app/devnets'
import { findPage, recordLabel, useNetwork } from '@/features/search'
import { isDevnet, type NetworkId } from '@/lib/network'
import { Icon } from '@/ui'
import { networkName } from '@/ui/base'
import { directoryHref } from './family'
import { FAMILY_DOORS, familyHref, networkHref } from './family-doors'
import { GridIcon, ThemeIcon } from './icons'
import { MonitorIcon, MoonIcon, SunIcon } from './menu-icons'
import { networkKind } from './menus.lazy'
import { switchTarget } from './network-switch'
import { routerLocation } from './spa-links'
import { setThemePreference, useThemePreference, type ThemePreference } from './theme'

const plainClick = (e: MouseEvent) =>
  e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey

interface TriggerProps {
  'aria-expanded': boolean
  'aria-controls': string | undefined
  onClick: () => void
}

/**
 * A button that shows a small panel beside it: a disclosure, closed by Escape, by a press outside it and by focus
 * leaving it. What the panel holds are links, so it is a navigation landmark, or a group of choices.
 */
function Popup({
  label,
  place,
  as: Panel = 'nav',
  trigger,
  children,
}: {
  label: string
  place: 'below-end' | 'above-end'
  as?: 'nav' | 'div'
  trigger: (props: TriggerProps) => ReactNode
  children: (close: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLSpanElement>(null)
  const id = useId()
  const close = useCallback(() => setOpen(false), [])
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close()
    }
    // On the window, in the capture phase: a dialog around the menu (the navigation drawer) listens on the document and
    // would close itself on the same key. Marking the key handled tells it the key was the menu's.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      close()
      ref.current?.querySelector('button')?.focus()
    }
    document.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [open, close])
  return (
    <span
      className="rx-pop"
      ref={ref}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) close()
      }}
    >
      {trigger({
        'aria-expanded': open,
        'aria-controls': open ? id : undefined,
        onClick: () => setOpen((v) => !v),
      })}
      {open ? (
        <Panel
          id={id}
          className="rx-menu"
          data-place={place}
          aria-label={label}
          {...(Panel === 'div' ? { role: 'group' } : {})}
        >
          {children(close)}
        </Panel>
      ) : null}
    </span>
  )
}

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

  const item = (to: NetworkId, close: () => void) => {
    const url = target(to)
    return (
      <a
        key={to}
        className="rx-menu__item"
        href={url.href}
        aria-current={to === net ? 'true' : undefined}
        data-network-option={to}
        onClick={(e) => {
          close()
          if (!plainClick(e)) return
          e.preventDefault()
          // The network the reader is on: there is nothing to switch, and a record must not turn into a search for itself.
          if (to !== net) void navigate(routerLocation(target(to)))
        }}
      >
        <span className="rx-menu__tick">{to === net ? <Icon name="check" size="sm" /> : null}</span>
        <span className="rx-netdot" data-kind={networkKind(to)} aria-hidden="true" />
        {networkName(to)}
      </a>
    )
  }

  return (
    <Popup
      label={t`Network`}
      place="below-end"
      trigger={(props) => (
        <button
          type="button"
          className="rx-netbtn"
          data-kind={networkKind(net)}
          data-network-switch
          aria-label={t`Network: ${network}`}
          title={t`Network: ${network}`}
          {...props}
        >
          <span className="rx-netdot" data-kind={networkKind(net)} aria-hidden="true" />
          <span className="rx-netbtn__name">{network}</span>
          <Icon name="chevron" size="sm" />
        </button>
      )}
    >
      {(close) => (
        <>
          {main.map((n) => item(n, close))}
          {dev.length > 0 ? (
            <>
              <div className="rx-menu__sep" role="separator" />
              {dev.map((n) => item(n, close))}
            </>
          ) : null}
          {record ? <p className="rx-menu__note">{t`This ${record} is on ${network}.`}</p> : null}
        </>
      )}
    </Popup>
  )
}

/** Light, dark, or the device's own setting. The choice is the family's, shared with every dashhq tool. */
export function ThemeMenu() {
  const { t } = useLingui()
  const pref = useThemePreference()
  const options: { value: ThemePreference; label: string; icon: ReactNode }[] = [
    { value: 'light', label: t`Light`, icon: <SunIcon /> },
    { value: 'dark', label: t`Dark`, icon: <MoonIcon /> },
    { value: 'system', label: t`Match device`, icon: <MonitorIcon /> },
  ]
  return (
    <Popup
      label={t`Theme`}
      place="above-end"
      as="div"
      trigger={(props) => (
        <button
          type="button"
          className="rx-iconbtn"
          aria-label={t`Theme`}
          title={t`Theme`}
          data-theme-switch
          {...props}
        >
          <ThemeIcon />
        </button>
      )}
    >
      {(close) =>
        options.map((o) => (
          <button
            key={o.value}
            type="button"
            className="rx-menu__item"
            aria-pressed={pref === o.value}
            onClick={() => {
              setThemePreference(o.value)
              close()
            }}
          >
            <span className="rx-menu__tick">
              {pref === o.value ? <Icon name="check" size="sm" /> : null}
            </span>
            {o.icon}
            {o.label}
          </button>
        ))
      }
    </Popup>
  )
}

/** The other dashhq tools: Radar is one of a family, and each of them opens on the reader's network. */
export function FamilyMenu() {
  const { t } = useLingui()
  const net = useNetwork()
  return (
    <Popup
      label={t`dashhq tools`}
      place="above-end"
      trigger={(props) => (
        <button
          type="button"
          className="rx-iconbtn"
          aria-label={t`dashhq tools`}
          title={t`dashhq tools`}
          data-family-switch
          {...props}
        >
          <GridIcon />
        </button>
      )}
    >
      {() => (
        <>
          <p className="rx-menu__label">{t`dashhq tools`}</p>
          {FAMILY_DOORS.map((door) => (
            <a
              key={door.key}
              className="rx-menu__item"
              href={familyHref(door, net)}
              data-door={door.key}
            >
              {door.name}
            </a>
          ))}
          <div className="rx-menu__sep" role="separator" />
          <a className="rx-menu__item" href={directoryHref()}>
            dashhq.org
            <Icon name="ext" size="sm" className="rx-menu__end" />
          </a>
        </>
      )}
    </Popup>
  )
}
