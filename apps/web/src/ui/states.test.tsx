import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { healthRegistry, resetHealthRegistry, setNoticedSources } from '@/data/health'
import { Card } from './layout'
import { resetLiveConnection, setLiveConnection } from './live-connection'
import { registerProofInspector } from './proof'
import { Empty, ErrorState, LiveControl, LiveDot, Skeleton, SourceLine } from './states'
import { NOW, stamp } from './test-utils'

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(NOW)
})
afterEach(() => {
  vi.useRealTimers()
  registerProofInspector(undefined)
  setNoticedSources([])
})

function failSource(source: 'dapi' | 'pe' | 'rate') {
  const net = 'mainnet'
  for (let i = 0; i < 4; i++) {
    healthRegistry.report(net, source, { ok: false, latencyMs: 100, kind: 'network' })
  }
}

describe('SourceLine', () => {
  it('names the source and its age and carries the data attributes', () => {
    const { container } = render(<SourceLine stamp={stamp({ source: 'dapi' })} compact />)
    expect(screen.getByText(/Served by DAPI/)).toBeInTheDocument()
    expect(screen.getByText('2 s ago')).toBeInTheDocument()
    const mark = container.querySelector('[data-source="dapi"]')
    expect(mark).toHaveAttribute('data-proved', 'false')
    expect(mark).toHaveAttribute('data-state', 'ok')
  })

  it('shows the proof-checked mark as a button that opens the proof inspector', async () => {
    const open = vi.fn()
    registerProofInspector(open)
    const proof = { kind: 'identity', height: 12 } as never
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(
      <SourceLine
        stamp={stamp({ source: 'sdk', proved: true, proof, asOf: NOW - 4000 })}
        compact
      />,
    )
    const button = screen.getByRole('button', { name: /Proof-checked/ })
    expect(button).toHaveAttribute('data-proved', 'true')
    await user.click(button)
    expect(open).toHaveBeenCalledWith(proof)
  })

  it('does not call a figure proof-checked when it was not proved', () => {
    render(<SourceLine stamp={stamp({ source: 'sdk', proved: false })} compact />)
    expect(screen.queryByText(/Proof-checked/)).toBeNull()
    expect(screen.getByText(/Served by DAPI · not proved/)).toBeInTheDocument()
  })

  it('goes orange when the figure is older than its source allows', () => {
    const { container } = render(
      <SourceLine stamp={stamp({ source: 'pe', asOf: NOW - 11 * 60_000 })} compact />,
    )
    expect(container.querySelector('.rx-src--stale')).not.toBeNull()
    expect(screen.getByText('(out of date)')).toBeInTheDocument()
  })

  it('goes red and says so when the source is down', () => {
    failSource('rate')
    const { container } = render(
      <SourceLine stamp={stamp({ source: 'rate', asOf: NOW - 40_000 })} compact />,
    )
    expect(container.querySelector('.rx-src--down')).not.toBeNull()
    expect(screen.getByText(/The price feed isn't answering/)).toBeInTheDocument()
    expect(screen.getByText(/last good/)).toBeInTheDocument()
    expect(screen.getByText('(source down)')).toBeInTheDocument()
  })

  it('hides the age of immutable figures and explains the fallback', () => {
    render(
      <>
        <SourceLine stamp={stamp({ immutable: true })} compact />
        <SourceLine stamp={stamp({ source: 'hyphen', fallback: 'dapi-budget' })} compact />
      </>,
    )
    expect(screen.getByText('Served by DAPI')).toBeInTheDocument()
    expect(screen.getByText(/DAPI busy/)).toBeInTheDocument()
  })

  it('joins several stamps', () => {
    render(
      <SourceLine
        stamp={[stamp({ source: 'dapi' }), stamp({ source: 'radar', asOf: NOW - 780_000 })]}
        compact
      />,
    )
    expect(screen.getByText(/Served by DAPI/)).toBeInTheDocument()
    expect(screen.getByText(/Crawled by Radar/)).toBeInTheDocument()
  })

  it('gives no crawl age to a Radar answer that carries no time @X-01', () => {
    const { container } = render(
      <SourceLine
        stamp={stamp({ source: 'radar', asOf: NOW - 2000, asOfFetched: true })}
        compact
      />,
    )
    expect(screen.getByText(/Crawled by Radar/)).toBeInTheDocument()
    expect(container.querySelector('time')).toBeNull()
    expect(screen.queryByText(/Fetched/)).not.toBeInTheDocument()
  })

  it('does not call a proof two minutes old out of date @X-05', () => {
    const proof = { kind: 'identity', height: 12 } as never
    const { container } = render(
      <SourceLine
        stamp={stamp({
          source: 'sdk',
          proved: true,
          proof,
          asOf: NOW - 2 * 60_000,
          staleAfterMs: 60_000,
        })}
        compact
      />,
    )
    expect(screen.getByRole('button', { name: /Proof-checked/ })).toHaveTextContent('2 min ago')
    expect(container.querySelector('.rx-src--stale')).toBeNull()
    expect(screen.queryByText('(out of date)')).toBeNull()
  })

  it('says in the line how far behind an index is @X-05', () => {
    healthRegistry.setLag('mainnet', 'hyphen', {
      blocks: 4,
      ms: 9 * 60_000,
      detail: 'indexed to block 2,570,010 (9 minutes behind)',
    })
    render(<SourceLine stamp={stamp({ source: 'hyphen', asOf: NOW - 8000 })} compact />)
    const mark = screen.getByText(/Indexed by Hyphen/)
    expect(mark).toHaveTextContent('indexed to block 2,570,010 (9 minutes behind)')
    expect(mark).not.toHaveTextContent('8 s ago')
    healthRegistry.setLag('mainnet', 'hyphen', undefined)
  })

  it('keeps a pushed figure’s age counting after live updates stop @X-05', () => {
    setLiveConnection({ state: 'stopped', lastEventAt: NOW - 3 * 60_000 })
    render(<SourceLine stamp={stamp({ source: 'dapi', asOf: NOW - 1000, pushed: true })} compact />)
    expect(screen.getByText(/Served by DAPI/)).toHaveTextContent('3 min ago')
    act(() => {
      vi.advanceTimersByTime(2 * 60_000)
    })
    expect(screen.getByText(/Served by DAPI/)).toHaveTextContent('5 min ago')
    resetLiveConnection()
  })

  it('reads as one plain line when not compact', () => {
    render(<SourceLine stamp={stamp({ source: 'radar', asOf: NOW - 780_000 })} />)
    expect(screen.getByText(/Crawled by Radar/)).toHaveTextContent('13 min ago')
  })
})

describe('Card', () => {
  it('renders its title, body and source attributes', () => {
    const { container } = render(
      <Card title="Tip" source={stamp()} layer="core">
        body
      </Card>,
    )
    expect(screen.getByRole('heading', { name: 'Tip' })).toBeInTheDocument()
    expect(screen.getByText('body')).toBeInTheDocument()
    expect(container.querySelector('[data-source="dapi"][data-proved="false"]')).not.toBeNull()
    expect(container.querySelector('section')).toHaveAttribute('data-layer', 'core')
  })

  it('warns above the body when a source is down and offers a retry', async () => {
    failSource('dapi')
    const onRetry = vi.fn()
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const { container } = render(
      <Card title="Tip" source={stamp({ fetchedAt: NOW - 4 * 60_000 })} onRetry={onRetry}>
        stale body
      </Card>,
    )
    expect(container.querySelector('.rx-down')).not.toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent(/DAPI isn't answering/)
    expect(screen.getByRole('status')).toHaveTextContent('4 min ago')
    expect(screen.getByText('stale body')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(onRetry).toHaveBeenCalled()
  })

  it('swaps the body for skeleton, empty and error states', () => {
    const { rerender, container } = render(
      <Card title="T" state="loading">
        body
      </Card>,
    )
    expect(container.querySelector('[data-skeleton="line"]')).not.toBeNull()
    expect(container.querySelector('section')).toHaveAttribute('aria-busy', 'true')
    expect(screen.queryByText('body')).toBeNull()
    rerender(
      <Card title="T" state="empty">
        body
      </Card>,
    )
    expect(screen.getByText('Nothing to show')).toBeInTheDocument()
    rerender(
      <Card title="T" state="error" error={{ kind: 'timeout', source: 'pe' }}>
        body
      </Card>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent(/Platform Explorer isn't answering/)
  })

  it('keeps a failure to one quiet line, in the room of its loading rows, while the page’s notice names the source', () => {
    const onRetry = vi.fn()
    const view = (state: 'loading' | 'error') => (
      <Card title="T" state={state} error={{ kind: 'timeout', source: 'pe' }} onRetry={onRetry}>
        body
      </Card>
    )
    const { rerender, container } = render(view('error'))
    expect(container.querySelector('.rx-empty--error')).not.toBeNull()
    expect(container.querySelector('[data-compact]')).toBeNull()

    act(() => setNoticedSources(['pe']))
    const row = container.querySelector('.rx-card__failed > .rx-errrow')
    expect(row).toHaveTextContent("Platform Explorer isn't answering")
    expect(row).toHaveAttribute('data-quiet')
    expect(container.querySelector('.rx-empty--error')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByText('The rest of this page still works.')).toBeNull()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
    // The same five rows the card held while it loaded, kept out of sight, so it is no taller or shorter than then;
    // nothing about them says the card is still loading.
    const held = [...container.querySelectorAll('.rx-card__failed > [data-room] > .rx-skel')]
    expect(held).toHaveLength(5)
    expect(container.querySelector('[data-skeleton]')).toBeNull()
    expect(container.querySelector('section')).not.toHaveAttribute('aria-busy')
    const widths = (rows: Element[]) => rows.map((r) => (r as HTMLElement).style.width)
    rerender(view('loading'))
    expect(widths([...container.querySelectorAll('[data-skeleton="line"] > .rx-skel')])).toEqual(
      widths(held),
    )

    rerender(view('error'))
    act(() => setNoticedSources(['hyphen']))
    expect(container.querySelector('.rx-empty--error')).not.toBeNull()
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })

  it('leaves the down message to the page’s notice while it names the source, and keeps the stale body', () => {
    failSource('pe')
    const { container } = render(
      <Card title="Blocks" source={stamp({ source: 'pe', fetchedAt: NOW - 4 * 60_000 })}>
        stale body
      </Card>,
    )
    expect(container.querySelector('.rx-down__msg')).not.toBeNull()
    act(() => setNoticedSources(['pe']))
    expect(container.querySelector('.rx-down__msg')).toBeNull()
    expect(container.querySelector('.rx-down')).not.toBeNull()
    expect(screen.getByText('stale body')).toBeInTheDocument()
    act(() => resetHealthRegistry())
    expect(container.querySelector('.rx-down')).toBeNull()
  })
})

describe('Empty, ErrorState, Skeleton', () => {
  it.each(['none-yet', 'no-match', 'not-found', 'unsupported-network', 'blocked'] as const)(
    'renders the %s empty state with a title, body and action',
    (kind) => {
      render(<Empty kind={kind} title="Title here" body="Body here" action={<a href="/x">Go</a>} />)
      expect(screen.getByText('Title here')).toBeInTheDocument()
      expect(screen.getByText('Body here')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Go' })).toBeInTheDocument()
    },
  )

  it('names the answer behind an empty state, such as a proved absence', () => {
    const { container, rerender } = render(
      <Empty kind="not-found" title="None" source={stamp({ source: 'sdk', proved: true })} />,
    )
    expect(container.querySelector('.rx-empty [data-source="sdk"]')).toHaveAttribute(
      'data-proved',
      'true',
    )
    rerender(<Empty kind="not-found" title="None" />)
    expect(container.querySelector('.rx-sources')).toBeNull()
  })

  it('maps error kinds to plain sentences that say the rest still works', () => {
    const { rerender } = render(<ErrorState error={{ kind: 'rate-limited' }} source="dapi" />)
    expect(screen.getByRole('alert')).toHaveTextContent('DAPI is busy')
    rerender(<ErrorState error={{ kind: 'invalid-response' }} source="radar" />)
    expect(screen.getByRole('alert')).toHaveTextContent(/Radar bug/)
    rerender(<ErrorState error={{ kind: 'proof-failed' }} />)
    expect(screen.getByRole('alert')).toHaveTextContent("A proof didn't verify")
    rerender(<ErrorState error={new Error('boom')} />)
    expect(screen.getByRole('alert')).toHaveTextContent('The rest of this page still works.')
  })

  it('retries and has a compact row form', async () => {
    const onRetry = vi.fn()
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const { container } = render(
      <ErrorState error={{ kind: 'http' }} source="pe" onRetry={onRetry} compact />,
    )
    expect(container.querySelector('[data-compact="1"]')).not.toBeNull()
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(onRetry).toHaveBeenCalled()
  })

  it('is one quiet line, in full or compact, while the page’s notice names its source', () => {
    const { container } = render(
      <>
        <ErrorState error={{ kind: 'http', source: 'pe' }} compact />
        <ErrorState error={{ kind: 'timeout' }} source="pe" />
        <ErrorState error={{ kind: 'timeout', source: 'hyphen' }} />
        <ErrorState error={{ kind: 'invalid-response', source: 'pe' }} />
        <ErrorState error={{ kind: 'http', status: 400, source: 'pe' }} />
      </>,
    )
    expect(screen.getAllByRole('alert')).toHaveLength(5)
    expect(container.querySelectorAll('.rx-empty--error')).toHaveLength(4)
    act(() => setNoticedSources(['pe']))
    const rows = container.querySelectorAll('.rx-errrow[data-quiet]')
    expect(rows).toHaveLength(2)
    for (const row of rows) expect(row).toHaveTextContent("Platform Explorer isn't answering")
    // Another source's failure, and an answer Radar could not take, are still said in full where they happened.
    const loud = screen.getAllByRole('alert')
    expect(loud).toHaveLength(3)
    expect(loud[0]).toHaveTextContent("Hyphen isn't answering")
    expect(loud[1]).toHaveTextContent(/Radar bug/)
    expect(container.querySelectorAll('.rx-empty--error')).toHaveLength(3)
  })

  it('hides skeletons from assistive technology', () => {
    const { container } = render(<Skeleton shape="row" count={3} />)
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true')
    expect(container.querySelectorAll('.rx-skel-row')).toHaveLength(3)
  })
})

describe('LiveDot and LiveControl', () => {
  it('labels each state', () => {
    const { rerender } = render(<LiveDot state="live" />)
    expect(screen.getByText('Live')).toBeInTheDocument()
    rerender(<LiveDot state="stale" />)
    expect(screen.getByText('Behind')).toBeInTheDocument()
    rerender(<LiveDot state="down" />)
    expect(screen.getByText('Down')).toBeInTheDocument()
  })

  it('toggles pause and counts what arrived meanwhile', async () => {
    const onToggle = vi.fn()
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const { rerender } = render(<LiveControl paused={false} onToggle={onToggle} />)
    const pause = screen.getByRole('button', { name: 'Pause live updates' })
    expect(pause).toHaveAttribute('aria-pressed', 'false')
    await user.click(pause)
    expect(onToggle).toHaveBeenCalled()
    rerender(<LiveControl paused onToggle={onToggle} newCount={4} />)
    expect(screen.getByText('Paused · 4 new')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Resume live updates' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('does not tick the age while nothing is mounted', () => {
    render(<SourceLine stamp={stamp()} compact />)
    expect(screen.getByText('2 s ago')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(20_000)
    })
    expect(screen.getByText('22 s ago')).toBeInTheDocument()
  })
})
