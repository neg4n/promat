import { makeSpecKey, parsePromatComment, parseScriptBody, parseSpecBlock } from '@promat/parser'
import { describe, expect, it } from 'vitest'

describe('parsePromatComment', () => {
  it('parses spec comments with content', () => {
    const comment = [
      '<!-- promat:spec:badges top',
      'badge|variant=github-license|repository=owner/repo',
      'badge|variant=npm-downloads|package=@scope/pkg',
      '-->',
    ].join('\n')

    const result = parsePromatComment(comment)

    expect(result).toEqual({
      kind: 'spec',
      sectionType: 'badges',
      sectionId: 'top',
      specText:
        'badge|variant=github-license|repository=owner/repo\nbadge|variant=npm-downloads|package=@scope/pkg',
      dynamic: false,
    })
  })

  it('parses dynamic spec comments', () => {
    const comment = [
      '<!-- promat:spec:badges top dynamic=true',
      'badge|variant=github-license|repository=owner/repo',
      '-->',
    ].join('\n')

    const result = parsePromatComment(comment)

    expect(result).toEqual({
      kind: 'spec',
      sectionType: 'badges',
      sectionId: 'top',
      specText: 'badge|variant=github-license|repository=owner/repo',
      dynamic: true,
    })
  })

  it('parses begin comments', () => {
    const comment = '<!-- promat:begin:badges top -->'
    const result = parsePromatComment(comment)

    expect(result).toEqual({
      kind: 'begin',
      sectionType: 'badges',
      sectionId: 'top',
    })
  })

  it('parses end comments', () => {
    const comment = '<!-- promat:end:install main-install -->'
    const result = parsePromatComment(comment)

    expect(result).toEqual({
      kind: 'end',
      sectionType: 'install',
      sectionId: 'main-install',
    })
  })

  it('parses all valid section types', () => {
    const sectionTypes = ['badges', 'contributors', 'install', 'license', 'related-projects']

    for (const sectionType of sectionTypes) {
      const comment = `<!-- promat:begin:${sectionType} test -->`
      const result = parsePromatComment(comment)

      expect(result?.sectionType).toBe(sectionType)
    }
  })

  it('returns undefined for non-HTML comments', () => {
    expect(parsePromatComment('not a comment')).toBeUndefined()
    expect(parsePromatComment('<!-- normal comment -->')).toBeUndefined()
    expect(parsePromatComment('<!-- promat:invalid:badges top -->')).toBeUndefined()
  })

  it('returns undefined for invalid section types', () => {
    const comment = '<!-- promat:spec:invalid-type top\ncontent\n-->'
    expect(parsePromatComment(comment)).toBeUndefined()
  })

  it('returns undefined for malformed headers', () => {
    expect(parsePromatComment('<!-- promat:spec:badges -->')).toBeUndefined()
    expect(parsePromatComment('<!-- promat:spec -->')).toBeUndefined()
    expect(parsePromatComment('<!--promat:spec:badges top-->')).toBeUndefined()
  })

  it('returns undefined for section IDs with spaces', () => {
    expect(parsePromatComment('<!-- promat:spec:badges top section -->')).toBeUndefined()
    expect(parsePromatComment('<!-- promat:begin:badges main badges -->')).toBeUndefined()
    expect(parsePromatComment('<!-- promat:end:install main install -->')).toBeUndefined()
  })

  it('accepts section IDs without spaces', () => {
    expect(parsePromatComment('<!-- promat:spec:badges top-section -->')).toBeDefined()
    expect(parsePromatComment('<!-- promat:begin:badges main_badges -->')).toBeDefined()
    expect(parsePromatComment('<!-- promat:end:install main-install -->')).toBeDefined()
    expect(parsePromatComment('<!-- promat:spec:badges top123 -->')).toBeDefined()
  })

  it('handles CRLF line endings', () => {
    const comment = '<!-- promat:spec:badges top\r\nline1\r\nline2\r\n-->'
    const result = parsePromatComment(comment)

    expect(result?.kind).toBe('spec')
    if (result?.kind === 'spec') {
      expect(result.specText).toContain('line1')
      expect(result.specText).toContain('line2')
    }
  })
})

