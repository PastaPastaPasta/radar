import { describe, expect, it } from 'vitest'
import { liveAgrees } from './LiveResult'

describe('liveAgrees', () => {
  it('is true when a final result says what the index says and adds nothing', () => {
    expect(liveAgrees({ status: 'executed' }, 'success')).toBe(true)
    expect(liveAgrees({ status: 'failed' }, 'failed')).toBe(true)
  })

  it('is false while there is no result, when the two differ, or when the node has more to say', () => {
    expect(liveAgrees(undefined, 'success')).toBe(false)
    expect(liveAgrees({ status: 'pending' }, 'success')).toBe(false)
    expect(liveAgrees({ status: 'executed' }, 'failed')).toBe(false)
    expect(liveAgrees({ status: 'executed' }, undefined)).toBe(false)
    expect(liveAgrees({ status: 'failed', error: 'insufficient balance' }, 'failed')).toBe(false)
    expect(liveAgrees({ status: 'executed', ownerBalance: 5n }, 'success')).toBe(false)
  })
})
