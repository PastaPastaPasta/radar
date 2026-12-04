import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { DataContract, PlatformVersion, initSync } from '@dashevo/evo-sdk'
import { beforeAll, describe, expect, it } from 'vitest'
import type { ContractFullDto } from '@/data/sdk/methods'
import { base64UrlJson } from '@/lib/linkouts'
import { decodeValue } from '@/test/fixtures/sdk-codec'
import { listSdkFixtures } from '@/test/fixtures/sdk-load'
import {
  TEMPLATE_IDS,
  TEMPLATES,
  draftFromContract,
  draftJson,
  type ContractDraft,
} from './templates'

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
        const register = () => registerAsBridge(handOff(draft))
        const rule = OLDER_RULES[contract.id]
        if (rule) expect(register, contract.id).toThrow(rule)
        else expect(register, contract.id).not.toThrow()
      }
    },
  )
})

describe('draftJson', () => {
  it('writes a bigint as a number', () => {
    expect(draftJson({ documentSchemas: {}, tokens: { '0': { baseSupply: 5n } } })).toBe(
      '{"documentSchemas":{},"tokens":{"0":{"baseSupply":5}}}',
    )
  })
})
