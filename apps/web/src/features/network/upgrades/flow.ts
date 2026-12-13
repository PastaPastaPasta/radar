import { t } from '@lingui/core/macro'
import type { RadarActivation, RadarPlatform } from '@/data/radar/schemas'
import type { Journal } from '@/data/radar/upgrades'
import { formatInt } from '@/lib/format'
import { blockMs, milestones, v24Of } from '../v24/v24-math'

export type Chain = 'core' | 'platform'
export interface Event {
  id: string
  chain: Chain
  label: string
  note?: string
  done: boolean
  height?: number
  time?: number
  tx?: string
  link?: string
  gated?: boolean
  observed?: boolean
  order?: number
  topic?: 'mn' | 'keys'
}

export function status(core?: RadarActivation, platform?: RadarPlatform) {
  const d = core && v24Of(core)
  const active = d?.state === 'active'
  const locked = d?.state === 'locked_in'
  const failed = d?.state === 'failed' || d?.outlook.phase === 'timed_out'
  const activation =
    d &&
    milestones(d, d.outlook).find((m) =>
      ['activation', 'active', 'earliest-activation'].includes(m.id),
    )?.block
  const upgrade = platform?.upgrade
  const pvActive = !!platform && platform.now.protocol_version >= 15
  const pvLocked = !pvActive && upgrade?.next_epoch === 15 && upgrade.phase === 'locked_in'
  const votes = upgrade?.versions.find(([v]) => v === 15)?.[1] ?? 0
  const epochs = platform ? [...platform.epochs, platform.now] : []
  const first = epochs.find(
    (e, i) => e.protocol_version === 15 && epochs[i - 1]?.protocol_version === 14,
  )
  return { d, active, locked, failed, activation, upgrade, pvLocked, pvActive, votes, first }
}

