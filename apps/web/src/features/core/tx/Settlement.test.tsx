import { screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { instantLockFields } from '@/data/core/lock-fields'
import type { DecodedTx } from '@/data/core/types'
import { I18nProvider, i18n } from '@/i18n'
import { NOW, renderInRouter, stamp } from '@/ui/test-utils'
import { Settlement } from './Settlement'

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(NOW)
})
afterEach(() => {
  vi.useRealTimers()
})

const SEEN = Date.UTC(2026, 10, 10, 9, 41, 12)
const MINED = Date.UTC(2026, 10, 10, 9, 42, 30)

function tx(over: Partial<DecodedTx> = {}): DecodedTx {
  return { txid: 'ab'.repeat(32), height: 100, time: MINED, ...over } as DecodedTx
}

async function renderSettlement(
  t: DecodedTx,
  firstSeen?: { at: number; stamp: ReturnType<typeof stamp> },
) {
  await renderInRouter(
    <I18nProvider i18n={i18n}>
      <Settlement tx={t} coinbase={false} firstSeen={firstSeen} />
    </I18nProvider>,
  )
  return document.querySelector<HTMLElement>('[data-step="seen"]')
}

describe('Settlement received time @HY-07', () => {
  it('shows an exact receipt time, also once the transaction is mined', async () => {
    const seen = await renderSettlement(tx(), { at: SEEN, stamp: stamp({ source: 'hyphen' }) })
    expect(seen).toHaveTextContent('Received')
    expect(seen).toHaveTextContent('first seen in the mempool')
    expect(seen).toHaveTextContent('09:41:12 UTC')
    expect(screen.queryByText(/aren’t kept once/)).toBeNull()
  })

  it('opens at the step a mined transaction has, with no empty Received step and one muted line', async () => {
    const seen = await renderSettlement(tx())
    expect(seen).toBeNull()
    expect(screen.queryByText('Received')).toBeNull()
    expect(screen.queryByText(/not recorded/)).toBeNull()
    expect(document.querySelector('[data-step]')).toHaveAttribute('data-step', 'instantsend')
    expect(
      screen.getByText('Mempool arrival times aren’t kept once a transaction is mined.'),
    ).toBeVisible()
  })

  it('says it is in the mempool while a transaction is pending with no sighting', async () => {
    const seen = await renderSettlement(tx({ height: undefined, time: undefined }))
    expect(seen).toHaveTextContent('Received')
    expect(seen).toHaveTextContent('in the mempool')
    expect(screen.queryByText(/aren’t kept once/)).toBeNull()
  })
})

describe('Settlement step states @HY-07', () => {
  const state = (name: string) =>
    document.querySelector(`[data-step="${name}"]`)?.getAttribute('data-state')

  it('marks an InstantSend step that never happened as skipped, not done', async () => {
    await renderSettlement(tx())
    expect(state('instantsend')).toBe('skipped')
    expect(state('mined')).toBe('done')
    expect(state('chainlocked')).toBe('pending')
    expect(screen.getByText('No InstantSend lock was seen')).toBeVisible()
  })

  it('marks a lock one node reports as a claim and a confirmed one as done', async () => {
    await renderSettlement(tx({ isInstantLocked: true, instantLockClaim: 'one-node' }))
    expect(state('instantsend')).toBe('claimed')
  })

  it('never marks a lock done on the strength of one source, whichever path read it', async () => {
    await renderSettlement(tx(instantLockFields(true)))
    expect(state('instantsend')).toBe('claimed')
    expect(
      screen.getByText('reported by one node; no second source has confirmed it'),
    ).toBeVisible()
  })

  it('marks a lock with no claim attached done', async () => {
    await renderSettlement(tx({ isInstantLocked: true }))
    expect(state('instantsend')).toBe('done')
    expect(state('chainlocked')).toBe('pending')
  })

  it('says plainly that a lock a second source confirmed is locked @IN-05', async () => {
    await renderSettlement(tx(instantLockFields(true, 'dapi', true)))
    expect(state('instantsend')).toBe('done')
    const step = document.querySelector('[data-step="instantsend"]')!
    expect(step).toHaveTextContent('InstantSend locked')
    expect(step).toHaveTextContent('masternodes locked its inputs; final from here')
    expect(screen.queryByText(/reported by one node/)).toBeNull()
  })

  it('marks a ChainLock one node reports as a claim', async () => {
    await renderSettlement(tx({ chainLockClaim: 'one-node' }))
    expect(state('chainlocked')).toBe('claimed')
  })

  it('leaves the steps after an unmined transaction as pending or future', async () => {
    await renderSettlement(tx({ height: undefined, time: undefined }))
    expect(state('instantsend')).toBe('pending')
    expect(state('mined')).toBe('future')
    expect(state('chainlocked')).toBe('future')
  })
})

