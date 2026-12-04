import { msg } from '@lingui/core/macro'
import type { ContractFullDto } from '@/data/sdk/methods'
import type { ContractDraft, ContractTemplate } from './templates'

export const TOKEN_TEMPLATE_IDS = ['fixed', 'mintable', 'perpetual', 'paused'] as const
export type TokenTemplateId = (typeof TOKEN_TEMPLATE_IDS)[number]

type Taker = { $type: 'contractOwner' } | { $type: 'noOne' }

const OWNER: Taker = { $type: 'contractOwner' }
const NO_ONE: Taker = { $type: 'noOne' }

/** Eight decimals: one token is this many base units. */
const UNIT = 100_000_000

function rules(taker: Taker) {
  const owner = taker.$type === 'contractOwner'
  return {
    $formatVersion: '0',
    authorizedToMakeChange: taker,
    adminActionTakers: taker,
    changingAuthorizedActionTakersToNoOneAllowed: owner,
    changingAdminActionTakersToNoOneAllowed: owner,
    selfChangingAdminActionTakersAllowed: owner,
  }
}

interface TokenShape {
  baseSupply: number
  maxSupply: number | null
  startAsPaused?: boolean
  mint?: Taker
  burn?: Taker
  emergency?: Taker
  perpetualDistribution?: Record<string, unknown> | null
}

/**
 * A complete token configuration: the names (`MyToken`), the decimals and every rule nobody may change, and only the
 * powers `shape` names held by the contract owner. Base supply goes to the owner when the contract is registered.
 */
function token(shape: TokenShape): Record<string, unknown> {
  return {
    $formatVersion: '0',
    conventions: {
      $formatVersion: '0',
      localizations: {
        en: {
          $formatVersion: '0',
          shouldCapitalize: true,
          singularForm: 'MyToken',
          pluralForm: 'MyTokens',
        },
      },
      decimals: 8,
    },
    conventionsChangeRules: rules(NO_ONE),
    baseSupply: shape.baseSupply,
    maxSupply: shape.maxSupply,
    keepsHistory: {
      $formatVersion: '0',
      keepsTransferHistory: true,
      keepsFreezingHistory: true,
      keepsMintingHistory: true,
      keepsBurningHistory: true,
      keepsDirectPricingHistory: true,
      keepsDirectPurchaseHistory: true,
    },
    startAsPaused: shape.startAsPaused ?? false,
    allowTransferToFrozenBalance: true,
    maxSupplyChangeRules: rules(NO_ONE),
    distributionRules: {
      $formatVersion: '0',
      perpetualDistribution: shape.perpetualDistribution ?? null,
      perpetualDistributionRules: rules(NO_ONE),
      preProgrammedDistribution: null,
      newTokensDestinationIdentity: null,
      newTokensDestinationIdentityRules: rules(NO_ONE),
      mintingAllowChoosingDestination: true,
      mintingAllowChoosingDestinationRules: rules(NO_ONE),
      changeDirectPurchasePricingRules: rules(NO_ONE),
    },
    marketplaceRules: {
      $formatVersion: '0',
      tradeMode: 'NotTradeable',
      tradeModeChangeRules: rules(NO_ONE),
    },
    manualMintingRules: rules(shape.mint ?? NO_ONE),
    manualBurningRules: rules(shape.burn ?? NO_ONE),
    freezeRules: rules(NO_ONE),
    unfreezeRules: rules(NO_ONE),
    destroyFrozenFundsRules: rules(NO_ONE),
    emergencyActionRules: rules(shape.emergency ?? NO_ONE),
    mainControlGroup: null,
    mainControlGroupCanBeModified: NO_ONE,
  }
}

const onlyToken = (config: Record<string, unknown>): ContractDraft => ({
  documentSchemas: {},
  tokens: { '0': config },
})

export const TOKEN_TEMPLATES: Record<TokenTemplateId, ContractTemplate> = {
  fixed: {
    title: msg`Fixed supply`,
    summary: msg`1,000,000 tokens to the owner at registration. Nobody can mint, burn or change a rule afterwards.`,
    draft: onlyToken(token({ baseSupply: 1_000_000 * UNIT, maxSupply: 1_000_000 * UNIT })),
  },
  mintable: {
    title: msg`Minted by the owner`,
    summary: msg`Starts at zero. The owner mints and burns, up to 21,000,000 tokens in all.`,
    draft: onlyToken(
      token({ baseSupply: 0, maxSupply: 21_000_000 * UNIT, mint: OWNER, burn: OWNER }),
    ),
  },
  perpetual: {
    title: msg`Claimed daily`,
    summary: msg`The owner can claim 100 new tokens a day, up to 1,000,000 tokens in all.`,
    draft: onlyToken(
      token({
        baseSupply: 0,
        maxSupply: 1_000_000 * UNIT,
        perpetualDistribution: {
          $formatVersion: '0',
          distributionType: {
            $type: 'timeBasedDistribution',
            interval: 86_400_000,
            function: { $type: 'fixedAmount', amount: 100 * UNIT },
          },
          distributionRecipient: OWNER,
        },
      }),
    ),
  },
  paused: {
    title: msg`Starts paused`,
    summary: msg`1,000,000 tokens to the owner. Nobody can move them until the owner resumes the token, and the owner can pause it again at any time.`,
    draft: onlyToken(
      token({
        baseSupply: 1_000_000 * UNIT,
        maxSupply: 1_000_000 * UNIT,
        startAsPaused: true,
        emergency: OWNER,
      }),
    ),
  },
}

/** One token of an existing contract, alone at position 0 of a contract without document types. */
export function draftFromToken(contract: ContractFullDto, position: number): ContractDraft | null {
  const found = contract.tokens.find((t) => t.position === position)
  return found ? onlyToken(found.config) : null
}
