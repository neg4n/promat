import type { RepoName } from '../types'

/** GitHub's rules: owner of letters, digits and inner hyphens; name of letters, digits, `.`, `_`, `-`. */
const NAME_PATTERN = /^([A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)\/([A-Za-z0-9._-]+)$/

export type RepoKey = Readonly<{ owner: string; name: string }>

/** `undefined` when the text is not `owner/name`. */
export const parseRepoName = (value: string): RepoKey | undefined => {
  const match = NAME_PATTERN.exec(value.trim())
  const [, owner, name] = match ?? []
  return owner !== undefined && name !== undefined ? { owner, name } : undefined
}

/** Splits at the first slash. GitHub's `nameWithOwner` and `full_name` always have one. */
export const splitRepoName = (value: string): RepoKey => {
  const slash = value.indexOf('/')
  return { owner: value.slice(0, slash), name: value.slice(slash + 1) }
}

/** An `owner/name` GitHub returned. */
export const toRepoName = (value: string): RepoName => {
  const { owner, name } = splitRepoName(value)
  return `${owner}/${name}`
}

export const byNameCaseless = (left: string, right: string): number => {
  const a = left.toLowerCase()
  const b = right.toLowerCase()
  return a < b ? -1 : a > b ? 1 : 0
}
