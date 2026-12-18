import { describe, expect, it } from 'vitest'
import { merkleRootOf, meetsProofOfWork, targetOfBits, txidOfBytes } from './verify'
import { bytesToHex, hexToBytes } from '../hex'

const GENESIS_HASH = '00000ffd590b1485b3caadc19b22e6379c733355108f107a430458cdf3407ab6'
const GENESIS_MERKLE = 'e0028eb9648db56b1ac77cf090b99048a8007e2bb64b68f092c03c7f56a662c7'

describe('targetOfBits', () => {
  it('expands the compact form', () => {
    expect(targetOfBits(0x1e0ffff0)).toBe(0x0ffff0n << (8n * 27n))
    expect(targetOfBits(0x03123456)).toBe(0x123456n)
    expect(targetOfBits(0x01123456)).toBe(0x12n)
  })

  it('refuses a negative, zero or overflowing target', () => {
    expect(targetOfBits(0x04923456)).toBeUndefined()
    expect(targetOfBits(0x1e000000)).toBeUndefined()
    expect(targetOfBits(0x21010000)).toBeUndefined()
    expect(targetOfBits(0x00000001)).toBeUndefined()
  })
})

describe('meetsProofOfWork', () => {
  it('accepts the genesis hash at its own bits', () => {
    expect(meetsProofOfWork(GENESIS_HASH, 0x1e0ffff0, { limit: true })).toBe(true)
  })

  it('refuses a hash above the target', () => {
    expect(meetsProofOfWork('0'.repeat(5) + 'f'.repeat(59), 0x1d00ffff, { limit: true })).toBe(
      false,
    )
  })

  it('refuses a target easier than the network limit, unless the network sets its own', () => {
    const easy = '00ffff' + '0'.repeat(58)
    expect(meetsProofOfWork(easy, 0x207fffff, { limit: true })).toBe(false)
    expect(meetsProofOfWork(easy, 0x207fffff, { limit: false })).toBe(true)
  })
})

describe('merkleRootOf', () => {
  it('is the txid itself for one transaction', () => {
    expect(merkleRootOf([GENESIS_MERKLE]).root).toBe(GENESIS_MERKLE)
  })

  it('pairs and duplicates an odd leaf like Dash Core', () => {
    const a = 'aa'.repeat(32)
    const b = 'bb'.repeat(32)
    const c = 'cc'.repeat(32)
    const three = merkleRootOf([a, b, c])
    const four = merkleRootOf([a, b, c, c])
    expect(three.root).toBe(four.root)
    expect(three.mutated).toBe(false)
  })

  it('flags a list that repeats a pair to reach the same root', () => {
    const a = 'aa'.repeat(32)
    const b = 'bb'.repeat(32)
    const c = 'cc'.repeat(32)
    expect(merkleRootOf([a, b, c, c]).mutated).toBe(true)
  })
})

describe('txidOfBytes', () => {
  it('double-hashes and reverses', () => {
    expect(txidOfBytes(new Uint8Array(0))).toBe(
      '56944c5d3f98413ef45cf54545538103cc9f298e0575820ad3591376e2e0f65d',
    )
  })

  // Mainnet withdrawal 16715, mined in block 2589077.
  const unlock =
    '030009000001fcc0a51f000000001976a914abfd942375b1e26836ef3d655c91a92860837ace88ac0000000091024b41000000000000be00000094812700fe52842234966ab3e5f098fdda81c08164617976a84081011400000000000000b47c400fd8723946d5428aca975f35b6049ca11f82f787001d87983d8baa22ab4373e165a932ea2321d91679bd256bfc007bd9cd9c055068bd53f439949e5a258889852c11dd5de1cefed963bb67e0dbff4600bbecfee49b44036e6c722243f1'
  const payloadVersionAt = unlock.length / 2 - 145

  it('leaves the quorum signing info out of a version 2 asset unlock', () => {
    const bytes = hexToBytes(unlock)
    expect(txidOfBytes(bytes)).toBe(
      'a1d708a5dea0aabe6a5c711ecd00c144e9587562298a13501f85a4ad9bc3b215',
    )
    expect(bytesToHex(bytes)).toBe(unlock)
  })

  it('reads a version 2 asset unlock that is a view into a longer buffer', () => {
    const buffer = hexToBytes(`ff${unlock}ff`)
    expect(txidOfBytes(buffer.subarray(1, -1))).toBe(
      'a1d708a5dea0aabe6a5c711ecd00c144e9587562298a13501f85a4ad9bc3b215',
    )
    expect(bytesToHex(buffer)).toBe(`ff${unlock}ff`)
  })

  it('hashes all of a version 1 asset unlock', () => {
    const bytes = hexToBytes(unlock)
    bytes[payloadVersionAt] = 1
    expect(txidOfBytes(bytes)).toBe(
      '8a67d1178de8da199defdc06a81b8a42e846d918b12fd2cb6a7ab3d9a4892929',
    )
  })

  it('hashes all of a transaction that ends before its payload does', () => {
    const bytes = hexToBytes(unlock).slice(0, -1)
    expect(txidOfBytes(bytes)).toBe(
      '4ab95e56050830e00d0f6e7552a04f9cd3467db8a842c42765d0b56d84d1d67e',
    )
  })
})
