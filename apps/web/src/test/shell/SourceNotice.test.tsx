import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SourceId } from '@/data/envelope'
import { SourceError, type SourceErrorKind } from '@/data/errors'
import { healthRegistry } from '@/data/health'
import { hyKeys, peKeys, rateKeys } from '@/data/query/keys'
import { I18nProvider, i18n } from '@/i18n'
import { Card, queryView, stampsOf } from '@/ui'
import { stamp } from '@/ui/test-utils'
import { RECHECK_MS, SourceNotice, sourceTroubles } from '@/shell/SourceNotice'

const KEYS = { pe: peKeys, hyphen: hyKeys, rate: rateKeys } as const
type Source = keyof typeof KEYS

const fails = (source: SourceId, kind: SourceErrorKind = 'timeout', status?: number) =>
  new SourceError({ source, kind, message: kind, status })

/** What each panel's read does next, by panel: an error to throw, else it answers. */
let failing: Map<string, SourceError>
let asked: string[]

function Panel({ id, source = 'pe' }: { id: string; source?: Source }) {
  const query = useQuery({
    queryKey: KEYS[source]('mainnet', id),
    queryFn: () => {
      asked.push(id)
      const error = failing.get(id)
      if (error) throw error
      return { ...stamp({ source, asOf: Date.now(), fetchedAt: Date.now() }), data: id }
    },
  })
  return (
    <Card id={id} title={id} source={stampsOf(query.data)} {...queryView(query)}>
      {query.data ? `answer ${query.data.data}` : null}
    </Card>
  )
}

function mount(
  panels: { id: string; source?: Source }[],
  queries: ConstructorParameters<typeof QueryClient>[0] = {
    defaultOptions: { queries: { retry: false } },
  },
) {
  const client = new QueryClient(queries)
  const view = render(
    <QueryClientProvider client={client}>
      <I18nProvider i18n={i18n}>
        {panels.map((p) => (
          <Panel key={p.id} {...p} />
        ))}
        <SourceNotice />
      </I18nProvider>
    </QueryClientProvider>,
  )
  return { client, ...view }
}

const PANELS = ['blocks', 'validators', 'transactions', 'status', 'tokens'].map((id) => ({ id }))
const failAll = (error = fails('pe')) => {
  for (const { id } of PANELS) failing.set(id, error)
}
const notice = () => document.querySelector('[data-source-notice]')!
const box = () => notice().querySelector('.rx-notice__box')
const state = (id: string) => document.getElementById(id)!.getAttribute('data-state')

afterEach(() => {
  vi.useRealTimers()
})

function start() {
  failing = new Map()
  asked = []
}