describe('Settlement keeps its footprint while a pending transaction is locked @IN-05', () => {
  const PENDING = { height: undefined, time: undefined }
  const step = () => document.querySelector<HTMLElement>('[data-step="instantsend"]')!
  const shown = () =>
    [...step().querySelectorAll<HTMLElement>('b, li > span')].map((el) => {
      const clone = el.cloneNode(true) as HTMLElement
      for (const hidden of clone.querySelectorAll('[data-reserve]')) hidden.remove()
      return clone.textContent
    })
  const footprint = () =>
    [...step().querySelectorAll<HTMLElement>('b, li > span')].map((el) =>
      [...el.querySelectorAll('span')]
        .filter((s) => s.children.length === 0)
        .map((s) => s.textContent)
        .sort(),
    )

  it('shows one wording and holds the room of the others, hidden from readers', async () => {
    await renderSettlement(tx({ ...PENDING, ...instantLockFields(false) }))
    expect(shown()).toEqual(['InstantSend', 'waiting for the masternodes to lock it'])
    const reserved = [...step().querySelectorAll<HTMLElement>('[data-reserve]')]
    expect(reserved.map((el) => el.textContent).sort()).toEqual([
      'InstantSend lock',
      'InstantSend locked',
      'masternodes locked its inputs; final from here',
      'reported by one node; no second source has confirmed it',
    ])
    for (const el of reserved) {
      expect(el).toHaveAttribute('aria-hidden', 'true')
      expect(el).not.toBeVisible()
    }
  })

  it('holds the same room waiting, claimed and locked, so the lock moves nothing', async () => {
    const seen: { state: string | undefined; shown: (string | null)[]; footprint: string }[] = []
    for (const fields of [
      instantLockFields(false),
      instantLockFields(true),
      instantLockFields(true, 'dapi', true),
    ]) {
      const { unmount } = await renderInRouter(
        <I18nProvider i18n={i18n}>
          <Settlement tx={tx({ ...PENDING, ...fields })} coinbase={false} />
        </I18nProvider>,
      )
      seen.push({
        state: step().dataset.state,
        shown: shown(),
        footprint: JSON.stringify(footprint()),
      })
      unmount()
    }
    expect(seen.map((s) => s.state)).toEqual(['pending', 'claimed', 'done'])
    expect(seen.map((s) => s.shown)).toEqual([
      ['InstantSend', 'waiting for the masternodes to lock it'],
      ['InstantSend lock', 'reported by one node; no second source has confirmed it'],
      ['InstantSend locked', 'masternodes locked its inputs; final from here'],
    ])
    expect(new Set(seen.map((s) => s.footprint)).size).toBe(1)
  })

  it.each([
    ['a mined transaction', instantLockFields(true, 'dapi', true)],
    ['Hyphen’s answer for a pending one', { ...PENDING, ...instantLockFields(false, 'hyphen') }],
  ])('holds no room for %s, whose state does not change on screen', async (_name, over) => {
    await renderSettlement(tx(over))
    expect(step().querySelector('[data-reserve]')).toBeNull()
  })
})

describe('Settlement once the block is ChainLocked @IN-05 @HY-07', () => {
  const steps = () =>
    [...document.querySelectorAll('[data-step]')].map((el) => el.getAttribute('data-step'))

  it.each([
    ['the node reports a lock', { isChainLocked: true, ...instantLockFields(true) }],
    ['the node reports no lock', { isChainLocked: true, ...instantLockFields(false) }],
    ['Hyphen answered', { isChainLocked: true, ...instantLockFields(false, 'hyphen') }],
    ['one node claims the ChainLock', { chainLockClaim: 'one-node' as const }],
    ['no InstantSend field is carried', { isChainLocked: true }],
  ])('goes Mined → ChainLocked with no InstantSend step when %s', async (_name, over) => {
    await renderSettlement(tx(over))
    expect(steps()).toEqual(['mined', 'chainlocked'])
    expect(screen.queryByText(/InstantSend/)).toBeNull()
    expect(screen.queryByText(/not known/)).toBeNull()
  })

  it('keeps the Received step of a transaction the page watched arrive', async () => {
    await renderSettlement(tx({ isChainLocked: true }), {
      at: SEEN,
      stamp: stamp({ source: 'hyphen' }),
    })
    expect(steps()).toEqual(['seen', 'mined', 'chainlocked'])
  })

  it('still says no lock was seen for a mined block that is not ChainLocked', async () => {
    await renderSettlement(tx(instantLockFields(false)))
    const step = document.querySelector('[data-step="instantsend"]')!
    expect(step).toHaveAttribute('data-state', 'skipped')
    expect(step).toHaveTextContent('No InstantSend lock was seen')
  })
})

describe('Settlement InstantSend step when Hyphen answered @IN-05 @HY-07', () => {
  const step = () => document.querySelector('[data-step="instantsend"]')!

  it.each([
    ['a pending transaction', { height: undefined, time: undefined }],
    ['a mined one', {}],
  ])('says the lock is not known from this source for %s', async (_name, over) => {
    await renderSettlement(tx({ ...instantLockFields(false, 'hyphen'), ...over }))
    expect(step()).toHaveAttribute('data-state', 'unknown')
    expect(step()).toHaveTextContent('not known from this source')
    expect(screen.queryByText('No InstantSend lock was seen')).toBeNull()
    expect(screen.queryByText('waiting for the masternodes to lock it')).toBeNull()
  })

  it('names Hyphen for a lock it reports', async () => {
    await renderSettlement(tx(instantLockFields(true, 'hyphen')))
    expect(step()).toHaveAttribute('data-state', 'claimed')
    expect(step()).toHaveTextContent('recorded by Hyphen; no second source has confirmed it')
  })
})
