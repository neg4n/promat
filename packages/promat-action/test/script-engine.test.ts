import { evaluateScript, type ScriptOutcome } from '@promat/promat-action'
import { afterEach, describe, expect, it } from 'vitest'

const context = {
  api: 1,
  repository: 'neg4n/promat',
  year: 2026,
  git: { tags: [{ name: 'v0.3.0' }], latestRelease: { name: 'v0.3.0' } },
}

const evaluate = (source: string): Promise<ScriptOutcome> =>
  evaluateScript({ source, contextJson: JSON.stringify(context) })

const markdownOf = async (source: string): Promise<string> => {
  const outcome = await evaluate(source)
  if (outcome.kind !== 'markdown') {
    throw new Error(`expected markdown, got ${JSON.stringify(outcome.failure)}`)
  }
  return outcome.markdown
}

const failureOf = async (source: string) => {
  const outcome = await evaluate(source)
  if (outcome.kind !== 'failed') {
    throw new Error(`expected a failure, got ${JSON.stringify(outcome.markdown)}`)
  }
  return outcome.failure
}

describe('evaluateScript', () => {
  it('calls the default export with the context and returns its string', async () => {
    expect(
      await markdownOf(
        'export default ({ api, repository, year, git }) => [api, repository, year, git.latestRelease.name].join(" ")'
      )
    ).toBe('1 neg4n/promat 2026 v0.3.0')
  })

  it('gives the same output for the same input', async () => {
    const source = 'export default ({ git }) => JSON.stringify(git) + [3, 1, 2].sort().join()'

    expect(await markdownOf(source)).toBe(await markdownOf(source))
  })

  describe('codeBlock', () => {
    it('trims the outer newlines and fences the text', async () => {
      expect(
        await markdownOf(
          "export default ({ codeBlock }) => codeBlock('yaml', '\\n\\na: 1\\n  b: 2\\n\\n')"
        )
      ).toBe('```yaml\na: 1\n  b: 2\n```')
    })

    it('uses a fence longer than any backtick run in the text', async () => {
      expect(
        await markdownOf("export default ({ codeBlock }) => codeBlock('md', 'x ```` y')")
      ).toBe('`````md\nx ```` y\n`````')
    })
  })

  describe('limits', () => {
    it('stops an endless loop at the step limit', async () => {
      expect(await failureOf('export default () => { for (;;) {} }')).toEqual({
        kind: 'over-limit',
        limit: 'steps',
      })
    })

    it('stops an endless loop at module top level', async () => {
      expect(await failureOf("for (;;) {}\nexport default () => ''")).toEqual({
        kind: 'over-limit',
        limit: 'steps',
      })
    })

    it('reports endless recursion as a stack overflow, and the next evaluation still works', async () => {
      expect(
        await failureOf('export default () => { const f = () => f() + 1; return f() }')
      ).toEqual({ kind: 'over-limit', limit: 'stackBytes' })
      expect(await markdownOf("export default () => 'still fine'")).toBe('still fine')
    })

    it.each([
      ['one large allocation', 'export default () => String(new ArrayBuffer(64 << 20).byteLength)'],
      [
        'a growing heap',
        "export default () => { const big = 'x'.repeat(1 << 20); const all = []; for (;;) all.push(big + all.length) }",
      ],
    ])('stops %s at the memory limit', async (_name, source) => {
      expect(await failureOf(source)).toEqual({ kind: 'over-limit', limit: 'memoryBytes' })
    })

    it('rejects output over 64 KiB', async () => {
      expect(await failureOf("export default () => 'x'.repeat(64 * 1024 + 1)")).toEqual({
        kind: 'over-limit',
        limit: 'outputBytes',
        bytes: 64 * 1024 + 1,
      })
      expect(await markdownOf("export default () => 'x'.repeat(64 * 1024)")).toHaveLength(64 * 1024)
    })
  })

  describe('determinism', () => {
    it.each([
      ['Date.now()', 'Date.now()'],
      ['new Date()', 'new Date()'],
      ['Date()', 'Date()'],
      ['new Date()', 'new (new Date(0).constructor)()'],
      ['Date.now()', 'new Date(0).constructor.now()'],
      ['Math.random()', 'Math.random()'],
    ])('throws for %s when written as %s', async (name, expression) => {
      const failure = await failureOf(`export default () => String(${expression})`)

      expect(failure).toMatchObject({ kind: 'threw', name: 'TypeError', line: 1 })
      expect(failure.kind === 'threw' && failure.message).toContain(`${name} is not available`)
    })

    it('keeps Date values with explicit times', async () => {
      expect(
        await markdownOf(
          "export default () => [new Date(0).toISOString(), new Date('2026-12-10T01:31:54Z').getTime(), Date.UTC(2026, 0, 1)].join()"
        )
      ).toBe('1970-01-01T00:00:00.000Z,1796866314000,1767225600000')
    })

    describe('local time reads as UTC whatever the runner zone', () => {
      const originalZone = process.env['TZ']
      afterEach(() => {
        if (originalZone === undefined) delete process.env['TZ']
        else process.env['TZ'] = originalZone
      })

      const source = `export default () => [
        new Date(2026, 0, 1).toISOString(),
        new Date('2026-01-01T05:00:00Z').getHours(),
        new Date('2026-01-01T05:00:00Z').getTimezoneOffset(),
        new Date(0).toString(),
        new Date('2026-01-01T10:00').toISOString(),
        new Date('Jan 1 2026 10:00').toISOString(),
        new Date('Jan 1 2026 10:00 GMT+0200').toISOString(),
      ].join('\\n')`
      const expected = [
        '2026-01-01T00:00:00.000Z',
        '5',
        '0',
        'Thu Jan 01 1970 00:00:00 GMT+0000',
        '2026-01-01T10:00:00.000Z',
        '2026-01-01T10:00:00.000Z',
        '2026-01-01T08:00:00.000Z',
      ].join('\n')

      it.each(['UTC', 'America/New_York', 'Asia/Kolkata'])('in %s', async zone => {
        process.env['TZ'] = zone

        expect(new Date(2026, 0, 1).getTimezoneOffset() !== 0 || zone === 'UTC').toBe(true)
        expect(await markdownOf(source)).toBe(expected)
      })
    })
  })

  describe('isolation', () => {
    it('exposes no host objects', async () => {
      expect(
        await markdownOf(
          'export default () => [typeof process, typeof require, typeof fetch, typeof console, typeof setTimeout, typeof WeakRef, typeof FinalizationRegistry].join()'
        )
      ).toBe(Array(7).fill('undefined').join())
    })

    it('reaches no host objects through the Function constructor', async () => {
      expect(
        await markdownOf(
          "export default () => (function () {}).constructor('return typeof process + typeof globalThis.process')()"
        )
      ).toBe('undefinedundefined')
    })

    it('freezes the context', async () => {
      expect(
        await failureOf("export default ({ git }) => { git.tags.push('x'); return 'x' }")
      ).toMatchObject({ kind: 'threw', name: 'TypeError' })
      expect(
        await failureOf("export default (context) => { context.codeBlock = null; return 'x' }")
      ).toMatchObject({ kind: 'threw', name: 'TypeError' })
    })

    it('keeps no state between evaluations', async () => {
      expect(
        await markdownOf("globalThis.leak = 'set'\nexport default () => String(globalThis.leak)")
      ).toBe('set')
      expect(await markdownOf('export default () => String(globalThis.leak)')).toBe('undefined')
    })

    it('fails an import statement', async () => {
      expect(
        await failureOf("import fs from 'node:fs'\nexport default () => typeof fs")
      ).toMatchObject({ kind: 'threw', message: expect.stringContaining('could not load module') })
    })
  })

  describe('script mistakes', () => {
    it('rejects a returned Promise', async () => {
      expect(await failureOf("export default async () => 'x'")).toEqual({
        kind: 'not-a-string',
        actual: 'a Promise',
      })
    })

    it('rejects a value that is not a string', async () => {
      expect(await failureOf('export default () => 42')).toEqual({
        kind: 'not-a-string',
        actual: 'number',
      })
    })

    it('rejects top-level await and a missing default export', async () => {
      expect(await failureOf("await 1\nexport default () => 'x'")).toEqual({
        kind: 'top-level-await',
      })
      expect(await failureOf('export const value = 1')).toEqual({ kind: 'no-default-function' })
    })

    it('reports the script line of a syntax error and of a thrown error', async () => {
      expect(await failureOf('export default () => {\n  return (\n}')).toMatchObject({
        kind: 'syntax',
        line: 3,
      })
      expect(
        await failureOf('export default ({ git }) => {\n  const none = null\n  return none.name\n}')
      ).toEqual({
        kind: 'threw',
        name: 'TypeError',
        message: "cannot read property 'name' of null",
        line: 3,
      })
    })

    it('cuts a thrown message to one line of at most 300 characters', async () => {
      const failure = await failureOf(
        "export default () => { throw new Error('x'.repeat(400) + '\\nsecond line') }"
      )

      expect(failure.kind === 'threw' && failure.message).toHaveLength(300)
      expect(failure.kind === 'threw' && failure.message).not.toContain('second line')
    })
  })
})
