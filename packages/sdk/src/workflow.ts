import type { PromatReference } from './types'

export const PROMAT_REPOSITORY = 'neg4n/promat'

const ACTION_TARGET = PROMAT_REPOSITORY
const REUSABLE_TARGET = `${PROMAT_REPOSITORY}/.github/workflows/promat.yml`
/** How Promat runs on its own repository. */
const LOCAL_TARGET = './.github/workflows/promat.yml'

/** A `uses:` key at the start of a line, optionally a list item. A commented-out line never matches. */
const USES_PATTERN = /^\s*(?:-\s+)?uses:\s*["']?([^\s"'#]+)["']?/

export type WorkflowFile = Readonly<{ path: string; text: string }>
export type FoundReference = Omit<PromatReference, 'version'>

/**
 * The Promat references in a repository's workflow files. Reads `uses:` lines; it is not a YAML parser.
 * `repo` is the repository the files belong to: only inside neg4n/promat does the local workflow count.
 */
export const findPromatReferences = (
  workflows: ReadonlyArray<WorkflowFile>,
  repo: string
): ReadonlyArray<FoundReference> => {
  const isPromat = repo.toLowerCase() === PROMAT_REPOSITORY

  return workflows.flatMap(({ path, text }) =>
    text.split(/\r?\n/).flatMap((line): ReadonlyArray<FoundReference> => {
      const target = USES_PATTERN.exec(line)?.[1]
      if (target === undefined) {
        return []
      }
      if (target === LOCAL_TARGET) {
        return isPromat ? [{ workflow: path, via: 'reusable-workflow', ref: null }] : []
      }
      const at = target.indexOf('@')
      if (at < 0) {
        return []
      }
      const name = target.slice(0, at).toLowerCase()
      const ref = target.slice(at + 1)
      if (name === REUSABLE_TARGET) {
        return [{ workflow: path, via: 'reusable-workflow', ref }]
      }
      if (name === ACTION_TARGET) {
        return [{ workflow: path, via: 'action', ref }]
      }
      return []
    })
  )
}

/** A Promat tag and the commit it points at (peeled for an annotated tag). */
export type PromatTag = Readonly<{ name: string; commit: string }>

/** The tag `ref` names, or the tag whose commit `ref` is. `null` otherwise. */
export const resolveVersion = (
  ref: string | null,
  tags: ReadonlyArray<PromatTag>
): string | null => {
  if (ref === null) {
    return null
  }
  const commit = ref.toLowerCase()
  return tags.find(tag => tag.name === ref || tag.commit.toLowerCase() === commit)?.name ?? null
}
