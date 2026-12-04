import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { DataContract, PlatformVersion, initSync } from '@dashevo/evo-sdk'
import { beforeAll, describe, expect, it } from 'vitest'
import type { ContractFullDto } from '@/data/sdk/methods'
import { BRIDGE_URL_LIMIT, base64UrlJson, linkOutUrl } from '@/lib/linkouts'
import { decodeValue } from '@/test/fixtures/sdk-codec'
import { listSdkFixtures } from '@/test/fixtures/sdk-load'
import {
  TEMPLATE_IDS,
  TEMPLATES,
  draftFromContract,
  draftJson,
  unsafeIntegers,
  type ContractDraft,
} from './templates'
import { claimForOwner } from './claim'
import { TOKEN_TEMPLATE_IDS, TOKEN_TEMPLATES, draftFromToken } from './token-templates'

const OWNER = '4EfA9Jrvv3nnCFdSf7fad59851iiTRZ6Wcu6YVJ4iSeF'

/** Bridge's `hydrateContractDeepLink`: base64url back to text with atob, then JSON.parse. */
const bridgeDecode = (param: string): unknown =>
  JSON.parse(atob(param.replace(/-/g, '+').replace(/_/g, '/')))

/**
 * The checks of Bridge's `parseContractJson` and `buildDataContractJson` (Bridge a80f630, src/platform/contract.ts), then
 * Platform's own validation.
 */
function registerAsBridge(json: unknown) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) throw new Error('not an object')
  const source = json as Record<string, unknown>
  if (!source.documentSchemas || typeof source.documentSchemas !== 'object')
    throw new Error('no documentSchemas')
  const tokens = source.tokens as Record<string, object> | undefined
  if (tokens) {
    for (const position of Object.keys(tokens))
      if (!/^(0|[1-9]\d*)$/.test(position)) throw new Error(`token position ${position}`)
  }
  try {
    return fromJson(source, tokens)
  } catch (e) {
    throw new Error((e as { message?: string }).message ?? String(e))
  }
}

function fromJson(source: Record<string, unknown>, tokens: Record<string, object> | undefined) {
  return DataContract.fromJSON(
    {
      ...(source.groups ? { groups: source.groups } : {}),
      $formatVersion: '1',
      id: DataContract.generateId(OWNER, 0n).toString(),
      ownerId: OWNER,
      version: 1,
      documentSchemas: source.documentSchemas,
      ...(source.schemaDefs ? { schemaDefs: source.schemaDefs } : {}),
      ...(source.config ? { config: source.config } : {}),
      ...(tokens
        ? {
            tokens: Object.fromEntries(
              Object.entries(tokens).map(([position, config]) => [Number(position), config]),
            ),
          }
        : {}),
    } as never,
    true,
    PlatformVersion.latest(),
  )
}

/** Contracts registered before a rule Platform now applies to new ones: Bridge refuses them as they are. */
const OLDER_RULES: Record<string, RegExp> = {
  '5ofyNoMo8YriuoEFW4aTt1vkhyecurXso1Yyif324rfV': /documentsSummable/,
}

const handOff = (draft: ContractDraft) => bridgeDecode(base64UrlJson(draftJson(draft)))

beforeAll(() => {
  const wasm = createRequire(import.meta.url).resolve('@dashevo/wasm-sdk/raw/wasm_sdk_bg.wasm')
  initSync({ module: readFileSync(wasm) })
})

describe('contract templates', () => {
  it.each(TEMPLATE_IDS)('%s survives the trip to Bridge and is a valid contract', (id) => {
    const draft = TEMPLATES[id].draft
    expect(handOff(draft)).toEqual(draft)
    const contract = registerAsBridge(handOff(draft))
    expect(Object.keys(contract.schemas)).toEqual(Object.keys(draft.documentSchemas))
  })

  it('rejects a contract Platform would refuse, so the check above means something', () => {
    const tooLong = structuredClone(TEMPLATES.profile.draft)
    const profile = tooLong.documentSchemas.profile as {
      properties: { displayName: { maxLength: number } }
    }
    profile.properties.displayName.maxLength = 64
    expect(() => registerAsBridge(handOff(tooLong))).toThrow(/maxLength/)
  })
})

