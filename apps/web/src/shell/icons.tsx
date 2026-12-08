const common = {
  viewBox: '0 0 24 24',
  width: 22,
  height: 22,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  className: 'dh-nav-icon',
} as const

export const HomeIcon = () => (
  <svg {...common}>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="4.5" />
    <path d="M12 12l5.5-5.5" />
  </svg>
)
export const CoreIcon = () => (
  <svg {...common}>
    <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" />
    <path d="M4 7.5l8 4.5 8-4.5M12 12v9" />
  </svg>
)
export const NetworkIcon = () => (
  <svg {...common}>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" />
  </svg>
)
export const PlatformIcon = () => (
  <svg {...common}>
    <path d="M12 3l9 4.5-9 4.5-9-4.5L12 3z" />
    <path d="M3 12l9 4.5 9-4.5M3 16.5L12 21l9-4.5" />
  </svg>
)
export const SearchIcon = () => (
  <svg {...common}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="M16 16l4.5 4.5" />
  </svg>
)

const small = { ...common, width: 18, height: 18, className: 'rx-shell-ico' } as const

export const MenuIcon = () => (
  <svg {...small}>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </svg>
)
export const SideIcon = () => (
  <svg {...small}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
    <path d="M9.5 4.5v15" />
  </svg>
)
export const SunIcon = () => (
  <svg {...small}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4" />
  </svg>
)
export const MoonIcon = () => (
  <svg {...small}>
    <path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z" />
  </svg>
)
export const MonitorIcon = () => (
  <svg {...small}>
    <rect x="3.5" y="4.5" width="17" height="12" rx="2" />
    <path d="M9 20h6M12 16.5V20" />
  </svg>
)
export const GridIcon = () => (
  <svg {...small}>
    <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" />
    <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" />
    <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" />
    <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" />
  </svg>
)
export const GearIcon = () => (
  <svg {...small}>
    <path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1" />
    <circle cx="15" cy="7" r="2" />
    <circle cx="9" cy="12" r="2" />
    <circle cx="17" cy="17" r="2" />
  </svg>
)
export const ToolsIcon = () => (
  <svg {...small}>
    <path d="M8 6l-5 6 5 6M16 6l5 6-5 6M13.5 4l-3 16" />
  </svg>
)
export const YouIcon = () => (
  <svg {...small}>
    <path d="M6.5 4.5h11v15.5l-5.5-3.6-5.5 3.6V4.5z" />
  </svg>
)

/** Radar's mark: two range rings and the sweep, on the brand tile. */
export const RadarMark = ({ size = 28 }: { size?: number }) => (
  <svg viewBox="0 0 28 28" width={size} height={size} aria-hidden="true" className="rx-mark">
    <rect width="28" height="28" rx="8" className="rx-mark__tile" />
    <circle cx="14" cy="14" r="8.25" className="rx-mark__ring" />
    <circle cx="14" cy="14" r="4" className="rx-mark__ring" />
    <path d="M14 14l5.9-5.9" className="rx-mark__sweep" />
    <circle cx="14" cy="14" r="1.6" className="rx-mark__dot" />
  </svg>
)
