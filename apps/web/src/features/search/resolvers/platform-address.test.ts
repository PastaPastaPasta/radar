import { describe, expect, it } from 'vitest'
import { classify } from '../classify'
import { planResolvers } from '../useSearch'
import { platformAddress } from './platform-address'

const ctx = { net: 'mainnet' as const, signal: new AbortController().signal }

describe('local Platform address resolver', () => {
  it('offers the Platform address of a base58 address, below the Core address', async () => {
    const c = classify('XvP3ZYcorGBtUbZfV2hriaWApRKRnTxfrc', 'mainnet')
    expect(planResolvers(c, 'mainnet', 'palette').map((r) => r.id)).toEqual(
      expect.arrayContaining(['local-core-address', 'local-platform-address']),
    )
    const [hit] = await platformAddress.resolve(c, ctx)
    expect(hit).toMatchObject({
      kind: 'platform-address',
      id: 'dash1krvqf5wrjr4cyj9agx589gg9a9aq3cqqpcppmpg6',
      href: {
        to: '/platform-address/$addr',
        params: { addr: 'dash1krvqf5wrjr4cyj9agx589gg9a9aq3cqqpcppmpg6' },
      },
    })
    expect(hit?.rank).toBeLessThan(100)
  })

  it('offers a testnet base58 address on testnet', async () => {
    const c = classify('yWnXoDeN22Ss813BaZa3Qv94pzyE7UGAyh', 'testnet')
    const [hit] = await platformAddress.resolve(c, { ...ctx, net: 'testnet' })
    expect(hit?.id).toBe('tdash1kpedp84przdl7cngvskgfc0znt32xj007u5exx0q')
  })

  it('sends a base58 address from the other network to the network hint alone', () => {
    const c = classify('yWnXoDeN22Ss813BaZa3Qv94pzyE7UGAyh', 'mainnet')
    expect(c.networkHint).toBe('testnet')
    expect(planResolvers(c, 'mainnet', 'palette')).toEqual([])
  })

  it('keeps a bech32m address an exact hit', async () => {
    const c = classify('dash1krvqf5wrjr4cyj9agx589gg9a9aq3cqqpcppmpg6', 'mainnet')
    const [hit] = await platformAddress.resolve(c, ctx)
    expect(hit).toMatchObject({ id: 'dash1krvqf5wrjr4cyj9agx589gg9a9aq3cqqpcppmpg6', rank: 100 })
  })
})
