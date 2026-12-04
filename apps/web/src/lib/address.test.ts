import { describe, expect, it } from 'vitest'
import { coreAddressNetwork, platformAddressFromBase58 } from './address'
import { base58CheckDecode, base58CheckEncode } from './base58'

describe('platformAddressFromBase58', () => {
  it.each([
    ['XvP3ZYcorGBtUbZfV2hriaWApRKRnTxfrc', 'dash1krvqf5wrjr4cyj9agx589gg9a9aq3cqqpcppmpg6'],
    ['Xk2janGSZx58dKxmhVjFRGG4wATMuEVU13', 'dash1kpn8c0q9rpz09k8cy6pgzyqhln7yy00cdue3kgjx'],
    ['yWnXoDeN22Ss813BaZa3Qv94pzyE7UGAyh', 'tdash1kpedp84przdl7cngvskgfc0znt32xj007u5exx0q'],
    ['yTdAgPuFgiByksqV1Hhwgxbw3EdJRKQBwb', 'tdash1kpgz9hk6tkn5zj3653s8qkjmk9439qkf0gt229dv'],
  ])('reads the P2PKH address %s as Platform Explorer does', (base58, bech32m) => {
    expect(platformAddressFromBase58(base58)).toBe(bech32m)
  })

  it.each([
    ['7Yc5dUSKqZyq4a9d1QuSJGa9h4vLaAX4Nc', 'dash1sppl5xpu70aka8nacc4kj2htflydspzkxch4cad6'],
    ['8kctaoLBy7NTWsZt5fuPkePWaahAksM5of', 'tdash1sppl5xpu70aka8nacc4kj2htflydspzkxc8jtru5'],
  ])('reads the P2SH address %s with the 0x80 type byte', (base58, bech32m) => {
    expect(platformAddressFromBase58(base58)).toBe(bech32m)
  })

  it('keeps the network the version byte names, whatever network is open', () => {
    expect(platformAddressFromBase58('yWnXoDeN22Ss813BaZa3Qv94pzyE7UGAyh')).toMatch(/^tdash1/)
    expect(coreAddressNetwork('yWnXoDeN22Ss813BaZa3Qv94pzyE7UGAyh')).toBe('testnet')
    expect(platformAddressFromBase58('XvP3ZYcorGBtUbZfV2hriaWApRKRnTxfrc')).toMatch(/^dash1/)
    expect(coreAddressNetwork('XvP3ZYcorGBtUbZfV2hriaWApRKRnTxfrc')).toBe('mainnet')
  })

  it('rejects a bad checksum', () => {
    expect(platformAddressFromBase58('XvP3ZYcorGBtUbZfV2hriaWApRKRnTxfrd')).toBeNull()
    expect(platformAddressFromBase58('XhwQo3wUYRVfL3BGqyqfjL4PYrZpZTNhUX')).toBeNull()
  })

  it('rejects a version byte that is not a Dash address', () => {
    const hash = base58CheckDecode('XvP3ZYcorGBtUbZfV2hriaWApRKRnTxfrc')?.payload
    if (!hash) throw new Error('vector')
    for (const version of [0x00, 0x05, 0x6f, 0xcc, 0xef]) {
      expect(platformAddressFromBase58(base58CheckEncode(version, hash))).toBeNull()
    }
  })

  it('rejects a payload that is not a 20-byte hash', () => {
    expect(platformAddressFromBase58(base58CheckEncode(0x4c, new Uint8Array(32)))).toBeNull()
    expect(platformAddressFromBase58(base58CheckEncode(0x4c, new Uint8Array(19)))).toBeNull()
  })

  it('rejects the bech32m form and other text', () => {
    expect(platformAddressFromBase58('dash1krvqf5wrjr4cyj9agx589gg9a9aq3cqqpcppmpg6')).toBeNull()
    expect(platformAddressFromBase58('XnotAnAddress')).toBeNull()
    expect(platformAddressFromBase58('')).toBeNull()
  })
})
