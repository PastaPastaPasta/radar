import { useLingui } from '@lingui/react/macro'
import { useEffect, useMemo, useRef, useState } from 'react'
import { formatInt } from '@/lib/format'
import { SegFilter } from '@/ui'
import {
  fitBox,
  projectWorld,
  useWorldLand,
  WORLD_FOCUS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  type ViewBox,
} from '@/ui/world-map'
import { discPx, placeLabels, smallestToScale, type Place } from './map-model'
import { inBox, regionBox, REGIONS, type Region } from './regions'

export interface PlaceMapProps {
  places: readonly Place[]
  region: Region
  onRegion: (region: Region) => void
  selected: string | undefined
  /** Where the masternode the address names is, ringed: on its city's disc when it is counted, or on its own spot. */
  marked: { lon: number; lat: number; place: string | undefined } | undefined
  /** The masternode the newest block paid: a ring that pulses once on its city (or its own spot), per block. */
  flash?: { lon: number; lat: number; place: string | undefined; key: number } | undefined
  onSelect: (id: string) => void
  placeName: (p: Place) => string
  /** "671 masternodes". */
  count: (n: number) => string
  share: (n: number) => string
  /** One sentence for screen readers: what the map shows. */
  summary: string
  /** Most labels to draw on a wide map. */
  labels: number
}

/** Before the map is measured, as large as it is on a desktop. */
const GUESS = { w: 900, h: 560 }

/** The ring round a masternode that no counted disc stands for: its own spot. */
const MIN_RING_PX = 3

/** How far in the map goes: this many times the whole world's width. */
const MAX_ZOOM = 16

/** Discs grow with the zoom, but slower than the land, so cities part as the map comes closer. */
const DISC_GROWTH = 0.38

const DRAG_PX = 5

/** The size key shows three counts, the largest one whose disc still fits the key. */
const KEY_STEPS = [500, 100, 10, 5, 2, 1]
const KEY_MAX_PX = 17

/** The region tabs lie over the map's top edge: no label is set under them. */
const TOOLS_PX = 52

interface Size {
  w: number
  h: number
}

