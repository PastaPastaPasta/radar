import { plural } from '@lingui/core/macro'
import { useLingui } from '@lingui/react/macro'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { formatInt } from '@/lib/format'
import { SegFilter } from '@/ui'
import {
  projectWorld,
  useWorldLand,
  WORLD_FOCUS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  type ViewBox,
} from '@/ui/world-map'
import {
  clusterLevels,
  levelScale,
  markerCount,
  markerPx,
  partedLevel,
  splitScale,
  zoomLevel,
  type Cluster,
} from './clusters'
import { graticule } from './graticule'
import { placeLabels, type Place } from './map-model'
import { regionBounds, REGIONS, type Region } from './regions'

/** How much of each edge of the frame something else covers, in pixels. */
export interface Insets {
  top: number
  right: number
  bottom: number
  left: number
}

export interface PlaceMapProps {
  places: readonly Place[]
  region: Region
  onRegion: (region: Region) => void
  selected: string | undefined
  /** Where the masternode the address names is, ringed: on its city's marker when it is counted, or on its own spot. */
  marked: { lon: number; lat: number; place: string | undefined } | undefined
  onSelect: (id: string) => void
  placeName: (p: Place) => string
  /** "671 masternodes". */
  count: (n: number) => string
  share: (n: number) => string
  /** One sentence for screen readers: what the map shows. */
  summary: string
  /** Most names to set beside markers when the whole world shows; more are set as the map comes closer. */
  labels: number
  /** What lies over the frame's edges: the world is fitted into what is left. */
  insets: Insets
  /** The same with every panel counted, for bringing a picked place into the open. */
  clear?: Insets
  /** A plain wheel zooms, as it does when the map is the page; otherwise it takes Ctrl or ⌘ and the page scrolls. */
  wheelZooms: boolean
}

/** Before the map is measured, as large as it is on a desktop. */
const GUESS = { w: 1200, h: 800 }

const MIN_RING_PX = 3
const HALO_PX = 3
const GAP_PX = 3
const DRAG_PX = 5
const COUNT_FROM_PX = 10

/** Dots take names once the map is this many times closer than the whole world; circles take them at any zoom. */
const DOT_NAMES_FROM = 3
/** With a panel over the left edge, the empty Pacific west of the Americas may lie under it. */
const PANEL_FROM_PX = 200
const WORLD_PAST_PACIFIC: ViewBox = {
  ...WORLD_FOCUS,
  x: 118,
  w: WORLD_FOCUS.x + WORLD_FOCUS.w - 118,
}
/** The closest the map comes when no two places need more: this many times the whole world's scale. */
const MIN_DEPTH = 16
/** The closest the map ever comes, in pixels per map unit: past it the simplified coast is a few straight lines. */
const MAX_SCALE = 48
/** How long the map holds still before the names are set again for the part of it in view. */
const NAMES_AFTER_MS = 120
/** Most cities a marker's note lists. */
const TIP_CITIES = 6
/** Past the scale that parts the last two places, so its zoom level parts them too. */
const SPLIT_MARGIN = 1.2

const outerPx = (n: number): number => markerPx(n) + (n > 1 ? HALO_PX : 1)

interface Size {
  w: number
  h: number
}

function useSize(ref: React.RefObject<Element | null>): Size {
  const [size, setSize] = useState<Size>(() => {
    if (typeof window === 'undefined' || window.innerWidth >= 860) return GUESS
    return { w: Math.max(280, window.innerWidth), h: Math.max(300, window.innerHeight * 0.46) }
  })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const read = () => {
      const now = el.getBoundingClientRect()
      if (now.width > 0 && now.height > 0) {
        setSize((was) =>
          was !== GUESS && was.w === now.width && was.h === now.height
            ? was
            : { w: now.width, h: now.height },
        )
      }
    }
    read()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => {
      ro.disconnect()
    }
  }, [ref])
  return size
}

const reducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

const open = (size: Size, pad: Insets): Size => ({
  w: Math.max(80, size.w - pad.left - pad.right),
  h: Math.max(80, size.h - pad.top - pad.bottom),
})