type TokenJson = Record<string, Record<string, unknown>>
type Json = Record<string, unknown>

const I64_MAX = 2n ** 63n - 1n
const MAX_DISTRIBUTION_PARAM = 2 ** 48 - 1
/** rs-dpp `validate_localizations`' language code pattern. */
const LANGUAGE_CODE =
  /^[a-zA-Z]{2,3}(-[a-zA-Z]{4})?(-[a-zA-Z]{2}|\d{3})?(-[a-zA-Z0-9]{4,8})*(-[a-wy-zA-WY-Z0-9](-[a-zA-Z0-9]{2,8})+)*(-x(-[a-zA-Z0-9]{1,8})+)?$/

/**
 * Some of the token checks Platform runs on a new contract that `DataContract.fromJSON` leaves out (drive-abci
 * `data_contract_create/basic_structure`, rs-dpp `validate_localizations`, the mainnet distribution intervals), plus the
 * templates' own promises: a base supply within the maximum, and every rule naming the contract owner or no one.
 */
function platformTokenProblems(config: Json): string[] {
  const problems: string[] = []
  const conventions = config.conventions as {
    localizations: Record<string, Json>
    decimals: number
  }
  if (!conventions.localizations.en) problems.push('no en localization')
  for (const [language, l] of Object.entries(conventions.localizations)) {
    for (const form of [l.singularForm, l.pluralForm] as string[])
      if (form.length < 3 || form.length > 25 || /\s/.test(form)) problems.push(`name ${form}`)
    if (language.length < 2 || language.length > 12 || !LANGUAGE_CODE.test(language))
      problems.push(`language ${language}`)
  }
  if (conventions.decimals > 16) problems.push('decimals')
  const base = BigInt(config.baseSupply as number)
  if (base > I64_MAX) problems.push('base supply')
  if (config.maxSupply !== null && base > BigInt(config.maxSupply as number))
    problems.push('base supply over max supply')
  const rules = config.distributionRules as Json
  const perpetual = rules.perpetualDistribution as {
    distributionType: { $type: string; interval: number; function: Json }
  } | null
  if (perpetual) {
    const { $type, interval, function: fn } = perpetual.distributionType
    const amount = fn.amount as number
    if (fn.$type === 'fixedAmount' && (amount < 1 || amount > MAX_DISTRIBUTION_PARAM))
      problems.push('fixed amount')
    if ($type === 'timeBasedDistribution' && (interval < 3_600_000 || interval % 60_000 !== 0))
      problems.push('time interval')
    if ($type === 'blockBasedDistribution' && interval < 100) problems.push('block interval')
  }
  if (rules.newTokensDestinationIdentity === null && rules.mintingAllowChoosingDestination !== true)
    problems.push('nowhere to mint')
  const takers = JSON.stringify(config).match(/"\$type":"(\w+)"/g) ?? []
  for (const taker of takers) {
    const type = taker.slice(9, -1)
    if (!['contractOwner', 'noOne', 'timeBasedDistribution', 'fixedAmount'].includes(type))
      problems.push(`taker ${type}`)
  }
  return problems
}

