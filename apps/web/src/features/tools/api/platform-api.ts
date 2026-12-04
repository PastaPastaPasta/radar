import { msg } from '@lingui/core/macro'
import type { MessageDescriptor } from '@lingui/core'
import { endpoint } from '@/data/endpoints'
import { retryChunk } from '@/lib/chunk-recovery'
import type { NetworkId } from '@/lib/network'
import type * as Catalogue from './platform-endpoints'

export const PE_REPO = 'https://github.com/pshenmic/platform-explorer'
export const PE_ISSUES = `${PE_REPO}/issues`
/** The Platform Explorer commit the endpoint catalogue (`platform-endpoints.ts`) was checked against. */
export const PE_COMMIT = '77f0f2665497a72bc449eaffa1be0f6ecc0cb2b9'
export const PE_ROUTES = `${PE_REPO}/blob/${PE_COMMIT}/packages/api/src/routes.js`

const PE_DOCS: Readonly<Record<'mainnet' | 'testnet', string>> = {
  mainnet: 'https://pe.dashhq.org/api',
  testnet: 'https://testnet.pe.dashhq.org/api',
}

export const PE_NETWORKS = ['mainnet', 'testnet'] as const
export type PeNetwork = (typeof PE_NETWORKS)[number]

export const isPeNetwork = (net: NetworkId): net is PeNetwork =>
  (PE_NETWORKS as readonly string[]).includes(net)

/** Platform Explorer's API on `net`, or null where it has none (devnets). */
export const peApiBase = (net: NetworkId): string | null => endpoint(net, 'pe')

/** Platform Explorer's own API documentation for `net`, mainnet's on a devnet. */
export const peDocsUrl = (net: NetworkId): string => PE_DOCS[isPeNetwork(net) ? net : 'mainnet']

export type PlatformApiGroup =
  | 'status'
  | 'blocks'
  | 'transactions'
  | 'identities'
  | 'contracts'
  | 'documents'
  | 'tokens'
  | 'contested'
  | 'validators'
  | 'addresses'
  | 'shielded'
  | 'search'

export const PLATFORM_API_GROUPS: readonly { id: PlatformApiGroup; title: MessageDescriptor }[] = [
  { id: 'status', title: msg`Status and epochs` },
  { id: 'blocks', title: msg`Blocks` },
  { id: 'transactions', title: msg`Transactions` },
  { id: 'identities', title: msg`Identities` },
  { id: 'contracts', title: msg`Data contracts` },
  { id: 'documents', title: msg`Documents` },
  { id: 'tokens', title: msg`Tokens` },
  { id: 'contested', title: msg`Contested resources and votes` },
  { id: 'validators', title: msg`Validators and quorums` },
  { id: 'addresses', title: msg`Platform addresses` },
  { id: 'shielded', title: msg`Shielded pool` },
  { id: 'search', title: msg`Search` },
]

export type PlatformApiCatalogue = typeof Catalogue

let loaded: PlatformApiCatalogue | undefined
let pending: Promise<PlatformApiCatalogue> | undefined

/**
 * Loads the endpoint catalogue, a chunk of its own that only this page needs, retrying a failed fetch once. A load
 * that still fails is forgotten, so the next call tries again.
 */
export function loadPlatformApiCatalogue(): Promise<PlatformApiCatalogue> {
  pending ??= retryChunk(() => import('./platform-endpoints')).then(
    (m) => (loaded = m),
    (error: unknown) => {
      pending = undefined
      throw error
    },
  )
  return pending
}

/** The catalogue once it has loaded, else undefined. */
export const loadedPlatformApiCatalogue = (): PlatformApiCatalogue | undefined => loaded
