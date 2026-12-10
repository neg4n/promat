import type { PromatDslSectionSpec } from '@promat/core'
import type { GitSnapshot } from './git-snapshot'
import { hasCopyrightHolder, localLinkPath } from './license-files'

/** Values Promat supplies from the run itself rather than from the spec. */
export type RenderEnvironment = Readonly<{
  /** `owner/repo` of the repository being processed, used when a spec names no repository. */
  repository?: string
  /** Calendar year used as the end of copyright ranges. */
  year: number
  /** Git data for script sections. Called only when a script section is rendered. */
  readGit?: () => Promise<GitSnapshot>
  /**
   * Reads a file a link in this README points at, given its local path.
   * `undefined` when it is not a file in the repository. Without it, `license` sections skip the holder check.
   */
  readLinkedFile?: (localPath: string) => Promise<string | undefined>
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

type LicenseNotice = Readonly<{
  license: string
  holder: string
  since: number | undefined
  href: string
}>

const parseLicenseNotice = (params: Params): LicenseNotice => {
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

  return {
    license,
    holder,
    since: since === undefined ? undefined : Number(since),
    href: params['href'] ?? 'LICENSE',
  }
}

const formatLicenseNotice = (notice: LicenseNotice, year: number): string => {
  const years = formatYearRange(notice.since, year)
  const period = notice.holder.endsWith('.') ? '' : '.'
  return `Released under the [${notice.license}](${notice.href}) license. Copyright © ${years} ${notice.holder}${period}`
}

/** Renders a one-line license notice whose copyright range ends at the current year. */
export const renderLicenseMarkdown = (
  spec: PromatDslSectionSpec,
  environment: RenderEnvironment
): string => formatLicenseNotice(parseLicenseNotice(configParams(spec)), environment.year)

/**
 * Renders the license notice and, when the environment can read linked files, checks that a
 * Copyright line of the linked license file names the same holder.
 */
export const renderLicenseSection = async (
  spec: PromatDslSectionSpec,
  environment: RenderEnvironment
): Promise<string> => {
  const notice = parseLicenseNotice(configParams(spec))
  const linkPath = localLinkPath(notice.href)
  if (environment.readLinkedFile !== undefined && linkPath !== undefined) {
    const text = await environment.readLinkedFile(linkPath)
    if (text === undefined) {
      throw new SectionRenderError(
        `links to "${notice.href}", which is not a file in the repository.`
      )
    }
    if (!hasCopyrightHolder(text, notice.holder)) {
      throw new SectionRenderError(
        `has holder "${notice.holder}", but no Copyright line in ${notice.href} contains it. Use the same holder in both.`
      )
    }
  }
  return formatLicenseNotice(notice, environment.year)
}

/** The command that installs regular dependencies, per package manager. */
const MANAGER_COMMANDS = {
  npm: 'npm install',
  pnpm: 'pnpm add',
  yarn: 'yarn add',
  bun: 'bun add',
} as const satisfies Record<string, string>

type Manager = keyof typeof MANAGER_COMMANDS

/** Own keys only: `in` would accept `toString`. */
const isManager = (value: string): value is Manager => Object.hasOwn(MANAGER_COMMANDS, value)

type NonEmpty<T> = readonly [T, ...T[]]

/** Fixed: a manager added to MANAGER_COMMANDS later must not change what existing specs render. */
const DEFAULT_MANAGERS: NonEmpty<Manager> = ['npm', 'pnpm', 'yarn', 'bun']

const INSTALL_KEYS: ReadonlyArray<string> = ['packages', 'managers']

/**
 * A package name, optionally scoped, optionally with `@` and an exact version or a tag.
 * No flags, protocols or ranges: `^`, `~`, `>` and `<` mean something to a shell.
 */
const PACKAGE_PATTERN = /^(?:@[A-Za-z0-9][\w.-]*\/)?[A-Za-z0-9][\w.-]*(?:@[\w.+-]+)?$/

/** The spec after validation. Rendering never reads raw params. */
type InstallPlan = Readonly<{
  packages: NonEmpty<string>
  /** The first manager is the visible command. */
  managers: NonEmpty<Manager>
}>

const words = (value: string): ReadonlyArray<string> => value.split(/\s+/).filter(Boolean)

const parsePackages = (value: string): NonEmpty<string> => {
  const [first, ...rest] = words(value)
  if (first === undefined) {
    throw new SectionRenderError('needs `packages`, for example `packages="react react-dom"`.')
  }
  const invalid = [first, ...rest].find(name => !PACKAGE_PATTERN.test(name))
  if (invalid !== undefined) {
    throw new SectionRenderError(
      `has an invalid package "${invalid}" in \`packages\`. Use names such as \`d3\`, \`@types/d3\` or \`d3@7\`, separated by spaces.`
    )
  }
  return [first, ...rest]
}

const parseManagers = (value: string): NonEmpty<Manager> => {
  const names = words(value)
  const managers: Manager[] = []
  for (const name of names) {
    if (!isManager(name)) {
      throw new SectionRenderError(
        `has an unknown manager "${name}" in \`managers\`. Use npm, pnpm, yarn or bun.`
      )
    }
    if (managers.includes(name)) {
      throw new SectionRenderError(`lists "${name}" twice in \`managers\`.`)
    }
    managers.push(name)
  }
  const [first, ...rest] = managers
  if (first === undefined) {
    throw new SectionRenderError('has an empty `managers`. List managers or leave the key out.')
  }
  return [first, ...rest]
}

/** Unlike other sections, `install` rejects unknown keys, so a key written before it ships cannot change output later. */
const parseInstallPlan = (params: Params): InstallPlan => {
  const unknown = Object.keys(params).find(key => !INSTALL_KEYS.includes(key))
  if (unknown !== undefined) {
    throw new SectionRenderError(
      `has an unknown key "${unknown}". Supported keys: ${INSTALL_KEYS.join(', ')}.`
    )
  }
  const managers = params['managers']
  return {
    packages: parsePackages(params['packages'] ?? ''),
    managers: managers === undefined ? DEFAULT_MANAGERS : parseManagers(managers),
  }
}

/** Validated packages hold no backticks, so a three-backtick fence always holds the command. */
const shellBlock = (command: string): string => ['```sh', command, '```'].join('\n')

/**
 * Renders one install command per package manager: the first as a code block, the others as
 * code blocks inside one collapsed `<details>`. GitHub renders the blocks inside only with
 * the blank line after `</summary>`.
 */
export const renderInstallMarkdown = (spec: PromatDslSectionSpec): string => {
  const { packages, managers } = parseInstallPlan(configParams(spec))
  const [first, ...rest] = managers
  const block = (manager: Manager) =>
    shellBlock(`${MANAGER_COMMANDS[manager]} ${packages.join(' ')}`)
  if (rest.length === 0) {
    return block(first)
  }
  return [
    block(first),
    `<details>\n<summary>${rest.join(', ')}</summary>`,
    ...rest.map(block),
    '</details>',
  ].join('\n\n')
}
