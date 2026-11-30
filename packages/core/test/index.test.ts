import { remarkPromat } from '@promat/core'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import remarkStringify from 'remark-stringify'
import { unified } from 'unified'
import { describe, expect, it } from 'vitest'

const processMarkdown = async (
  input: string,
  onSection: Parameters<typeof remarkPromat>[0]['onSection']
) => {
  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkPromat, { onSection })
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
  it('replaces sections using markdown strings', async () => {
    const input = [
      '<!-- promat:spec:install main',
      'config|package=@promat/parser',
      '-->',
      '<!-- promat:begin:install main -->',
      'old install',
      '<!-- promat:end:install main -->',
    ].join('\n')

    const result = await processMarkdown(input, ctx => ctx.replace('**Updated**'))

    expect(result.output).toContain('**Updated**')
    expect(result.output).not.toContain('old install')
  })

  it('keeps content when requested', async () => {
    const input = [
      '<!-- promat:spec:license license',
      'config|owner=promat-org|repo=promat',
      '-->',
      '<!-- promat:begin:license license -->',
      'keep me',
      '<!-- promat:end:license license -->',
    ].join('\n')

    const result = await processMarkdown(input, ctx => ctx.keep())

    expect(result.output).toContain('keep me')
  })

  it('exposes dynamic spec metadata', async () => {
    const input = [
      '<!-- promat:spec:badges status dynamic=true',
      'static|label=CI|message=passing',
      '-->',
      '<!-- promat:begin:badges status -->',
      'old',
      '<!-- promat:end:badges status -->',
    ].join('\n')

    let dynamicFlag = false

    await processMarkdown(input, ctx => {
      dynamicFlag = Boolean(ctx.spec?.dynamic)
      return ctx.replace(ctx.html`**New**`)
    })

    expect(dynamicFlag).toBe(true)
  })

  it('reads the spec DSL from inside the spec comment', async () => {
    const input = [
      '<!-- promat:spec:badges status',
      'static|label=CI|message=passing',
      '-->',
      '<!-- promat:begin:badges status -->',
      'old',
      '<!-- promat:end:badges status -->',
    ].join('\n')

    let specText: string | undefined
    let entryKinds: ReadonlyArray<string> = []

    await processMarkdown(input, ctx => {
      specText = ctx.spec?.specText
      entryKinds = ctx.spec?.entries.map(entry => entry.kind) ?? []
      return ctx.keep()
    })

    expect(specText).toBe('static|label=CI|message=passing')
    expect(entryKinds).toEqual(['static'])
  })
})
