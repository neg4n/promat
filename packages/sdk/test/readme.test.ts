import { readFileSync } from 'node:fs'
import { badgesOf, parseReadmeUsage, type SectionUsage } from '@promat/sdk'
import { describe, expect, it } from 'vitest'

const fixture = (name: string): string =>
  readFileSync(new URL(`./fixtures/readmes/${name}`, import.meta.url), 'utf8')

const section = (markdown: string, index = 0): SectionUsage => {
  const found = parseReadmeUsage(markdown)[index]
  if (found === undefined) throw new Error(`no section ${index}`)
  return found
}

const badgesSection = (spec: ReadonlyArray<string>): string =>
  [
    '<!-- promat:spec:badges top',
    ...spec,
    '-->',
    '<!-- promat:begin:badges top -->',
    '<!-- promat:end:badges top -->',
  ].join('\n')

describe('parseReadmeUsage', () => {
  it("reads the sections of Promat's own README and skips the fenced example", () => {
    expect(parseReadmeUsage(fixture('promat-root.md'))).toEqual([
      {
        type: 'badges',
        id: 'top',
        dynamic: false,
        specErrors: 0,
        entries: [
          { kind: 'config', params: { style: 'flat-square' } },
          { kind: 'github-license', params: { owner: 'neg4n', repo: 'promat' } },
          {
            kind: 'static',
            params: {
              label: 'runs on',
              message: 'GitHub Actions',
              logo: 'githubactions',
              href: 'packages/promat-action/README.md',
            },
          },
          {
            kind: 'static',
            params: {
              label: 'sections',
              message: 'badges, contributors, install, license, script',
              href: 'packages/parser/SPEC.md',
            },
          },
        ],
      },
      { type: 'script', id: 'setup-workflow', dynamic: false, specErrors: 0, bytes: 436 },
      {
        type: 'contributors',
        id: 'people',
        dynamic: false,
        specErrors: 0,
        entries: [{ kind: 'config', params: { repository: 'neg4n/promat' } }],
      },
      {
        type: 'license',
        id: 'legal',
        dynamic: false,
        specErrors: 0,
        entries: [
          {
            kind: 'config',
            params: {
              license: 'MIT',
              holder: 'Igor Klepacki, trading as Enfour Digital',
              since: '2025',
            },
          },
        ],
      },
    ])
  })

  it("reads the two script sections of the action's README", () => {
    expect(
      parseReadmeUsage(fixture('promat-action.md')).map(({ type, id }) => `${type}:${id}`)
    ).toEqual(['script:reusable-workflow', 'script:direct-usage'])
  })

  it('counts only a spec with a begin and a later end, outside fenced code', () => {
    const markdown = [
      '<!-- promat:spec:license spec-only',
      'config|license=MIT|holder=A',
      '-->',
      '<!-- promat:begin:license no-spec -->',
      '<!-- promat:end:license no-spec -->',
      '<!-- promat:spec:license reversed',
      'config|license=MIT|holder=A',
      '-->',
      '<!-- promat:end:license reversed -->',
      '<!-- promat:begin:license reversed -->',
      '~~~md',
      '<!-- promat:spec:license fenced',
      'config|license=MIT|holder=A',
      '-->',
      '<!-- promat:begin:license fenced -->',
      '<!-- promat:end:license fenced -->',
      '~~~',
      '<!-- promat:spec:license live dynamic=true',
      'config|license=MIT|holder=A',
      '-->',
      '<!-- promat:begin:license live -->',
      '<!-- promat:end:license live -->',
    ].join('\r\n')

    expect(parseReadmeUsage(markdown)).toEqual([
      {
        type: 'license',
        id: 'live',
        dynamic: true,
        specErrors: 0,
        entries: [{ kind: 'config', params: { license: 'MIT', holder: 'A' } }],
      },
    ])
  })

  it('counts a section whose spec has errors, with the error count', () => {
    expect(section(badgesSection(['static|label=a', 'static|label="unclosed']))).toMatchObject({
      type: 'badges',
      specErrors: 1,
      entries: [{ kind: 'static', params: { label: 'a' } }],
    })
  })

  it('keeps the size of a script, not its source', () => {
    const markdown = [
      '<!-- promat:spec:script now',
      "export default () => 'ż'",
      '-->',
      '<!-- promat:begin:script now -->',
      '<!-- promat:end:script now -->',
    ].join('\n')

    expect(section(markdown)).toEqual({
      type: 'script',
      id: 'now',
      dynamic: false,
      specErrors: 0,
      bytes: 25,
    })
  })

  it('finds nothing in Markdown without Promat comments', () => {
    expect(parseReadmeUsage('# Title\n\nText.\n')).toEqual([])
  })
})

describe('badgesOf', () => {
  it('takes the type from the entry kind or from badge|type=, and the style from the badge, the config or flat', () => {
    const markdown = badgesSection([
      'config|style=for-the-badge',
      'config|style=plastic',
      'static|label=a',
      'badge|type=npm-downloads|package=x|style=social',
      'tech-stack|name=TypeScript',
    ])

    expect(badgesOf(section(markdown))).toEqual([
      { type: 'static', style: 'for-the-badge' },
      { type: 'npm-downloads', style: 'social' },
      { type: 'tech-stack', style: 'for-the-badge' },
    ])
    expect(badgesOf(section(badgesSection(['github-license|owner=a|repo=b'])))).toEqual([
      { type: 'github-license', style: 'flat' },
    ])
  })

  it('gives a maintenance-complete card no style, whatever the config or its own line says', () => {
    const markdown = badgesSection([
      'config|style=for-the-badge',
      'maintenance-complete|href=#m',
      'badge|type=maintenance-complete|href=#m|style=plastic',
      'static|label=a',
    ])

    expect(badgesOf(section(markdown))).toEqual([
      { type: 'maintenance-complete', style: null },
      { type: 'maintenance-complete', style: null },
      { type: 'static', style: 'for-the-badge' },
    ])
  })

  it('puts a type or style it does not know under other', () => {
    const markdown = badgesSection([
      'coverage|value=90',
      'badge|label=no-type',
      'badge|type=evil<script>|label=x',
      'static|label=a|style=rounded',
    ])

    expect(badgesOf(section(markdown))).toEqual([
      { type: 'other', style: 'flat' },
      { type: 'other', style: 'flat' },
      { type: 'other', style: 'flat' },
      { type: 'static', style: 'other' },
    ])
  })

  it('returns no badges for another section type', () => {
    expect(badgesOf(section(fixture('promat-action.md')))).toEqual([])
  })
})
