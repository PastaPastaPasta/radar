import { Trans, useLingui } from '@lingui/react/macro'
import { Link } from '@tanstack/react-router'
import { useMemo } from 'react'
import { stampOf } from '@/data/envelope'
import { PageFrame, useNetwork } from '@/features/entity'
import { isPlatformId } from '@/lib/base58'
import { Card, Empty, Hash, Skeleton } from '@/ui'
import { useContract } from '../contract/contract-data'
import { SdkGate } from '../contract/SdkGate'
import { claimForOwner } from './claim'
import { Claimed, Draft, Needs, Picker, TemplateDraft } from './handoff'
import { TEMPLATES, draftFromContract, type TemplateId } from './templates'

export interface NewContractSearch {
  template: TemplateId
  from?: string | undefined
}

export function NewContractPage({ search }: { search: NewContractSearch }) {
  const { t } = useLingui()
  return (
    <PageFrame
      path="/contracts/new"
      title={t`Create a data contract`}
      eyebrow={t`Platform`}
      layer="platform"
      lede={t`A data contract defines what an application stores on Platform: its document types, their indices and any tokens. Pick a starting point here, then edit, sign and register it in Bridge.`}
    >
      <Needs />
      <Picker
        templates={TEMPLATES}
        current={search.from === undefined ? search.template : undefined}
        link={(id, look) => (
          <Link
            to="/contracts/new"
            search={(s) => ({ ...s, template: id === 'notes' ? undefined : id, from: undefined })}
            activeOptions={{ exact: true }}
            data-template={id}
            {...look}
          />
        )}
      />
      {search.from === undefined ? (
        <TemplateDraft
          template={TEMPLATES[search.template]}
          open={t`Open in Bridge with this template`}
        />
      ) : (
        <ContractDraftFrom id={search.from} />
      )}
    </PageFrame>
  )
}

function ContractDraftFrom({ id }: { id: string }) {
  const { t } = useLingui()
  const net = useNetwork()
  const contract = useContract(net, id)
  const title = t`From an existing contract`
  const full = contract.data?.data
  const claimed = useMemo(() => (full ? claimForOwner(draftFromContract(full)) : null), [full])
  if (!isPlatformId(id)) {
    return (
      <Card title={title} layer="platform">
        <Empty
          kind="not-found"
          title={t`That isn’t a contract ID.`}
          body={<Hash value={id} display="wrap" copy={false} />}
        />
      </Card>
    )
  }
  return (
    <SdkGate query={contract} skeleton={<Skeleton shape="block" height={320} />}>
      {contract.data && claimed ? (
        <Draft
          title={title}
          draft={claimed.draft}
          source={stampOf(contract.data)}
          open={t`Open in Bridge with this contract`}
          pasteOnly={claimed.foreign.length > 0}
          from={
            <>
              <p className="text-sm text-[var(--dh-ink-2)]" data-from>
                <Trans>
                  Starts from the document types, settings and tokens of{' '}
                  <Link to="/contract/$id" params={{ id }} className="font-mono break-all">
                    {id}
                  </Link>
                  .
                </Trans>{' '}
                {t`Bridge checks it against Platform’s current rules, so a contract registered under older rules may need changes first.`}
              </p>
              <Claimed claimed={claimed} />
            </>
          }
        />
      ) : (
        <Card title={title} layer="platform">
          <Empty
            kind="not-found"
            title={t`No contract has this ID on this network.`}
            body={<Hash value={id} display="wrap" />}
            {...(contract.data ? { source: stampOf(contract.data) } : {})}
          />
        </Card>
      )}
    </SdkGate>
  )
}
