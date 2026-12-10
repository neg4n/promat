import { aggregateStats, inspectRepos } from '@promat/sdk'
import { describe, expect, it } from 'vitest'
import { recorded, recordedText, replayFetch, type Step } from './replay'

const PROMAT_HEAD = '0b9a8038286f6d6731c0d775c2710472a40fddba'
const V032_COMMIT = '8b3bc074a74b80dcf518b0844407c58ed5cab109'
const NAMES = ['neg4n/promat', 'neg4n/neg4n-github-badges', 'neg4n/nobsprompt']
const RATE_LIMIT = { cost: 1, remaining: 4961, resetAt: '2026-12-10T19:48:37Z' }

type Node = Record<string, unknown>
/** The recorded repository nodes: neg4n/promat, neg4n/neg4n-github-badges, neg4n/nobsprompt. */
const { data: recordedNodes } = recorded('inspect.json') as { data: Record<string, Node> }
const node = (alias: string): Node => {
  const found = recordedNodes[alias]
  if (found === undefined) throw new Error(`no recorded ${alias}`)
  return found
}

const graphql = (operation: string, data: Record<string, unknown>, errors?: unknown): Step => ({
  expect: `graphql:${operation}`,
  reply: { body: errors === undefined ? { data } : { data, errors } },
})
const promatTreeAndFiles: ReadonlyArray<Step> = [
  {
    expect: `GET /repos/neg4n/promat/git/trees/${PROMAT_HEAD}?recursive=1`,
    reply: { body: recorded('tree.json') },
  },
  { expect: 'graphql:PromatFiles', reply: { body: recorded('files.json') } },
]
const access = (steps: ReadonlyArray<Step>) => {
  const replay = replayFetch(steps)
  return { replay, access: { token: 'test-token', fetch: replay.fetch } }
}

