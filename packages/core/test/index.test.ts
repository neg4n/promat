import { remarkPromat } from '@promat/core'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import remarkStringify from 'remark-stringify'
import { unified } from 'unified'
import { describe, expect, it } from 'vitest'

const processMarkdown = async (input: string) => {
  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkPromat)
    .use(remarkStringify, {
      bullet: '-',
      fences: true,
      listItemIndent: 'one',
    })
    .process(input)

  return {
    output: String(file),
    messages: file.messages,
  }
}

describe('remarkPromat', () => {
  it('replaces promat regions for every section type', async () => {
    const input = [
      '# Demo',
      '',
      '<!-- promat:spec:badges top',
      'badge|id=ci|type=github-actions|workflow=ci.yml',
      '-->',
      '<!-- promat:begin:badges top -->',
      'old badges',
      '<!-- promat:end:badges top -->',
      '',
      '<!-- promat:spec:contributors contrib',
      'config|owner=promat-org|repo=promat',
      '-->',
      '<!-- promat:begin:contributors contrib -->',
      'old contributors',
      '<!-- promat:end:contributors contrib -->',
      '',
      '<!-- promat:spec:install main',
      'config|package=@promat/parser|default-scope=dev',
      'manager|tool=pnpm|flags=-D',
      '-->',
      '<!-- promat:begin:install main -->',
      'old install',
      '<!-- promat:end:install main -->',
      '',
      '<!-- promat:spec:license license',
      'config|owner=promat-org|repo=promat|license=MIT',
      '-->',
      '<!-- promat:begin:license license -->',
      'old license',
      '<!-- promat:end:license license -->',
      '',
      '<!-- promat:spec:related-projects related',
      'item|id=promat-cli|mode=manual|title="promat CLI"|href="https://example.com"',
      '-->',
      '<!-- promat:begin:related-projects related -->',
      'old related',
      '<!-- promat:end:related-projects related -->',
    ].join('\n')

    const { output } = await processMarkdown(input)

    expect(output).toContain('Promat badges placeholder for "top".')
    expect(output).toContain('Promat contributors placeholder for "contrib".')
    expect(output).toContain('Promat install placeholder for "main".')
    expect(output).toContain('Promat license placeholder for "license".')
    expect(output).toContain('Promat related-projects placeholder for "related".')

    expect(output).not.toContain('old badges')
    expect(output).not.toContain('old contributors')
    expect(output).not.toContain('old install')
    expect(output).not.toContain('old license')
    expect(output).not.toContain('old related')
  })

  it('reports spec errors while still producing placeholders', async () => {
    const input = [
      '<!-- promat:spec:badges top',
      'badge',
      '-->',
      '<!-- promat:begin:badges top -->',
      'old badges',
      '<!-- promat:end:badges top -->',
    ].join('\n')

    const { output, messages } = await processMarkdown(input)

    expect(output).toContain('Promat badges placeholder for "top".')
    expect(output).toContain('Spec errors: 1.')
    expect(messages.length).toBeGreaterThan(0)
  })
})
