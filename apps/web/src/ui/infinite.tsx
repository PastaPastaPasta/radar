import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'

/** How far ahead of the viewport a sentinel asks for more, so rows are usually there before the reader is. */
export const NEAR_MARGIN = '400px 0px'

export const observerAvailable = () => typeof IntersectionObserver !== 'undefined'

/**
 * Calls `onNear` while the element is within `NEAR_MARGIN` of the viewport (or of `root`, a box that scrolls on its
 * own) and `enabled` holds. The observer is made again whenever `enabled` turns on or `version` changes (a load
 * landed), so a sentinel still near after a load asks for the next one even when nothing reported "fetching" in between.
 */
export function useNear(
  ref: RefObject<Element | null>,
  onNear: () => void,
  enabled: boolean,
  version: unknown = 0,
  root?: RefObject<Element | null>,
): void {
  const latest = useRef(onNear)
  useLayoutEffect(() => {
    latest.current = onNear
  })
  useEffect(() => {
    const el = ref.current
    if (!el || !enabled || !observerAvailable()) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) latest.current()
      },
      { root: root?.current ?? null, rootMargin: NEAR_MARGIN },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [ref, enabled, version, root])
}

/**
 * The point an infinite list grows from: it loads more as the reader nears it, and says so in a polite live region.
 * Without `IntersectionObserver` it is a button instead, so the rows are still reachable.
 */
export function InfiniteSentinel({
  onNear,
  enabled,
  loading,
  status,
  fallbackLabel,
  version,
  auto = true,
  edge = 'end',
  root,
}: {
  onNear: () => void
  /** True while there is more to load and nothing is on its way. */
  enabled: boolean
  loading: boolean
  /** What the live region says: what is loading, or what has been shown. */
  status: string
  fallbackLabel: string
  /** Changes when a load lands (a row count), so the sentinel looks again. */
  version?: unknown
  /** Whether it may load by itself as it nears the view; the fallback button needs only `enabled`. */
  auto?: boolean
  edge?: 'start' | 'end'
  /** The box the list scrolls in, when it is not the page. */
  root?: RefObject<Element | null> | undefined
}) {
  const ref = useRef<HTMLDivElement>(null)
  const engaged = useEngaged(root)
  useNear(ref, onNear, enabled && engaged && auto, version, root)
  const [manual] = useState(() => !observerAvailable())
  return (
    <div ref={ref} className="rx-sentinel" data-sentinel={edge} data-loading={loading || undefined}>
      {loading ? <span className="rx-skel rx-sentinel__bar" aria-hidden="true" /> : null}
      <p className={loading ? 'rx-note rx-dim' : 'dh-sr'} role="status" aria-live="polite">
        {status}
      </p>
      {manual && enabled ? (
        <button type="button" className="dh-btn dh-btn--sm" onClick={onNear}>
          {fallbackLabel}
        </button>
      ) : null}
    </div>
  )
}

let quietUntil = 0

/** Scrolls the window on the list's own account (keeping the reader's place), which is not the reader engaging. */
export function scrollQuietly(dy: number): void {
  if (Math.abs(dy) < 1) return
  quietUntil = performance.now() + 150
  window.scrollBy(0, dy)
}

const quiet = () => performance.now() < quietUntil

/**
 * Rewrites the current history entry's URL without telling the router. The router's own history wraps
 * `history.replaceState` and treats every call as a navigation (a load, its scroll restoration, a new route match);
 * a list that only notes where the reader is must not cause one. Back, reload and links still read the real URL.
 */
export function replaceUrlQuietly(url: URL | string, state: unknown): void {
  History.prototype.replaceState.call(window.history, state, '', url)
}

/** The sticky bar's height: rows under it are not in view. */
export function barInset(): number {
  if (typeof document === 'undefined') return 64
  const value = parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--dh-bar-h'),
  )
  return Number.isFinite(value) && value > 0 ? value : 64
}

/** The first row whose box is in the viewport, below `topInset` (the sticky header). */
export function firstVisibleRow(
  container: HTMLElement,
  topInset = 0,
): { id: string; top: number } | null {
  const rows = container.querySelectorAll<HTMLElement>('[data-row-id]')
  for (const row of rows) {
    const box = row.getBoundingClientRect()
    if (box.bottom > topInset) return { id: row.dataset.rowId ?? '', top: box.top }
  }
  return null
}

