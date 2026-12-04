import { describe, expect, it } from 'vitest'
import { PeTokenSchema } from './tokens'

const BASE = {
  identifier: 'AxAYWyXV6mrm8Sq7vc7wEM18wtL8a8rgj64SM3SDmzsB',
  dataContractIdentifier: 'ENDv6HL8MrkAhotcM5vBDaTy4ameZzyHN4MWB7mp13TR',
}

describe('PeTokenSchema digest', () => {
  it('reads the burn and freeze counts and the gas as base units', () => {
    const out = PeTokenSchema.parse({
      ...BASE,
      timestamp: '2025-08-16T08:26:54.236Z',
      totalGasUsed: 18483518499,
      totalTransitionsCount: 254,
      totalBurnTransitionsCount: 3,
      totalFreezeTransitionsCount: 0,
    })
    expect(out.totalGasUsed).toBe(18483518499n)
    expect(out.totalBurnTransitionsCount).toBe(3)
    expect(out.totalFreezeTransitionsCount).toBe(0)
    expect(out.timestamp).toBe(Date.parse('2025-08-16T08:26:54.236Z'))
  })

  it('keeps every digit of gas sent as a string, past what a number holds', () => {
    const out = PeTokenSchema.parse({ ...BASE, totalGasUsed: '123456789012345678901' })
    expect(out.totalGasUsed).toBe(123456789012345678901n)
  })

  it('still reads a token whose gas is a number too big to be exact', () => {
    const out = PeTokenSchema.parse({ ...BASE, totalGasUsed: 2 ** 60 })
    expect(out.totalGasUsed).toBe(2n ** 60n)
  })

  it('accepts a digest that is null or missing', () => {
    const nulls = PeTokenSchema.parse({
      ...BASE,
      timestamp: null,
      totalGasUsed: null,
      totalTransitionsCount: null,
      totalBurnTransitionsCount: null,
      totalFreezeTransitionsCount: null,
    })
    expect(nulls.totalGasUsed).toBeNull()
    expect(nulls.totalBurnTransitionsCount).toBeNull()
    const missing = PeTokenSchema.parse(BASE)
    expect(missing.totalGasUsed).toBeUndefined()
    expect(missing.totalFreezeTransitionsCount).toBeUndefined()
  })

  it('refuses a negative or fractional gas', () => {
    expect(PeTokenSchema.safeParse({ ...BASE, totalGasUsed: -1 }).success).toBe(false)
    expect(PeTokenSchema.safeParse({ ...BASE, totalGasUsed: 1.5 }).success).toBe(false)
  })
})
