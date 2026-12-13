import type { DecodedBlock } from '../../../../packages/core-decode/dist/core_decode.js'
import { isDenominatedAmount } from '../../../../apps/web/src/lib/coinjoin'
import { systemContract } from '../../../../apps/web/src/lib/well-known'
import { base58Encode } from '../../../../apps/web/src/lib/base58'

export type Net = 'mainnet' | 'testnet'
export interface Hit {
  height: number
  time: number
  tx?: string
}

export interface Scan {
  start: number
  through: number
  hits: Record<string, Hit>
  epoch?: number
  quorum?: string
  locked?: number
  hash?: string
}

export function coreEvents(s: Scan, block: DecodedBlock, net: Net) {
  const cb = block.txs[0]?.payload
  if (
    cb?.kind !== 'cbTx' ||
    cb.height !== s.through + 1 ||
    cb.version < 4 ||
    (s.hash && block.prevBlockHash !== s.hash)
  )
    throw Error('Unexpected v24 block')
  const height = cb.height
  const time = block.time * 1000
  const hits = { ...s.hits }
  const offset = height - s.start
  const cycle = net === 'mainnet' ? 16616 : 24
  if ([1, 6, 100, 576, cycle - (s.start % cycle)].includes(offset))
    hits['core' + offset] = { height, time }
  for (const tx of block.txs) {
    const record = (id: string) => {
      hits[id] ??= { height, time, tx: tx.txid }
    }
    const p = tx.payload
    switch (p?.kind) {
      case 'cbTx':
        record('coinbase')
        if (
          p.bestClHeight != null &&
          p.bestClHeight >= s.start &&
          p.bestClSignature &&
          !/^0+$/.test(p.bestClSignature)
        )
          record('chainlock')
        if (p.merkleRootAssetUnlocks && !/^0+$/.test(p.merkleRootAssetUnlocks)) record('unlockRoot')
        break
      case 'qcTx': {
        if (!p.commitment.validMembersCount) break
        const type = p.commitment.llmqType
        if (type === (net === 'mainnet' ? 2 : 1)) record('clQuorum')
        if (type === (net === 'mainnet' ? 4 : 6)) record('platformQuorum')
        if (type === 5) record('isQuorum')
        if (type === (net === 'mainnet' ? 3 : 1)) record('ehfQuorum')
        break
      }
      case 'proRegTx':
        record('registration')
        if (p.version === 3) record('registrationV3')
        if (p.sharedCollateral && p.sharedCollateral.shares.length >= 2)
          record(p.masternodeType === 0 ? 'shared' : 'sharedEvo')
        if ((p.payouts?.length ?? 0) > 1) record('split')
        break
      case 'proUpServTx':
        if (p.version === 3) record(p.mnType === 1 ? 'evoService' : 'service')
        break
      case 'proUpRegTx':
        if (p.version === 3) record('registrar')
        if ((p.payouts?.length ?? 0) > 1) record('split')
        break
      case 'proUpRevTx':
        if (p.version === 3) record('revoke')
        break
      case 'proUpShareTx':
        record('shareUpdate')
        break
      case 'proUpSharedRegTx':
        record('sharedReg')
        break
      case 'proDissolveTx':
        record('dissolve')
        break
      case 'assetLockTx':
        if (p.version === 2) record('lockV2')
        break
      case 'assetUnlockTx':
        record('unlock')
        if (p.version === 2) record('unlockV2')
        break
      case 'raw':
        throw Error('Unreadable Core payload')
      default: {
        const delta = tx.inputs.length - tx.outputs.length
        if (
          delta &&
          delta % 9 === 0 &&
          tx.outputs.length >= 2 &&
          tx.inputs.length >= 2 &&
          tx.outputs.every((o) => o.scriptType === 'p2pkh' && isDenominatedAmount(BigInt(o.value)))
        )
          record('mix')
      }
    }
  }
  return { ...s, through: height, hash: block.hash, hits }
}

// Only read the prefix needed to identify an action, using DPP's big-endian bincode varints.
class Prefix {
  offset = 0
  constructor(readonly data: Uint8Array) {}
  take(n: number) {
    const pos = this.offset
    if (!Number.isSafeInteger(n) || pos + n > this.data.length) throw Error('Truncated transition')
    this.offset += n
    return this.data.subarray(pos, this.offset)
  }
  uint() {
    const tag = this.take(1)[0]!
    if (tag < 251) return tag
    if (tag > 253) throw Error('Unknown integer tag')
    return this.take(2 ** (tag - 250)).reduce((v, b) => 256 * v + b, 0)
  }
  text() {
    return new TextDecoder().decode(this.take(this.uint()))
  }
  contract() {
    return base58Encode(this.take(32))
  }
}

function keys(r: Prefix, record: (id: string) => void, update: boolean) {
  if (update) {
    r.take(32)
    r.uint()
    r.uint()
  }
  const count = r.uint()
  for (let i = 0; i < count; i++) {
    const version = r.uint()
    if (version > 1) throw Error('Unknown key layout')
    r.uint()
    const type = r.uint()
    r.uint()
    r.uint()
    if (r.uint()) {
      const bound = r.uint()
      if (bound > 2) throw Error('Unknown key scope')
      r.take(32)
      if (bound === 1) r.text()
      record('bound')
    }
    r.uint()
    r.take(r.uint())
    if (version === 1) {
      if (r.uint()) {
        r.uint()
        record('budget')
      }
      if (r.uint()) {
        r.uint()
        record('expiry')
      }
    }
    const signature = r.take(r.uint())
    if (update && signature.length && (type === 0 || type === 1)) record('possession')
    record('key' + type)
  }
}

