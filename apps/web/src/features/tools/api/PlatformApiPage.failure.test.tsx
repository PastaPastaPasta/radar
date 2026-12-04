import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type * as chunkRecovery from '@/lib/chunk-recovery'
import { reloadForChunk } from '@/lib/chunk-recovery'
import type * as platformApi from './platform-api'
import { loadPlatformApiCatalogue } from './platform-api'
import { renderAt } from '../test-utils'

const CHUNK = new Error(
  'Failed to fetch dynamically imported module: /assets/platform-endpoints.js',
)

vi.mock('./platform-api', async (original) => ({
  ...(await original<typeof platformApi>()),
  loadPlatformApiCatalogue: vi.fn(),
  loadedPlatformApiCatalogue: () => undefined,
}))

vi.mock('@/lib/chunk-recovery', async (original) => ({
  ...(await original<typeof chunkRecovery>()),
  reloadForChunk: vi.fn(() => true),
}))

const load = vi.mocked(loadPlatformApiCatalogue)
const real = () => import('./platform-endpoints')

afterEach(() => {
  load.mockReset()
  vi.mocked(reloadForChunk).mockReset()
})

describe('the Platform API page when its endpoint list fails to load', () => {
  it('says the list did not load and reloads the page for a missing chunk @PE-39', async () => {
    load.mockRejectedValue(CHUNK)
    vi.mocked(reloadForChunk).mockReturnValue(true)
    const user = userEvent.setup()
    renderAt('/api/platform')
    await screen.findByText("The endpoint list didn't load.")
    expect(document.querySelector('[data-endpoint]')).toBeNull()
    expect(document.querySelector('[data-pe-loading]')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(reloadForChunk).toHaveBeenCalledTimes(1)
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('asks for the list again when the page may not reload, and shows it @PE-39', async () => {
    load.mockRejectedValueOnce(CHUNK).mockImplementation(real)
    vi.mocked(reloadForChunk).mockReturnValue(false)
    const user = userEvent.setup()
    renderAt('/api/platform')
    await screen.findByText("The endpoint list didn't load.")
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(reloadForChunk).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(document.querySelector('[data-endpoint]')).not.toBeNull())
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('asks again without reloading after a failure that is not a missing chunk @PE-39', async () => {
    load.mockRejectedValueOnce(new Error('boom')).mockImplementation(real)
    const user = userEvent.setup()
    renderAt('/api/platform')
    await screen.findByText("The endpoint list didn't load.")
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(document.querySelector('[data-endpoint]')).not.toBeNull())
    expect(reloadForChunk).not.toHaveBeenCalled()
  })
})
