import { readFileSync } from 'node:fs'
import { type PromatSectionType, parseSpecBlock } from '@promat/parser'
import {
  buildSectionManifest,
  evaluatePromatFile,
  generateMarkdown,
  hashContent,
  parsePromatSections,
  renderBadgesMarkdown,
} from '@promat/promat-action'
import { describe, expect, it } from 'vitest'

describe('parsePromatSections', () => {
  it('extracts dynamic section metadata and content', () => {
    const markdown = [
      '<!-- promat:spec:badges status dynamic=true',
      'static|label=Promat|message=managed',
      '-->',
      '<!-- promat:begin:badges status -->',
      'old badges',
      '<!-- promat:end:badges status -->',
    ].join('\n')

    const sections = parsePromatSections(markdown)

    expect(sections).toHaveLength(1)
    expect(sections[0]).toEqual({
      key: 'badges:status',
      sectionType: 'badges' as PromatSectionType,
      sectionId: 'status',
      dynamic: true,
      specText: 'static|label=Promat|message=managed',
      content: 'old badges',
    })
  })
})

describe('buildSectionManifest', () => {
  it('hashes section spec and content', () => {
    const sections = [
      {
        key: 'badges:status',
        sectionType: 'badges' as PromatSectionType,
        sectionId: 'status',
        dynamic: true,
        specText: 'static|label=Promat|message=managed',
        content: 'updated',
      },
    ]

    const manifest = buildSectionManifest(sections)

    expect(manifest['badges:status']).toEqual({
      dynamic: true,
      specHash: hashContent('static|label=Promat|message=managed'),
      contentHash: hashContent('updated'),
    })
  })
})

describe('evaluatePromatFile', () => {
  it('rejects manual drift when the spec hash is unchanged', () => {
    const original = [
      '<!-- promat:spec:badges status dynamic=true',
      'static|label=Promat|message=managed',
      '-->',
      '<!-- promat:begin:badges status -->',
      'manually edited',
      '<!-- promat:end:badges status -->',
    ].join('\n')

    const generated = [
      '<!-- promat:spec:badges status dynamic=true',
      'static|label=Promat|message=managed',
      '-->',
      '<!-- promat:begin:badges status -->',
      'generated',
      '<!-- promat:end:badges status -->',
    ].join('\n')

    const evaluation = evaluatePromatFile({
      original,
      generated,
      cachedSections: {
        'badges:status': {
          specHash: hashContent('static|label=Promat|message=managed'),
          contentHashes: [hashContent('generated')],
        },
      },
    })

    expect(evaluation.driftMessage).toContain('badges:status')
  })

  it('allows intentional spec changes', () => {
    const original = [
      '<!-- promat:spec:badges status dynamic=true',
      'static|label=Promat|message=next',
      '-->',
      '<!-- promat:begin:badges status -->',
      'generated',
      '<!-- promat:end:badges status -->',
    ].join('\n')

    const generated = [
      '<!-- promat:spec:badges status dynamic=true',
      'static|label=Promat|message=next',
      '-->',
      '<!-- promat:begin:badges status -->',
      'generated next',
      '<!-- promat:end:badges status -->',
    ].join('\n')

    const evaluation = evaluatePromatFile({
      original,
      generated,
      cachedSections: {
        'badges:status': {
          specHash: hashContent('static|label=Promat|message=managed'),
          contentHashes: [hashContent('generated')],
        },
      },
    })

    expect(evaluation.driftMessage).toBeUndefined()
    expect(evaluation.hasChanges).toBe(true)
  })
})

