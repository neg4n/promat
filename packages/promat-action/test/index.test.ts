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
  renderInstallMarkdown,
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
    expect(output.match(/<picture>/g)).toHaveLength(3)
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
    const rendered = renderInstallMarkdown({
      sectionType: 'install',
      sectionId: 'main',
      specText: d3NoDom,
      dynamic: false,
      entries: parsed.entries,
      errors: parsed.errors,
    })

    const output = await generateMarkdown(section('install', d3NoDom))

    expect(regionOf(output)).toBe(rendered)
  })

  it.each([
    ['config|managers=npm', 'needs `packages`, for example `packages="react react-dom"`.'],
    ['config|packages=""', 'needs `packages`'],
    ['badge|packages=d3', 'needs `packages`'],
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
      'has an unknown key "dev". Supported keys: packages, managers.',
    ],
  ])('rejects %s', async (spec, message) => {
    await expect(generateMarkdown(section('install', spec))).rejects.toThrow(message)
  })

  it('names the section in the error', async () => {
    await expect(
      generateMarkdown(section('install', 'config|packages=d3|dev=true'))
    ).rejects.toThrow(
      'Promat action error: install section "main" has an unknown key "dev". Supported keys: packages, managers.'
    )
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
