import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as artifact from '@actions/artifact'
import * as cache from '@actions/cache'
import * as core from '@actions/core'
import * as exec from '@actions/exec'
import * as github from '@actions/github'
import * as io from '@actions/io'
import {
  type availableVariantsMap,
  type BadgeAsset,
  BadgeGenerationError,
  buildCoverageBadge,
  buildGithubLicenseBadge,
  buildMaintenanceCompleteBadge,
  buildNpmDownloadsBadge,
  buildStaticBadge,
  buildTechStackBadge,
  coverageBadgeOptionsSchema,
  maintenanceCompleteBadgeOptionsSchema,
  type StandardSchemaV1,
} from '@igorklepacki/github-badges'
import type { PromatDslSectionSpec, PromatSectionContext, PromatSectionSpec } from '@promat/core'
import { remarkPromat } from '@promat/core'
import {
  makeSpecKey,
  type PromatError,
  type PromatSectionType,
  parsePromatComment,
} from '@promat/parser'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { type AssetInput, renderAssets } from 'remark-rehype-github-markdown-theme-aware-assets'
import remarkStringify from 'remark-stringify'
import { unified } from 'unified'
import { type GitSnapshot, readGitSnapshot } from './git-snapshot'
import { bumpCopyrightYears, DEFAULT_LICENSE_FILES } from './license-files'
import { listFiles, readRepositoryFile, resolvePaths } from './paths'
import { renderScriptMarkdown } from './script-section'
import {
  type RenderEnvironment,
  renderContributorsMarkdown,
  renderInstallSection,
  renderLicenseSection,
  SectionRenderError,
} from './sections'

export type { CommitSha, GitSnapshot, GitTag } from './git-snapshot'
export { isCommitSha, parseTagRefs, readGitSnapshot } from './git-snapshot'
export {
  bumpCopyrightYears,
  DEFAULT_LICENSE_FILES,
  hasCopyrightHolder,
  localLinkPath,
} from './license-files'
export type { ScriptFailure, ScriptLimits, ScriptOutcome } from './script-engine'
export { evaluateScript, SCRIPT_LIMITS } from './script-engine'
export type { ScriptContextV1 } from './script-section'
export { toScriptContextV1 } from './script-section'
export type { RenderEnvironment } from './sections'
export {
  formatYearRange,
  renderContributorsMarkdown,
  renderInstallSection,
  renderLicenseMarkdown,
} from './sections'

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

/**
 * Every content hash Promat produced or accepted for a section, newest first, under any spec.
 * Kept across spec edits so that a Promat PR for an older spec can still be merged later.
 */
export type SectionRecord = Readonly<{
  contentHashes: ReadonlyArray<string>
}>

export type FileManifest = Readonly<{
  sections: Readonly<Record<string, SectionRecord>>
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
  record: Readonly<Record<string, SectionRecord>>
}>

const MANIFEST_VERSION = 3
const MAX_RECORDED_HASHES = 20
const DEFAULT_README = 'README.md'
const DEFAULT_COMMIT_MESSAGE = 'chore: refresh promat-managed content [skip ci]'

type SpecEntry = PromatDslSectionSpec['entries'][number]
type Params = SpecEntry['params']
type BadgeVariant = Extract<keyof typeof availableVariantsMap, string>
type OptionsOf<Variant extends BadgeVariant> = Parameters<(typeof availableVariantsMap)[Variant]>[0]
type BadgeContext = NonNullable<OptionsOf<BadgeVariant>['context']>

/** The variants Shields draws: the ones whose options take `style`. Derived, so a card is never one. */
type ShieldsVariant = {
  [Variant in BadgeVariant]: 'style' extends keyof OptionsOf<Variant> ? Variant : never
}[BadgeVariant]
/** `message` is added by name: a coverage badge has none, because Shields reads it from a file. */
type ShieldsOptions = Partial<OptionsOf<ShieldsVariant>> &
  Pick<Partial<OptionsOf<'static'>>, 'message'>

const noop = (): void => undefined

const promatError = (message: string): Error => new Error(`Promat action error: ${message}`)