describe('makeSpecKey', () => {
  it('creates unique keys for different sections', () => {
    expect(makeSpecKey('badges', 'top')).toBe('badges:top')
    expect(makeSpecKey('install', 'main')).toBe('install:main')
    expect(makeSpecKey('contributors', 'contrib-1')).toBe('contributors:contrib-1')
  })

  it('creates different keys for different section IDs', () => {
    const key1 = makeSpecKey('badges', 'top')
    const key2 = makeSpecKey('badges', 'bottom')

    expect(key1).not.toBe(key2)
  })

  it('creates different keys for different section types', () => {
    const key1 = makeSpecKey('badges', 'main')
    const key2 = makeSpecKey('install', 'main')

    expect(key1).not.toBe(key2)
  })
})

describe('parseSpecBlock', () => {
  it('parses config and entry lines with quoted values', () => {
    const specText = [
      'config|heading="Status"|layout=row',
      '# comment is ignored',
      'badge|id=ci|type=github-actions|workflow=ci.yml|label="CI status"|style=flat',
      'badge|id=npm-core|type=npm|package=@promat/parser',
    ].join('\n')

    const result = parseSpecBlock(specText, 'badges', 'top')

    expect(result.errors).toHaveLength(0)
    expect(result.entries).toHaveLength(3)

    const [config, ciBadge, npmBadge] = result.entries

    expect(config?.kind).toBe('config')
    expect(config?.params.heading).toBe('Status')
    expect(config?.params.layout).toBe('row')

    expect(ciBadge?.kind).toBe('badge')
    expect(ciBadge?.params.id).toBe('ci')
    expect(ciBadge?.params.type).toBe('github-actions')
    expect(ciBadge?.params.workflow).toBe('ci.yml')
    expect(ciBadge?.params.label).toBe('CI status')

    expect(npmBadge?.kind).toBe('badge')
    expect(npmBadge?.params.id).toBe('npm-core')
    expect(npmBadge?.params.package).toBe('@promat/parser')
  })
})

describe('parseSpecBlock for different section types', () => {
  it('parses install managers and flags', () => {
    const specText = [
      'config|package=@promat/parser|heading="Installation"',
      'manager|tool=npm|scope=dev|flags="--save-dev"',
      'manager|tool=pnpm|scope=dev|flags=-D',
      'manager|tool=yarn|scope=dev|flags="--dev"',
      'manager|tool=bun|scope=dev|flags=-d',
    ].join('\n')

    const result = parseSpecBlock(specText, 'install', 'main-install')

    expect(result.errors).toHaveLength(0)
    expect(result.entries.length).toBe(5)

    const config = result.entries[0]
    expect(config?.kind).toBe('config')
    expect(config?.params.package).toBe('@promat/parser')

    const pnpmManager = result.entries.find(
      entry => entry.kind === 'manager' && entry.params.tool === 'pnpm'
    )
    expect(pnpmManager?.params.flags).toBe('-D')
  })

  it('parses related-projects items including auto source', () => {
    const specText = [
      'config|title="Related projects"|max-auto=5|order=manual-first',
      'item|id=promat-cli|mode=manual|title="promat CLI"|href="https://github.com/promat-org/promat-cli"',
      'item|id=org-projects|mode=auto|owner=promat-org|topic=promat|limit=5',
    ].join('\n')

    const result = parseSpecBlock(specText, 'related-projects', 'related')

    expect(result.errors).toHaveLength(0)
    expect(result.entries.length).toBe(3)

    const autoSource = result.entries.find(entry => entry.params.mode === 'auto')
    expect(autoSource?.params.owner).toBe('promat-org')
    expect(autoSource?.params.topic).toBe('promat')
  })

  it('parses contributors and license configs', () => {
    const contributorsText = ['config|owner=promat-org|repo=promat|provider=github-graph'].join(
      '\n'
    )
    const licenseText = ['config|owner=promat-org|repo=promat|license=MIT|variant=summary'].join(
      '\n'
    )

    const contributors = parseSpecBlock(contributorsText, 'contributors', 'contrib')
    const license = parseSpecBlock(licenseText, 'license', 'license-section')

    expect(contributors.errors).toHaveLength(0)
    expect(contributors.entries).toHaveLength(1)
    expect(contributors.entries[0]?.params.owner).toBe('promat-org')

    expect(license.errors).toHaveLength(0)
    expect(license.entries[0]?.params.license).toBe('MIT')
  })

  it('reports parse errors for malformed lines but continues', () => {
    const specText = ['config|heading="Ok"', 'broken-line-without-pipes-or-equals'].join('\n')

    const result = parseSpecBlock(specText, 'badges', 'top')

    expect(result.entries.length).toBe(1)
    expect(result.errors.length).toBeGreaterThan(0)
    expect(result.errors[0]?.kind).toBe('spec-parse')
  })
})

