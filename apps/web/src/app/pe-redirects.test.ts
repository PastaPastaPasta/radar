import { describe, expect, it } from 'vitest'
import { SITE_MAP } from '../features/entity'
import { createAppRouter } from '../router'
import { mayBePePath } from './pe-paths'
import { contestLabel, findPeRule, PE_RULES, peRedirect } from './pe-redirects'
import { createQueryClient } from './query-client'

const HASH = '9FA47B96FA20065706715DD54D1D67F354F89CD06358B004FB99DD7DA3E7EDE1'
const ID = 'GWRSAVFMjXx8HpQFaNJMqBV7MBgMK4br5UESsB4S31Ec'
const ADDR = 'dash1krma5z3ttj75la4m93xcndna9ullamq9y5e9n5rs'
const LOWER = HASH.toLowerCase()
const b64 = (values: unknown) => btoa(JSON.stringify(values))

const CASES: [string, Record<string, string>, ReturnType<typeof peRedirect>][] = [
  [`/transaction/${HASH}`, {}, { to: '/platform/tx/$hash', params: { hash: LOWER } }],
  ['/transactions', { page: '3' }, { to: '/platform/txs' }],
  ['/dataContracts', {}, { to: '/contracts' }],
  ['/dataContract/create', {}, { to: '/contracts/new' }],
  [`/dataContract/${ID}`, {}, { to: '/contract/$id', params: { id: ID } }],
  [
    `/dataContract/${ID}`,
    { tab: 'schema' },
    { to: '/contract/$id', params: { id: ID }, search: { tab: 'schema' } },
  ],
  [`/dataContract/${ID}`, { tab: 'bogus' }, { to: '/contract/$id', params: { id: ID } }],
  [
    `/document/${ID}`,
    { 'contract-id': ID, 'document-type-name': 'withdrawal' },
    { to: '/document/$contract/$type/$id', params: { contract: ID, type: 'withdrawal', id: ID } },
  ],
  [`/document/${ID}`, {}, null],
  [`/document/${ID}`, { 'contract-id': ID }, null],
  ['/contestedResources', {}, { to: '/contests' }],
  [
    `/contestedResource/${encodeURIComponent(b64(['dash', 'market']))}`,
    {},
    { to: '/contest/$label', params: { label: 'market' } },
  ],
  [
    `/contestedResource/${b64(['dash', 'market'])}`,
    { tab: 'abstain' },
    {
      to: '/contest/$label',
      params: { label: 'market' },
      search: { tab: 'votes', towards: 'abstain' },
    },
  ],
  [
    `/contestedResource/${b64(['dash', 'market'])}`,
    { tab: 'Locked' },
    {
      to: '/contest/$label',
      params: { label: 'market' },
      search: { tab: 'votes', towards: 'lock' },
    },
  ],
  [
    `/contestedResource/${b64(['dash', 'market'])}`,
    { tab: 'all_votes' },
    { to: '/contest/$label', params: { label: 'market' }, search: { tab: 'votes' } },
  ],
  [`/contestedResource/${b64(['other', 'market'])}`, {}, null],
  ['/contestedResource/!!!', {}, null],
  ['/masternodeVotes', {}, { to: '/votes' }],
  [
    `/validator/${HASH}`,
    {},
    { to: '/mn/$protx', params: { protx: LOWER }, search: { tab: 'platform' } },
  ],
  [`/platformAddress/${ADDR}`, {}, { to: '/platform-address/$addr', params: { addr: ADDR } }],
  ['/tokens/create', {}, { to: '/tokens/new' }],
  ['/developers/broadcast', {}, { to: '/tools/transition' }],
  [
    `/identity/${ID}`,
    { tab: 'dataContracts' },
    { to: '/identity/$id', params: { id: ID }, search: { tab: 'contracts' } },
  ],
  [`/identity/${ID}`, { tab: 'keys' }, null],
  [
    `/validator/${ID}`,
    {},
    { to: '/mn/$protx', params: { protx: ID }, search: { tab: 'platform' } },
  ],
  [`/transaction/${HASH}/`, {}, { to: '/platform/tx/$hash', params: { hash: LOWER } }],
  [`/transaction/${HASH}/extra`, {}, null],
  ['/transaction', {}, null],
  [`/platform/tx/${HASH}`, {}, null],
  [`/block/${HASH}`, {}, null],
  ['/blocks', {}, null],
  ['/', {}, null],
  ['/api', {}, null],
]

describe('peRedirect', () => {
  it.each(CASES)('%s %j', (path, query, expected) => {
    expect(peRedirect(path, query)).toEqual(expected)
  })

  it('loads the table for every address it redirects', () => {
    for (const [path, query, target] of CASES) {
      if (target) expect(mayBePePath(path, query), path).toBe(true)
    }
  })

  it('has a case for every rule', () => {
    const covered = new Set(CASES.filter(([, , t]) => t).map(([path]) => findPeRule(path)?.rule))
    for (const rule of PE_RULES) expect(covered.has(rule), rule.path).toBe(true)
  })
})

describe('contestLabel', () => {
  it('reads a URL-safe value with no padding', () => {
    expect(contestLabel(b64(['dash', 'ab']).replace(/=+$/, ''))).toBe('ab')
  })

  it('rejects anything but a DPNS pair', () => {
    expect(contestLabel(b64(['dash']))).toBeNull()
    expect(contestLabel(b64({ a: 1 }))).toBeNull()
    expect(contestLabel(b64(['dash', '']))).toBeNull()
  })
})

describe('the routes', () => {
  const router = createAppRouter(createQueryClient())
  const isRoute = (pathname: string) => {
    const [, params, found] = router.getMatchedRoutes(pathname)
    return found !== undefined && !('**' in params)
  }

  it.each(CASES.filter(([, , t]) => t))('%s lands on a Radar page', (path, query) => {
    const target = peRedirect(path, query)!
    const href = router.buildLocation({ to: target.to, params: target.params } as never).pathname
    expect(isRoute(href), href).toBe(true)
    expect(peRedirect(href, target.search ?? {})).toBeNull()
  })

  it.each(PE_RULES.filter((r) => !r.path.startsWith('identity/')))(
    'PE path $path does not shadow a Radar route',
    (rule) => {
      const sample = `/${rule.path.replace(/[:*]\w+/g, 'x')}`
      expect(isRoute(sample), sample).toBe(false)
    },
  )

  it.each(SITE_MAP.map((p) => p.path))('Radar page %s does not load the table', (path) => {
    expect(mayBePePath(path.replace(/\$\w+/g, 'x'), {})).toBe(false)
  })
})
