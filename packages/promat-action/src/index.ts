import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as artifact from '@actions/artifact'
import * as cache from '@actions/cache'
import * as core from '@actions/core'
import * as exec from '@actions/exec'
import * as github from '@actions/github'
import * as glob from '@actions/glob'
import * as io from '@actions/io'
import {
  availableVariantsMap,
  type BadgeAsset,
  BadgeGenerationError,
  buildGithubLicenseBadge,
  buildNpmDownloadsBadge,
  buildStaticBadge,
  buildTechStackBadge,
} from '@igorklepacki/github-badges'
import type { PromatSectionContext, PromatSectionSpec } from '@promat/core'
import { remarkPromat } from '@promat/core'
import {
  makeSpecKey,
  type PromatError,
  type PromatSectionType,
  parsePromatComment,
} from '@promat/parser'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import remarkStringify from 'remark-stringify'
import { unified } from 'unified'

export type SectionInfo = Readonly<{
  key: string
  sectionType: PromatSectionType
  sectionId: string
  dynamic: boolean
  specText: string
  content: string
}>

export type SectionManifest = Readonly<{
  dynamic: boolean
  specHash: string
  contentHash: string
}>

export type FileManifest = Readonly<{
  sections: Readonly<Record<string, SectionManifest>>
}>

export type Manifest = Readonly<{
  version: number
  generatedAt: string
  files: Readonly<Record<string, FileManifest>>
}>

export type FileEvaluation = Readonly<{
  currentSections: ReadonlyArray<SectionInfo>
  currentManifest: Readonly<Record<string, SectionManifest>>
  generatedSections: ReadonlyArray<SectionInfo>
  generatedManifest: Readonly<Record<string, SectionManifest>>
  dynamicChanged: boolean
  hasChanges: boolean
  driftMessage: string | undefined
}>

const MANIFEST_VERSION = 1
const DEFAULT_README = 'README.md'

type SpecEntry = PromatSectionSpec['entries'][number]
type BadgeVariant = Extract<keyof typeof availableVariantsMap, string>
type BadgeVariantOptions = Parameters<(typeof availableVariantsMap)[BadgeVariant]>[0]
type BadgeContext = NonNullable<
  BadgeVariantOptions extends { context?: infer Context } ? Context : never
>
type CommonBadgeOptions = Partial<BadgeVariantOptions>

const BADGE_VARIANTS = new Set(Object.keys(availableVariantsMap) as BadgeVariant[])
const noop = (): void => undefined

const promatError = (message: string): Error => new Error(`Promat action error: ${message}`)

const hashContent = (value: string): string => {
  return crypto.createHash('sha256').update(value).digest('hex')
}

const isBadgeVariant = (value?: string): value is BadgeVariant => {
  return value !== undefined && BADGE_VARIANTS.has(value as BadgeVariant)
}

const transformBadgeParams = (params: Readonly<Record<string, string>>): CommonBadgeOptions => {
  const extraQuery: Record<string, string> = {}
  const result: CommonBadgeOptions = {}
  const standardKeys = new Set<keyof CommonBadgeOptions>([
    'alt',
    'href',
    'label',
    'message',
    'logo',
    'style',
    'baseUrl',
    'baseTheme',
  ])

  for (const [key, value] of Object.entries(params)) {
    if (key.startsWith('query.') || key.startsWith('query-')) {
      const queryKey = key.startsWith('query.')
        ? key.slice('query.'.length)
        : key.slice('query-'.length)
      if (queryKey) {
        extraQuery[queryKey] = value
      }
      continue
    }

    if (standardKeys.has(key as keyof CommonBadgeOptions)) {
      ;(result as Record<string, unknown>)[key] = value
    }
  }

  if (Object.keys(extraQuery).length > 0) {
    result.extraQuery = extraQuery
  }

  return result
}

const mergeBadgeOptions = (base: CommonBadgeOptions, override: CommonBadgeOptions) => {
  return {
    ...base,
    ...override,
    extraQuery: {
      ...(base.extraQuery ?? {}),
      ...(override.extraQuery ?? {}),
    },
  }
}

const resolveBadgeVariant = (entry: SpecEntry) => {
  const entryKind = entry.kind.trim()
  const variant = entryKind === 'badge' ? entry.params['type'] : entryKind
  return isBadgeVariant(variant) ? variant : undefined
}

