import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as ClientModule from '@/data/core/client'
import { core } from '@/data/core/client'
import { server } from '@/test/server'
import { renderAt } from '../hy-shared/test-utils'

vi.mock('@/data/core/client', async (original) => {
  const actual = await original<typeof ClientModule>()
  const { fixtureCore } = await import('@/test/core-client')
  return { ...actual, core: fixtureCore().core }
})

const MAINNET = {
  transfer: '8acce06e01135b73f1acc26c8cb1084917e9bcf4a83ef1d1068df96a7c427a90',
  coinbase: 'ff1ebb495704b3ef38bc23c85076b3282af81bcc564c8aea492b0413ab290328',
  cbtx: 'ea25cc59f4fe3a7bac8873d0a722d995eb5ea37b47f1f83511bf2f1e888daae9',
  qctx: '4fa48aca80dfcf1e7fa0c59eb36e15ae7470195d79185a0b9fd3f4e5c10be76b',
  proreg: 'af68cf8494b8064085187efbb933c3a58b189ec9ef770510db7d791ea8d45251',
  proupserv: 'e788264d6b8e02fbb029503c43d568093e73d0119f639102410db46cc822eb51',
  proupreg: '188e7232b8f73723bb3d893a9ffd84cbdce20f859f4d42c312fad559a9fb11b7',
  uprevtx: '9f827f91edb38bffff9f4a324cde6f6c071f25d500e343401e99d028e8cb17d4',
  assetlock: '2972859ef7fdc7a52397b7f844d69888414e22dcaa2be2b6e432a81c7b812cf6',
  assetunlock: '5d0c5900e0e0d260c7b952f2cf0496d274d538c755b1f56e21a72f42c315a63a',
}
/** The recorded mainnet transfer is a CoinJoin mix: nine inputs and nine outputs of 0.0100001 DASH, no fee. */
const COINJOIN = MAINNET.transfer
const MNHF = '46a47fe65c9fd29e9379f3f74020df33dabb1d4095c8da6b1fa05e508b74a491'
const TESTNET_NORMAL = '92fe2c05fde07f7cb7d1e2189b352e2003f76b536e6b81d78458ac096c1e9cf6'
/** Spends output 0 of `uprevtx`'s transaction in its own block-time neighbour; see the recorded Hyphen address history. */
const SPENT_SOURCE = MAINNET.uprevtx
const SPENDER = 'a1782604010574eeafc6c667602a6826832a6a9e3d9752b8b559a4732ea32cee'
const NO_SUCH = '0000000000000000000000000000000000000000000000000000000000000001'

async function payload(url: string, kind: string): Promise<HTMLElement> {
  renderAt(url)
  return waitFor(
    () => {
      const el = document.querySelector<HTMLElement>(`[data-payload="${kind}"]`)
      expect(el).not.toBeNull()
      return el!
    },
    { timeout: 15_000 },
  )
}

const HASH = 'ab'.repeat(32)
const SIG = 'cd'.repeat(96)

describe('shared masternode payloads', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each([
    [
      'proDissolveTx',
      { version: 1, proTxHash: HASH, actorIndex: 2, signatures: [SIG] },
      'Share index',
    ],
    [
      'proUpShareTx',
      {
        version: 1,
        proTxHash: HASH,
        shareIndex: 1,
        scriptReward: null,
        inputsHash: HASH,
        payloadSig: SIG,
      },
      'New reward payout',
    ],
    [
      'proUpSharedRegTx',
      {
        version: 1,
        proTxHash: HASH,
        operatorPublicKey: SIG,
        votingKey: { address: null },
        inputsHash: HASH,
        signatures: [SIG],
      },
      'Operator public key',
    ],
  ])('shows the fields of a %s instead of only its name @IN-05', async (kind, fields, label) => {
    const original = core.tx.bind(core)
    vi.spyOn(core, 'tx').mockImplementation(async (net, txid, signal) => {
      const found = await original(net, txid, signal)
      return found.data
        ? { ...found, data: { ...found.data, payload: { kind, ...fields } } }
        : found
    })

    const el = await payload(`/tx/${MAINNET.uprevtx}`, kind)

    expect(within(el).getByText(label)).toBeInTheDocument()
    expect(within(el).queryByText('Raw payload')).toBeNull()
  })

  it.each([
    [{}, '—'],
    [{ reason: 'x' }, '—'],
    [{ reason: 0 }, 'Not specified (reason 0)'],
  ])('shows a revocation payload %j with its reason as %s @IN-05', async (fields, shown) => {
    const original = core.tx.bind(core)
    vi.spyOn(core, 'tx').mockImplementation(async (net, txid, signal) => {
      const found = await original(net, txid, signal)
      return found.data
        ? {
            ...found,
            data: {
              ...found.data,
              payload: { kind: 'proUpRevTx', version: 1, proTxHash: HASH, ...fields },
            },
          }
        : found
    })
    const el = await payload(`/tx/${MAINNET.uprevtx}`, 'proUpRevTx')
    const row = within(el).getByText('Reason').closest('div')!
    expect(row).toHaveTextContent(shown)
    if (shown === '—') expect(row).not.toHaveTextContent(/\(reason|Unknown reason/)
  })
})