describe('evaluatePromatFile after an update PR', () => {
  const spec = 'static|label=Promat|message=managed'
  const fileWith = (content: string) =>
    [
      '<!-- promat:spec:badges status dynamic=true',
      spec,
      '-->',
      '<!-- promat:begin:badges status -->',
      content,
      '<!-- promat:end:badges status -->',
    ].join('\n')

  it('accepts merged Promat output that differs from the recorded baseline', () => {
    const evaluation = evaluatePromatFile({
      original: fileWith('fresh'),
      generated: fileWith('fresh'),
      cachedSections: {
        'badges:status': { specHash: hashContent(spec), contentHashes: [hashContent('stale')] },
      },
    })

    expect(evaluation.driftMessage).toBeUndefined()
    expect(evaluation.record['badges:status']?.contentHashes).toEqual(
      expect.arrayContaining([hashContent('fresh'), hashContent('stale')])
    )
  })

  it('accepts earlier Promat output when dynamic data has moved on again', () => {
    const evaluation = evaluatePromatFile({
      original: fileWith('second'),
      generated: fileWith('third'),
      cachedSections: {
        'badges:status': {
          specHash: hashContent(spec),
          contentHashes: [hashContent('second'), hashContent('first')],
        },
      },
    })

    expect(evaluation.driftMessage).toBeUndefined()
    expect(evaluation.hasChanges).toBe(true)
  })

  it('ignores example markers inside fenced code', () => {
    const markdown = [
      fileWith('live'),
      '',
      '```md',
      '<!-- promat:spec:badges status',
      'static|label=Example',
      '-->',
      '<!-- promat:begin:badges status -->',
      'example',
      '<!-- promat:end:badges status -->',
      '```',
    ].join('\n')

    const sections = parsePromatSections(markdown)

    expect(sections).toHaveLength(1)
    expect(sections[0]?.specText).toBe(spec)
    expect(sections[0]?.content).toBe('live')
  })
})

describe('generateMarkdown', () => {
  it('renders badge markdown from a parsed spec', () => {
    const specText = 'static|label=Promat|message=managed'
    const parsed = parseSpecBlock(specText, 'badges', 'status')

    const output = renderBadgesMarkdown({
      sectionType: 'badges',
      sectionId: 'status',
      specText,
      dynamic: true,
      entries: parsed.entries,
      errors: parsed.errors,
    })

    expect(output).toContain('img.shields.io')
    expect(output).toContain('Promat')
  })

  it('regenerates a badges region from the DSL inside the spec comment', async () => {
    const input = [
      '<!-- promat:spec:badges status',
      'static|label=Promat|message=managed',
      '-->',
      '<!-- promat:begin:badges status -->',
      'stale',
      '<!-- promat:end:badges status -->',
    ].join('\n')

    const output = await generateMarkdown(input)

    expect(output).toContain('img.shields.io/badge/Promat-managed')
    expect(output).not.toContain('stale')
  })

  it('changes only the managed region and keeps line endings', async () => {
    const input = [
      '* bullet stays a star',
      '',
      '<!-- promat:spec:badges status',
      'static|label=Promat|message=managed',
      '-->',
      '<!-- promat:begin:badges status -->',
      'stale',
      '<!-- promat:end:badges status -->',
      '',
      '| a | b |',
      '|---|---|',
      '| 1 | 2 |',
    ].join('\r\n')

    const output = await generateMarkdown(input)
    const [before, after] = input.split('stale')

    expect(output.startsWith(before ?? '')).toBe(true)
    expect(output.endsWith(after ?? '')).toBe(true)
    expect(output).toContain('img.shields.io/badge/Promat-managed')
    expect(output).not.toContain('stale')
  })

  it('renders every badge in the SPEC.md badges example', async () => {
    const spec = readFileSync(new URL('../../parser/SPEC.md', import.meta.url), 'utf8')
    const example = /<!-- promat:spec:badges top[\s\S]*?<!-- promat:end:badges top -->/.exec(
      spec
    )?.[0]
    const warnings: string[] = []

    const output = await generateMarkdown(example ?? '', message => warnings.push(message))

    expect(warnings).toEqual([])
    expect(output.match(/img\.shields\.io/g)).toHaveLength(3)
  })

  it('leaves the repository README unchanged when it is up to date', async () => {
    const readme = readFileSync(new URL('../../../README.md', import.meta.url), 'utf8')

    expect(await generateMarkdown(readme)).toBe(readme)
  })

  it('fails for unsupported section types', async () => {
    const input = [
      '<!-- promat:spec:license legal',
      'config|owner=neg4n|repo=promat',
      '-->',
      '<!-- promat:begin:license legal -->',
      'old content',
      '<!-- promat:end:license legal -->',
    ].join('\n')

    await expect(generateMarkdown(input)).rejects.toThrow('Supported types: badges')
  })
})