/** The view of the whole frame that shows `box` as large as the uncovered part of the frame allows, centred in it. */
function fitInto(box: ViewBox, size: Size, pad: Insets): ViewBox {
  const free = open(size, pad)
  const scale = Math.min(free.w / box.w, free.h / box.h)
  return {
    x: box.x + box.w / 2 - (pad.left + free.w / 2) / scale,
    y: box.y + box.h / 2 - (pad.top + free.h / 2) / scale,
    w: size.w / scale,
    h: size.h / scale,
  }
}

interface Frame {
  size: Size
  pad: Insets
  /** The deepest zoom, in pixels per map unit. */
  maxScale: number
}

/** A view the map allows: no further out than the world, no closer than the deepest zoom, the open part on the world. */
function allowed(view: ViewBox, { size, pad, maxScale }: Frame): ViewBox {
  const widest = fitInto(WORLD_FOCUS, size, pad).w
  const w = Math.min(Math.max(view.w, size.w / maxScale), widest)
  const h = (w * size.h) / size.w
  const free = open(size, pad)
  const fx = (pad.left + free.w / 2) / size.w
  const fy = (pad.top + free.h / 2) / size.h
  const cx = Math.min(Math.max(view.x + fx * view.w, 0), WORLD_WIDTH)
  const cy = Math.min(Math.max(view.y + fy * view.h, 0), WORLD_HEIGHT)
  return { x: cx - fx * w, y: cy - fy * h, w, h }
}

interface Gesture {
  pointers: Map<number, { x: number; y: number }>
  start: ViewBox
  /** Where the first pointer went down, or the two pointers' midpoint and distance when the pinch began. */
  x: number
  y: number
  span: number
  moved: boolean
}

function labelWidth(text: string, font: number): number {
  let units = 0
  for (const ch of text) {
    if (ch === ' ' || ch === '.' || ch === ',' || ch === 'i' || ch === 'l' || ch === '1') {
      units += 0.36
    } else if (ch === 'W' || ch === 'M' || ch === 'm' || ch === 'w') {
      units += 0.88
    } else if (ch >= 'A' && ch <= 'Z') {
      units += 0.72
    } else {
      units += 0.62
    }
  }
  return units * font + font * 0.9
}

/**
 * The world with a marker per city: a dot for one node, a circle with its count for more. Cities whose markers would
 * touch share one marker and part as the map comes closer. It can be dragged and zoomed, but nothing on it can be
 * reached only by pointer: the rankings hold every place, and the markers repeat what they say.
 */
