import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { buildEvoRows, matchesValues } from '@/data/masternodes/platform'
import type { MnRow } from '@/data/masternodes/rows'
import { peQueries } from '@/data/pe/queries'
import { server } from '@/test/server'
import { useAllValidators } from './use-all-validators'

const row = (n: number) => ({ proTxHash: n.toString(16).padStart(64, '0'), isActive: false })

function wrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return { client, Wrapper }
}

/** Platform Explorer's whole list, `total` its count (`-1` for none), answering 503 while `down` says so. */
function wholeList(rows: ReturnType<typeof row>[], total: number) {
  const state = { down: false, asked: [] as string[] }
  server.use(
    http.get('https://api.pe.dashhq.org/validators', ({ request }) => {
      const url = new URL(request.url)
      state.asked.push(url.search)
      if (state.down) return HttpResponse.json({ error: 'down' }, { status: 503 })
      const page = Number(url.searchParams.get('page'))
      return HttpResponse.json({
        resultSet: rows.slice((page - 1) * 100, page * 100),
        pagination: { page, limit: 100, total },
      })
    }),
  )
  return state
}

describe('Platform Explorer’s whole list of validators @PE-22', () => {
  it('reads every validator a page at a time, active or not, and is done once it holds them all', async () => {
    const list = wholeList(
      Array.from({ length: 150 }, (_, i) => row(i + 1)),
      150,
    )
    const { Wrapper } = wrapper()
    const { result } = renderHook(() => useAllValidators('mainnet', true), { wrapper: Wrapper })
    await waitFor(() => expect(result.current.state).toBe('done'))
    expect(result.current.items).toHaveLength(150)
    expect(list.asked.some((q) => new URLSearchParams(q).has('isActive'))).toBe(false)
  })

  it('keeps the rows it read, and stays done, when a refresh fails', async () => {
    const list = wholeList([row(1), row(2)], 2)
    const { client, Wrapper } = wrapper()
    const { result } = renderHook(() => useAllValidators('mainnet', true), { wrapper: Wrapper })
    await waitFor(() => expect(result.current.state).toBe('done'))
    list.down = true
    await client.refetchQueries()
    await waitFor(() => expect(list.asked.length).toBeGreaterThan(1))
    expect(result.current.state).toBe('done')
    expect(result.current.items).toHaveLength(2)
    expect(result.current.failed).toEqual([])
  })

  it('takes a short page with no total as the end, and a full one as a list cut short', async () => {
    wholeList([row(1)], -1)
    const short = wrapper()
    const a = renderHook(() => useAllValidators('mainnet', true), { wrapper: short.Wrapper })
    await waitFor(() => expect(a.result.current.state).toBe('done'))
    server.resetHandlers()
    wholeList(
      Array.from({ length: 100 }, (_, i) => row(i + 1)),
      -1,
    )
    const full = wrapper()
    const b = renderHook(() => useAllValidators('mainnet', true), { wrapper: full.Wrapper })
    await waitFor(() => expect(b.result.current.state).toBe('partial'))
  })

  it('fails when a page fails with nothing read before', async () => {
    const list = wholeList([row(1)], 1)
    list.down = true
    const { Wrapper } = wrapper()
    const { result } = renderHook(() => useAllValidators('mainnet', true), { wrapper: Wrapper })
    await waitFor(() => expect(result.current.state).toBe('error'))
    expect(result.current.failed).toHaveLength(1)
  })
})

describe('the active list and the whole list, read at different times @PE-22', () => {
  const hex = (n: number) => n.toString(16).padStart(64, '0')
  const evo = (n: number) =>
    ({ protx: hex(n), type: 'evo', status: 'enabled', service: null }) as unknown as MnRow
  const ACTIVE = { isActive: true, limit: 100 } as const

  /** Platform Explorer, answering for `isActive=true`, `isActive=false` or neither from one record of who is active. */
  function platformExplorer(active: Set<number>) {
    server.use(
      http.get('https://api.pe.dashhq.org/validators', ({ request }) => {
        const url = new URL(request.url)
        const want = url.searchParams.get('isActive')
        const all = [1, 2, 3].map((n) => ({
          proTxHash: hex(n).toUpperCase(),
          isActive: active.has(n),
          proposedBlocksAmount: 100 * n + 400,
        }))
        const rows = all.filter((v) => want === null || String(v.isActive) === want)
        return HttpResponse.json({
          resultSet: rows,
          pagination: { page: 1, limit: 100, total: rows.length },
        })
      }),
    )
  }

  /** The Platform view's join: the active list, and the whole list for the totals. */
  function useJoined() {
    const validators = useQuery(peQueries.validators('mainnet', ACTIVE))
    const all = useAllValidators('mainnet', true)
    const rows = buildEvoRows([evo(1), evo(2), evo(3)], {
      validators: validators.data?.data.items,
      records: all.items,
    })
    return { rows, state: all.state, activeAt: validators.dataUpdatedAt }
  }

  it('keeps the totals of an evonode that leaves the set when only the active list is read again', async () => {
    const active = new Set([1, 2])
    platformExplorer(active)
    const { client, Wrapper } = wrapper()
    const { result } = renderHook(useJoined, { wrapper: Wrapper })
    await waitFor(() => {
      expect(result.current.state).toBe('done')
      expect(result.current.activeAt).toBeGreaterThan(0)
    })
    const before = result.current.activeAt
    active.delete(1)
    await client.refetchQueries({ queryKey: peQueries.validators('mainnet', ACTIVE).queryKey })
    await waitFor(() => expect(result.current.activeAt).toBeGreaterThan(before))
    const one = result.current.rows.find((e) => e.protx === hex(1))!
    expect(one.state).toBe('queued')
    expect(result.current.state).toBe('done')
    for (const e of result.current.rows)
      expect(e.validator?.proposedBlocksAmount).toBeGreaterThan(0)
    expect(
      result.current.rows
        .filter((e) => matchesValues(e, { blocks: { min: 100 } }))
        .map((e) => e.protx),
    ).toEqual([hex(1), hex(2), hex(3)])
  })
})
