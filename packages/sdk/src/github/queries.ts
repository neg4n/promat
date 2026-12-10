// GraphQL documents and the `data` shapes they select. Repository names always travel as variables.
import type { RepoKey } from './names'

type GraphQLRateLimit = Readonly<{ remaining: number; resetAt: string }>

const RATE_LIMIT = 'rateLimit { remaining resetAt }'

export const OWNER_REPOS_QUERY = `query PromatOwnerRepos($login: String!, $cursor: String) {
  ${RATE_LIMIT}
  repositoryOwner(login: $login) {
    repositories(
      first: 100
      after: $cursor
      ownerAffiliations: OWNER
      isFork: false
      isArchived: false
      privacy: PUBLIC
      orderBy: { field: PUSHED_AT, direction: DESC }
    ) {
      pageInfo { hasNextPage endCursor }
      nodes { nameWithOwner }
    }
  }
}`

export type OwnerReposData = Readonly<{
  rateLimit: GraphQLRateLimit
  repositoryOwner: Readonly<{
    repositories: Readonly<{
      pageInfo: Readonly<{ hasNextPage: boolean; endCursor: string | null }>
      nodes: ReadonlyArray<Readonly<{ nameWithOwner: string }>>
    }>
  }> | null
}>

/** A Blob selected with `BLOB_FIELDS`; `{}` when the object at the path is not a blob. */
export type BlobData = Readonly<{ text: string | null; isTruncated: boolean; isBinary: boolean }>
type Selected<T> = T | Readonly<Record<never, never>>

const BLOB_FIELDS = '... on Blob { text isTruncated isBinary }'

export type RepoData = Readonly<{
  id: string
  nameWithOwner: string
  isPrivate: boolean
  isArchived: boolean
  stargazerCount: number
  defaultBranchRef: Readonly<{ target: Readonly<{ oid: string }> | null }> | null
  workflows: Selected<
    Readonly<{
      entries: ReadonlyArray<
        Readonly<{ name: string; type: string; object: Selected<BlobData> | null }>
      >
    }>
  > | null
  readme: Selected<BlobData> | null
}>

export type InspectData = Readonly<{ rateLimit: GraphQLRateLimit }> &
  Readonly<Record<string, RepoData | null>>

export type FilesData = Readonly<{ rateLimit: GraphQLRateLimit }> &
  Readonly<Record<string, Readonly<{ object: Selected<BlobData> | null }> | null>>

export type TagsData = Readonly<{
  rateLimit: GraphQLRateLimit
  repository: Readonly<{
    refs: Readonly<{
      nodes: ReadonlyArray<
        Readonly<{
          name: string
          /** A commit for a lightweight tag; a tag object, whose own target is the commit, for an annotated one. */
          target: Readonly<{ oid: string; target?: Readonly<{ oid: string }> }>
        }>
      >
    }> | null
  }> | null
}>

export type Request = Readonly<{ document: string; variables: Readonly<Record<string, string>> }>

const variableList = (names: ReadonlyArray<string>): string =>
  names.map(name => `$${name}: String!`).join(', ')

/** One alias per repository (`r0`, `r1`, ...). */
export const buildInspectRequest = (repos: ReadonlyArray<RepoKey>): Request => {
  const variables = Object.fromEntries(
    repos.flatMap((repo, index) => [
      [`o${index}`, repo.owner],
      [`n${index}`, repo.name],
    ])
  )
  const aliases = repos
    .map(
      (_, index) => `  r${index}: repository(owner: $o${index}, name: $n${index}) { ...PromatRepo }`
    )
    .join('\n')
  const document = `query PromatInspect(${variableList(Object.keys(variables))}) {
  ${RATE_LIMIT}
${aliases}
}

fragment PromatRepo on Repository {
  id
  nameWithOwner
  isPrivate
  isArchived
  stargazerCount
  defaultBranchRef { target { oid } }
  workflows: object(expression: "HEAD:.github/workflows") {
    ... on Tree { entries { name type object { ${BLOB_FIELDS} } } }
  }
  readme: object(expression: "HEAD:README.md") { ${BLOB_FIELDS} }
}`
  return { document, variables }
}

export type FileKey = RepoKey & Readonly<{ head: string; path: string }>

/** One alias per file (`f0`, `f1`, ...), any mix of repositories, each read at its commit. */
export const buildFilesRequest = (files: ReadonlyArray<FileKey>): Request => {
  const variables = Object.fromEntries(
    files.flatMap((file, index) => [
      [`o${index}`, file.owner],
      [`n${index}`, file.name],
      [`e${index}`, `${file.head}:${file.path}`],
    ])
  )
  const aliases = files
    .map(
      (_, index) =>
        `  f${index}: repository(owner: $o${index}, name: $n${index}) { object(expression: $e${index}) { ${BLOB_FIELDS} } }`
    )
    .join('\n')
  return {
    document: `query PromatFiles(${variableList(Object.keys(variables))}) {\n  ${RATE_LIMIT}\n${aliases}\n}`,
    variables,
  }
}

/** Promat's tags, newest first. 100 covers years of releases; an older pin reads as untagged. */
export const TAGS_QUERY = `query PromatTags {
  ${RATE_LIMIT}
  repository(owner: "neg4n", name: "promat") {
    refs(refPrefix: "refs/tags/", first: 100, orderBy: { field: TAG_COMMIT_DATE, direction: DESC }) {
      nodes { name target { oid ... on Tag { target { oid } } } }
    }
  }
}`

/** `GET /repos/{owner}/{repo}/git/trees/{sha}?recursive=1`, the fields read. */
export type TreeBody = Readonly<{
  truncated: boolean
  tree: ReadonlyArray<Readonly<{ path: string; type: string }>>
}>

/** `GET /search/code`, the fields read. */
export type CodeSearchBody = Readonly<{
  total_count: number
  incomplete_results: boolean
  items: ReadonlyArray<Readonly<{ repository: Readonly<{ full_name: string; private: boolean }> }>>
}>
