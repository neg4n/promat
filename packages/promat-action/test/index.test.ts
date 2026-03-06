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
          dynamic: true,
          specHash: hashContent('static|label=Promat|message=managed'),
          contentHash: hashContent('generated'),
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
          dynamic: true,
          specHash: hashContent('static|label=Promat|message=managed'),
          contentHash: hashContent('generated'),
        },
      },
    })

    expect(evaluation.driftMessage).toBeUndefined()
    expect(evaluation.hasChanges).toBe(true)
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
