import { decodeBlock, initSync } from '../../../../packages/core-decode/dist/core_decode.js'
import wasm from '../../../../packages/core-decode/dist/core_decode_bg.wasm'
import { hexToBytes } from '../../../../apps/web/src/lib/hex'
import { PE_API, RADAR_API, type BatchEnv } from '../batch'
import { HYPHEN_API_BASE, UPSTREAM_USER_AGENT } from '../hyphen-path'
import {
  coreEvents,
  platformEvents,
  type Header,
  type Net,
  type Scan,
  type Transition,
} from './observations'

interface Epoch {
  epoch: number
  first_height: number
  protocol_version: number
}
interface Platform {
  now: Epoch & { height: number }
  epochs: Epoch[]
}
interface Activation {
  network: string
  error: unknown
  tip: { height: number }
  deployments: { name: string; state: string; consistent: boolean; since: number }[]
}

interface Journal {
  core?: Scan
  platform?: Scan
  coreError?: boolean
  platformError?: boolean
  updated?: number
}

async function read<T>(url: string, via?: Fetcher): Promise<T> {
  const request = new Request(url, {
    headers: { 'user-agent': UPSTREAM_USER_AGENT, accept: 'application/json' },
    signal: AbortSignal.timeout(8000),
  })
  const response = await (via ? via.fetch(request) : fetch(request))
  if (!response.ok) throw Error(url + ' ' + response.status)
  return response.json<T>()
}

const validHeight = (n: number) => Number.isSafeInteger(n) && n > 0
const validHash = (v: string) => /^[0-9a-f]{64}$/i.test(v)
const coreStart: Record<Net, number> = { mainnet: 2588544, testnet: 1578000 }

async function coreStep(net: Net, j: Journal, env: BatchEnv) {
  const doc = await read<Activation>(RADAR_API + '/' + net + '/activation', env.RADAR)
  const d = doc.deployments.find((d) => d.name === 'v24')
  if (doc.network !== net || doc.error || !d?.consistent || !validHeight(doc.tip.height))
    throw Error('Core activation unavailable')
  if (d.state !== 'active') return
  if (d.since !== coreStart[net]) throw Error('Core activation changed')
  const scan = j.core ?? { start: d.since, through: d.since - 1, hits: {} }
  const end = Math.min(doc.tip.height, scan.through + 12)
  if (end <= scan.through) return
  initSync({ module: wasm })
  const raw = async (height: number) => {
    const block = await read<{ rawblock: string }>(HYPHEN_API_BASE[net] + 'rawblock/' + height)
    return decodeBlock(hexToBytes(block.rawblock), net)
  }
  // Only retain blocks covered by a later coinbase's ChainLock. The tip stays provisional.
  const last = await raw(doc.tip.height)
  const cb = last.txs[0]?.payload
  if (
    cb?.kind !== 'cbTx' ||
    cb.height !== doc.tip.height ||
    !cb.bestClHeight ||
    !cb.bestClSignature ||
    /^0+$/.test(cb.bestClSignature)
  )
    throw Error('Missing ChainLock')
  let next = scan
  for (let h = scan.through + 1; h <= Math.min(cb.bestClHeight, end - 1); h++) {
    next = coreEvents(next, await raw(h), net)
    j.core = next
  }
}

interface Summary {
  header: Header
  txs: string[]
}
async function platformStep(net: Net, j: Journal, env: BatchEnv) {
  const doc = await read<Platform>(RADAR_API + '/' + net + '/platform', env.RADAR)
  if (!validHeight(doc.now.height) || !validHeight(doc.now.protocol_version))
    throw Error('Missing Platform state')
  if (doc.now.protocol_version < 15) return
  const base = PE_API[net]
  const blocks = async (start: number, limit: number) =>
    (
      await read<{ resultSet: Summary[] }>(
        base + '/blocks?height_min=' + start + '&limit=' + limit + '&order=asc',
      )
    ).resultSet
  let scan = j.platform
  if (!scan) {
    // Radar retains only 120 epochs. Testnet's upgrade has already aged out.
    const epochs = [...doc.epochs, doc.now].sort((a, b) => a.epoch - b.epoch)
    const first = epochs.find(
      (e, i) => e.protocol_version === 15 && epochs[i - 1]?.protocol_version === 14,
    )
    const epoch = first?.epoch ?? (net === 'testnet' ? 20634 : 92)
    let start = first?.first_height
    if (!first) {
      if (net === 'testnet') start = 740732
      else {
        const archive = await read<{ epoch: { number: number; firstBlockHeight: string } }>(
          base + '/epoch/' + epoch,
        )
        if (archive.epoch.number !== epoch) throw Error('Wrong PV15 epoch')
        start = Number(archive.epoch.firstBlockHeight)
      }
    }
    if (!start || !validHeight(start) || start > doc.now.height)
      throw Error('No PV15 epoch boundary')
    const prev = (await blocks(start - 1, 1))[0]?.header
    if (prev?.height !== start - 1 || prev.appVersion !== 14 || !validHeight(prev.l1LockedHeight))
      throw Error('No PV14 predecessor')
    scan = {
      start,
      through: start - 1,
      epoch,
      locked: prev.l1LockedHeight,
      quorum: prev.quorumHash,
      hits: {},
    }
  }
  if (scan.through >= doc.now.height) return
  const rows = await blocks(scan.through + 1, Math.min(16, doc.now.height - scan.through))
  if (!rows.length) throw Error('Missing Platform blocks')
  for (const { header, txs } of rows) {
    if (!validHash(header.hash) || !Array.isArray(txs)) throw Error('Missing Platform block')
    let transitions: Transition[] = []
    if (txs.length) {
      const full = await read<{ header: Header; txs: Transition[] }>(base + '/block/' + header.hash)
      transitions = full.txs.sort((a, b) => a.index - b.index)
      if (
        full.header.hash !== header.hash ||
        transitions.length !== txs.length ||
        transitions.some((tx, i) => tx.index !== i || !validHash(tx.hash) || tx.hash !== txs[i])
      )
        throw Error('Incomplete Platform block')
    }
    scan = platformEvents(scan, header, transitions, coreStart[net])
    j.platform = scan
  }
}

export class UpgradeJournal {
  private readonly store: DurableObjectStorage
  private running?: Promise<void>
  constructor(
    state: DurableObjectState,
    private env: BatchEnv,
  ) {
    this.store = state.storage
  }

  private async update(net: Net) {
    const journal = (await this.store.get<Journal>('journal')) ?? {}
    await Promise.all(
      (['core', 'platform'] as const).map(async (chain) => {
        try {
          await (chain === 'core' ? coreStep : platformStep)(net, journal, this.env)
          journal[`${chain}Error`] = false
        } catch (error) {
          journal[`${chain}Error`] = true
          console.error('Upgrade scan', net, chain, error)
        }
      }),
    )
    journal.updated = Date.now()
    await this.store.put('journal', journal)
  }

  async fetch(request: Request) {
    if (request.method === 'POST') {
      const net = new URL(request.url).pathname.slice(1) as Net
      this.running ??= this.update(net).finally(() => {
        this.running = undefined
      })
      await this.running
      return new Response(null, { status: 204 })
    }
    return Response.json((await this.store.get('journal')) ?? {}, {
      headers: { 'cache-control': 'public, max-age=30' },
    })
  }
}
