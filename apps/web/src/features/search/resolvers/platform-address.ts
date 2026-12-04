import { t } from '@lingui/core/macro'
import { platformAddressFromBase58 } from '@/lib/address'
import type { Resolver } from '../types'
import { localStamp } from './helpers'

/** A bech32m Platform address, or the Platform address a Core address also names (ranked below the Core one). */
export const platformAddress: Resolver = {
  id: 'local-platform-address',
  accepts: ['platform-address', 'core-address'],
  cost: 'local',
  resolve(c) {
    const fromCore = c.classes.includes('core-address')
    const addr = fromCore ? platformAddressFromBase58(c.normalized) : c.normalized
    if (!addr) return Promise.resolve([])
    return Promise.resolve([
      {
        kind: 'platform-address',
        id: addr,
        title: addr,
        subtitle: t`Platform address`,
        href: { to: '/platform-address/$addr', params: { addr } },
        stamp: localStamp(),
        rank: fromCore ? 90 : 100,
      },
    ])
  },
}
