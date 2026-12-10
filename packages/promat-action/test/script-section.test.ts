import { readFileSync } from 'node:fs'
import { type GitSnapshot, generateMarkdown, parseTagRefs } from '@promat/promat-action'
import { describe, expect, it } from 'vitest'

const RELEASE_SHA = '18d36fdc4680da04374ead1cb998dc718f2f81a5'
const snapshot: GitSnapshot = {
  tags: parseTagRefs(
    [
      ['v0.2.2', 'a'.repeat(40), '462bef2fffdbf62ec358810c09ecd82a3518932e', '1790000000'],
      ['v0.3.0', 'c'.repeat(40), RELEASE_SHA, '1796866314'],
    ]
      .map(fields => fields.join('\0'))
      .join('\n')
  ),
}
const readGit = async () => snapshot

const scriptSection = (body: string, region = '') =>
  [
    '# Title',
    '',
    `<!-- promat:spec:script pin\n${body}\n-->`,
    '<!-- promat:begin:script pin -->',
    region,
    '<!-- promat:end:script pin -->',
    '',
    'Tail text.',
  ].join('\n')

describe('script sections', () => {
  it('renders the region from the script and leaves everything else alone', async () => {
    const input = scriptSection(
      // biome-ignore lint/suspicious/noTemplateCurlyInString: the placeholders belong to the script
      'export default ({ git, repository, year }) =>\n  `${repository} ${year}: **${git.latestRelease.name}** at \\`${git.latestRelease.sha.slice(0, 7)}\\``',
      'stale'
    )

    const output = await generateMarkdown(input, {
      readGit,
      repository: 'neg4n/promat',
      year: 2026,
    })

    expect(output).toBe(input.replace('stale', '\nneg4n/promat 2026: **v0.3.0** at `18d36fd`\n'))
    expect(
      await generateMarkdown(output, { readGit, repository: 'neg4n/promat', year: 2026 })
    ).toBe(output)
  })

  it('renders the README setup block with the latest release commit', async () => {
    const readme = readFileSync(new URL('../../../README.md', import.meta.url), 'utf8')
    const example =
      /<!-- promat:spec:script setup-workflow[\s\S]*?<!-- promat:end:script setup-workflow -->/.exec(
        readme
      )?.[0]
    const emptied = (example ?? '').replace(
      /(<!-- promat:begin:script setup-workflow -->)[\s\S]*(<!-- promat:end)/,
      '$1\n$2'
    )

    // The release the README pins, not a fixed one: the README is refreshed after every release.
    const [, sha = '', name = ''] =
      /promat\.yml@([0-9a-f]{40}) # (v\d+\.\d+\.\d+)/.exec(readme) ?? []
    const pinned: GitSnapshot = {
      tags: parseTagRefs(
        [
          ['v0.0.1', 'a'.repeat(40), 'b'.repeat(40), '1700000000'],
          [name, 'c'.repeat(40), sha, '1796866314'],
        ]
          .map(fields => fields.join('\0'))
          .join('\n')
      ),
    }

    const output = await generateMarkdown(emptied, { readGit: async () => pinned })

    expect(output).toContain(
      `    uses: neg4n/promat/.github/workflows/promat.yml@${sha} # ${name}\n\`\`\`\n`
    )
    expect(output).toBe(example)
  })

  it('renders the SPEC.md script example', async () => {
    const spec = readFileSync(new URL('../../parser/SPEC.md', import.meta.url), 'utf8')
    const example =
      /<!-- promat:spec:script latest[\s\S]*?<!-- promat:end:script latest -->/.exec(spec)?.[0] ??
      ''

    expect(await generateMarkdown(example, { readGit })).toContain(
      'Latest release: **v0.3.0** (`18d36fd`, 2026-12-10)'
    )
  })

  it('fails the run with the script line and error', async () => {
    const input = scriptSection('export default ({ git }) => {\n  return git.missing.name\n}')

    await expect(generateMarkdown(input, { readGit })).rejects.toThrow(
      `Promat action error: script section "pin" threw at line 2: TypeError: cannot read property 'name' of undefined`
    )
  })

  it('rejects output that contains a Promat marker', async () => {
    // A literal `-->` would end the spec comment, so the script builds it.
    const input = scriptSection("export default () => '<!-- promat:end:script pin --' + '>'")

    await expect(generateMarkdown(input, { readGit })).rejects.toThrow(
      'script section "pin" returned a `<!-- promat:` comment.'
    )
  })

  it('normalizes CRLF output to LF', async () => {
    const output = await generateMarkdown(scriptSection("export default () => 'one\\r\\ntwo'"), {
      readGit,
    })

    expect(output).toContain('<!-- promat:begin:script pin -->\n\none\ntwo\n\n<!-- promat:end')
  })

  it('fails without git data and when git data cannot be read', async () => {
    const input = scriptSection("export default () => 'x'")

    await expect(generateMarkdown(input)).rejects.toThrow('script section "pin" needs git data')
    await expect(
      generateMarkdown(input, {
        readGit: () =>
          Promise.reject(new Error('script sections need full history (fetch-depth: 0).')),
      })
    ).rejects.toThrow(
      'script section "pin" could not read git data: script sections need full history'
    )
  })

  it('fails a body line that opens a code fence before running anything', async () => {
    let gitRead = false
    const input = scriptSection('export default () => `\n```yaml\nx: 1\n```\n`')

    await expect(
      generateMarkdown(input, {
        readGit: async () => {
          gitRead = true
          return snapshot
        },
      })
    ).rejects.toThrow('has 2 spec error(s): line 2 starts with a code fence')
    expect(gitRead).toBe(false)
  })
})
