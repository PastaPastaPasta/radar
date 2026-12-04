import { msg } from '@lingui/core/macro'
import type { MessageDescriptor } from '@lingui/core'
import { endpoint } from '@/data/endpoints'
import type { NetworkId } from '@/lib/network'

export const PE_REPO = 'https://github.com/pshenmic/platform-explorer'
export const PE_ISSUES = `${PE_REPO}/issues`

const PE_DOCS: Readonly<Record<'mainnet' | 'testnet', string>> = {
  mainnet: 'https://pe.dashhq.org/api',
  testnet: 'https://testnet.pe.dashhq.org/api',
}

export const PE_NETWORKS = ['mainnet', 'testnet'] as const
export type PeNetwork = (typeof PE_NETWORKS)[number]

export const isPeNetwork = (net: NetworkId): net is PeNetwork =>
  (PE_NETWORKS as readonly string[]).includes(net)

/** Platform Explorer's API on `net`, or null where it has none (devnets). */
export const peApiBase = (net: NetworkId): string | null => endpoint(net, 'pe')

/** Platform Explorer's own API documentation for `net`, mainnet's on a devnet. */
export const peDocsUrl = (net: NetworkId): string => PE_DOCS[isPeNetwork(net) ? net : 'mainnet']

export type PlatformApiGroup =
  | 'status'
  | 'blocks'
  | 'transactions'
  | 'identities'
  | 'contracts'
  | 'documents'
  | 'tokens'
  | 'contested'
  | 'validators'
  | 'addresses'
  | 'shielded'
  | 'search'

export const PLATFORM_API_GROUPS: readonly { id: PlatformApiGroup; title: MessageDescriptor }[] = [
  { id: 'status', title: msg`Status and epochs` },
  { id: 'blocks', title: msg`Blocks` },
  { id: 'transactions', title: msg`Transactions` },
  { id: 'identities', title: msg`Identities` },
  { id: 'contracts', title: msg`Data contracts` },
  { id: 'documents', title: msg`Documents` },
  { id: 'tokens', title: msg`Tokens` },
  { id: 'contested', title: msg`Contested resources and votes` },
  { id: 'validators', title: msg`Validators and quorums` },
  { id: 'addresses', title: msg`Platform addresses` },
  { id: 'shielded', title: msg`Shielded pool` },
  { id: 'search', title: msg`Search` },
]

/** Live ids an example URL is filled with, one set per network. */
export interface PlatformApiSamples {
  epoch: string
  block: string
  validator: string
  validatorIdentity: string
  tx: string
  identity: string
  dpns: string
  contract: string
  contractOwner: string
  document: string
  documentType: string
  token: string
  tokenName: string
  contested: string
  address: string
  quorum: string
  quorumType: string
}

export type SampleKey = keyof PlatformApiSamples

export const PLATFORM_API_SAMPLES: Readonly<Record<PeNetwork, PlatformApiSamples>> = {
  mainnet: {
    epoch: '89',
    block: '3570028D2097CEC4FD183AD1E4252755353048F60B10F4194527D5BEEBC252A3',
    validator: '2D80CA81D3CE72365889060A9C5DCC30B04E7075F589552739188ECAC01B01D0',
    validatorIdentity: '44dFVVw8kHts2Uc3kq51smEuWJna5KCgDPguSdbcKrPq',
    tx: '9FA47B96FA20065706715DD54D1D67F354F89CD06358B004FB99DD7DA3E7EDE1',
    identity: 'Ha8HVinKmgq8oDAFHnsbF7mPE3rtzf4rwYzxRSPDf1RN',
    dpns: 'MascaSimo.dash',
    contract: 'GWRSAVFMjXx8HpQFaNJMqBV7MBgMK4br5UESsB4S31Ec',
    contractOwner: 'CFfgyqMohQ7eJqqwXcbSgwp35AaodNBcF3kHg1qUc6xX',
    document: 'EGNAnpFCGaSoZD5gJsVLmQU83MkuDFkjkyzRvXFQNxEV',
    documentType: 'domain',
    token: 'AxAYWyXV6mrm8Sq7vc7wEM18wtL8a8rgj64SM3SDmzsB',
    tokenName: 'DUFF',
    contested: 'WyJkYXNoIiwibWFya2V0Il0=',
    address: 'dash1krvqf5wrjr4cyj9agx589gg9a9aq3cqqpcppmpg6',
    quorum: '00000000000000068C9E8BF7F6E9E340164099AAD1F38FFF46898C08006A4FFC',
    quorumType: '4',
  },
  testnet: {
    epoch: '10000',
    block: 'A93C55F1BFBF049AF0412CAA0970A14CA637EB04BA994D64B1C181EEAFE5F69D',
    validator: '05B687978344FA2433B2AA99D41F643E2D8581A789CDC23084889CECA5244EA8',
    validatorIdentity: 'PJUBWbXWmzEYCs99rAAbnCiHRzrnhKLQrXbmSsuPBYB',
    tx: '9886D2F8ACA03721DC8140FC4206236C0D7566C6F76664A52B1BCEB4AEB62BF4',
    identity: '4hUrroaDe281iaMpW6KL5yR2V6LFsUiY6tFFFnMY5c2t',
    dpns: 'syncmove7q2x.dash',
    contract: 'GWRSAVFMjXx8HpQFaNJMqBV7MBgMK4br5UESsB4S31Ec',
    contractOwner: 'GExmum2dqvjL3nHUpnbKaZvQxDCytHmGZcK2342iQv9U',
    document: 'Hg8rhiWK3oXPbHBMnGtt2Jyq3GmW9xP51mLRmpJNGAnX',
    documentType: 'domain',
    token: 'FeBTYx1tqtQ8bQrC5GyZaSELqdvnbaXdoqfRPsDUn2N6',
    tokenName: 'shieldtoken',
    contested: 'WyJkYXNoIiwicWF3YWFhIl0=',
    address: 'tdash1kpedp84przdl7cngvskgfc0znt32xj007u5exx0q',
    quorum: '0000003388E286AA31B3438108CCBA6C4BFD54AAD4F7DD6E4771A7D3A554560C',
    quorumType: '6',
  },
}

