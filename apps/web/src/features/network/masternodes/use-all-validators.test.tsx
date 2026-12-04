import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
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
