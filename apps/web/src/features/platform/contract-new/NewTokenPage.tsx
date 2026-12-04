import { Trans, useLingui } from '@lingui/react/macro'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useMemo } from 'react'
import { stampOf } from '@/data/envelope'
import { sdkQueries } from '@/data/sdk/queries'
import { PageFrame, useNetwork } from '@/features/entity'
import { isPlatformId } from '@/lib/base58'
import { formatInt } from '@/lib/format'
import { Card, Empty, Hash, Icon, Skeleton } from '@/ui'
import { useContract } from '../contract/contract-data'
import { SdkGate } from '../contract/SdkGate'
import { claimForOwner } from './claim'
import { Claimed, Draft, Needs, Picker, TemplateDraft } from './handoff'
import { TOKEN_TEMPLATES, draftFromToken, type TokenTemplateId } from './token-templates'

export interface NewTokenSearch {
  template: TokenTemplateId
  from?: string | undefined
}

/** `/tokens/new`: the contract page's hand-off to Bridge, with token templates and a token as the starting point. */
export function NewTokenPage({ search }: { search: NewTokenSearch }) {
  const { t } = useLingui()
  return (
    <PageFrame
      path="/tokens/new"
      title={t`Create a token`}
      eyebrow={t`Platform`}
      layer="platform"
      lede={t`A token on Platform belongs to a data contract: registering the contract creates the token. Pick a starting point here, then edit, sign and register it in Bridge.`}
    >
      <Needs />
      {search.from === undefined ? <Controls /> : null}
      <Picker
        templates={TOKEN_TEMPLATES}
        current={search.from === undefined ? search.template : undefined}
        link={(id, look) => (
          <Link
            to="/tokens/new"
            search={(s) => ({ ...s, template: id === 'fixed' ? undefined : id, from: undefined })}
            activeOptions={{ exact: true }}
            data-template={id}
            {...look}
          />
        )}
      />
      {search.from === undefined ? (
        <TemplateDraft
          template={TOKEN_TEMPLATES[search.template]}
          open={t`Open in Bridge with this template`}
        />
      ) : (
        <TokenDraftFrom id={search.from} />
      )}
    </PageFrame>
  )
}

function Controls() {
  const { t } = useLingui()
  const items = [
    t`Your identity owns the new contract. Each template gives the contract owner only the powers its summary names; every other rule is set to no one, and nobody can ever use or change it. The owner can hand any of those powers it holds (minting, burning, pausing) to another identity, or give them up; a daily claim always goes to the owner.`,
    t`The names and the decimals are permanent: the templates let no one change them after registration. Rename the token (MyToken, MyTokens) in Bridge’s contract step, under conventions.localizations, before you sign.`,
    t`The base supply goes to your identity when the contract is registered. The token’s ID follows from the new contract’s ID and the token’s position, 0.`,
    t`Amounts in the JSON are base units: with 8 decimals, 100000000 is one token.`,
  ]
  return (
    <Card title={t`What you control`} layer="platform" id="controls" className="max-sm:order-1">
      <ul className="grid gap-2 sm:grid-cols-2" data-controls>
        {items.map((text) => (
          <li key={text} className="flex gap-2">
            <Icon name="info" size="sm" className="mt-1 shrink-0" />
            <span>{text}</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function TokenDraftFrom({ id }: { id: string }) {
  const { t } = useLingui()
  const net = useNetwork()
  const valid = isPlatformId(id)
  const info = useQuery({
    ...sdkQueries['tokens.contractInfo'](net, { tokenId: id }),
    enabled: valid,
  })
  const origin = info.data?.data ?? undefined
  const contract = useContract(net, origin?.contractId ?? '')
  const full = contract.data?.data
  const claimed = useMemo(() => {
    const draft = full && origin ? draftFromToken(full, origin.position) : null
    return draft ? claimForOwner(draft) : null
  }, [full, origin])
  const title = t`From an existing token`
  const skeleton = <Skeleton shape="block" height={320} />
  if (!valid) {
    return (
      <Card title={title} layer="platform">
        <Empty
          kind="not-found"
          title={t`That isn’t a token ID.`}
          body={<Hash value={id} display="wrap" copy={false} />}
        />
      </Card>
    )
  }
  const missing = (
    <Card title={title} layer="platform">
      <Empty
        kind="not-found"
        title={t`No token has this ID on this network.`}
        body={<Hash value={id} display="wrap" />}
        {...(info.data ? { source: stampOf(info.data) } : {})}
      />
    </Card>
  )
  return (
    <SdkGate query={info} skeleton={skeleton}>
      {origin ? (
        <SdkGate query={contract} skeleton={skeleton}>
          {contract.data && claimed ? (
            <Draft
              title={title}
              draft={claimed.draft}
              source={stampOf(contract.data)}
              open={t`Open in Bridge with this token`}
              pasteOnly={claimed.foreign.length > 0}
              from={
                <>
                  <p className="text-sm text-[var(--dh-ink-2)]" data-from>
                    <Trans>
                      Starts from the configuration of{' '}
                      <Link to="/token/$id" params={{ id }} className="font-mono break-all">
                        {id}
                      </Link>
                      , token {formatInt(origin.position)} of{' '}
                      <Link
                        to="/contract/$id"
                        params={{ id: origin.contractId }}
                        className="font-mono break-all"
                      >
                        {origin.contractId}
                      </Link>
                      , as the only token of a new contract.
                    </Trans>{' '}
                    {t`It keeps that token’s names, decimals, description, rules, base supply and maximum supply, with any changes listed below. The base supply is minted to you when you register. Check them in Bridge’s contract step first.`}
                  </p>
                  <Claimed claimed={claimed} />
                </>
              }
            />
          ) : (
            missing
          )}
        </SdkGate>
      ) : (
        missing
      )}
    </SdkGate>
  )
}
