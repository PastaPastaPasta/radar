import { useLingui } from '@lingui/react/macro'
import type { LinkProps } from '@tanstack/react-router'
import { stampOf } from '@/data/envelope'
import { IdentityRef, PageFrame, SaveButton, useNetwork } from '@/features/entity'
import { isPlatformId } from '@/lib/base58'
import { formatInt } from '@/lib/format'
import { Badge, Card, Empty, Hash, KeyValue, LinkOut, Stat, Tabs } from '@/ui'
import { ActivityTab } from './ActivityTab'
import { ConfigTab } from './ConfigTab'
import type { ContractContext, ContractPageSearch, ContractTab } from './contract-context'
import { localizationsOf, pickLocalization } from '../token/token-config'
import { contractName, typeNames, useContract, usePeContract } from './contract-data'
import { GroupsTab } from './GroupsTab'
import { HistoryTab } from './HistoryTab'
import { OverviewTab } from './OverviewTab'
import { SchemaTab } from './SchemaTab'
import { RecordLoading, SdkGate } from './SdkGate'
import { TokensTab } from './TokensTab'
import { TypesList } from './TypesList'

export interface ContractPageProps {
  id: string
  search: ContractPageSearch
}

export function ContractPage({ id, search }: ContractPageProps) {
  const { t, i18n } = useLingui()
  const net = useNetwork()
  const contract = useContract(net, id)
  const pe = usePeContract(net, id)
  const data = contract.data?.data ?? null
  const given = contractName(net, id, pe.data?.data?.name)
  // A contract that only defines one token has no name of its own; its token's name says what it is.
  const only = data?.tokens.length === 1 ? data.tokens[0] : undefined
  const token = only
    ? pickLocalization(localizationsOf(only.config), i18n.locale)?.singular
    : undefined
  const name = given ?? (token ? t`${token} token contract` : undefined)

  return (
    <PageFrame
      path="/contract/$id"
      title={t`Contract`}
      eyebrow={t`Platform`}
      layer="platform"
      share
      {...(isPlatformId(id)
        ? {
            record: {
              kind: 'contract' as const,
              id,
              name,
              facts: data ? (
                <>
                  <Stat label={t`Version`} value={formatInt(data.version)} />
                  <Stat label={t`Document types`} value={formatInt(typeNames(data).length)} />
                  <Stat label={t`Tokens`} value={formatInt(data.tokens.length)} />
                  <Stat label={t`Groups`} value={formatInt(data.groups.length)} />
                </>
              ) : contract.isPending ? (
                <>
                  <Stat label={t`Version`} value="" loading />
                  <Stat label={t`Document types`} value="" loading />
                  <Stat label={t`Tokens`} value="" loading />
                  <Stat label={t`Groups`} value="" loading />
                </>
              ) : undefined,
            },
          }
        : {})}
      actions={
        <>
          {data ? (
            <SaveButton kind="contract" id={id} {...(given ? { label: given } : {})} />
          ) : null}
          <LinkOut
            to={{ app: 'bridge', action: 'contract', id, net }}
          >{t`Manage in Bridge`}</LinkOut>
        </>
      }
    >
      {!isPlatformId(id) ? (
        <Empty
          kind="not-found"
          title={t`That isn’t a contract ID.`}
          body={
            <>
              <Hash value={id} display="wrap" copy={false} />
              <span className="block">{t`A contract ID is 44 base58 characters or fewer.`}</span>
            </>
          }
        />
      ) : (
        <SdkGate query={contract} skeleton={<RecordLoading />}>
          {!data || !contract.data ? (
            <Empty
              kind="not-found"
              title={t`No contract has this ID on this network.`}
              body={<Hash value={id} display="wrap" />}
              source={contract.data ? stampOf(contract.data) : undefined}
            />
          ) : (
            <Loaded
              ctx={{
                net,
                id,
                contract: data,
                stamp: stampOf(contract.data),
                search,
              }}
              pe={pe}
            />
          )}
        </SdkGate>
      )}
    </PageFrame>
  )
}

function Loaded({ ctx, pe }: { ctx: ContractContext; pe: ReturnType<typeof usePeContract> }) {
  const { t } = useLingui()
  const { id, contract, search } = ctx
  const tab: ContractTab = search.tab
  const tabs: { id: ContractTab; label: string; count?: number }[] = [
    { id: 'overview', label: t`Overview` },
    { id: 'schema', label: t`Schema` },
    { id: 'types', label: t`Types`, count: typeNames(contract).length },
    { id: 'tokens', label: t`Tokens`, count: contract.tokens.length },
    { id: 'groups', label: t`Groups`, count: contract.groups.length },
    { id: 'history', label: t`History` },
    { id: 'config', label: t`Config` },
    { id: 'transactions', label: t`Transitions` },
    { id: 'documents', label: t`Documents` },
  ]
  return (
    <>
      <Card title={t`Contract`} layer="platform" source={ctx.stamp} id="contract">
        <KeyValue
          columns={2}
          items={[
            {
              label: t`Owner`,
              value: <IdentityRef id={contract.ownerId} />,
            },
            {
              label: t`Version history`,
              value: contract.keepsHistory ? (
                <Badge tone="info">{t`Kept`}</Badge>
              ) : (
                <Badge>{t`Not kept`}</Badge>
              ),
            },
            ...(contract.config.readonly === true
              ? [{ label: t`Read-only`, value: <Badge>{t`Yes`}</Badge> }]
              : []),
          ]}
        />
      </Card>
      <div className="min-w-0">
        <Tabs
          tabs={tabs}
          value={tab}
          layer="platform"
          to={(next) =>
            ({
              to: '/contract/$id',
              params: { id },
              search: (s: Record<string, unknown>) => ({
                ...s,
                tab: next === 'overview' ? undefined : next,
                page: undefined,
                path: undefined,
                rev: undefined,
                base: undefined,
                type: undefined,
                owner: undefined,
                from: undefined,
                to: undefined,
              }),
            }) as LinkProps
          }
        />
      </div>
      {tab === 'overview' ? <OverviewTab ctx={ctx} pe={pe} /> : null}
      {tab === 'schema' ? <SchemaTab ctx={ctx} /> : null}
      {tab === 'types' ? (
        <Card title={t`Document types`} layer="platform" source={ctx.stamp} id="types">
          <TypesList id={id} contract={contract} expanded />
        </Card>
      ) : null}
      {tab === 'tokens' ? <TokensTab ctx={ctx} /> : null}
      {tab === 'groups' ? <GroupsTab ctx={ctx} /> : null}
      {tab === 'history' ? <HistoryTab ctx={ctx} /> : null}
      {tab === 'config' ? <ConfigTab ctx={ctx} /> : null}
      {tab === 'transactions' ? <ActivityTab ctx={ctx} kind="transactions" /> : null}
      {tab === 'documents' ? <ActivityTab ctx={ctx} kind="documents" /> : null}
    </>
  )
}
