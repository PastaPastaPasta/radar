/**
 * The quantum-safe collateral views are hidden until asked for: `?quantum=1` on any page turns them on and this browser
 * remembers it; `?quantum=0` turns them off again. (`/masternodes` also reads `quantum` as a filter, which ignores `1`
 * and `0`.)
 */
export const QUANTUM_PREVIEW_KEY = 'radar.quantum'

export function quantumPreview(): boolean {
  const link =
    typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('quantum')
  try {
    const store = globalThis.localStorage
    if (link === '1') store?.setItem(QUANTUM_PREVIEW_KEY, '1')
    else if (link === '0') store?.removeItem(QUANTUM_PREVIEW_KEY)
    return link === '1' || (link !== '0' && store?.getItem(QUANTUM_PREVIEW_KEY) === '1')
  } catch {
    return link === '1'
  }
}
