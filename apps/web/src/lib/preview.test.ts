import { afterEach, describe, expect, it } from 'vitest'
import { QUANTUM_PREVIEW_KEY, quantumPreview } from './preview'

const at = (search: string) => window.history.replaceState(null, '', `/nodes${search}`)

describe('quantumPreview', () => {
  afterEach(() => at(''))

  it('is off by default, on with ?quantum=1 and remembered, off again with ?quantum=0', () => {
    expect(quantumPreview()).toBe(false)
    at('?quantum=1')
    expect(quantumPreview()).toBe(true)
    at('')
    expect(quantumPreview()).toBe(true)
    expect(localStorage.getItem(QUANTUM_PREVIEW_KEY)).toBe('1')
    at('?quantum=0')
    expect(quantumPreview()).toBe(false)
    at('')
    expect(quantumPreview()).toBe(false)
  })

  it('leaves a filter value alone', () => {
    at('?quantum=safe')
    expect(quantumPreview()).toBe(false)
  })
})
