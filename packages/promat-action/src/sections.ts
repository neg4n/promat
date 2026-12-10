import type { PromatDslSectionSpec } from '@promat/core'
import type { GitSnapshot } from './git-snapshot'

/** Values Promat supplies from the run itself rather than from the spec. */
export type RenderEnvironment = Readonly<{
  /** `owner/repo` of the repository being processed, used when a spec names no repository. */
  repository?: string
  /** Calendar year used as the end of copyright ranges. */
  year: number
  /** Git data for script sections. Called only when a script section is rendered. */
  readGit?: () => Promise<GitSnapshot>
}>

type Params = Readonly<Record<string, string>>

export class SectionRenderError extends Error {}

const configParams = (spec: PromatDslSectionSpec): Params =>
  spec.entries.find(entry => entry.kind === 'config')?.params ?? {}

const REPOSITORY_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/

const resolveRepository = (params: Params, fallback: string | undefined): string => {
  const explicit =
    params['repository'] ??
    (params['owner'] && params['repo'] ? `${params['owner']}/${params['repo']}` : undefined)
  const repository = (explicit ?? fallback ?? '')
    .replace(/^https?:\/\/github\.com\//, '')
    .replace(/\.git$/, '')
    .replace(/\/$/, '')

  if (!REPOSITORY_PATTERN.test(repository)) {
    throw new SectionRenderError(
      explicit === undefined && fallback === undefined
        ? 'needs `repository=owner/repo` (or `owner` and `repo`).'
        : `has an invalid repository "${repository}". Use owner/repo.`
    )
  }
  return repository
}

const positiveInteger = (params: Params, key: string): number | undefined => {
  const value = params[key]
  if (value === undefined) {
    return undefined
  }
  if (!/^[1-9]\d*$/.test(value)) {
    throw new SectionRenderError(`has an invalid \`${key}\` "${value}". Use a positive integer.`)
  }
  return Number(value)
}

/**
 * Renders a contrib.rocks contributor grid linked to the GitHub contributors graph.
 * contrib.rocks defaults: up to 100 avatars, 12 per row, anonymous contributors hidden.
 */
export const renderContributorsMarkdown = (
  spec: PromatDslSectionSpec,
  environment: RenderEnvironment
): string => {
  const params = configParams(spec)
  const repository = resolveRepository(params, environment.repository)
  const max = positiveInteger(params, 'max')
  const columns = positiveInteger(params, 'columns')
  const anon = params['anon']

  if (anon !== undefined && anon !== 'true' && anon !== 'false') {
    throw new SectionRenderError(`has an invalid \`anon\` "${anon}". Use true or false.`)
  }

  const query = new URLSearchParams({ repo: repository })
  if (max !== undefined) query.set('max', String(max))
  if (columns !== undefined) query.set('columns', String(columns))
  if (anon === 'true') query.set('anon', '1')

  const alt = params['alt'] ?? `Contributors to ${repository}`
  const href = params['href'] ?? `https://github.com/${repository}/graphs/contributors`
  return `[![${alt}](https://contrib.rocks/image?${query.toString()})](${href})`
}

const YEAR_PATTERN = /^\d{4}$/

/** `2025–2026`, or just `2026` when the work started this year. */
export const formatYearRange = (since: number | undefined, year: number): string =>
  since === undefined || since >= year ? String(year) : `${since}–${year}`

/** Renders a one-line license notice whose copyright range ends at the current year. */
export const renderLicenseMarkdown = (
  spec: PromatDslSectionSpec,
  environment: RenderEnvironment
): string => {
  const params = configParams(spec)
  const license = params['license']
  const holder = params['holder']
  const since = params['since']

  if (!license) {
    throw new SectionRenderError('needs `license`, for example `license=MIT`.')
  }
  if (!holder) {
    throw new SectionRenderError('needs `holder`, the copyright holder.')
  }
  if (since !== undefined && !YEAR_PATTERN.test(since)) {
    throw new SectionRenderError(`has an invalid \`since\` "${since}". Use a four-digit year.`)
  }

  const href = params['href'] ?? 'LICENSE'
  const years = formatYearRange(since === undefined ? undefined : Number(since), environment.year)
  const period = holder.endsWith('.') ? '' : '.'
  return `Released under the [${license}](${href}) license. Copyright © ${years} ${holder}${period}`
}
