import { discoverRepos } from '@promat/sdk'
import { describe, expect, it } from 'vitest'
import { recorded, replayFetch, type Step } from './replay'

type OwnerPage = {
  data: {
    rateLimit: unknown
    repositoryOwner: {
      repositories: {
        pageInfo: { hasNextPage: boolean; endCursor: string | null }
        nodes: Array<{ nameWithOwner: string }>
      }
    }
  }
}
type SearchItem = { repository: { full_name: string; private: boolean } }
type SearchPage = { total_count: number; incomplete_results: boolean; items: SearchItem[] }

const owner = recorded('owner.json') as OwnerPage
const ownerNames = owner.data.repositoryOwner.repositories.nodes.map(node => node.nameWithOwner)
const ownerPage = (nodes: ReadonlyArray<string>, endCursor: string | null): Step => ({
  expect: 'graphql:PromatOwnerRepos',
  reply: {
    body: {
      data: {
        rateLimit: owner.data.rateLimit,
        repositoryOwner: {
          repositories: {
            pageInfo: { hasNextPage: endCursor !== null, endCursor },
            nodes: nodes.map(nameWithOwner => ({ nameWithOwner })),
          },
        },
      },
    },
  },
})

const search = recorded('search-code.json') as SearchPage
const searchReply = (page: SearchPage, remaining: string): Step['reply'] => ({
  body: page,
  headers: { 'x-ratelimit-remaining': remaining, 'x-ratelimit-reset': '1796931688' },
})

const caseless = (left: string, right: string) =>
  left.toLowerCase().localeCompare(right.toLowerCase())

describe('discoverRepos', () => {
  it("lists an owner's public repositories, page by page", async () => {
    const replay = replayFetch([
      ownerPage(ownerNames.slice(0, 30), 'cursor-1'),
      ownerPage(ownerNames.slice(30), null),
    ])

    const result = await discoverRepos([{ kind: 'owner', login: 'neg4n' }], {
      token: 't',
      fetch: replay.fetch,
    })

    expect(replay.requests.map(request => request.variables)).toEqual([
      { login: 'neg4n', cursor: null },
      { login: 'neg4n', cursor: 'cursor-1' },
    ])
    expect(result.repos).toHaveLength(35)
    expect(result.repos).toEqual([...ownerNames].sort(caseless))
    expect(result.sources).toEqual([
      { source: { kind: 'owner', login: 'neg4n' }, found: 35, outcome: { kind: 'complete' } },
    ])
    expect(replay.requests[0]?.query).toContain('privacy: PUBLIC')
  })

  it('reports an unknown owner as a partial source', async () => {
    const replay = replayFetch([
      {
        expect: 'graphql:PromatOwnerRepos',
        reply: {
          body: {
            data: { rateLimit: owner.data.rateLimit, repositoryOwner: null },
            errors: [{ type: 'NOT_FOUND', path: ['repositoryOwner'], message: 'not found' }],
          },
        },
      },
    ])

    const result = await discoverRepos([{ kind: 'owner', login: 'nobody-xyz' }], {
      token: 't',
      fetch: replay.fetch,
    })

    expect(result.repos).toEqual([])
    expect(result.sources[0]).toMatchObject({
      found: 0,
      outcome: { kind: 'partial', reason: 'error' },
    })
  })

  it('keeps public repository names from code search and merges sources without regard to case', async () => {
    const items = search.items.map((item, index) =>
      index === 0 ? { ...item, repository: { ...item.repository, private: true } } : item
    )
    const replay = replayFetch([
      ownerPage(['neg4n/promat', 'Neg4n/D3-No-Dom'], null),
      { expect: 'GET /search/code?q=', reply: searchReply({ ...search, items }, '7') },
    ])

    const result = await discoverRepos(
      [
        { kind: 'owner', login: 'neg4n' },
        { kind: 'code-search', signal: 'markers' },
      ],
      { token: 't', fetch: replay.fetch }
    )

    const searchUrl = new URL(`https://api.github.com${replay.requests[1]?.route.slice(4)}`)
    expect(searchUrl.searchParams.get('q')).toBe('"promat:spec" extension:md')
    expect(result.repos).toEqual([
      'Neg4n/D3-No-Dom',
      'neg4n/good-typescript-library-template',
      'neg4n/promat',
    ])
    expect(result.sources.map(source => [source.found, source.outcome.kind])).toEqual([
      [2, 'complete'],
      [2, 'complete'],
    ])
  })

  it('stops code search when its budget is spent and keeps what it found', async () => {
    const full = { ...search, total_count: 250, items: Array(100).fill(search.items[1]) }
    const replay = replayFetch([
      {
        expect: 'GET /search/code?q=%22neg4n%2Fpromat%22+path%3A.github%2Fworkflows',
        reply: searchReply(full, '0'),
      },
    ])

    const result = await discoverRepos([{ kind: 'code-search', signal: 'workflow' }], {
      token: 't',
      fetch: replay.fetch,
    })

    expect(replay.requests).toHaveLength(1)
    expect(result.repos).toEqual(['neg4n/d3-no-dom'])
    expect(result.sources[0]?.outcome).toMatchObject({
      kind: 'partial',
      reason: 'rate-limited',
      retryAt: '2026-12-10T19:41:28.000Z',
    })
  })

  it('reports a refused code search request as rate-limited, without waiting', async () => {
    const replay = replayFetch([
      {
        expect: 'GET /search/code',
        reply: {
          status: 403,
          body: { message: 'API rate limit exceeded' },
          headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1796931688' },
        },
      },
    ])

    const result = await discoverRepos([{ kind: 'code-search', signal: 'markers' }], {
      token: 't',
      fetch: replay.fetch,
    })

    expect(result).toEqual({
      repos: [],
      sources: [
        {
          source: { kind: 'code-search', signal: 'markers' },
          found: 0,
          outcome: {
            kind: 'partial',
            reason: 'rate-limited',
            retryAt: '2026-12-10T19:41:28.000Z',
            message: expect.any(String),
          },
        },
      ],
    })
  })
})
