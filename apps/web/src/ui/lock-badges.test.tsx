import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { I18nProvider, i18n } from '@/i18n'
import { ChainLockBadge, InstantSendBadge, LockMark } from './lock-badges'

const show = (node: React.ReactNode) =>
  render(<I18nProvider i18n={i18n}>{node}</I18nProvider>).container

describe('LockMark @IN-02', () => {
  it('draws the lock and names it once the block is ChainLocked', () => {
    const el = show(<LockMark locked />)
    expect(el.querySelector('.rx-lockmark')).toHaveAttribute('title', 'ChainLocked')
    expect(el.querySelector('.rx-lockmark .rx-lock')).not.toBeNull()
    expect(el).toHaveTextContent(/^ChainLocked$/)
  })

  it('draws nothing for a block that is not ChainLocked', () => {
    expect(show(<LockMark locked={false} />)).toBeEmptyDOMElement()
  })
})

describe('ChainLockBadge @IN-03', () => {
  it('says ChainLocked in the success tone once the block is locked', () => {
    const el = show(<ChainLockBadge locked unlockedLabel="Not ChainLocked yet" />)
    expect(el.querySelector('[data-tone="success"]')).toHaveTextContent(/^ChainLocked$/)
    expect(el).not.toHaveTextContent('Not ChainLocked yet')
  })

  it('shows the unlocked label for a block that is not locked, and nothing without one', () => {
    const el = show(<ChainLockBadge locked={false} unlockedLabel="Not ChainLocked yet" />)
    expect(el.querySelector('[data-tone="warning"]')).toHaveTextContent(/^Not ChainLocked yet$/)
    expect(el.querySelector('[data-claim]')).toBeNull()
    expect(show(<ChainLockBadge locked={false} />)).toBeEmptyDOMElement()
  })
})

describe('InstantSendBadge @IN-05', () => {
  const chip = (el: HTMLElement) => el.querySelector<HTMLElement>('[data-instant]')!

  it.each([
    ['the node that answered', 'dapi', 'checking the lock with a second source'],
    ['Hyphen', 'hyphen', 'recorded by Hyphen; no second source has confirmed it'],
  ] as const)(
    'reads InstantSend in the neutral tone for a lock only %s reports',
    (_name, source, hint) => {
      const el = chip(show(<InstantSendBadge state="claimed" source={source} />))
      expect(el).toHaveAttribute('data-instant', 'claimed')
      expect(el).toHaveAttribute('data-source', source)
      expect(el).not.toHaveAttribute('data-claim')
      expect(el).toHaveAttribute('title', hint)
      expect(el).toHaveTextContent(/^InstantSend$/)
      expect(el.querySelector('[data-tone="neutral"]')).not.toBeNull()
      expect(el.querySelector('[data-tone="warning"]')).toBeNull()
    },
  )

  it('reads InstantSend locked in the success tone, with no hint, once two sources agree', () => {
    const el = chip(show(<InstantSendBadge state="locked" source="dapi" />))
    expect(el).toHaveTextContent(/^InstantSend locked$/)
    expect(el).not.toHaveAttribute('title')
    expect(el).not.toHaveAttribute('data-source')
    expect(el.querySelector('[data-tone="success"]')).not.toBeNull()
  })

  it('reads InstantSend while it waits for a lock', () => {
    const el = chip(show(<InstantSendBadge state="waiting" />))
    expect(el).toHaveTextContent(/^InstantSend$/)
    expect(el).toHaveAttribute('title', 'waiting for the masternodes to lock it')
    expect(el.querySelector('[data-tone="neutral"]')).not.toBeNull()
  })

  it.each(['waiting', 'claimed', 'locked'] as const)(
    'holds the room of both wordings when steady and %s, hidden from readers',
    (state) => {
      const el = chip(show(<InstantSendBadge state={state} steady />))
      const stack = el.querySelector('[data-reserve]')!.parentElement!
      expect(new Set([...stack.children].map((c) => c.textContent))).toEqual(
        new Set(['InstantSend', 'InstantSend locked']),
      )
      for (const hidden of el.querySelectorAll('[data-reserve]')) {
        expect(hidden).toHaveAttribute('aria-hidden', 'true')
        expect(hidden).not.toBeVisible()
      }
    },
  )
})
