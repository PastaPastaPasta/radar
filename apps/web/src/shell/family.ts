import type { NetworkId } from '@/lib/network'

interface FamilyApi {
  href?(product: string, path?: string, opts?: { network?: string | null }): string
  network?: { withNetwork?(url: string, network: string): string }
}

const api = (): FamilyApi | undefined => (window as unknown as { dashhq?: FamilyApi }).dashhq

export interface FamilyDoor {
  key: string
  /** The product's own name; it is not translated. */
  name: string
  fallback: string
  /** Where the family's own menu lands for this tool, when that is not its front page on the reader's network. */
  path?: string
  network?: NetworkId
}

/** The dashhq tools the menu leads to, in the family's order and with the family's targets. */
export const FAMILY_DOORS: FamilyDoor[] = [
  { key: 'radar', name: 'Radar', fallback: 'https://radar.dashhq.org' },
  { key: 'gov', name: 'Governance', fallback: 'https://gov.dashhq.org' },
  { key: 'explorer', name: 'Explorer', fallback: 'https://explorer.dashhq.org' },
  {
    key: 'bridge',
    name: 'Bridge',
    fallback: 'https://bridge.thepasta.org',
    path: '/?mode=create&journey=start',
    network: 'testnet',
  },
  { key: 'arch', name: 'Architecture', fallback: 'https://arch.dashhq.org' },
  { key: 'dapi', name: 'DAPI console', fallback: 'https://dapi.dashhq.org' },
  {
    key: 'faucet',
    name: 'Faucet',
    fallback: 'https://faucet.dashhq.org',
    path: '/?journey=start',
    network: 'testnet',
  },
]

export const FAMILY_HOME = 'https://dashhq.org'

/** A dashhq tool's page, on the reader's network where that tool has networks. */
export function familyHref(door: FamilyDoor, net: NetworkId): string {
  try {
    return api()?.href?.(door.key, door.path, { network: door.network ?? net }) ?? door.fallback
  } catch {
    return door.fallback
  }
}

/** The directory of every Dash project, on dashhq.org. */
export function directoryHref(): string {
  try {
    return api()?.href?.('home', '/directory/') ?? `${FAMILY_HOME}/directory/`
  } catch {
    return `${FAMILY_HOME}/directory/`
  }
}

/** The page the reader is on, on another network. */
export function networkHref(net: NetworkId): string {
  const viaShell = api()?.network?.withNetwork?.(location.href, net)
  if (viaShell) return viaShell
  const url = new URL(location.href)
  url.searchParams.delete('net')
  url.searchParams.set('network', net)
  return url.href
}
