import { readFileSync } from 'node:fs'
import { type PromatSectionType, parseSpecBlock } from '@promat/parser'
import {
  buildSectionManifest,
  bumpCopyrightYears,
  evaluatePromatFile,
  type GitSnapshot,
  generateMarkdown,
  hasCopyrightHolder,
  hashContent,
  localLinkPath,
  mergeManifestFiles,
  parsePromatSections,
  parseTagRefs,
  renderBadgesMarkdown,
  renderInstallSection,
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
  it('rejects content Promat never produced', () => {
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
          contentHashes: [hashContent('generated')],
        },
      },
    })

    expect(evaluation.driftMessage).toBeUndefined()
    expect(evaluation.hasChanges).toBe(true)
  })

  it('rejects a hand edit pushed together with a spec change', () => {
    const fileWith = (spec: string, content: string) =>
      [
        '<!-- promat:spec:badges status',
        spec,
        '-->',
        '<!-- promat:begin:badges status -->',
        content,
        '<!-- promat:end:badges status -->',
      ].join('\n')

    const evaluation = evaluatePromatFile({
      original: fileWith('static|label=Promat|message=next', 'typed by hand'),
      generated: fileWith('static|label=Promat|message=next', 'generated next'),
      cachedSections: { 'badges:status': { contentHashes: [hashContent('generated')] } },
    })

    expect(evaluation.driftMessage).toContain('badges:status')
  })
})

