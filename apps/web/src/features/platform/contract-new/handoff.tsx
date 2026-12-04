import { useLingui } from '@lingui/react/macro'
import { Link } from '@tanstack/react-router'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { SourceStamp } from '@/data/envelope'
import { useNetwork } from '@/features/entity'
import { formatInt } from '@/lib/format'
import { BRIDGE_URL_LIMIT, linkOutUrl } from '@/lib/linkouts'
import { isDevnet, type NetworkId } from '@/lib/network'
import { announce, Card, Hash, Icon, JsonView } from '@/ui'
import { copyText } from '@/ui/clipboard'
import type { ClaimChange, ClaimedDraft } from './claim'
import { draftJson, unsafeIntegers, type ContractDraft, type ContractTemplate } from './templates'

/** Bridge's own devnet; any other devnet opens only if it was added in Bridge under the same name. */
const BRIDGE_DEVNETS = new Set(['devnet-moutai'])

/** What registering a contract through Bridge takes, the same for a token. */
export function Needs() {
  const { t } = useLingui()
  const items = [
    t`An identity with a Platform balance pays for the registration. Bridge can create and fund one if you have none.`,
    t`Bridge estimates the fee from the contract’s document types, indices and tokens before you sign.`,
    t`The contract gets a new ID and your identity as its owner. Later versions can add to it but not take anything away.`,
    t`Bridge signs in your browser. Radar never asks for a key.`,
  ]
  return (
    <Card title={t`What registering needs`} layer="platform" id="needs">
      <ul className="grid gap-2 sm:grid-cols-2" data-needs>
        {items.map((text) => (
          <li key={text} className="flex gap-2">
            <Icon name="check" size="sm" className="mt-1 shrink-0" />
            <span>{text}</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** The templates a page offers, as links that keep the rest of the address; none is marked while `current` is undefined. */
export function Picker<Id extends string>({
  to,
  templates,
  first,
  current,
}: {
  to: '/contracts/new' | '/tokens/new'
  templates: Record<Id, ContractTemplate>
  /** The template the route opens without `?template=`. */
  first: Id
  current: Id | undefined
}) {
  const { t, i18n } = useLingui()
  const ids = Object.keys(templates) as Id[]
  return (
    <nav aria-label={t`Start from`} data-templates className="max-sm:order-1">
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {ids.map((id) => (
          <li key={id} className="min-w-0">
            <Link
              to={to}
              search={
                ((s: Record<string, unknown>) => ({
                  ...s,
                  template: id === first ? undefined : id,
                  from: undefined,
                })) as never
              }
              activeOptions={{ exact: true }}
              data-template={id}
              className={`grid h-full content-start gap-1 rounded-[var(--dh-r2)] border p-3 no-underline ${
                id === current
                  ? 'border-[var(--rx-l,#008DE4)] bg-[var(--rx-l-soft,transparent)]'
                  : 'border-[var(--dh-line)]'
              }`}
            >
              <span className="font-semibold">{i18n._(templates[id].title)}</span>
              <span className="text-sm text-[var(--dh-ink-2)]">
                {i18n._(templates[id].summary)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

/** A template's draft, stamped as built in the browser. */
export function TemplateDraft({ template, open }: { template: ContractTemplate; open: string }) {
  const { i18n } = useLingui()
  const [source] = useState<SourceStamp>(() => {
    const now = Date.now()
    return {
      source: 'local',
      asOf: now,
      fetchedAt: now,
      asOfFetched: true,
      proved: false,
      immutable: true,
    }
  })
  return <Draft title={i18n._(template.title)} draft={template.draft} source={source} open={open} />
}

/** A draft with its JSON, handed to Bridge as a link, or as JSON to copy when it is too long or `pasteOnly`. */
export function Draft({
  title,
  draft,
  from,
  source,
  open,
  pasteOnly = false,
}: {
  title: string
  draft: ContractDraft
  from?: ReactNode
  source: SourceStamp
  open: string
  pasteOnly?: boolean
}) {
  const { t } = useLingui()
  const net = useNetwork()
  const url = linkOutUrl({
    app: 'bridge',
    action: 'new-contract',
    contract: draftJson(draft),
    net,
  })!
  const blank = linkOutUrl({ app: 'bridge', action: 'new-contract', net })!
  const fits = !pasteOnly && url.length <= BRIDGE_URL_LIMIT
  const rounded = useMemo(() => unsafeIntegers(draft), [draft])
  return (
    <Card title={title} layer="platform" id="draft" source={source}>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        {from}
        <div className="flex flex-wrap items-center gap-2" data-handoff={fits ? 'link' : 'paste'}>
          {fits ? (
            <a
              className="dh-btn dh-btn--primary"
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              data-open-bridge
            >
              {open}
              <Icon name="ext" size="sm" />
              <span className="dh-sr"> {t`(opens in a new tab)`}</span>
            </a>
          ) : null}
          <CopyJson text={draftJson(draft, 2)} primary={!fits} />
          <a
            className="dh-btn"
            href={blank}
            target="_blank"
            rel="noopener noreferrer"
            data-blank-bridge
          >
            {fits ? t`Start from scratch in Bridge` : t`Open Bridge’s contract step`}
            <Icon name="ext" size="sm" />
            <span className="dh-sr"> {t`(opens in a new tab)`}</span>
          </a>
        </div>
        {fits || pasteOnly ? null : (
          <p className="rx-note" data-too-long>
            {t`As a link this contract is too long for Bridge (length ${formatInt(url.length)}, limit ${formatInt(BRIDGE_URL_LIMIT)}). Copy its JSON and paste it into Bridge’s contract step.`}
          </p>
        )}
        {rounded.length > 0 ? (
          <Warning title={t`Bridge would round some numbers`} data-rounded>
            <p className="m-0">
              {t`Bridge reads numbers as JavaScript numbers, so these integers above 9,007,199,254,740,991 would change. Check them in Bridge before you register.`}
            </p>
            <ul className="m-0 grid gap-1 pl-0 font-mono text-sm">
              {rounded.map((path) => (
                <li key={path} className="list-none break-all">
                  {path}
                </li>
              ))}
            </ul>
          </Warning>
        ) : null}
        <DevnetNote net={net} />
        <JsonView
          value={draft}
          collapsedDepth={4}
          label={t`Contract JSON`}
          maxHeight={480}
          copy={false}
        />
      </div>
    </Card>
  )
}

const COPIED_MS = 1400

function CopyJson({ text, primary }: { text: string; primary: boolean }) {
  const { t } = useLingui()
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle')
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return (
    <>
      <button
        type="button"
        className={primary ? 'dh-btn dh-btn--primary' : 'dh-btn'}
        data-copy-contract
        onClick={() => {
          void copyText(text).then((ok) => {
            window.clearTimeout(timer.current)
            setState(ok ? 'done' : 'failed')
            announce(
              ok ? t`Copied` : t`Couldn’t copy. Select the JSON in the box and copy it yourself.`,
            )
            if (ok) timer.current = window.setTimeout(() => setState('idle'), COPIED_MS)
          })
        }}
      >
        <Icon name={state === 'done' ? 'check' : 'copy'} size="sm" />
        {t`Copy contract JSON`}
      </button>
      {state === 'failed' ? (
        <label className="grid basis-full gap-1 text-sm text-[var(--dh-warn)]" data-copy-failed>
          {t`Couldn’t copy. Select the JSON in the box and copy it yourself.`}
          <textarea
            readOnly
            value={text}
            rows={8}
            className="w-full rounded-[var(--dh-r2)] border border-[var(--dh-line)] bg-[var(--dh-sunken,transparent)] p-2 font-mono text-xs text-[var(--dh-ink)]"
            onFocus={(e) => e.currentTarget.select()}
          />
        </label>
      ) : null}
    </>
  )
}

function Warning({
  title,
  children,
  ...rest
}: { title: string; children: ReactNode } & Record<`data-${string}`, string | boolean>) {
  return (
    <div
      className="grid gap-2 rounded-[var(--dh-r2)] border border-[var(--dh-warn)] bg-[var(--dh-warn-soft)] p-3"
      {...rest}
    >
      <p className="m-0 flex items-center gap-2 font-semibold">
        <Icon name="alert" size="sm" className="shrink-0 text-[var(--dh-warn)]" />
        {title}
      </p>
      {children}
    </div>
  )
}

const CLAIM_ORDER: ClaimChange[] = [
  'groups',
  'mainControlGroup',
  'takers',
  'destination',
  'recipient',
  'preProgrammed',
]

/** What `claimForOwner` changed in a copy, and the identities it could not account for. */
export function Claimed({ claimed }: { claimed: ClaimedDraft }) {
  const { t } = useLingui()
  const text: Record<ClaimChange, string> = {
    groups: t`Groups are left out: their members are identities of the original contract.`,
    mainControlGroup: t`The tokens’ main control group is removed, since groups are left out.`,
    takers: t`Permissions held by an identity or a group of the original contract now belong to the contract owner.`,
    destination: t`New tokens no longer go to a fixed identity of the original contract: whoever mints chooses where they go.`,
    recipient: t`The perpetual distribution now pays the contract owner instead of an identity of the original contract.`,
    preProgrammed: t`Pre-programmed distributions to identities of the original contract are left out.`,
  }
  const changes = CLAIM_ORDER.filter((c) => claimed.changes.includes(c))
  return (
    <>
      {changes.length > 0 ? (
        <div
          className="grid gap-2 rounded-[var(--dh-r2)] border border-[var(--dh-line)] p-3"
          data-claimed
        >
          <p className="m-0 font-semibold">{t`Changed so that your identity controls the copy`}</p>
          <ul className="m-0 grid list-disc gap-1 pl-5">
            {changes.map((c) => (
              <li key={c} data-claim-change={c}>
                {text[c]}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {claimed.foreign.length > 0 ? (
        <Warning
          title={t`This copy still names identities of the original contract`}
          data-foreign-identities
        >
          <p className="m-0">
            {t`Radar can’t tell what they do here, so it won’t open Bridge with them. Copy the JSON, replace each one with your own identity or remove it in Bridge’s contract step, then register.`}
          </p>
          <ul className="m-0 grid gap-1 pl-0">
            {claimed.foreign.map((id) => (
              <li key={id} className="list-none">
                <Hash value={id} display="wrap" />
              </li>
            ))}
          </ul>
        </Warning>
      ) : null}
    </>
  )
}

function DevnetNote({ net }: { net: NetworkId }) {
  const { t } = useLingui()
  if (!isDevnet(net) || BRIDGE_DEVNETS.has(net)) return null
  return (
    <p className="rx-note" data-devnet-note>
      {t`Bridge opens ${net} only if you have added it in Bridge under that name. Otherwise Bridge registers the contract on testnet.`}
    </p>
  )
}
