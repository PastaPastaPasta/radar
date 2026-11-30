import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useEngaged } from './infinite'

describe('useEngaged', () => {
  it('counts a scroll of the box a list scrolls in, which never reaches the window', () => {
    const box = document.createElement('div')
    document.body.append(box)
    const ref = { current: box }
    const own = renderHook(() => useEngaged(ref))
    const page = renderHook(() => useEngaged())
    expect(own.result.current).toBe(false)
    act(() => {
      box.dispatchEvent(new Event('scroll'))
    })
    expect(own.result.current).toBe(true)
    expect(page.result.current).toBe(false)
    box.remove()
  })
})
