import { describe, expect, it } from 'vitest'
import { PeIdentitySchema } from './identities'

const ID = 'Ha8HVinKmgq8oDAFHnsbF7mPE3rtzf4rwYzxRSPDf1RN'
const HASH = '9D71E7A5B8DFF907AF77654BE5FFB8059A9CB8841072A702DA950BE5EEEF1A47'

describe('PeIdentitySchema totals', () => {
  it('reads the totals PE sends, as bigints, and the last withdrawal in lower case', () => {
    const out = PeIdentitySchema.parse({
      identifier: ID,
      totalGasSpent: 12467374939,
      averageGasSpent: '71242143',
      totalTopUpsAmount: 5076341000,
      totalWithdrawalsAmount: '2857221397949',
      lastWithdrawalHash: HASH,
    })
    expect(out).toMatchObject({
      totalGasSpent: 12467374939n,
      averageGasSpent: 71242143n,
      totalTopUpsAmount: 5076341000n,
      totalWithdrawalsAmount: 2857221397949n,
      lastWithdrawalHash: HASH.toLowerCase(),
    })
  })

  it('leaves out PE’s last withdrawal time, which is the identity’s latest revision time', () => {
    const out = PeIdentitySchema.parse({
      identifier: ID,
      lastWithdrawalTimestamp: '2026-11-30T10:00:00.000Z',
    })
    expect(out).not.toHaveProperty('lastWithdrawalTimestamp')
  })

  it('reads a missing or null total as null', () => {
    const out = PeIdentitySchema.parse({
      identifier: ID,
      totalGasSpent: null,
      lastWithdrawalHash: null,
    })
    expect(out).toMatchObject({
      totalGasSpent: null,
      averageGasSpent: null,
      totalTopUpsAmount: null,
      totalWithdrawalsAmount: null,
      lastWithdrawalHash: null,
    })
  })

  it('keeps the identity when a total is unreadable, dropping only that total', () => {
    const out = PeIdentitySchema.parse({
      identifier: ID,
      balance: '719071699',
      totalGasSpent: 1.5,
      totalTopUpsAmount: 'lots',
      lastWithdrawalHash: 'not-a-hash',
    })
    expect(out.balance).toBe(719071699n)
    expect(out).toMatchObject({
      totalGasSpent: null,
      averageGasSpent: null,
      totalTopUpsAmount: null,
      lastWithdrawalHash: null,
    })
  })

  it('keeps a total past 2^53 instead of calling it unindexed', () => {
    const out = PeIdentitySchema.parse({ identifier: ID, totalWithdrawalsAmount: 2 ** 60 })
    expect(out.totalWithdrawalsAmount).toBe(2n ** 60n)
  })

  it('keeps the identity when a key’s disabledAt is in a shape Radar doesn’t read', () => {
    const out = PeIdentitySchema.parse({
      identifier: ID,
      publicKeys: [
        {
          keyId: 0,
          keyType: 'ECDSA_SECP256K1',
          purpose: 'AUTHENTICATION',
          securityLevel: 'MASTER',
          disabledAt: '2026-01-01T00:00:00Z',
        },
      ],
    })
    expect(out.publicKeys[0]?.disabledAt).toBeUndefined()
  })

  it('reads a key’s disabledAt sent as a string, as PE now does', () => {
    const out = PeIdentitySchema.parse({
      identifier: ID,
      publicKeys: [
        {
          keyId: 4,
          keyType: 'ECDSA_HASH160',
          purpose: 'AUTHENTICATION',
          securityLevel: 'HIGH',
          disabledAt: '1795988280925',
        },
        {
          keyId: 5,
          keyType: 'ECDSA_SECP256K1',
          purpose: 'AUTHENTICATION',
          securityLevel: 'HIGH',
          disabledAt: null,
        },
      ],
    })
    expect(out.publicKeys.map((k) => k.disabledAt)).toEqual([1795988280925, null])
  })
})
