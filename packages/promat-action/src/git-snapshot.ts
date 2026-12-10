import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

export type CommitSha = string & { readonly __brand: 'CommitSha' }
export const isCommitSha = (value: string): value is CommitSha =>
  /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(value)

export type Version = readonly [major: number, minor: number, patch: number]

export type GitTag = Readonly<{
  name: string
  /** The commit the tag points at; annotated tags are peeled. */
  sha: CommitSha
  /** Tagger date for annotated tags, commit date otherwise. ISO 8601, UTC, whole seconds. */
  date: string
  /** `[major, minor, patch]` for `vX.Y.Z` and `X.Y.Z` names; `null` for anything else, pre-releases included. */
  version: Version | null
}>

/** What Promat knows about the repository at the commit it renders. Internal; scripts see `ScriptContextV1`. */
export type GitSnapshot = Readonly<{
  /** Tags reachable from HEAD: releases first, highest version first, then the rest by name. */
  tags: ReadonlyArray<GitTag>
}>

export class GitSnapshotError extends Error {}

const RELEASE_NAME = /^v?(\d+)\.(\d+)\.(\d+)$/

const parseVersion = (name: string): Version | null => {
  const match = RELEASE_NAME.exec(name)
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null
}

const byCodePoint = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0

const compareTags = (left: GitTag, right: GitTag): number => {
  if (left.version && right.version) {
    for (let index = 0; index < 3; index += 1) {
      const difference = (right.version[index] ?? 0) - (left.version[index] ?? 0)
      if (difference !== 0) return difference
    }
  } else if (left.version || right.version) {
    return left.version ? -1 : 1
  }
  return byCodePoint(left.name, right.name)
}

export const TAG_FORMAT =
  '%(refname:strip=2)%00%(objectname)%00%(*objectname)%00%(creatordate:unix)'

/** Parses `git for-each-ref --format=TAG_FORMAT refs/tags` output. Skips lines it cannot read. */
export const parseTagRefs = (output: string): ReadonlyArray<GitTag> =>
  output
    .split('\n')
    .flatMap(line => {
      const [name, object, peeled, unixTime] = line.split('\0')
      const sha = peeled || object
      const seconds = Number(unixTime)
      if (!name || !sha || !isCommitSha(sha) || !unixTime || !Number.isSafeInteger(seconds)) {
        return []
      }
      const date = new Date(seconds * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z')
      return [{ name, sha, date, version: parseVersion(name) }]
    })
    .sort(compareTags)

export const latestRelease = (tags: ReadonlyArray<GitTag>): GitTag | null =>
  tags.find(tag => tag.version !== null) ?? null

const git = async (cwd: string, args: ReadonlyArray<string>): Promise<string> => {
  const { stdout } = await promisify(execFile)('git', [...args], {
    cwd,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  return stdout
}

/** Reads the snapshot for HEAD in `cwd`. Needs full history, so a shallow clone is an error. */
export const readGitSnapshot = async (cwd: string): Promise<GitSnapshot> => {
  if ((await git(cwd, ['rev-parse', '--is-shallow-repository'])).trim() === 'true') {
    throw new GitSnapshotError('script sections need full history (fetch-depth: 0).')
  }
  const refs = await git(cwd, [
    'for-each-ref',
    '--merged',
    'HEAD',
    `--format=${TAG_FORMAT}`,
    'refs/tags',
  ])
  return { tags: parseTagRefs(refs) }
}
