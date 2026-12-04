import { describe, expect, it } from 'vitest'
import { PE_NETWORKS, PLATFORM_API_GROUPS, peApiBase, peDocsUrl } from './platform-api'
import {
  PLATFORM_API_SAMPLES,
  PLATFORM_ENDPOINTS,
  curlCommand,
  endpointTitle,
  exampleUrl,
  filterEndpoints,
  pathParams,
  pathPattern,
  type PlatformEndpoint,
} from './platform-endpoints'

/**
 * The query parameters each PE handler reads from `request.query` at commit 77f0f26
 * (`packages/api/src/controllers/*.js`). Every PE route is here, and nothing else.
 */
const PE_QUERY: Readonly<Record<string, readonly string[]>> = {
  'GET /status': [],
  'GET /epoch': [],
  'GET /epoch/:index': [],
  'GET /rate': [],
  'GET /blocks': [
    'page',
    'limit',
    'order',
    'epoch_index_min',
    'epoch_index_max',
    'gas_min',
    'gas_max',
    'validator',
    'quorum',
    'height_min',
    'height_max',
    'tx_count_min',
    'tx_count_max',
    'timestamp_start',
    'timestamp_end',
  ],
  'GET /block/:hash': [],
  'GET /validator/:validator/blocks': ['page', 'limit', 'order'],
  'GET /blocks/proposerSchedule': ['page', 'limit'],
  'GET /blocks/avgBlockTime/history': ['timestamp_start', 'timestamp_end', 'intervalsCount'],
  'GET /transactions': [
    'owner',
    'page',
    'limit',
    'order',
    'orderBy',
    'status',
    'gas_min',
    'gas_max',
    'transaction_type',
    'batch_type',
    'timestamp_start',
    'timestamp_end',
    'token_name',
  ],
  'GET /transaction/:hash': [],
  'GET /transactions/duplicates': ['page', 'limit', 'order'],
  'GET /transactions/history': ['timestamp_start', 'timestamp_end', 'intervalsCount'],
  'GET /transactions/gas/history': ['timestamp_start', 'timestamp_end', 'intervalsCount'],
  'GET /transactions/statistic': ['timestamp_start', 'timestamp_end'],
  'POST /transaction/decode': [],
  'POST /transaction/verify': [],
  'POST /transaction/broadcast': [],
  'GET /waitForStateTransitionResult/:hash': [],
  'GET /identities': [
    'page',
    'limit',
    'order',
    'order_by',
    'tx_count_min',
    'tx_count_max',
    'documents_count_min',
    'documents_count_max',
    'data_contracts_min',
    'data_contracts_max',
    'balance_min',
    'balance_max',
    'identity_type',
  ],
  'GET /identity/:identifier': [],
  'GET /dpns/identity': ['dpns'],
  'GET /identities/active': ['timestamp_start', 'timestamp_end', 'page', 'limit', 'order'],
  'GET /identities/history': ['timestamp_start', 'timestamp_end', 'intervalsCount'],
  'GET /identity/:identifier/transactions': ['page', 'limit', 'order'],
  'GET /identity/:identifier/dataContracts': ['page', 'limit', 'order'],
  'GET /identity/:identifier/documents': [
    'page',
    'limit',
    'order',
    'document_type_name',
    'timestamp_start',
    'timestamp_end',
    'deleted',
  ],
  'GET /identity/:identifier/transfers': ['page', 'limit', 'order', 'type', 'hash'],
  'GET /identity/:identifier/withdrawals': ['order'],
  'GET /identity/:identifier/tokens': ['page', 'limit', 'order'],
  'GET /identity/:identifier/nonce': [],
  'GET /identity/:identifier/contract/:data_contract_id/nonce': [],
  'GET /dataContracts': [
    'page',
    'limit',
    'order',
    'order_by',
    'owner',
    'is_system',
    'with_tokens',
    'timestamp_start',
    'timestamp_end',
    'documents_count_min',
    'documents_count_max',
    'description',
    'keywords',
  ],
  'GET /dataContract/:identifier': [],
  'GET /dataContract/:identifier/raw': [],
  'GET /dataContract/:identifier/transactions': ['page', 'limit', 'order'],
  'GET /dataContracts/active': ['timestamp_start', 'timestamp_end', 'page', 'limit', 'order'],
  'GET /dataContracts/rating': ['page', 'limit', 'order', 'timestamp_start', 'timestamp_end'],
  'GET /dataContract/:identifier/documents': [
    'page',
    'limit',
    'order',
    'document_type_name',
    'owner',
    'revision_min',
    'revision_max',
    'timestamp_start',
    'timestamp_end',
  ],
  'GET /document/:identifier': ['document_type_name', 'contract_id'],
  'GET /document/:identifier/raw': ['document_type_name', 'contract_id'],
  'GET /document/:identifier/revisions': ['page', 'limit', 'order'],
  'GET /tokens': [
    'page',
    'limit',
    'order',
    'owner',
    'position',
    'contract_id',
    'token_name',
    'token_id',
  ],
  'GET /token/:identifier': [],
  'GET /token/:identifier/transitions': ['page', 'limit', 'order'],
  'GET /token/:identifier/holders': ['page', 'limit', 'order'],
  'GET /tokens/:name/info': ['page', 'limit', 'order'],
  'GET /tokens/rating': ['page', 'limit', 'order', 'timestamp_start', 'timestamp_end'],
  'GET /contestedResources': [
    'page',
    'limit',
    'order',
    'document_type_name',
    'contract_id',
    'voting_finished',
    'timestamp_start',
    'timestamp_end',
  ],
  'GET /contestedResources/stats': [],
  'GET /contestedResource/:resourceValue': [],
  'GET /contestedResource/:resourceValue/votes': [
    'choice',
    'page',
    'limit',
    'order',
    'pro_tx_hash',
  ],
  'GET /masternodes/votes': [
    'page',
    'limit',
    'order',
    'timestamp_start',
    'timestamp_end',
    'voter_identity',
    'towards_identity',
    'choice',
    'power',
  ],
  'GET /validators': [
    'page',
    'limit',
    'order',
    'order_by',
    'isActive',
    'isBanned',
    'owner',
    'blocks_proposed_min',
    'blocks_proposed_max',
    'last_proposed_block_height_min',
    'last_proposed_block_height_max',
    'last_proposed_block_timestamp_start',
    'last_proposed_block_timestamp_end',
    'last_proposed_block_hash',
  ],
  'GET /validator/:hash': [],
  'GET /validator/identity/:identifier': [],
  'GET /validator/:hash/stats': ['timestamp_start', 'timestamp_end', 'intervalsCount'],
  'GET /validator/:hash/rewards/stats': ['timestamp_start', 'timestamp_end', 'intervalsCount'],
  'GET /validator/:hash/income/stats': ['timestamp_start', 'timestamp_end', 'intervalsCount'],
  'GET /validator/:hash/epochs/stats': ['timestamp_start', 'timestamp_end', 'intervalsCount'],
  'GET /validator/:hash/earnings': ['timestamp_start', 'timestamp_end'],
  'GET /validator/:hash/quorums': [],
  'GET /quorums': [],
  'GET /quorums/current': [],
  'GET /quorum/:hash': [],
  'GET /quorum/info': ['quorumType', 'quorumHash'],
  'GET /platformAddresses': ['page', 'limit', 'order'],
  'GET /platformAddress/:platform_address/info': [],
  'GET /platformAddress/:platform_address/transitions': [
    'page',
    'limit',
    'order',
    'transaction_type',
  ],
  'POST /platformAddresses/info': [],
  'POST /platformAddresses/transitions': ['page', 'limit', 'order', 'transaction_type'],
  'GET /transactions/shielded/pool': [],
  'GET /transactions/shielded/statistic': ['timestamp_start', 'timestamp_end'],
  'GET /transactions/shield/history': ['timestamp_start', 'timestamp_end', 'intervalsCount'],
  'GET /transactions/unshield/history': ['timestamp_start', 'timestamp_end', 'intervalsCount'],
  'GET /transactions/input/history': ['timestamp_start', 'timestamp_end', 'intervalsCount'],
  'GET /transactions/output/history': ['timestamp_start', 'timestamp_end', 'intervalsCount'],
  'GET /search': ['query'],
}

