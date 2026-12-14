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
   * Reads a repository file a spec names, by a link (`license`'s `href`) or a path (`install`'s
   * `from`): relative to this README's directory, or to the repository root when it starts with `/`.
   * `undefined` when it is not a file in the repository. Without it, `license` sections skip the
   * holder check and `install` sections with `from` fail.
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

/** Where a command installs: the project in the working directory, or the whole machine. */
type Target = 'project' | 'global'

/** Each manager's install command before flags and packages, per target. The only place a command is spelled. */
const MANAGER_COMMANDS = {
  npm: { project: 'npm install', global: 'npm install -g' },
  pnpm: { project: 'pnpm add', global: 'pnpm add -g' },
  yarn: { project: 'yarn add', global: 'yarn global add' },
  bun: { project: 'bun add', global: 'bun add -g' },
} as const satisfies Record<string, Readonly<Record<Target, string>>>

type Manager = keyof typeof MANAGER_COMMANDS

/** Own keys only: `in` would accept `toString`. */
const isManager = (value: string): value is Manager => Object.hasOwn(MANAGER_COMMANDS, value)

type NonEmpty<T> = readonly [T, ...T[]]

/** Fixed per target: a manager added to MANAGER_COMMANDS later must not change what existing specs render. */
const DEFAULT_MANAGERS = {
  project: ['npm', 'pnpm', 'yarn', 'bun'],
  global: ['npm', 'pnpm', 'bun'],
} as const satisfies Readonly<Record<Target, NonEmpty<Manager>>>

const INSTALL_KEYS = ['from', 'packages', 'managers', 'layout'] as const

type InstallKey = (typeof INSTALL_KEYS)[number]

/** The config line once every key is known. Reading a key that is not in INSTALL_KEYS does not compile. */
type InstallParams = Readonly<Partial<Record<InstallKey, string>>>

const isInstallKey = (key: string): key is InstallKey => INSTALL_KEYS.some(known => known === key)

const LAYOUTS = ['fold', 'single'] as const

type Layout = (typeof LAYOUTS)[number]

const isLayout = (value: string): value is Layout => LAYOUTS.some(layout => layout === value)

/**
 * A package name, optionally scoped, optionally with `@` and an exact version or a tag.
 * No flags, protocols or ranges: `^`, `~`, `>` and `<` mean something to a shell.
 */
const PACKAGE_PATTERN = /^(?:@[A-Za-z0-9][\w.-]*\/)?[A-Za-z0-9][\w.-]*(?:@[\w.+-]+)?$/

/** PACKAGE_PATTERN without `@version`: what a package.json `name` may be. */
const PACKAGE_NAME_PATTERN = /^(?:@[A-Za-z0-9][\w.-]*\/)?[A-Za-z0-9][\w.-]*$/

/** Where the package list comes from. */
type InstallSource =
  | Readonly<{ kind: 'listed'; packages: NonEmpty<string> }>
  | Readonly<{ kind: 'manifest'; from: string; extras: ReadonlyArray<string> }>

/** The spec after validation, before any file is read. */
type InstallSpec = Readonly<{
  source: InstallSource
  target: Target
  managers: NonEmpty<Manager>
  layout: Layout
}>

/** What formatting reads. Formatting never sees params or paths. */
type InstallPlan = Readonly<{
  packages: NonEmpty<string>
  target: Target
  /** The first manager is the visible command. */
  managers: NonEmpty<Manager>
  layout: Layout
}>

const words = (value: string): ReadonlyArray<string> => value.split(/\s+/).filter(Boolean)

