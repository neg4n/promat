import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildRepoReport, type RepoSnapshot } from '../src/report'

const fixture = (name: string): string =>
  readFileSync(new URL(`./fixtures/readmes/${name}`, import.meta.url), 'utf8')

const V032_COMMIT = '8b3bc074a74b80dcf518b0844407c58ed5cab109'
const TAGS = [{ name: 'v0.3.2', commit: V032_COMMIT }]

const PIN_WORKFLOW = {
  path: '.github/workflows/readme.yml',
  text: `    uses: neg4n/promat/.github/workflows/promat.yml@${V032_COMMIT} # v0.3.2\n`,
}
const LICENSE_README = [
  '<!-- promat:spec:license legal',
  'config|license=MIT|holder=A',
  '-->',
  '<!-- promat:begin:license legal -->',
  '<!-- promat:end:license legal -->',
].join('\n')

const snapshot = (overrides: Partial<RepoSnapshot>): RepoSnapshot => ({
  id: 'R_1',
  name: 'acme/widget',
  stars: 3,
  isArchived: false,
  head: 'abc',
  workflows: [],
  files: [],
  warnings: [],
  ...overrides,
})

describe('buildRepoReport', () => {
  it('classifies by Promat workflow references and live sections', () => {
    const readme = { path: 'README.md', text: LICENSE_README, truncated: false }
    const plain = { path: 'README.md', text: '# Widget\n', truncated: false }

    expect(
      buildRepoReport(snapshot({ workflows: [PIN_WORKFLOW], files: [readme] }), TAGS).adoption
    ).toBe('active')
    expect(
      buildRepoReport(snapshot({ workflows: [PIN_WORKFLOW], files: [plain] }), TAGS).adoption
    ).toBe('workflow-only')
    expect(buildRepoReport(snapshot({ files: [readme] }), TAGS).adoption).toBe('markers-only')
    expect(buildRepoReport(snapshot({ files: [plain] }), TAGS).adoption).toBe('none')
  })

  it('resolves pins to Promat versions and keeps only files with sections, root README first', () => {
    const report = buildRepoReport(
      snapshot({
        workflows: [PIN_WORKFLOW, { path: '.github/workflows/ci.yml', text: 'on: push\n' }],
        files: [
          { path: 'packages/b/README.md', text: LICENSE_README, truncated: false },
          { path: 'docs/README.md', text: '# Docs\n', truncated: false },
          { path: 'README.md', text: LICENSE_README, truncated: false },
        ],
      }),
      TAGS
    )

    expect(report.references).toEqual([
      {
        workflow: '.github/workflows/readme.yml',
        via: 'reusable-workflow',
        ref: V032_COMMIT,
        version: 'v0.3.2',
      },
    ])
    expect(report.files.map(file => file.path)).toEqual(['README.md', 'packages/b/README.md'])
  })

  it('reads a truncated README as far as it goes and says so', () => {
    const report = buildRepoReport(
      snapshot({ files: [{ path: 'README.md', text: LICENSE_README, truncated: true }] }),
      TAGS
    )

    expect(report.adoption).toBe('markers-only')
    expect(report.warnings).toEqual([{ kind: 'file-truncated', detail: 'README.md' }])
  })

  it("reports Promat's own repository as an active user of its local workflow", () => {
    const report = buildRepoReport(
      snapshot({
        name: 'neg4n/promat',
        workflows: [
          {
            path: '.github/workflows/readme.yml',
            text: '    uses: ./.github/workflows/promat.yml\n',
          },
        ],
        files: [
          { path: 'README.md', text: fixture('promat-root.md'), truncated: false },
          {
            path: 'packages/promat-action/README.md',
            text: fixture('promat-action.md'),
            truncated: false,
          },
        ],
      }),
      []
    )

    expect(report.adoption).toBe('active')
    expect(report.references).toEqual([
      {
        workflow: '.github/workflows/readme.yml',
        via: 'reusable-workflow',
        ref: null,
        version: null,
      },
    ])
    expect(
      report.files.map(file => [file.path, file.sections.map(({ type, id }) => `${type}:${id}`)])
    ).toEqual([
      [
        'README.md',
        ['badges:top', 'script:setup-workflow', 'contributors:people', 'license:legal'],
      ],
      ['packages/promat-action/README.md', ['script:reusable-workflow', 'script:direct-usage']],
    ])
  })
})
