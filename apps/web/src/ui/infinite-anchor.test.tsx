import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useScrollAnchor } from './infinite'

/** A list whose rows sit at fixed places in the page, and a window that scrolls without layout. */
function setup() {
  let y = 0
  let height = 100_000
  const clamp = (to: number) => Math.max(0, Math.min(to, height - window.innerHeight))
  const offsets = new Map<string, number>()
  const list = document.createElement('div')
  const addRow = (id: string, pageTop: number) => {
    const row = document.createElement('div')
    row.dataset.rowId = id
    row.getBoundingClientRect = () => {
      const top = offsets.get(id)! - window.scrollY
      return { top, bottom: top + 40 } as DOMRect
    }
    offsets.set(id, pageTop)
    list.append(row)
  }
  list.getBoundingClientRect = () => ({ top: -window.scrollY }) as DOMRect
  document.body.append(list)
  Object.defineProperty(window, 'scrollY', { configurable: true, get: () => (y = clamp(y)) })
  Object.defineProperty(document.documentElement, 'scrollHeight', {
    configurable: true,
    get: () => height,
  })
  const scrollBy = vi.fn((_x: number, dy: number) => {
    y = clamp(y + dy)
  })
  window.scrollBy = scrollBy as unknown as typeof window.scrollBy
  return {
    list,
    addRow,
    offsets,
    scrollBy,
    scrollTo: (to: number) => {
      y = to
      window.dispatchEvent(new Event('scroll'))
    },
    jump: (to: number) => {
      y = to
    },
    setHeight: (to: number) => {
      height = to
    },
    get y() {
      return y
    },
  }
}

describe('useScrollAnchor', () => {
  beforeEach(() => {
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(0)
      return 0
    })
  })
  afterEach(() => {
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })

  it('keeps the row in view in place when rows are added above it', () => {
    const page = setup()
    page.addRow('b', 50)
    page.scrollTo(30)
    const ref = { current: page.list }
    const hook = renderHook(({ v }) => useScrollAnchor(ref, v), { initialProps: { v: 1 } })
    page.offsets.set('b', 1050)
    hook.rerender({ v: 2 })
    expect(page.y).toBe(1030)
  })

  it('keeps a scroll the reader made since the row was noted, when the list changes before the next frame', () => {
    const page = setup()
    page.addRow('a', 0)
    page.addRow('b', 400)
    const ref = { current: page.list }
    const hook = renderHook(({ v }) => useScrollAnchor(ref, v), { initialProps: { v: 1 } })
    page.scrollTo(300)
    page.jump(100)
    hook.rerender({ v: 2 })
    expect(page.scrollBy).not.toHaveBeenCalled()
    expect(page.y).toBe(100)
  })

  it('leaves the view alone when rows dropped above a reader at the end make the browser clamp the scroll', () => {
    const page = setup()
    page.addRow('a', 0)
    page.addRow('r', 2000)
    page.setHeight(1600 + window.innerHeight)
    page.scrollTo(1600)
    const ref = { current: page.list }
    const hook = renderHook(({ v }) => useScrollAnchor(ref, v), { initialProps: { v: 1 } })
    page.offsets.set('r', 1000)
    page.setHeight(600 + window.innerHeight)
    hook.rerender({ v: 2 })
    expect(page.y).toBe(600)
    expect(
      page.list.querySelector<HTMLElement>('[data-row-id="r"]')!.getBoundingClientRect().top,
    ).toBe(400)
  })
})
