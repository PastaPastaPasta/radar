import { describe, expect, it } from 'vitest'
import { i18n } from '@lingui/core'
import {
  railEntries,
  SITE_GROUPS,
  SITE_MAP,
  findPage,
  normalizeRoutePath,
  type SiteSection,
} from './site-map'
import { PAGE_KEYWORDS } from './site-keywords'
import { PAGE_STORIES } from './site-map-stories'

const labels = (section: SiteSection) =>
  railEntries(section).map((e) => ({ to: e.href ?? e.to, title: i18n._(e.title) }))

describe('section rails', () => {
  it('lists the Network pages in order', () => {
    expect(labels('network').map((e) => e.to)).toEqual([
      '/nodes',
      '/masternodes',
      '/map',
      '/upgrades',
      '/v24',
      '/changes',
    ])
    expect(labels('network').map((e) => e.title)).toContain('Core 24')
  })

  it('lists the Platform pages with one entry per group', () => {
    expect(labels('platform')).toEqual([
      { to: '/platform', title: 'Overview' },
      { to: '/platform/blocks', title: 'Blocks' },
      { to: '/platform/txs', title: 'Transitions' },
      { to: '/epochs', title: 'Epochs' },
      { to: '/protocol', title: 'Protocol' },
      { to: '/identities', title: 'Identities' },
      { to: '/contracts', title: 'Contracts' },
      { to: '/tokens', title: 'Tokens' },
      { to: '/names', title: 'Names' },
      { to: '/contests', title: 'Voting' },
      { to: '/quorums', title: 'Chain state' },
    ])
  })

  it('lists the Tools and You pages', () => {
    expect(labels('tools').map((e) => e.to)).toEqual([
      '/query',
      '/tools/transition',
      '/tools/decoders',
      '/tools/verify-message',
      '/tools/qr',
      '/sdk-reference',
      '/api',
      '/status',
      '/sources',
    ])
    expect(labels('core').map((e) => e.to)).not.toContain('/status')
    expect(labels('you').map((e) => e.to)).toEqual(['/saved', '/settings', '/about'])
  })

  it('keeps the validators alias out of the rail but in the palette', () => {
    expect(labels('network').some((e) => e.to === '/validators')).toBe(false)
    const validators = findPage('/validators')
    expect(validators?.nav).toBe(true)
    expect(PAGE_KEYWORDS['/validators']).toEqual(expect.arrayContaining(['validators', 'evonodes']))
  })

  it('files every keyword under a page or a named entry', () => {
    const known = new Set(
      SITE_MAP.flatMap((p) => [p.path, ...(p.entries ?? []).map((e) => e.href)]),
    )
    expect(Object.keys(PAGE_KEYWORDS).filter((k) => !known.has(k))).toEqual([])
  })

  it('keeps pages with params out of the palette', () => {
    expect(SITE_MAP.filter((p) => p.nav && p.path.includes('$'))).toEqual([])
  })
})

describe('where a page sits in its rail', () => {
  const SECTIONS: SiteSection[] = ['core', 'network', 'platform', 'tools', 'you']
  const entryOf = (path: string) =>
    SECTIONS.flatMap((s) => railEntries(s)).filter((e) => e.pages.includes(path))

  it('gives every page of a railed section exactly one rail entry', () => {
    for (const p of SITE_MAP.filter((page) => SECTIONS.includes(page.section))) {
      expect(
        entryOf(p.path).map((e) => e.to),
        p.path,
      ).toHaveLength(1)
    }
  })

  it('puts a record under its list', () => {
    expect(entryOf('/mn/$protx')[0]?.to).toBe('/masternodes')
    expect(entryOf('/identity/$id')[0]?.to).toBe('/identities')
    expect(entryOf('/tx/$txid')[0]?.to).toBe('/blocks')
    expect(entryOf('/contest/$label')[0]?.key).toBe('group:voting')
    expect(entryOf('/quorums')[0]?.key).toBe('group:chain')
  })

  it('finds a page whose route file sits beside its parent (a segment ending in _)', () => {
    expect(normalizeRoutePath('/contracts_/new')).toBe('/contracts/new')
    expect(normalizeRoutePath('/contract/$id/')).toBe('/contract/$id')
    expect(normalizeRoutePath('/__kit')).toBe('/__kit')
    expect(normalizeRoutePath('__root__')).toBe('__root__')
    expect(findPage('/contracts_/new')?.path).toBe('/contracts/new')
    expect(entryOf('/contracts/new')[0]?.to).toBe('/contracts')
  })

  it('names only rail pages of the same section as a parent', () => {
    for (const p of SITE_MAP.filter((page) => page.under !== undefined)) {
      const parent = findPage(p.under!)
      expect(parent?.section, p.path).toBe(p.section)
      expect(parent?.nav, p.path).toBe(true)
    }
  })
})

describe('page groups', () => {
  it('names only registered pages that carry the group', () => {
    for (const [group, { pages }] of Object.entries(SITE_GROUPS)) {
      for (const path of pages) expect(findPage(path)?.group, path).toBe(group)
    }
    const grouped = SITE_MAP.filter((p) => p.group).map((p) => p.path)
    expect(grouped.sort()).toEqual(
      Object.values(SITE_GROUPS)
        .flatMap((g) => g.pages)
        .sort(),
    )
  })
})

describe('page stories', () => {
  it('names the stories of every page, by route pattern', () => {
    expect(Object.keys(PAGE_STORIES).sort()).toEqual(SITE_MAP.map((p) => p.path).sort())
  })
})

describe('what a page says it reads', () => {
  it('names Platform Explorer on the transition tool, whose check sends the transition there', () => {
    expect(findPage('/tools/transition')?.sources).toEqual(['local', 'sdk', 'pe'])
  })

  it('names only the SDK on the names page, which reads nothing else', () => {
    expect(findPage('/names')?.sources).toEqual(['sdk'])
  })
})
