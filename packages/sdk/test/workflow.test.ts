import { describe, expect, it } from 'vitest'
import { findPromatReferences, resolveVersion } from '../src/workflow'

const V032_COMMIT = '8b3bc074a74b80dcf518b0844407c58ed5cab109'
const TAGS = [
  { name: 'v0.3.2', commit: V032_COMMIT },
  { name: 'v0.3.1', commit: '7f274f976c0836f9fb7a84093b175bcf5dac3404' },
]

describe('findPromatReferences', () => {
  it('finds the reusable workflow and the action, pinned by SHA, tag or branch', () => {
    const text = [
      'jobs:',
      '  readme:',
      `    uses: neg4n/promat/.github/workflows/promat.yml@${V032_COMMIT} # v0.3.2`,
      '  direct:',
      '    runs-on: ubuntu-latest',
      '    steps:',
      '      - uses: actions/checkout@v6',
      '      - uses: "Neg4n/Promat@v0.3.1"',
      "      - uses: 'neg4n/promat@main'",
    ].join('\n')

    expect(
      findPromatReferences([{ path: '.github/workflows/readme.yml', text }], 'acme/widget')
    ).toEqual([
      { workflow: '.github/workflows/readme.yml', via: 'reusable-workflow', ref: V032_COMMIT },
      { workflow: '.github/workflows/readme.yml', via: 'action', ref: 'v0.3.1' },
      { workflow: '.github/workflows/readme.yml', via: 'action', ref: 'main' },
    ])
  })

  it('ignores comments, other repositories and lines that only mention Promat', () => {
    const text = [
      '# uses: neg4n/promat@v0.3.2',
      '    # - uses: neg4n/promat@v0.3.2',
      '      - uses: neg4n/promat-other@v1',
      '      - run: echo "uses: neg4n/promat@v0.3.2"',
      '        with:',
      '          note: neg4n/promat@v0.3.2',
    ].join('\n')

    expect(findPromatReferences([{ path: 'a.yml', text }], 'acme/widget')).toEqual([])
  })

  it("counts the local reusable workflow only inside Promat's own repository", () => {
    const workflows = [
      { path: '.github/workflows/readme.yml', text: '    uses: ./.github/workflows/promat.yml\n' },
    ]

    expect(findPromatReferences(workflows, 'neg4n/promat')).toEqual([
      { workflow: '.github/workflows/readme.yml', via: 'reusable-workflow', ref: null },
    ])
    expect(findPromatReferences(workflows, 'acme/widget')).toEqual([])
  })
})

describe('resolveVersion', () => {
  it('names the tag a ref is, or the tag whose commit a ref is', () => {
    expect(resolveVersion('v0.3.1', TAGS)).toBe('v0.3.1')
    expect(resolveVersion(V032_COMMIT, TAGS)).toBe('v0.3.2')
    expect(resolveVersion(V032_COMMIT.toUpperCase(), TAGS)).toBe('v0.3.2')
  })

  it('gives null for a branch, an untagged commit or a local reference', () => {
    expect(resolveVersion('main', TAGS)).toBeNull()
    expect(resolveVersion('0b9a8038286f6d6731c0d775c2710472a40fddba', TAGS)).toBeNull()
    expect(resolveVersion(null, TAGS)).toBeNull()
  })
})
