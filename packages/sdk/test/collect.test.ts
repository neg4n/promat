import { collectPromatUsage } from '@promat/sdk'
import { describe, expect, it } from 'vitest'
import { recorded, replayFetch } from './replay'

const PROMAT_HEAD = '0b9a8038286f6d6731c0d775c2710472a40fddba'

describe('collectPromatUsage', () => {
  it('discovers, inspects and counts in one call', async () => {
    const replay = replayFetch([
      {
        expect: 'graphql:PromatOwnerRepos',
        reply: {
          body: {
            data: {
              rateLimit: { cost: 1, remaining: 4968, resetAt: '2026-12-10T19:48:37Z' },
              repositoryOwner: {
                repositories: {
                  pageInfo: { hasNextPage: false, endCursor: null },
                  nodes: [
                    { nameWithOwner: 'neg4n/promat' },
                    { nameWithOwner: 'neg4n/neg4n-github-badges' },
                    { nameWithOwner: 'neg4n/nobsprompt' },
                  ],
                },
              },
            },
          },
        },
      },
      { expect: 'graphql:PromatInspect', reply: { body: recorded('inspect.json') } },
      {
        expect: `GET /repos/neg4n/promat/git/trees/${PROMAT_HEAD}?recursive=1`,
        reply: { body: recorded('tree.json') },
      },
      { expect: 'graphql:PromatFiles', reply: { body: recorded('files.json') } },
    ])

    const usage = await collectPromatUsage({
      token: 't',
      fetch: replay.fetch,
      sources: [{ kind: 'owner', login: 'neg4n' }],
    })

    expect(usage.discovery.repos).toHaveLength(3)
    expect(usage.failures).toEqual([])
    expect(usage.reports.map(report => report.adoption)).toEqual(['none', 'none', 'active'])
    expect(usage.stats.repos).toEqual({ inspected: 3, adopters: 1 })
    expect(usage.stats.badges['static']).toEqual({ uses: 2, repos: 1 })
    expect(usage.rateLimit).toEqual({ remaining: 4999, resetAt: '2026-12-10T20:50:06Z' })
  })
})
