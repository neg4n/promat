import { readFileSync } from 'node:fs'
import { aggregateStats, parseReadmeUsage, type RepoReport } from '@promat/sdk'
import { describe, expect, it } from 'vitest'

const fixture = (name: string): string =>
  readFileSync(new URL(`./fixtures/readmes/${name}`, import.meta.url), 'utf8')

const report = (overrides: Partial<RepoReport>): RepoReport => ({
  id: 'R_1',
  name: 'acme/widget',
  stars: 0,
  isArchived: false,
  head: 'abc',
  adoption: 'active',
  references: [],
  files: [],
  warnings: [],
  ...overrides,
})

const zero = { uses: 0, repos: 0 }

const PROMAT = report({
  id: 'R_kgDOQvY00g',
  name: 'neg4n/promat',
  references: [
    {
      workflow: '.github/workflows/readme.yml',
      via: 'reusable-workflow',
      ref: null,
      version: null,
    },
  ],
  files: [
    { path: 'README.md', sections: parseReadmeUsage(fixture('promat-root.md')) },
    {
      path: 'packages/promat-action/README.md',
      sections: parseReadmeUsage(fixture('promat-action.md')),
    },
  ],
})

describe('aggregateStats', () => {
  it("counts Promat's own repository", () => {
    expect(aggregateStats([PROMAT])).toEqual({
      repos: { inspected: 1, adopters: 1 },
      adoption: {
        active: { uses: 1, repos: 1 },
        'workflow-only': zero,
        'markers-only': zero,
        none: zero,
      },
      files: 2,
      versions: { local: { uses: 1, repos: 1 } },
      via: { 'reusable-workflow': { uses: 1, repos: 1 }, action: zero },
      sections: {
        badges: { uses: 1, repos: 1 },
        contributors: { uses: 1, repos: 1 },
        install: zero,
        license: { uses: 1, repos: 1 },
        'related-projects': zero,
        script: { uses: 3, repos: 1 },
      },
      badges: {
        static: { uses: 2, repos: 1 },
        'github-license': { uses: 1, repos: 1 },
        'npm-downloads': zero,
        'tech-stack': zero,
        'maintenance-complete': zero,
        coverage: zero,
        other: zero,
      },
      badgeStyles: {
        flat: zero,
        'flat-square': { uses: 3, repos: 1 },
        plastic: zero,
        'for-the-badge': zero,
        social: zero,
        other: zero,
      },
      licenses: { MIT: { uses: 1, repos: 1 } },
      installManagers: { npm: zero, pnpm: zero, yarn: zero, bun: zero, other: zero },
    })
  })

  it('separates uses from repositories, and versions from local and untagged pins', () => {
    const install = (id: string, managers?: string) => ({
      type: 'install' as const,
      id,
      dynamic: false,
      specErrors: 0,
      entries: [
        {
          kind: 'config',
          params: managers === undefined ? { packages: 'x' } : { packages: 'x', managers },
        },
      ],
    })
    const widget = report({
      name: 'acme/widget',
      references: [
        { workflow: 'a.yml', via: 'reusable-workflow', ref: 'sha1', version: 'v0.3.2' },
        { workflow: 'b.yml', via: 'action', ref: 'main', version: null },
      ],
      files: [
        { path: 'README.md', sections: [install('a'), install('b', 'pnpm npm deno')] },
        { path: 'docs/README.md', sections: [install('c', 'pnpm')] },
      ],
    })
    const gadget = report({
      id: 'R_2',
      name: 'acme/gadget',
      adoption: 'workflow-only',
      references: [{ workflow: 'a.yml', via: 'action', ref: 'sha1', version: 'v0.3.2' }],
    })
    const plain = report({ id: 'R_3', name: 'acme/plain', adoption: 'none' })

    const stats = aggregateStats([widget, gadget, plain])

    expect(stats.repos).toEqual({ inspected: 3, adopters: 2 })
    expect(stats.adoption).toEqual({
      active: { uses: 1, repos: 1 },
      'workflow-only': { uses: 1, repos: 1 },
      'markers-only': zero,
      none: { uses: 1, repos: 1 },
    })
    expect(stats.files).toBe(2)
    expect(stats.versions).toEqual({
      untagged: { uses: 1, repos: 1 },
      'v0.3.2': { uses: 2, repos: 2 },
    })
    expect(stats.via).toEqual({
      'reusable-workflow': { uses: 1, repos: 1 },
      action: { uses: 2, repos: 2 },
    })
    expect(stats.sections['install']).toEqual({ uses: 3, repos: 1 })
    expect(stats.installManagers).toEqual({
      npm: { uses: 2, repos: 1 },
      pnpm: { uses: 3, repos: 1 },
      yarn: { uses: 1, repos: 1 },
      bun: { uses: 1, repos: 1 },
      other: { uses: 1, repos: 1 },
    })
  })

  it('counts the global default managers for a global install section that lists none', () => {
    const install = (id: string, params: Readonly<Record<string, string>>) => ({
      type: 'install' as const,
      id,
      dynamic: false,
      specErrors: 0,
      entries: [{ kind: 'config', params: { packages: 'x', ...params } }],
    })
    const count = (params: Readonly<Record<string, string>>) =>
      aggregateStats([report({ files: [{ path: 'README.md', sections: [install('a', params)] }] })])
        .installManagers
    const once = { uses: 1, repos: 1 }

    expect(count({ global: 'true' })).toEqual({
      npm: once,
      pnpm: once,
      yarn: zero,
      bun: once,
      other: zero,
    })
    expect(count({ global: 'true', managers: 'yarn npm' })).toEqual({
      npm: once,
      pnpm: zero,
      yarn: once,
      bun: zero,
      other: zero,
    })
    expect(count({ global: 'false' })).toEqual({
      npm: once,
      pnpm: once,
      yarn: once,
      bun: once,
      other: zero,
    })
  })

  it('counts a maintenance-complete card as a badge type and in no style row', () => {
    const markdown = [
      '<!-- promat:spec:badges top',
      'config|style=social',
      'maintenance-complete|href=#m',
      'static|label=a',
      '-->',
      '<!-- promat:begin:badges top -->',
      '<!-- promat:end:badges top -->',
    ].join('\n')
    const stats = aggregateStats([
      report({ files: [{ path: 'README.md', sections: parseReadmeUsage(markdown) }] }),
    ])

    expect(stats.badges['maintenance-complete']).toEqual({ uses: 1, repos: 1 })
    expect(stats.badges['static']).toEqual({ uses: 1, repos: 1 })
    expect(stats.badgeStyles).toEqual({
      flat: zero,
      'flat-square': zero,
      plastic: zero,
      'for-the-badge': zero,
      social: { uses: 1, repos: 1 },
      other: zero,
    })
  })

  it('gives zero rows for an empty list and output that survives JSON', () => {
    const stats = aggregateStats([])

    expect(stats.repos).toEqual({ inspected: 0, adopters: 0 })
    expect(stats.sections['badges']).toEqual(zero)
    expect(stats.versions).toEqual({})
    expect(JSON.parse(JSON.stringify(aggregateStats([PROMAT])))).toEqual(aggregateStats([PROMAT]))
  })
})