export function PlaceMap({
  places,
  region,
  onRegion,
  selected,
  marked,
  onSelect,
  placeName,
  count,
  share,
  summary,
  labels,
  insets,
  clear = insets,
  wheelZooms,
}: PlaceMapProps) {
  const { t } = useLingui()
  const land = useWorldLand()
  const frame = useRef<HTMLDivElement>(null)
  const size = useSize(frame)
  const narrow = size.w < 520
  const pad = useMemo(
    () => insets,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the insets by value, whatever object carries them
    [insets.top, insets.right, insets.bottom, insets.left],
  )

  const points = useMemo(
    () =>
      places.map((p) => {
        const [x, y] = projectWorld(p.lon, p.lat)
        return { id: p.id, x, y, n: p.n, p }
      }),
    [places],
  )
  const byId = useMemo(() => new Map(points.map((p) => [p.id, p])), [points])

  const worldScale = size.w / fitInto(WORLD_FOCUS, size, pad).w
  const maxScale = useMemo(
    () =>
      Math.max(
        worldScale * MIN_DEPTH,
        Math.min(MAX_SCALE, splitScale(points, outerPx, GAP_PX) * SPLIT_MARGIN),
      ),
    [worldScale, points],
  )
  const bounds = useMemo<Frame>(() => ({ size, pad, maxScale }), [size, pad, maxScale])
  const base = useMemo(() => {
    const world = pad.left >= PANEL_FROM_PX ? WORLD_PAST_PACIFIC : WORLD_FOCUS
    return fitInto(region === 'world' ? world : regionBounds(region), size, pad)
  }, [region, size, pad])
  /** Where the reader moved the map to; the region's own view until they do. */
  const [moved, setMoved] = useState<ViewBox>()
  const view = useMemo(() => (moved ? allowed(moved, bounds) : base), [moved, base, bounds])
  const live = useRef({ view, base, bounds, clear, wheelZooms })
  useEffect(() => {
    live.current = { view, base, bounds, clear, wheelZooms }
  })
  /** Moves the map now, and keeps the handlers' view current before the next render does. */
  const place = (next: ViewBox | undefined) => {
    const now = live.current
    live.current = { ...now, view: next ? allowed(next, now.bounds) : now.base }
    setMoved(next)
  }
  const tween = useRef(0)
  const gesture = useRef<Gesture>(undefined)
  const dragged = useRef(false)
  const [grabbing, setGrabbing] = useState(false)
  const [hover, setHover] = useState<string>()

  const flyTo = (target: ViewBox | undefined, from: ViewBox = live.current.view) => {
    cancelAnimationFrame(tween.current)
    const to = target ? allowed(target, live.current.bounds) : live.current.base
    if (reducedMotion() || typeof requestAnimationFrame !== 'function') {
      place(target)
      return
    }
    const far = Math.abs(Math.log2(from.w / to.w))
    const ms = 240 + Math.min(260, far * 70)
    const t0 = performance.now()
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / ms)
      if (p >= 1) {
        place(target)
        return
      }
      const e = 1 - (1 - p) ** 3
      const w = from.w * (to.w / from.w) ** e
      const h = (w * from.h) / from.w
      // The point that stays still between the two views moves the land in a straight line on screen.
      const k = to.w === from.w ? e : (w - from.w) / (to.w - from.w)
      place({ x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, w, h })
      tween.current = requestAnimationFrame(step)
    }
    tween.current = requestAnimationFrame(step)
  }
  useEffect(
    () => () => {
      cancelAnimationFrame(tween.current)
    },
    [],
  )

  /** Zoom by a factor round a point of the frame, in pixels; the middle of its open part when none is given. */
  const zoomBy = (factor: number, at?: { x: number; y: number }, smooth = false) => {
    const now = live.current
    const { size: s, pad: p } = now.bounds
    const v = now.view
    const free = open(s, p)
    const fx = (at ? at.x : p.left + free.w / 2) / s.w
    const fy = (at ? at.y : p.top + free.h / 2) / s.h
    const w = v.w / factor
    const h = v.h / factor
    const next = allowed({ x: v.x + fx * (v.w - w), y: v.y + fy * (v.h - h), w, h }, now.bounds)
    if (smooth) flyTo(next)
    else place(next)
  }

  const shownRegion = useRef(region)
  useEffect(() => {
    if (shownRegion.current === region) return
    shownRegion.current = region
    flyTo(undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `flyTo` reads the live view through a ref
  }, [region])

  // A panel opening or closing over the map changes the region's own view: the land glides to it from where it was.
  const drawn = useRef({ pad, base })
  useLayoutEffect(() => {
    const was = drawn.current
    if (was.pad === pad || moved !== undefined) return
    live.current = { ...live.current, base, bounds }
    place(was.base)
    flyTo(undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a change of the insets starts the glide
  }, [pad])
  useEffect(() => {
    drawn.current = { pad, base }
  })

  const scale = size.w / view.w
  /** Map units per screen pixel. */
  const unit = 1 / scale
  const level = zoomLevel(scale)
  const levels = useMemo(() => clusterLevels(points, outerPx, GAP_PX), [points])
  const clusters = levels.at(level)
  const deepest = zoomLevel(maxScale)
  /** Whether zooming in parts a marker: not when its cities stay together at the deepest zoom. */
  const parts = (c: Cluster): boolean =>
    c.members.length > (levels.of(deepest, c.id)?.members.length ?? 1)

  /**
   * The view that shows a place on its own marker, in the open: closer only as far as that takes, and no closer than
   * the level that parts it from every city it can part from. A masternode the page does not count has no marker, so
   * its spot is only brought into the open.
   */
  const inOpen = (p: { x: number; y: number }, v: ViewBox): boolean => {
    const { bounds, clear: c } = live.current
    const s = bounds.size
    const px = (p.x - v.x) * (s.w / v.w)
    const py = (p.y - v.y) * (s.w / v.w)
    const edge = 28
    return (
      px >= c.left + edge &&
      px <= s.w - c.right - edge &&
      py >= c.top + edge &&
      py <= s.h - c.bottom - edge
    )
  }
  const viewOf = (
    id: string,
    spot?: readonly [number, number],
    from: ViewBox = live.current.view,
  ): ViewBox | undefined => {
    const p = spot ? { x: spot[0], y: spot[1] } : byId.get(id)
    if (!p) return undefined
    const now = live.current
    const { size: s } = now.bounds
    const lo = zoomLevel(s.w / from.w)
    const parted = spot ? lo : partedLevel(levels, id, lo, zoomLevel(now.bounds.maxScale))
    const target = parted > lo ? s.w / (levelScale(parted) * 1.01) : from.w
    const free = open(s, now.clear)
    if (target === from.w && inOpen(p, from)) return from
    const per = target / s.w
    return {
      x: p.x - (now.clear.left + free.w / 2) * per,
      y: p.y - (now.clear.top + free.h / 2) * per,
      w: target,
      h: (target * s.h) / s.w,
    }
  }

  // A place picked anywhere (the rankings, the address, the map) is brought into the open, on a marker of its own.
  const spot = marked && !marked.place ? projectWorld(marked.lon, marked.lat) : undefined
  const target = spot ? `@${spot.join()}` : (marked?.place ?? selected)
  const shown = useRef<string>(undefined)
  const sized = size !== GUESS
  const focusRegion = useRef(region)
  useEffect(() => {
    // A place picked together with a change of region takes the view from the region's reset.
    const turned = focusRegion.current !== region
    focusRegion.current = region
    if (!target) {
      shown.current = undefined
      return
    }
    if (shown.current === target || !sized || !(spot || byId.has(target))) return
    const first = shown.current === undefined && moved === undefined && !turned
    shown.current = target
    const next = viewOf(target, spot)
    if (!next || next === live.current.view) return
    if (first) place(next)
    else flyTo(next)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the picked place or the region changes, or first has data
  }, [target, sized, byId, region])

  // A panel opening over the picked place brings it back into the open; a place still in the open stays where it is.
  const cover = useMemo(
    () => clear,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the insets by value, whatever object carries them
    [clear.top, clear.right, clear.bottom, clear.left],
  )
  const covered = useRef({ cover, base })
  useEffect(() => {
    const was = covered.current
    covered.current = { cover, base }
    if (was.cover === cover || !target || shown.current !== target) return
    const p = spot ? { x: spot[0], y: spot[1] } : byId.get(target)
    if (!p || inOpen(p, view)) return
    const next = viewOf(target, spot, view)
    if (next) flyTo(next, moved === undefined ? was.base : view)
  })

  const splitUp = (c: Cluster) => {
    const now = live.current
    const { size: s } = now.bounds
    const xs = c.members.map((id) => byId.get(id)!.x)
    const ys = c.members.map((id) => byId.get(id)!.y)
    const x = Math.min(...xs)
    const y = Math.min(...ys)
    const room = 56
    const box = { x, y, w: Math.max(...xs) - x || 1e-6, h: Math.max(...ys) - y || 1e-6 }
    flyTo(
      fitInto(box, s, {
        top: now.clear.top + room,
        right: now.clear.right + room,
        bottom: now.clear.bottom + room,
        left: now.clear.left + room,
      }),
    )
  }

  useEffect(() => {
    const el = frame.current
    if (!el) return
    const wheel = (e: WheelEvent) => {
      const pinch = e.ctrlKey
      if (!pinch && !e.metaKey && !live.current.wheelZooms) return
      if (!pinch && e.deltaY === 0) return
      e.preventDefault()
      cancelAnimationFrame(tween.current)
      const box = el.getBoundingClientRect()
      const lines = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1
      const turn = Math.max(-120, Math.min(120, e.deltaY * lines))
      zoomBy(Math.exp(-turn * (pinch ? 0.01 : 0.0035)), {
        x: e.clientX - box.left,
        y: e.clientY - box.top,
      })
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => {
      el.removeEventListener('wheel', wheel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `zoomBy` reads the live view through a ref
  }, [])

  const local = (e: { clientX: number; clientY: number }) => {
    const box = frame.current?.getBoundingClientRect()
    return { x: e.clientX - (box?.left ?? 0), y: e.clientY - (box?.top ?? 0) }
  }
  const pinchOf = (g: Gesture) => {
    const [a, b] = [...g.pointers.values()]
    if (!a || !b) return undefined
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, span: Math.hypot(a.x - b.x, a.y - b.y) || 1 }
  }
  const down = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    dragged.current = false
    if ((e.target as Element).closest('button')) return
    cancelAnimationFrame(tween.current)
    const at = local(e)
    const g = gesture.current ?? {
      pointers: new Map<number, { x: number; y: number }>(),
      start: live.current.view,
      x: at.x,
      y: at.y,
      span: 0,
      moved: false,
    }
    g.pointers.set(e.pointerId, at)
    g.start = live.current.view
    const pinch = pinchOf(g)
    if (pinch) Object.assign(g, pinch, { moved: true })
    else Object.assign(g, at)
    gesture.current = g
  }
  const move = (e: React.PointerEvent) => {
    const g = gesture.current
    if (!g?.pointers.has(e.pointerId)) return
    if (e.pointerType === 'mouse' && e.buttons === 0) {
      gesture.current = undefined
      setGrabbing(false)
      return
    }
    const at = local(e)
    g.pointers.set(e.pointerId, at)
    const now = live.current
    const s = now.bounds.size
    const pinch = pinchOf(g)
    if (pinch) {
      const factor = pinch.span / g.span
      const w = g.start.w / factor
      const h = g.start.h / factor
      place({
        x: g.start.x + (g.x / s.w) * g.start.w - (pinch.x / s.w) * w,
        y: g.start.y + (g.y / s.h) * g.start.h - (pinch.y / s.h) * h,
        w,
        h,
      })
      return
    }
    const dx = at.x - g.x
    const dy = at.y - g.y
    if (!g.moved) {
      if (Math.hypot(dx, dy) < DRAG_PX) return
      g.moved = true
      dragged.current = true
      setGrabbing(true)
      setHover(undefined)
      frame.current?.setPointerCapture(e.pointerId)
    }
    const per = g.start.w / s.w
    place({ ...g.start, x: g.start.x - dx * per, y: g.start.y - dy * per })
  }
  const up = (e: React.PointerEvent) => {
    const g = gesture.current
    if (!g) return
    g.pointers.delete(e.pointerId)
    if (g.pointers.size === 0) {
      gesture.current = undefined
      setGrabbing(false)
      return
    }
    const [rest] = [...g.pointers.values()]
    if (rest) Object.assign(g, rest, { start: live.current.view })
  }

  const close = view.w < base.w * 0.98
  const zoomed = close || moved !== undefined

  // The names are set for the part of the map in view when it comes to rest or changes level, not while it is dragged.
  const [rested, setRested] = useState({ view, level })
  if (rested.level !== level) setRested({ view, level })
  useEffect(() => {
    if (grabbing || rested.view === view) return
    const timer = setTimeout(() => {
      setRested({ view, level })
    }, NAMES_AFTER_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [view, level, grabbing, rested])

  const font = narrow ? 10.5 : 12
  const names = useMemo(() => {
    const out = new Map<string, { x: number; y: number; anchor: 'start' | 'middle' | 'end' }>()
    if (labels <= 0) return out
    const at = levelScale(level)
    // The frame less what lies over its edges, at this level's scale: no closer than the map is drawn, so a name
    // that fits here fits on screen.
    const per = (at * rested.view.w) / size.w
    const inView = {
      x: rested.view.x * at + cover.left * per,
      y: rested.view.y * at + cover.top * per,
      w: (size.w - cover.left - pad.right) * per,
      h: (size.h - cover.top - cover.bottom) * per,
    }
    const boxes = clusters.map((c) => {
      const p = byId.get(c.id)!.p
      const single = c.members.length === 1
      const x = c.x * at
      const y = c.y * at
      const seen =
        x >= inView.x && x <= inView.x + inView.w && y >= inView.y && y <= inView.y + inView.h
      return {
        id: c.id,
        x,
        y,
        r: outerPx(c.n),
        w: single ? labelWidth(p.city ?? p.country ?? '', font) : 0,
        h: font * 1.4,
        mute:
          !seen ||
          !single ||
          !(p.city ?? p.country) ||
          (c.n === 1 && at < worldScale * DOT_NAMES_FROM),
      }
    })
    const most = Math.round(labels * Math.max(1, at / worldScale) ** 1.5)
    for (const l of placeLabels(boxes, inView, most)) {
      const c = levels.of(level, l.id)!
      const w = boxes.find((b) => b.id === l.id)!.w
      const left = l.x - c.x * at
      out.set(l.id, {
        x: l.anchor === 'end' ? left + w : l.anchor === 'middle' ? left + w / 2 : left,
        y: l.y - c.y * at + font * 1.02,
        anchor: l.anchor,
      })
    }
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `worldScale` only sets how many names a level takes
  }, [clusters, levels, byId, level, font, labels, rested, size, cover, pad])

  const tip = hover && !grabbing ? clusters.find((c) => c.id === hover) : undefined
  const tipPlace = tip ? byId.get(tip.id)?.p : undefined
  const picked = selected ? levels.of(level, selected) : undefined
  const markedIn = marked?.place ? levels.of(level, marked.place) : undefined
  const mark = !marked
    ? undefined
    : markedIn
      ? { x: markedIn.x, y: markedIn.y, r: markerPx(markedIn.n) }
      : (([x, y]) => ({ x, y, r: MIN_RING_PX }))(projectWorld(marked.lon, marked.lat))
  const regionLabels: Record<Region, string> = {
    world: t`World`,
    europe: t`Europe`,
    americas: t`Americas`,
    asia: t`Asia and Oceania`,
  }
  const closest = scale >= maxScale * 0.999
  const widest = view.w >= fitInto(WORLD_FOCUS, size, pad).w - 0.01
  const lines = graticule()
  const pin = (x: number, y: number) =>
    `translate(${String(x)} ${String(y)}) scale(${String(unit)})`
  const tipCities = tip ? tip.members.length : 0
  const tipCount = tip ? count(tip.n) : ''
  const tipLargest = tipPlace ? placeName(tipPlace) : ''
  const tipParts = tip ? parts(tip) : false
  const tipMore = tipCities > TIP_CITIES ? tipCities - TIP_CITIES + 1 : 0

  return (
    <figure className="rx-pmap" data-map-figure data-region={region}>
      <div
        ref={frame}
        className="rx-pmap__frame"
        data-map-view
        data-ready={land ? '' : undefined}
        data-zoomed={zoomed ? '' : undefined}
        data-close={close ? '' : undefined}
        data-grabbing={grabbing ? '' : undefined}
        data-zoom={level}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onLostPointerCapture={up}
        onPointerLeave={() => {
          setHover(undefined)
        }}
        onDoubleClick={(e) => {
          if ((e.target as Element).closest('button')) return
          zoomBy(2, local(e), true)
        }}
        onClickCapture={(e) => {
          if (!dragged.current) return
          dragged.current = false
          e.stopPropagation()
        }}
      >
        <svg
          className="rx-pmap__svg"
          viewBox={`${String(view.x)} ${String(view.y)} ${String(view.w)} ${String(view.h)}`}
          role="img"
          aria-label={`${regionLabels[region]}. ${summary}`}
        >
          <path className="rx-pmap__sphere" d={lines.sphere} />
          <path className="rx-pmap__grid" d={lines.grid} style={{ strokeWidth: unit }} />
          {land ? (
            <>
              <path className="rx-pmap__land" d={land.land} style={{ strokeWidth: unit }} />
              <path className="rx-pmap__border" d={land.border} style={{ strokeWidth: unit }} />
            </>
          ) : null}
          <g className="rx-pmap__markers">
            {clusters.map((c) => {
              const r = markerPx(c.n)
              const single = c.members.length === 1
              const zooms = parts(c)
              return (
                <g
                  key={c.id}
                  className="rx-pmap__marker"
                  data-cluster={c.id}
                  data-place={single ? c.id : undefined}
                  data-together={single || zooms ? undefined : ''}
                  data-cities={c.members.length}
                  data-n={c.n}
                  data-on={c.id === hover || c === picked ? '' : undefined}
                  transform={pin(c.x, c.y)}
                  onPointerEnter={() => {
                    setHover(c.id)
                  }}
                  onPointerLeave={() => {
                    setHover((was) => (was === c.id ? undefined : was))
                  }}
                  onClick={() => {
                    if (zooms) splitUp(c)
                    else onSelect(c.id)
                  }}
                >
                  <g className="rx-pmap__pop">
                    <circle className="rx-pmap__hit" r={Math.max(r + HALO_PX, 11)} />
                    {c.n > 1 ? <circle className="rx-pmap__halo" r={r + HALO_PX} /> : null}
                    <circle className="rx-pmap__disc" r={r} />
                    {r >= COUNT_FROM_PX ? (
                      <text
                        className="rx-pmap__count"
                        textAnchor="middle"
                        dy="0.36em"
                        fontSize={r < 13 ? 10.5 : r < 20 ? 11.5 : 12.5}
                      >
                        {markerCount(c.n)}
                      </text>
                    ) : null}
                  </g>
                </g>
              )
            })}
          </g>
          {picked ? (
            <g transform={pin(picked.x, picked.y)}>
              <circle
                className="rx-pmap__ring"
                data-selected=""
                r={markerPx(picked.n) + (picked.n > 1 ? HALO_PX : 1) + 3}
              />
            </g>
          ) : null}
          {mark ? (
            <g transform={pin(mark.x, mark.y)}>
              <circle
                className="rx-pmap__ring rx-pmap__ring--node"
                data-marked={markedIn ? 'place' : 'spot'}
                r={mark.r + HALO_PX + 6}
              />
            </g>
          ) : null}
          <g className="rx-pmap__names" aria-hidden="true" style={{ fontSize: font }}>
            {clusters.map((c) => {
              const l = names.get(c.id)
              const p = byId.get(c.id)?.p
              if (!l || !p) return null
              return (
                <g key={c.id} transform={pin(c.x, c.y)}>
                  <text x={l.x} y={l.y} textAnchor={l.anchor}>
                    {p.city ?? p.country}
                  </text>
                </g>
              )
            })}
          </g>
        </svg>
        <div className="rx-pmap__tools">
          <SegFilter
            label={t`Region`}
            options={REGIONS.map((r) => ({ id: r, label: regionLabels[r] }))}
            value={region}
            onChange={(r) => {
              if (r === region) {
                flyTo(undefined)
                return
              }
              place(live.current.view)
              onRegion(r as Region)
            }}
          />
        </div>
        <div className="rx-pmap__zoom">
          <button
            type="button"
            aria-label={t`Zoom in`}
            aria-disabled={closest}
            onClick={() => {
              if (!closest) zoomBy(2, undefined, true)
            }}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 3.5v9M3.5 8h9" />
            </svg>
          </button>
          <button
            type="button"
            aria-label={t`Zoom out`}
            aria-disabled={widest}
            onClick={() => {
              if (!widest) zoomBy(1 / 2, undefined, true)
            }}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M3.5 8h9" />
            </svg>
          </button>
          <button
            type="button"
            aria-label={t`Reset the map`}
            aria-disabled={moved === undefined}
            onClick={() => {
              if (moved !== undefined) flyTo(undefined)
            }}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M3 6V3h3M13 6V3h-3M3 10v3h3M13 10v3h-3" />
            </svg>
          </button>
        </div>
        {tip && tipPlace ? (
          <p
            className="rx-pmap__tip"
            role="presentation"
            data-below={tip.y - view.y < view.h * 0.3 ? '' : undefined}
            style={{
              left: `${String(((tip.x - view.x) / view.w) * 100)}%`,
              top: `${String(((tip.y - view.y) / view.h) * 100)}%`,
              ['--rx-tip-gap' as string]: `${String(markerPx(tip.n) + HALO_PX + 8)}px`,
            }}
          >
            {tipCities === 1 ? (
              <>
                <b>{placeName(tipPlace)}</b>
                <span>
                  {count(tip.n)} · {share(tip.n)}
                </span>
              </>
            ) : (
              <>
                <b>
                  {plural(tipCities, {
                    one: `${tipCount} in # city`,
                    other: `${tipCount} in # cities`,
                  })}
                </b>
                {tipParts ? (
                  <>
                    <span>
                      {share(tip.n)} · {t`Largest: ${tipLargest}`}
                    </span>
                    <span className="rx-pmap__tip-do">{t`Click to zoom in`}</span>
                  </>
                ) : (
                  <>
                    <span>{share(tip.n)}</span>
                    {tip.members.slice(0, tipMore ? TIP_CITIES - 1 : TIP_CITIES).map((id) => {
                      const p = byId.get(id)!.p
                      return (
                        <span key={id} className="rx-pmap__tip-city">
                          <span>{placeName(p)}</span>
                          <span>{formatInt(p.n)}</span>
                        </span>
                      )
                    })}
                    {tipMore ? <span>{t`and ${formatInt(tipMore)} more`}</span> : null}
                  </>
                )}
              </>
            )}
          </p>
        ) : null}
      </div>
      <figcaption className="rx-pmap__credit">
        {t`Locations: DB-IP (CC BY 4.0). Land: Natural Earth.`}
      </figcaption>
    </figure>
  )
}