function useSize(ref: React.RefObject<Element | null>): Size {
  const [size, setSize] = useState<Size>(() => {
    if (typeof window === 'undefined' || window.innerWidth > 640) return GUESS
    const w = Math.max(280, window.innerWidth - 32)
    return { w, h: Math.max(300, w * 0.78) }
  })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const read = () => {
      const now = el.getBoundingClientRect()
      if (now.width > 0 && now.height > 0) {
        setSize((was) =>
          was.w === now.width && was.h === now.height ? was : { w: now.width, h: now.height },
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

/** A view the map allows: no further out than the world, no closer than the deepest zoom, its centre on the world. */
function allowed(view: ViewBox, aspect: number): ViewBox {
  const widest = fitBox(WORLD_FOCUS, aspect).w
  const w = Math.min(Math.max(view.w, WORLD_WIDTH / MAX_ZOOM), widest)
  const h = w / aspect
  const cx = Math.min(Math.max(view.x + view.w / 2, 0), WORLD_WIDTH)
  const cy = Math.min(Math.max(view.y + view.h / 2, 0), WORLD_HEIGHT)
  return { x: cx - w / 2, y: cy - h / 2, w, h }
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

/**
 * The world with one disc per city, its area by how many nodes run there. It can be dragged and zoomed, but nothing on
 * it can be reached only by pointer: the list beside it holds every place, and the discs repeat what it says.
 */
export function PlaceMap({
  places,
  region,
  onRegion,
  selected,
  marked,
  flash,
  onSelect,
  placeName,
  count,
  share,
  summary,
  labels,
}: PlaceMapProps) {
  const { t } = useLingui()
  const land = useWorldLand()
  const frame = useRef<HTMLDivElement>(null)
  const size = useSize(frame)
  const aspect = size.w / size.h
  const narrow = size.w < 520
  const base = useMemo(
    () => fitBox(region === 'world' ? WORLD_FOCUS : regionBox(region), aspect),
    [region, aspect],
  )
  /** Where the reader moved the map to; the region's own view until they do. */
  const [moved, setMoved] = useState<ViewBox>()
  const view = useMemo(() => (moved ? allowed(moved, aspect) : base), [moved, base, aspect])
  const live = useRef({ view, base, aspect, size })
  useEffect(() => {
    live.current = { view, base, aspect, size }
  })
  /** Moves the map now, and keeps the handlers' view current before the next render does. */
  const place = (next: ViewBox | undefined) => {
    const now = live.current
    live.current = { ...now, view: next ? allowed(next, now.aspect) : now.base }
    setMoved(next)
  }
  const tween = useRef(0)
  const gesture = useRef<Gesture>(undefined)
  const dragged = useRef(false)
  const [grabbing, setGrabbing] = useState(false)

  const flyTo = (target: ViewBox | undefined) => {
    cancelAnimationFrame(tween.current)
    const from = live.current.view
    const to = target ?? live.current.base
    if (reducedMotion() || typeof requestAnimationFrame !== 'function') {
      place(target)
      return
    }
    const t0 = performance.now()
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / 260)
      const e = 1 - (1 - p) ** 3
      if (p >= 1) {
        place(target)
        return
      }
      const w = from.w + (to.w - from.w) * e
      const h = from.h + (to.h - from.h) * e
      const cx = from.x + from.w / 2 + (to.x + to.w / 2 - from.x - from.w / 2) * e
      const cy = from.y + from.h / 2 + (to.y + to.h / 2 - from.y - from.h / 2) * e
      place({ x: cx - w / 2, y: cy - h / 2, w, h })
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

  /** Zoom by a factor round a point of the frame, in pixels; its middle when none is given. */
  const zoomBy = (factor: number, at?: { x: number; y: number }, smooth = false) => {
    const now = live.current
    const v = now.view
    const fx = at ? at.x / now.size.w : 0.5
    const fy = at ? at.y / now.size.h : 0.5
    const w = v.w / factor
    const h = v.h / factor
    const next = allowed({ x: v.x + fx * (v.w - w), y: v.y + fy * (v.h - h), w, h }, now.aspect)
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

  const discs = useMemo(
    () =>
      places.map((p) => {
        const [x, y] = projectWorld(p.lon, p.lat)
        return { p, x, y }
      }),
    [places],
  )

  const selectedDisc = selected ? discs.find((d) => d.p.id === selected) : undefined
  const [shownSelected, setShownSelected] = useState(selected)
  if (shownSelected !== selected) {
    setShownSelected(selected)
    if (selectedDisc && !inBox(view, selectedDisc.x, selectedDisc.y)) {
      setMoved({ ...view, x: selectedDisc.x - view.w / 2, y: selectedDisc.y - view.h / 2 })
    }
  }

  useEffect(() => {
    const el = frame.current
    if (!el) return
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      const box = el.getBoundingClientRect()
      const turn = Math.max(-60, Math.min(60, e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY))
      zoomBy(Math.exp(-turn * 0.01), { x: e.clientX - box.left, y: e.clientY - box.top })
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
    dragged.current = false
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
    const unit = g.start.w / now.size.w
    const pinch = pinchOf(g)
    if (pinch) {
      const factor = pinch.span / g.span
      const w = g.start.w / factor
      const h = g.start.h / factor
      place(
        allowed(
          {
            x: g.start.x + (g.x / now.size.w) * g.start.w - (pinch.x / now.size.w) * w,
            y: g.start.y + (g.y / now.size.h) * g.start.h - (pinch.y / now.size.h) * h,
            w,
            h,
          },
          now.aspect,
        ),
      )
      return
    }
    const dx = at.x - g.x
    const dy = at.y - g.y
    if (!g.moved && Math.hypot(dx, dy) < DRAG_PX) return
    if (!g.moved) {
      g.moved = true
      dragged.current = true
      setGrabbing(true)
      frame.current?.setPointerCapture(e.pointerId)
    }
    place(allowed({ ...g.start, x: g.start.x - dx * unit, y: g.start.y - dy * unit }, now.aspect))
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

  const zoomed = view.w < base.w * 0.98 || moved !== undefined
  /** Map units per screen pixel. */
  const unit = view.w / size.w
  const scale = (view.w / WORLD_WIDTH) ** (1 - DISC_GROWTH)
  /** A disc's radius in map units: its area follows the count, down to the smallest size that stays visible. */
  const radius = (n: number) => discPx(n, unit, scale) * unit
  const smallest = smallestToScale(unit, scale)
  const [hover, setHover] = useState<string>()

  const font = (narrow ? 10.5 : 12.5) * unit
  const placed = useMemo(() => {
    const labelWidth = (text: string): number => {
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
    const boxes = discs
      .filter((d) => inBox(view, d.x, d.y))
      .map((d) => {
        const text = `${d.p.city ?? d.p.country ?? ''} ${formatInt(d.p.n)}`
        return {
          id: d.p.id,
          x: d.x,
          y: d.y,
          r: discPx(d.p.n, unit, scale) * unit,
          w: labelWidth(text),
          h: font * 1.45,
        }
      })
    const widthById = new Map(boxes.map((b) => [b.id, b.w]))
    const pad = font * 0.6
    const head = TOOLS_PX * unit
    const inset = {
      x: view.x + pad,
      y: view.y + head,
      w: Math.max(0, view.w - 2 * pad),
      h: Math.max(0, view.h - head - pad),
    }
    const max = narrow ? Math.min(labels, zoomed ? 4 : 3) : labels
    /** A disc wide enough carries its own name, unless a larger one lies over it. */
    const inside = boxes.filter(
      (b) =>
        labels > 0 &&
        b.w <= 2 * b.r - font * 0.6 &&
        b.y - b.h / 2 >= inset.y &&
        !boxes.some(
          (o) => o.id !== b.id && o.r >= b.r && Math.hypot(o.x - b.x, o.y - b.y) < o.r + b.w / 2,
        ),
    )
    const own = new Set(inside.map((b) => b.id))
    return new Map<string, { x: number; y: number; w: number; anchor: 'start' | 'middle' | 'end' }>(
      [
        ...inside.map(
          (b) => [b.id, { x: b.x - b.w / 2, y: b.y - b.h / 2, w: b.w, anchor: 'middle' }] as const,
        ),
        ...placeLabels(
          boxes.filter((b) => !own.has(b.id)),
          inset,
          Math.max(0, max - inside.length),
          { strictDiscs: narrow && !zoomed },
        ).map((l) => [l.id, { ...l, w: widthById.get(l.id) ?? 0 }] as const),
      ],
    )
  }, [discs, view, unit, scale, font, labels, narrow, zoomed])

  const tip = hover && !grabbing ? discs.find((d) => d.p.id === hover) : undefined
  const markedDisc = marked?.place ? discs.find((d) => d.p.id === marked.place) : undefined
  const mark = markedDisc
    ? { x: markedDisc.x, y: markedDisc.y, r: radius(markedDisc.p.n) }
    : marked
      ? (() => {
          const [x, y] = projectWorld(marked.lon, marked.lat)
          return { x, y, r: MIN_RING_PX * unit }
        })()
      : undefined
  const flashDisc = flash?.place ? discs.find((d) => d.p.id === flash.place) : undefined
  const pulse = flash
    ? flashDisc
      ? { x: flashDisc.x, y: flashDisc.y, r: radius(flashDisc.p.n) }
      : (() => {
          const [x, y] = projectWorld(flash.lon, flash.lat)
          return { x, y, r: MIN_RING_PX * unit }
        })()
    : undefined
  const regionLabels: Record<Region, string> = {
    world: t`World`,
    europe: t`Europe`,
    americas: t`Americas`,
    asia: t`Asia and Oceania`,
  }
  const top = KEY_STEPS.findIndex((n) => discPx(n, unit, scale) <= KEY_MAX_PX)
  const keySizes = KEY_STEPS.slice(
    top < 0 ? KEY_STEPS.length - 3 : top,
    (top < 0 ? KEY_STEPS.length - 3 : top) + 3,
  )
    .filter((n, i) => i === 0 || n >= smallest)
    .reverse()
  const closest = view.w <= WORLD_WIDTH / MAX_ZOOM + 0.01
  const widest = view.w >= fitBox(WORLD_FOCUS, aspect).w - 0.01

  return (
    <figure className="rx-pmap" data-map-figure data-region={region}>
      <div
        ref={frame}
        className="rx-pmap__frame"
        data-map-view
        data-ready={land ? '' : undefined}
        data-zoomed={zoomed ? '' : undefined}
        data-close={view.w < base.w * 0.98 ? '' : undefined}
        data-grabbing={grabbing ? '' : undefined}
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
          viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
          role="img"
          aria-label={`${regionLabels[region]}. ${summary}`}
        >
          <defs>
            <radialGradient id="rx-pmap-disc">
              <stop offset="0" stopOpacity="0.62" />
              <stop offset="1" stopOpacity="0.3" />
            </radialGradient>
          </defs>
          {land ? (
            <>
              <path className="rx-pmap__land" d={land.land} style={{ strokeWidth: unit }} />
              <path className="rx-pmap__border" d={land.border} style={{ strokeWidth: unit }} />
            </>
          ) : null}
          <g className="rx-pmap__discs">
            {discs.map(({ p, x, y }) => (
              <circle
                key={p.id}
                className="rx-pmap__disc"
                data-place={p.id}
                data-on={p.id === selected || p.id === hover ? '' : undefined}
                cx={x}
                cy={y}
                r={radius(p.n)}
                style={{ strokeWidth: 1.25 * unit }}
                onPointerEnter={() => {
                  setHover(p.id)
                }}
                onClick={() => {
                  onSelect(p.id)
                }}
              />
            ))}
          </g>
          {selectedDisc ? (
            <circle
              className="rx-pmap__ring"
              data-selected=""
              cx={selectedDisc.x}
              cy={selectedDisc.y}
              r={radius(selectedDisc.p.n) + 3 * unit}
              style={{ strokeWidth: 2 * unit }}
            />
          ) : null}
          {mark ? (
            <circle
              className="rx-pmap__ring rx-pmap__ring--node"
              data-marked={marked?.place ? 'place' : 'spot'}
              cx={mark.x}
              cy={mark.y}
              r={mark.r + 6 * unit}
              style={{ strokeWidth: 2 * unit }}
            />
          ) : null}
          {pulse && flash ? (
            <g key={flash.key} className="rx-pmap__flash" data-flash={flash.place ?? 'spot'}>
              <circle
                cx={pulse.x}
                cy={pulse.y}
                r={pulse.r + 4 * unit}
                style={{ strokeWidth: 2.5 * unit }}
              />
              <circle
                className="rx-pmap__flash-wave"
                cx={pulse.x}
                cy={pulse.y}
                r={pulse.r + 4 * unit}
                style={{ strokeWidth: 2 * unit }}
              />
            </g>
          ) : null}
          <g className="rx-pmap__labels" aria-hidden="true" style={{ fontSize: font }}>
            {discs.map(({ p }) => {
              const l = placed.get(p.id)
              if (!l) return null
              const tx =
                l.anchor === 'end' ? l.x + l.w : l.anchor === 'middle' ? l.x + l.w / 2 : l.x
              return (
                <text
                  key={p.id}
                  x={tx}
                  y={l.y + font * 1.05}
                  textAnchor={l.anchor}
                  style={{ strokeWidth: 3.5 * unit }}
                >
                  {p.city ?? p.country} <tspan className="rx-pmap__n">{formatInt(p.n)}</tspan>
                </text>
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
              if (!closest) zoomBy(1.8, undefined, true)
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
              if (!widest) zoomBy(1 / 1.8, undefined, true)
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
        <span className="rx-pmap__sizes" aria-hidden="true">
          {keySizes.map((n) => {
            const r = discPx(n, unit, scale)
            return (
              <span key={n} data-key-n={n}>
                <svg width={2 * r + 2} height={2 * r + 2}>
                  <circle className="rx-pmap__disc" cx={r + 1} cy={r + 1} r={r} />
                </svg>
                {formatInt(n)}
              </span>
            )
          })}
        </span>
        {tip && inBox(view, tip.x, tip.y) ? (
          <p
            className="rx-pmap__tip"
            role="presentation"
            data-below={tip.y - view.y < view.h * 0.3 ? '' : undefined}
            style={{
              left: `${String(((tip.x - view.x) / view.w) * 100)}%`,
              top: `${String(((tip.y - view.y) / view.h) * 100)}%`,
            }}
          >
            <b>{placeName(tip.p)}</b>
            <span>
              {count(tip.p.n)} · {share(tip.p.n)}
            </span>
          </p>
        ) : null}
      </div>
      <figcaption className="rx-pmap__key">
        <span>
          {t`One disc per city; its area is the count. A city is where the node's IP address is registered, so it marks a data centre's region, not a building.`}
          {smallest > 1 ? (
            <>
              {' '}
              {t`At this size, cities with fewer than ${formatInt(smallest)} are drawn at the smallest size.`}
            </>
          ) : null}
        </span>
        <span className="rx-pmap__credit">
          {t`Locations: DB-IP (CC BY 4.0). Land: Natural Earth.`}
        </span>
      </figcaption>
    </figure>
  )
}
