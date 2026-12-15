import { queryOptions } from '@tanstack/react-query'
import type { NetworkId } from '@/lib/network'
import { mapSourced, stampOf, type Sourced } from '../envelope'
import type { Page } from '../page'
import type { PlatformTip } from '../sdk/queries'
import { peKeys } from '../query/keys'
import { dataClass, POLL_MS } from '../query/stale'
import { pe } from './client'
import type { PeQuery, PeRange, PeTimeframe } from './params'
import type { PeEpochDetail, PeStatus, PeValidator, PeVote } from './schemas'

const EPOCH_SETTLE_MS = 10 * 60_000

/** PE answers at most this many rows per call. */
const FULL_PAGE = 100
/** More pages than any network has validators or votes on one contest for; a runaway answer stops here. */
const MAX_FULL_PAGES = 10

/** Several pages read as one answer: the newest of their times, and a height only when there is one page. */
function joinPages<T>(answers: readonly Sourced<Page<T>>[]): Sourced<T[]> {
  const last = stampOf(answers[answers.length - 1]!)
  return {
    ...last,
    asOf: Math.max(...answers.map((a) => a.asOf)),
    fetchedAt: Math.max(...answers.map((a) => a.fetchedAt)),
    height: answers.length === 1 ? last.height : undefined,
    data: answers.flatMap((a) => a.data.items),
  }
}

/** Every page of a PE list, read in turn; a list longer than `MAX_FULL_PAGES` fails as `tooLong` rather than show part of it. */
async function readAll<T>(
  read: (page: number) => Promise<Sourced<Page<T>>>,
  tooLong: string,
): Promise<Sourced<T[]>> {
  const answers: Sourced<Page<T>>[] = []
  let count = 0
  let complete = false
  for (let page = 1; page <= MAX_FULL_PAGES && !complete; page++) {
    const answer = await read(page)
    answers.push(answer)
    count += answer.data.items.length
    complete =
      answer.data.items.length < FULL_PAGE ||
      (answer.data.total !== undefined && count >= answer.data.total)
  }
  if (!complete) throw new Error(tooLong)
  return joinPages(answers)
}

const params = (q: PeQuery): Record<string, string | number | boolean | undefined> => {
  const out: Record<string, string | number | boolean | undefined> = {}
  for (const [k, v] of Object.entries(q)) {
    out[k] = typeof v === 'object' ? [...v].sort().join(',') : v
  }
  return out
}

const list =
  <T>(resource: string, call: (net: NetworkId, q: PeQuery, signal?: AbortSignal) => Promise<T>) =>
  (net: NetworkId, q: PeQuery = {}) =>
    queryOptions({
      queryKey: peKeys(net, resource, params(q)),
      queryFn: ({ signal }) => call(net, q, signal),
      ...dataClass('index'),
    })

const child =
  <T>(
    resource: string,
    call: (net: NetworkId, id: string, q: PeQuery, signal?: AbortSignal) => Promise<T>,
    cls: 'index' | 'structural' = 'index',
  ) =>
  (net: NetworkId, id: string, q: PeQuery = {}) =>
    queryOptions({
      queryKey: peKeys(net, resource, { id, ...params(q) }),
      queryFn: ({ signal }) => call(net, id, q, signal),
      ...dataClass(cls),
    })

/** A named range keys by its name; a span by its ends, so a span that runs to now keeps its key as time moves. */
const rangeKey = (range: PeRange): Record<string, string | number | undefined> =>
  typeof range === 'string' ? { timeframe: range } : { from: range.from, to: range.to }

const series =
  <T>(
    resource: string,
    call: (net: NetworkId, range: PeRange, signal?: AbortSignal) => Promise<T>,
  ) =>
  (net: NetworkId, range: PeRange) =>
    queryOptions({
      queryKey: peKeys(net, resource, rangeKey(range)),
      queryFn: ({ signal }) => call(net, range, signal),
      ...dataClass('index'),
    })