const once = <T>(load: () => Promise<T>): (() => Promise<T>) => {
  let loaded: Promise<T> | undefined
  return () => {
    loaded ??= load()
    return loaded
  }
}

const hashContent = (value: string): string => {
  return crypto.createHash('sha256').update(value).digest('hex')
}

const isBadgeVariant = (value?: string): value is BadgeVariant => {
  return value !== undefined && Object.hasOwn(BADGE_RENDERERS, value)
}

const transformBadgeParams = (params: Params): ShieldsOptions => {
  const extraQuery: Record<string, string> = {}
  const result: ShieldsOptions = {}
  const standardKeys = new Set<keyof ShieldsOptions>([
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

    if (standardKeys.has(key as keyof ShieldsOptions)) {
      ;(result as Record<string, unknown>)[key] = value
    }
  }

  if (Object.keys(extraQuery).length > 0) {
    result.extraQuery = extraQuery
  }

  return result
}

const mergeBadgeOptions = (base: ShieldsOptions, override: ShieldsOptions) => {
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

type BaseTheme = 'dark' | 'light'

/** Where a badge image sits in the README line. */
type BadgeLayout =
  | Readonly<{ kind: 'inline' }>
  | Readonly<{ kind: 'float'; side: 'right'; width: number }>

/** A badge ready for the asset renderer. `layout` is required, so a new variant cannot get one by omission. */
type ThemedBadge = Readonly<{ badge: BadgeAsset; baseTheme: BaseTheme; layout: BadgeLayout }>

/** One badge line and what its section gives it. */
type BadgeLine = Readonly<{
  /** The line's own `key=value` pairs. */
  params: Params
  /** The section's first `config` line, `{}` without one. */
  config: Params
  context: BadgeContext
}>

/** Turns a badge line into a badge ready to render. A throw is a soft failure: the caller reports it and drops the badge. */
type BadgeRenderer = (line: BadgeLine) => ThemedBadge

const INLINE = { kind: 'inline' } as const satisfies BadgeLayout
/** The card floats right at the width its SVG is drawn at. */
const CARD_LAYOUT = { kind: 'float', side: 'right', width: 340 } as const satisfies BadgeLayout

const fallbackTheme = (baseTheme: string | undefined): BaseTheme =>
  baseTheme === 'light' ? 'light' : 'dark'

/** A Shields badge: inline, `config` values under the line's own, unknown keys ignored (SPEC.md 3.4). */
const shields =
  (
    build: (params: Params, options: ShieldsOptions, context: BadgeContext) => BadgeAsset
  ): BadgeRenderer =>
  ({ params, config, context }) => {
    const configOptions = transformBadgeParams(config)
    const ownOptions = transformBadgeParams(params)
    const options =
      Object.keys(configOptions).length > 0
        ? mergeBadgeOptions(configOptions, ownOptions)
        : ownOptions
    return {
      badge: build(params, omitNil(options), context),
      baseTheme: fallbackTheme(options.baseTheme),
      layout: INLINE,
    }
  }

/** Validates with the badge package's own schema, so its rules (the scopes, the themes) are not repeated here. */
const parseOptions = <Options>(
  schema: StandardSchemaV1<Options, Options>,
  candidate: unknown,
  context: BadgeContext
): Options => {
  const result = schema['~standard'].validate(candidate)
  if (result instanceof Promise) {
    throw new Error('the badge options schema did not validate synchronously.')
  }
  if (result.issues) {
    throw new BadgeGenerationError(
      'INVALID_INPUT',
      result.issues.map(issue => issue.message).join('; '),
      context
    )
  }
  return result.value
}

const CARD_KEYS: ReadonlySet<string> = new Set([
  'scope',
  'href',
  'alt',
  'baseTheme',
  'baseUrl',
  'id',
  'type',
])

/**
 * The maintenance-complete card: floated right, strict about its keys, and never without a real link,
 * because its image says "Click to see what this means". From `config` it takes only `baseTheme`:
 * the other `config` keys are Shields parameters.
 */
const maintenanceCompleteCard: BadgeRenderer = ({ params, config, context }) => {
  const unknownKeys = Object.keys(params).filter(key => !CARD_KEYS.has(key))
  if (unknownKeys.length > 0) {
    throw new BadgeGenerationError(
      'INVALID_INPUT',
      `A maintenance-complete card does not take ${unknownKeys.map(key => `\`${key}\``).join(', ')}. Its keys are scope, href, alt, baseTheme, baseUrl and id.`,
      context
    )
  }
  const href = params['href']?.trim()
  if (!href || href === '#') {
    throw new BadgeGenerationError(
      'INVALID_INPUT',
      'A maintenance-complete card needs `href`, the page that explains it: its image says "Click to see what this means".',
      context
    )
  }
  const options = parseOptions(
    maintenanceCompleteBadgeOptionsSchema,
    omitNil({
      scope: params['scope'],
      href,
      alt: params['alt'],
      baseUrl: params['baseUrl'],
      baseTheme: params['baseTheme'] ?? config['baseTheme'],
      context,
    }),
    context
  )
  return {
    badge: buildMaintenanceCompleteBadge(options),
    baseTheme: fallbackTheme(options.baseTheme),
    layout: CARD_LAYOUT,
  }
}

/** One renderer per variant the badge package builds. A new variant fails the typecheck here until it has one. */
const BADGE_RENDERERS: Readonly<Record<BadgeVariant, BadgeRenderer>> = {
  // Shields reads the message from the published file, so a `message` on the line is reported, not
  // ignored. A `config` message is meant for the section's other badges and is dropped.
  coverage: shields((params, { message: _sectionMessage, ...options }, context) => {
    if (params['message'] !== undefined) {
      throw new BadgeGenerationError(
        'INVALID_INPUT',
        'A coverage badge does not take `message`: Shields reads the figure from the coverage file.',
        context
      )
    }
    return buildCoverageBadge(
      parseOptions(
        coverageBadgeOptionsSchema,
        omitNil({
          repository: params['repository'] ?? '',
          metric: params['metric'],
          branch: params['branch'],
          path: params['path'],
          ...options,
          context,
        }),
        context
      )
    )
  }),
  'github-license': shields((params, options, context) =>
    buildGithubLicenseBadge({
      repository:
        params['repository'] ??
        (params['owner'] && params['repo'] ? `${params['owner']}/${params['repo']}` : ''),
      ...options,
      context,
    })
  ),
  'maintenance-complete': maintenanceCompleteCard,
  'npm-downloads': shields((params, options, context) =>
    buildNpmDownloadsBadge({
      packageName: params['packageName'] ?? params['package'] ?? '',
      ...(params['period'] ? { period: params['period'] } : {}),
      ...options,
      context,
    })
  ),
  static: shields((_params, { label, ...rest }, context) =>
    buildStaticBadge({ label: typeof label === 'string' ? label : '', ...rest, context })
  ),
  'tech-stack': shields((params, options, context) =>
    buildTechStackBadge({ name: params['name'] ?? '', ...options, context })
  ),
}

// renderAssets inserts strings into HTML as-is, so attribute values are escaped here.
const escapeText = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const escapeUrl = (value: string): string =>
  value.replace(/"/g, '%22').replace(/</g, '%3C').replace(/>/g, '%3E')
// srcset is a comma-separated candidate list, and GitHub cuts a srcset URL at a raw comma.
const escapeImageUrl = (value: string): string => escapeUrl(value).replace(/,/g, '%2C')

/** The only place that names the asset renderer's image attributes. */
const imageAttributes = (layout: BadgeLayout): Pick<AssetInput, 'align' | 'width'> => {
  switch (layout.kind) {
    case 'inline':
      return {}
    case 'float':
      return { align: layout.side, width: layout.width }
    default: {
      const _exhaustive: never = layout
      return _exhaustive
    }
  }
}

/**
 * One `<picture>` per badge with light and dark sources, so badges follow the reader's GitHub theme.
 * Floated badges lead the line: a float starts at the row it is written on.
 */
const renderThemedBadges = (badges: ReadonlyArray<ThemedBadge>): string =>
  renderAssets(
    [
      ...badges.filter(({ layout }) => layout.kind === 'float'),
      ...badges.filter(({ layout }) => layout.kind !== 'float'),
    ].map(({ badge, baseTheme, layout }) => ({
      alt: escapeText(badge.alt ?? ''),
      href: escapeUrl(badge.href?.trim() ? badge.href : '#'),
      srcLight: escapeImageUrl(badge.srcLight),
      srcDark: escapeImageUrl(badge.srcDark),
      baseTheme,
      ...imageAttributes(layout),
    })),
    { singleLineOutput: true }
  )

export const renderBadgesMarkdown = (
  spec: PromatDslSectionSpec,
  reportMessage: (message: string) => void = noop
): string => {
  const config = spec.entries.find(entry => entry.kind === 'config')?.params ?? {}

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

    const context = {
      rowId: entry.params['id'] ?? entry.line,
      details: { sectionId: spec.sectionId, entryKind: entry.kind },
    } satisfies BadgeContext

    try {
      return [BADGE_RENDERERS[variant]({ params: entry.params, config, context })]
    } catch (error) {
      reportBadgeError(error, variant, entry, spec.sectionId, reportMessage)
      return []
    }
  })

  return badges.length > 0 ? renderThemedBadges(badges) : ''
}

const FENCE_PATTERN = /^ {0,3}(`{3,}|~{3,})/

/** Blanks fenced code lines so example markers inside code blocks are not treated as live sections. */
const maskFencedCode = (lines: ReadonlyArray<string>): ReadonlyArray<string> => {
  let openFence: string | undefined

  return lines.map(line => {
    const fence = FENCE_PATTERN.exec(line)?.[1]
    if (openFence === undefined) {
      if (fence) {
        openFence = fence
        return ''
      }
      return line
    }

    if (fence && fence[0] === openFence[0] && fence.length >= openFence.length) {
      openFence = undefined
    }
    return ''
  })
}

type LocatedSection = Readonly<{ section: SectionInfo; begin: number; end: number }>

export const parsePromatSections = (markdown: string): ReadonlyArray<SectionInfo> =>
  locatePromatSections(markdown.split(/\r?\n/)).map(located => located.section)

const locatePromatSections = (lines: ReadonlyArray<string>): ReadonlyArray<LocatedSection> => {
  const scanLines = maskFencedCode(lines)
  const specMap = new Map<
    string,
    { sectionType: PromatSectionType; sectionId: string; specText: string; dynamic: boolean }
  >()
  const beginMap = new Map<
    string,
    { sectionType: PromatSectionType; sectionId: string; line: number }
  >()
  const endMap = new Map<string, number>()

  for (const match of scanLines.join('\n').matchAll(/<!--\s+[\s\S]*?\s+-->/g)) {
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

  scanLines.forEach((line, index) => {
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

  const sections: LocatedSection[] = []

  for (const [key, begin] of beginMap.entries()) {
    const end = endMap.get(key)
    if (end === undefined || end <= begin.line) {
      continue
    }

    const spec = specMap.get(key)
    sections.push({
      section: {
        key,
        sectionType: begin.sectionType,
        sectionId: begin.sectionId,
        dynamic: spec?.dynamic ?? false,
        specText: spec?.specText ?? '',
        content: lines.slice(begin.line + 1, end).join('\n'),
      },
      begin: begin.line,
      end,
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
  generatedManifest: Readonly<Record<string, SectionManifest>>,
  cachedSections: Readonly<Record<string, SectionRecord>>
): string | undefined => {
  for (const [key, current] of Object.entries(currentManifest)) {
    const previous = cachedSections[key]
    if (!previous) {
      continue
    }

    if (current.contentHash === generatedManifest[key]?.contentHash) {
      continue
    }

    if (!previous.contentHashes.includes(current.contentHash)) {
      return `managed section "${key}" was edited directly. Update the promat spec instead of editing generated content.`
    }
  }

  return undefined
}

const recordSections = (
  currentManifest: Readonly<Record<string, SectionManifest>>,
  generatedManifest: Readonly<Record<string, SectionManifest>>,
  cachedSections: Readonly<Record<string, SectionRecord>>
): Readonly<Record<string, SectionRecord>> => {
  const record: Record<string, SectionRecord> = {}

  for (const [key, generated] of Object.entries(generatedManifest)) {
    const current = currentManifest[key]
    const previous = cachedSections[key]
    // With a record, the current content passed the drift check, so it is already in it or generated.
    // Without one (first run, cache miss, renamed id) the current content is accepted as found.
    const hashes = [
      generated.contentHash,
      ...(previous ? previous.contentHashes : current ? [current.contentHash] : []),
    ]

    record[key] = { contentHashes: [...new Set(hashes)].slice(0, MAX_RECORDED_HASHES) }
  }

  return record
}

/**
 * Folds a manifest saved by another run since this one restored its own into this run's manifest,
 * so overlapping runs never drop each other's recorded outputs.
 */
export const mergeManifestFiles = (
  ours: Readonly<Record<string, FileManifest>>,
  theirs: Readonly<Record<string, FileManifest>>
): Readonly<Record<string, FileManifest>> => {
  const merged: Record<string, FileManifest> = { ...theirs, ...ours }

  for (const [file, ourFile] of Object.entries(ours)) {
    const theirSections = theirs[file]?.sections ?? {}
    const sections: Record<string, SectionRecord> = { ...ourFile.sections }
    for (const [key, ourRecord] of Object.entries(ourFile.sections)) {
      const hashes = [...ourRecord.contentHashes, ...(theirSections[key]?.contentHashes ?? [])]
      sections[key] = { contentHashes: [...new Set(hashes)].slice(0, MAX_RECORDED_HASHES) }
    }
    merged[file] = { sections }
  }

  return merged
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
  cachedSections: Readonly<Record<string, SectionRecord>> | undefined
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
    driftMessage: findManagedDrift(currentManifest, generatedManifest, cachedSections),
    record: recordSections(currentManifest, generatedManifest, cachedSections),
  }
}

const SUPPORTED_SECTION_TYPES = ['badges', 'contributors', 'install', 'license', 'script'] as const

const renderSectionBody = async (
  spec: PromatSectionSpec,
  environment: RenderEnvironment,
  reportMessage: (message: string) => void
): Promise<string> => {
  switch (spec.sectionType) {
    case 'badges': {
      const markdown = renderBadgesMarkdown(spec, reportMessage)
      if (!markdown) {
        throw promatError(`badges section "${spec.sectionId}" produced no output.`)
      }
      return markdown
    }
    case 'contributors':
    case 'install':
    case 'license':
    case 'script':
      try {
        switch (spec.sectionType) {
          case 'contributors':
            return renderContributorsMarkdown(spec, environment)
          case 'install':
            return await renderInstallSection(spec, environment)
          case 'license':
            return await renderLicenseSection(spec, environment)
          case 'script':
            return await renderScriptMarkdown(spec, environment)
          default: {
            const _exhaustive: never = spec.sectionType
            return _exhaustive
          }
        }
      } catch (error) {
        if (error instanceof SectionRenderError) {
          throw promatError(`${spec.sectionType} section "${spec.sectionId}" ${error.message}`)
        }
        throw error
      }
    case 'related-projects':
      throw promatError(
        `section type "${spec.sectionType}" is not supported yet. Supported types: ${SUPPORTED_SECTION_TYPES.join(', ')}.`
      )
    default: {
      const _exhaustive: never = spec
      return _exhaustive
    }
  }
}

const renderSection = async (
  context: PromatSectionContext,
  environment: RenderEnvironment,
  reportMessage: (message: string) => void
) => {
  const spec = context.spec

  if (!spec) {
    throw promatError(
      `section "${context.sectionType}:${context.sectionId}" is missing its spec block.`
    )
  }

  if (spec.errors.length > 0) {
    throw promatError(
      `section "${context.sectionType}:${context.sectionId}" has ${spec.errors.length} spec error(s): ${spec.errors.map(error => error.message).join('; ')}`
    )
  }

  return context.replace(await renderSectionBody(spec, environment, reportMessage))
}

export type GenerateOptions = Readonly<{
  onMessage?: (message: string) => void
  /** Defaults to the current UTC year. */
  year?: number
  repository?: string
  /** Git data for script sections; without it a script section fails. */
  readGit?: () => Promise<GitSnapshot>
  /**
   * Reads a repository file a spec names (a `license` link or an `install` `from` path); without it
   * `license` sections skip the holder check and `install` sections with `from` fail.
   */
  readLinkedFile?: RenderEnvironment['readLinkedFile']
}>

export const generateMarkdown = async (
  input: string,
  options: GenerateOptions = {}
): Promise<string> => {
  const { onMessage } = options
  const environment: RenderEnvironment = {
    year: options.year ?? new Date().getUTCFullYear(),
    ...(options.repository ? { repository: options.repository } : {}),
    ...(options.readGit ? { readGit: options.readGit } : {}),
    ...(options.readLinkedFile ? { readLinkedFile: options.readLinkedFile } : {}),
  }
  const recognized = new Set<string>()
  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkPromat, {
      onSection: async (context: PromatSectionContext) => {
        recognized.add(makeSpecKey(context.sectionType, context.sectionId))
        return renderSection(context, environment, message => onMessage?.(message))
      },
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

  // An HTML block such as `</details>` swallows a comment on the next line, so remark never sees
  // that region and its stale content would stay. The line scan still finds it.
  const hidden = parsePromatSections(input).find(section => !recognized.has(section.key))
  if (hidden) {
    throw promatError(
      `section "${hidden.key}" was not recognized as a region. Put a blank line between raw HTML and the promat comment right after it.`
    )
  }

  return spliceManagedRegions(input, String(file))
}

/** Copies generated region bodies into the original text, leaving everything outside the regions byte-for-byte intact. */
const spliceManagedRegions = (original: string, rendered: string): string => {
  const renderedContent = new Map(
    parsePromatSections(rendered).map(section => [section.key, section.content])
  )
  const lineEnding = original.includes('\r\n') ? '\r\n' : '\n'
  const lines = original.split(/\r?\n/)
  const regions = [...locatePromatSections(lines)].sort((left, right) => right.begin - left.begin)

  for (const region of regions) {
    const content = renderedContent.get(region.section.key)
    if (content === undefined) {
      continue
    }
    lines.splice(region.begin + 1, region.end - region.begin - 1, ...content.split('\n'))
  }

  return lines.join(lineEnding)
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
  const commitMessage = core.getInput('commit-message') || DEFAULT_COMMIT_MESSAGE
  const prTitle = core.getInput('pr-title') || DEFAULT_COMMIT_MESSAGE
  const prBody =
    core.getInput('pr-body') ||
    'Automated Promat update for managed README sections and license years. Resolve any drift by editing the promat spec instead of the generated block.'
  const cacheSuffix = core.getInput('cache-key-suffix')
  const licenseFilesInput = core.getInput('license-files') || DEFAULT_LICENSE_FILES
  const bumpLicenseYears = core.getInput('bump-license-years') !== 'false'
  const year = new Date().getUTCFullYear()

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

  // Read, render and commit against one commit: the newest base. A PR built from an older checkout
  // would write whole files over a newer base and revert anything pushed in between.
  const workspaceRoot = process.env['GITHUB_WORKSPACE'] ?? process.cwd()
  const branchName = `promat-action/update-${Date.now()}`
  await execGit(['fetch', '--tags', 'origin', baseBranch], workspaceRoot)
  await execGit(['checkout', '-B', branchName, `origin/${baseBranch}`], workspaceRoot)

  const readmePaths = await resolvePaths(readmeInput)
  if (readmePaths.length === 0) {
    throw promatError(`no README files found for pattern: ${readmeInput}`)
  }

  const cacheDir = path.join(workspaceRoot, '.promat', 'action-cache')
  const artifactDir = path.join(workspaceRoot, '.promat', 'action-artifacts')

  await io.mkdirP(cacheDir)
  await io.mkdirP(artifactDir)

  const repoSlug = `${context.repo.owner}/${context.repo.repo}`
  // Cache entries are immutable, so each run saves under a fresh key and restores the newest by prefix.
  const cacheKeyPrefix = `${buildCacheKey(repoSlug, baseBranch, readmeInput, cacheSuffix)}-`
  const cacheKey = `${cacheKeyPrefix}${context.runId}-${context.runAttempt}`
  const cacheFile = path.join(cacheDir, 'manifest.json')

  await cache.restoreCache([cacheFile], cacheKey, [cacheKeyPrefix])
  const cachedManifest =
    (await readManifest(cacheFile)) ??
    ({
      version: MANIFEST_VERSION,
      generatedAt: new Date(0).toISOString(),
      files: {},
    } satisfies Manifest)

  const readGit = once(() => readGitSnapshot(workspaceRoot))
  const persistedFiles: Record<string, FileManifest> = { ...cachedManifest.files }
  let hasDiff = false
  const updatedFiles: Array<{ filePath: string; relativePath: string; content: string }> = []

  for (const filePath of readmePaths) {
    const relativePath = path.relative(workspaceRoot, filePath)
    const original = await fs.readFile(filePath, 'utf8')
    const generated = await generateMarkdown(original, {
      onMessage: message => core.warning(`${relativePath}: ${message}`),
      repository: repoSlug,
      year,
      readGit,
      // Read before any file is written, so the check sees LICENSE as on the base branch.
      readLinkedFile: linkPath => readRepositoryFile(workspaceRoot, filePath, linkPath),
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

    persistedFiles[relativePath] = { sections: evaluation.record }

    if (evaluation.hasChanges) {
      hasDiff = true
      updatedFiles.push({ filePath, relativePath, content: generated })
    }

    const artifactPath = path.join(artifactDir, relativePath)
    await io.mkdirP(path.dirname(artifactPath))
    await fs.writeFile(artifactPath, generated, 'utf8')
  }

  if (bumpLicenseYears) {
    const readmeSet = new Set(readmePaths)
    for (const filePath of await resolvePaths(licenseFilesInput)) {
      if (readmeSet.has(filePath)) {
        continue
      }
      const original = await fs.readFile(filePath, 'utf8')
      const bumped = bumpCopyrightYears(original, year)
      if (bumped !== original) {
        const relativePath = path.relative(workspaceRoot, filePath)
        core.info(`Extending copyright years to ${year} in ${relativePath}.`)
        hasDiff = true
        updatedFiles.push({ filePath, relativePath, content: bumped })
      }
    }
  }

  // Another run may have saved since this one restored; restore the newest again and keep its records too.
  await cache.restoreCache([cacheFile], cacheKey, [cacheKeyPrefix])
  const newestManifest = await readManifest(cacheFile)
  const manifest: Manifest = {
    version: MANIFEST_VERSION,
    generatedAt: new Date().toISOString(),
    files: mergeManifestFiles(persistedFiles, newestManifest?.files ?? {}),
  }

  await fs.writeFile(cacheFile, JSON.stringify(manifest, null, 2))

  try {
    await cache.saveCache([cacheFile], cacheKey)
  } catch (error) {
    core.debug(`Cache save skipped: ${String(error)}`)
  }

  const artifactClient = new artifact.DefaultArtifactClient()
  const artifactFiles = [...(await listFiles(artifactDir))]
  if (artifactFiles.length > 0) {
    await artifactClient.uploadArtifact('promat-action-output', artifactFiles, artifactDir)
  }

  core.setOutput('changed', hasDiff)

  if (!hasDiff) {
    core.info('No promat output changes detected.')
    return
  }

  const authorEnv = {
    ...buildEnv(process.env),
    GIT_AUTHOR_NAME: 'github-actions[bot]',
    GIT_AUTHOR_EMAIL: 'github-actions[bot]@users.noreply.github.com',
    GIT_COMMITTER_NAME: 'github-actions[bot]',
    GIT_COMMITTER_EMAIL: 'github-actions[bot]@users.noreply.github.com',
  }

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
