import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Card, Section } from './layout'

const css = readFileSync(join(import.meta.dirname, '../styles/radar-components.css'), 'utf8')
const tight = (text: string) => text.replace(/\s+/g, '')
const flat = tight(css)

describe('section panels @W2-42', () => {
  it('lets a card or a section name the ground it stands on, and names none by default', () => {
    render(
      <>
        <Card id="a" title="A" ground="band">
          a
        </Card>
        <Card id="b" title="B">
          b
        </Card>
        <Section id="c" title="C" layer="platform" ground="layer">
          c
        </Section>
        <Section id="d" title="D" ground="page">
          d
        </Section>
      </>,
    )
    const ground = (id: string) => document.getElementById(id)?.getAttribute('data-ground') ?? null
    expect(ground('a')).toBe('band')
    expect(ground('b')).toBeNull()
    expect(ground('c')).toBe('layer')
    expect(ground('d')).toBe('page')
  })

  it('draws every outermost block as a panel, unless the block asks for the page ground', () => {
    expect(flat).toContain(
      tight(
        ":is(.rx-sec, .rx-card, .rx-mnlist):not( :is(.rx-sec, .rx-card, .rx-mnlist, .rx-band, .rx-hc, .rx-nopanel, [role='dialog'], [role='tooltip']) *, [data-ground='page'], .rx-nopanel ),",
      ),
    )
  })

  it('draws a panel as a bordered, rounded box on the surface', () => {
    const rule =
      /\.rx-band\.rx-page__band\{(--rx-ground:var\(--dh-surface\);[^}]*)\}/.exec(flat)?.[1] ?? ''
    expect(rule).toContain(tight('border: 1px solid var(--rx-panel-line)'))
    expect(rule).toContain(tight('border-radius: var(--dh-r3)'))
    expect(rule).toContain(tight('background: var(--rx-ground)'))
    expect(rule).not.toMatch(/border-image/)
  })

  it('puts a section about another layer, and a record header, on that layer’s ground', () => {
    expect(flat).toContain(
      tight(
        "[data-ground='layer']:is(.rx-sec, .rx-card), .rx-rec[data-masternode-header], .rx-band.rx-page__band { --rx-ground: var(--rx-l-soft, var(--dh-surface));",
      ),
    )
  })
})
