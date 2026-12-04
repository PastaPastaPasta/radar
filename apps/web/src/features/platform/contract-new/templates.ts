import type { MessageDescriptor } from '@lingui/core'
import { msg } from '@lingui/core/macro'
import type { ContractFullDto } from '@/data/sdk/methods'

/** A contract as Bridge's contract step takes it: no ID or owner, which Bridge fills in when it registers. */
export interface ContractDraft {
  documentSchemas: Record<string, unknown>
  schemaDefs?: Record<string, unknown>
  config?: Record<string, unknown>
  tokens?: Record<string, unknown>
  groups?: Record<string, unknown>
}

export const TEMPLATE_IDS = ['notes', 'profile', 'registry', 'blank'] as const
export type TemplateId = (typeof TEMPLATE_IDS)[number]

export interface ContractTemplate {
  title: MessageDescriptor
  summary: MessageDescriptor
  draft: ContractDraft
}

const IDENTIFIER = {
  type: 'array',
  byteArray: true,
  minItems: 32,
  maxItems: 32,
  contentMediaType: 'application/x.dash.dpp.identifier',
}

export const TEMPLATES: Record<TemplateId, ContractTemplate> = {
  notes: {
    title: msg`Notes`,
    summary: msg`One document type for short posts, listed per author, newest last.`,
    draft: {
      documentSchemas: {
        note: {
          type: 'object',
          properties: {
            message: { type: 'string', minLength: 1, maxLength: 280, position: 0 },
          },
          required: ['message', '$createdAt'],
          indices: [
            {
              name: 'ownerCreated',
              properties: [{ $ownerId: 'asc' }, { $createdAt: 'asc' }],
            },
          ],
          additionalProperties: false,
        },
      },
    },
  },
  profile: {
    title: msg`Profile`,
    summary: msg`One profile per identity, found by its owner or by its display name.`,
    draft: {
      documentSchemas: {
        profile: {
          type: 'object',
          properties: {
            displayName: { type: 'string', minLength: 1, maxLength: 63, position: 0 },
            bio: { type: 'string', maxLength: 500, position: 1 },
            avatarUrl: { type: 'string', format: 'uri', maxLength: 255, position: 2 },
          },
          required: ['displayName'],
          indices: [
            { name: 'owner', properties: [{ $ownerId: 'asc' }], unique: true },
            { name: 'displayName', properties: [{ displayName: 'asc' }] },
          ],
          additionalProperties: false,
        },
      },
    },
  },
  registry: {
    title: msg`Unique names`,
    summary: msg`A registry where each name can exist once, pointing at an identity.`,
    draft: {
      documentSchemas: {
        entry: {
          type: 'object',
          properties: {
            name: {
              type: 'string',
              pattern: '^[a-z0-9-]+$',
              minLength: 3,
              maxLength: 63,
              position: 0,
            },
            target: { ...IDENTIFIER, position: 1 },
          },
          required: ['name', 'target'],
          indices: [{ name: 'name', properties: [{ name: 'asc' }], unique: true }],
          additionalProperties: false,
        },
      },
    },
  },
  blank: {
    title: msg`Blank`,
    summary: msg`The smallest valid contract: one document type with one property, to rename and grow.`,
    draft: {
      documentSchemas: {
        item: {
          type: 'object',
          properties: {
            name: { type: 'string', maxLength: 63, position: 0 },
          },
          additionalProperties: false,
        },
      },
    },
  },
}

/** An existing contract's document types (with the definitions they share), settings other than read-only, tokens and groups, as a draft for a new contract. */
export function draftFromContract(contract: ContractFullDto): ContractDraft {
  const { documentSchemas, schemaDefs, tokens, groups } = contract
  const config = Object.fromEntries(
    Object.entries(contract.config).filter(([key]) => key !== 'readonly'),
  )
  return {
    documentSchemas,
    ...(schemaDefs ? { schemaDefs } : {}),
    ...(Object.keys(config).length > 0 ? { config } : {}),
    ...(tokens.length > 0
      ? { tokens: Object.fromEntries(tokens.map((t) => [String(t.position), t.config])) }
      : {}),
    ...(groups.length > 0
      ? {
          groups: Object.fromEntries(
            groups.map((g) => [
              String(g.position),
              {
                $formatVersion: '0',
                members: Object.fromEntries(g.members.map((m) => [m.id, m.power])),
                requiredPower: g.requiredPower,
              },
            ]),
          ),
        }
      : {}),
  }
}

/** JSON text of a draft. A bigint the SDK handed over becomes a number, as Bridge's JSON.parse would read it. */
export const draftJson = (draft: ContractDraft, space?: number): string =>
  JSON.stringify(
    draft,
    (_key, value: unknown) => (typeof value === 'bigint' ? Number(value) : value),
    space,
  )
