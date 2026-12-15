import { cleanup, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { sdk } from '@/data/sdk'
import { writeSourceMode } from '@/lib/source-mode'
import { server } from '@/test/server'
import { renderAt } from '../identity/test-utils'

afterEach(() => {
  vi.restoreAllMocks()
  cleanup()
  writeSourceMode('all')
  localStorage.clear()
})

describe('Contest page', () => {
  it('shows the tally bar, its table and the contenders @NX-43', async () => {
    renderAt('/contest/reza')
    await screen.findByRole('heading', { level: 1 })
    await waitFor(() => {
      expect(document.querySelectorAll('[data-contender]').length).toBeGreaterThan(0)
    })
    const table = document.querySelector<HTMLElement>('[data-tally-table]')
    expect(table).not.toBeNull()
    const rows = [...(table?.querySelectorAll('[data-choice]') ?? [])]
    expect(rows.map((r) => r.getAttribute('data-choice'))).toEqual([
      'CUaJuBYgwXBCLarN2Gfnnve7SvaM8zvqiQ5PEUztHh4H',
      'abstain',
      'lock',
    ])
    expect(rows[0]?.textContent).toContain('20')
    expect(rows[0]?.textContent).toContain('100.0%')
    const contender = document.querySelector<HTMLElement>('[data-contender]')
    expect(within(contender!).getByRole('link')).toHaveAttribute(
      'href',
      expect.stringContaining('CUaJu'),
    )
  })

  it('names a contender once, by the same resolver as every other page, never by Platform Explorer’s alias @NX-15 @NX-40 @PE-20', async () => {
    const real = sdk.call.bind(sdk)
    vi.spyOn(sdk, 'call').mockImplementation(async (net, method, args, signal) => {
      const answer = await real(net, method, args, signal)
      const a = args as { type?: string }
      if (method !== 'documents.query' || a.type !== 'domain') return answer
      return {
        ...answer,
        data: (answer.data as { data: Record<string, unknown> }[]).map((d) => ({
          ...d,
          data: { ...d.data, label: 'spawn', normalizedLabel: 'spawn' },
        })),
      } as unknown as typeof answer
    })
    renderAt('/contest/reza')
    await waitFor(() => {
      const contender = document.querySelector<HTMLElement>('[data-contender]')
      expect(contender?.textContent).toContain('spawn.dash')
    })
    expect(document.body.textContent).not.toContain('vampyren')
    cleanup()
    renderAt('/contest/reza?tab=votes')
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /spawn\.dash/ }).length).toBeGreaterThan(0)
    })
    expect(document.body.textContent).not.toContain('vampyren')
  })

  it('lists a contender’s proof-checked voters while the contest is open', async () => {
    renderAt('/contest/reza')
    const voters = await waitFor(() => {
      const card = document.querySelector<HTMLElement>('#contest-voters')
      expect(
        card?.querySelector('[data-id="2NFNNTUFvJVQimFbiRjJ67bXKZhiGBgxxwHKz5KFM9B5"]'),
      ).toBeInTheDocument()
      return card!
    })
    expect(voters.querySelector('[data-reports]')).toHaveAttribute('data-reports', 'sdk:proved')
  })

  describe('once decided', () => {
    const CONTENDER = 'CUaJuBYgwXBCLarN2Gfnnve7SvaM8zvqiQ5PEUztHh4H'
    const voter = (n: number) => `voter${String(n).padStart(40, 'x')}`
    const vote = (n: number, minute: number, choice: number, towards: string | null = null) => ({
      proTxHash: String(minute).padStart(64, '0'),
      voterIdentifier: voter(n),
      choice,
      timestamp: `2026-11-12T21:${String(minute).padStart(2, '0')}:00.000Z`,
      towardsIdentity: towards,
      power: n === 1 ? 4 : 1,
    })

    function decide() {
      const real = sdk.call.bind(sdk)
      vi.spyOn(sdk, 'call').mockImplementation(async (net, method, args, signal) => {
        const answer = await real(net, method, args, signal)
        if (method === 'voting.contestedResourceVotersForIdentity') return { ...answer, data: [] }
        if (method !== 'voting.contestedResourceVoteState') return answer
        return {
          ...answer,
          data: {
            ...(answer.data as object),
            winner: { kind: 'won', identityId: CONTENDER, timeMs: 1794585883036 },
          },
        } as unknown as typeof answer
      })
    }

    it('lists each masternode whose latest vote went to the contender, from Platform Explorer’s index', async () => {
      decide()
      server.use(
        http.get('https://api.pe.dashhq.org/contestedResource/:key/votes', () =>
          HttpResponse.json({
            resultSet: [
              vote(1, 50, 0, CONTENDER),
              vote(2, 40, 2),
              vote(1, 30, 0, CONTENDER),
              vote(3, 20, 0, 'DQL7p6M8AnzBBYahv9mMYnjeoDbRcFjfzfSpYf76m1e6'),
              vote(2, 10, 0, CONTENDER),
              vote(4, 5, 0, CONTENDER),
            ],
            pagination: { page: 1, limit: 100, total: 6 },
          }),
        ),
      )
      renderAt('/contest/reza')
      const voters = await waitFor(() => {
        const card = document.querySelector<HTMLElement>('#contest-voters')
        expect(card?.querySelector(`[data-id="${voter(4)}"]`)).toBeInTheDocument()
        return card!
      })
      expect(
        [...voters.querySelectorAll('[data-entity="identity"]')].map((e) =>
          e.getAttribute('data-id'),
        ),
      ).toEqual([voter(1), voter(4)])
      expect(voters.textContent).toContain('Platform Explorer’s index')
      expect(voters.querySelector('[data-reports]')).toHaveAttribute('data-reports', 'pe')
    })

    it('says Platform Explorer’s index is needed in Decentralized only mode', async () => {
      writeSourceMode('decentralized')
      decide()
      renderAt('/contest/reza')
      const voters = await waitFor(() => {
        const card = document.querySelector<HTMLElement>('#contest-voters [data-unavailable]')
        expect(card).toBeInTheDocument()
        return card!.closest<HTMLElement>('#contest-voters')!
      })
      expect(voters.querySelector('table')).toBeNull()
    })
  })
})
