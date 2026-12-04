import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { peQueries } from '@/data/pe/queries'
import type { PeEpochDetail } from '@/data/pe/schemas'
import { I18nProvider, i18n } from '@/i18n'
import { fixtureBody } from '@/test/fixtures/load'
import { renderInRouter, stamp } from '@/ui/test-utils'
import { EpochActivity } from './EpochActivity'

async function renderWithEpochZero(index: number | undefined) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const body = await fixtureBody<PeEpochDetail>('pe', 'mainnet', 'epoch__86')
  client.setQueryData(peQueries.epoch('mainnet', 0).queryKey, {
    ...stamp({ source: 'pe', asOf: Date.now(), fetchedAt: Date.now() }),
    data: { ...body, epoch: { ...body.epoch, number: 0 }, totalTxCount: 4242 },
  })
  await renderInRouter(
    <QueryClientProvider client={client}>
      <I18nProvider i18n={i18n}>
        <EpochActivity index={index} current />
      </I18nProvider>
    </QueryClientProvider>,
  )
  return document.getElementById('epoch-activity')!
}

describe('EpochActivity', () => {
  it('shows no cached figures while the epoch’s number is unknown @G11', async () => {
    const card = await renderWithEpochZero(undefined)
    expect(card).toHaveAttribute('data-state', 'loading')
    expect(card).not.toHaveTextContent('4,242')
    expect(screen.queryByText('Transitions')).toBeNull()
  })

  it('shows the cached figures once the number is known @G11', async () => {
    const card = await renderWithEpochZero(0)
    expect(card).toHaveAttribute('data-state', 'ready')
    expect(card).toHaveTextContent('4,242')
  })
})
