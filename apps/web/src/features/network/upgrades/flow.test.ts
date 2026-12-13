import { describe, expect, it } from 'vitest'
import { RadarActivationSchema, RadarPlatformSchema } from '@/data/radar/schemas'
import main from '@/test/fixtures/http/radar/mainnet/activation.json'
import testnet from '@/test/fixtures/http/radar/testnet/activation.json'
import pv from '@/test/fixtures/http/radar/testnet/platform.json'
import { flow, status } from './flow'

const active = RadarActivationSchema.parse(testnet.body)
const waiting = RadarActivationSchema.parse(main.body)
const platform = RadarPlatformSchema.parse(pv.body)

describe('dual upgrade flow', () => {
  it('never credits projected blocks or future features', () => {
    const events = flow(waiting, platform)
    expect(events.find((e) => e.id === 'core1')).toMatchObject({
      done: false,
      height: status(waiting).activation!.height + 1,
    })
    expect(events.find((e) => e.id === 'shared')).toMatchObject({
      topic: 'mn',
      done: false,
      gated: false,
    })
    expect(events.find((e) => e.id === 'sharedEvo')?.gated).toBe(true)
    expect(events.find((e) => e.id === 'key5')).toMatchObject({ topic: 'keys', gated: true })
    expect(events.find((e) => e.id === 'key0')?.gated).toBe(false)
    expect(events.some((e) => e.done)).toBe(false)
    expect(new Set(events.map((e) => e.id)).size).toBe(events.length)
  })
  it('orders lock-in before activation and interleaves actual block and transaction times', () => {
    const now = { ...platform.now, protocol_version: 15, height: platform.now.first_height + 2 }
    const time = now.start + 20_000
    const events = flow(
      active,
      { ...platform, now },
      {
        platform: {
          start: now.first_height,
          through: now.height,
          hits: {
            platform1: { height: now.first_height + 1, time },
            key2: { height: now.height, time: time + 1000, tx: 'a'.repeat(64) },
          },
        },
      },
    )
    const index = (id: string) => events.findIndex((e) => e.id === id)
    expect(events[index('activationPV')]).toMatchObject({ height: now.first_height, done: true })
    expect(index('scheduled')).toBeLessThan(index('activationPV'))
    expect(index('activationPV')).toBeLessThan(index('platform1'))
    expect(events[index('platform1')]).toMatchObject({ done: true, time })
    expect(index('platform1')).toBeLessThan(index('key2'))
    expect(events[index('platform6')]?.done).toBe(false)
    expect(events[index('core1')]).toMatchObject({ height: 1578001, done: true })
    expect(events[index('coinbase')]?.done).toBe(false)
  })
  it('keeps recorded boundaries when Radar lags and ignores hits for different heights', () => {
    const now = { ...platform.now, protocol_version: 15, height: 740732, first_height: 740732 }
    const time = now.start + 5000
    const events = flow(
      { ...active, tip: { ...active.tip, height: 1578000 } },
      { ...platform, now },
      {
        core: { start: 1578000, through: 1578001, hits: { core1: { height: 1578001, time } } },
        platform: {
          start: 740732,
          through: 740739,
          hits: {
            platform1: { height: 740733, time },
            platform6: { height: 740739, time },
          },
        },
      },
    )
    for (const id of ['core1', 'platform1'])
      expect(events.find((e) => e.id === id)).toMatchObject({ done: true, time })
    expect(events.find((e) => e.id === 'platform6')).toMatchObject({ done: false, height: 740738 })
  })
  it('uses a retained boundary after PV15 ages out of the rolling epoch history', () => {
    const doc = {
      ...platform,
      epochs: [],
      now: { ...platform.now, epoch: 21000, protocol_version: 15, height: 770000 },
    }
    const events = flow(undefined, doc, {
      platform: { start: 740732, through: 740734, epoch: 20634, hits: {} },
    })
    expect(events.find((e) => e.id === 'activationPV')).toMatchObject({
      done: true,
      height: 740732,
    })
    expect(events.find((e) => e.id === 'next')?.done).toBe(true)
    expect(events.find((e) => e.id === 'activation')?.done).toBe(false)
  })
})