describe('mergeManifestFiles', () => {
  it('keeps the outputs recorded by an overlapping run', () => {
    const merged = mergeManifestFiles(
      { 'README.md': { sections: { 'badges:top': { contentHashes: ['ours'] } } } },
      {
        'README.md': { sections: { 'badges:top': { contentHashes: ['theirs', 'ours'] } } },
        'packages/a/README.md': { sections: { 'license:legal': { contentHashes: ['a'] } } },
      }
    )

    expect(merged).toEqual({
      'README.md': { sections: { 'badges:top': { contentHashes: ['ours', 'theirs'] } } },
      'packages/a/README.md': { sections: { 'license:legal': { contentHashes: ['a'] } } },
    })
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
        'badges:status': { contentHashes: [hashContent('stale')] },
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
          contentHashes: [hashContent('second'), hashContent('first')],
        },
      },
    })

    expect(evaluation.driftMessage).toBeUndefined()
    expect(evaluation.hasChanges).toBe(true)
  })

  it('accepts an older Promat PR merged after the spec was edited', () => {
    const evaluation = evaluatePromatFile({
      original: fileWith('output for the old spec').replace(
        spec,
        'static|label=Promat|message=next'
      ),
      generated: fileWith('output for the new spec').replace(
        spec,
        'static|label=Promat|message=next'
      ),
      cachedSections: {
        'badges:status': {
          contentHashes: [
            hashContent('output for the new spec'),
            hashContent('output for the old spec'),
          ],
        },
      },
    })

    expect(evaluation.driftMessage).toBeUndefined()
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

  it('renders each badge as a picture with light and dark variants', () => {
    const specText = 'static|label="say \\"hi\\" <b>"|message=managed|baseTheme=light'
    const parsed = parseSpecBlock(specText, 'badges', 'status')

    const output = renderBadgesMarkdown({
      sectionType: 'badges',
      sectionId: 'status',
      specText,
      dynamic: false,
      entries: parsed.entries,
      errors: parsed.errors,
    })

    expect(parsed.errors).toEqual([])
    expect(output).toContain('<source media="(prefers-color-scheme: light)"')
    expect(output).toContain('<source media="(prefers-color-scheme: dark)"')
    expect(output).toContain('alt="say &quot;hi&quot; &lt;b&gt;: managed"')
    expect(output).toMatch(/<img alt="[^"]*" src="[^"]*labelColor=e5e5e5/)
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

    const output = await generateMarkdown(example ?? '', {
      onMessage: message => warnings.push(message),
    })

    expect(warnings).toEqual([])
    expect(output.match(/<picture>/g)).toHaveLength(4)
  })

  it('renders the SPEC.md contributors and license examples', async () => {
    const spec = readFileSync(new URL('../../parser/SPEC.md', import.meta.url), 'utf8')
    const example = (type: string, id: string) =>
      new RegExp(`<!-- promat:spec:${type} ${id}[\\s\\S]*?<!-- promat:end:${type} ${id} -->`).exec(
        spec
      )?.[0] ?? ''

    const contributors = await generateMarkdown(example('contributors', 'people'), {
      repository: 'neg4n/promat',
    })
    const license = await generateMarkdown(example('license', 'legal'), { year: 2026 })

    expect(contributors).toContain('https://contrib.rocks/image?repo=neg4n%2Fpromat')
    expect(license).toContain(
      'Released under the [MIT](LICENSE) license. Copyright © 2025–2026 Jane Doe.'
    )
  })

  it.each([
    '../../../README.md',
    '../README.md',
  ])('leaves %s unchanged when it is up to date', async file => {
    const readme = readFileSync(new URL(file, import.meta.url), 'utf8')

    // The license line ends at the year the README was last refreshed, not at today's year.
    const year = Number(/Copyright © (?:\d{4}–)?(\d{4})/.exec(readme)?.[1] ?? 2026)
    // The release the README pins, not the live tags: CI clones shallow and tags move on.
    const [, sha, name] = /promat\.yml@([0-9a-f]{40}) # (v\d+\.\d+\.\d+)/.exec(readme) ?? []
    const snapshot: GitSnapshot = {
      tags: parseTagRefs([name, 'f'.repeat(40), sha, '1796866314'].join('\0')),
    }

    expect(snapshot.tags).toHaveLength(1)
    const readLinkedFile = async (href: string) =>
      readFileSync(new URL(href, new URL(file, import.meta.url)), 'utf8')

    expect(
      await generateMarkdown(readme, { year, readGit: async () => snapshot, readLinkedFile })
    ).toBe(readme)
  })

  it('renders the SPEC.md install example as the sample printed above it', async () => {
    const spec = readFileSync(new URL('../../parser/SPEC.md', import.meta.url), 'utf8')
    const installSection = /### 4\.5 `install`[\s\S]*?\n### /.exec(spec)?.[0] ?? ''
    const sample = /````md\n([\s\S]*?)\n````/.exec(installSection)?.[1]
    const example =
      /<!-- promat:spec:install deps[\s\S]*?<!-- promat:end:install deps -->/.exec(
        installSection
      )?.[0] ?? ''

    const output = await generateMarkdown(example)

    expect(sample).toContain('pnpm add d3-no-dom d3 linkedom')
    expect(
      /<!-- promat:begin:install deps -->\n\n([\s\S]*)\n\n<!-- promat:end/.exec(output)?.[1]
    ).toBe(sample)
  })

  it('renders the SPEC.md single-layout example unchanged from a package.json', async () => {
    const spec = readFileSync(new URL('../../parser/SPEC.md', import.meta.url), 'utf8')
    const installSection = /### 4\.5 `install`[\s\S]*?\n### /.exec(spec)?.[0] ?? ''
    const example =
      /<!-- promat:spec:install self[\s\S]*?<!-- promat:end:install self -->/.exec(
        installSection
      )?.[0] ?? ''
    const readLinkedFile = async (filePath: string) =>
      filePath === 'package.json' ? '{ "name": "bitf" }' : undefined

    expect(example).toContain('layout=single')
    expect(example).toContain('bun add bitf')
    expect(await generateMarkdown(example, { readLinkedFile })).toBe(example)
  })

  it('renders the SPEC.md command-line tool example unchanged from a package.json', async () => {
    const spec = readFileSync(new URL('../../parser/SPEC.md', import.meta.url), 'utf8')
    const installSection = /### 4\.5 `install`[\s\S]*?\n### /.exec(spec)?.[0] ?? ''
    const example =
      /<!-- promat:spec:install cli[\s\S]*?<!-- promat:end:install cli -->/.exec(
        installSection
      )?.[0] ?? ''
    const readLinkedFile = async (filePath: string) =>
      filePath === 'package.json' ? '{ "name": "acme-cli" }' : undefined

    expect(example).toContain('global=true')
    expect(example).toContain('npm install -g --allow-scripts=@acme/prebuilt acme-cli')
    expect(example).toContain('pnpm add -g --allow-build=@acme/prebuilt acme-cli')
    expect(await generateMarkdown(example, { readLinkedFile })).toBe(example)
  })

  it('prints the commands in the SPEC.md install table', async () => {
    const spec = readFileSync(new URL('../../parser/SPEC.md', import.meta.url), 'utf8')
    const installSection = /### 4\.5 `install`[\s\S]*?\n### /.exec(spec)?.[0] ?? ''
    const rows = [...installSection.matchAll(/^\| `(\w+)` \| `([^`]+)` \| `([^`]+)` \|$/gm)]
    const render = async (spec: string) =>
      regionOf(await generateMarkdown(section('install', spec)))?.split('\n')[1]

    expect(rows.map(row => row[1])).toEqual(['npm', 'pnpm', 'yarn', 'bun'])
    for (const [, manager, project, global] of rows) {
      expect(await render(`config|packages=x|managers=${manager}`)).toBe(
        project?.replace('<packages>', 'x')
      )
      expect(await render(`config|packages=x|managers=${manager}|global=true`)).toBe(
        global?.replace('<packages>', 'x')
      )
    }
  })

  it('fails when HTML right above the end marker hides the region', async () => {
    const input = [
      '<!-- promat:spec:install deps',
      'config|packages=d3',
      '-->',
      '<!-- promat:begin:install deps -->',
      '<details>',
      '<summary>npm</summary>',
      '</details>',
      '<!-- promat:end:install deps -->',
    ].join('\n')

    await expect(generateMarkdown(input)).rejects.toThrow(
      'Promat action error: section "install:deps" was not recognized as a region. Put a blank line between raw HTML and the promat comment right after it.'
    )
    await expect(
      generateMarkdown(input.replace('</details>\n', '</details>\n\n'))
    ).resolves.toContain('npm install d3')
  })

  it('fails for reserved section types', async () => {
    const input = [
      '<!-- promat:spec:related-projects more',
      'config|title=Related',
      '-->',
      '<!-- promat:begin:related-projects more -->',
      'old content',
      '<!-- promat:end:related-projects more -->',
    ].join('\n')

    await expect(generateMarkdown(input)).rejects.toThrow(
      'Supported types: badges, contributors, install, license, script.'
    )
  })
})

const renderBadges = (specText: string) => {
  const parsed = parseSpecBlock(specText, 'badges', 'pinned')
  const warnings: string[] = []
  const html = renderBadgesMarkdown(
    {
      sectionType: 'badges',
      sectionId: 'pinned',
      specText,
      dynamic: false,
      entries: parsed.entries,
      errors: parsed.errors,
    },
    message => warnings.push(message)
  )
  return { html, warnings, errors: parsed.errors }
}

// Exact bytes: a different byte in a Shields badge opens an update PR in every README that uses it.
describe('badges output', () => {
  it('renders config, every Shields type, a badge|type= entry and an entry override', () => {
    const { html, warnings, errors } = renderBadges(
      [
        'config|style=for-the-badge|baseTheme=light|query.cacheSeconds=3600',
        'static|label=build|message=passing|logo=github|href=https://example.com/ci',
        'github-license|owner=acme|repo=widget',
        'npm-downloads|package=widget|period=year',
        'tech-stack|name=typescript',
        'badge|type=static|label=docs|message=latest|style=flat|baseTheme=dark|alt="Docs badge"',
      ].join('\n')
    )

    expect(errors).toEqual([])
    expect(warnings).toEqual([])
    expect(html).toBe(
      [
        '<a href="https://example.com/ci"><picture><source media="(prefers-color-scheme: light)" srcset="https://img.shields.io/badge/build-passing-111111?style=for-the-badge&color=f5f5f5&labelColor=e5e5e5&label=build&message=passing&logo=github&logoColor=111111&cacheSeconds=3600" /><source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/badge/build-passing-111111?style=for-the-badge&color=111111&labelColor=050505&label=build&message=passing&logo=github&logoColor=f5f5f5&cacheSeconds=3600" /><img alt="build: passing" src="https://img.shields.io/badge/build-passing-111111?style=for-the-badge&color=f5f5f5&labelColor=e5e5e5&label=build&message=passing&logo=github&logoColor=111111&cacheSeconds=3600" /></picture></a>',
        '<a href="https://github.com/acme/widget/blob/HEAD/LICENSE"><picture><source media="(prefers-color-scheme: light)" srcset="https://img.shields.io/github/license/acme/widget?style=for-the-badge&color=f5f5f5&labelColor=e5e5e5&label=license&logo=github&logoColor=111111&cacheSeconds=3600" /><source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/github/license/acme/widget?style=for-the-badge&color=111111&labelColor=050505&label=license&logo=github&logoColor=f5f5f5&cacheSeconds=3600" /><img alt="License information for acme/widget" src="https://img.shields.io/github/license/acme/widget?style=for-the-badge&color=f5f5f5&labelColor=e5e5e5&label=license&logo=github&logoColor=111111&cacheSeconds=3600" /></picture></a>',
        '<a href="https://www.npmjs.com/package/widget"><picture><source media="(prefers-color-scheme: light)" srcset="https://img.shields.io/npm/dy/widget?style=for-the-badge&color=f5f5f5&labelColor=e5e5e5&cacheSeconds=3600" /><source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/npm/dy/widget?style=for-the-badge&color=111111&labelColor=050505&cacheSeconds=3600" /><img alt="Yearly npm downloads for the widget library" src="https://img.shields.io/npm/dy/widget?style=for-the-badge&color=f5f5f5&labelColor=e5e5e5&cacheSeconds=3600" /></picture></a>',
        '<a href="https://www.google.com/search?q=typescript%20docs"><picture><source media="(prefers-color-scheme: light)" srcset="https://img.shields.io/badge/stack-typescript-111111?style=for-the-badge&color=f5f5f5&labelColor=e5e5e5&label=stack&message=typescript&cacheSeconds=3600" /><source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/badge/stack-typescript-111111?style=for-the-badge&color=111111&labelColor=050505&label=stack&message=typescript&cacheSeconds=3600" /><img alt="typescript in the tech stack" src="https://img.shields.io/badge/stack-typescript-111111?style=for-the-badge&color=f5f5f5&labelColor=e5e5e5&label=stack&message=typescript&cacheSeconds=3600" /></picture></a>',
        '<a href="#"><picture><source media="(prefers-color-scheme: light)" srcset="https://img.shields.io/badge/docs-latest-111111?style=flat&color=f5f5f5&labelColor=e5e5e5&label=docs&message=latest&cacheSeconds=3600" /><source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/badge/docs-latest-111111?style=flat&color=111111&labelColor=050505&label=docs&message=latest&cacheSeconds=3600" /><img alt="Docs badge" src="https://img.shields.io/badge/docs-latest-111111?style=flat&color=111111&labelColor=050505&label=docs&message=latest&cacheSeconds=3600" /></picture></a>',
      ].join(' ')
    )
  })

  it.each([
    [
      'static|message=x',
      'Promat badge error (static) in badges "pinned" at line 1: INVALID_INPUT A static badge requires a non-empty label.',
    ],
    [
      'npm-downloads|package=widget|period=fortnight',
      'Promat badge error (npm-downloads) in badges "pinned" at line 1: UNSUPPORTED_VARIANT Unsupported npm downloads period \'fortnight\'.',
    ],
    [
      'static|label=a|message=b|style=wavy',
      'Promat badge error (static) in badges "pinned" at line 1: INVALID_INPUT Unsupported badge style \'wavy\'.',
    ],
    [
      'static|label=a|message=b|baseTheme=neon',
      'Promat badge error (static) in badges "pinned" at line 1: CONFIGURATION_ERROR Unknown theme \'neon\' requested.',
    ],
    [
      'tech-stack|logo=x',
      'Promat badge error (tech-stack) in badges "pinned" at line 1: INVALID_INPUT Each tech stack badge requires a technology name.',
    ],
    [
      'github-license|label=x',
      'Promat badge error (github-license) in badges "pinned" at line 1: INVALID_INPUT A repository identifier is required to build a GitHub license badge.',
    ],
    [
      'shiny|label=x',
      'Promat badges "pinned" entry on line 1 uses unsupported badge type "shiny".',
    ],
    [
      'badge|label=x',
      'Promat badges "pinned" entry on line 1 uses unsupported badge type a missing badge type.',
    ],
  ])('drops %s with one warning', (specText, warning) => {
    const { html, warnings } = renderBadges(specText)

    expect(warnings).toEqual([warning])
    expect(html).toBe('')
  })

  it('encodes %, ?, # and / in a static label and message', () => {
    const { html } = renderBadges(
      'static|label=coverage|message="95%"\nstatic|label=a/b|message="x?y#z"'
    )

    expect(html).toContain('srcset="https://img.shields.io/badge/coverage-95%25-111111?')
    expect(html).toContain('&label=coverage&message=95%25"')
    expect(html).toContain('<img alt="coverage: 95%" ')
    expect(html).toContain('srcset="https://img.shields.io/badge/a%2Fb-x%3Fy%23z-111111?')
  })

  // srcset is a comma-separated candidate list: GitHub cuts a srcset URL at a raw comma.
  it('writes commas in badge image URLs as %2C', () => {
    const { html, warnings } = renderBadges(
      'tech-stack|name="typescript, electron, webgpu"\nstatic|label=sections|message="a, b"'
    )
    const imageUrls = [...html.matchAll(/ (?:srcset|src)="([^"]*)"/g)].map(([, url]) => url)

    expect(warnings).toEqual([])
    expect(imageUrls).toHaveLength(6)
    expect(imageUrls.filter(url => url?.includes(','))).toEqual([])
    expect(html).toContain(
      'srcset="https://img.shields.io/badge/stack-typescript%2C%20electron%2C%20webgpu-'
    )
    expect(html).toContain('srcset="https://img.shields.io/badge/sections-a%2C%20b-')
  })

  it('regenerates the root README badges region as the bytes already in the file', async () => {
    const readme = readFileSync(new URL('../../../README.md', import.meta.url), 'utf8')
    const region = /<!-- promat:spec:badges top[\s\S]*?<!-- promat:end:badges top -->/.exec(
      readme
    )?.[0]

    expect(region).toContain('<picture>')
    expect(await generateMarkdown(region ?? '')).toBe(region)
  })
})

const section = (type: string, spec: string) =>
  [
    `<!-- promat:spec:${type} main`,
    spec,
    '-->',
    `<!-- promat:begin:${type} main -->`,
    'stale',
    `<!-- promat:end:${type} main -->`,
  ].join('\n')

const regionOf = (markdown: string) =>
  /-->\n<!-- promat:begin:\S+ main -->\n([\s\S]*)\n<!-- promat:end/.exec(markdown)?.[1]?.trim()

const COMPLETE = 'This software is not abandoned. It is complete.'
const cardUrl = (theme: 'light' | 'dark', scope: string, base = 'https://neg4n.dev') =>
  theme === 'light'
    ? `${base}/badges/v1/complete.svg?color=f5f5f5&labelColor=e5e5e5&logoColor=111111&scope=${scope}`
    : `${base}/badges/v1/complete.svg?color=111111&labelColor=050505&logoColor=f5f5f5&scope=${scope}`
const cardHtml = (card: {
  href: string
  scope: string
  alt: string
  fallback?: 'light' | 'dark'
}) =>
  `<a href="${card.href}"><picture>` +
  `<source media="(prefers-color-scheme: light)" srcset="${cardUrl('light', card.scope)}" />` +
  `<source media="(prefers-color-scheme: dark)" srcset="${cardUrl('dark', card.scope)}" />` +
  `<img align="right" width="340" alt="${card.alt}" src="${cardUrl(card.fallback ?? 'dark', card.scope)}" />` +
  '</picture></a>'
const staticHtml = (label: string) =>
  `<a href="#"><picture>` +
  `<source media="(prefers-color-scheme: light)" srcset="https://img.shields.io/badge/${label}-passing-111111?style=flat&color=f5f5f5&labelColor=e5e5e5&label=${label}&message=passing" />` +
  `<source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/badge/${label}-passing-111111?style=flat&color=111111&labelColor=050505&label=${label}&message=passing" />` +
  `<img alt="${label}: passing" src="https://img.shields.io/badge/${label}-passing-111111?style=flat&color=111111&labelColor=050505&label=${label}&message=passing" />` +
  '</picture></a>'
const SCOPES = {
  dependencies: 'It only receives security updates for its dependencies.',
  'first-party': 'It only receives fixes for security vulnerabilities found in its own code.',
  security: 'It only receives security fixes.',
}

describe('maintenance-complete card', () => {
  it('floats right at 340 px, ahead of the Shields badges written before it', () => {
    const { html, warnings } = renderBadges(
      [
        'static|label=build|message=passing',
        'maintenance-complete|scope=first-party|href=https://example.com/m',
      ].join('\n')
    )

    expect(warnings).toEqual([])
    expect(html).toBe(
      [
        cardHtml({
          href: 'https://example.com/m',
          scope: 'first-party',
          alt: `${COMPLETE} ${SCOPES['first-party']}`,
        }),
        staticHtml('build'),
      ].join(' ')
    )
  })

  // 340 is the width the generator draws its v1 card at. A badge package that leaves v1 fails here.
  it('points at the v1 card that 340 px was measured on', () => {
    const { html } = renderBadges('maintenance-complete|href=#maintenance')

    expect(html).toContain('https://neg4n.dev/badges/v1/complete.svg?')
    expect(html).toContain('<img align="right" width="340" ')
  })

  it('leads the line and keeps the other badges in spec order', () => {
    const { html } = renderBadges(
      [
        'static|label=one|message=passing',
        'maintenance-complete|href=#maintenance',
        'static|label=two|message=passing',
      ].join('\n')
    )

    expect(html).toBe(
      [
        cardHtml({
          href: '#maintenance',
          scope: 'dependencies',
          alt: `${COMPLETE} ${SCOPES.dependencies}`,
        }),
        staticHtml('one'),
        staticHtml('two'),
      ].join(' ')
    )
  })

  it.each(Object.entries(SCOPES))('says the sentence of scope %s', (scope, sentence) => {
    const { html, warnings } = renderBadges(
      `maintenance-complete|scope=${scope}|href=https://example.com/m`
    )

    expect(warnings).toEqual([])
    expect(html).toBe(
      cardHtml({ href: 'https://example.com/m', scope, alt: `${COMPLETE} ${sentence}` })
    )
  })

  it('renders the same card from badge|type=maintenance-complete', () => {
    expect(renderBadges('badge|type=maintenance-complete|scope=security|href=#m')).toEqual(
      renderBadges('maintenance-complete|scope=security|href=#m')
    )
  })

  it('takes alt, baseTheme and baseUrl from its own line', () => {
    const { html, warnings } = renderBadges(
      'maintenance-complete|href=#m|alt="a \\"b\\" <c>"|baseTheme=light|baseUrl=https://cards.example'
    )

    expect(warnings).toEqual([])
    expect(html).toContain('alt="a &quot;b&quot; &lt;c&gt;"')
    expect(html).toContain(`src="${cardUrl('light', 'dependencies', 'https://cards.example')}"`)
    expect(html).toContain(`srcset="${cardUrl('dark', 'dependencies', 'https://cards.example')}"`)
  })

  it('takes only baseTheme from the config line, and its own baseTheme wins', () => {
    const config =
      'config|style=for-the-badge|baseTheme=light|baseUrl=https://shields.example|query.cacheSeconds=60|href=https://config.example|alt=Config'
    const light = renderBadges(
      [config, 'maintenance-complete|href=#m', 'static|label=a|message=b'].join('\n')
    )
    const dark = renderBadges([config, 'maintenance-complete|href=#m|baseTheme=dark'].join('\n'))

    expect(light.warnings).toEqual([])
    expect(
      light.html.startsWith(
        cardHtml({
          href: '#m',
          scope: 'dependencies',
          alt: `${COMPLETE} ${SCOPES.dependencies}`,
          fallback: 'light',
        })
      )
    ).toBe(true)
    expect(light.html).toContain(
      '<a href="https://config.example"><picture><source media="(prefers-color-scheme: light)" srcset="https://shields.example/badge/a-b-111111?style=for-the-badge&'
    )
    expect(light.html).toContain('<img alt="Config" src="https://shields.example/')
    expect(light.html.match(/cacheSeconds=60/g)).toHaveLength(3)
    expect(dark.html).toBe(
      cardHtml({ href: '#m', scope: 'dependencies', alt: `${COMPLETE} ${SCOPES.dependencies}` })
    )
  })

  it.each([
    'maintenance-complete|scope=security',
    'maintenance-complete|href=""',
    'maintenance-complete|href="  "',
    'maintenance-complete|href=#',
    'config|href=https://config.example\nmaintenance-complete|scope=security',
  ])('drops a card without its own link: %s', specText => {
    const { html, warnings } = renderBadges(specText)
    const line = specText.split('\n').length

    expect(warnings).toEqual([
      `Promat badge error (maintenance-complete) in badges "pinned" at line ${line}: INVALID_INPUT A maintenance-complete card needs \`href\`, the page that explains it: its image says "Click to see what this means".`,
    ])
    expect(html).toBe('')
  })

  it('drops a card with an unknown scope, in the badge package words', () => {
    const { html, warnings } = renderBadges('maintenance-complete|href=#m|scope=deps|id=card')

    expect(warnings).toEqual([
      `Promat badge error (maintenance-complete) in badges "pinned" at id "card": INVALID_INPUT Unsupported maintenance-complete scope 'deps'.`,
    ])
    expect(html).toBe('')
  })

  it.each([
    'style=flat',
    'label=x',
    'message=x',
    'logo=x',
    'query.x=1',
    'scop=security',
  ])('drops a card with a key it does not take: %s', param => {
    const key = param.split('=')[0]
    const { html, warnings } = renderBadges(`maintenance-complete|href=#m|${param}`)

    expect(warnings).toEqual([
      `Promat badge error (maintenance-complete) in badges "pinned" at line 1: INVALID_INPUT A maintenance-complete card does not take \`${key}\`. Its keys are scope, href, alt, baseTheme, baseUrl and id.`,
    ])
    expect(html).toBe('')
  })

  it('keeps the Shields badges of a section whose card is dropped', () => {
    const { html, warnings } = renderBadges(
      ['maintenance-complete|scope=security', 'static|label=build|message=passing'].join('\n')
    )

    expect(warnings).toHaveLength(1)
    expect(html).toBe(staticHtml('build'))
  })

  it('stops the run when a dropped card was the only badge', async () => {
    await expect(
      generateMarkdown(section('badges', 'maintenance-complete|scope=security'))
    ).rejects.toThrow('badges section "main" produced no output.')
  })

  it('survives the serializer unchanged', async () => {
    const once = await generateMarkdown(
      section(
        'badges',
        'static|label=build|message=passing\nmaintenance-complete|scope=first-party|href=#m'
      )
    )

    expect(once).toContain('<img align="right" width="340" ')
    expect(await generateMarkdown(once)).toBe(once)
  })

  it('renders the SPEC.md card example without warnings', async () => {
    const spec = readFileSync(new URL('../../parser/SPEC.md', import.meta.url), 'utf8')
    const example =
      /<!-- promat:spec:badges complete[\s\S]*?<!-- promat:end:badges complete -->/.exec(spec)?.[0]
    const warnings: string[] = []

    const output = await generateMarkdown(example ?? '', {
      onMessage: message => warnings.push(message),
    })

    expect(warnings).toEqual([])
    expect(output).toContain('<img align="right" width="340" ')
    expect(output.match(/<picture>/g)).toHaveLength(2)
  })
})

const coverageUrl = (
  theme: 'light' | 'dark',
  { file, metric, style = 'flat' }: { file: string; metric: string; style?: string }
) =>
  `https://img.shields.io/badge/dynamic/json?style=${style}` +
  (theme === 'light' ? '&color=f5f5f5&labelColor=e5e5e5' : '&color=111111&labelColor=050505') +
  `&label=coverage&url=${encodeURIComponent(`https://raw.githubusercontent.com/${file}`)}` +
  `&query=%24.${metric}&suffix=%25`

describe('coverage badge', () => {
  it('reads lines from coverage.json on the badges branch by default', () => {
    const { html, warnings } = renderBadges('coverage|repository=neg4n/promat')
    const dark =
      'https://img.shields.io/badge/dynamic/json?style=flat&color=111111&labelColor=050505&label=coverage&url=https%3A%2F%2Fraw.githubusercontent.com%2Fneg4n%2Fpromat%2Fbadges%2Fcoverage.json&query=%24.lines&suffix=%25'
    const light =
      'https://img.shields.io/badge/dynamic/json?style=flat&color=f5f5f5&labelColor=e5e5e5&label=coverage&url=https%3A%2F%2Fraw.githubusercontent.com%2Fneg4n%2Fpromat%2Fbadges%2Fcoverage.json&query=%24.lines&suffix=%25'

    expect(warnings).toEqual([])
    expect(html).toBe(
      '<a href="https://github.com/neg4n/promat/blob/badges/coverage.json"><picture>' +
        `<source media="(prefers-color-scheme: light)" srcset="${light}" />` +
        `<source media="(prefers-color-scheme: dark)" srcset="${dark}" />` +
        `<img alt="Test coverage for neg4n/promat" src="${dark}" />` +
        '</picture></a>'
    )
  })

  it('takes the metric, branch and path from the line', () => {
    const { html, warnings } = renderBadges(
      'badge|type=coverage|repository=https://github.com/acme/widget|metric=branches|branch=stats|path=/ci/cov.json'
    )
    const file = { file: 'acme/widget/stats/ci/cov.json', metric: 'branches' }

    expect(warnings).toEqual([])
    expect(html).toBe(
      '<a href="https://github.com/acme/widget/blob/stats/ci/cov.json"><picture>' +
        `<source media="(prefers-color-scheme: light)" srcset="${coverageUrl('light', file)}" />` +
        `<source media="(prefers-color-scheme: dark)" srcset="${coverageUrl('dark', file)}" />` +
        `<img alt="Test coverage for acme/widget" src="${coverageUrl('dark', file)}" />` +
        '</picture></a>'
    )
  })

  it.each(['statements', 'functions'])('queries the %s metric', metric => {
    const { html } = renderBadges(`coverage|repository=acme/widget|metric=${metric}`)

    expect(html).toContain(
      coverageUrl('dark', { file: 'acme/widget/badges/coverage.json', metric })
    )
  })

  it('takes style and baseTheme from config, and ignores its message', () => {
    const { html, warnings } = renderBadges(
      'config|style=flat-square|baseTheme=light|message=x\ncoverage|repository=acme/widget'
    )
    const file = { file: 'acme/widget/badges/coverage.json', metric: 'lines', style: 'flat-square' }

    expect(warnings).toEqual([])
    expect(html).toContain(
      `<img alt="Test coverage for acme/widget" src="${coverageUrl('light', file)}" />`
    )
    expect(html).toContain(`srcset="${coverageUrl('dark', file)}"`)
  })

  it.each([
    [
      'coverage|metric=lines',
      'INVALID_INPUT A repository identifier is required to build a coverage badge.',
    ],
    [
      'coverage|owner=acme|repo=widget',
      'INVALID_INPUT A repository identifier is required to build a coverage badge.',
    ],
    [
      'coverage|repository=acme/widget|metric=total',
      "INVALID_INPUT Unsupported coverage metric 'total'.",
    ],
    [
      'coverage|repository=acme/widget|message="90%"',
      'INVALID_INPUT A coverage badge does not take `message`: Shields reads the figure from the coverage file.',
    ],
  ])('drops %s with one warning', (specText, reason) => {
    const { html, warnings } = renderBadges(specText)

    expect(warnings).toEqual([
      `Promat badge error (coverage) in badges "pinned" at line 1: ${reason}`,
    ])
    expect(html).toBe('')
  })
})

describe('contributors sections', () => {
  it('inlines a contrib.rocks image for the current repository', async () => {
    const output = await generateMarkdown(section('contributors', 'config|max=24'), {
      repository: 'neg4n/promat',
    })

    expect(regionOf(output)).toBe(
      '[![Contributors to neg4n/promat](https://contrib.rocks/image?repo=neg4n%2Fpromat\\&max=24)](https://github.com/neg4n/promat/graphs/contributors)'
    )
  })

  it('prefers the repository named in the spec', async () => {
    const output = await generateMarkdown(
      section('contributors', 'config|owner=acme|repo=widgets|columns=8|anon=true'),
      { repository: 'neg4n/promat' }
    )

    expect(regionOf(output)).toContain('repo=acme%2Fwidgets\\&columns=8\\&anon=1')
  })

  it('fails without a repository or with an invalid limit', async () => {
    await expect(generateMarkdown(section('contributors', 'config|max=24'))).rejects.toThrow(
      'needs `repository=owner/repo`'
    )
    await expect(
      generateMarkdown(section('contributors', 'config|max=lots'), { repository: 'a/b' })
    ).rejects.toThrow('invalid `max`')
  })
})

describe('license sections', () => {
  const spec = 'config|license=MIT|holder="Jane Doe"|since=2025'

  it('ends the copyright range at the current year', async () => {
    const output = await generateMarkdown(section('license', spec), { year: 2026 })

    expect(regionOf(output)).toBe(
      'Released under the [MIT](LICENSE) license. Copyright © 2025–2026 Jane Doe.'
    )
  })

  it('uses a single year when the work started this year', async () => {
    const output = await generateMarkdown(section('license', spec), { year: 2025 })

    expect(regionOf(output)).toContain('Copyright © 2025 Jane Doe')
  })

  it('accepts last year output as Promat-owned after the year changes', async () => {
    const lastYear = await generateMarkdown(section('license', spec), { year: 2025 })
    const thisYear = await generateMarkdown(lastYear, { year: 2026 })
    const lastRecord = evaluatePromatFile({
      original: lastYear,
      generated: lastYear,
      cachedSections: undefined,
    }).record

    const evaluation = evaluatePromatFile({
      original: lastYear,
      generated: thisYear,
      cachedSections: lastRecord,
    })

    expect(evaluation.driftMessage).toBeUndefined()
    expect(evaluation.hasChanges).toBe(true)
  })

  describe('holder check', () => {
    const mit = (copyright: string) =>
      ['MIT License', '', copyright, '', 'Permission is hereby granted...'].join('\n')
    const readLinkedFile = (files: Readonly<Record<string, string>>) => async (href: string) =>
      files[href]

    it('passes when a Copyright line in the linked file names the holder', async () => {
      const output = await generateMarkdown(section('license', spec), {
        year: 2026,
        readLinkedFile: readLinkedFile({ LICENSE: mit('Copyright (c) 2025-2026 Jane Doe') }),
      })

      expect(regionOf(output)).toContain('Copyright © 2025–2026 Jane Doe.')
    })

    it('fails when the linked file is not in the repository', async () => {
      await expect(
        generateMarkdown(section('license', spec), {
          year: 2026,
          readLinkedFile: readLinkedFile({}),
        })
      ).rejects.toThrow(
        'Promat action error: license section "main" links to "LICENSE", which is not a file in the repository.'
      )
    })

    it('fails when no Copyright line names the holder', async () => {
      await expect(
        generateMarkdown(section('license', spec), {
          year: 2026,
          readLinkedFile: readLinkedFile({
            LICENSE: mit('Copyright (c) 2025 Jane Doe a.k.a "jd"'),
          }),
        })
      ).resolves.toContain('Jane Doe.')
      await expect(
        generateMarkdown(section('license', spec), {
          year: 2026,
          readLinkedFile: readLinkedFile({ LICENSE: mit('Copyright (c) 2025 J. Doe') }),
        })
      ).rejects.toThrow(
        'Promat action error: license section "main" has holder "Jane Doe", but no Copyright line in LICENSE contains it. Use the same holder in both.'
      )
    })

    it('reads the local path of the link without its query or fragment', async () => {
      const output = await generateMarkdown(
        section('license', `${spec}|href="./docs/LICENSE.md?plain=1#L3"`),
        {
          year: 2026,
          readLinkedFile: readLinkedFile({ './docs/LICENSE.md': mit('Copyright 2025 Jane Doe') }),
        }
      )

      expect(regionOf(output)).toContain('(./docs/LICENSE.md?plain=1#L3)')
    })

    it('skips links that are not local files', async () => {
      const output = await generateMarkdown(
        section('license', `${spec}|href=https://opensource.org/license/mit`),
        { year: 2026, readLinkedFile: readLinkedFile({}) }
      )

      expect(regionOf(output)).toContain('Copyright © 2025–2026 Jane Doe.')
    })

    it('skips the check without a reader', async () => {
      const output = await generateMarkdown(section('license', spec), { year: 2026 })

      expect(regionOf(output)).toContain('Copyright © 2025–2026 Jane Doe.')
    })
  })

  it('fails without a license or holder', async () => {
    await expect(generateMarkdown(section('license', 'config|holder=Me'))).rejects.toThrow(
      'needs `license`'
    )
    await expect(generateMarkdown(section('license', 'config|license=MIT'))).rejects.toThrow(
      'needs `holder`'
    )
  })
})

describe('install sections', () => {
  const d3NoDom = 'config|packages="d3-no-dom d3 linkedom"|managers="pnpm npm yarn bun"'
  const d3NoDomRegion = [
    '```sh',
    'pnpm add d3-no-dom d3 linkedom',
    '```',
    '',
    '<details>',
    '<summary>npm, yarn, bun</summary>',
    '',
    '```sh',
    'npm install d3-no-dom d3 linkedom',
    '```',
    '',
    '```sh',
    'yarn add d3-no-dom d3 linkedom',
    '```',
    '',
    '```sh',
    'bun add d3-no-dom d3 linkedom',
    '```',
    '',
    '</details>',
  ].join('\n')

  it('shows the first manager and folds the rest into one details block', async () => {
    const output = await generateMarkdown(section('install', d3NoDom))

    expect(regionOf(output)).toBe(d3NoDomRegion)
  })

  it.each([
    ['npm', 'npm install left-pad'],
    ['pnpm', 'pnpm add left-pad'],
    ['yarn', 'yarn add left-pad'],
    ['bun', 'bun add left-pad'],
  ])('uses the documented command for %s', async (manager, command) => {
    const output = await generateMarkdown(
      section('install', `config|packages=left-pad|managers=${manager}`)
    )

    expect(regionOf(output)).toBe(`\`\`\`sh\n${command}\n\`\`\``)
  })

  it('defaults to npm, pnpm, yarn and bun', async () => {
    const output = await generateMarkdown(section('install', 'config|packages=left-pad'))

    expect(regionOf(output)).toMatch(
      /^```sh\nnpm install left-pad\n```\n\n<details>\n<summary>pnpm, yarn, bun<\/summary>\n/
    )
  })

  it('names only the folded managers in the summary', async () => {
    const output = await generateMarkdown(
      section('install', 'config|packages=left-pad|managers="bun npm"')
    )

    expect(regionOf(output)).toMatch(/^```sh\nbun add left-pad\n```\n\n<details>\n<summary>npm<\//)
  })

  it('keeps scopes, versions and tags as written', async () => {
    const packages = '@types/d3 d3@7 d3@7.9.0 typescript@next x@1.0.0-beta.1'
    const output = await generateMarkdown(
      section('install', `config|packages="${packages}"|managers=npm`)
    )

    expect(regionOf(output)).toBe(`\`\`\`sh\nnpm install ${packages}\n\`\`\``)
  })

  it('survives the serializer unchanged, starting from a stale region', async () => {
    const input = [
      '## Install',
      '',
      '<!-- promat:spec:install deps',
      d3NoDom,
      '-->',
      '<!-- promat:begin:install deps -->',
      'pnpm add d3-no-dom',
      '<!-- promat:end:install deps -->',
      '',
      '## Usage',
      '',
    ].join('\n')

    const once = await generateMarkdown(input)

    expect(once).toBe(
      [
        '## Install',
        '',
        '<!-- promat:spec:install deps',
        d3NoDom,
        '-->',
        '<!-- promat:begin:install deps -->',
        '',
        d3NoDomRegion,
        '',
        '<!-- promat:end:install deps -->',
        '',
        '## Usage',
        '',
      ].join('\n')
    )
    expect(await generateMarkdown(once)).toBe(once)
  })

  it('round-trips in a CRLF file', async () => {
    const input = section('install', d3NoDom).replaceAll('\n', '\r\n')

    const once = await generateMarkdown(input)

    expect(once).toContain(d3NoDomRegion.replaceAll('\n', '\r\n'))
    expect(once.replaceAll('\r\n', '')).not.toContain('\n')
    expect(await generateMarkdown(once)).toBe(once)
  })

  it('fills an empty region', async () => {
    const input = section('install', d3NoDom).replace('stale\n', '')

    const once = await generateMarkdown(input)

    expect(regionOf(once)).toBe(d3NoDomRegion)
    expect(await generateMarkdown(once)).toBe(once)
  })

  it('writes the bytes the renderer returns', async () => {
    const parsed = parseSpecBlock(d3NoDom, 'install', 'main')
    const rendered = await renderInstallSection(
      {
        sectionType: 'install',
        sectionId: 'main',
        specText: d3NoDom,
        dynamic: false,
        entries: parsed.entries,
        errors: parsed.errors,
      },
      { year: 2026 }
    )

    const output = await generateMarkdown(section('install', d3NoDom))

    expect(regionOf(output)).toBe(rendered)
  })

  it.each([
    [
      'config|managers=npm',
      'needs `from` or `packages`, for example `from=package.json` or `packages="react react-dom"`.',
    ],
    ['config|packages=""', 'needs `from` or `packages`'],
    ['badge|packages=d3', 'needs `from` or `packages`'],
    ['config|packages="-D vitest"', 'has an invalid package "-D" in `packages`.'],
    ['config|packages=a,b', 'invalid package "a,b"'],
    ['config|packages=npm:x', 'invalid package "npm:x"'],
    ['config|packages=git+https://x/y', 'invalid package "git+https://x/y"'],
    ['config|packages=file:../x', 'invalid package "file:../x"'],
    ['config|packages=d3@^7', 'invalid package "d3@^7"'],
    ['config|packages=d3@~7', 'invalid package "d3@~7"'],
    ['config|packages="x@>=1"', 'invalid package "x@>=1"'],
    [
      'config|packages=d3|managers=""',
      'has an empty `managers`. List managers or leave the key out.',
    ],
    [
      'config|packages=d3|managers=deno',
      'has an unknown manager "deno" in `managers`. Use npm, pnpm, yarn or bun.',
    ],
    ['config|packages=d3|managers="npm npm"', 'lists "npm" twice in `managers`.'],
    ['config|packages=d3|managers=toString', 'unknown manager "toString"'],
    [
      'config|packages=d3|dev=true',
      'has an unknown key "dev". Supported keys: from, packages, managers, layout, global, allowBuild.',
    ],
    ['config|from=""', 'has an empty `from`. Name a package.json or leave the key out.'],
    [
      'config|from=packages/react',
      'has an invalid `from` "packages/react". End the path with package.json, for example `from=packages/core/package.json`.',
    ],
    ['config|from=.', 'has an invalid `from` "."'],
    ['config|from=packages/react/', 'has an invalid `from` "packages/react/"'],
    ['config|from=packages/react/my-package.json', 'has an invalid `from`'],
    ['config|from=packages\\react\\package.json', 'has an invalid `from`'],
    ['config|packages=d3|layout=tabs', 'has an unknown layout "tabs". Use fold or single.'],
    ['config|packages=d3|layout=""', 'has an unknown layout "". Use fold or single.'],
  ])('rejects %s', async (spec, message) => {
    await expect(generateMarkdown(section('install', spec))).rejects.toThrow(message)
  })

  it('names the section in the error', async () => {
    await expect(
      generateMarkdown(section('install', 'config|packages=d3|dev=true'))
    ).rejects.toThrow(
      'Promat action error: install section "main" has an unknown key "dev". Supported keys: from, packages, managers, layout, global, allowBuild.'
    )
  })

  describe('global and allowBuild', () => {
    const readName =
      (name: string) =>
      async (filePath: string): Promise<string | undefined> =>
        filePath === 'package.json' ? JSON.stringify({ name }) : undefined
    const block = (...lines: string[]) => ['```sh', ...lines, '```'].join('\n')
    const folded = (first: string, rest: ReadonlyArray<readonly [string, string]>) =>
      [
        block(first),
        `<details>\n<summary>${rest.map(([name]) => name).join(', ')}</summary>`,
        ...rest.map(([, command]) => block(command)),
        '</details>',
      ].join('\n\n')
    const commandLines = (region: string | undefined) =>
      [...(region ?? '').matchAll(/```sh\n([\s\S]*?)\n```/g)]
        .flatMap(match => (match[1] ?? '').split('\n'))
        .filter(line => line !== '# or')
    const SHELL_SAFE = /^[\w@./+=-]+( [\w@./+=-]+)*$/

    const tmrSpec =
      'config|from=package.json|global=true|managers="npm pnpm"|allowBuild=@zenbu-labs/pixel'
    const tmrFold = folded(
      'npm install -g --allow-scripts=@zenbu-labs/pixel terminal-markdown-render',
      [['pnpm', 'pnpm add -g --allow-build=@zenbu-labs/pixel terminal-markdown-render']]
    )
    const tmrSingle = block(
      'npm install -g --allow-scripts=@zenbu-labs/pixel terminal-markdown-render',
      '# or',
      'pnpm add -g --allow-build=@zenbu-labs/pixel terminal-markdown-render'
    )

    it.each([
      ['npm', 'npm install -g left-pad'],
      ['pnpm', 'pnpm add -g left-pad'],
      ['yarn', 'yarn global add left-pad'],
      ['bun', 'bun add -g left-pad'],
    ])('uses the global command for %s', async (manager, command) => {
      const output = await generateMarkdown(
        section('install', `config|packages=left-pad|managers=${manager}|global=true`)
      )

      expect(regionOf(output)).toBe(block(command))
    })

    it('defaults to npm, pnpm and bun for a global install', async () => {
      const output = await generateMarkdown(
        section('install', 'config|from=package.json|global=true'),
        { readLinkedFile: readName('acme-cli') }
      )

      expect(regionOf(output)).toBe(
        folded('npm install -g acme-cli', [
          ['pnpm', 'pnpm add -g acme-cli'],
          ['bun', 'bun add -g acme-cli'],
        ])
      )
      expect(output).not.toContain('yarn')
    })

    it.each([
      ['fold', tmrSpec, tmrFold],
      ['single', `${tmrSpec}|layout=single`, tmrSingle],
    ])('renders the terminal-markdown-render install in the %s layout, the same on a second run', async (_layout, spec, region) => {
      const readLinkedFile = readName('terminal-markdown-render')

      const once = await generateMarkdown(section('install', spec), { readLinkedFile })

      expect(regionOf(once)).toBe(region)
      expect(await generateMarkdown(once, { readLinkedFile })).toBe(once)
    })

    it('keeps the terminal-markdown-render install in a CRLF file', async () => {
      const readLinkedFile = readName('terminal-markdown-render')
      const input = section('install', tmrSpec).replaceAll('\n', '\r\n')

      const once = await generateMarkdown(input, { readLinkedFile })

      expect(once).toContain(tmrFold.replaceAll('\n', '\r\n'))
      expect(once.replaceAll('\r\n', '')).not.toContain('\n')
      expect(await generateMarkdown(once, { readLinkedFile })).toBe(once)
    })

    it('prints an explicit yarn and every allowed build, in the order written', async () => {
      const output = await generateMarkdown(
        section(
          'install',
          'config|packages=acme-cli|global=true|managers="pnpm npm yarn"|allowBuild="sharp @acme/prebuilt"|layout=single'
        )
      )

      expect(regionOf(output)).toBe(
        block(
          'pnpm add -g --allow-build=sharp --allow-build=@acme/prebuilt acme-cli',
          '# or',
          'npm install -g --allow-scripts=sharp --allow-scripts=@acme/prebuilt acme-cli',
          '# or',
          'yarn global add acme-cli'
        )
      )
    })

    it('adds allowBuild to a project install', async () => {
      const output = await generateMarkdown(
        section('install', 'config|packages=acme-images|managers="npm pnpm"|allowBuild=sharp')
      )

      expect(regionOf(output)).toBe(
        folded('npm install --allow-scripts=sharp acme-images', [
          ['pnpm', 'pnpm add --allow-build=sharp acme-images'],
        ])
      )
    })

    it('adds only the npm flags when managers lists npm but not pnpm', async () => {
      const output = await generateMarkdown(
        section(
          'install',
          'config|packages=acme-images|managers="npm yarn"|allowBuild="sharp @acme/prebuilt"|layout=single'
        )
      )

      expect(regionOf(output)).toBe(
        block(
          'npm install --allow-scripts=sharp --allow-scripts=@acme/prebuilt acme-images',
          '# or',
          'yarn add acme-images'
        )
      )
    })

    it.each([
      ['config|packages=left-pad'],
      ['config|packages=left-pad|layout=single'],
      [d3NoDom],
      [`${d3NoDom}|layout=single`],
    ])('renders %s with global=false as without the key', async spec => {
      const without = await generateMarkdown(section('install', spec))
      const withFalse = await generateMarkdown(section('install', `${spec}|global=false`))

      expect(regionOf(withFalse)).toBe(regionOf(without))
    })

    it('changes only the npm and pnpm commands', async () => {
      const spec = 'config|packages=acme-images|managers="npm pnpm yarn bun"|layout=single'

      const without = regionOf(await generateMarkdown(section('install', spec)))?.split('\n')
      const withFlag = regionOf(
        await generateMarkdown(section('install', `${spec}|allowBuild=sharp`))
      )?.split('\n')

      expect(withFlag?.length).toBe(without?.length)
      expect(withFlag?.filter((line, index) => line !== without?.[index])).toEqual([
        'npm install --allow-scripts=sharp acme-images',
        'pnpm add --allow-build=sharp acme-images',
      ])
    })

    it.each([
      ['"pnpm npm"', 'pnpm add -g --allow-build=sharp x'],
      ['"npm pnpm"', 'npm install -g --allow-scripts=sharp x'],
    ])('puts the flags on npm and pnpm wherever they sit in %s', async (managers, first) => {
      const output = await generateMarkdown(
        section('install', `config|packages=x|global=true|managers=${managers}|allowBuild=sharp`)
      )
      const lines = commandLines(regionOf(output))

      expect(lines[0]).toBe(first)
      expect(lines).toContain('npm install -g --allow-scripts=sharp x')
      expect(lines).toContain('pnpm add -g --allow-build=sharp x')
    })

    it('still fails for a private package', async () => {
      await expect(
        generateMarkdown(section('install', 'config|from=package.json|global=true'), {
          readLinkedFile: async () => '{ "name": "acme-cli", "private": true }',
        })
      ).rejects.toThrow('reads "package.json", which is private')
    })

    const sweep = ['npm', 'pnpm', 'yarn', 'bun'].flatMap(manager =>
      ['false', 'true'].flatMap(global =>
        ['', '|allowBuild=@acme/prebuilt', '|allowBuild="sharp @acme/prebuilt"'].flatMap(
          allowBuild =>
            ['fold', 'single'].map(layout => {
              const managers =
                allowBuild === '' || manager === 'npm' || manager === 'pnpm'
                  ? manager
                  : `"${manager} pnpm"`
              return `config|packages="@scope/x y@1.0.0"|managers=${managers}|global=${global}${allowBuild}|layout=${layout}`
            })
        )
      )
    )

    it.each(sweep)('prints only shell-safe command lines for %s', async spec => {
      const lines = commandLines(regionOf(await generateMarkdown(section('install', spec))))

      expect(lines.length).toBeGreaterThan(0)
      for (const line of lines) {
        expect(line).toMatch(SHELL_SAFE)
      }
    })

    const invalidName = (name: string) =>
      `has an invalid package "${name}" in \`allowBuild\`. Use names without a version, such as \`esbuild\` or \`@swc/core\`, separated by spaces.`
    const keys = 'Supported keys: from, packages, managers, layout, global, allowBuild.'

    it.each([
      ['config|packages=d3|global=yes', 'has an invalid `global` "yes". Use true or false.'],
      ['config|packages=d3|global=""', 'has an invalid `global` "". Use true or false.'],
      ['config|packages=d3|global=TRUE', 'has an invalid `global` "TRUE". Use true or false.'],
      ['config|packages=d3|global=1', 'has an invalid `global` "1". Use true or false.'],
      [
        'config|packages=d3|allowBuild=esbuild',
        'has `allowBuild` without `managers`. bun has no flag that allows a dependency\'s build script, so list the managers whose command works, for example `managers="npm pnpm"`.',
      ],
      ['config|packages=d3|global=true|allowBuild=esbuild', 'has `allowBuild` without `managers`.'],
      [
        'config|packages=d3|managers="yarn bun"|allowBuild=esbuild',
        'has `allowBuild`, which only npm and pnpm use, but `managers` lists neither. Add npm or pnpm, or remove `allowBuild`.',
      ],
      [
        'config|packages=d3|global=true|managers=bun|allowBuild=esbuild',
        'has `allowBuild`, which only npm and pnpm use, but `managers` lists neither.',
      ],
      [
        'config|packages=d3|managers=pnpm|allowBuild=""',
        'has an empty `allowBuild`. List package names or leave the key out.',
      ],
      [
        'config|packages=d3|managers=pnpm|allowBuild="esbuild esbuild"',
        'lists "esbuild" twice in `allowBuild`.',
      ],
      ['config|packages=d3|managers=pnpm|allowBuild=esbuild@0.25.0', invalidName('esbuild@0.25.0')],
      ['config|packages=d3|managers=pnpm|allowBuild=-g', invalidName('-g')],
      ['config|packages=d3|managers=pnpm|allowBuild=a,b', invalidName('a,b')],
      ['config|packages=d3|managers=pnpm|allowBuild=*', invalidName('*')],
      ['config|packages=d3|managers=pnpm|allowBuild=npm:x', invalidName('npm:x')],
      ['config|packages=d3|managers=pnpm|allowBuild=!x', invalidName('!x')],
      ['config|packages=d3|managers=pnpm|allowBuild=`x`', invalidName('`x`')],
      ['config|packages=d3|managers=pnpm|allowBuild="$(id)"', invalidName('$(id)')],
      ['config|packages=d3|managers=pnpm|allowBuild="x;y"', invalidName('x;y')],
      [
        'config|packages=d3|managers=pnpm|allowBuild=--dangerously-allow-all-builds',
        invalidName('--dangerously-allow-all-builds'),
      ],
      ['config|packages="-g d3"', 'has an invalid package "-g" in `packages`.'],
      [
        'config|packages="--allow-build=x d3"',
        'has an invalid package "--allow-build=x" in `packages`.',
      ],
      ['config|packages=d3|allowbuild=x', `has an unknown key "allowbuild". ${keys}`],
      ['config|packages=d3|allow-build=x', `has an unknown key "allow-build". ${keys}`],
      ['config|packages=d3|Global=true', `has an unknown key "Global". ${keys}`],
      ['config|packages=d3|managers=deno|allowBuild=""', 'has an unknown manager "deno"'],
    ])('rejects %s', async (spec, message) => {
      await expect(generateMarkdown(section('install', spec))).rejects.toThrow(
        `Promat action error: install section "main" ${message}`
      )
    })
  })

  describe('from a package.json', () => {
    const readFrom =
      (files: Readonly<Record<string, string>>) =>
      async (filePath: string): Promise<string | undefined> =>
        files[filePath]
    const bitf = { 'package.json': '{ "name": "bitf", "version": "1.2.3" }\n' }
    const react = { 'packages/react/package.json': '{ "name": "@acme/bitf-react" }' }
    const install = (spec: string, files: Readonly<Record<string, string>>) =>
      generateMarkdown(section('install', spec), { readLinkedFile: readFrom(files) })

    const bitfFold = [
      '```sh',
      'npm install bitf',
      '```',
      '',
      '<details>',
      '<summary>yarn, pnpm, bun</summary>',
      '',
      '```sh',
      'yarn add bitf',
      '```',
      '',
      '```sh',
      'pnpm add bitf',
      '```',
      '',
      '```sh',
      'bun add bitf',
      '```',
      '',
      '</details>',
    ].join('\n')
    const bitfSingle = [
      '```sh',
      'npm install bitf',
      '# or',
      'yarn add bitf',
      '# or',
      'pnpm add bitf',
      '# or',
      'bun add bitf',
      '```',
    ].join('\n')

    it.each([
      ['config|from=package.json|managers="npm yarn pnpm bun"', bitfFold],
      ['config|from=package.json|managers="npm yarn pnpm bun"|layout=fold', bitfFold],
      ['config|from=package.json|managers="npm yarn pnpm bun"|layout=single', bitfSingle],
    ])('prints the name the file holds for %s, the same on a second run', async (spec, region) => {
      const readLinkedFile = readFrom(bitf)

      const once = await generateMarkdown(section('install', spec), { readLinkedFile })

      expect(regionOf(once)).toBe(region)
      expect(await generateMarkdown(once, { readLinkedFile })).toBe(once)
    })

    it('keeps the single layout in a CRLF file', async () => {
      const readLinkedFile = readFrom(bitf)
      const input = section(
        'install',
        'config|from=package.json|managers="npm yarn pnpm bun"|layout=single'
      ).replaceAll('\n', '\r\n')

      const once = await generateMarkdown(input, { readLinkedFile })

      expect(once).toContain(bitfSingle.replaceAll('\n', '\r\n'))
      expect(once.replaceAll('\r\n', '')).not.toContain('\n')
      expect(await generateMarkdown(once, { readLinkedFile })).toBe(once)
    })

    it('puts the file name before `packages`, in both layouts', async () => {
      const spec = 'config|from=packages/react/package.json|packages="bitf react"'
      const command = '@acme/bitf-react bitf react'

      const fold = await install(spec, react)
      const single = await install(`${spec}|layout=single`, react)

      expect(regionOf(fold)).toBe(
        [
          '```sh',
          `npm install ${command}`,
          '```',
          '',
          '<details>',
          '<summary>pnpm, yarn, bun</summary>',
          '',
          '```sh',
          `pnpm add ${command}`,
          '```',
          '',
          '```sh',
          `yarn add ${command}`,
          '```',
          '',
          '```sh',
          `bun add ${command}`,
          '```',
          '',
          '</details>',
        ].join('\n')
      )
      expect(regionOf(single)).toBe(
        [
          '```sh',
          `npm install ${command}`,
          '# or',
          `pnpm add ${command}`,
          '# or',
          `yarn add ${command}`,
          '# or',
          `bun add ${command}`,
          '```',
        ].join('\n')
      )
    })

    it('renders one command the same in both layouts', async () => {
      const fold = await install('config|from=package.json|managers=pnpm', bitf)
      const single = await install('config|from=package.json|managers=pnpm|layout=single', bitf)

      expect(regionOf(fold)).toBe('```sh\npnpm add bitf\n```')
      expect(regionOf(single)).toBe(regionOf(fold))
    })

    it('passes `from` to the reader as written', async () => {
      const read: string[] = []
      const output = await generateMarkdown(
        section('install', 'config|from=/packages/react/package.json|managers=npm'),
        {
          readLinkedFile: async filePath => {
            read.push(filePath)
            return react['packages/react/package.json']
          },
        }
      )

      expect(read).toEqual(['/packages/react/package.json'])
      expect(regionOf(output)).toBe('```sh\nnpm install @acme/bitf-react\n```')
    })

    it('reads a file that starts with a byte order mark', async () => {
      const output = await install('config|from=package.json|managers=npm', {
        'package.json': '\uFEFF{"name":"bitf"}',
      })

      expect(regionOf(output)).toBe('```sh\nnpm install bitf\n```')
    })

    it('checks managers before it reads the file', async () => {
      await expect(install('config|from=package.json|managers=deno', {})).rejects.toThrow(
        'has an unknown manager "deno"'
      )
    })

    it('fails without a file reader', async () => {
      await expect(
        generateMarkdown(section('install', 'config|from=package.json'))
      ).rejects.toThrow(
        'Promat action error: install section "main" uses `from`, which needs a file reader. Pass `readLinkedFile` to `generateMarkdown`.'
      )
    })

    it.each([
      [{}, 'reads "package.json", which is not a file in the repository.'],
      [{ 'package.json': '{ "name": "bitf",' }, 'reads "package.json", which is not valid JSON.'],
      [{ 'package.json': '{}' }, 'reads "package.json", which has no `name`.'],
      [{ 'package.json': '{ "name": "" }' }, 'reads "package.json", which has no `name`.'],
      [{ 'package.json': '{ "name": 1 }' }, 'reads "package.json", which has no `name`.'],
      [{ 'package.json': '["bitf"]' }, 'reads "package.json", which has no `name`.'],
      [{ 'package.json': 'null' }, 'reads "package.json", which has no `name`.'],
      [
        { 'package.json': '{ "name": "My Pkg" }' },
        'reads "package.json", whose name "My Pkg" is not a package name Promat can print.',
      ],
      [
        { 'package.json': '{ "name": "a@1" }' },
        'reads "package.json", whose name "a@1" is not a package name Promat can print.',
      ],
      [
        { 'package.json': '{ "name": "bitf", "private": true }' },
        'reads "package.json", which is private, so "bitf" cannot be installed from a registry. List it in `packages` if it is published another way.',
      ],
    ])('rejects the file %j', async (files, message) => {
      await expect(install('config|from=package.json', files)).rejects.toThrow(
        `Promat action error: install section "main" ${message}`
      )
    })

    it('accepts a scoped name and a package that is not private', async () => {
      const output = await install('config|from=package.json|managers=npm', {
        'package.json': '{ "name": "@acme/core", "private": false }',
      })

      expect(regionOf(output)).toBe('```sh\nnpm install @acme/core\n```')
    })
  })
})

describe('hasCopyrightHolder', () => {
  const holder = 'Igor Klepacki, trading as Enfour Digital'

  it('finds the holder on a Copyright line', () => {
    expect(hasCopyrightHolder(`MIT License\n\nCopyright (c) 2024-2026 ${holder}\n`, holder)).toBe(
      true
    )
  })

  it('compares case-sensitively', () => {
    expect(hasCopyrightHolder(`Copyright (c) 2024 ${holder.toUpperCase()}`, holder)).toBe(false)
  })

  it('ignores the holder on lines that are not Copyright lines', () => {
    expect(
      hasCopyrightHolder(
        `Copyright (c) 2024 Igor Klepacki a.k.a "neg4n"\nMaintained by ${holder}`,
        holder
      )
    ).toBe(false)
  })

  it('ignores the Free Software Foundation notice of GPL texts', () => {
    expect(
      hasCopyrightHolder(
        'Copyright (C) 2007 Free Software Foundation, Inc. <https://fsf.org/>',
        'Free Software Foundation'
      )
    ).toBe(false)
  })

  it('reads CRLF text', () => {
    expect(hasCopyrightHolder(`MIT License\r\n\r\nCopyright (c) 2024 ${holder}\r\n`, holder)).toBe(
      true
    )
  })
})

describe('localLinkPath', () => {
  it.each([
    ['LICENSE', 'LICENSE'],
    ['./LICENSE.md#L3', './LICENSE.md'],
    ['../LICENSE', '../LICENSE'],
    ['LICENSE?plain=1', 'LICENSE'],
    ['https://x/y', undefined],
    ['#license', undefined],
    ['//cdn/x', undefined],
  ])('maps %s to %s', (href, expected) => {
    expect(localLinkPath(href)).toBe(expected)
  })
})

describe('bumpCopyrightYears', () => {
  it('extends a single year or a range to the current year', () => {
    expect(bumpCopyrightYears('Copyright (c) Igor Klepacki (neg4n) 2025', 2026)).toBe(
      'Copyright (c) Igor Klepacki (neg4n) 2025-2026'
    )
    expect(bumpCopyrightYears('Copyright (c) 2019, 2021-2024 Acme', 2026)).toBe(
      'Copyright (c) 2019, 2021-2026 Acme'
    )
    expect(bumpCopyrightYears('Copyright © 2023–2025 Acme', 2026)).toBe(
      'Copyright © 2023–2026 Acme'
    )
  })

  it('leaves current, yearless and license-text notices alone', () => {
    const text = [
      'MIT License',
      '',
      'Copyright (c) 2026 Acme',
      'Copyright (c) Acme',
      'Copyright (C) 2007 Free Software Foundation, Inc. <https://fsf.org/>',
      'The above copyright notice from 2020 shall be included',
    ].join('\r\n')

    expect(bumpCopyrightYears(text, 2026)).toBe(text)
  })

  it('keeps CRLF line endings', () => {
    expect(bumpCopyrightYears('MIT\r\nCopyright 2024 Acme\r\n', 2026)).toBe(
      'MIT\r\nCopyright 2024-2026 Acme\r\n'
    )
  })
})
