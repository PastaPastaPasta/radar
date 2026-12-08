import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { useNavPrefs } from './nav-state'

afterEach(() => {
  localStorage.clear()
})

describe('navigation preferences', () => {
  it('starts with the column shown and Tools and You folded', () => {
    const { result } = renderHook(() => useNavPrefs())
    expect(result.current[0]).toEqual({ side: true, folded: ['tools', 'you'] })
  })

  it('keeps a change for the next visit', () => {
    const first = renderHook(() => useNavPrefs())
    act(() => {
      first.result.current[1]({ side: false })
    })
    expect(first.result.current[0].side).toBe(false)
    const second = renderHook(() => useNavPrefs())
    expect(second.result.current[0]).toEqual({ side: false, folded: ['tools', 'you'] })
  })

  it('falls back to the defaults when what is stored is not its own', () => {
    localStorage.setItem('radar.nav', '{"side":"yes","folded":7}')
    expect(renderHook(() => useNavPrefs()).result.current[0]).toEqual({
      side: true,
      folded: ['tools', 'you'],
    })
    localStorage.setItem('radar.nav', 'not json')
    expect(renderHook(() => useNavPrefs()).result.current[0].side).toBe(true)
  })
})