describe('token templates', () => {
  it.each(TOKEN_TEMPLATE_IDS)(
    '%s is a contract of one token that Bridge and Platform accept',
    (id) => {
      const draft = TOKEN_TEMPLATES[id].draft
      expect(draft.documentSchemas).toEqual({})
      expect(handOff(draft)).toEqual(draft)
      const contract = registerAsBridge(handOff(draft))
      expect(contract.schemas).toEqual({})
      const tokens = (contract.toJSON(PlatformVersion.latest()) as unknown as { tokens: TokenJson })
        .tokens
      expect(Object.keys(tokens)).toEqual(['0'])
      expect(tokens['0']).toEqual({ ...(draft.tokens!['0'] as object), description: null })
      expect(platformTokenProblems(tokens['0']!)).toEqual([])
      expect(unsafeIntegers(draft)).toEqual([])
      expect(claimForOwner(draft)).toEqual({ draft, changes: [], removed: [], foreign: [] })
      const url = linkOutUrl({
        app: 'bridge',
        action: 'new-contract',
        contract: draftJson(draft),
        net: 'mainnet',
      })!
      expect(url.length).toBeLessThanOrEqual(BRIDGE_URL_LIMIT)
    },
  )

  it('finds a token Platform would refuse, so the check above means something', () => {
    const broken = (change: (config: Json) => void) => {
      const config = structuredClone(TOKEN_TEMPLATES.perpetual.draft.tokens!['0']) as Json
      change(config)
      return platformTokenProblems(config)
    }
    const conventions = (c: Json) => c.conventions as { localizations: Json; decimals: number }
    expect(broken((c) => (conventions(c).localizations = {}))).toContain('no en localization')
    expect(broken((c) => (conventions(c).decimals = 17))).toContain('decimals')
    expect(
      broken((c) => {
        const { localizations } = conventions(c)
        localizations['en-'] = localizations.en
      }),
    ).toEqual(['language en-'])
    const amount = (value: number) => (c: Json) => {
      const rules = c.distributionRules as { perpetualDistribution: { distributionType: Json } }
      ;(rules.perpetualDistribution.distributionType.function as Json).amount = value
    }
    expect(broken(amount(0))).toEqual(['fixed amount'])
    expect(broken(amount(2 ** 48))).toEqual(['fixed amount'])
    expect(broken(amount(2 ** 48 - 1))).toEqual([])
    expect(broken((c) => (c.baseSupply = (c.maxSupply as number) + 1))).toEqual([
      'base supply over max supply',
    ])
    expect(
      broken((c) => {
        const rules = c.distributionRules as { perpetualDistribution: { distributionType: Json } }
        rules.perpetualDistribution.distributionType.interval = 90_000
      }),
    ).toEqual(['time interval'])
    expect(
      broken((c) => ((c.distributionRules as Json).mintingAllowChoosingDestination = false)),
    ).toEqual(['nowhere to mint'])
    expect(
      broken(
        (c) => ((c.manualMintingRules as Json).authorizedToMakeChange = { $type: 'mainGroup' }),
      ),
    ).toEqual(['taker mainGroup'])
  })
})

describe('a draft from an existing token', () => {
  it.each(['mainnet', 'testnet'] as const)(
    'carries every token of a recorded %s contract to Bridge on its own',
    async (net) => {
      const recorded = await listSdkFixtures(net, 'contracts.fetch')
      const contracts = recorded
        .map((f) => decodeValue((f.result as { data: unknown }).data) as ContractFullDto | null)
        .filter((c): c is ContractFullDto => c !== null && c.tokens.length > 0)
      expect(contracts.length).toBeGreaterThan(0)
      for (const contract of contracts) {
        for (const { position, config } of contract.tokens) {
          const draft = draftFromToken(contract, position)!
          expect(draft).toEqual({ documentSchemas: {}, tokens: { '0': config } })
          const claimed = claimForOwner(draft)
          expect(claimed.foreign, contract.id).toEqual([])
          expect(() => registerAsBridge(handOff(claimed.draft)), contract.id).not.toThrow()
        }
      }
    },
  )

  it('finds nothing at a position the contract does not use', async () => {
    const recorded = await listSdkFixtures('testnet', 'contracts.fetch')
    const contract = recorded
      .map((f) => decodeValue((f.result as { data: unknown }).data) as ContractFullDto | null)
      .find((c) => c?.id === '8vLiDsbJXzJUjHGmgrGMw1VQryLW8Tsc8Mn2PaXq6FBt')!
    expect(draftFromToken(contract, 1)).toBeNull()
  })
})