describe('Transaction page', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows a transfer with its fee, flow and inputs @IN-05 @HY-07', async () => {
    renderAt(`/tx/${MAINNET.transfer}`)
    expect(
      await screen.findByRole('heading', { level: 1, name: /Transaction/ }),
    ).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText('Fee')).toBeInTheDocument(), { timeout: 4000 })
    expect(document.querySelector('#flow')).not.toBeNull()
    expect(document.querySelector('#in-0')).not.toBeNull()
    expect(document.querySelector('#out-0')).not.toBeNull()
    expect(document.querySelector('[data-source="dapi"]')).not.toBeNull()
  })

  it('has no settlement section, and no entry for one, on a mined ChainLocked transaction @IN-05 @HY-07', async () => {
    renderAt(`/tx/${MAINNET.transfer}`)
    await waitFor(() => expect(document.querySelector('#in-0')).not.toBeNull(), { timeout: 4000 })
    expect(document.querySelector('.rx-rec__meta')!.parentElement).toHaveTextContent('ChainLocked')
    expect(document.querySelector('#settlement')).toBeNull()
    expect(document.querySelector('[data-step]')).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Settlement' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'How it settled' })).toBeNull()
    const index = screen.getByRole('navigation', { name: 'On this page' })
    expect(
      within(index)
        .getAllByRole('link')
        .map((a) => a.getAttribute('href')),
    ).toEqual(['#flow', '#io', '#raw'])
  })

  it('shows the settlement section, with its entry in the index, while a transaction is pending @IN-05 @HY-07', async () => {
    const original = core.tx.bind(core)
    vi.spyOn(core, 'tx').mockImplementation(async (net, txid, signal) => {
      const found = await original(net, txid, signal)
      return found.data
        ? {
            ...found,
            data: {
              ...found.data,
              isChainLocked: false,
              isInstantLocked: true,
              instantLockSource: 'dapi' as const,
              height: undefined,
              blockHash: undefined,
              time: undefined,
              confirmations: undefined,
            },
          }
        : found
    })
    renderAt(`/tx/${MAINNET.transfer}`)
    const section = await waitFor(
      () => {
        const el = document.querySelector<HTMLElement>('#settlement')
        expect(el).not.toBeNull()
        return el!
      },
      { timeout: 4000 },
    )
    expect(within(section).getByRole('heading', { name: 'Settlement' })).toBeVisible()
    expect(section).toHaveTextContent('Waiting to be mined.')
    expect(
      [...section.querySelectorAll('[data-step]')].map((el) => [
        el.getAttribute('data-step'),
        el.getAttribute('data-state'),
      ]),
    ).toEqual([
      ['seen', 'done'],
      ['instantsend', 'done'],
      ['mined', 'future'],
      ['chainlocked', 'future'],
    ])
    const index = screen.getByRole('navigation', { name: 'On this page' })
    expect(within(index).getByRole('link', { name: 'Settlement' })).toHaveAttribute(
      'href',
      '#settlement',
    )
  })

  it('keeps the settlement section of a transaction it watched settle @IN-05 @HY-07', async () => {
    const original = core.tx.bind(core)
    let reads = 0
    vi.spyOn(core, 'tx').mockImplementation(async (net, txid, signal) => {
      const found = await original(net, txid, signal)
      if (++reads > 1 || !found.data) return found
      return {
        ...found,
        data: {
          ...found.data,
          isChainLocked: false,
          isInstantLocked: false,
          height: undefined,
          blockHash: undefined,
          time: undefined,
          confirmations: undefined,
        },
      }
    })
    renderAt(`/tx/${MAINNET.transfer}`)
    const state = (name: string) =>
      document.querySelector(`#settlement [data-step="${name}"]`)?.getAttribute('data-state')
    await waitFor(() => expect(state('chainlocked')).toBe('future'), { timeout: 4000 })
    await waitFor(() => expect(state('chainlocked')).toBe('done'), { timeout: 8000 })
    expect(state('mined')).toBe('done')
    expect(
      within(screen.getByRole('navigation', { name: 'On this page' })).getByRole('link', {
        name: 'Settlement',
      }),
    ).toBeInTheDocument()
  })

  it('links each address label in the value flow diagram to its address page @IN-05', async () => {
    renderAt(`/tx/${MAINNET.transfer}`)
    const svg = await waitFor(
      () => {
        const el = document.querySelector<SVGElement>('#flow svg.rx-flow')
        expect(el).not.toBeNull()
        expect(el!.querySelectorAll('a').length).toBeGreaterThan(1)
        return el!
      },
      { timeout: 4000 },
    )
    expect(svg).toHaveAttribute('role', 'group')
    const links = [...svg.querySelectorAll('a')]
    for (const a of links) {
      const address = a.getAttribute('href')!.replace(/^\/address\//, '')
      expect(address).toMatch(/^X[1-9A-HJ-NP-Za-km-z]{33}$/)
      expect(a).toHaveTextContent(`${address.slice(0, 6)}…${address.slice(-4)}`)
    }
    const out0 = document.querySelector<HTMLElement>('#out-0')!
    const paidTo = within(out0)
      .getAllByRole('link')
      .map((a) => a.getAttribute('href'))
      .find((href) => href?.startsWith('/address/'))
    expect(links.map((a) => a.getAttribute('href'))).toContain(paidTo)
  })

  it('labels a CoinJoin mix CoinJoin, not Payment, and says why it pays no fee', async () => {
    renderAt(`/tx/${COINJOIN}`)
    const note = await waitFor(
      () => {
        const el = document.querySelector('[data-coinjoin-note]')
        expect(el).not.toBeNull()
        return el!
      },
      { timeout: 4000 },
    )
    expect(note).toHaveTextContent('A CoinJoin mix.')
    expect(note).toHaveTextContent('without a fee')
    const badge = document.querySelector('.rx-rec [data-type]')
    expect(badge).toHaveAttribute('data-type', 'coinjoin')
    expect(badge).toHaveTextContent('CoinJoin')
    await waitFor(() => expect(screen.getByText('CoinJoin mixes pay none')).toBeInTheDocument(), {
      timeout: 4000,
    })
  })

  it('calls a mix-shaped transaction CoinJoin only once its fee is known to be 0', async () => {
    // Neither DAPI's input values nor Hyphen's fee arrive, so the fee stays unknown.
    vi.spyOn(core, 'prevouts').mockReturnValue(new Promise(() => undefined))
    server.use(
      http.get(`*/x/hy/mainnet/tx/${COINJOIN}`, () => HttpResponse.json({}, { status: 503 })),
    )
    renderAt(`/tx/${COINJOIN}`)
    await waitFor(() => expect(document.querySelector('.rx-rec [data-type]')).not.toBeNull(), {
      timeout: 4000,
    })
    expect(document.querySelector('.rx-rec [data-type]')).toHaveAttribute('data-type', 'transfer')
    expect(document.querySelector('[data-coinjoin-note]')).toBeNull()
    expect(screen.queryByText('CoinJoin mixes pay none')).toBeNull()
  })

  it('says nothing of CoinJoin on a payment', async () => {
    renderAt(`/tx/${TESTNET_NORMAL}?network=testnet`)
    await waitFor(() => expect(document.querySelector('.rx-rec [data-type]')).not.toBeNull(), {
      timeout: 4000,
    })
    expect(document.querySelector('[data-coinjoin-note]')).toBeNull()
    expect(document.querySelector('.rx-rec [data-type]')).toHaveAttribute('data-type', 'transfer')
  })

  it('counts one input and one output in the singular @IN-05', async () => {
    renderAt(`/tx/${MAINNET.coinbase}`)
    await waitFor(() => expect(document.querySelector('#out-0')).not.toBeNull(), { timeout: 4000 })
    const headings = Array.from(document.querySelectorAll('.rx-io h2, .rx-io h3')).map(
      (h) => h.textContent,
    )
    expect(headings.join(' ')).not.toMatch(/\b1 (inputs|outputs)\b/)
    expect(headings.join(' ')).toMatch(/\b1 input\b/)
  })

  it('shows the coinbase as a reward without a fee or inputs to trace @IN-05', async () => {
    renderAt(`/tx/${MAINNET.coinbase}`)
    expect(await screen.findByText('Coinbase transactions pay none')).toBeInTheDocument()
    expect(screen.queryByText('Something went wrong')).toBeNull()
  })

  it('renders a coinbase payload @IN-05 @HY-07', async () => {
    const el = await payload(`/tx/${MAINNET.cbtx}`, 'cbTx')
    expect(el).toHaveTextContent('Masternode list root')
    expect(el).toHaveTextContent('Best ChainLock')
  })

  it('renders a quorum commitment @IN-05 @HY-07', async () => {
    const el = await payload(`/tx/${MAINNET.qctx}`, 'qcTx')
    expect(el).toHaveTextContent('Quorum type')
    expect(el).toHaveTextContent('Null commitment')
    expect(el).not.toHaveTextContent('Signers')
    expect(el).not.toHaveTextContent('0 of')
  })

  it('shows signers and members for a commitment that formed @HY-07', async () => {
    const original = core.tx.bind(core)
    vi.spyOn(core, 'tx').mockImplementation(async (net, txid, signal) => {
      const found = await original(net, txid, signal)
      const commitment = (found.data?.payload as { commitment?: Record<string, unknown> })
        ?.commitment
      return found.data
        ? {
            ...found,
            data: {
              ...found.data,
              payload: {
                ...(found.data.payload as object),
                commitment: {
                  ...commitment,
                  signers: '1'.repeat(100),
                  signersCount: 96,
                  validMembersCount: 98,
                },
              },
            },
          }
        : found
    })
    const el = await payload(`/tx/${MAINNET.qctx}`, 'qcTx')
    expect(el).not.toHaveTextContent('Null commitment')
    expect(el).toHaveTextContent('96 of 100')
    expect(el).toHaveTextContent('98 of 100')
  })

  it('renders a masternode registration @IN-05 @HY-07', async () => {
    const el = await payload(`/tx/${MAINNET.proreg}`, 'proRegTx')
    expect(el).toHaveTextContent('Service address')
    expect(el).toHaveTextContent('Collateral')
    expect(el).toHaveTextContent('Owner key')
  })

  it('renders a masternode service update @IN-05 @HY-07', async () => {
    const el = await payload(`/tx/${MAINNET.proupserv}`, 'proUpServTx')
    expect(el).toHaveTextContent('New service address')
  })

  it('renders a masternode registrar update @IN-05 @HY-07', async () => {
    const el = await payload(`/tx/${MAINNET.proupreg}`, 'proUpRegTx')
    expect(el).toHaveTextContent('New operator key')
    expect(el).toHaveTextContent('Owner signature')
  })

  it('renders a masternode revocation @IN-05 @HY-07', async () => {
    const el = await payload(`/tx/${MAINNET.uprevtx}`, 'proUpRevTx')
    expect(el).toHaveTextContent('Reason')
  })

  it('follows the ChainLock proof to the net shielded deposit @IN-05 @HY-07', async () => {
    const el = await payload(`/tx/${MAINNET.assetlock}`, 'assetLockTx')
    await within(el).findByText('Shield from asset lock', {}, { timeout: 8000 })
    expect(el.querySelector('[data-amount="27253999771"]')).toBeInTheDocument()
    expect(el.querySelector('[data-amount="27253835631000"]')).toBeInTheDocument()
    expect(el.querySelector('[data-amount="164140000"]')).toBeInTheDocument()
    expect(el.querySelector('a[href^="/platform/tx/c489b72d"]')).toBeInTheDocument()
    expect(el.querySelector('a[href="/shielded"]')).toBeInTheDocument()
    expect(el).not.toHaveTextContent('Identity created')
    expect(document.getElementById('out-0')).toHaveTextContent('Asset lock')
    expect(document.getElementById('flow')).toHaveTextContent('#0 Asset lock')
  })

  it('renders an asset unlock @IN-05 @HY-07', async () => {
    const el = await payload(`/tx/${MAINNET.assetunlock}`, 'assetUnlockTx')
    expect(el).toHaveTextContent('Withdrawal index')
    expect(el).toHaveTextContent('Signing quorum')
  })

  it('links an asset unlock to the withdrawal document it pays out, from the SDK @W2-19 @X-02', async () => {
    const el = await payload(`/tx/${MAINNET.assetunlock}`, 'assetUnlockTx')
    const link = await within(el).findByRole('link', { name: 'Withdrawal document' })
    expect(link).toHaveAttribute(
      'href',
      expect.stringContaining(
        '/document/4fJLR2GYTPFdomuTVvNy3VRrvWgvkKPzqehEBpNf2nk6/withdrawal/9DsCVJh1fB6yokc8JaxnBQrVjUcxhrkaFoFzXdxsJLg4',
      ),
    )
  })

  it('says an asset lock moved DASH into Platform credits, not to other addresses @W2-19 @X-02', async () => {
    const el = await payload(`/tx/${MAINNET.assetlock}`, 'assetLockTx')
    await within(el).findByText('Shield from asset lock', {}, { timeout: 8000 })
    const moved = document
      .querySelector('.rx-stat a[href^="/platform/tx/c489b72d"]')!
      .closest('.rx-stat')!
    expect(moved).toHaveTextContent('Locked on Core')
    expect(moved).not.toHaveTextContent('to other addresses')
  })

  it('renders a hard-fork signal on testnet @IN-05 @HY-07 @IN-16', async () => {
    const el = await payload(`/tx/${MNHF}?network=testnet`, 'mnhfTx')
    expect(el).toHaveTextContent('Version bit')
  })

  describe('transactions that spend nothing @HY-07', () => {
    const flowOf = () => document.querySelector<HTMLElement>('#flow')!
    const feeCard = () => screen.getByText('Fee').closest('.rx-stat')!

    it.each([
      ['a quorum commitment', `/tx/${MAINNET.qctx}`, 'qcTx'],
      ['a hard-fork signal', `/tx/${MNHF}?network=testnet`, 'mnhfTx'],
    ])('shows %s with a zero fee and no value ribbon', async (_name, url, kind) => {
      await payload(url, kind)
      await waitFor(() => expect(feeCard()).toHaveTextContent('0 duffs a byte'))
      expect(feeCard()).toHaveTextContent('it spends no coins')
      expect(feeCard()).not.toHaveTextContent('Show all inputs')
      expect(document.body).not.toHaveTextContent('Show all inputs to work it out')
      expect(flowOf()).toHaveTextContent('No value moves in this transaction')
      expect(flowOf().querySelector('svg.rx-flow')).toBeNull()
      expect(flowOf()).not.toHaveTextContent('Credit pool')
    })

    it('keeps the credit-pool ribbon for an asset unlock, where the pool pays out', async () => {
      await payload(`/tx/${MAINNET.assetunlock}`, 'assetUnlockTx')
      await waitFor(() => expect(flowOf().querySelector('svg.rx-flow')).not.toBeNull())
      expect(flowOf()).toHaveTextContent('Credit pool')
      expect(flowOf()).not.toHaveTextContent('No value moves')
    })
  })

  it('says a transaction is not there, and offers the other network @IN-05 @IN-16', async () => {
    renderAt(`/tx/${NO_SUCH}`)
    expect(await screen.findByText('Not found on Mainnet')).toBeInTheDocument()
    expect(
      document.querySelector('[data-empty="not-found"] .rx-sources [data-source]'),
      'the answer that found nothing is named',
    ).not.toBeNull()
    expect(screen.getByRole('link', { name: /Search Testnet/ })).toHaveAttribute(
      'href',
      expect.stringContaining('network=testnet'),
    )
  })

  it('refuses text that is not a transaction id without asking Core @IN-05', async () => {
    renderAt('/tx/not-a-txid')
    expect(await screen.findByText('Not found on Mainnet')).toBeInTheDocument()
  })

  it('opens a deep link to an output and marks it @IN-05', async () => {
    renderAt(`/tx/${MAINNET.transfer}#out-1`)
    await waitFor(() => expect(document.querySelector('#out-1')).not.toBeNull(), { timeout: 4000 })
    expect(document.querySelector('#out-1')).toHaveAttribute('data-anchor', 'on')
  })

  it('links a spent output to the transaction that spent it, at the input that did @IN-05', async () => {
    renderAt(`/tx/${SPENT_SOURCE}`)
    const row = await waitFor(
      () => {
        const el = document.querySelector<HTMLElement>('#out-0')
        expect(el).not.toBeNull()
        return el!
      },
      { timeout: 4000 },
    )
    const link = await within(row).findByRole('link', { name: /in [0-9a-f]{4}…[0-9a-f]{4}/ })
    expect(link.getAttribute('href')).toBe(`/tx/${SPENDER}#in-0`)
    expect(row).toHaveTextContent('Spent')
  })

  it('reads the spend state of a recent transaction from the current address lists, not its cached page @IN-05', async () => {
    renderAt(`/tx/${MAINNET.transfer}`)
    await waitFor(
      () => {
        expect(document.querySelectorAll('#io [data-spend="spent"]')).toHaveLength(8)
        expect(document.querySelectorAll('#io [data-spend="unknown"]')).toHaveLength(0)
      },
      { timeout: 4000 },
    )
    expect(document.querySelector('#out-8 [data-spend]')?.getAttribute('data-spend')).toBe(
      'unspent',
    )
    const first = await within(document.querySelector<HTMLElement>('#out-0')!).findByRole('link', {
      name: /in [0-9a-f]{4}…[0-9a-f]{4}/,
    })
    expect(first.getAttribute('href')).toBe(
      '/tx/653ff05aacefc2c93e664f8cc41b3a71f5ab2a6b6f6315f8108de696182482a4#in-14',
    )
  })

  it('never calls an output unspent that the source cannot vouch for @HY-07', async () => {
    renderAt(`/tx/${MAINNET.coinbase}`)
    await waitFor(
      () => expect(document.querySelector('#out-1 [data-spend="unspendable"]')).not.toBeNull(),
      { timeout: 4000 },
    )
    expect(document.querySelector('#out-1')).toHaveTextContent('Unspendable')
    await waitFor(() => expect(document.querySelector('#out-0 [data-spend]')).not.toBeNull(), {
      timeout: 4000,
    })
    expect(screen.queryByText('Unspent')).toBeNull()
    expect(document.querySelector('#out-0 [data-spend]')?.getAttribute('data-spend')).toBe(
      'unknown',
    )
  })

  it('opens a mined transaction’s settlement at the step it has, with no Received step and no line about arrival times @HY-07', async () => {
    const original = core.tx.bind(core)
    vi.spyOn(core, 'tx').mockImplementation(async (net, txid, signal) => {
      const found = await original(net, txid, signal)
      return found.data ? { ...found, data: { ...found.data, isChainLocked: false } } : found
    })
    renderAt(`/tx/${MAINNET.proreg}`)
    const mined = await waitFor(
      () => {
        const el = document.querySelector<HTMLElement>('#settlement [data-step="mined"]')
        expect(el).not.toBeNull()
        return el!
      },
      { timeout: 4000 },
    )
    expect(mined).toHaveTextContent(/2026/)
    expect(within(mined).getByRole('link', { name: /^block [\d,]+$/ })).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/block\/[0-9a-f]{64}$/),
    )
    expect(document.querySelector('[data-step="seen"]')).toBeNull()
    expect(screen.queryByText(/not recorded/)).toBeNull()
    expect(screen.queryByText(/Mempool arrival times/)).toBeNull()
    expect(document.querySelector('[data-received-note]')).toBeNull()
    expect(screen.queryByRole('heading', { name: 'How it settled' })).toBeNull()
  })

  it('links the block from the Mined figure of a settled transaction @HY-07', async () => {
    renderAt(`/tx/${MAINNET.proreg}`)
    const stat = await waitFor(
      () => {
        const label = [...document.querySelectorAll('.rx-kpis .rx-stat__label')].find(
          (el) => el.textContent === 'Mined',
        )
        expect(label).toBeDefined()
        return label!.closest<HTMLElement>('.rx-stat')!
      },
      { timeout: 4000 },
    )
    const note = stat.querySelector<HTMLElement>('.rx-stat__note')!
    expect(note).toHaveTextContent(/2026/)
    const block = within(note).getByRole('link', { name: /^block [\d,]+$/ })
    expect(block).toHaveAttribute('href', expect.stringMatching(/^\/block\/[0-9a-f]{64}$/))
    expect(document.querySelector('#settlement')).toBeNull()
  })

  it('shows a ChainLock only one node reports as a block that is not locked yet @IN-05', async () => {
    const original = core.tx.bind(core)
    vi.spyOn(core, 'tx').mockImplementation(async (net, txid, signal) => {
      const found = await original(net, txid, signal)
      return found.data
        ? {
            ...found,
            data: { ...found.data, isChainLocked: false, chainLockClaim: 'one-node' as const },
          }
        : found
    })
    renderAt(`/tx/${MAINNET.transfer}`)
    const step = await waitFor(
      () => {
        const el = document.querySelector<HTMLElement>('#settlement [data-step="chainlocked"]')
        expect(el).not.toBeNull()
        return el!
      },
      { timeout: 4000 },
    )
    expect(step).toHaveAttribute('data-state', 'pending')
    expect(step).toHaveTextContent('waiting for the masternodes to ChainLock the block')
    expect(screen.queryByText(/reported by one node/)).toBeNull()
    expect(document.querySelector('[data-claim="one-node"]')).toBeNull()
    expect(screen.queryByText('ChainLocked')).toBeNull()
    expect(document.querySelector('.rx-rec__meta [data-tone="success"]')).toBeNull()
  })

  describe('InstantSend lock state @IN-05 @HY-07 @DATA-02', () => {
    const coreSays = (over: Record<string, unknown>) => {
      const original = core.tx.bind(core)
      vi.spyOn(core, 'tx').mockImplementation(async (net, txid, signal) => {
        const found = await original(net, txid, signal)
        return found.data ? { ...found, data: { ...found.data, ...over } } : found
      })
    }
    const NODE = { isInstantLocked: true, instantLockClaim: 'one-node' as const }
    const TWO_SOURCES = { isInstantLocked: true, instantLockSource: 'dapi' as const }
    const NO_NODE = { isInstantLocked: false }
    const CHAIN_LOCKED = { isChainLocked: true }
    const NOT_CHAIN_LOCKED = { isChainLocked: false }
    const PENDING = {
      isChainLocked: false,
      height: undefined,
      blockHash: undefined,
      time: undefined,
      confirmations: undefined,
    }
    const step = async () => {
      const el = await waitFor(() => {
        const found = document.querySelector<HTMLElement>('[data-step="instantsend"]')
        expect(found).not.toBeNull()
        return found!
      })
      return el
    }
    const settled = () =>
      waitFor(() => expect(document.querySelector('[data-io-ready], #in-0')).not.toBeNull(), {
        timeout: 4000,
      })

    beforeEach(() => {
      vi.restoreAllMocks()
    })
    afterEach(() => {
      vi.restoreAllMocks()
    })

    const chip = () => document.querySelector<HTMLElement>('.rx-rec__meta [data-instant]')
    /** What a reader sees in `el`: its text without the hidden copies that only hold room. */
    const shownIn = (el: HTMLElement) => {
      const clone = el.cloneNode(true) as HTMLElement
      for (const hidden of clone.querySelectorAll('[data-reserve]')) hidden.remove()
      return clone.textContent
    }
    /** Every wording `el` holds room for, shown or not: equal sets take equal room. */
    const roomOf = (el: HTMLElement) => {
      const stacks = new Set(
        [...el.querySelectorAll('[data-reserve]')].map((hidden) => hidden.parentElement!),
      )
      return [...stacks].flatMap((stack) => [...stack.children].map((c) => c.textContent).sort())
    }
    /** The node's answer is read once and repeated, so a later read costs no real time under a pinned clock. */
    const coreKeepsSaying = (over: Record<string, unknown>) => {
      const original = core.tx.bind(core)
      let answer: ReturnType<typeof original> | undefined
      return vi.spyOn(core, 'tx').mockImplementation((net, txid, signal) => {
        answer ??= original(net, txid, signal).then((found) =>
          found.data ? { ...found, data: { ...found.data, ...over } } : found,
        )
        return answer
      })
    }

    it('says a pending transaction two sources report locked is InstantSend locked', async () => {
      coreSays({ ...PENDING, ...TWO_SOURCES })
      renderAt(`/tx/${MAINNET.transfer}`)
      const el = await step()
      expect(el.dataset.state).toBe('done')
      expect(shownIn(el)).toBe('InstantSend lockedmasternodes locked its inputs; final from here')
      expect(chip()).toHaveAttribute('data-instant', 'locked')
      expect(chip()).not.toHaveAttribute('data-claim')
      expect(shownIn(chip()!)).toBe('InstantSend locked')
      expect(chip()!.querySelector('[data-tone="success"]')).toBeVisible()
      expect(screen.getAllByText('Unconfirmed').length).toBeGreaterThan(0)
    })

    it('shows a pending lock only one node reports as still being checked, in the neutral tone', async () => {
      coreSays({ ...PENDING, ...NODE })
      renderAt(`/tx/${MAINNET.transfer}`)
      const el = await step()
      expect(el.dataset.state).toBe('pending')
      expect(shownIn(el)).toBe('InstantSendchecking the lock with a second source')
      expect(chip()).toHaveAttribute('data-instant', 'claimed')
      expect(chip()).not.toHaveAttribute('data-claim')
      expect(chip()).toHaveAttribute('title', 'checking the lock with a second source')
      expect(shownIn(chip()!)).toBe('InstantSend')
      expect(chip()!.querySelector('[data-tone="warning"]')).toBeNull()
      expect(
        [...chip()!.querySelectorAll<HTMLElement>('[data-tone="neutral"]')].some(
          (badge) => badge.closest('[data-reserve]') === null,
        ),
      ).toBe(true)
      expect(screen.queryByText(/reported by one node/)).toBeNull()
      expect(document.querySelector('[data-claim="one-node"]')).toBeNull()
    })

    it('names Hyphen in the hint of a lock only Hyphen reports, in the neutral tone', async () => {
      coreSays({ ...PENDING, ...NODE, instantLockSource: 'hyphen' })
      renderAt(`/tx/${MAINNET.transfer}`)
      const el = await step()
      expect(el.dataset.state).toBe('unknown')
      expect(shownIn(el)).toBe('InstantSendrecorded by Hyphen; no second source has confirmed it')
      expect(chip()).toHaveAttribute('data-instant', 'claimed')
      expect(chip()).not.toHaveAttribute('data-claim')
      expect(chip()).toHaveAttribute(
        'title',
        'recorded by Hyphen; no second source has confirmed it',
      )
      expect(shownIn(chip()!)).toBe('InstantSend')
      expect(chip()!.querySelector('[data-tone="warning"]')).toBeNull()
    })

    it('shows a pending transaction with no lock as waiting for one', async () => {
      coreSays({ ...PENDING, ...NO_NODE })
      renderAt(`/tx/${MAINNET.transfer}`)
      const el = await step()
      expect(el.dataset.state).toBe('pending')
      expect(shownIn(el)).toBe('InstantSendwaiting for the masternodes to lock it')
      expect(chip()).toHaveAttribute('data-instant', 'waiting')
      expect(shownIn(chip()!)).toBe('InstantSend')
      expect(chip()!.querySelector('[data-tone="neutral"]')).toBeVisible()
    })

    it('moves a waiting transaction to locked without a reload, and nothing changes size', async () => {
      const original = core.tx.bind(core)
      let reads = 0
      vi.spyOn(core, 'tx').mockImplementation(async (net, txid, signal) => {
        const found = await original(net, txid, signal)
        const lock = ++reads > 1 ? TWO_SOURCES : NO_NODE
        return found.data ? { ...found, data: { ...found.data, ...PENDING, ...lock } } : found
      })
      renderAt(`/tx/${MAINNET.transfer}`)
      const el = await step()
      expect(el.dataset.state).toBe('pending')
      const before = { chip: roomOf(chip()!), step: roomOf(el) }
      await waitFor(() => expect(chip()).toHaveAttribute('data-instant', 'locked'), {
        timeout: 8000,
      })
      const after = await step()
      expect(after.dataset.state).toBe('done')
      expect(shownIn(after)).toBe(
        'InstantSend lockedmasternodes locked its inputs; final from here',
      )
      expect({ chip: roomOf(chip()!), step: roomOf(after) }).toEqual(before)
      expect(before.chip).toEqual(['InstantSend', 'InstantSend locked'])
      expect(before.step).toHaveLength(6)
    })

    it('reads a transaction that stays unlocked again for about half a minute, then leaves it to the next block', async () => {
      const read = coreKeepsSaying({ ...PENDING, ...NO_NODE })
      vi.useFakeTimers({ shouldAdvanceTime: true })
      try {
        renderAt(`/tx/${MAINNET.transfer}`)
        await step()
        const first = read.mock.calls.length
        await vi.advanceTimersByTimeAsync(10_000)
        expect(read.mock.calls.length - first).toBe(4)
        await vi.advanceTimersByTimeAsync(35_000)
        expect(read.mock.calls.length - first).toBe(12)
        await vi.advanceTimersByTimeAsync(60_000)
        expect(read.mock.calls.length - first).toBe(12)
      } finally {
        vi.useRealTimers()
      }
    })

    it.each([
      ['locked by two sources', { ...PENDING, ...TWO_SOURCES }],
      ['mined with a lock one node reports', { ...NOT_CHAIN_LOCKED, ...NODE }],
    ])('does not keep reading a transaction that is %s', async (_name, over) => {
      const read = coreKeepsSaying(over)
      vi.useFakeTimers({ shouldAdvanceTime: true })
      try {
        renderAt(`/tx/${MAINNET.transfer}`)
        await step()
        const first = read.mock.calls.length
        await vi.advanceTimersByTimeAsync(20_000)
        expect(read.mock.calls.length).toBe(first)
      } finally {
        vi.useRealTimers()
      }
    })

    it('says no lock was seen for a mined block that is not ChainLocked yet', async () => {
      coreSays({ ...NOT_CHAIN_LOCKED, ...NO_NODE })
      renderAt(`/tx/${MAINNET.transfer}`)
      const el = await step()
      await settled()
      expect(el).toHaveTextContent('No InstantSend lock was seen')
      expect(chip()).toBeNull()
    })

    it('keeps a lock one node reports for a mined block that is not ChainLocked yet in progress', async () => {
      coreSays({ ...NOT_CHAIN_LOCKED, ...NODE })
      renderAt(`/tx/${MAINNET.transfer}`)
      const el = await step()
      expect(el.dataset.state).toBe('pending')
      expect(el).toHaveTextContent('checking the lock with a second source')
      expect(chip()).toHaveAttribute('data-instant', 'claimed')
      expect(chip()).not.toHaveAttribute('data-claim')
      expect(chip()).toHaveTextContent(/^InstantSend$/)
      expect(chip()!.querySelector('[data-tone="neutral"]')).toBeVisible()
      expect(el.querySelector('[data-reserve]')).toBeNull()
      expect(chip()!.querySelector('[data-reserve]')).toBeNull()
    })

    it('says a mined transaction two sources report locked is InstantSend locked until its ChainLock', async () => {
      coreSays({ ...NOT_CHAIN_LOCKED, ...TWO_SOURCES })
      renderAt(`/tx/${MAINNET.transfer}`)
      const el = await step()
      expect(el.dataset.state).toBe('done')
      expect(chip()).toHaveAttribute('data-instant', 'locked')
      expect(screen.getAllByText('InstantSend locked')).toHaveLength(2)
    })

    it.each([
      ['a ChainLock two sources report', CHAIN_LOCKED, []],
      [
        'a ChainLock one node reports',
        { isChainLocked: false, chainLockClaim: 'one-node' },
        ['mined', 'chainlocked'],
      ],
    ])(
      'shows no InstantSend state anywhere on the page under %s, whatever the node says',
      async (_name, lock, expected) => {
        coreSays({ ...lock, ...NODE })
        renderAt(`/tx/${MAINNET.transfer}`)
        await settled()
        const steps = [...document.querySelectorAll('[data-step]')].map((el) =>
          el.getAttribute('data-step'),
        )
        expect(steps).toEqual(expected)
        expect(document.querySelector('#settlement') !== null).toBe(expected.length > 0)
        expect(chip()).toBeNull()
        expect(screen.queryByText(/InstantSend/)).toBeNull()
        expect(screen.queryByText(/not known/)).toBeNull()
      },
    )

    it.each([
      ['a transfer', MAINNET.transfer],
      ['a revocation', MAINNET.uprevtx],
      ['an asset lock', MAINNET.assetlock],
    ])(
      'shows no InstantSend state and no settlement steps for %s recorded in a ChainLocked block',
      async (_name, txid) => {
        renderAt(`/tx/${txid}`)
        await settled()
        expect(document.querySelector('.rx-rec__meta [data-tone="success"]')).toHaveTextContent(
          'ChainLocked',
        )
        expect(document.querySelector('#settlement')).toBeNull()
        expect(document.querySelector('[data-step]')).toBeNull()
        expect(chip()).toBeNull()
        expect(screen.queryByText(/InstantSend/)).toBeNull()
      },
    )
  })

  describe('a long input list @IN-05', () => {
    const TOTAL = 120
    const prevTx = (n: number) => `${n.toString(16).padStart(4, '0')}`.repeat(16)
    let open: { resolve: () => void; inputs: number }[]
    let inFlight: number
    let maxInFlight: number
    let failNext: boolean

    beforeEach(() => {
      vi.restoreAllMocks()
      open = []
      inFlight = 0
      maxInFlight = 0
      failNext = false
      const original = core.tx.bind(core)
      vi.spyOn(core, 'tx').mockImplementation(async (net, txid, signal) => {
        const found = await original(net, txid, signal)
        return found.data
          ? {
              ...found,
              data: {
                ...found.data,
                inputs: Array.from({ length: TOTAL }, (_, n) => ({
                  txid: prevTx(n + 1),
                  vout: 0,
                  scriptSig: '',
                  sequence: 0,
                })),
              },
            }
          : found
      })
      vi.spyOn(core, 'prevouts').mockImplementation(async (_net, tx) => {
        inFlight += 1
        maxInFlight = Math.max(maxInFlight, inFlight)
        await new Promise<void>((resolve) => open.push({ resolve, inputs: tx.inputs.length }))
        inFlight -= 1
        if (failNext) {
          failNext = false
          throw new Error('boom')
        }
        const map = new Map(
          tx.inputs.map((i) => [
            `${i.txid}:${i.vout}`,
            { value: 100_000_000n, scriptPubKey: '76a914', address: undefined },
          ]),
        )
        return { source: 'dapi', asOf: 1, fetchedAt: 1, proved: false, data: map } as never
      })
    })
    afterEach(() => {
      vi.restoreAllMocks()
    })

    const release = async () => {
      await waitFor(() => expect(open.length).toBeGreaterThan(0))
      open.shift()!.resolve()
    }

    it('reveals every input with its amount from one action, and shows the progress', async () => {
      const user = userEvent.setup()
      renderAt(`/tx/${MAINNET.transfer}`)
      await release()
      const show = await screen.findByRole(
        'button',
        { name: `Show all ${TOTAL} inputs with their amounts` },
        { timeout: 4000 },
      )
      expect(screen.queryByRole('button', { name: /Load (all|the other)/ })).toBeNull()
      expect(document.querySelectorAll('#io tbody tr[id^="in-"]')).toHaveLength(10)
      await user.click(show)
      expect(document.querySelectorAll('#io tbody tr[id^="in-"]')).toHaveLength(TOTAL)
      await release()
      await waitFor(() =>
        expect(document.querySelector('#io [role="status"]')).toHaveTextContent(
          `Loading amounts: 30 of ${TOTAL} inputs`,
        ),
      )
      expect(screen.getByRole('progressbar', { name: 'Amounts loaded' })).toHaveAttribute(
        'value',
        '30',
      )
      for (let step = 0; step < 5; step += 1) await release()
      await waitFor(() => expect(document.querySelector('[data-prevout-progress]')).toBeNull())
      expect(screen.queryByText('Not loaded')).toBeNull()
      expect(maxInFlight, 'one step at a time').toBe(1)
    })

    it('reads the other 110 in steps of at most 20 inputs, never all at once', async () => {
      const user = userEvent.setup()
      renderAt(`/tx/${MAINNET.transfer}`)
      await release()
      await user.click(
        await screen.findByRole('button', { name: /Show all 120 inputs with their amounts/ }),
      )
      const sizes: number[] = []
      for (let step = 0; step < 6; step += 1) {
        await waitFor(() => expect(open.length).toBe(1))
        sizes.push(open[0]!.inputs)
        await release()
      }
      expect(sizes).toEqual([20, 20, 20, 20, 20, 10])
      expect(maxInFlight).toBe(1)
    })

    it('does not call the first inputs loaded when their read failed, and retries it before any step', async () => {
      const user = userEvent.setup()
      renderAt(`/tx/${MAINNET.transfer}`)
      failNext = true
      await release()
      expect(await screen.findByText('Some amounts could not be loaded.')).toBeVisible()
      expect(screen.queryByText(/Amounts are loaded for the first/)).toBeNull()
      await user.click(screen.getByRole('button', { name: 'Try again' }))
      await waitFor(() => expect(open.length).toBe(1))
      expect(open[0]!.inputs).toBe(10)
    })

    it('says nothing about DAPI in the note about the inputs still to load', async () => {
      renderAt(`/tx/${MAINNET.transfer}`)
      await release()
      expect(await screen.findByText(/Amounts are loaded for the first 10 inputs/)).toBeVisible()
      expect(document.querySelector('[data-prevout-progress]')).not.toHaveTextContent(/DAPI/)
    })

    it('offers to try again when a step fails', async () => {
      const user = userEvent.setup()
      renderAt(`/tx/${MAINNET.transfer}`)
      await release()
      await user.click(
        await screen.findByRole('button', { name: /Show all 120 inputs with their amounts/ }),
      )
      failNext = true
      await release()
      expect(await screen.findByText('Some amounts could not be loaded.')).toBeVisible()
      expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible()
    })
  })

  it('names testnet amounts in tDASH everywhere on the page @IN-16', async () => {
    renderAt(`/tx/${TESTNET_NORMAL}?network=testnet`)
    const note = await waitFor(
      () => {
        const el = [...document.querySelectorAll('.rx-kpis *')].find((e) =>
          (e.textContent ?? '').includes('to other addresses'),
        )
        expect(el).toBeDefined()
        return el as HTMLElement
      },
      { timeout: 4000 },
    )
    expect(note.textContent).toMatch(/tDASH to other addresses/)
    const kpis = document.querySelector('.rx-kpis')!.textContent ?? ''
    expect(kpis).not.toMatch(/(^|[^t])DASH/)
  })

  it('links a testnet output to its spender from Insight, labelled as Insight @IN-05 @IN-16 @HY-19', async () => {
    renderAt(`/tx/${TESTNET_NORMAL}?network=testnet`)
    const out0 = await waitFor(
      () => {
        const el = document.querySelector<HTMLElement>('#out-0')
        expect(el).not.toBeNull()
        expect(el!.querySelector('[data-spend="spent"]')).not.toBeNull()
        return el!
      },
      { timeout: 4000 },
    )
    const link = await within(out0).findByRole('link', { name: /in [0-9a-f]{4}…[0-9a-f]{4}/ })
    expect(link.getAttribute('href')).toMatch(
      /^\/tx\/0666a44a[0-9a-f]{56}\?network=testnet#in-\d+$/,
    )
    const out1 = document.querySelector<HTMLElement>('#out-1')!
    expect(
      (await within(out1).findByRole('link', { name: /in [0-9a-f]{4}…[0-9a-f]{4}/ })).getAttribute(
        'href',
      ),
    ).toMatch(/^\/tx\/85ff0299[0-9a-f]{56}\?network=testnet#in-\d+$/)
    expect(document.querySelector('#io [data-source="insight"]')).not.toBeNull()
  })

  describe('which index answers the spend state @IN-05 @IN-16', () => {
    const INSIGHT = /insight\.(testnet\.networks\.)?dash\.org/
    const SPENT_OUT_ADDRESS = 'XsPYocbGL8ubicsjgfav5E8ubFPMHSNzUU'
    let urls: string[] = []
    const record = ({ request }: { request: Request }) => void urls.push(request.url)
    const insightTxReads = () => urls.filter((u) => INSIGHT.test(u) && /\/tx\/[0-9a-f]{64}/.test(u))
    const hyphenReads = (what: RegExp) => urls.filter((u) => u.includes('/x/hy/') && what.test(u))

    beforeEach(() => {
      urls = []
      server.events.on('request:start', record)
    })
    afterEach(() => {
      server.events.removeListener('request:start', record)
    })

    it('keeps Hyphen as the source while it is fresh, and never asks Insight when it names the spender', async () => {
      renderAt(`/tx/${SPENT_SOURCE}`)
      const link = await within(
        await waitFor(() => {
          const el = document.querySelector<HTMLElement>('#out-0')
          expect(el).not.toBeNull()
          return el!
        }),
      ).findByRole('link', { name: /in [0-9a-f]{4}…[0-9a-f]{4}/ })
      expect(link.getAttribute('href')).toBe(`/tx/${SPENDER}#in-0`)
      expect(hyphenReads(/\/address\/.+\/txs/).length).toBeGreaterThan(0)
      expect(urls.filter((u) => INSIGHT.test(u))).toEqual([])
      expect(document.querySelector('#io [data-source="insight"]')).toBeNull()
    })

    it('asks Insight once for the spender when Hyphen says spent and its search finds none', async () => {
      server.use(
        http.get(`*/x/hy/mainnet/address/${SPENT_OUT_ADDRESS}/txs`, () =>
          HttpResponse.json({ asOfHeight: 2_570_102, totalCount: 0, value: [] }),
        ),
      )
      renderAt(`/tx/${SPENT_SOURCE}`)
      const out0 = await waitFor(() => {
        const el = document.querySelector<HTMLElement>('#out-0')
        expect(el).not.toBeNull()
        return el!
      })
      const link = await within(out0).findByRole('link', { name: /in [0-9a-f]{4}…[0-9a-f]{4}/ })
      expect(link.getAttribute('href')).toMatch(/^\/tx\/a1782604[0-9a-f]{56}#in-\d+$/)
      expect(insightTxReads()).toHaveLength(1)
      expect(document.querySelector('#io [data-source="insight"]')).not.toBeNull()
      expect(document.querySelector('#io [data-source="hyphen"]')).not.toBeNull()
    })

    it('reads one Insight transaction and no Hyphen spend lookups while Hyphen is stale', async () => {
      renderAt(`/tx/${TESTNET_NORMAL}?network=testnet`)
      await waitFor(() => {
        expect(document.querySelectorAll('#io [data-spend="spent"]').length).toBeGreaterThan(0)
      })
      expect(insightTxReads()).toHaveLength(1)
      expect(hyphenReads(/\/x\/hy\/testnet\/(address|tx)\//)).toEqual([])
    })
  })

  it('has one Core section navigation @IN-03', async () => {
    renderAt(`/tx/${MAINNET.transfer}`)
    await screen.findByRole('heading', { level: 1, name: /Transaction/ })
    const bars = screen
      .getAllByRole('navigation')
      .filter((n) => within(n).queryByRole('link', { name: 'Mempool' }) !== null)
    expect(bars).toHaveLength(1)
  })

  it('shows the table form of the flow on request @HY-07', async () => {
    const user = userEvent.setup()
    renderAt(`/tx/${MAINNET.transfer}`)
    const toggle = await screen.findByRole('button', { name: /Show as a table/ }, { timeout: 4000 })
    await user.click(toggle)
    const flow = document.querySelector<HTMLElement>('#flow')!
    expect(within(flow).getAllByRole('table').length).toBeGreaterThan(0)
    const table = within(flow).getAllByRole('table')[0]!
    const addresses = within(table).getAllByRole('link')
    expect(addresses.length).toBeGreaterThan(0)
    for (const a of addresses) expect(a.getAttribute('href')).toMatch(/^\/address\/X\w{33}$/)
  })
})