const reportBadgeError = (
  error: unknown,
  variant: BadgeVariant,
  entry: SpecEntry,
  sectionId: string,
  reportMessage: (message: string) => void
) => {
  const reference = entry.params['id'] ? `id "${entry.params['id']}"` : `line ${entry.line}`

  if (error instanceof BadgeGenerationError) {
    reportMessage(
      `Promat badge error (${variant}) in badges "${sectionId}" at ${reference}: ${error.status} ${error.message}`
    )
    return
  }

  const message = error instanceof Error ? error.message : String(error)
  reportMessage(
    `Promat badge error (${variant}) in badges "${sectionId}" at ${reference}: ${message}`
  )
}

const omitNil = <T extends object>(value: T): T => {
  return Object.fromEntries(
    Object.entries(value).filter(([, entryValue]) => entryValue != null)
  ) as T
}

const buildBadgeAsset = (
  variant: BadgeVariant,
  entry: SpecEntry,
  commonOptions: CommonBadgeOptions,
  sectionId: string,
  reportMessage: (message: string) => void
) => {
  const params = entry.params
  const context = {
    rowId: params['id'] ?? entry.line,
    details: {
      sectionId,
      entryKind: entry.kind,
    },
  } satisfies BadgeContext

  const cleanOptions = omitNil(commonOptions)

  const builders: Record<BadgeVariant, () => BadgeAsset> = {
    'github-license': () =>
      buildGithubLicenseBadge({
        repository:
          params['repository'] ??
          (params['owner'] && params['repo'] ? `${params['owner']}/${params['repo']}` : ''),
        ...cleanOptions,
        context,
      }),
    'npm-downloads': () =>
      buildNpmDownloadsBadge({
        packageName: params['packageName'] ?? params['package'] ?? '',
        ...(params['period'] ? { period: params['period'] } : {}),
        ...cleanOptions,
        context,
      }),
    static: () => {
      const { label, ...rest } = cleanOptions
      return buildStaticBadge({
        label: typeof label === 'string' ? label : '',
        ...rest,
        context,
      })
    },
    'tech-stack': () => {
      const name = params['name'] ?? ''
      return buildTechStackBadge({
        name,
        ...cleanOptions,
        context,
      })
    },
  }

  try {
    const builder = builders[variant]
    return builder ? builder() : undefined
  } catch (error) {
    reportBadgeError(error, variant, entry, sectionId, reportMessage)
    return undefined
  }
}

const makeBadgeMarkdown = (badge: BadgeAsset): string => {
  const alt = badge.alt ?? ''
  if (badge.href?.trim()) {
    return `[![${alt}](${badge.src})](${badge.href})`
  }
  return `![${alt}](${badge.src})`
}

export const renderBadgesMarkdown = (
  spec: PromatSectionSpec,
  reportMessage: (message: string) => void = noop
): string => {
  const configEntry = spec.entries.find(entry => entry.kind === 'config')
  const configOptions = configEntry ? transformBadgeParams(configEntry.params) : {}
  const hasConfigOptions = Object.keys(configOptions).length > 0

  const badges = spec.entries.flatMap(entry => {
    if (entry.kind === 'config') {
      return []
    }

    const variant = resolveBadgeVariant(entry)
    if (!variant) {
      const requestedType =
        entry.kind === 'badge'
          ? entry.params['type']
            ? `"${entry.params['type']}"`
            : 'a missing badge type'
          : `"${entry.kind.trim()}"`
      reportMessage(
        `Promat badges "${spec.sectionId}" entry on line ${entry.line} uses unsupported badge type ${requestedType}.`
      )
      return []
    }

    const entryOptions = transformBadgeParams(entry.params)
    const mergedOptions = hasConfigOptions
      ? mergeBadgeOptions(configOptions, entryOptions)
      : entryOptions
    const badge = buildBadgeAsset(variant, entry, mergedOptions, spec.sectionId, reportMessage)
    return badge ? [badge] : []
  })

  return badges.map(makeBadgeMarkdown).join(' ')
}