describe('parseSpecBlock normalization and metadata', () => {
  const parse = (specText: string) => parseSpecBlock(specText, 'badges', 'top')

  it('returns empty output for empty or comment-only input', () => {
    const result = parse(['', '   ', '# comment', '  # comment'].join('\n'))

    expect(result.entries).toHaveLength(0)
    expect(result.errors).toHaveLength(0)
  })

  it('normalizes CRLF input', () => {
    const crlf =
      'badge|id=ci|type=npm|package=@promat/parser\r\nbadge|id=x|type=npm|package=@promat/parser'
    const lf =
      'badge|id=ci|type=npm|package=@promat/parser\nbadge|id=x|type=npm|package=@promat/parser'

    expect(parse(crlf)).toEqual(parse(lf))
  })

  it('preserves original lines and tracks line numbers', () => {
    const specText = [
      '',
      '  badge|id=ci|type=npm|package=@promat/parser  ',
      '   # comment',
      '\tbadge|id=x|type=npm|package=@promat/parser',
    ].join('\n')

    const result = parse(specText)

    expect(result.errors).toHaveLength(0)
    expect(result.entries).toHaveLength(2)
    expect(result.entries[0]?.line).toBe(2)
    expect(result.entries[0]?.original).toBe('  badge|id=ci|type=npm|package=@promat/parser  ')
    expect(result.entries[1]?.line).toBe(4)
    expect(result.entries[1]?.original).toBe('\tbadge|id=x|type=npm|package=@promat/parser')
  })
})

describe('parseSpecBlock quoted values and escaping', () => {
  const parse = (specText: string) => parseSpecBlock(specText, 'badges', 'top')

  it('allows reserved characters inside quoted values', () => {
    const result = parse(
      'badge|id=ci|label="CI | status = stable"|href="https://example.com/?a=b|c"'
    )

    expect(result.errors).toHaveLength(0)
    expect(result.entries).toHaveLength(1)
    expect(result.entries[0]?.params.label).toBe('CI | status = stable')
    expect(result.entries[0]?.params.href).toBe('https://example.com/?a=b|c')
  })

  it('unescapes \\" and \\\\ inside quoted values', () => {
    const result = parse(
      'badge|id=ci|title="Promat \\"official\\" CLI"|path="C:\\\\Tools\\\\promat"'
    )

    expect(result.errors).toHaveLength(0)
    expect(result.entries[0]?.params.title).toBe('Promat "official" CLI')
    expect(result.entries[0]?.params.path).toBe('C:\\Tools\\promat')
  })

  it('keeps unknown escape sequences intact', () => {
    const result = parse('badge|id=ci|label="a\\\\n b"')

    expect(result.errors).toHaveLength(0)
    expect(result.entries[0]?.params.label).toBe('a\\n b')
  })

  it('supports empty quoted values', () => {
    const result = parse('badge|id=ci|label=""')

    expect(result.errors).toHaveLength(0)
    expect(result.entries[0]?.params.label).toBe('')
  })
})

describe('parseSpecBlock key handling', () => {
  const parse = (specText: string) => parseSpecBlock(specText, 'badges', 'top')

  it('uses last value for duplicate keys', () => {
    const result = parse('badge|id=ci|label=old|label=new')

    expect(result.errors).toHaveLength(0)
    expect(result.entries[0]?.params.label).toBe('new')
  })

  it('allows unknown keys', () => {
    const result = parse('badge|id=ci|unknown-key=1|another=two')

    expect(result.errors).toHaveLength(0)
    expect(result.entries[0]?.params['unknown-key']).toBe('1')
    expect(result.entries[0]?.params.another).toBe('two')
  })
})

