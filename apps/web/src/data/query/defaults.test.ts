import { describe, expect, it } from 'vitest'
import { SourceError, type SourceErrorKind } from '../errors'
import { queryDefaults, retryDelay, retryable } from './defaults'

const err = (
  kind: SourceErrorKind,
  extra: { status?: number; retryAfterMs?: number; slow?: boolean } = {},
) => new SourceError({ source: 'pe', kind, message: kind, ...extra })

/** The middle of the spread, so a wait is its plain figure. */
const even = () => 0.5

describe('retry policy', () => {
  it.each([
    ['network', true],
    ['timeout', true],
    ['rate-limited', true],
    ['invalid-response', false],
    ['proof-failed', false],
    ['unavailable', false],
    ['aborted', false],
  ] as const)('%s → %s', (kind, expected) => {
    expect(retryable(err(kind))).toBe(expected)
  })

  it('retries http 5xx but not 4xx', () => {
    expect(retryable(err('http', { status: 503 }))).toBe(true)
    expect(retryable(err('http', { status: 500 }))).toBe(true)
    expect(retryable(err('http', { status: 400 }))).toBe(false)
    expect(retryable(err('http', { status: 404 }))).toBe(false)
  })

  it('does not retry unknown errors', () => {
    expect(retryable(new Error('boom'))).toBe(false)
  })

  it('backs off 1 s, 2 s, 4 s after a quick failure and honours Retry-After', () => {
    expect(retryDelay(0, err('network'), even)).toBe(1000)
    expect(retryDelay(1, err('network'), even)).toBe(2000)
    expect(retryDelay(2, err('http', { status: 500 }), even)).toBe(4000)
    expect(retryDelay(0, err('rate-limited', { retryAfterMs: 7000 }))).toBe(7000)
    expect(retryDelay(0, err('rate-limited', { retryAfterMs: 200 }))).toBe(1000)
    expect(retryDelay(0, err('rate-limited', { retryAfterMs: 900_000 }))).toBe(120_000)
  })

  it('waits 4 s, then 8 s, before asking a source under load again', () => {
    expect(retryDelay(0, err('timeout'), even)).toBe(4000)
    expect(retryDelay(1, err('timeout'), even)).toBe(8000)
    expect(retryDelay(0, err('rate-limited'), even)).toBe(4000)
    // The edge gave the source 9 s and answered `upstream_unavailable`: a network error that took its time.
    expect(retryDelay(0, err('network', { slow: true }), even)).toBe(4000)
    expect(retryDelay(1, err('http', { status: 502, slow: true }), even)).toBe(8000)
  })

  it('spreads each wait by a quarter either way, so reads that failed together come back apart', () => {
    expect(retryDelay(0, err('network'), () => 0)).toBe(750)
    expect(retryDelay(0, err('network'), () => 0.999)).toBeLessThanOrEqual(1250)
    expect(retryDelay(1, err('timeout'), () => 0)).toBe(6000)
    expect(retryDelay(1, err('timeout'), () => 1)).toBe(10_000)
    const waits = new Set(Array.from({ length: 20 }, () => retryDelay(0, err('timeout'))))
    expect(waits.size).toBeGreaterThan(1)
    for (const ms of waits) {
      expect(ms).toBeGreaterThanOrEqual(3000)
      expect(ms).toBeLessThanOrEqual(5000)
    }
  })

  it('gives the query client the same waits', () => {
    const delay = queryDefaults.queries?.retryDelay as (n: number, e: unknown) => number
    expect(delay(0, err('timeout'))).toBeGreaterThanOrEqual(3000)
    expect(delay(0, err('network'))).toBeLessThanOrEqual(1250)
  })

  it('stops after two retries (three for rate limits)', () => {
    const retry = queryDefaults.queries?.retry as (n: number, e: unknown) => boolean
    expect(retry(0, err('network'))).toBe(true)
    expect(retry(1, err('network'))).toBe(true)
    expect(retry(2, err('network'))).toBe(false)
    expect(retry(2, err('rate-limited'))).toBe(true)
    expect(retry(3, err('rate-limited'))).toBe(false)
  })

  it('turns focus refetching off globally and never polls hidden tabs', () => {
    expect(queryDefaults.queries?.refetchOnWindowFocus).toBe(false)
    expect(queryDefaults.queries?.refetchIntervalInBackground).toBe(false)
  })
})
