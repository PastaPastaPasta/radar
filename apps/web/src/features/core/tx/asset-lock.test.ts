import { describe, expect, it } from 'vitest'
import type { PeTransaction } from '@/data/pe/schemas'
import { fundingCandidates, matchFunding } from './asset-lock'

const txid = '9126cc3bf9dcebe769709921ae1589792417dda1cf7536cbacac211c1a979e6c'
const row: PeTransaction = {
  hash: 'e229f0a5e4882340d9419331c470134fe7586d434d7fad9de644b1ab4e27b085',
  type: 'SHIELD_FROM_ASSET_LOCK',
  timestamp: Date.parse('2026-12-11T21:49:24.043Z'),
  status: 'SUCCESS',
  blockHeight: 491971,
  gasUsed: 164140000,
  data: 'EgEAxgEBnMCLEmyPTHg96XCPtVwbAtRW851wSgCHJf3jxTrDbjYBAAAAbJ6XGhwhrKzLNnXPod0XJHmJFa4hmXBp5+vc+TvMJpE5ELzN',
}
const decoded = {
  hash: row.hash,
  actionType: 'ShieldFromAssetLock',
  typeNumber: 18,
  userFeeIncrease: 0,
  body: {
    assetLockProof: {
      $type: 'instant',
      outputIndex: 0,
      transaction:
        'AwAIAAGcwIsSbI9MeD3pcI+1XBsC1FbznXBKAIcl/ePFOsNuNgEAAABqRzBEAiB5oqOj6HvrCrDAx9PX3DLdOY7lvuhgD2Wj8kicxsYIqwIgVBs/+u4gcbeilo7oPjH8QcikpXvOSMIp0oRHBbX+6DcBIQIKpu0IxnO8dZF4Wu9ChrMMpC1W0Flq2hGlJU1wQqa0cf////8BqlZiAgAAAAACagAAAAAAJAEBqlZiAgAAAAAZdqkUZR/miy2hHYKXSlzc5NO84YeMc26IrA==',
    },
    valueBalance: 39835006000,
  },
}

describe('Core asset lock destinations', () => {
  it('shortlists the InstantSend lock by wire id, not amount or time', () => {
    expect(
      fundingCandidates(
        [
          row,
          { ...row, status: 'FAIL' },
          { ...row, data: '!' },
          { ...row, data: null },
          { ...row, data: btoa(txid) },
        ],
        txid,
      ),
    ).toEqual([row])
    expect(matchFunding(row, decoded, txid, 1)).toEqual({
      type: 'shield-from-asset-lock',
      hash: row.hash,
      index: 0,
      height: 491971,
      amount: 39835006000n,
      fee: 164140000n,
    })
  })

  it('rejects a failed, unrelated or malformed transition even with a matching byte sequence', () => {
    expect(matchFunding({ ...row, status: 'FAIL' }, decoded, txid, 1)).toBeUndefined()
    expect(matchFunding(row, { ...decoded, hash: txid }, txid, 1)).toBeUndefined()
    expect(matchFunding(row, { ...decoded, typeNumber: 1 }, txid, 1)).toBeUndefined()
    expect(matchFunding(row, decoded, row.hash, 1)).toBeUndefined()
    for (const outPoint of [txid, `${txid}:1`, `${txid}:0:1`, `${txid}:-1`, `${row.hash}:0`]) {
      const body = { assetLockProof: { $type: 'chain', outPoint } }
      expect(matchFunding(row, { ...decoded, body }, txid, 1)).toBeUndefined()
    }
  })

  it('uses the decoded funding type and the individual credit output for a top-up', () => {
    const body = { assetLockProof: { $type: 'chain', outPoint: `${txid}:1` } }
    const topUp = { ...decoded, typeNumber: 3, actionType: 'IdentityTopUp', body }
    expect(matchFunding({ ...row, type: 'IDENTITY_TOP_UP' }, topUp, txid, 2)).toMatchObject({
      index: 1,
      type: 'identity-top-up',
    })
  })
})
