import { base58CheckDecode } from './base58'
import { encodePlatformAddress, type PlatformAddressParts } from './bech32'
import { isDevnet, type NetworkId } from './network'

const CORE_ADDRESS_VERSIONS: Record<number, Omit<PlatformAddressParts, 'hash'>> = {
  0x4c: { hrp: 'dash', type: 'p2pkh' },
  0x10: { hrp: 'dash', type: 'p2sh' },
  0x8c: { hrp: 'tdash', type: 'p2pkh' },
  0x13: { hrp: 'tdash', type: 'p2sh' },
}

function decodeCoreAddress(value: string): PlatformAddressParts | undefined {
  if (value.length < 26 || value.length > 35) return undefined
  const decoded = base58CheckDecode(value)
  if (decoded?.payload.length !== 20) return undefined
  const kind = CORE_ADDRESS_VERSIONS[decoded.version]
  return kind && { ...kind, hash: decoded.payload }
}

/** The network a Core address (P2PKH or P2SH) belongs to, or undefined when the value is not one. */
export function coreAddressNetwork(value: string): 'mainnet' | 'testnet' | undefined {
  const parts = decodeCoreAddress(value)
  if (!parts) return undefined
  return parts.hrp === 'dash' ? 'mainnet' : 'testnet'
}

/**
 * The bech32m form of a Platform address written in base58, which is the Core address of the same hash
 * (X or 7 on mainnet, y, 8 or 9 on testnet); null when the value is not one.
 */
export function platformAddressFromBase58(value: string): string | null {
  const parts = decodeCoreAddress(value)
  return parts ? encodePlatformAddress(parts) : null
}

/** The network to point to when a value found on `found` is read on `net`; undefined when `net` is right for it. */
export function networkHintFor(
  found: 'mainnet' | 'testnet',
  net: NetworkId,
): NetworkId | undefined {
  if (found === 'mainnet') return net === 'mainnet' ? undefined : 'mainnet'
  return net === 'testnet' || isDevnet(net) ? undefined : 'testnet'
}