describe('inspectRepos', () => {
  it('reads repositories in one batch, then the README files of the adopters', async () => {
    const { replay, access: github } = access([
      { expect: 'graphql:PromatInspect', reply: { body: recorded('inspect.json') } },
      ...promatTreeAndFiles,
    ])

    const result = await inspectRepos(NAMES, github)

    expect(result.failures).toEqual([])
    expect(result.rateLimit).toEqual({ remaining: 4999, resetAt: '2026-12-10T20:50:06Z' })
    expect(result.reports.map(report => [report.name, report.adoption])).toEqual([
      ['neg4n/neg4n-github-badges', 'none'],
      ['neg4n/nobsprompt', 'none'],
      ['neg4n/promat', 'active'],
    ])
    const promat = result.reports[2]
    expect(promat).toMatchObject({
      id: 'R_kgDOQvY00g',
      head: PROMAT_HEAD,
      references: [
        {
          workflow: '.github/workflows/readme.yml',
          via: 'reusable-workflow',
          ref: null,
          version: null,
        },
      ],
      warnings: [],
    })
    expect(promat?.files.map(file => file.path)).toEqual([
      'README.md',
      'packages/promat-action/README.md',
    ])

    const stats = aggregateStats(result.reports)
    expect(stats.repos).toEqual({ inspected: 3, adopters: 1 })
    expect(stats.sections).toMatchObject({
      badges: { uses: 1, repos: 1 },
      contributors: { uses: 1, repos: 1 },
      license: { uses: 1, repos: 1 },
      script: { uses: 3, repos: 1 },
    })

    // Names travel as variables, never inside the document; files are read at the commit the repo pass saw.
    const [repoPass, , filePass] = replay.requests
    expect(repoPass?.variables).toEqual({
      o0: 'neg4n',
      n0: 'promat',
      o1: 'neg4n',
      n1: 'neg4n-github-badges',
      o2: 'neg4n',
      n2: 'nobsprompt',
    })
    expect(repoPass?.query).not.toContain('nobsprompt')
    expect(filePass?.variables).toEqual({
      o0: 'neg4n',
      n0: 'promat',
      e0: `${PROMAT_HEAD}:packages/promat-action/README.md`,
    })
    for (const request of replay.requests) {
      expect(request.headers.get('authorization')).toBe('Bearer test-token')
      expect(request.headers.get('user-agent')).toBe('promat-sdk')
    }
    expect(replay.pending()).toBe(0)
  })

  it('reports a missing repository and keeps the rest of the batch, following renames', async () => {
    const { access: github } = access([
      { expect: 'graphql:PromatInspect', reply: { body: recorded('inspect-not-found.json') } },
      ...promatTreeAndFiles,
    ])

    const result = await inspectRepos(
      ['neg4n/promat', 'facebook/react', 'neg4n/does-not-exist-xyz'],
      github
    )

    expect(result.failures).toEqual([
      {
        repo: 'neg4n/does-not-exist-xyz',
        reason: 'not-found',
        message: "Could not resolve to a Repository with the name 'neg4n/does-not-exist-xyz'.",
      },
    ])
    expect(result.reports.map(report => report.name)).toEqual(['neg4n/promat', 'react/react'])
  })

  it('refuses invalid names, reads a name once without regard to case, and never reports a private repository', async () => {
    const { replay, access: github } = access([
      graphql('PromatInspect', {
        rateLimit: RATE_LIMIT,
        r0: node('r1'),
        r1: { ...node('r2'), isPrivate: true },
      }),
    ])

    const result = await inspectRepos(
      ['neg4n/neg4n-github-badges', 'NEG4N/neg4n-github-badges', 'not a name', 'neg4n/nobsprompt'],
      github
    )

    expect(replay.requests[0]?.variables).toEqual({
      o0: 'neg4n',
      n0: 'neg4n-github-badges',
      o1: 'neg4n',
      n1: 'nobsprompt',
    })
    expect(result.reports.map(report => report.name)).toEqual(['neg4n/neg4n-github-badges'])
    expect(result.failures.map(({ repo, reason }) => ({ repo, reason }))).toEqual([
      { repo: 'not a name', reason: 'invalid-name' },
      { repo: 'neg4n/nobsprompt', reason: 'private' },
    ])
  })

  it('halves a batch the gateway rejects, down to single repositories', async () => {
    const gateway: Step = {
      expect: 'graphql:PromatInspect',
      reply: { status: 502, body: recordedText('gateway-502.html') },
    }
    const { replay, access: github } = access([
      gateway,
      graphql('PromatInspect', { rateLimit: RATE_LIMIT, r0: node('r1') }),
      gateway,
    ])

    const result = await inspectRepos(['neg4n/neg4n-github-badges', 'neg4n/nobsprompt'], github)

    expect(replay.requests.map(request => Object.keys(request.variables).length / 2)).toEqual([
      2, 1, 1,
    ])
    expect(result.reports.map(report => report.name)).toEqual(['neg4n/neg4n-github-badges'])
    expect(result.failures.map(({ repo, reason }) => ({ repo, reason }))).toEqual([
      { repo: 'neg4n/nobsprompt', reason: 'overloaded' },
    ])
  })

  it('stops when GitHub rate-limits a request and reports every unread repository', async () => {
    const names = Array.from({ length: 21 }, (_, index) => `acme/repo-${index}`)
    const { replay, access: github } = access([
      {
        expect: 'graphql:PromatInspect',
        reply: {
          status: 403,
          body: { message: 'API rate limit exceeded' },
          headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1796935074' },
        },
      },
    ])

    const result = await inspectRepos(names, github)

    expect(replay.requests).toHaveLength(1)
    expect(result.reports).toEqual([])
    expect(result.failures).toHaveLength(21)
    expect(new Set(result.failures.map(failure => failure.reason))).toEqual(
      new Set(['rate-limited'])
    )
    expect(result.rateLimit).toEqual({ remaining: 0, resetAt: '2026-12-10T20:37:54.000Z' })
  })

  it('stops before the next batch when the budget reaches zero', async () => {
    const names = Array.from({ length: 21 }, (_, index) => `acme/repo-${index}`)
    const nulls = Object.fromEntries(names.slice(0, 20).map((_, index) => [`r${index}`, null]))
    const errors = names.slice(0, 20).map((name, index) => ({
      type: 'NOT_FOUND',
      path: [`r${index}`],
      message: `Could not resolve to a Repository with the name '${name}'.`,
    }))
    const resetAt = '2026-12-10T20:00:00Z'
    const { replay, access: github } = access([
      graphql('PromatInspect', { rateLimit: { cost: 1, remaining: 0, resetAt }, ...nulls }, errors),
    ])

    const result = await inspectRepos(names, github)

    expect(replay.requests).toHaveLength(1)
    expect(result.failures.filter(failure => failure.reason === 'not-found')).toHaveLength(20)
    expect(result.failures.filter(failure => failure.reason === 'rate-limited')).toEqual([
      expect.objectContaining({ repo: 'acme/repo-20' }),
    ])
    expect(result.rateLimit).toEqual({ remaining: 0, resetAt })
  })

  it("resolves a pinned commit to a Promat version, reading Promat's tags once", async () => {
    const pinned = (alias: string) => ({
      ...node(alias),
      workflows: {
        entries: [
          {
            name: 'readme.yml',
            type: 'blob',
            object: {
              text: `jobs:\n  readme:\n    uses: neg4n/promat/.github/workflows/promat.yml@${V032_COMMIT} # v0.3.2\n`,
              byteSize: 90,
              isTruncated: false,
              isBinary: false,
            },
          },
        ],
      },
    })
    const emptyTree = { body: { sha: 'x', tree: [], truncated: false } }
    const { replay, access: github } = access([
      graphql('PromatInspect', { rateLimit: RATE_LIMIT, r0: pinned('r1'), r1: pinned('r2') }),
      { expect: 'graphql:PromatTags', reply: { body: recorded('tags.json') } },
      { expect: 'GET /repos/neg4n/neg4n-github-badges/git/trees/', reply: emptyTree },
      { expect: 'GET /repos/neg4n/nobsprompt/git/trees/', reply: emptyTree },
    ])

    const result = await inspectRepos(['neg4n/neg4n-github-badges', 'neg4n/nobsprompt'], github)

    expect(replay.pending()).toBe(0)
    expect(result.reports.map(report => [report.adoption, report.references[0]?.version])).toEqual([
      ['workflow-only', 'v0.3.2'],
      ['workflow-only', 'v0.3.2'],
    ])
  })

  it('reads at most 50 nested README files, skipping node_modules, and says what it skipped', async () => {
    const readmes = Array.from({ length: 52 }, (_, index) => ({
      path: `packages/p${String(index).padStart(2, '0')}/README.md`,
      type: 'blob',
    }))
    const tree = [
      { path: 'README.md', type: 'blob' },
      { path: 'node_modules/x/README.md', type: 'blob' },
      { path: 'docs/readme.md', type: 'blob' },
      { path: 'docs/README.md', type: 'tree' },
      ...readmes,
    ]
    const noFiles = (count: number) =>
      graphql('PromatFiles', {
        rateLimit: RATE_LIMIT,
        ...Object.fromEntries(Array.from({ length: count }, (_, i) => [`f${i}`, { object: null }])),
      })
    const { replay, access: github } = access([
      graphql('PromatInspect', { rateLimit: RATE_LIMIT, r0: node('r0') }),
      {
        expect: 'GET /repos/neg4n/promat/git/trees/',
        reply: { body: { sha: PROMAT_HEAD, tree, truncated: true } },
      },
      noFiles(20),
      noFiles(20),
      noFiles(10),
    ])

    const result = await inspectRepos(['neg4n/promat'], github)

    const filePaths = replay.requests.slice(2).flatMap(request =>
      Object.entries(request.variables)
        .filter(([key]) => key.startsWith('e'))
        .map(([, value]) => String(value).slice(PROMAT_HEAD.length + 1))
    )
    expect(filePaths).toEqual(readmes.slice(0, 50).map(entry => entry.path))
    expect(result.reports[0]?.warnings.map(warning => warning.kind)).toEqual([
      'tree-truncated',
      'files-capped',
    ])
  })

  it('rejects an empty or refused token', async () => {
    await expect(inspectRepos(NAMES, { token: '' })).rejects.toThrow(/token/)

    const { access: github } = access([
      {
        expect: 'graphql:PromatInspect',
        reply: { status: 401, body: { message: 'Bad credentials' } },
      },
    ])
    await expect(inspectRepos(NAMES, github)).rejects.toThrow(/401/)
  })
})
