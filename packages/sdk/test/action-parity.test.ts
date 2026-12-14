// Guards for what this package copies from promat-action: the section scan and the vocabularies
// it counts against. Each test fails when the action changes and the SDK does not follow.
import { readFileSync } from 'node:fs'
import { availableVariantsMap, type StaticBadgeOptions } from '@igorklepacki/github-badges'
import { parsePromatSections, renderInstallSection } from '@promat/promat-action'
import {
  type BADGE_STYLES,
  BADGE_TYPES,
  type BadgeUsage,
  INSTALL_MANAGERS,
  parseReadmeUsage,
} from '@promat/sdk'
import { describe, expect, expectTypeOf, it } from 'vitest'
import { INSTALL_GLOBAL_MANAGERS } from '../src/types'

const fixture = (name: string): string =>
  readFileSync(new URL(`./fixtures/readmes/${name}`, import.meta.url), 'utf8')

const EDGE_CASES = [
  '<!-- promat:spec:badges a',
  'static|label=a',
  '-->',
  '<!-- promat:begin:license no-spec -->',
  '<!-- promat:end:license no-spec -->',
  '<!-- promat:spec:badges a dynamic=true',
  'static|label=b',
  '-->',
  '<!-- promat:begin:badges a -->',
  '```md',
  '<!-- promat:spec:license fenced',
  'config|license=MIT|holder=A',
  '-->',
  '<!-- promat:begin:license fenced -->',
  '<!-- promat:end:license fenced -->',
  '````',
  '<!-- promat:end:badges a -->',
  '<!-- promat:spec:script late',
  "export default () => ''",
  '-->',
  '<!-- promat:end:script late -->',
  '<!-- promat:begin:script late -->',
  '<!-- promat:spec:contributors twice',
  'config|repository=a/b',
  '-->',
  '<!-- promat:begin:contributors twice -->',
  '<!-- promat:begin:contributors twice -->',
  '  <!-- promat:end:contributors twice -->  ',
].join('\r\n')

describe('section scan parity with promat-action', () => {
  it.each([
    ['promat-root.md', fixture('promat-root.md')],
    ['promat-action.md', fixture('promat-action.md')],
    ['edge cases', EDGE_CASES],
  ])('finds the sections the action finds in %s', (_name, markdown) => {
    // The action also lists regions without a spec (it renders nothing for them); the SDK does not count them.
    const action = parsePromatSections(markdown)
      .filter(section => section.specText !== '')
      .map(section => ({ key: section.key, dynamic: section.dynamic }))
    const sdk = parseReadmeUsage(markdown).map(section => ({
      key: `${section.type}:${section.id}`,
      dynamic: section.dynamic,
    }))

    expect(action.length).toBeGreaterThan(0)
    expect(sdk).toEqual(action)
  })
})

describe('vocabularies', () => {
  it('knows the badge types the action can render', () => {
    expect([...BADGE_TYPES].sort()).toEqual(Object.keys(availableVariantsMap).sort())
  })

  it('counts no style for exactly the badge types whose options have none', () => {
    type Variants = typeof availableVariantsMap
    type Unstyled = {
      [Variant in keyof Variants]: 'style' extends keyof Parameters<Variants[Variant]>[0]
        ? never
        : Variant
    }[keyof Variants]

    expectTypeOf<Extract<BadgeUsage, { style: null }>['type']>().toEqualTypeOf<Unstyled>()
  })

  it('knows the badge styles the action can render', () => {
    expectTypeOf<(typeof BADGE_STYLES)[number]>().toEqualTypeOf<
      NonNullable<StaticBadgeOptions['style']>
    >()
  })

  it('knows the install managers, in the order the action uses when none are listed', async () => {
    const spec = (params: Readonly<Record<string, string>>) => ({
      sectionType: 'install' as const,
      sectionId: 'deps',
      specText: '',
      dynamic: false,
      entries: [{ kind: 'config', params, line: 1, original: '' }],
      errors: [],
    })

    const rendered = await renderInstallSection(spec({ packages: 'x' }), { year: 2026 })
    const shown = [...rendered.matchAll(/^(\w+) (?:install|add) x$/gm)].map(match => match[1])

    expect(shown).toEqual([...INSTALL_MANAGERS])
    await expect(
      renderInstallSection(spec({ packages: 'x', managers: 'deno' }), { year: 2026 })
    ).rejects.toThrow()
  })

  it('knows the managers a global install shows when none are listed, in order', async () => {
    const rendered = await renderInstallSection(
      {
        sectionType: 'install',
        sectionId: 'cli',
        specText: '',
        dynamic: false,
        entries: [
          { kind: 'config', params: { packages: 'x', global: 'true' }, line: 1, original: '' },
        ],
        errors: [],
      },
      { year: 2026 }
    )
    const shown = [...rendered.matchAll(/^(\w+) .*\bx$/gm)].map(match => match[1])

    expect(shown).toEqual([...INSTALL_GLOBAL_MANAGERS])
  })
})
