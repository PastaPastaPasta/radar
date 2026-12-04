/** Where a Platform Explorer address lands on Radar: a route, its params and the search it reads. */
export interface PeTarget {
  to: string
  params?: Record<string, string>
  search?: Record<string, string>
}

type Query = Record<string, unknown>
type MapTarget = (args: string[], query: Query) => PeTarget | null

interface PeRule {
  /** The PE path: literal segments and `:name` for any one segment. */
  path: string
  map: MapTarget
}

const DPNS_PARENT = 'dash'
const CONTRACT_TABS = new Set(['transactions', 'documents', 'tokens', 'schema', 'groups'])
const CONTEST_TABS: Partial<Record<string, Record<string, string>>> = {
  all_votes: { tab: 'votes' },
  towards_identity: { tab: 'votes' },
  abstain: { tab: 'votes', towards: 'abstain' },
  locked: { tab: 'votes', towards: 'lock' },
}

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined

/** PE matches its `tab` without regard to case. */
const tabOf = (q: Query): string | undefined => text(q.tab)?.toLowerCase()

/** PE writes hashes in upper case; Radar's own links use lower case. */
const hex = (value: string): string => (/^[0-9a-f]{64}$/i.test(value) ? value.toLowerCase() : value)

const fixed =
  (to: string): MapTarget =>
  () => ({ to })

/** PE's contested-resource segment is base64 JSON of the index values; a DPNS name is `["dash", label]`. */
export function contestLabel(encoded: string): string | null {
  try {
    const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
    const values: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    if (!Array.isArray(values) || values.length !== 2) return null
    const [parent, label] = values as unknown[]
    return parent === DPNS_PARENT ? (text(label) ?? null) : null
  } catch {
    return null
  }
}

/**
 * Every page of PE's router (pshenmic/platform-explorer `packages/frontend/src/app`) whose path does not already mean
 * the same thing on Radar. A row that returns null has no Radar page and falls through to Not found. PE's `/`, `/api`,
 * `/block/<hash>` and `/blocks` keep Radar's meaning (Radar home, census API, Core blocks); `/identities`,
 * `/identity/<id>`, `/tokens`, `/token/<id>` and `/validators` are already the same path.
 */
export const PE_RULES: readonly PeRule[] = [
  {
    path: 'transaction/:hash',
    map: ([hash]) => ({ to: '/platform/tx/$hash', params: { hash: hex(hash!) } }),
  },
  { path: 'transactions', map: fixed('/platform/txs') },
  { path: 'dataContracts', map: fixed('/contracts') },
  { path: 'dataContract/create', map: fixed('/contracts/new') },
  {
    path: 'dataContract/:id',
    map: ([id], q) => {
      const tab = tabOf(q)
      return {
        to: '/contract/$id',
        params: { id: id! },
        ...(tab && CONTRACT_TABS.has(tab) && { search: { tab } }),
      }
    },
  },
  {
    path: 'document/:id',
    map: ([id], q) => {
      const contract = text(q['contract-id'])
      const type = text(q['document-type-name'])
      return contract && type
        ? { to: '/document/$contract/$type/$id', params: { contract, type, id: id! } }
        : null
    },
  },
  { path: 'contestedResources', map: fixed('/contests') },
  {
    path: 'contestedResource/:value',
    map: ([value], q) => {
      const label = contestLabel(value!)
      if (!label) return null
      const search = CONTEST_TABS[tabOf(q) ?? '']
      return { to: '/contest/$label', params: { label }, ...(search && { search }) }
    },
  },
  { path: 'masternodeVotes', map: fixed('/votes') },
  {
    path: 'validator/:hash',
    map: ([protx]) => ({
      to: '/mn/$protx',
      params: { protx: hex(protx!) },
      search: { tab: 'platform' },
    }),
  },
  {
    path: 'platformAddress/:addr',
    map: ([addr]) => ({ to: '/platform-address/$addr', params: { addr: addr! } }),
  },
  { path: 'tokens/create', map: fixed('/tokens/new') },
  { path: 'developers/broadcast', map: fixed('/tools/transition') },
  {
    path: 'identity/:id',
    map: ([id], q) =>
      tabOf(q) === 'datacontracts'
        ? { to: '/identity/$id', params: { id: id! }, search: { tab: 'contracts' } }
        : null,
  },
]

function decode(segment: string): string {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

function match(pattern: string, segments: string[]): string[] | null {
  const parts = pattern.split('/')
  const args: string[] = []
  for (const [i, part] of parts.entries()) {
    const segment = segments[i]
    if (segment === undefined) return null
    if (part.startsWith(':')) args.push(segment)
    else if (part !== segment) return null
  }
  return segments.length === parts.length ? args : null
}

/** The PE rule a path matches and the segments it captured, or null when the path is not one of PE's. */
export function findPeRule(pathname: string): { rule: PeRule; args: string[] } | null {
  const segments = pathname.split('/').filter(Boolean).map(decode)
  for (const rule of PE_RULES) {
    const args = match(rule.path, segments)
    if (args) return { rule, args }
  }
  return null
}

/** The Radar page for a Platform Explorer address, or null when the path is not PE's or Radar has no such page. */
export function peRedirect(pathname: string, query: Query): PeTarget | null {
  const found = findPeRule(pathname)
  return found ? found.rule.map(found.args, query) : null
}
