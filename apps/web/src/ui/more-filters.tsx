import { useLingui } from '@lingui/react/macro'
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

/**
 * Secondary filter controls behind a single button on wide screens so the bar stays on one row,
 * flattening directly into the phone `Filters` drawer at `<= 640px`.
 */
export function MoreFilters({ count, children }: { count: number; children: ReactNode }) {
  const { t } = useLingui()
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const root = rootRef.current
    const panel = panelRef.current
    if (!open || !root || !panel) return
    const align = () => {
      const btn = buttonRef.current?.getBoundingClientRect()
      if (!btn) return
      const width = panel.getBoundingClientRect().width
      if (btn.left + width > window.innerWidth - 16 && btn.right - width >= 16) {
        panel.dataset.align = 'end'
      } else {
        delete panel.dataset.align
      }
    }
    const onClick = (e: MouseEvent) => {
      if (e.target instanceof Node && e.target.isConnected && !root.contains(e.target)) {
        setOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setOpen(false)
      buttonRef.current?.focus()
    }
    align()
    window.addEventListener('resize', align)
    document.addEventListener('click', onClick)
    root.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('resize', align)
      document.removeEventListener('click', onClick)
      root.removeEventListener('keydown', onKeyDown)
      delete panel.dataset.align
    }
  }, [open])

  return (
    <div
      ref={rootRef}
      className="rx-moref"
      onBlur={(e) => {
        if (
          open &&
          e.relatedTarget instanceof Node &&
          !rootRef.current?.contains(e.relatedTarget)
        ) {
          setOpen(false)
        }
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        className={`rx-filter rx-hide-sm${open || count > 0 ? ' is-on' : ''}`}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setOpen((v) => !v)
        }}
      >
        {t`More filters`}
        {count > 0 ? <span className="rx-count"> {count}</span> : null}
      </button>
      <div
        ref={panelRef}
        id={panelId}
        className="rx-moref__panel"
        data-open={open ? '' : undefined}
      >
        {children}
      </div>
    </div>
  )
}