function batch(r: Prefix, version: number, record: (id: string) => void) {
  r.take(32)
  const size = r.uint()
  if (!size) return
  if (size > 1) record('multi')
  // PE supplies the batch's leading action. Never infer a contract from arbitrary bytes.
  if (version === 1 && r.uint() === 1) {
    record('token')
    const action = r.uint()
    if (action === 8) record('tokenConfig')
    if (action >= 11) record('tokenPool')
    return
  }
  const action = r.uint()
  if (action === 7) record('erase')
  if (action === 1) record('replace')
  if (action === 3) record('transfer')
  if (action !== 0 && action !== 2) return
  record(action === 0 ? 'document' : 'delete')
  if (r.uint() !== 0 || r.uint() > 2) throw Error('Unknown document layout')
  r.take(32)
  r.uint()
  const name = r.text()
  const id = r.contract()
  if (id === systemContract('dpns').id) {
    if (name === 'domain') record(action === 0 ? 'domain' : 'release')
    if (name === 'preorder' && action === 0) record('preorder')
    if (name === 'tombstone' && action === 0) record('tombstone')
  }
  if (action !== 0) return
  if (id === systemContract('dashpay').id && name === 'contactRequest') record('contact')
  if (name === 'proposal' && id === '3iNyoNwjCTkb7XS3RHyWUtLx7pgC6AFAEQNNDHzxqngF')
    record('proposal')
}

export function transitionEvents(data: string, record: (id: string) => void) {
  const r = new Prefix(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)))
  const type = r.uint()
  const version = r.uint()
  record('success')
  switch (type) {
    case 0:
      record('contract')
      break
    case 1:
      record('update')
      break
    case 2:
      batch(r, version, record)
      break
    case 3:
    case 10:
    case 20:
    case 6:
      if (type === 6) record('identityUpdate')
      if (type === 20) record('poolIdentity')
      if (type === 10) record('addressIdentity')
      if (version !== 0) throw Error('Unknown identity layout')
      if (type !== 6) record('identity')
      keys(r, record, type === 6)
      break
    case 5:
    case 14:
    case 19:
      record('withdrawal')
      record(
        type === 5 ? 'identityWithdrawal' : type === 14 ? 'addressWithdrawal' : 'poolWithdrawal',
      )
      break
    case 4:
    case 11:
    case 22:
      record('topUp')
      break
    case 12:
      record('addressTransfer')
      break
    case 8:
      r.take(64)
      record(r.uint() === 1 ? 'yesNo' : 'vote')
      break
    case 13:
      record('fund')
      break
    case 15:
    case 16:
    case 17:
    case 18:
    case 21:
      record(['shield', 'poolTransfer', 'unshield', 'poolLock'][type - 15] ?? 'identityShield')
      break
    case 23:
      record('limits')
      break
    case 24:
      record('moderation')
      break
    case 25:
      record('claim')
      break
    case 26:
    case 27:
    case 28:
      record('poolFee')
      break
    case 29:
      record('private')
      if (r.contract() === systemContract('dashpay').id && r.text() === 'privateContactRequest')
        record('privateContact')
      break
  }
}

export interface Header {
  height: number
  hash: string
  timestamp: string
  appVersion: number
  l1LockedHeight: number
  quorumHash: string
}
export interface Transition {
  hash: string
  index: number
  data: string
  status: string
}

export function platformEvents(s: Scan, header: Header, txs: Transition[], coreStart: number) {
  const { height, appVersion, quorumHash, l1LockedHeight: locked } = header
  const time = Date.parse(header.timestamp)
  if (
    height !== s.through + 1 ||
    !Number.isFinite(time) ||
    !Number.isSafeInteger(locked) ||
    !Number.isSafeInteger(appVersion) ||
    (height === s.start ? appVersion !== 15 : appVersion < 15) ||
    !/^[0-9a-f]{64}$/i.test(quorumHash)
  )
    throw Error('Unexpected Platform header')
  const hits = { ...s.hits }
  const offset = height - s.start
  if ([1, 6, 100].includes(offset)) hits['platform' + offset] = { height, time }
  if (height === s.start) hits.pvBlock = { height, time }
  if (s.quorum && s.quorum !== quorumHash) hits.rotation ??= { height, time }
  if (s.locked !== undefined && locked > s.locked) {
    hits.advance ??= { height, time }
    if (locked >= coreStart) hits.bridge ??= { height, time }
  }
  for (const tx of txs) {
    const record = (id: string) => {
      hits[id] ??= { height, time, tx: tx.hash.toLowerCase() }
    }
    if (tx.status === 'FAIL') record('failedTx')
    else if (tx.status === 'SUCCESS') transitionEvents(tx.data, record)
    else throw Error('Unknown transition status')
  }
  return { ...s, through: height, hits, locked, quorum: quorumHash }
}