describe('parseSpecBlock errors', () => {
  const parse = (specText: string) => parseSpecBlock(specText, 'badges', 'top')

  it.each([
    ['|id=ci', 'Expected entry kind identifier at start of line.'],
    ['badge', 'Expected at least one "|key=value" pair after entry kind.'],
    ['badge id=ci', 'Expected "|" before key=value pair.'],
    ['badge|', 'Expected key identifier after "|".'],
    ['badge||id=ci', 'Expected key identifier after "|".'],
    ['badge|id', 'Expected "=" after key identifier.'],
    ['badge|id=ci label=ok', 'Expected "|" before key=value pair.'],
    ['badge|id=', 'Expected value after "=".'],
    ['badge|id=|x=y', 'Expected string or bare value after "=".'],
    ['badge|id==ci', 'Expected string or bare value after "=".'],
  ])('returns spec-parse error for "%s"', (line, message) => {
    const result = parse(line)

    expect(result.entries).toHaveLength(0)
    expect(result.errors).toHaveLength(1)
    expect(result.errors[0]?.kind).toBe('spec-parse')
    expect(result.errors[0]?.message).toBe(message)
    expect(result.errors[0]?.sectionType).toBe('badges')
    expect(result.errors[0]?.sectionId).toBe('top')
    expect(result.errors[0]?.location?.line).toBe(1)
  })

  it('returns spec-lex errors for unterminated quotes and continues', () => {
    const specText = [
      'badge|id=ci|label="oops',
      'badge|id=ok|type=npm|package=@promat/parser',
    ].join('\n')
    const result = parse(specText)

    expect(result.entries).toHaveLength(1)
    expect(result.entries[0]?.params.id).toBe('ok')
    expect(result.errors).toHaveLength(1)
    expect(result.errors[0]?.kind).toBe('spec-lex')
    expect(result.errors[0]?.location?.line).toBe(1)
  })
})

describe('script sections', () => {
  it('reads the body of a script spec verbatim', () => {
    const body = [
      'export default ({ git }) => {',
      '  const line = \'a|b=c "quoted"\'',
      '',
      '  return line',
      '}',
    ].join('\n')

    const comment = parsePromatComment(`<!-- promat:spec:script pin\n${body}\n\n-->`)

    expect(comment).toEqual({
      kind: 'spec',
      sectionType: 'script',
      sectionId: 'pin',
      specText: body,
      dynamic: false,
    })
    expect(parseScriptBody(body, 'pin')).toEqual([])
  })

  it('pairs script regions like any other section', () => {
    expect(parsePromatComment('<!-- promat:begin:script pin -->')).toEqual({
      kind: 'begin',
      sectionType: 'script',
      sectionId: 'pin',
    })
  })

  it('rejects an empty body', () => {
    const errors = parseScriptBody('  \n', 'pin')

    expect(errors).toHaveLength(1)
    expect(errors[0]).toMatchObject({
      kind: 'spec-script',
      sectionType: 'script',
      sectionId: 'pin',
    })
  })

  it.each([
    ['```yaml', 2],
    ['   ~~~', 2],
    ['````', 2],
  ])('rejects a line that opens a code fence: %s', (fence, line) => {
    const errors = parseScriptBody(`export default () => \`\n${fence}\nx\n\``, 'pin')

    expect(errors).toHaveLength(1)
    expect(errors[0]?.kind).toBe('spec-script')
    expect(errors[0]?.location?.line).toBe(line)
    expect(errors[0]?.message).toContain(`line ${line}`)
  })

  it('accepts fences that the region scanner does not see as fences', () => {
    expect(parseScriptBody("export default () => '```yaml'\n    ```\n  `` x", 'pin')).toEqual([])
  })

  it('rejects a body over 32 KiB', () => {
    const body = `export default () => '${'x'.repeat(32 * 1024)}'`

    expect(parseScriptBody(body, 'pin').map(error => error.kind)).toEqual(['spec-script'])
    expect(parseScriptBody(`export default () => '${'x'.repeat(30 * 1024)}'`, 'pin')).toEqual([])
  })
})