describe('SourceNotice', () => {
  it('keeps an empty polite region while every source answers', async () => {
    start()
    mount(PANELS)
    await waitFor(() => expect(state('tokens')).toBe('ready'))
    expect(notice()).toHaveAttribute('aria-live', 'polite')
    // A page's own status region (`/status`) stays the only one of that role.
    expect(screen.queryByRole('status')).toBeNull()
    expect(notice()).toBeEmptyDOMElement()
  })

  it('says once that a source is slow, however many panels wait for it, and each panel keeps to a quiet line', async () => {
    start()
    failAll()
    mount(PANELS)
    await waitFor(() => expect(box()).not.toBeNull())
    expect(document.querySelectorAll('.rx-notice__box')).toHaveLength(1)
    expect(box()!.querySelectorAll('p')).toHaveLength(1)
    expect(box()).toHaveTextContent('Platform Explorer is slow to answer')
    expect(box()).toHaveTextContent('Some panels are waiting for it.')
    await waitFor(() => expect(document.querySelectorAll('.rx-card__failed')).toHaveLength(5))
    expect(document.querySelectorAll('.rx-empty--error')).toHaveLength(0)
    expect(document.querySelectorAll('.rx-errrow[data-quiet]')).toHaveLength(5)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByText('The rest of this page still works.')).toBeNull()
  })

  it('reads the source’s failed panels again on Retry, and goes when they have their answers', async () => {
    start()
    failAll()
    failing.set('names', fails('hyphen', 'invalid-response'))
    mount([...PANELS, { id: 'names', source: 'hyphen' }])
    await waitFor(() => expect(box()).not.toBeNull())
    await waitFor(() => expect(state('names')).toBe('error'))
    failing.clear()
    asked = []
    await userEvent.click(
      screen.getAllByRole('button', { name: 'Retry' }).find((b) => box()!.contains(b))!,
    )
    await waitFor(() => expect(box()).toBeNull())
    for (const { id } of PANELS) expect(state(id)).toBe('ready')
    expect([...asked].sort()).toEqual(PANELS.map((p) => p.id).sort())
    // Hyphen's answer could not be read: that is a fault to show in full, not a source to wait for.
    expect(state('names')).toBe('error')
    expect(document.querySelector('#names .rx-empty--error')).not.toBeNull()
  })

  it('says a source is not answering when it is down or failed at once, and names each source on its own line', async () => {
    start()
    failAll(fails('pe', 'http', 502))
    failing.set('names', fails('hyphen', 'timeout'))
    mount([...PANELS, { id: 'names', source: 'hyphen' }])
    await waitFor(() => expect(box()?.querySelectorAll('p')).toHaveLength(2))
    expect(box()!.querySelector('[data-source="pe"]')).toHaveTextContent(
      "Platform Explorer isn't answering",
    )
    expect(box()!.querySelector('[data-source="hyphen"]')).toHaveTextContent(
      'Hyphen is slow to answer',
    )
    act(() => {
      for (let i = 0; i < 3; i++) {
        healthRegistry.report('mainnet', 'hyphen', { ok: false, kind: 'timeout' })
      }
    })
    await waitFor(() =>
      expect(box()!.querySelector('[data-source="hyphen"]')).toHaveTextContent(
        "Hyphen isn't answering",
      ),
    )
  })

  it('names a source that is down while the page shows what it read from it earlier, in place of a message on every card', async () => {
    start()
    mount(PANELS)
    await waitFor(() => expect(state('tokens')).toBe('ready'))
    act(() => {
      for (let i = 0; i < 3; i++) {
        healthRegistry.report('mainnet', 'pe', { ok: false, kind: 'network' })
      }
    })
    await waitFor(() => expect(box()).toHaveTextContent("Platform Explorer isn't answering"))
    expect(box()).not.toHaveTextContent('Some panels are waiting for it.')
    expect(box()!.querySelector('button')).toBeDisabled()
    expect(document.querySelectorAll('.rx-down')).toHaveLength(5)
    expect(document.querySelectorAll('.rx-down__msg')).toHaveLength(0)
    expect(document.getElementById('blocks')).toHaveTextContent('answer blocks')
    act(() => healthRegistry.report('mainnet', 'pe', { ok: true }))
    await waitFor(() => expect(box()).toBeNull())
  })

  it('leaves out faults that are not a source failing to answer, the price feed, and panels no longer on the page', async () => {
    start()
    failing.set('names', fails('hyphen', 'invalid-response'))
    failing.set('document', fails('pe', 'http', 404))
    failing.set('usd', fails('rate', 'network'))
    failing.set('gone', fails('pe', 'timeout'))
    const { client, rerender } = mount([
      { id: 'names', source: 'hyphen' },
      { id: 'document' },
      { id: 'usd', source: 'rate' },
      { id: 'gone' },
    ])
    await waitFor(() => expect(box()).toHaveTextContent('Platform Explorer is slow to answer'))
    rerender(
      <QueryClientProvider client={client}>
        <I18nProvider i18n={i18n}>
          <Panel id="names" source="hyphen" />
          <Panel id="document" />
          <Panel id="usd" source="rate" />
          <SourceNotice />
        </I18nProvider>
      </QueryClientProvider>,
    )
    // Each fault that is left is shown in full by its own panel.
    await waitFor(() => expect(document.querySelectorAll('.rx-empty--error')).toHaveLength(3))
    expect(box()).toBeNull()
    expect(sourceTroubles(client, new Set())).toEqual([])
  })

  it('shows while a slow failure is being tried again, and not for a quick one', async () => {
    start()
    failing.set('blocks', fails('pe', 'timeout'))
    failing.set('names', fails('hyphen', 'http', 500))
    mount([{ id: 'blocks' }, { id: 'names', source: 'hyphen' }], {
      defaultOptions: { queries: { retry: 1, retryDelay: 60_000 } },
    })
    await waitFor(() => expect(box()).toHaveTextContent('Platform Explorer is slow to answer'))
    expect(box()).toHaveTextContent('Some panels are waiting for it.')
    expect(box()).not.toHaveTextContent('Hyphen')
    expect(state('blocks')).toBe('loading')
    expect(box()!.querySelector('button')).toBeDisabled()
  })

  it('brings the other panels back by itself when one of them is answered', async () => {
    start()
    failAll()
    mount(PANELS)
    await waitFor(() => expect(document.querySelectorAll('.rx-card__failed')).toHaveLength(5))
    failing.clear()
    asked = []
    await userEvent.click(document.querySelector('#validators .rx-errrow button')!)
    await waitFor(() => expect(box()).toBeNull())
    for (const { id } of PANELS) expect(state(id)).toBe('ready')
    expect([...asked].sort()).toEqual(PANELS.map((p) => p.id).sort())
  })

  it('brings the panels back when a source that was down answers again', async () => {
    start()
    failAll(fails('pe', 'network'))
    mount(PANELS)
    act(() => {
      for (let i = 0; i < 3; i++) {
        healthRegistry.report('mainnet', 'pe', { ok: false, kind: 'network' })
      }
    })
    await waitFor(() => expect(box()).toHaveTextContent("Platform Explorer isn't answering"))
    await waitFor(() => expect(document.querySelectorAll('.rx-card__failed')).toHaveLength(5))
    failing.clear()
    asked = []
    act(() => healthRegistry.report('mainnet', 'pe', { ok: true }))
    await waitFor(() => expect(box()).toBeNull())
    expect(asked).toHaveLength(5)
  })

  it('tries one failed read again after a while, waits twice as long the next time, and then brings back the rest', async () => {
    start()
    failAll()
    vi.useFakeTimers({ shouldAdvanceTime: true })
    mount(PANELS)
    await waitFor(() => expect(document.querySelectorAll('.rx-card__failed')).toHaveLength(5))
    asked = []
    await act(() => vi.advanceTimersByTimeAsync(RECHECK_MS - 1_000))
    expect(asked).toEqual([])
    await act(() => vi.advanceTimersByTimeAsync(2_000))
    expect(asked).toHaveLength(1)
    await act(() => vi.advanceTimersByTimeAsync(RECHECK_MS + 2_000))
    expect(asked).toHaveLength(1)
    failing.clear()
    await act(() => vi.advanceTimersByTimeAsync(RECHECK_MS))
    await waitFor(() => expect(box()).toBeNull())
    expect(asked).toHaveLength(2 + 4)
    for (const { id } of PANELS) expect(state(id)).toBe('ready')
  })

  it('can be put away without the panels growing back, and returns for another source', async () => {
    start()
    failAll()
    failing.set('names', fails('hyphen', 'timeout'))
    const { client, rerender } = mount(PANELS)
    await waitFor(() => expect(document.querySelectorAll('.rx-card__failed')).toHaveLength(5))
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(box()).toBeNull()
    expect(document.querySelectorAll('.rx-card__failed')).toHaveLength(5)
    rerender(
      <QueryClientProvider client={client}>
        <I18nProvider i18n={i18n}>
          {PANELS.map((p) => (
            <Panel key={p.id} {...p} />
          ))}
          <Panel id="names" source="hyphen" />
          <SourceNotice />
        </I18nProvider>
      </QueryClientProvider>,
    )
    await waitFor(() => expect(box()).toHaveTextContent('Hyphen is slow to answer'))
  })
})