export const parsePromatSections = (markdown: string): ReadonlyArray<SectionInfo> => {
  const lines = markdown.split(/\r?\n/)
  const specMap = new Map<
    string,
    { sectionType: PromatSectionType; sectionId: string; specText: string; dynamic: boolean }
  >()
  const beginMap = new Map<
    string,
    { sectionType: PromatSectionType; sectionId: string; line: number }
  >()
  const endMap = new Map<string, number>()

  for (const match of markdown.matchAll(/<!--\s+[\s\S]*?\s+-->/g)) {
    const comment = parsePromatComment(match[0])
    if (!comment || comment.kind !== 'spec') {
      continue
    }

    const key = makeSpecKey(comment.sectionType, comment.sectionId)
    specMap.set(key, {
      sectionType: comment.sectionType,
      sectionId: comment.sectionId,
      specText: comment.specText,
      dynamic: comment.dynamic,
    })
  }

  lines.forEach((line, index) => {
    const comment = parsePromatComment(line.trim())
    if (!comment) {
      return
    }

    const key = makeSpecKey(comment.sectionType, comment.sectionId)

    if (comment.kind === 'begin') {
      beginMap.set(key, {
        sectionType: comment.sectionType,
        sectionId: comment.sectionId,
        line: index,
      })
      return
    }

    if (comment.kind === 'end') {
      endMap.set(key, index)
    }
  })

  const sections: SectionInfo[] = []

  for (const [key, begin] of beginMap.entries()) {
    const end = endMap.get(key)
    if (end === undefined || end <= begin.line) {
      continue
    }

    const spec = specMap.get(key)
    sections.push({
      key,
      sectionType: begin.sectionType,
      sectionId: begin.sectionId,
      dynamic: spec?.dynamic ?? false,
      specText: spec?.specText ?? '',
      content: lines.slice(begin.line + 1, end).join('\n'),
    })
  }

  return sections
}

export const buildSectionManifest = (
  sections: ReadonlyArray<SectionInfo>
): Readonly<Record<string, SectionManifest>> => {
  const manifest: Record<string, SectionManifest> = {}

  for (const section of sections) {
    manifest[section.key] = {
      dynamic: section.dynamic,
      specHash: hashContent(section.specText),
      contentHash: hashContent(section.content),
    }
  }

  return manifest
}

const findManagedDrift = (
  currentManifest: Readonly<Record<string, SectionManifest>>,
  cachedManifest: Readonly<Record<string, SectionManifest>>
): string | undefined => {
  for (const [key, current] of Object.entries(currentManifest)) {
    const previous = cachedManifest[key]
    if (!previous) {
      continue
    }

    if (current.specHash === previous.specHash && current.contentHash !== previous.contentHash) {
      return `managed section "${key}" was edited directly. Update the promat spec instead of editing generated content.`
    }
  }

  return undefined
}

const hasDynamicDiff = (
  currentManifest: Readonly<Record<string, SectionManifest>>,
  generatedManifest: Readonly<Record<string, SectionManifest>>
): boolean => {
  return Object.entries(generatedManifest).some(([key, section]) => {
    if (!section.dynamic) {
      return false
    }

    const current = currentManifest[key]
    return !current || current.contentHash !== section.contentHash
  })
}

export const evaluatePromatFile = (args: {
  original: string
  generated: string
  cachedSections: Readonly<Record<string, SectionManifest>> | undefined
}): FileEvaluation => {
  const currentSections = parsePromatSections(args.original)
  const generatedSections = parsePromatSections(args.generated)
  const currentManifest = buildSectionManifest(currentSections)
  const generatedManifest = buildSectionManifest(generatedSections)
  const cachedSections = args.cachedSections ?? {}

  return {
    currentSections,
    currentManifest,
    generatedSections,
    generatedManifest,
    dynamicChanged: hasDynamicDiff(currentManifest, generatedManifest),
    hasChanges: args.generated !== args.original,
    driftMessage: findManagedDrift(currentManifest, cachedSections),
  }
}

const renderSection = (context: PromatSectionContext, reportMessage: (message: string) => void) => {
  const spec = context.spec

  if (!spec) {
    throw promatError(
      `section "${context.sectionType}:${context.sectionId}" is missing its spec block.`
    )
  }

  if (spec.errors.length > 0) {
    throw promatError(
      `section "${context.sectionType}:${context.sectionId}" has ${spec.errors.length} spec error(s).`
    )
  }

  if (context.sectionType !== 'badges') {
    throw promatError(
      `section type "${context.sectionType}" is not supported in promat-action v0. Supported types: badges.`
    )
  }

  const markdown = renderBadgesMarkdown(spec, reportMessage)
  if (!markdown) {
    throw promatError(`badges section "${context.sectionId}" produced no output.`)
  }

  return context.replace(markdown)
}