export const peQueries = {
  status: (net: NetworkId) =>
    queryOptions({
      queryKey: peKeys(net, 'status'),
      queryFn: ({ signal }) => pe.status(net, signal),
      ...dataClass('index'),
    }),
  /**
   * One epoch's activity. `ended` says the epoch is over, so its counts no longer change: the answer is kept like any
   * other immutable one (persisted, never read again on focus) under a key of its own, apart from what was read while
   * the epoch ran. Platform Explorer trails the chain by a few blocks, so an answer read within `EPOCH_SETTLE_MS` of
   * the epoch's end is read once more.
   */
  epoch: (net: NetworkId, index?: number, ended = false) =>
    queryOptions({
      queryKey: peKeys(net, 'epoch', ended ? { index, ended } : { index }),
      queryFn: ({ signal }) => pe.epoch(net, index, signal),
      ...dataClass(ended ? 'immutable' : 'index'),
      ...(ended && {
        staleTime: ({ state }: { state: { data?: Sourced<PeEpochDetail> } }) =>
          state.data && state.data.fetchedAt - state.data.data.epoch.endTime < EPOCH_SETTLE_MS
            ? EPOCH_SETTLE_MS
            : Infinity,
      }),
    }),
  blocks: list('blocks', (n, q, sig) => pe.blocks(n, q, sig)),
  latestBlocks: (net: NetworkId, limit = 5) =>
    queryOptions({
      queryKey: peKeys(net, 'blocks-latest', { limit }),
      queryFn: ({ signal }) => pe.blocks(net, { limit, order: 'desc' }, signal),
      ...dataClass('latest'),
      refetchInterval: POLL_MS.peLatest,
    }),
  block: (net: NetworkId, hash: string) =>
    queryOptions({
      queryKey: peKeys(net, 'block', { hash: hash.toLowerCase() }),
      queryFn: ({ signal }) => pe.block(net, hash, signal),
      ...dataClass('index'),
    }),
  transactions: list('transactions', (n, q, sig) => pe.transactions(n, q, sig)),
  latestTransactions: (net: NetworkId, limit = 5) =>
    queryOptions({
      queryKey: peKeys(net, 'transactions-latest', { limit }),
      queryFn: ({ signal }) => pe.transactions(net, { limit, order: 'desc' }, signal),
      ...dataClass('latest'),
      refetchInterval: POLL_MS.peLatest,
    }),
  transaction: (net: NetworkId, hash: string) =>
    queryOptions({
      queryKey: peKeys(net, 'transaction', { hash: hash.toLowerCase() }),
      queryFn: ({ signal }) => pe.transaction(net, hash, signal),
      ...dataClass('index'),
    }),
  /** A dry run (Tenderdash CheckTx), not a broadcast. */
  verifyTransaction: (net: NetworkId, base64: string) =>
    queryOptions({
      queryKey: peKeys(net, 'transaction-verify', { base64 }),
      queryFn: ({ signal }) => pe.verifyTransaction(net, base64, signal),
      ...dataClass('live'),
      staleTime: Infinity,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      retry: false,
    }),
  identities: list('identities', (n, q, sig) => pe.identities(n, q, sig)),
  identity: (net: NetworkId, id: string) =>
    queryOptions({
      queryKey: peKeys(net, 'identity', { id }),
      queryFn: ({ signal }) => pe.identity(net, id, signal),
      ...dataClass('index'),
    }),
  identityTransactions: child('identity-transactions', (n, id, q, sig) =>
    pe.identityTransactions(n, id, q, sig),
  ),
  identityDataContracts: child('identity-data-contracts', (n, id, q, sig) =>
    pe.identityDataContracts(n, id, q, sig),
  ),
  identityDocuments: child('identity-documents', (n, id, q, sig) =>
    pe.identityDocuments(n, id, q, sig),
  ),
  identityTransfers: child('identity-transfers', (n, id, q, sig) =>
    pe.identityTransfers(n, id, q, sig),
  ),
  identityTokens: child('identity-tokens', (n, id, q, sig) => pe.identityTokens(n, id, q, sig)),
  activeIdentities: list('identities-active', (n, q, sig) => pe.activeIdentities(n, q, sig)),
  validators: list('validators', (n, q, sig) => pe.validators(n, q, sig)),
  /**
   * Every validator that proposed at least `min` blocks, all pages read. PE cannot sort validators by blocks, so a
   * ranking asks for those at or above a count enough of them reach, and sorts them itself.
   */
  validatorsWithBlocks: (net: NetworkId, min: number) =>
    queryOptions({
      queryKey: peKeys(net, 'validators-with-blocks', { min }),
      queryFn: async ({ signal }): Promise<Sourced<PeValidator[]>> => {
        const joined = await readAll(
          (page) =>
            pe.validators(net, { blocks_proposed_min: min, limit: FULL_PAGE, page }, signal),
          `More than ${MAX_FULL_PAGES} pages of validators reach ${min} blocks`,
        )
        // Offset pages can repeat a validator that moved while they were read; it counts once, at its larger figure.
        const byHash = new Map<string, PeValidator>()
        for (const v of joined.data) {
          const seen = byHash.get(v.proTxHash)
          if (!seen || (v.proposedBlocksAmount ?? 0) > (seen.proposedBlocksAmount ?? 0))
            byHash.set(v.proTxHash, v)
        }
        return { ...joined, data: [...byHash.values()] }
      },
      ...dataClass('index'),
    }),
  validator: (net: NetworkId, proTxHash: string) =>
    queryOptions({
      queryKey: peKeys(net, 'validator', { proTxHash: proTxHash.toLowerCase() }),
      queryFn: ({ signal }) => pe.validator(net, proTxHash, signal),
      ...dataClass('index'),
    }),
  validatorEarnings: (net: NetworkId, proTxHash: string, timeframe = '30d') =>
    queryOptions({
      queryKey: peKeys(net, 'validator-earnings', {
        proTxHash: proTxHash.toLowerCase(),
        timeframe,
      }),
      queryFn: ({ signal }) => pe.validatorEarnings(net, proTxHash, timeframe, signal),
      ...dataClass('index'),
    }),
  validatorBlocks: child('validator-blocks', (n, id, q, sig) => pe.validatorBlocks(n, id, q, sig)),
  validatorBlockStats: (net: NetworkId, proTxHash: string, timeframe: PeTimeframe) =>
    queryOptions({
      queryKey: peKeys(net, 'validator-block-stats', {
        proTxHash: proTxHash.toLowerCase(),
        timeframe,
      }),
      queryFn: ({ signal }) => pe.validatorBlockStats(net, proTxHash, timeframe, signal),
      ...dataClass('index'),
    }),
  validatorRewardStats: (net: NetworkId, proTxHash: string, timeframe: PeTimeframe) =>
    queryOptions({
      queryKey: peKeys(net, 'validator-reward-stats', {
        proTxHash: proTxHash.toLowerCase(),
        timeframe,
      }),
      queryFn: ({ signal }) => pe.validatorRewardStats(net, proTxHash, timeframe, signal),
      ...dataClass('index'),
    }),
  dataContracts: list('data-contracts', (n, q, sig) => pe.dataContracts(n, q, sig)),
  dataContract: (net: NetworkId, id: string) =>
    queryOptions({
      queryKey: peKeys(net, 'data-contract', { id }),
      queryFn: ({ signal }) => pe.dataContract(net, id, signal),
      ...dataClass('index'),
    }),
  dataContractTransactions: child('data-contract-transactions', (n, id, q, sig) =>
    pe.dataContractTransactions(n, id, q, sig),
  ),
  dataContractDocuments: child('data-contract-documents', (n, id, q, sig) =>
    pe.dataContractDocuments(n, id, q, sig),
  ),
  contractActivity: list('data-contracts-active', (n, q, sig) => pe.contractActivity(n, q, sig)),
  document: (
    net: NetworkId,
    id: string,
    q: { contractId?: string; documentTypeName?: string } = {},
  ) =>
    queryOptions({
      queryKey: peKeys(net, 'document', { id, contractId: q.contractId, type: q.documentTypeName }),
      queryFn: ({ signal }) => pe.document(net, id, q, signal),
      ...dataClass('index'),
    }),
  documentRevisions: child('document-revisions', (n, id, q, sig) =>
    pe.documentRevisions(n, id, q, sig),
  ),
  tokens: list('tokens', (n, q, sig) => pe.tokens(n, q, sig)),
  token: (net: NetworkId, id: string) =>
    queryOptions({
      queryKey: peKeys(net, 'token', { id }),
      queryFn: ({ signal }) => pe.token(net, id, signal),
      ...dataClass('index'),
    }),
  tokenTransitions: child('token-transitions', (n, id, q, sig) =>
    pe.tokenTransitions(n, id, q, sig),
  ),
  tokenHolders: child('token-holders', (n, id, q, sig) => pe.tokenHolders(n, id, q, sig)),
  tokenRating: list('tokens-rating', (n, q, sig) => pe.tokenRating(n, q, sig)),
  contestedResources: list('contested-resources', (n, q, sig) => pe.contestedResources(n, q, sig)),
  contestedResourcesStats: (net: NetworkId) =>
    queryOptions({
      queryKey: peKeys(net, 'contested-resources-stats'),
      queryFn: ({ signal }) => pe.contestedResourcesStats(net, signal),
      ...dataClass('index'),
    }),
  contestedResource: (net: NetworkId, values: readonly string[]) =>
    queryOptions({
      queryKey: peKeys(net, 'contested-resource', { value: JSON.stringify(values) }),
      queryFn: ({ signal }) => pe.contestedResource(net, values, signal),
      ...dataClass('index'),
    }),
  contestedResourceVotes: (net: NetworkId, values: readonly string[], q: PeQuery = {}) =>
    queryOptions({
      queryKey: peKeys(net, 'contested-resource-votes', {
        value: JSON.stringify(values),
        ...params(q),
      }),
      queryFn: ({ signal }) => pe.contestedResourceVotes(net, values, q, signal),
      ...dataClass('index'),
    }),
  /** Every vote on one contest, newest first. */
  contestedResourceAllVotes: (net: NetworkId, values: readonly string[]) =>
    queryOptions({
      queryKey: peKeys(net, 'contested-resource-all-votes', { value: JSON.stringify(values) }),
      queryFn: ({ signal }): Promise<Sourced<PeVote[]>> =>
        readAll(
          (page) =>
            pe.contestedResourceVotes(
              net,
              values,
              { limit: FULL_PAGE, order: 'desc', page },
              signal,
            ),
          `More than ${MAX_FULL_PAGES} pages of votes on this contest`,
        ),
      ...dataClass('index'),
    }),
  masternodeVotes: list('masternode-votes', (n, q, sig) => pe.masternodeVotes(n, q, sig)),
  platformAddresses: list('platform-addresses', (n, q, sig) => pe.platformAddresses(n, q, sig)),
  platformAddress: (net: NetworkId, address: string) =>
    queryOptions({
      queryKey: peKeys(net, 'platform-address', { address }),
      queryFn: ({ signal }) => pe.platformAddress(net, address, signal),
      ...dataClass('index'),
    }),
  platformAddressTransitions: child('platform-address-transitions', (n, id, q, sig) =>
    pe.platformAddressTransitions(n, id, q, sig),
  ),
  transactionsHistory: (net: NetworkId, range: PeRange, intervalsCount?: number) =>
    queryOptions({
      queryKey: peKeys(net, 'transactions-history', { ...rangeKey(range), intervalsCount }),
      queryFn: ({ signal }) => pe.transactionsHistory(net, range, intervalsCount, signal),
      ...dataClass('index'),
    }),
  gasHistory: series('gas-history', (n, t, sig) => pe.gasHistory(n, t, sig)),
  identitiesHistory: series('identities-history', (n, t, sig) => pe.identitiesHistory(n, t, sig)),
  /** When the network's first block was made: where an "all time" chart starts. */
  genesisTime: (net: NetworkId) =>
    queryOptions({
      queryKey: peKeys(net, 'genesis-time'),
      queryFn: async ({ signal }) =>
        mapSourced(
          await pe.blocks(net, { limit: 1, order: 'asc' }, signal),
          (page) => page.items[0]?.header.timestamp,
        ),
      ...dataClass('immutable'),
    }),
  avgBlockTimeHistory: (net: NetworkId) =>
    queryOptions({
      queryKey: peKeys(net, 'avg-block-time-history'),
      queryFn: ({ signal }) => pe.avgBlockTimeHistory(net, signal),
      ...dataClass('index'),
    }),
  transactionsStatistic: (net: NetworkId, range?: PeRange) =>
    queryOptions({
      queryKey: peKeys(net, 'transactions-statistic', range === undefined ? {} : rangeKey(range)),
      queryFn: ({ signal }) => pe.transactionsStatistic(net, range, signal),
      ...dataClass('index'),
    }),
  shieldedStatistic: series('shielded-statistic', (n, t, sig) => pe.shieldedStatistic(n, t, sig)),
  shieldedPool: (net: NetworkId) =>
    queryOptions({
      queryKey: peKeys(net, 'shielded-pool'),
      queryFn: ({ signal }) => pe.shieldedPool(net, signal),
      ...dataClass('index'),
    }),
  shieldHistory: series('shield-history', (n, t, sig) => pe.shieldHistory(n, t, sig)),
  unshieldHistory: series('unshield-history', (n, t, sig) => pe.unshieldHistory(n, t, sig)),
  search: (net: NetworkId, query: string) =>
    queryOptions({
      queryKey: peKeys(net, 'search', { query }),
      queryFn: ({ signal }) => pe.search(net, query, signal),
      ...dataClass('index'),
    }),
}

/** Platform Explorer's status as the Platform tip and epoch, for pages to show until the SDK's proof-checked one lands. */
export const peTipOf = (s: Sourced<PeStatus>): Sourced<PlatformTip> =>
  mapSourced(s, (d) => ({
    height: d.tenderdash.block.height,
    epoch: {
      number: d.epoch.number,
      firstBlockHeight: d.epoch.firstBlockHeight,
      startedAt: d.epoch.startTime,
    },
  }))
