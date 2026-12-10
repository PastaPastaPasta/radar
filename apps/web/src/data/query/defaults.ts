import type { QueryClientConfig } from '@tanstack/react-query'
import { isSourceError } from '../errors'
import { withDataClass } from './persister'

const MAX_RETRIES = 2
const MAX_RATE_LIMIT_RETRIES = 3
const MIN_RETRY_DELAY_MS = 1_000
const MAX_RETRY_DELAY_MS = 120_000
const RATE_LIMIT_BASE_DELAY_MS = 2_000

/** Kinds worth retrying: transient transport faults and rate limits (§2.3). */
export function retryable(error: unknown): boolean {
  if (!isSourceError(error)) return false
  switch (error.kind) {
    case 'timeout':
      // A reply that was still arriving when the deadline fell will not arrive faster the next time.
      return !error.bytesFlowing
    case 'network':
    case 'rate-limited':
      return true
    case 'http':
      return error.status === undefined || error.status >= 500
    default:
      return false
  }
}

export function retryDelay(attempt: number, error: unknown): number {
  if (isSourceError(error) && error.retryAfterMs !== undefined) {
    return Math.min(MAX_RETRY_DELAY_MS, Math.max(MIN_RETRY_DELAY_MS, error.retryAfterMs))
  }
  const base =
    isSourceError(error) && error.kind === 'rate-limited' ? RATE_LIMIT_BASE_DELAY_MS : 1000
  return base * 2 ** attempt
}

export const queryDefaults: NonNullable<QueryClientConfig['defaultOptions']> = {
  queries: {
    retry: (failureCount, error) => {
      const max =
        isSourceError(error) && error.kind === 'rate-limited' ? MAX_RATE_LIMIT_RETRIES : MAX_RETRIES
      return failureCount < max && retryable(error)
    },
    retryDelay,
    refetchOnWindowFocus: false,
    refetchIntervalInBackground: false,
    gcTime: 10 * 60 * 1000,
    persister: withDataClass(),
  },
}

export function createQueryClientConfig(): QueryClientConfig {
  return { defaultOptions: queryDefaults }
}