const parsePackages = (value: string): ReadonlyArray<string> => {
  const packages = words(value)
  const invalid = packages.find(name => !PACKAGE_PATTERN.test(name))
  if (invalid !== undefined) {
    throw new SectionRenderError(
      `has an invalid package "${invalid}" in \`packages\`. Use names such as \`d3\`, \`@types/d3\` or \`d3@7\`, separated by spaces.`
    )
  }
  return packages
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

/** `from` must name the file. Split on `/` only, so a backslash path is rejected on every platform. */
const parseFrom = (from: string): string => {
  if (from === '') {
    throw new SectionRenderError('has an empty `from`. Name a package.json or leave the key out.')
  }
  if (from.split('/').at(-1) !== 'package.json') {
    throw new SectionRenderError(
      `has an invalid \`from\` "${from}". End the path with package.json, for example \`from=packages/core/package.json\`.`
    )
  }
  return from
}

const parseSource = (params: InstallParams): InstallSource => {
  const from = params.from
  const path = from === undefined ? undefined : parseFrom(from)
  const [first, ...rest] = parsePackages(params.packages ?? '')
  if (path !== undefined) {
    return { kind: 'manifest', from: path, extras: first === undefined ? [] : [first, ...rest] }
  }
  if (first === undefined) {
    throw new SectionRenderError(
      'needs `from` or `packages`, for example `from=package.json` or `packages="react react-dom"`.'
    )
  }
  return { kind: 'listed', packages: [first, ...rest] }
}

const parseLayout = (value: string | undefined): Layout => {
  if (value === undefined) {
    return 'fold'
  }
  if (!isLayout(value)) {
    throw new SectionRenderError(`has an unknown layout "${value}". Use fold or single.`)
  }
  return value
}

/**
 * Unlike other sections, `install` rejects unknown keys, so a key written before it ships cannot
 * change output later. Fails on the first key that is not in INSTALL_KEYS.
 */
const readInstallParams = (params: Params): InstallParams => {
  const unknown = Object.keys(params).find(key => !isInstallKey(key))
  if (unknown !== undefined) {
    throw new SectionRenderError(
      `has an unknown key "${unknown}". Supported keys: ${INSTALL_KEYS.join(', ')}.`
    )
  }
  return params
}

const parseInstallSpec = (config: Params): InstallSpec => {
  const params = readInstallParams(config)
  const source = parseSource(params)
  const target: Target = 'project'
  return {
    source,
    target,
    managers:
      params.managers === undefined ? DEFAULT_MANAGERS[target] : parseManagers(params.managers),
    layout: parseLayout(params.layout),
  }
}

/** Reads `name` from package.json text. npm accepts a leading byte order mark, so Promat does too. */
const readPackageName = (text: string, from: string): string => {
  let manifest: unknown
  try {
    manifest = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new SectionRenderError(`reads "${from}", which is not valid JSON.`)
  }
  if (
    typeof manifest !== 'object' ||
    manifest === null ||
    Array.isArray(manifest) ||
    !('name' in manifest) ||
    typeof manifest.name !== 'string' ||
    manifest.name === ''
  ) {
    throw new SectionRenderError(`reads "${from}", which has no \`name\`.`)
  }
  const { name } = manifest
  if (!PACKAGE_NAME_PATTERN.test(name)) {
    throw new SectionRenderError(
      `reads "${from}", whose name "${name}" is not a package name Promat can print.`
    )
  }
  // npm refuses to publish a private package, so its install command cannot work.
  if ('private' in manifest && manifest.private === true) {
    throw new SectionRenderError(
      `reads "${from}", which is private, so "${name}" cannot be installed from a registry. List it in \`packages\` if it is published another way.`
    )
  }
  return name
}

const resolvePackages = async (
  source: InstallSource,
  environment: RenderEnvironment
): Promise<NonEmpty<string>> => {
  switch (source.kind) {
    case 'listed':
      return source.packages
    case 'manifest': {
      if (environment.readLinkedFile === undefined) {
        throw new SectionRenderError(
          'uses `from`, which needs a file reader. Pass `readLinkedFile` to `generateMarkdown`.'
        )
      }
      const text = await environment.readLinkedFile(source.from)
      if (text === undefined) {
        throw new SectionRenderError(
          `reads "${source.from}", which is not a file in the repository.`
        )
      }
      return [readPackageName(text, source.from), ...source.extras]
    }
    default: {
      const _exhaustive: never = source
      return _exhaustive
    }
  }
}

/** Validated packages hold no backticks, so a three-backtick fence always holds the command. */
const shellBlock = (lines: ReadonlyArray<string>): string => ['```sh', ...lines, '```'].join('\n')

const commandLine = (manager: Manager, target: Target, packages: NonEmpty<string>): string =>
  [MANAGER_COMMANDS[manager][target], ...packages].join(' ')

/**
 * `fold`: the first command as a code block, the others as code blocks inside one collapsed
 * `<details>`. GitHub renders the blocks inside only with the blank line after `</summary>`.
 * `single`: every command in one code block, with `# or` lines between them.
 */
const formatInstall = ({ packages, target, managers, layout }: InstallPlan): string => {
  const command = (manager: Manager) => commandLine(manager, target, packages)
  const [first, ...rest] = managers
  switch (layout) {
    case 'fold':
      if (rest.length === 0) {
        return shellBlock([command(first)])
      }
      return [
        shellBlock([command(first)]),
        `<details>\n<summary>${rest.join(', ')}</summary>`,
        ...rest.map(manager => shellBlock([command(manager)])),
        '</details>',
      ].join('\n\n')
    case 'single':
      return shellBlock([command(first), ...rest.flatMap(manager => ['# or', command(manager)])])
    default: {
      const _exhaustive: never = layout
      return _exhaustive
    }
  }
}

/** Renders one install command per package manager, reading the `from` package.json first. */
export const renderInstallSection = async (
  spec: PromatDslSectionSpec,
  environment: RenderEnvironment
): Promise<string> => {
  const { source, target, managers, layout } = parseInstallSpec(configParams(spec))
  const packages = await resolvePackages(source, environment)
  return formatInstall({ packages, target, managers, layout })
}
