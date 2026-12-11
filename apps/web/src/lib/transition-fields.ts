import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from './hex'

export type Json = Record<string, unknown>

export const isRecord = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
export const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined)
export const num = (v: unknown): number | undefined => (typeof v === 'number' ? v : undefined)

export function fromBase64(value: string): Uint8Array | undefined {
  try {
    return Uint8Array.from(atob(value), (c) => c.charCodeAt(0))
  } catch {
    return undefined
  }
}

export interface FundingRef {
  kind: 'instant' | 'chain'
  /** The Core transaction that locked the funds, when it can be read from the proof. */
  txid?: string
  vout?: number
  /** The chain-locked height a chain proof names. */
  coreHeight?: number
}

const HEX64 = /^[0-9a-f]{64}$/i

/** What an asset-lock proof says about the Core transaction behind it. */
export function fundingOf(proof: unknown): FundingRef | undefined {
  if (!isRecord(proof)) return undefined
  const type = str(proof.$type)
  if (type === 'chain') {
    const [txid, vout, extra] = (str(proof.outPoint) ?? '').split(':')
    if (extra !== undefined) return { kind: 'chain' }
    return {
      kind: 'chain',
      ...(txid && HEX64.test(txid) ? { txid: txid.toLowerCase() } : {}),
      ...(vout !== undefined && /^\d+$/.test(vout) ? { vout: Number(vout) } : {}),
      ...(num(proof.coreChainLockedHeight) !== undefined
        ? { coreHeight: num(proof.coreChainLockedHeight)! }
        : {}),
    }
  }
  if (type === 'instant') {
    const raw = str(proof.transaction)
    const bytes = raw ? fromBase64(raw) : undefined
    const txid = bytes ? bytesToHex(sha256(sha256(bytes)).reverse()) : undefined
    return {
      kind: 'instant',
      ...(txid ? { txid } : {}),
      ...(num(proof.outputIndex) !== undefined ? { vout: num(proof.outputIndex)! } : {}),
    }
  }
  return undefined
}
