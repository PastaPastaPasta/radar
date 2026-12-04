import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { pe } from '@/data/pe/client'
import { rate } from '@/data/rate/client'
import {
  PLATFORM_ENDPOINTS,
  pathParams,
  pathPattern,
  type PlatformEndpoint,
} from '@/features/tools/api/platform-endpoints'
import { server } from '@/test/server'

const MAIN = 'https://api.pe.dashhq.org'

/** The catalogued endpoint a request goes to; a fixed segment wins over a parameter, as in PE's router. */
function match(method: string, pathname: string): PlatformEndpoint | undefined {
  const hits = PLATFORM_ENDPOINTS.filter(
    (e) => e.method === method && pathPattern(e.path).test(pathname),
  )
  return hits.sort((a, b) => pathParams(a.path).length - pathParams(b.path).length)[0]
}

type Call = (signal: AbortSignal) => Promise<unknown>

const ID = 'Ha8HVinKmgq8oDAFHnsbF7mPE3rtzf4rwYzxRSPDf1RN'
const HASH = '2D80CA81D3CE72365889060A9C5DCC30B04E7075F589552739188ECAC01B01D0'

/** One call of every method of Radar's PE client. A new method fails the test until it is listed here. */
const CLIENT_CALLS: Record<keyof typeof pe, Call> = {
  status: (s) => pe.status('mainnet', s),
  epoch: (s) => Promise.allSettled([pe.epoch('mainnet', undefined, s), pe.epoch('mainnet', 89, s)]),
  blocks: (s) => pe.blocks('mainnet', {}, s),
  block: (s) => pe.block('mainnet', HASH, s),
  transactions: (s) => pe.transactions('mainnet', {}, s),
  transaction: (s) => pe.transaction('mainnet', HASH, s),
  identities: (s) => pe.identities('mainnet', {}, s),
  identity: (s) => pe.identity('mainnet', ID, s),
  identityTransactions: (s) => pe.identityTransactions('mainnet', ID, {}, s),
  identityDataContracts: (s) => pe.identityDataContracts('mainnet', ID, {}, s),
  identityDocuments: (s) => pe.identityDocuments('mainnet', ID, {}, s),
  identityTransfers: (s) => pe.identityTransfers('mainnet', ID, {}, s),
  identityTokens: (s) => pe.identityTokens('mainnet', ID, {}, s),
  activeIdentities: (s) => pe.activeIdentities('mainnet', {}, s),
  validators: (s) => pe.validators('mainnet', {}, s),
  validator: (s) => pe.validator('mainnet', HASH, s),
  validatorBlocks: (s) => pe.validatorBlocks('mainnet', HASH, {}, s),
  validatorEarnings: (s) => pe.validatorEarnings('mainnet', HASH, '30d', s),
  validatorBlockStats: (s) => pe.validatorBlockStats('mainnet', HASH, '24h', s),
  validatorRewardStats: (s) => pe.validatorRewardStats('mainnet', HASH, '24h', s),
  dataContracts: (s) => pe.dataContracts('mainnet', {}, s),
  dataContract: (s) => pe.dataContract('mainnet', ID, s),
  dataContractTransactions: (s) => pe.dataContractTransactions('mainnet', ID, {}, s),
  dataContractDocuments: (s) => pe.dataContractDocuments('mainnet', ID, {}, s),
  contractActivity: (s) => pe.contractActivity('mainnet', {}, s),
  document: (s) => pe.document('mainnet', ID, {}, s),
  documentRevisions: (s) => pe.documentRevisions('mainnet', ID, {}, s),
  tokens: (s) => pe.tokens('mainnet', {}, s),
  token: (s) => pe.token('mainnet', ID, s),
  tokenTransitions: (s) => pe.tokenTransitions('mainnet', ID, {}, s),
  tokenHolders: (s) => pe.tokenHolders('mainnet', ID, {}, s),
  tokenRating: (s) => pe.tokenRating('mainnet', {}, s),
  contestedResources: (s) => pe.contestedResources('mainnet', {}, s),
  contestedResourcesStats: (s) => pe.contestedResourcesStats('mainnet', s),
  contestedResource: (s) => pe.contestedResource('mainnet', ['dash', 'market'], s),
  contestedResourceVotes: (s) => pe.contestedResourceVotes('mainnet', ['dash', 'market'], {}, s),
  masternodeVotes: (s) => pe.masternodeVotes('mainnet', {}, s),
  platformAddresses: (s) => pe.platformAddresses('mainnet', {}, s),
  platformAddress: (s) => pe.platformAddress('mainnet', 'dash1abc', s),
  platformAddressTransitions: (s) => pe.platformAddressTransitions('mainnet', 'dash1abc', {}, s),
  transactionsHistory: (s) => pe.transactionsHistory('mainnet', '24h', undefined, s),
  gasHistory: (s) => pe.gasHistory('mainnet', '24h', s),
  identitiesHistory: (s) => pe.identitiesHistory('mainnet', '24h', s),
  avgBlockTimeHistory: (s) => pe.avgBlockTimeHistory('mainnet', s),
  transactionsStatistic: (s) => pe.transactionsStatistic('mainnet', undefined, s),
  shieldedStatistic: (s) => pe.shieldedStatistic('mainnet', '24h', s),
  shieldedPool: (s) => pe.shieldedPool('mainnet', s),
  shieldHistory: (s) => pe.shieldHistory('mainnet', '24h', s),
  unshieldHistory: (s) => pe.unshieldHistory('mainnet', '24h', s),
  search: (s) => pe.search('mainnet', 'dash', s),
  verifyTransaction: (s) => pe.verifyTransaction('mainnet', 'AAAA', s),
}

describe("the catalogue and Radar's PE client", () => {
  it('lists every request Radar makes, and marks exactly those as read by Radar', async () => {
    const seen: { method: string; url: URL }[] = []
    server.use(
      http.all(`${MAIN}/*`, ({ request }) => {
        seen.push({ method: request.method, url: new URL(request.url) })
        return HttpResponse.json({ error: 'test' }, { status: 418 })
      }),
    )
    expect(Object.keys(CLIENT_CALLS).sort()).toEqual(Object.keys(pe).sort())
    const called = new Set<string>()
    const calls: [string, Call][] = [
      ...Object.entries(CLIENT_CALLS),
      ['rate.usd', (s) => rate.usd(s)],
    ]
    for (const [name, call] of calls) {
      const before = seen.length
      await call(new AbortController().signal).catch(() => undefined)
      expect(seen.length, name).toBeGreaterThan(before)
      for (const { method, url } of seen.slice(before)) {
        const hit = match(method, url.pathname)
        expect(hit, `${name}: ${method} ${url.pathname}`).toBeDefined()
        called.add(hit!.id)
      }
    }
    const marked = PLATFORM_ENDPOINTS.filter((e) => e.radar).map((e) => e.id)
    expect([...called].sort()).toEqual(marked.sort())
  })
})
