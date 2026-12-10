import type { PromatScriptSectionSpec } from '@promat/core'
import { type GitSnapshot, type GitTag, latestRelease } from './git-snapshot'
import { evaluateScript, SCRIPT_LIMITS, type ScriptFailure } from './script-engine'
import { type RenderEnvironment, SectionRenderError } from './sections'

/**
 * What a script receives, besides `codeBlock`. Fields are only ever added; a breaking change
 * becomes API 2, chosen by the script in its header.
 */
export type ScriptContextV1 = Readonly<{
  api: 1
  repository: string | null
  year: number
  git: Readonly<{ tags: ReadonlyArray<GitTag>; latestRelease: GitTag | null }>
}>

export const toScriptContextV1 = (
  snapshot: GitSnapshot,
  environment: Pick<RenderEnvironment, 'repository' | 'year'>
): ScriptContextV1 => ({
  api: 1,
  repository: environment.repository ?? null,
  year: environment.year,
  git: { tags: snapshot.tags, latestRelease: latestRelease(snapshot.tags) },
})

const KIB = 1024

const describeFailure = (failure: ScriptFailure): string => {
  const at = (line: number | undefined) => (line === undefined ? '' : ` at line ${line}`)
  switch (failure.kind) {
    case 'syntax':
      return `has a syntax error${at(failure.line)}: ${failure.message}`
    case 'threw':
      return `threw${at(failure.line)}: ${failure.name}: ${failure.message}`
    case 'no-default-function':
      return 'must `export default` a function that returns Markdown.'
    case 'top-level-await':
      return 'uses top-level await. Scripts run synchronously.'
    case 'not-a-string':
      return `returned ${failure.actual}. It must return a Markdown string synchronously.`
    case 'over-limit':
      switch (failure.limit) {
        case 'steps':
          return 'ran past its step limit. Loop less, or check for an endless loop.'
        case 'wallMs':
          return `ran longer than ${SCRIPT_LIMITS.wallMs} ms.`
        case 'memoryBytes':
          return `ran out of memory (limit ${SCRIPT_LIMITS.memoryBytes / KIB / KIB} MiB).`
        case 'stackBytes':
          return `overflowed its stack (limit ${SCRIPT_LIMITS.stackBytes / KIB} KiB). Check for endless recursion.`
        case 'outputBytes':
          return `returned ${failure.bytes} bytes; the limit is ${SCRIPT_LIMITS.outputBytes / KIB} KiB.`
        default: {
          const _exhaustive: never = failure
          return _exhaustive
        }
      }
    case 'crashed':
      return `crashed the script engine: ${failure.message}`
    default: {
      const _exhaustive: never = failure
      return _exhaustive
    }
  }
}

// A marker in the output would let a script forge or hide region boundaries.
const PROMAT_MARKER = /<!--\s*promat:/

/**
 * Runs the section's script against the git snapshot and returns its Markdown.
 * Throws SectionRenderError with a message that follows `script section "<id>"`.
 */
export const renderScriptMarkdown = async (
  spec: PromatScriptSectionSpec,
  environment: RenderEnvironment
): Promise<string> => {
  if (!environment.readGit) {
    throw new SectionRenderError('needs git data, but none was provided (pass `readGit`).')
  }
  let snapshot: GitSnapshot
  try {
    snapshot = await environment.readGit()
  } catch (error) {
    throw new SectionRenderError(
      `could not read git data: ${error instanceof Error ? error.message : String(error)}`
    )
  }

  const outcome = await evaluateScript({
    source: spec.specText,
    contextJson: JSON.stringify(toScriptContextV1(snapshot, environment)),
  })
  if (outcome.kind === 'failed') {
    throw new SectionRenderError(describeFailure(outcome.failure))
  }

  const markdown = outcome.markdown.replace(/\r\n?/g, '\n')
  if (PROMAT_MARKER.test(markdown)) {
    throw new SectionRenderError('returned a `<!-- promat:` comment. Scripts cannot emit markers.')
  }
  return markdown
}