/**
 * Keeps the rows the reader is looking at where they are when rows are added or dropped above them: the first row in
 * view is noted on every scroll, and after a change the page scrolls by however far it moved. It is measured by where
 * it sits in the page, not in the view, so a scroll the reader made since it was noted is kept, not undone; but when
 * the page grew shorter under a reader at its end, the browser already moved the view up with it, so the view decides.
 * `pinTop` leaves the view alone while the reader sits at the very top of a list that follows its newest rows, so those
 * are seen arriving. The returned `reset` forgets the noted row, for a jump that moves the view on purpose. The list
 * sets `overflow-anchor: none` so the browser's own anchoring does not move it twice.
 */
export function useScrollAnchor(
  container: RefObject<HTMLElement | null>,
  version: unknown,
  pinTop = false,
): () => void {
  const anchor = useRef<{ id: string; view: number; page: number } | null>(null)
  const pinned = useRef(pinTop)
  useEffect(() => {
    pinned.current = pinTop
  })
  useEffect(() => {
    let frame = 0
    const record = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const el = container.current
        if (!el) return
        const atTop = el.getBoundingClientRect().top >= 0
        const row = pinned.current && atTop ? null : firstVisibleRow(el)
        anchor.current = row && { id: row.id, view: row.top, page: row.top + window.scrollY }
      })
    }
    record()
    window.addEventListener('scroll', record, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', record)
    }
  }, [container])
  useLayoutEffect(() => {
    const el = container.current
    const was = anchor.current
    if (!el || !was) return
    const row = el.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(was.id)}"]`)
    if (!row) return
    const view = row.getBoundingClientRect().top
    const y = window.scrollY
    const atEnd = y >= document.documentElement.scrollHeight - window.innerHeight - 1
    scrollQuietly(atEnd ? view - was.view : view + y - was.page)
    const now = row.getBoundingClientRect().top
    anchor.current = { id: was.id, view: now, page: now + window.scrollY }
  }, [container, version])
  return () => {
    anchor.current = null
  }
}

/** True once the reader has scrolled up at least once since mount, so a list does not grow upward by itself. */
export function useScrolledUp(): boolean {
  const [up, setUp] = useState(false)
  useEffect(() => {
    if (up) return
    // Upward movement counts from the lowest point reached, so a slow scroll up adds up.
    let low = window.scrollY
    const onScroll = () => {
      const y = window.scrollY
      if (quiet() || y > low) low = y
      else if (low - y > 4) setUp(true)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [up])
  return up
}

const ENGAGING = ['scroll', 'wheel', 'touchmove', 'keydown'] as const

/**
 * True once the reader has scrolled, wheeled, swiped or pressed a key since this list appeared, so opening a page reads
 * only what it shows first, even on a screen tall enough to show the end of the list. A wheel or a swipe counts on a
 * list too short to scroll, so it still loads on the first move.
 */
export function useEngaged(root?: RefObject<Element | null>): boolean {
  const [engaged, setEngaged] = useState(false)
  useEffect(() => {
    if (engaged) return
    const start = window.scrollY
    const on = (e: Event) => {
      if (e.type === 'scroll' && (quiet() || Math.abs(window.scrollY - start) < 2)) return
      setEngaged(true)
    }
    // A box that scrolls on its own: its scroll (a dragged scrollbar) never reaches the window.
    const box = root?.current
    const onBox = () => {
      setEngaged(true)
    }
    for (const type of ENGAGING) window.addEventListener(type, on, { passive: true })
    box?.addEventListener('scroll', onBox, { passive: true })
    return () => {
      for (const type of ENGAGING) window.removeEventListener(type, on)
      box?.removeEventListener('scroll', onBox)
    }
  }, [engaged, root])
  return engaged
}

/** Whether the top of `list` is in view or just above it, kept up to date as the reader scrolls. */
export function useTopInView(list: RefObject<HTMLElement | null>, slack = 200): boolean {
  const [near, setNear] = useState(true)
  useEffect(() => {
    let frame = 0
    const check = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const el = list.current
        if (el) setNear(el.getBoundingClientRect().top >= -slack)
      })
    }
    check()
    window.addEventListener('scroll', check, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', check)
    }
  }, [list, slack])
  return near
}

/**
 * Turns off the browser's own scroll anchoring while a list that keeps the reader's place itself is on the page:
 * anchoring is the scroller's setting, and left on it would pick some other element and move the view twice.
 */
export function useOwnScrollAnchoring(): void {
  useEffect(() => {
    const root = document.documentElement
    const was = root.style.overflowAnchor
    root.style.overflowAnchor = 'none'
    return () => {
      root.style.overflowAnchor = was
    }
  }, [])
}
