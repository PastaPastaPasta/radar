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
    const OTHER = 'DQL7p6M8AnzBBYahv9mMYnjeoDbRcFjfzfSpYf76m1e6'
    const VOTES = 'https://api.pe.dashhq.org/contestedResource/:key/votes'
    const DPNS_ID = 'GWRSAVFMjXx8HpQFaNJMqBV7MBgMK4br5UESsB4S31Ec'
    const voter = (n: number) => `voter${String(n).padStart(40, 'x')}`
    /** Masternode `n`'s vote, `age` minutes before the newest: each masternode votes with its own proTxHash. */
    const vote = (
      n: number,
      age: number,
      choice: number,
      towards: string | null = null,
      contract = DPNS_ID,
    ) => ({
      proTxHash: n.toString(16).padStart(64, '0'),
      dataContractIdentifier: contract,
      documentTypeName: 'domain',
      voterIdentifier: voter(n),
      choice,
      timestamp: new Date(Date.UTC(2026, 10, 12, 21) - age * 60_000).toISOString(),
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

    /** PE's votes, newest first, a page of `limit` at a time; the URLs asked for are kept. */
    function serveVotes(all: ReturnType<typeof vote>[], fail?: number) {
      const asked: URL[] = []
      server.use(
        http.get(VOTES, ({ request }) => {
          const url = new URL(request.url)
          asked.push(url)
          const page = Number(url.searchParams.get('page') ?? 1)
          const limit = Number(url.searchParams.get('limit') ?? 10)
          if (page === fail) return new HttpResponse(null, { status: 400 })
          return HttpResponse.json({
            resultSet: all.slice((page - 1) * limit, page * limit),
            pagination: { page, limit, total: all.length },
          })
        }),
      )
      return asked
    }

    const shownVoters = (card: HTMLElement) =>
      [...card.querySelectorAll('[data-entity="identity"]')].map((e) => e.getAttribute('data-id'))

    it('lists each masternode whose latest vote went to the contender, from Platform Explorer’s index', async () => {
      decide()
      serveVotes([
        vote(1, 0, 0, CONTENDER),
        vote(2, 1, 2),
        vote(1, 2, 0, CONTENDER),
        vote(3, 3, 0, OTHER),
        vote(2, 4, 0, CONTENDER),
        vote(4, 5, 0, CONTENDER),
        vote(5, 6, 0, CONTENDER, 'EG7RGfV8gKDAg7MWsMG6WVgq9qn1pbmN9XpWqTi2Gtpb'),
      ])
      renderAt('/contest/reza')
      const voters = await waitFor(() => {
        const card = document.querySelector<HTMLElement>('#contest-voters')
        expect(card?.querySelector(`[data-id="${voter(4)}"]`)).toBeInTheDocument()
        return card!
      })
      expect(shownVoters(voters)).toEqual([voter(1), voter(4)])
      expect(voters.textContent).toContain('Platform Explorer’s index')
      expect(voters.querySelector('[data-reports]')).toHaveAttribute('data-reports', 'pe')
    })

    it('reads every page, newest first, so a vote changed across a page boundary counts once', async () => {
      decide()
      const fillers = Array.from({ length: 146 }, (_, i) => vote(100 + i, 10 + i, 2))
      const all = [
        vote(1, 0, 1),
        vote(2, 1, 0, CONTENDER),
        ...fillers.slice(0, 98),
        vote(1, 200, 0, CONTENDER),
        vote(2, 201, 2),
        vote(3, 202, 0, CONTENDER),
        ...fillers.slice(98),
      ]
      expect(all).toHaveLength(151)
      const asked = serveVotes(all)
      renderAt('/contest/reza')
      const voters = await waitFor(() => {
        const card = document.querySelector<HTMLElement>('#contest-voters')
        expect(card?.querySelector(`[data-id="${voter(3)}"]`)).toBeInTheDocument()
        return card!
      })
      expect(shownVoters(voters)).toEqual([voter(2), voter(3)])
      expect(asked.map((u) => u.searchParams.get('page'))).toEqual(['1', '2'])
      for (const url of asked) {
        expect(url.searchParams.get('order')).toBe('desc')
        expect(url.searchParams.get('limit')).toBe('100')
      }
    })

    it('says so, with a retry, when a later page fails', async () => {
      decide()
      serveVotes(
        Array.from({ length: 150 }, (_, i) => vote(i + 1, i, 0, CONTENDER)),
        2,
      )
      renderAt('/contest/reza')
      const voters = await waitFor(() => {
        const card = document.querySelector<HTMLElement>('#contest-voters')
        expect(card?.querySelector('[role="alert"]')).toBeInTheDocument()
        return card!
      })
      expect(within(voters).getByRole('button', { name: /retry|try again/i })).toBeInTheDocument()
      expect(voters.querySelector('[data-entity="identity"]')).toBeNull()
    })

    it('fails rather than show part of a list longer than ten pages', async () => {
      decide()
      const asked = serveVotes(Array.from({ length: 1001 }, (_, i) => vote(i + 1, i, 2)))
      renderAt('/contest/reza')
      await waitFor(() => {
        const card = document.querySelector<HTMLElement>('#contest-voters')
        expect(card?.querySelector('[role="alert"]')).toBeInTheDocument()
      })
      expect(asked).toHaveLength(10)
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