export const generateMarkdown = async (
  input: string,
  onMessage?: (message: string) => void
): Promise<string> => {
  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkPromat, {
      onSection: async (context: PromatSectionContext) =>
        renderSection(context, message => onMessage?.(message)),
      onError: (error: PromatError) => {
        onMessage?.(error.message)
      },
    })
    .use(remarkStringify, {
      bullet: '-',
      fences: true,
      listItemIndent: 'one',
    })
    .process(input)

  for (const message of file.messages) {
    onMessage?.(message.message)
  }

  return String(file)
}

const readManifest = async (filePath: string): Promise<Manifest | undefined> => {
  try {
    const raw = await fs.readFile(filePath, 'utf8')
    const parsed = JSON.parse(raw) as Manifest
    if (parsed.version !== MANIFEST_VERSION) {
      return undefined
    }
    return parsed
  } catch {
    return undefined
  }
}

const buildCacheKey = (
  repo: string,
  base: string,
  readmeInput: string,
  suffix?: string
): string => {
  const parts = ['promat-action', repo, base, hashContent(readmeInput)]
  if (suffix?.trim()) {
    parts.push(suffix.trim())
  }
  return parts.join('-')
}

const resolveReadmePaths = async (pattern: string): Promise<ReadonlyArray<string>> => {
  const globber = await glob.create(pattern, {
    followSymbolicLinks: false,
  })
  return globber.glob()
}

const collectArtifactFiles = async (root: string): Promise<ReadonlyArray<string>> => {
  const globber = await glob.create(`${root.replace(/\\/g, '/')}/**/*`, {
    followSymbolicLinks: false,
  })
  const matches = (await globber.glob()) as string[]
  return matches.filter(entry => !entry.endsWith(path.sep))
}

const buildEnv = (env: NodeJS.ProcessEnv): Record<string, string> => {
  return Object.fromEntries(
    Object.entries(env).filter(([, value]) => typeof value === 'string') as Array<[string, string]>
  )
}

const execGit = async (args: string[], workspace: string, env?: Record<string, string>) => {
  const options: exec.ExecOptions = { cwd: workspace }
  if (env) {
    options.env = env
  }

  await exec.exec('git', args, options)
}