export interface PlatformApiIssue {
  text: MessageDescriptor
  /** The upstream issue in pshenmic/platform-explorer, when one is filed. */
  upstream?: number
}

export interface PlatformEndpoint {
  /** The anchor on the page and the id of the card. */
  id: string
  group: PlatformApiGroup
  method: 'GET' | 'POST'
  /** The route as PE declares it, with `:name` for each path parameter. */
  path: string
  /** The query parameters the handler reads. */
  query: readonly string[]
  /** Query parameters the request fails without. */
  required?: readonly string[]
  summary: MessageDescriptor
  /** The request the copy and Open controls make: the path and query with `{sample}` placeholders. */
  example?: string
  /** The JSON body of a POST, with `{sample}` placeholders. */
  body?: string
  /** True when Radar's own client (`data/pe/client.ts`) calls this endpoint. */
  radar?: true
  issue?: PlatformApiIssue
}

const PAGE = ['page', 'limit', 'order'] as const
const WINDOW = ['timestamp_start', 'timestamp_end'] as const
const SERIES = [...WINDOW, 'intervalsCount'] as const
const DAY = 'timestamp_start=2026-11-01T00:00:00.000Z&timestamp_end=2026-11-02T00:00:00.000Z'
const SERIES_EXAMPLE = `?${DAY}&intervalsCount=24`
const LIST = '?limit=10&order=desc'

