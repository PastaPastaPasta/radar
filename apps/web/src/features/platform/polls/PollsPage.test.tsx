import { cleanup, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { sdk } from '@/data/sdk'
import { DECISION_PROPOSALS } from '@/lib/well-known'
import { renderAt } from '../identity/test-utils'
import { pollProposal } from './subject'

afterEach(() => {
  vi.restoreAllMocks()
  cleanup()
  localStorage.clear()
})

describe('Polls page', () => {
  it('lists the polls of a custom window @NX-44', async () => {
    renderAt('/polls?range=custom&from=2026-11-01&to=2027-01-31')
    await waitFor(() => {
      expect(document.querySelector('#polls-list')).not.toBeNull()
      expect(document.querySelectorAll('#polls-list a[href^="/contest/"]').length).toBeGreaterThan(
        0,
      )
    })
  })
})

const PROPOSAL = '8JApAK1E4zAnZ5TvMiJRB6Mdg6j5VuYBZUDukLvaexT1'
const stamp = { source: 'sdk' as const, asOf: 1, fetchedAt: 1, proved: true }

describe('Decision proposal polls', () => {
  it('names a yes/no poll by its proposal title and links to the proposal', async () => {
    const asked: unknown[] = []
    const real = sdk.call.bind(sdk)
    vi.spyOn(sdk, 'call').mockImplementation(async (net, method, args, signal) => {
      if (method === 'voting.votePollsByEndDate') {
        return {
          ...stamp,
          data: [
            {
              timestampMs: Date.now() + 86_400_000,
              polls: [
                {
                  contractId: DECISION_PROPOSALS.contractId,
                  documentTypeName: DECISION_PROPOSALS.type,
                  indexName: '',
                  indexValues: [],
                  proposalId: PROPOSAL,
                },
              ],
            },
          ],
        }
      }
      if (method === 'documents.query') {
        asked.push(args)
        return { ...stamp, data: [{ id: PROPOSAL, data: { title: 'Is this a test?' } }] } as never
      }
      return real(net, method, args as never, signal)
    })
    renderAt('/polls?range=upcoming')
    await waitFor(() => {
      const link = document.querySelector<HTMLAnchorElement>(
        `#polls-list a[href^="/document/${DECISION_PROPOSALS.contractId}/proposal/${PROPOSAL}"]`,
      )
      expect(link?.textContent).toContain('Is this a test?')
    })
    expect(document.querySelector('#polls-list')?.textContent).toContain(
      'Decision proposal · yes/no',
    )
    expect(asked).toEqual([
      expect.objectContaining({
        contractId: DECISION_PROPOSALS.contractId,
        type: 'proposal',
        where: [['$id', 'in', [PROPOSAL]]],
      }),
    ])
  })
})

describe('pollProposal', () => {
  it('names the proposal document of a yes/no poll and nothing for a contest', () => {
    expect(
      pollProposal({
        contractId: 'C',
        documentTypeName: 'proposal',
        indexName: '',
        indexValues: [],
        proposalId: 'P',
      }),
    ).toEqual({ contract: 'C', type: 'proposal', id: 'P' })
    expect(
      pollProposal({
        contractId: 'C',
        documentTypeName: 'domain',
        indexName: 'parentNameAndLabel',
        indexValues: ['dash', 'x'],
      }),
    ).toBeUndefined()
  })
})