describe('a draft from an existing contract', () => {
  it.each(['mainnet', 'testnet'] as const)(
    'carries every recorded %s contract to Bridge as a valid contract',
    async (net) => {
      const recorded = await listSdkFixtures(net, 'contracts.fetch')
      const contracts = recorded
        .map((f) => decodeValue((f.result as { data: unknown }).data) as ContractFullDto | null)
        .filter((c): c is ContractFullDto => c !== null)
      expect(contracts.length).toBeGreaterThan(0)
      for (const contract of contracts) {
        const draft = draftFromContract(contract)
        expect(draft.documentSchemas).toEqual(contract.documentSchemas)
        expect(draft.config).not.toHaveProperty('readonly')
        expect(Object.keys(draft.tokens ?? {})).toHaveLength(contract.tokens.length)
        expect(Object.keys(draft.groups ?? {})).toHaveLength(contract.groups.length)
        const claimed = claimForOwner(draft)
        expect(claimed.foreign, contract.id).toEqual([])
        expect(claimed.draft.groups).toBeUndefined()
        const register = () => registerAsBridge(handOff(claimed.draft))
        const rule = OLDER_RULES[contract.id]
        if (rule) expect(register, contract.id).toThrow(rule)
        else expect(register, contract.id).not.toThrow()
      }
    },
  )
})

describe('draftJson', () => {
  it('writes a bigint as a number, with every digit past 2^53', () => {
    expect(draftJson({ documentSchemas: {}, tokens: { '0': { baseSupply: 5n } } })).toBe(
      '{"documentSchemas":{},"tokens":{"0":{"baseSupply":5}}}',
    )
    const big = { documentSchemas: {}, tokens: { '0': { maxSupply: 18446744073709551615n } } }
    expect(draftJson(big)).toBe(
      '{"documentSchemas":{},"tokens":{"0":{"maxSupply":18446744073709551615}}}',
    )
    expect(draftJson(big, 2)).toContain('"maxSupply": 18446744073709551615')
  })

  it('names the integers Bridge would round', () => {
    expect(
      unsafeIntegers({
        tokens: { '0': { maxSupply: 18446744073709551615n, baseSupply: 5n, other: [2 ** 60] } },
      }),
    ).toEqual(['tokens.0.maxSupply', 'tokens.0.other[0]'])
    expect(unsafeIntegers(TEMPLATES.notes.draft)).toEqual([])
  })
})

