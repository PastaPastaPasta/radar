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

export const small = { ...common, width: 18, height: 18, className: 'rx-shell-ico' } as const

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
/** The theme control's mark: it is the same in both themes, so the bar can draw it before the menu's code arrives. */
export const ThemeIcon = () => (
  <svg {...small}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 3.5a8.5 8.5 0 000 17z" fill="currentColor" stroke="none" />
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

/**
 * Radar's mark, as in the favicon: the Dash D with a radar signal, on the brand tile. The D is from dashpay/dash
 * (share/pixmaps/dash-hicolor-scalable.svg), MIT License, Copyright (c) 2014-2026 The Dash Core developers. See
 * THIRD_PARTY.md.
 */
export const RadarMark = ({ size = 28 }: { size?: number }) => (
  <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true" className="rx-mark">
    <rect width="32" height="32" rx="7" className="rx-mark__tile" />
    <g className="rx-mark__glyph">
      <g transform="translate(2 12) scale(.6) translate(-17.02 -247.17)">
        <path d="M40.633 247.172H27.505l-1.088 6.08 11.847.014c5.834-.002 7.56 2.118 7.51 5.632-.026 1.802-.807 4.846-1.144 5.834-.899 2.631-2.745 5.633-9.67 5.622l-11.516-.005-1.09 6.087h13.098c4.62 0 6.584-.537 8.666-1.499 4.613-2.131 7.358-6.683 8.457-12.625 1.638-8.847-.402-15.14-11.943-15.14" />
        <path d="M21.841 258.75c-3.439 0-3.931 2.241-4.257 3.596-.426 1.773-.566 2.49-.566 2.49h13.441c3.44 0 3.932-2.24 4.258-3.595.426-1.773.566-2.49.566-2.49z" />
      </g>
      <circle cx="24" cy="8" r="2" />
    </g>
    <path d="M24 2.5a5.5 5.5 0 0 1 5.5 5.5" className="rx-mark__arc" />
  </svg>
)
