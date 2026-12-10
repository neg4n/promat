import type {
  DiscoverResult,
  DiscoverySource,
  GitHubAccess,
  RepoName,
  SourceOutcome,
} from '../types'
import { createClient, type GitHubClient, type GraphQLResult, type Outcome } from './client'
import { byNameCaseless, toRepoName } from './names'
import { type CodeSearchBody, OWNER_REPOS_QUERY, type OwnerReposData } from './queries'

type Found = Readonly<{ names: ReadonlyArray<RepoName>; outcome: SourceOutcome }>

const SEARCH_QUERIES = {
  workflow: '"neg4n/promat" path:.github/workflows',
  markers: '"promat:spec" extension:md',
} as const
const SEARCH_PAGE_SIZE = 100
/** GitHub serves at most 1000 code search results. */
const SEARCH_MAX_PAGES = 10

const partial = (
  reason: Extract<SourceOutcome, { kind: 'partial' }>['reason'],
  message: string,
  retryAt: string | null = null
): SourceOutcome => ({ kind: 'partial', reason, retryAt, message })

const fromFailure = (outcome: Exclude<Outcome<unknown>, { kind: 'ok' }>): SourceOutcome =>
  outcome.kind === 'rate-limited'
    ? partial('rate-limited', outcome.message, outcome.retryAt)
    : partial('error', outcome.message)

const ownerPage = (
  client: GitHubClient,
  login: string,
  cursor: string | null
): Promise<Outcome<GraphQLResult<OwnerReposData>>> =>
  client.graphql<OwnerReposData>(OWNER_REPOS_QUERY, { login, cursor })

const listOwner = async (client: GitHubClient, login: string): Promise<Found> => {
  const names: RepoName[] = []
  let cursor: string | null = null
  for (;;) {
    const outcome = await ownerPage(client, login, cursor)
    if (outcome.kind !== 'ok') {
      return { names, outcome: fromFailure(outcome) }
    }
    const { data, errors } = outcome.value
    if (data.repositoryOwner === null) {
      const message = errors[0]?.message ?? `no user or organization named ${login}`
      return { names, outcome: partial('error', message) }
    }
    const { pageInfo, nodes } = data.repositoryOwner.repositories
    names.push(...nodes.map(node => toRepoName(node.nameWithOwner)))
    if (!pageInfo.hasNextPage) {
      return { names, outcome: { kind: 'complete' } }
    }
    if (data.rateLimit.remaining === 0) {
      return {
        names,
        outcome: partial('rate-limited', 'GraphQL budget spent', data.rateLimit.resetAt),
      }
    }
    cursor = pageInfo.endCursor
  }
}

/** Never waits: a spent budget (10 requests a minute) ends the source with `retryAt`. */
const searchCode = async (
  client: GitHubClient,
  signal: keyof typeof SEARCH_QUERIES
): Promise<Found> => {
  const names: RepoName[] = []
  let incomplete = false
  for (let page = 1; ; page += 1) {
    const query = new URLSearchParams({
      q: SEARCH_QUERIES[signal],
      per_page: String(SEARCH_PAGE_SIZE),
      page: String(page),
    })
    const outcome = await client.rest<CodeSearchBody>(`/search/code?${query}`)
    if (outcome.kind !== 'ok') {
      return { names, outcome: fromFailure(outcome) }
    }
    const { body, remaining, resetAt } = outcome.value
    names.push(
      ...body.items
        .filter(item => !item.repository.private)
        .map(item => toRepoName(item.repository.full_name))
    )
    incomplete ||= body.incomplete_results
    const done = body.items.length < SEARCH_PAGE_SIZE || page * SEARCH_PAGE_SIZE >= body.total_count
    if (done) {
      return {
        names,
        outcome: incomplete
          ? partial('incomplete', 'GitHub timed out on part of the search')
          : { kind: 'complete' },
      }
    }
    if (page === SEARCH_MAX_PAGES) {
      return {
        names,
        outcome: partial('result-cap', `${body.total_count} results; GitHub serves 1000`),
      }
    }
    if (remaining === 0) {
      return { names, outcome: partial('rate-limited', 'code search budget spent', resetAt) }
    }
  }
}

/**
 * Proposes repositories to inspect; it decides nothing. Runs the sources in order, one request at a time.
 * A source that fails or runs out of budget is reported with what it found, never thrown.
 */
export const discoverRepos = async (
  sources: ReadonlyArray<DiscoverySource>,
  access: GitHubAccess
): Promise<DiscoverResult> => {
  const client = createClient(access)
  const repos = new Map<string, RepoName>()
  const results: Array<DiscoverResult['sources'][number]> = []

  for (const source of sources) {
    const { names, outcome } =
      source.kind === 'owner'
        ? await listOwner(client, source.login)
        : await searchCode(client, source.signal)
    const distinct = new Set(names.map(name => name.toLowerCase()))
    for (const name of names) {
      if (!repos.has(name.toLowerCase())) repos.set(name.toLowerCase(), name)
    }
    results.push({ source, found: distinct.size, outcome })
  }

  return { repos: [...repos.values()].sort(byNameCaseless), sources: results }
}