describe('a copied token contract is handed to its new owner', () => {
  const OTHER = 'BjixEUbqeUZK7BRdqtLgjzwFBovx4BRwS2iwhMriiYqp'
  /** The value at a dotted path in the draft's first token. */
  const at = (draft: ContractDraft, path: string): unknown =>
    path
      .split('.')
      .reduce<unknown>(
        (v, k) => (v as Record<string, unknown> | undefined)?.[k],
        draft.tokens?.['0'],
      )
  const put = (draft: ContractDraft, path: string, value: unknown) => {
    const keys = path.split('.')
    const last = keys.pop()!
    const parent = keys.length === 0 ? draft.tokens?.['0'] : at(draft, keys.join('.'))
    ;(parent as Record<string, unknown>)[last] = value
  }

  async function groupToken(): Promise<ContractDraft> {
    const recorded = await listSdkFixtures('testnet', 'contracts.fetch')
    const contract = recorded
      .map((f) => decodeValue((f.result as { data: unknown }).data) as ContractFullDto | null)
      .find((c) => c?.id === '49PJEnNx7ReCitzkLdkDNr4s6RScGsnNexcdSZJ1ph5N')!
    return draftFromContract(contract)
  }
  const claim = (draft: ContractDraft) => {
    const claimed = claimForOwner(draft)
    expect(() => registerAsBridge(handOff(claimed.draft))).not.toThrow()
    return claimed
  }

  it('leaves the groups out, with their members, and clears the main control group', async () => {
    const draft = await groupToken()
    expect(Object.keys(draft.groups!)).toEqual(['0'])
    expect(at(draft, 'mainControlGroup')).toBe(0)
    const claimed = claim(draft)
    expect(claimed.draft.groups).toBeUndefined()
    expect(at(claimed.draft, 'mainControlGroup')).toBeNull()
    expect(claimed.changes).toEqual(expect.arrayContaining(['groups', 'mainControlGroup']))
    expect(claimed.removed).toEqual(
      expect.arrayContaining([
        '5DbLwAxGBzUzo81VewMUwn4b5P4bpv9FNFybi25XB5Bk',
        'HccabTZZpMEDAqU4oQFk3PE47kS6jDDmCjoxR88gFttA',
      ]),
    )
    expect(claimed.foreign).toEqual([])
  })

  it('gives the owner every permission an identity or a group held', async () => {
    const draft = await groupToken()
    put(draft, 'manualMintingRules.authorizedToMakeChange', { $type: 'identity', identity: OTHER })
    put(draft, 'freezeRules.authorizedToMakeChange', { $type: 'group', position: 0 })
    expect(at(draft, 'conventionsChangeRules.authorizedToMakeChange')).toEqual({
      $type: 'mainGroup',
    })
    const claimed = claim(draft)
    for (const rules of ['manualMintingRules', 'freezeRules', 'conventionsChangeRules'])
      expect(at(claimed.draft, `${rules}.authorizedToMakeChange`), rules).toEqual({
        $type: 'contractOwner',
      })
    expect(claimed.changes).toContain('takers')
    expect(claimed.removed).toContain(OTHER)
  })

  it('drops a fixed destination for new tokens and lets the minter choose', async () => {
    const draft = await groupToken()
    expect(at(draft, 'distributionRules.newTokensDestinationIdentity')).toBe(
      '5DbLwAxGBzUzo81VewMUwn4b5P4bpv9FNFybi25XB5Bk',
    )
    const claimed = claim(draft)
    expect(at(claimed.draft, 'distributionRules.newTokensDestinationIdentity')).toBeNull()
    expect(at(claimed.draft, 'distributionRules.mintingAllowChoosingDestination')).toBe(true)
    expect(claimed.changes).toContain('destination')
  })

  it('pays a perpetual distribution to the owner instead of an identity', async () => {
    const draft = await groupToken()
    const recipient = 'distributionRules.perpetualDistribution.distributionRecipient'
    put(draft, recipient, { $type: 'identity', identity: OTHER })
    const claimed = claim(draft)
    expect(at(claimed.draft, recipient)).toEqual({ $type: 'contractOwner' })
    expect(claimed.changes).toContain('recipient')
  })

  it('leaves pre-programmed distributions out', async () => {
    const draft = await groupToken()
    put(draft, 'distributionRules.preProgrammedDistribution', {
      $formatVersion: '0',
      distributions: { '1900000000000': { [OTHER]: 5 } },
    })
    const claimed = claim(draft)
    expect(at(claimed.draft, 'distributionRules.preProgrammedDistribution')).toBeNull()
    expect(claimed.changes).toContain('preProgrammed')
    expect(claimed.removed).toContain(OTHER)
  })

  it('lists an identity named where no rule reaches', async () => {
    const draft = await groupToken()
    put(draft, 'futureRule', { holders: [OTHER] })
    expect(claimForOwner(draft).foreign).toEqual([OTHER])
  })

  it('changes nothing in a contract without tokens or groups', () => {
    const claimed = claimForOwner(TEMPLATES.profile.draft)
    expect(claimed).toEqual({
      draft: TEMPLATES.profile.draft,
      changes: [],
      removed: [],
      foreign: [],
    })
  })
})
