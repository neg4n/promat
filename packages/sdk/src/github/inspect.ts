import { buildRepoReport, type RepoSnapshot, ROOT_README } from '../report'
import type {
  GitHubAccess,
  InspectFailure,
  InspectResult,
  RateLimit,
  RepoReport,
  ReportWarning,
} from '../types'
import type { PromatTag } from '../workflow'
import { type Next, sendInBatches } from './batches'
import { createClient, type GraphQLError, type GraphQLResult, type Outcome } from './client'
import { byNameCaseless, parseRepoName, type RepoKey, splitRepoName, toRepoName } from './names'
import {
  type BlobData,
  buildFilesRequest,
  buildInspectRequest,
  type FileKey,
  type FilesData,
  type InspectData,
  type RepoData,
  type Request,
  TAGS_QUERY,
  type TagsData,
  type TreeBody,
} from './queries'

/** Nested README files read per repository. */
export const MAX_NESTED_READMES = 50

type Target = RepoKey & Readonly<{ requested: string }>
type ReadFile = RepoSnapshot['files'][number]
type State = Omit<RepoSnapshot, 'files' | 'warnings'> & {
  files: ReadFile[]
  warnings: ReportWarning[]
}

const failureReason = (
  outcome: Exclude<Outcome<unknown>, { kind: 'ok' }>
): InspectFailure['reason'] => (outcome.kind === 'failed' ? 'error' : outcome.kind)

const aliasFailure = (target: Target, error: GraphQLError | undefined): InspectFailure => ({
  repo: target.requested,
  reason:
    error?.type === 'NOT_FOUND' ? 'not-found' : error?.type === 'FORBIDDEN' ? 'forbidden' : 'error',
  message: error?.message ?? 'GitHub returned no repository',
})

type BlobText = Readonly<{ text: string; truncated: boolean }>

/** Text of a selected blob, or `null` when GitHub has none (binary, too large, or not a blob). */
const blobText = (blob: BlobData | Readonly<Record<never, never>> | null): BlobText | null =>
  blob !== null && 'text' in blob && blob.text !== null && !blob.isBinary
    ? { text: blob.text, truncated: blob.isTruncated }
    : null

const stateOf = (node: RepoData): State => {
  const warnings: ReportWarning[] = []
  const files: ReadFile[] = []
  const entries =
    node.workflows !== null && 'entries' in node.workflows ? node.workflows.entries : []
  const workflows = entries.flatMap(entry => {
    if (entry.type !== 'blob' || !/\.ya?ml$/.test(entry.name)) {
      return []
    }
    const path = `.github/workflows/${entry.name}`
    const blob = blobText(entry.object)
    if (blob === null || blob.truncated) {
      warnings.push({ kind: 'file-truncated', detail: path })
    }
    return blob === null ? [] : [{ path, text: blob.text }]
  })

  const readme = blobText(node.readme)
  if (readme !== null) {
    files.push({ path: ROOT_README, ...readme })
  } else if (node.readme !== null && 'text' in node.readme) {
    warnings.push({ kind: 'file-truncated', detail: ROOT_README })
  }

  return {
    id: node.id,
    name: toRepoName(node.nameWithOwner),
    stars: node.stargazerCount,
    isArchived: node.isArchived,
    head: node.defaultBranchRef?.target?.oid ?? null,
    workflows,
    files,
    warnings,
  }
}

const tagsOf = (data: TagsData): ReadonlyArray<PromatTag> =>
  (data.repository?.refs?.nodes ?? []).map(node => ({
    name: node.name,
    commit: node.target.target?.oid ?? node.target.oid,
  }))

const isNestedReadme = (path: string): boolean => {
  const segments = path.split('/')
  return (
    segments.length > 1 && segments.at(-1) === ROOT_README && !segments.includes('node_modules')
  )
}

/**
 * Reads each repository's default branch and reports what it uses: one report or one failure per distinct
 * name. Private repositories are refused, so a token that sees them cannot leak their names. Throws only
 * for an empty or rejected token, or when `fetch` itself rejects (no network); every other problem is a
 * failure or a report warning.
 *
 * Requests: one GraphQL query per 20 repositories; Promat's tags once, only when a pin needs resolving; one
 * REST tree per adopter; one GraphQL query per 20 nested README files.
 */
