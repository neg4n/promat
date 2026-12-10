import { parseReadmeUsage } from './readme'
import type { Adoption, ReadmeUsage, RepoName, RepoReport, ReportWarning } from './types'
import { findPromatReferences, type PromatTag, resolveVersion, type WorkflowFile } from './workflow'

export const ROOT_README = 'README.md'

/** What the GitHub layer hands over: plain text and facts, no response shapes. */
export type RepoSnapshot = Readonly<{
  id: string
  name: RepoName
  stars: number
  isArchived: boolean
  head: string | null
  workflows: ReadonlyArray<WorkflowFile>
  /** README files read so far. `truncated`: GitHub returned only the start of the file. */
  files: ReadonlyArray<Readonly<{ path: string; text: string; truncated: boolean }>>
  warnings: ReadonlyArray<ReportWarning>
}>

const adoptionOf = (hasReference: boolean, hasSections: boolean): Adoption => {
  if (hasReference) {
    return hasSections ? 'active' : 'workflow-only'
  }
  return hasSections ? 'markers-only' : 'none'
}

const byPath = (left: ReadmeUsage, right: ReadmeUsage): number => {
  if (left.path === ROOT_README || right.path === ROOT_README) {
    return left.path === ROOT_README ? -1 : 1
  }
  return left.path < right.path ? -1 : left.path > right.path ? 1 : 0
}

/** Classifies the repository and lists what it uses. The only place `adoption` is decided. */
export const buildRepoReport = (
  snapshot: RepoSnapshot,
  tags: ReadonlyArray<PromatTag>
): RepoReport => {
  const references = findPromatReferences(snapshot.workflows, snapshot.name).map(reference => ({
    ...reference,
    version: resolveVersion(reference.ref, tags),
  }))
  const files = snapshot.files
    .map(file => ({ path: file.path, sections: parseReadmeUsage(file.text) }))
    .filter(file => file.sections.length > 0)
    .sort(byPath)
  const truncated = snapshot.files
    .filter(file => file.truncated)
    .map((file): ReportWarning => ({ kind: 'file-truncated', detail: file.path }))

  return {
    id: snapshot.id,
    name: snapshot.name,
    stars: snapshot.stars,
    isArchived: snapshot.isArchived,
    head: snapshot.head,
    adoption: adoptionOf(references.length > 0, files.length > 0),
    references,
    files,
    warnings: [...snapshot.warnings, ...truncated],
  }
}