export const run = async (): Promise<void> => {
  const readmeInput = core.getInput('readme') || DEFAULT_README
  const token = core.getInput('token') || process.env['GITHUB_TOKEN']
  const baseInput = core.getInput('base')
  const commitMessage =
    core.getInput('commit-message') || 'chore: refresh promat-managed badges [skip ci]'
  const prTitle = core.getInput('pr-title') || 'chore: refresh promat-managed badges [skip ci]'
  const prBody =
    core.getInput('pr-body') ||
    'Automated Promat update for badge-managed README sections. Resolve any drift by editing the promat spec instead of the generated block.'
  const cacheSuffix = core.getInput('cache-key-suffix')

  if (!token) {
    throw promatError('missing GitHub token. Provide the token input or GITHUB_TOKEN.')
  }

  const context = github.context
  const defaultBranch = context.payload.repository?.['default_branch']
  const baseBranch = baseInput || defaultBranch || 'main'

  if (context.eventName === 'pull_request') {
    const pullRequest = context.payload.pull_request
    if (!pullRequest?.['merged']) {
      core.info('Pull request is not merged; skipping promat action.')
      return
    }
  }

  const readmePaths = await resolveReadmePaths(readmeInput)
  if (readmePaths.length === 0) {
    throw promatError(`no README files found for pattern: ${readmeInput}`)
  }

  const workspaceRoot = process.env['GITHUB_WORKSPACE'] ?? process.cwd()
  const cacheDir = path.join(workspaceRoot, '.promat', 'action-cache')
  const artifactDir = path.join(workspaceRoot, '.promat', 'action-artifacts')

  await io.mkdirP(cacheDir)
  await io.mkdirP(artifactDir)

  const repoSlug = `${context.repo.owner}/${context.repo.repo}`
  const cacheKey = buildCacheKey(repoSlug, baseBranch, readmeInput, cacheSuffix)
  const cacheFile = path.join(cacheDir, 'manifest.json')

  await cache.restoreCache([cacheFile], cacheKey)
  const cachedManifest =
    (await readManifest(cacheFile)) ??
    ({
      version: MANIFEST_VERSION,
      generatedAt: new Date(0).toISOString(),
      files: {},
    } satisfies Manifest)

  const persistedFiles: Record<string, FileManifest> = { ...cachedManifest.files }
  let hasDiff = false
  const updatedFiles: Array<{ filePath: string; relativePath: string; content: string }> = []

  for (const filePath of readmePaths) {
    const relativePath = path.relative(workspaceRoot, filePath)
    const original = await fs.readFile(filePath, 'utf8')
    const generated = await generateMarkdown(original, message => {
      core.warning(`${relativePath}: ${message}`)
    })

    const evaluation = evaluatePromatFile({
      original,
      generated,
      cachedSections: cachedManifest.files[relativePath]?.sections,
    })

    if (evaluation.driftMessage) {
      throw promatError(`${relativePath}: ${evaluation.driftMessage}`)
    }

    if (evaluation.dynamicChanged) {
      core.info(`Dynamic promat content changed in ${relativePath}.`)
    }

    if (evaluation.hasChanges) {
      hasDiff = true
      updatedFiles.push({ filePath, relativePath, content: generated })
    } else {
      persistedFiles[relativePath] = {
        sections: evaluation.generatedManifest,
      }
    }

    const artifactPath = path.join(artifactDir, relativePath)
    await io.mkdirP(path.dirname(artifactPath))
    await fs.writeFile(artifactPath, generated, 'utf8')
  }

  const manifest: Manifest = {
    version: MANIFEST_VERSION,
    generatedAt: new Date().toISOString(),
    files: persistedFiles,
  }

  await fs.writeFile(cacheFile, JSON.stringify(manifest, null, 2))

  try {
    await cache.saveCache([cacheFile], cacheKey)
  } catch (error) {
    core.debug(`Cache save skipped: ${String(error)}`)
  }

  const artifactClient = new artifact.DefaultArtifactClient()
  const artifactFiles = [...(await collectArtifactFiles(artifactDir))]
  if (artifactFiles.length > 0) {
    await artifactClient.uploadArtifact('promat-action-output', artifactFiles, artifactDir)
  }

  core.setOutput('changed', hasDiff)

  if (!hasDiff) {
    core.info('No promat output changes detected.')
    return
  }

  const branchName = `promat-action/update-${Date.now()}`
  const authorEnv = {
    ...buildEnv(process.env),
    GIT_AUTHOR_NAME: 'github-actions[bot]',
    GIT_AUTHOR_EMAIL: 'github-actions[bot]@users.noreply.github.com',
    GIT_COMMITTER_NAME: 'github-actions[bot]',
    GIT_COMMITTER_EMAIL: 'github-actions[bot]@users.noreply.github.com',
  }

  await execGit(['fetch', 'origin', baseBranch], workspaceRoot)
  await execGit(['checkout', '-B', branchName, `origin/${baseBranch}`], workspaceRoot)

  for (const file of updatedFiles) {
    await fs.writeFile(file.filePath, file.content, 'utf8')
  }

  const relativePaths = updatedFiles.map(file => file.relativePath)
  await execGit(['add', '--', ...relativePaths], workspaceRoot)
  await execGit(['commit', '-m', commitMessage], workspaceRoot, authorEnv)
  await execGit(['push', '--set-upstream', 'origin', branchName], workspaceRoot)

  const octokit = github.getOctokit(token)
  const prResponse = await octokit.rest.pulls.create({
    owner: context.repo.owner,
    repo: context.repo.repo,
    base: baseBranch,
    head: branchName,
    title: prTitle,
    body: prBody,
  })

  core.setOutput('pr-url', prResponse.data.html_url)
}

const isDirectRun = () => {
  if (!process.argv[1]) {
    return false
  }

  return fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
}

if (isDirectRun()) {
  run().catch(error => {
    core.setFailed(error instanceof Error ? error.message : String(error))
  })
}

export { hashContent }