export const inspectRepos = async (
  repos: ReadonlyArray<string>,
  access: GitHubAccess
): Promise<InspectResult> => {
  const client = createClient(access)
  const failures: InspectFailure[] = []
  let rateLimit: RateLimit | null = null
  let spent: Readonly<{ retryAt: string | null }> | null = null

  const graphql = async <T extends Readonly<{ rateLimit: RateLimit }>>(
    request: Request
  ): Promise<Outcome<GraphQLResult<T>>> => {
    if (spent !== null) {
      return {
        kind: 'rate-limited',
        retryAt: spent.retryAt,
        message: 'not sent: the rate limit was reached',
      }
    }
    const outcome = await client.graphql<T>(request.document, request.variables)
    if (outcome.kind === 'ok') {
      const { remaining, resetAt } = outcome.value.data.rateLimit
      rateLimit = { remaining, resetAt }
      spent = remaining === 0 ? { retryAt: resetAt } : null
    } else if (outcome.kind === 'rate-limited') {
      spent = { retryAt: outcome.retryAt }
      rateLimit = outcome.retryAt === null ? rateLimit : { remaining: 0, resetAt: outcome.retryAt }
    }
    return outcome
  }
  const next = (): Next => (spent === null ? 'continue' : { stop: spent })

  const seen = new Set<string>()
  const targets: Target[] = []
  for (const requested of repos) {
    const key = parseRepoName(requested)
    if (key === undefined) {
      failures.push({ repo: requested, reason: 'invalid-name', message: 'not an owner/name' })
    } else if (!seen.has(`${key.owner}/${key.name}`.toLowerCase())) {
      seen.add(`${key.owner}/${key.name}`.toLowerCase())
      targets.push({ ...key, requested })
    }
  }

  // Repo pass: metadata, workflow files and the root README, at the default branch.
  const states: State[] = []
  await sendInBatches(
    targets,
    batch => graphql<InspectData>(buildInspectRequest(batch)),
    (batch, outcome) => {
      if (outcome.kind !== 'ok') {
        for (const target of batch) {
          failures.push({
            repo: target.requested,
            reason: failureReason(outcome),
            message: outcome.message,
          })
        }
        return next()
      }
      const { data, errors } = outcome.value
      batch.forEach((target, index) => {
        const alias = `r${index}`
        const node = data[alias]
        if (node === null || node === undefined) {
          failures.push(
            aliasFailure(
              target,
              errors.find(error => error.path?.[0] === alias)
            )
          )
        } else if (node.isPrivate) {
          failures.push({
            repo: target.requested,
            reason: 'private',
            message: 'private repositories are not inspected',
          })
        } else {
          states.push(stateOf(node))
        }
      })
      return next()
    }
  )

  // Promat's tags, once, only when some reference has a ref to resolve.
  const pinned = (report: RepoReport) => report.references.some(reference => reference.ref !== null)
  const firstReports = states.map(state => buildRepoReport(state, []))
  let tags: ReadonlyArray<PromatTag> = []
  if (firstReports.some(pinned)) {
    const outcome = await graphql<TagsData>({ document: TAGS_QUERY, variables: {} })
    if (outcome.kind === 'ok') {
      tags = tagsOf(outcome.value.data)
    } else {
      states.forEach((state, index) => {
        const report = firstReports[index]
        if (report !== undefined && pinned(report)) {
          state.warnings.push({ kind: 'versions-unavailable', detail: outcome.message })
        }
      })
    }
  }

  // Nested README files of adopters, from one recursive tree each (REST: GraphQL trees are one level deep).
  const wanted: Array<FileKey & Readonly<{ state: State }>> = []
  let treesBlocked: string | null = null
  for (const [index, state] of states.entries()) {
    if (firstReports[index]?.adoption === 'none' || state.head === null) {
      continue
    }
    if (treesBlocked !== null) {
      state.warnings.push({ kind: 'tree-unavailable', detail: treesBlocked })
      continue
    }
    const { owner, name } = splitRepoName(state.name)
    const outcome = await client.rest<TreeBody>(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/git/trees/${state.head}?recursive=1`
    )
    if (outcome.kind !== 'ok') {
      state.warnings.push({ kind: 'tree-unavailable', detail: outcome.message })
      treesBlocked = outcome.kind === 'rate-limited' ? outcome.message : null
      continue
    }
    const { tree, truncated } = outcome.value.body
    if (truncated) {
      state.warnings.push({ kind: 'tree-truncated', detail: 'GitHub listed only part of the tree' })
    }
    const paths = tree
      .filter(entry => entry.type === 'blob' && isNestedReadme(entry.path))
      .map(entry => entry.path)
      .sort()
    if (paths.length > MAX_NESTED_READMES) {
      state.warnings.push({
        kind: 'files-capped',
        detail: `${paths.length} nested README.md files, read the first ${MAX_NESTED_READMES}`,
      })
    }
    for (const path of paths.slice(0, MAX_NESTED_READMES)) {
      wanted.push({ owner, name, head: state.head, path, state })
    }
  }

  // File pass: the nested README files, at the commit the repo pass read.
  await sendInBatches(
    wanted,
    batch => graphql<FilesData>(buildFilesRequest(batch)),
    (batch, outcome) => {
      batch.forEach((file, index) => {
        if (outcome.kind !== 'ok') {
          file.state.warnings.push({
            kind: 'file-unavailable',
            detail: `${file.path}: ${outcome.message}`,
          })
          return
        }
        const object = outcome.value.data[`f${index}`]?.object ?? null
        const blob = blobText(object)
        if (blob !== null) {
          file.state.files.push({ path: file.path, ...blob })
        } else if (object !== null && 'text' in object) {
          file.state.warnings.push({ kind: 'file-truncated', detail: file.path })
        }
      })
      return next()
    }
  )

  return {
    reports: states
      .map(state => buildRepoReport(state, tags))
      .sort((a, b) => byNameCaseless(a.name, b.name)),
    failures,
    rateLimit,
  }
}