export const PLATFORM_ENDPOINTS: readonly PlatformEndpoint[] = [
  {
    id: 'status',
    group: 'status',
    method: 'GET',
    path: '/status',
    query: [],
    summary: msg`The indexer's and the network's state: Platform and Tenderdash heights, versions, the current epoch and totals.`,
    radar: true,
    issue: {
      text: msg`The identity and data contract counts include every revision, so they are higher than the list totals.`,
    },
  },
  {
    id: 'epoch',
    group: 'status',
    method: 'GET',
    path: '/epoch',
    query: [],
    summary: msg`The current epoch: its start, end, fees, transactions and best validator.`,
    radar: true,
  },
  {
    id: 'epoch-by-index',
    group: 'status',
    method: 'GET',
    path: '/epoch/:index',
    query: [],
    summary: msg`One epoch by its number.`,
    example: '/epoch/{epoch}',
    radar: true,
    issue: {
      text: msg`Some existing testnet epochs answer 400 "not found". The current epoch's finalized-only fields are null.`,
      upstream: 819,
    },
  },
  {
    id: 'rate',
    group: 'status',
    method: 'GET',
    path: '/rate',
    query: [],
    summary: msg`The DASH price in USD that PE shows. Radar reads mainnet's for its USD estimates.`,
    radar: true,
  },
  {
    id: 'blocks',
    group: 'blocks',
    method: 'GET',
    path: '/blocks',
    query: [
      ...PAGE,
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
      ...WINDOW,
    ],
    summary: msg`Blocks, newest or oldest first, filtered by epoch, height, gas, transaction count, proposer or quorum.`,
    example: `/blocks${LIST}`,
    radar: true,
    issue: {
      text: msg`The time range check is inverted: a start before the end answers 400. Use one bound at a time.`,
    },
  },
  {
    id: 'block',
    group: 'blocks',
    method: 'GET',
    path: '/block/:hash',
    query: [],
    summary: msg`One block by hash, with its header, quorum and transactions.`,
    example: '/block/{block}',
    radar: true,
  },
  {
    id: 'validator-blocks',
    group: 'blocks',
    method: 'GET',
    path: '/validator/:validator/blocks',
    query: PAGE,
    summary: msg`The blocks one validator proposed.`,
    example: `/validator/{validator}/blocks${LIST}`,
  },
  {
    id: 'proposer-schedule',
    group: 'blocks',
    method: 'GET',
    path: '/blocks/proposerSchedule',
    query: ['page', 'limit'],
    summary: msg`Which validators propose the next blocks.`,
    example: '/blocks/proposerSchedule?limit=10',
  },
  {
    id: 'avg-block-time',
    group: 'blocks',
    method: 'GET',
    path: '/blocks/avgBlockTime/history',
    query: SERIES,
    summary: msg`Average block time over a window, cut into intervals.`,
    example: `/blocks/avgBlockTime/history${SERIES_EXAMPLE}`,
    radar: true,
  },
  {
    id: 'transactions',
    group: 'transactions',
    method: 'GET',
    path: '/transactions',
    query: [
      ...PAGE,
      'orderBy',
      'owner',
      'status',
      'gas_min',
      'gas_max',
      'transaction_type',
      'batch_type',
      'token_name',
      ...WINDOW,
    ],
    summary: msg`State transitions, filtered by type, batch action, status, owner, gas, token or time. Repeat transaction_type and batch_type for several.`,
    example: `/transactions?limit=10&order=desc&orderBy=timestamp`,
    radar: true,
    issue: {
      text: msg`The sort key is orderBy here, not order_by, and the hash filter is ignored.`,
    },
  },
  {
    id: 'transaction',
    group: 'transactions',
    method: 'GET',
    path: '/transaction/:hash',
    query: [],
    summary: msg`One state transition by hash, decoded, with its status, fees and error.`,
    example: '/transaction/{tx}',
    radar: true,
  },
  {
    id: 'duplicates',
    group: 'transactions',
    method: 'GET',
    path: '/transactions/duplicates',
    query: PAGE,
    summary: msg`State transitions whose hash was included more than once.`,
    example: `/transactions/duplicates${LIST}`,
  },
  {
    id: 'transactions-history',
    group: 'transactions',
    method: 'GET',
    path: '/transactions/history',
    query: SERIES,
    summary: msg`Transaction counts over a window, cut into intervals.`,
    example: `/transactions/history${SERIES_EXAMPLE}`,
    radar: true,
  },
  {
    id: 'gas-history',
    group: 'transactions',
    method: 'GET',
    path: '/transactions/gas/history',
    query: SERIES,
    summary: msg`Fees paid over a window, cut into intervals.`,
    example: `/transactions/gas/history${SERIES_EXAMPLE}`,
    radar: true,
  },
  {
    id: 'transactions-statistic',
    group: 'transactions',
    method: 'GET',
    path: '/transactions/statistic',
    query: WINDOW,
    summary: msg`How many transitions of each type and batch action a window had.`,
    example: `/transactions/statistic?${DAY}`,
    radar: true,
  },
  {
    id: 'decode',
    group: 'transactions',
    method: 'POST',
    path: '/transaction/decode',
    query: [],
    summary: msg`Decodes a serialized state transition sent as base64.`,
    body: '{"base64":"<state transition>"}',
  },
  {
    id: 'verify',
    group: 'transactions',
    method: 'POST',
    path: '/transaction/verify',
    query: [],
    summary: msg`Asks Tenderdash whether a signed state transition would be accepted (CheckTx), without broadcasting it.`,
    body: '{"base64":"<state transition>"}',
    radar: true,
  },
  {
    id: 'broadcast',
    group: 'transactions',
    method: 'POST',
    path: '/transaction/broadcast',
    query: [],
    summary: msg`Broadcasts a signed state transition, as base64 or hex.`,
    body: '{"base64":"<state transition>"}',
  },
  {
    id: 'wait-for-result',
    group: 'transactions',
    method: 'GET',
    path: '/waitForStateTransitionResult/:hash',
    query: [],
    summary: msg`Waits until a broadcast state transition leaves the mempool.`,
    example: '/waitForStateTransitionResult/{tx}',
    issue: {
      text: msg`It waits as long as the transition stays in the mempool, with no time limit.`,
    },
  },
  {
    id: 'identities',
    group: 'identities',
    method: 'GET',
    path: '/identities',
    query: [
      ...PAGE,
      'order_by',
      'identity_type',
      'balance_min',
      'balance_max',
      'tx_count_min',
      'tx_count_max',
      'documents_count_min',
      'documents_count_max',
      'data_contracts_min',
      'data_contracts_max',
    ],
    summary: msg`Identities, filtered by type, balance and activity, sorted by balance or transaction count.`,
    example: `/identities?limit=10&order=desc&order_by=balance`,
    radar: true,
    issue: {
      text: msg`The balance range is compared as text, so some valid ranges answer 400. order_by=documents_count is ignored.`,
      upstream: 791,
    },
  },
  {
    id: 'identity',
    group: 'identities',
    method: 'GET',
    path: '/identity/:identifier',
    query: [],
    summary: msg`One identity: balance, keys, names, revision and counts.`,
    example: '/identity/{identity}',
    radar: true,
  },
  {
    id: 'identity-by-name',
    group: 'identities',
    method: 'GET',
    path: '/dpns/identity',
    query: ['dpns'],
    required: ['dpns'],
    summary: msg`The identity that owns a DPNS name.`,
    example: '/dpns/identity?dpns={dpns}',
  },
  {
    id: 'active-identities',
    group: 'identities',
    method: 'GET',
    path: '/identities/active',
    query: [...WINDOW, ...PAGE],
    summary: msg`The identities with the most transactions in a window.`,
    example: `/identities/active?${DAY}&limit=10&order=desc`,
    radar: true,
  },
  {
    id: 'identities-history',
    group: 'identities',
    method: 'GET',
    path: '/identities/history',
    query: SERIES,
    summary: msg`New identities over a window, cut into intervals.`,
    example: `/identities/history${SERIES_EXAMPLE}`,
    radar: true,
  },
  {
    id: 'identity-transactions',
    group: 'identities',
    method: 'GET',
    path: '/identity/:identifier/transactions',
    query: PAGE,
    summary: msg`The state transitions one identity signed.`,
    example: `/identity/{identity}/transactions${LIST}`,
    radar: true,
  },
  {
    id: 'identity-contracts',
    group: 'identities',
    method: 'GET',
    path: '/identity/:identifier/dataContracts',
    query: PAGE,
    summary: msg`The data contracts one identity owns.`,
    example: `/identity/{contractOwner}/dataContracts${LIST}`,
    radar: true,
  },
  {
    id: 'identity-documents',
    group: 'identities',
    method: 'GET',
    path: '/identity/:identifier/documents',
    query: [...PAGE, 'document_type_name', ...WINDOW, 'deleted'],
    summary: msg`The documents one identity owns, optionally of one type or deleted ones.`,
    example: `/identity/{identity}/documents${LIST}`,
    radar: true,
  },
  {
    id: 'identity-transfers',
    group: 'identities',
    method: 'GET',
    path: '/identity/:identifier/transfers',
    query: [...PAGE, 'type', 'hash'],
    summary: msg`Credit movements in and out of one identity: top-ups, transfers and withdrawals.`,
    example: `/identity/{identity}/transfers${LIST}`,
    radar: true,
  },
  {
    id: 'identity-withdrawals',
    group: 'identities',
    method: 'GET',
    path: '/identity/:identifier/withdrawals',
    query: ['order'],
    summary: msg`One identity's withdrawals to Core and their status, read from DAPI.`,
    example: '/identity/{validatorIdentity}/withdrawals?order=desc',
    issue: { text: msg`It returns every withdrawal at once and ignores page and limit.` },
  },
  {
    id: 'identity-tokens',
    group: 'identities',
    method: 'GET',
    path: '/identity/:identifier/tokens',
    query: PAGE,
    summary: msg`The tokens one identity created.`,
    example: `/identity/{contractOwner}/tokens${LIST}`,
    radar: true,
  },
  {
    id: 'identity-nonce',
    group: 'identities',
    method: 'GET',
    path: '/identity/:identifier/nonce',
    query: [],
    summary: msg`One identity's current nonce, for signing its next transition.`,
    example: '/identity/{identity}/nonce',
  },
  {
    id: 'identity-contract-nonce',
    group: 'identities',
    method: 'GET',
    path: '/identity/:identifier/contract/:data_contract_id/nonce',
    query: [],
    summary: msg`One identity's nonce for one data contract.`,
    example: '/identity/{identity}/contract/{contract}/nonce',
  },
  {
    id: 'data-contracts',
    group: 'contracts',
    method: 'GET',
    path: '/dataContracts',
    query: [
      ...PAGE,
      'order_by',
      'owner',
      'is_system',
      'with_tokens',
      ...WINDOW,
      'documents_count_min',
      'documents_count_max',
      'description',
      'keywords',
    ],
    summary: msg`Data contracts, filtered by owner, system or token contracts, document count, description or keywords.`,
    example: `/dataContracts?limit=10&order=desc&order_by=block_height`,
    radar: true,
  },
  {
    id: 'data-contract',
    group: 'contracts',
    method: 'GET',
    path: '/dataContract/:identifier',
    query: [],
    summary: msg`One data contract: its schema, owner, version, tokens and counts.`,
    example: '/dataContract/{contract}',
    radar: true,
  },
  {
    id: 'data-contract-raw',
    group: 'contracts',
    method: 'GET',
    path: '/dataContract/:identifier/raw',
    query: [],
    summary: msg`One data contract, serialized as Platform stores it.`,
    example: '/dataContract/{contract}/raw',
  },
  {
    id: 'data-contract-transactions',
    group: 'contracts',
    method: 'GET',
    path: '/dataContract/:identifier/transactions',
    query: PAGE,
    summary: msg`The state transitions that touched one data contract.`,
    example: `/dataContract/{contract}/transactions${LIST}`,
    radar: true,
  },
  {
    id: 'data-contracts-active',
    group: 'contracts',
    method: 'GET',
    path: '/dataContracts/active',
    query: [...WINDOW, ...PAGE],
    summary: msg`The data contracts with the most transitions in a window.`,
    example: `/dataContracts/active?${DAY}&limit=10&order=desc`,
    radar: true,
  },
  {
    id: 'data-contracts-rating',
    group: 'contracts',
    method: 'GET',
    path: '/dataContracts/rating',
    query: [...PAGE, ...WINDOW],
    summary: msg`Data contracts ranked by activity in a window.`,
    example: `/dataContracts/rating?limit=10&order=desc`,
  },
  {
    id: 'data-contract-documents',
    group: 'documents',
    method: 'GET',
    path: '/dataContract/:identifier/documents',
    query: [...PAGE, 'document_type_name', 'owner', 'revision_min', 'revision_max', ...WINDOW],
    summary: msg`The documents of one data contract, optionally of one type, owner or revision range.`,
    example: `/dataContract/{contract}/documents?document_type_name={documentType}&limit=10&order=desc`,
    radar: true,
    issue: { text: msg`Slow on testnet; a large contract can time out with a 500.` },
  },
  {
    id: 'document',
    group: 'documents',
    method: 'GET',
    path: '/document/:identifier',
    query: ['document_type_name', 'contract_id'],
    summary: msg`One document by id. Its contract and type are meant to let PE read one that isn't indexed yet.`,
    example: '/document/{document}?contract_id={contract}&document_type_name={documentType}',
    radar: true,
    issue: {
      text: msg`A document that isn't indexed yet answers 500 instead of being read from Platform.`,
    },
  },
  {
    id: 'document-raw',
    group: 'documents',
    method: 'GET',
    path: '/document/:identifier/raw',
    query: ['document_type_name', 'contract_id'],
    required: ['document_type_name', 'contract_id'],
    summary: msg`One document, serialized as Platform stores it.`,
    example: '/document/{document}/raw?contract_id={contract}&document_type_name={documentType}',
    issue: { text: msg`Always answers 500 at the moment.` },
  },
  {
    id: 'document-revisions',
    group: 'documents',
    method: 'GET',
    path: '/document/:identifier/revisions',
    query: PAGE,
    summary: msg`Every revision of one document.`,
    example: `/document/{document}/revisions${LIST}`,
    radar: true,
  },
  {
    id: 'tokens',
    group: 'tokens',
    method: 'GET',
    path: '/tokens',
    query: [...PAGE, 'owner', 'position', 'contract_id', 'token_name', 'token_id'],
    summary: msg`Tokens, filtered by owner, contract, position, name or id.`,
    example: `/tokens${LIST}`,
    radar: true,
  },
  {
    id: 'token',
    group: 'tokens',
    method: 'GET',
    path: '/token/:identifier',
    query: [],
    summary: msg`One token: its configuration, supply, distribution rules and price.`,
    example: '/token/{token}',
    radar: true,
  },
  {
    id: 'token-transitions',
    group: 'tokens',
    method: 'GET',
    path: '/token/:identifier/transitions',
    query: PAGE,
    summary: msg`Mints, burns, transfers and other actions on one token.`,
    example: `/token/{token}/transitions${LIST}`,
    radar: true,
  },
  {
    id: 'token-holders',
    group: 'tokens',
    method: 'GET',
    path: '/token/:identifier/holders',
    query: PAGE,
    summary: msg`The identities that hold one token, with their balances.`,
    example: `/token/{token}/holders${LIST}`,
    radar: true,
  },
  {
    id: 'tokens-by-name',
    group: 'tokens',
    method: 'GET',
    path: '/tokens/:name/info',
    query: PAGE,
    summary: msg`Tokens whose name contains the given text.`,
    example: `/tokens/{tokenName}/info${LIST}`,
  },
  {
    id: 'tokens-rating',
    group: 'tokens',
    method: 'GET',
    path: '/tokens/rating',
    query: [...PAGE, ...WINDOW],
    summary: msg`Tokens ranked by transitions in a window.`,
    example: `/tokens/rating${LIST}`,
    radar: true,
    issue: {
      text: msg`The total counts every token, not the ranked ones, and pages can come back short.`,
    },
  },
  {
    id: 'contested-resources',
    group: 'contested',
    method: 'GET',
    path: '/contestedResources',
    query: [...PAGE, 'document_type_name', 'contract_id', 'voting_finished', ...WINDOW],
    summary: msg`Contested resources (such as DPNS names), filtered by contract, type, time and whether voting has ended.`,
    example: `/contestedResources${LIST}`,
    radar: true,
    issue: { text: msg`order_by is ignored, and the list is slow.`, upstream: 722 },
  },
  {
    id: 'contested-resources-stats',
    group: 'contested',
    method: 'GET',
    path: '/contestedResources/stats',
    query: [],
    summary: msg`How many contests there are, how many are pending and how many votes were cast.`,
    radar: true,
  },
  {
    id: 'contested-resource',
    group: 'contested',
    method: 'GET',
    path: '/contestedResource/:resourceValue',
    query: [],
    summary: msg`One contest, keyed by its index values as base64 JSON (["dash","label"] for a DPNS name), with its contenders and tallies.`,
    example: '/contestedResource/{contested}',
    radar: true,
    issue: { text: msg`A value that isn't base64 JSON answers 500 instead of 400.` },
  },
  {
    id: 'contested-resource-votes',
    group: 'contested',
    method: 'GET',
    path: '/contestedResource/:resourceValue/votes',
    query: [...PAGE, 'choice', 'pro_tx_hash'],
    summary: msg`The votes cast in one contest, optionally by choice or masternode.`,
    example: `/contestedResource/{contested}/votes${LIST}`,
    radar: true,
  },
  {
    id: 'masternode-votes',
    group: 'contested',
    method: 'GET',
    path: '/masternodes/votes',
    query: [...PAGE, ...WINDOW, 'voter_identity', 'towards_identity', 'choice', 'power'],
    summary: msg`Masternode votes across all contests, filtered by voter, contender, choice, power or time.`,
    example: `/masternodes/votes${LIST}`,
    radar: true,
  },
  {
    id: 'validators',
    group: 'validators',
    method: 'GET',
    path: '/validators',
    query: [
      ...PAGE,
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
    summary: msg`Evonodes as Platform validators, filtered by active or banned, blocks proposed and their last block.`,
    example: '/validators?isActive=true&limit=10',
    radar: true,
    issue: {
      text: msg`On mainnet the last-block fields in the list can be stale. It can intermittently answer 500; retry.`,
      upstream: 915,
    },
  },
  {
    id: 'validator',
    group: 'validators',
    method: 'GET',
    path: '/validator/:hash',
    query: [],
    summary: msg`One validator by proTxHash: its blocks, rewards, identities and Core payout.`,
    example: '/validator/{validator}',
    radar: true,
    issue: { text: msg`It can intermittently answer 500, like /validators; retry.`, upstream: 915 },
  },
  {
    id: 'validator-by-identity',
    group: 'validators',
    method: 'GET',
    path: '/validator/identity/:identifier',
    query: [],
    summary: msg`One validator by its masternode identity.`,
    example: '/validator/identity/{validatorIdentity}',
  },
  {
    id: 'validator-stats',
    group: 'validators',
    method: 'GET',
    path: '/validator/:hash/stats',
    query: SERIES,
    summary: msg`Blocks one validator proposed over a window, cut into intervals.`,
    example: `/validator/{validator}/stats${SERIES_EXAMPLE}`,
    radar: true,
  },
  {
    id: 'validator-rewards',
    group: 'validators',
    method: 'GET',
    path: '/validator/:hash/rewards/stats',
    query: SERIES,
    summary: msg`Fees one validator earned over a window, cut into intervals.`,
    example: `/validator/{validator}/rewards/stats${SERIES_EXAMPLE}`,
    radar: true,
  },
  {
    id: 'validator-income',
    group: 'validators',
    method: 'GET',
    path: '/validator/:hash/income/stats',
    query: SERIES,
    summary: msg`One validator's income over a window, cut into intervals.`,
    example: `/validator/{validator}/income/stats${SERIES_EXAMPLE}`,
  },
  {
    id: 'validator-epochs',
    group: 'validators',
    method: 'GET',
    path: '/validator/:hash/epochs/stats',
    query: SERIES,
    summary: msg`One validator's blocks, fees and rewards per epoch.`,
    example: `/validator/{validator}/epochs/stats${SERIES_EXAMPLE}`,
  },
  {
    id: 'validator-earnings',
    group: 'validators',
    method: 'GET',
    path: '/validator/:hash/earnings',
    query: WINDOW,
    summary: msg`One validator's Core and Platform earnings in a window, with an estimate.`,
    example: `/validator/{validator}/earnings?${DAY}`,
    radar: true,
  },
  {
    id: 'validator-quorums',
    group: 'validators',
    method: 'GET',
    path: '/validator/:hash/quorums',
    query: [],
    summary: msg`The quorums one validator is a member of.`,
    example: '/validator/{validator}/quorums',
  },
  {
    id: 'quorums',
    group: 'validators',
    method: 'GET',
    path: '/quorums',
    query: [],
    summary: msg`Platform's validator quorums and their health.`,
  },
  {
    id: 'quorum-current',
    group: 'validators',
    method: 'GET',
    path: '/quorums/current',
    query: [],
    summary: msg`The quorum signing Platform blocks now.`,
  },
  {
    id: 'quorum',
    group: 'validators',
    method: 'GET',
    path: '/quorum/:hash',
    query: [],
    summary: msg`One of the quorums /quorums lists, by hash, with its members. Older quorums answer 404.`,
  },
  {
    id: 'quorum-info',
    group: 'validators',
    method: 'GET',
    path: '/quorum/info',
    query: ['quorumType', 'quorumHash'],
    required: ['quorumType'],
    summary: msg`Core's quorum info for one quorum type and hash.`,
    example: '/quorum/info?quorumType={quorumType}&quorumHash={quorum}',
  },
  {
    id: 'platform-addresses',
    group: 'addresses',
    method: 'GET',
    path: '/platformAddresses',
    query: PAGE,
    summary: msg`Platform addresses and their balances.`,
    example: `/platformAddresses${LIST}`,
    radar: true,
    issue: {
      text: msg`The list's transaction counts are null; /platformAddress/:address/info has them.`,
    },
  },
  {
    id: 'platform-address',
    group: 'addresses',
    method: 'GET',
    path: '/platformAddress/:platform_address/info',
    query: [],
    summary: msg`One Platform address (base58 or bech32m): balance, nonce and transaction counts.`,
    example: '/platformAddress/{address}/info',
    radar: true,
  },
  {
    id: 'platform-address-transitions',
    group: 'addresses',
    method: 'GET',
    path: '/platformAddress/:platform_address/transitions',
    query: [...PAGE, 'transaction_type'],
    summary: msg`The state transitions that moved credits to or from one Platform address.`,
    example: `/platformAddress/{address}/transitions${LIST}`,
    radar: true,
  },
  {
    id: 'platform-addresses-info',
    group: 'addresses',
    method: 'POST',
    path: '/platformAddresses/info',
    query: [],
    summary: msg`Several Platform addresses at once, up to 100.`,
    body: '{"addresses":["{address}"]}',
  },
  {
    id: 'platform-addresses-transitions',
    group: 'addresses',
    method: 'POST',
    path: '/platformAddresses/transitions',
    query: [...PAGE, 'transaction_type'],
    summary: msg`The state transitions of several Platform addresses at once.`,
    example: `/platformAddresses/transitions${LIST}`,
    body: '{"addresses":["{address}"]}',
  },
  {
    id: 'shielded-pool',
    group: 'shielded',
    method: 'GET',
    path: '/transactions/shielded/pool',
    query: [],
    summary: msg`The shielded pool's balance and note count.`,
    radar: true,
    issue: { text: msg`Answers 500 on testnet at the moment.` },
  },
  {
    id: 'shielded-statistic',
    group: 'shielded',
    method: 'GET',
    path: '/transactions/shielded/statistic',
    query: WINDOW,
    summary: msg`Credits shielded and unshielded in a window, and transitions of each shielded type.`,
    example: `/transactions/shielded/statistic?${DAY}`,
    radar: true,
  },
  {
    id: 'shield-history',
    group: 'shielded',
    method: 'GET',
    path: '/transactions/shield/history',
    query: SERIES,
    summary: msg`Credits shielded over a window, cut into intervals.`,
    example: `/transactions/shield/history${SERIES_EXAMPLE}`,
    radar: true,
  },
  {
    id: 'unshield-history',
    group: 'shielded',
    method: 'GET',
    path: '/transactions/unshield/history',
    query: SERIES,
    summary: msg`Credits unshielded over a window, cut into intervals.`,
    example: `/transactions/unshield/history${SERIES_EXAMPLE}`,
    radar: true,
  },
  {
    id: 'input-history',
    group: 'shielded',
    method: 'GET',
    path: '/transactions/input/history',
    query: SERIES,
    summary: msg`Credits entering the shielded pool over a window, cut into intervals.`,
    example: `/transactions/input/history${SERIES_EXAMPLE}`,
  },
  {
    id: 'output-history',
    group: 'shielded',
    method: 'GET',
    path: '/transactions/output/history',
    query: SERIES,
    summary: msg`Credits leaving the shielded pool over a window, cut into intervals.`,
    example: `/transactions/output/history${SERIES_EXAMPLE}`,
  },
  {
    id: 'search',
    group: 'search',
    method: 'GET',
    path: '/search',
    query: ['query'],
    summary: msg`Finds blocks, transitions, identities, names, contracts, documents, tokens and validators by id, height or name.`,
    example: '/search?query={dpns}',
    radar: true,
    issue: {
      text: msg`It never finds Platform addresses, and an empty query or one with characters other than letters, digits, spaces, dots and dashes answers 500.`,
    },
  },
]

export const endpointTitle = (e: PlatformEndpoint): string => `${e.method} ${e.path}`

/** `:name` path parameters of a route, in order. */
export const pathParams = (path: string): string[] =>
  [...path.matchAll(/:([A-Za-z_]+)/g)].map((m) => m[1]!)

/** A regular expression that matches a concrete path of the route `path`. */
export const pathPattern = (path: string): RegExp =>
  new RegExp(
    `^${path
      .split(/:[A-Za-z_]+/)
      .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('[^/]+')}$`,
  )

const fill = (template: string, samples: PlatformApiSamples): string =>
  template.replace(/\{([A-Za-z]+)\}/g, (whole, key: string) =>
    Object.hasOwn(samples, key) ? samples[key as SampleKey] : whole,
  )

/** The request the endpoint's controls make on `net`: its example, or its path when it needs no value. */
export function exampleUrl(e: PlatformEndpoint, net: NetworkId): string | null {
  const base = peApiBase(net)
  if (base === null || !isPeNetwork(net)) return null
  const target = e.example ?? e.path
  if (pathParams(target.split('?')[0]!).length > 0) return null
  return `${base}${fill(target, PLATFORM_API_SAMPLES[net])}`
}

const quote = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`

/** A curl command for the endpoint on `net`, ready to paste. */
export function curlCommand(e: PlatformEndpoint, net: NetworkId): string | null {
  const url = exampleUrl(e, net)
  if (url === null || !isPeNetwork(net)) return null
  if (e.method === 'GET') return `curl ${quote(url)}`
  const body = fill(e.body ?? '{}', PLATFORM_API_SAMPLES[net])
  return `curl -X POST ${quote(url)} -H 'content-type: application/json' -d ${quote(body)}`
}

/**
 * The endpoints whose method, path, parameters or description contain every word of `q`. `describe` gives the
 * text a reader sees for an endpoint (its translated summary and group).
 */
export function filterEndpoints(
  endpoints: readonly PlatformEndpoint[],
  q: string | undefined,
  describe: (e: PlatformEndpoint) => string,
): PlatformEndpoint[] {
  const words = (q ?? '').toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return [...endpoints]
  return endpoints.filter((e) => {
    const text = [e.id, endpointTitle(e), e.query.join(' '), describe(e)].join(' ').toLowerCase()
    return words.every((w) => text.includes(w))
  })
}