const MAIN = 'https://api.pe.dashhq.org'
const byId = (id: string): PlatformEndpoint => PLATFORM_ENDPOINTS.find((e) => e.id === id)!

const routeOf = (e: PlatformEndpoint) => `${e.method} ${e.path}`

/** The endpoint a concrete request goes to; a fixed segment wins over a parameter, as in PE's router. */
function match(method: string, pathname: string): PlatformEndpoint | undefined {
  const hits = PLATFORM_ENDPOINTS.filter(
    (e) => e.method === method && pathPattern(e.path).test(pathname),
  )
  return hits.sort((a, b) => pathParams(a.path).length - pathParams(b.path).length)[0]
}

describe('the Platform API catalogue', () => {
  it('gives every endpoint a unique id and route, and every group at least one endpoint', () => {
    const ids = PLATFORM_ENDPOINTS.map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id).toMatch(/^[a-z][a-z0-9-]*$/)
    const routes = PLATFORM_ENDPOINTS.map(routeOf)
    expect(new Set(routes).size).toBe(routes.length)
    const groups = new Set(PLATFORM_API_GROUPS.map((g) => g.id))
    for (const e of PLATFORM_ENDPOINTS) expect(groups.has(e.group), e.id).toBe(true)
    for (const g of groups)
      expect(
        PLATFORM_ENDPOINTS.some((e) => e.group === g),
        g,
      ).toBe(true)
  })

  it('lists every PE route once, with exactly the query parameters its handler reads', () => {
    expect(PLATFORM_ENDPOINTS.map(routeOf).sort()).toEqual(Object.keys(PE_QUERY).sort())
    for (const e of PLATFORM_ENDPOINTS) {
      expect(e.path, e.id).toMatch(/^(\/([A-Za-z]+|:[A-Za-z_]+))+$/)
      expect([...e.query].sort(), e.id).toEqual([...PE_QUERY[routeOf(e)]!].sort())
      for (const r of e.required ?? []) expect(e.query, e.id).toContain(r)
      if (e.method === 'POST') expect(e.body, e.id).toBeDefined()
    }
  })

  it.each(PE_NETWORKS)(
    'has a %s example that fits its route for every endpoint that takes a value',
    (net) => {
      for (const e of PLATFORM_ENDPOINTS) {
        const url = exampleUrl(e, net)
        if (pathParams(e.path).length > 0 && e.id !== 'quorum') expect(url, e.id).not.toBeNull()
        if (url === null) continue
        const parsed = new URL(url)
        expect(parsed.origin, e.id).toBe(peApiBase(net))
        expect(url, e.id).not.toMatch(/[{}]/)
        expect(match(e.method, parsed.pathname)?.id, e.id).toBe(e.id)
        for (const key of parsed.searchParams.keys())
          expect(e.query, `${e.id} ${key}`).toContain(key)
        for (const r of e.required ?? [])
          expect(parsed.searchParams.has(r), `${e.id} ${r}`).toBe(true)
        if (e.body) {
          const body = curlCommand(e, net)!.split(" -d '")[1]!.slice(0, -1)
          expect(() => JSON.parse(body) as unknown, e.id).not.toThrow()
          expect(body, e.id).not.toMatch(/\{[a-zA-Z]+\}/)
        }
      }
    },
  )

  it('fills examples with the network own ids', () => {
    expect(exampleUrl(byId('identity'), 'mainnet')).toBe(
      `${MAIN}/identity/${PLATFORM_API_SAMPLES.mainnet.identity}`,
    )
    expect(exampleUrl(byId('identity'), 'testnet')).toBe(
      `https://api.testnet.pe.dashhq.org/identity/${PLATFORM_API_SAMPLES.testnet.identity}`,
    )
    expect(exampleUrl(byId('status'), 'mainnet')).toBe(`${MAIN}/status`)
    expect(exampleUrl(byId('quorum'), 'mainnet')).toBeNull()
  })

  it('has no URL on a devnet, where PE has no API', () => {
    expect(peApiBase('devnet-ruby')).toBeNull()
    for (const e of PLATFORM_ENDPOINTS) {
      expect(exampleUrl(e, 'devnet-ruby')).toBeNull()
      expect(curlCommand(e, 'devnet-ruby')).toBeNull()
    }
    expect(peDocsUrl('devnet-ruby')).toBe('https://pe.dashhq.org/api')
    expect(peDocsUrl('testnet')).toBe('https://testnet.pe.dashhq.org/api')
  })

  it('builds curl commands for GET and POST, quoted for a shell', () => {
    expect(curlCommand(byId('blocks'), 'mainnet')).toBe(`curl '${MAIN}/blocks?limit=10&order=desc'`)
    expect(curlCommand(byId('platform-addresses-info'), 'testnet')).toBe(
      `curl -X POST 'https://api.testnet.pe.dashhq.org/platformAddresses/info' -H 'content-type: application/json' -d '{"addresses":["${PLATFORM_API_SAMPLES.testnet.address}"]}'`,
    )
    const quoted = { ...byId('search'), example: "/search?query=it's" }
    expect(curlCommand(quoted, 'mainnet')).toBe(`curl '${MAIN}/search?query=it'\\''s'`)
  })

  it('matches a route with its parameters and nothing longer', () => {
    const re = pathPattern('/identity/:identifier/transactions')
    expect(re.test('/identity/abc/transactions')).toBe(true)
    expect(re.test('/identity/abc/def/transactions')).toBe(false)
    expect(re.test('/identity/abc/transactions/x')).toBe(false)
    expect(pathParams('/identity/:identifier/contract/:data_contract_id/nonce')).toEqual([
      'identifier',
      'data_contract_id',
    ])
  })

  it('filters by every word, across path, parameters and description', () => {
    const describe = (e: PlatformEndpoint) => (e.id === 'token-holders' ? 'balances' : '')
    const ids = (q?: string) => filterEndpoints(PLATFORM_ENDPOINTS, q, describe).map((e) => e.id)
    expect(ids()).toHaveLength(PLATFORM_ENDPOINTS.length)
    expect(ids('   ')).toHaveLength(PLATFORM_ENDPOINTS.length)
    expect(ids('token holders')).toEqual(['token-holders'])
    expect(ids('BALANCES')).toEqual(['token-holders'])
    expect(ids('voter_identity')).toEqual(['masternode-votes'])
    expect(ids('post platformaddresses')).toEqual([
      'platform-addresses-info',
      'platform-addresses-transitions',
    ])
    expect(ids('nothing-like-this')).toEqual([])
    expect(endpointTitle(byId('verify'))).toBe('POST /transaction/verify')
  })
})