export function flow(core?: RadarActivation, platform?: RadarPlatform, journal?: Journal): Event[] {
  const { d, active, locked, activation, upgrade, pvActive, pvLocked, first, votes } = status(
    core,
    platform,
  )
  const list: Event[] = []
  const windows = d?.windows ?? []
  const vote = windows.find((w) => w.state === 'started')
  const win = windows.find(
    (w) => w.state === 'started' && w.threshold != null && w.count >= w.threshold,
  )
  const lock = windows.find((w) => w.state === 'locked_in')?.start
  const signal = d?.ehf
  const ps = journal?.platform
  const start = first?.first_height ?? ps?.start
  const epoch =
    first?.epoch ?? ps?.epoch ?? (pvLocked && platform ? platform.now.epoch + 1 : undefined)
  const pvTime =
    first?.start ?? ps?.hits.pvBlock?.time ?? (pvLocked ? platform?.now.ends : undefined)
  const voteOrder = pvTime ? pvTime - 1 : undefined
  const add = (chain: Chain, id: string, label: string, done: boolean, more: Partial<Event> = {}) =>
    list.push({ chain, id, label, done, ...more })
  const ratio = (a: number, b: number) => formatInt(a) + ' / ' + formatInt(b)
  add('core', 'ehf', t`Masternode signal`, !!signal?.height, {
    height: signal?.height ?? undefined,
    time: blockMs(signal?.block),
    note: 'EHF · bit 13',
    topic: 'mn',
    link: '/v24',
  })
  add('core', 'window', t`Miner signalling`, !!vote, {
    height: vote?.start.height,
    time: blockMs(vote?.start),
    link: '/v24',
  })
  const missed = windows.findLast(
    (w) =>
      w.state === 'started' &&
      !w.end.estimated &&
      w.mined === d?.params.window &&
      w.threshold != null &&
      w.count < w.threshold,
  )
  if (missed?.threshold) {
    add('core', 'missed', t`Threshold missed`, true, {
      height: missed.end.height,
      time: blockMs(missed.end),
      note: ratio(missed.count, missed.threshold),
      link: '/v24',
    })
  }
  add('core', 'threshold', t`Lock-in threshold`, !!win || locked || active, {
    height: win?.end.estimated ? undefined : win?.end.height,
    time: win?.end.estimated ? undefined : blockMs(win?.end),
    note: win?.threshold ? ratio(win.count, win.threshold) : undefined,
    link: '/v24',
  })
  add('core', 'locked', t`Core v24 locked in`, locked || active, {
    height: lock?.height ?? (locked ? d?.since : undefined),
    time: blockMs(lock),
    link: '/v24',
  })
  add(
    'platform',
    'votes',
    t`PV15 vote threshold`,
    pvActive || pvLocked || !!(upgrade && upgrade.required > 0 && votes >= upgrade.required),
    {
      order: voteOrder,
      note: upgrade && !pvActive ? ratio(votes, upgrade.required) : undefined,
      link: '/protocol',
    },
  )
  add('platform', 'scheduled', t`PV15 locked in`, pvLocked || pvActive, {
    order: voteOrder,
    link: '/protocol',
  })
  add('core', 'activation', t`Core v24 activation`, active, {
    height: activation?.height,
    time: blockMs(activation),
    link: '/v24',
  })
  add('platform', 'activationPV', t`Platform PV15 activation`, pvActive, {
    height: start,
    time: pvTime,
    note: epoch ? t`Epoch ${formatInt(epoch)}` : undefined,
    link: '/protocol',
  })
  const boundary = (chain: Chain, offset: number, label: string) => {
    const h = chain === 'core' ? activation?.height : start
    const height = h == null ? undefined : h + offset
    const tip = chain === 'core' ? core?.tip.height : platform?.now.height
    const id = chain + offset
    const hit = journal?.[chain]?.hits[id]
    const recorded = hit && hit.height === height ? hit : undefined
    const done =
      !!recorded || !!(height && tip && tip >= height && (chain === 'core' ? active : pvActive))
    const when = chain === 'core' ? blockMs(activation) : pvTime
    const pace = chain === 'core' ? core?.block_seconds : platform?.schedule.block_secs
    const estimate = when && pace ? when + offset * pace * 1000 : undefined
    const time = done ? recorded?.time : estimate
    add(chain, id, label, done, { height, time, order: time ?? estimate })
  }
  const firstAfter = t`First block after activation`
  for (const chain of ['core', 'platform'] as const) {
    boundary(chain, 1, firstAfter)
    boundary(chain, 6, t`Six blocks after activation`)
    boundary(chain, 100, t`100 blocks after activation`)
  }
  boundary('core', 576, t`First full withdrawal window`)
  if (core && activation) {
    const cycle = core.network === 'mainnet' ? 16616 : 24
    boundary('core', cycle - (activation.height % cycle), t`First superblock height`)
  }
  const next =
    epoch != null
      ? (platform?.epochs.find((e) => e.epoch === epoch + 1) ??
        (platform?.now.epoch === epoch + 1 ? platform.now : undefined))
      : undefined
  add(
    'platform',
    'next',
    t`First full epoch completed`,
    !!(pvActive && epoch && platform && platform.now.epoch > epoch),
    { height: next?.first_height, time: next?.start, link: '/epochs' },
  )
  const observe =
    (chain: Chain, topic?: Event['topic']) =>
    (id: string, label: string, note?: string, gated = false) => {
      const hit = journal?.[chain]?.hits[id]
      add(chain, id, label, !!hit, { ...hit, note, gated: gated && !hit, observed: true, topic })
    }
  const onCore = observe('core')
  const onPlatform = observe('platform')
  const masternode = observe('core', 'mn')
  const key = observe('platform', 'keys')
  onCore('coinbase', t`First v4 coinbase`, 'CbTx · merkleRootAssetUnlocks')
  onPlatform('pvBlock', t`First PV15 header`, 'Tenderdash 2 · GroveDB 5 · DPNS 3 · DashPay 3')
  onCore('chainlock', t`First ChainLock covering v24`)
  onPlatform('advance', t`Core height advances on Platform`)
  onPlatform('bridge', t`PV15 advances into v24`, 'Core → Platform · ChainLock')
  onPlatform('rotation', t`Validator quorum changes`)
  onPlatform('success', t`First successful transition`)
  onPlatform(
    'failedTx',
    t`First failed transition`,
    t`A rejected transaction alone does not indicate a network failure.`,
  )
  const quorum = t`Quorum commitment`
  for (const [id, name] of [
    ['platformQuorum', 'Platform'],
    ['clQuorum', 'ChainLock'],
    ['isQuorum', 'InstantSend'],
    ['ehfQuorum', 'EHF'],
  ] as const)
    onCore(id, quorum + ' · ' + name)
  masternode('registration', t`First masternode registration`, 'ProRegTx · BLS')
  masternode('registrationV3', 'ProRegTx v3')
  masternode('shared', t`First shared masternode`, 'ProRegTx v3 · ≥ 2 ' + t`Collateral shares`)
  masternode('split', t`Multiple owner payouts`, 'DIP-26')
  masternode('service', t`Extended addresses`, 'ProUpServTx v3')
  masternode('evoService', 'EvoNode · ProUpServTx v3', 'Platform P2P + HTTPS')
  masternode('registrar', 'ProUpRegTx v3')
  masternode('revoke', 'ProUpRevTx v3')
  masternode('shareUpdate', t`Share payout updated`, 'ProUpShareTx')
  masternode('sharedReg', t`Shared registrar updated`, 'ProUpSharedRegTx')
  masternode('dissolve', t`Shared masternode dissolved`, 'ProDisTx')
  onCore('mix', t`Possible CoinJoin conversion`, '10 ⇄ 1')
  onCore('lockV2', 'Asset Lock v2', 'Core → Platform · DIP-18')
  onCore('unlock', 'Asset Unlock', 'Platform → Core')
  onPlatform('withdrawal', t`Withdrawal`, 'Platform → Core')
  onCore('unlockV2', 'Asset Unlock v2', t`Stable transaction ID`)
  onCore('unlockRoot', 'CbTx v4 · merkleRootAssetUnlocks ≠ 0')
  onPlatform('fund', 'AddressFundingFromAssetLock')
  onPlatform('identity', t`Identity created`)
  onPlatform('identityUpdate', 'IdentityUpdate')
  onPlatform('addressIdentity', 'IdentityCreateFromAddresses')
  onPlatform('poolIdentity', 'IdentityCreateFromShieldedPool')
  onPlatform('topUp', 'IdentityTopUp')
  onPlatform('addressTransfer', 'AddressFundsTransfer')
  key('possession', t`New key with proof of possession`, 'IdentityUpdate')
  key('budget', t`Key with a spending limit`)
  key('expiry', t`Key with an expiry`)
  key('bound', t`Contract-bound key`)
  key('limits', 'IdentityKeyLimitsUpdate')
  const keyTypes = [
    'ECDSA secp256k1',
    'BLS12-381',
    'ECDSA HASH160',
    'BIP13 Script Hash',
    'EdDSA 25519 HASH160',
    'ML-DSA-65',
    'ML-KEM-768',
    'ML-KEM-1024',
    'SLH-DSA-SHA2-128s',
    'ML-DSA-65 HASH256',
    'ECDSA P-384',
    'ML-DSA-65 + ECDSA P-384',
    'ML-DSA-44',
    'ML-KEM-768 + ECDH P-384',
  ]
  keyTypes.forEach((name, i) =>
    key(
      'key' + i,
      t`First ${name} key`,
      i > 4 ? 'PV16+' : undefined,
      i > 4 && (platform?.now.protocol_version ?? 0) < 16,
    ),
  )
  onPlatform('contract', 'DataContractCreate', t`Compiled schemas`)
  onPlatform('update', 'DataContractUpdate')
  onPlatform('multi', t`Multi-action batch`)
  onPlatform('document', 'DocumentCreate')
  onPlatform('replace', 'DocumentReplace')
  onPlatform('delete', 'DocumentDelete')
  onPlatform('transfer', 'DocumentTransfer')
  onPlatform('erase', t`Document history erased`, 'DocumentErase')
  onPlatform('preorder', 'DPNS v3 · preorder')
  onPlatform('domain', 'DPNS v3 · domain')
  onPlatform('release', 'DPNS v3 · domain delete')
  onPlatform('tombstone', 'DPNS v3 · tombstone')
  onPlatform('contact', 'DashPay v3 · contactRequest')
  onPlatform('privateContact', 'DashPay v3 · privateContactRequest')
  onPlatform('private', t`Private document`, 'PrivateDocumentCreateFromShieldedPool')
  onPlatform('proposal', t`Decision proposal`)
  onPlatform('yesNo', t`Yes/no vote`)
  onPlatform('vote', t`Contested resource vote`)
  onPlatform('token', t`Token action`)
  onPlatform('tokenConfig', 'TokenConfigUpdate')
  onPlatform('tokenPool', t`Shielded token action`)
  onPlatform('poolFee', t`Token fee from the shielded pool`)
  onPlatform('moderation', 'ContractUserModeration')
  onPlatform('claim', 'ContractFeeClaim')
  onPlatform('identityWithdrawal', 'IdentityCreditWithdrawal')
  onPlatform('addressWithdrawal', 'AddressCreditWithdrawal')
  onPlatform('poolWithdrawal', 'ShieldedWithdrawal')
  onPlatform('shield', 'Shield')
  onPlatform('poolTransfer', 'ShieldedTransfer')
  onPlatform('unshield', 'Unshield')
  onPlatform('poolLock', 'ShieldFromAssetLock')
  onPlatform('identityShield', 'ShieldFromIdentity')
  const evo = core?.deployments.find((x) => x.name === 'evo_shares')
  add('core', 'evo', 'EvoNode · evo_shares', evo?.state === 'active', {
    topic: 'mn',
    gated: !evo?.ehf.height && evo?.state !== 'active',
    note: t`Separate activation`,
  })
  masternode('sharedEvo', t`First shared EvoNode`, 'evo_shares', evo?.state !== 'active')
  return list.sort(
    (a, b) =>
      Number(b.done) - Number(a.done) ||
      Number(!!a.gated) - Number(!!b.gated) ||
      (a.order ?? a.time ?? Infinity) - (b.order ?? b.time ?? Infinity),
  )
}
