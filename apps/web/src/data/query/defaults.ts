import type { QueryClientConfig } from '@tanstack/react-query'
import { isSourceError } from '../errors'
import { withDataClass } from './persister'

const MAX_RETRIES = 2
const MAX_RATE_LIMIT_RETRIES = 3
const MIN_RETRY_DELAY_MS = 1_000
const LOADED_RETRY_DELAY_MS = 4_000
const MAX_RETRY_DELAY_MS = 120_000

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

/**
 * How long to wait before a retry: what the source asked for (Retry-After), else 1 s then 2 s, or 4 s then 8 s after
 * a failure that says the source is under load (a timeout, a rate limit, an error that took seconds to come), since a
 * quick retry adds to that load. A rate limit gets a third retry, 16 s on. Each wait is spread by a quarter either
 * way, so reads that failed together do not come back together.
 */
export function retryDelay(attempt: number, error: unknown, random = Math.random): number {
  const e = isSourceError(error) ? error : undefined
  if (e?.retryAfterMs !== undefined) {
    return Math.min(MAX_RETRY_DELAY_MS, Math.max(MIN_RETRY_DELAY_MS, e.retryAfterMs))
  }
  const loaded = e?.slow === true || e?.kind === 'timeout' || e?.kind === 'rate-limited'
  const base = loaded ? LOADED_RETRY_DELAY_MS : MIN_RETRY_DELAY_MS
  return Math.round(base * 2 ** attempt * (0.75 + random() * 0.5))
}

export const queryDefaults: NonNullable<QueryClientConfig['defaultOptions']> = {
  queries: {
    retry: (failureCount, error) => {
      const max =
        isSourceError(error) && error.kind === 'rate-limited' ? MAX_RATE_LIMIT_RETRIES : MAX_RETRIES
      return failureCount < max && retryable(error)
    },
    retryDelay: (attempt, error) => retryDelay(attempt, error),
    refetchOnWindowFocus: false,
    refetchIntervalInBackground: false,
    gcTime: 10 * 60 * 1000,
    persister: withDataClass(),
  },
}

export function createQueryClientConfig(): QueryClientConfig {
  return { defaultOptions: queryDefaults }
}
