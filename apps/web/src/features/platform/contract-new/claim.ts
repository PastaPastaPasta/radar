import { isPlatformId } from '@/lib/base58'
import type { ContractDraft } from './templates'

/** What `claimForOwner` changed so the copy answers to whoever registers it. */
export type ClaimChange =
  'groups' | 'takers' | 'mainControlGroup' | 'destination' | 'recipient' | 'preProgrammed'

export interface ClaimedDraft {
  draft: ContractDraft
  changes: ClaimChange[]
  /** Identities of the original contract that the changes took out. */
  removed: string[]
  /** Identities still named in the tokens or the config where no rule covers them: the copy is not safe to hand over as it is. */
  foreign: string[]
}

type Json = Record<string, unknown>

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const OWNER = { $type: 'contractOwner' }

/** Action takers that name an identity, or a group the copy leaves out. */
const FOREIGN_TAKERS = new Set(['identity', 'group', 'mainGroup'])

function collectIds(value: unknown, into: Set<string>): void {
  if (typeof value === 'string') {
    if (isPlatformId(value)) into.add(value)
  } else if (Array.isArray(value)) {
    for (const item of value) collectIds(item, into)
  } else if (isObject(value)) {
    for (const [key, item] of Object.entries(value)) {
      if (isPlatformId(key)) into.add(key)
      collectIds(item, into)
    }
  }
}

function ownTakers(value: unknown, changed: () => void): unknown {
  if (Array.isArray(value)) return value.map((item) => ownTakers(item, changed))
  if (!isObject(value)) return value
  if (typeof value.$type === 'string' && FOREIGN_TAKERS.has(value.$type)) {
    changed()
    return { ...OWNER }
  }
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, ownTakers(v, changed)]))
}

function claimToken(source: unknown, note: (change: ClaimChange) => void): unknown {
  if (!isObject(source)) return source
  const config = structuredClone(source)
  if (config.mainControlGroup != null) {
    config.mainControlGroup = null
    note('mainControlGroup')
  }
  const rules = config.distributionRules
  if (isObject(rules)) {
    if (typeof rules.newTokensDestinationIdentity === 'string') {
      rules.newTokensDestinationIdentity = null
      rules.mintingAllowChoosingDestination = true
      note('destination')
    }
    const perpetual = rules.perpetualDistribution
    if (isObject(perpetual) && isObject(perpetual.distributionRecipient)) {
      if (perpetual.distributionRecipient.$type === 'identity') {
        perpetual.distributionRecipient = { ...OWNER }
        note('recipient')
      }
    }
    if (rules.preProgrammedDistribution != null) {
      rules.preProgrammedDistribution = null
      note('preProgrammed')
    }
  }
  return ownTakers(config, () => note('takers'))
}

/**
 * A copy of another contract made safe for a new owner: groups are left out, every permission held by an identity or a
 * group goes to the contract owner, a fixed destination for new tokens is dropped (the minter chooses), a perpetual
 * distribution to an identity pays the owner, and pre-programmed distributions are left out. Any identity the tokens or
 * the config still name after that is listed in `foreign`; document schemas give identities no powers and are not
 * scanned.
 */
export function claimForOwner(draft: ContractDraft): ClaimedDraft {
  const before = new Set<string>()
  collectIds(draft.tokens, before)
  collectIds(draft.groups, before)
  collectIds(draft.config, before)

  const changes = new Set<ClaimChange>()
  const note = (change: ClaimChange) => changes.add(change)
  if (draft.groups && Object.keys(draft.groups).length > 0) note('groups')
  const tokens = draft.tokens
    ? Object.fromEntries(
        Object.entries(draft.tokens).map(([position, config]) => [
          position,
          claimToken(config, note),
        ]),
      )
    : undefined
  const claimed: ContractDraft = {
    documentSchemas: draft.documentSchemas,
    ...(draft.schemaDefs ? { schemaDefs: draft.schemaDefs } : {}),
    ...(draft.config ? { config: draft.config } : {}),
    ...(tokens ? { tokens } : {}),
  }

  const after = new Set<string>()
  collectIds(claimed.tokens, after)
  collectIds(claimed.config, after)
  return {
    draft: claimed,
    changes: [...changes],
    removed: [...before].filter((id) => !after.has(id)),
    foreign: [...after],
  }
}
