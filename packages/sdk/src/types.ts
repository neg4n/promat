import type { DslSectionType, PromatSectionType, ScriptSectionType } from '@promat/parser'

/** `owner/name`. */
export type RepoName = `${string}/${string}`

/** Badge types promat-action renders (SPEC.md 4.1). A test keeps this equal to the action's list. */
export const BADGE_TYPES = [
  'static',
  'github-license',
  'npm-downloads',
  'tech-stack',
  'maintenance-complete',
  'coverage',
] as const
export type BadgeType = (typeof BADGE_TYPES)[number]

/** Badge types that take no `style`: cards drawn by their own generator. Not exported from the package. */
export const UNSTYLED_BADGE_TYPES = [
  'maintenance-complete',
] as const satisfies ReadonlyArray<BadgeType>
export type UnstyledBadgeType = (typeof UNSTYLED_BADGE_TYPES)[number]

/** Badge styles promat-action renders (SPEC.md 4.1). A test keeps this equal to the action's list. */
export const BADGE_STYLES = ['flat', 'flat-square', 'plastic', 'for-the-badge', 'social'] as const
export type BadgeStyle = (typeof BADGE_STYLES)[number]

/** Package managers an `install` section can show, in the order used when it lists none (SPEC.md 4.5). */
export const INSTALL_MANAGERS = ['npm', 'pnpm', 'yarn', 'bun'] as const
export type InstallManager = (typeof INSTALL_MANAGERS)[number]

/** Managers a `global=true` install section shows when it lists none (SPEC.md 4.5). Not exported from the package. */
export const INSTALL_GLOBAL_MANAGERS = [
  'npm',
  'pnpm',
  'bun',
] as const satisfies ReadonlyArray<InstallManager>

/**
 * A badge as counted. `other`: a type or style this version does not know, so spec text never becomes a stats key.
 * A card has no style, so its `style` is `null`.
 */
export type BadgeUsage =
  | Readonly<{ type: Exclude<BadgeType, UnstyledBadgeType> | 'other'; style: BadgeStyle | 'other' }>
  | Readonly<{ type: UnstyledBadgeType; style: null }>

/**
 * - `active`: a workflow references Promat and a README file has sections.
 * - `workflow-only`: a workflow references Promat, no README file has sections (license years only, or not merged yet).
 * - `markers-only`: README sections, but no workflow in the repository names Promat.
 * - `none`: neither.
 */
export const ADOPTIONS = ['active', 'workflow-only', 'markers-only', 'none'] as const
export type Adoption = (typeof ADOPTIONS)[number]

export type PromatReference = Readonly<{
  /** Path of the workflow file, e.g. `.github/workflows/readme.yml`. */
  workflow: string
  via: 'reusable-workflow' | 'action'
  /** What follows `@`, as written. `null` for `./.github/workflows/promat.yml` inside neg4n/promat itself. */
  ref: string | null
  /** The Promat tag `ref` names or points at, e.g. `v0.3.2`. `null` for a branch, an untagged commit or a local reference. */
  version: string | null
}>

type SectionCommon = Readonly<{
  id: string
  dynamic: boolean
  /** Number of errors `@promat/parser` reports for the spec. */
  specErrors: number
}>

/** A DSL section keeps its entries as written, so later statistics need no refetch. */
export type DslSectionUsage = SectionCommon &
  Readonly<{
    type: DslSectionType
    entries: ReadonlyArray<Readonly<{ kind: string; params: Readonly<Record<string, string>> }>>
  }>

/** A script section keeps only the size of its source. */
export type ScriptSectionUsage = SectionCommon &
  Readonly<{ type: ScriptSectionType; bytes: number }>

export type SectionUsage = DslSectionUsage | ScriptSectionUsage

export type ReadmeUsage = Readonly<{ path: string; sections: ReadonlyArray<SectionUsage> }>

export type ReportWarning = Readonly<{
  kind:
    | 'file-truncated'
    | 'file-unavailable'
    | 'files-capped'
    | 'tree-truncated'
    | 'tree-unavailable'
    | 'versions-unavailable'
  detail: string
}>

export type RepoReport = Readonly<{
  /** GraphQL node id. Stable across renames and transfers: the storage key. */
  id: string
  /** Current `owner/name`, which differs from the requested name after a rename. */
  name: RepoName
  stars: number
  isArchived: boolean
  /** Default-branch commit everything below was read at. `null` for an empty repository. */
  head: string | null
  adoption: Adoption
  references: ReadonlyArray<PromatReference>
  /** README files with at least one section, root `README.md` first. */
  files: ReadonlyArray<ReadmeUsage>
  warnings: ReadonlyArray<ReportWarning>
}>

/** `uses`: occurrences. `repos`: distinct repositories with at least one. */
export type Count = Readonly<{ uses: number; repos: number }>
export type Tally<K extends string = string> = Readonly<Record<K, Count>>

export type PromatStats = Readonly<{
  repos: Readonly<{
    inspected: number
    /** Reports whose adoption is not `none`. */
    adopters: number
  }>
  adoption: Tally<Adoption>
  /** README files with at least one section. */
  files: number
  /** Keyed by Promat tag; `local` is Promat's own repository, `untagged` a branch or an untagged commit. */
  versions: Tally
  via: Tally<PromatReference['via']>
  /** Every section type the parser knows, zero included. */
  sections: Tally<PromatSectionType>
  badges: Tally<BadgeType | 'other'>
  badgeStyles: Tally<BadgeStyle | 'other'>
  /** Keyed by the `license` value of `license` sections, as written. */
  licenses: Tally
  /** The managers `install` sections show: `npm pnpm yarn bun` when a section lists none, `npm pnpm bun` when it is also global. */
  installManagers: Tally<InstallManager | 'other'>
}>

// ---------- GitHub

/** The caller injects the token. `fetch` defaults to the global one; tests pass a replaying one. */
export type GitHubAccess = Readonly<{
  /** Any token that can read public repositories. GitHub's GraphQL API needs one even for public data. */
  token: string
  fetch?: typeof globalThis.fetch
}>

export type DiscoverySource =
  /** Every public, non-fork, non-archived repository a user or organization owns. GraphQL, no index lag. */
  | Readonly<{ kind: 'owner'; login: string }>
  /**
   * REST code search, default branches only, behind pushes by minutes to days, 10 requests a minute.
   * `workflow`: workflow files naming neg4n/promat. `markers`: Markdown files with a spec comment.
   */
  | Readonly<{ kind: 'code-search'; signal: 'workflow' | 'markers' }>

export type SourceOutcome =
  | Readonly<{ kind: 'complete' }>
  | Readonly<{
      kind: 'partial'
      reason: 'rate-limited' | 'result-cap' | 'incomplete' | 'error'
      /** ISO time after which the source can be asked again, when GitHub said so. */
      retryAt: string | null
      message: string
    }>

export type DiscoverResult = Readonly<{
  /** Candidates only: inspection decides. Deduplicated without regard to letter case, sorted, public only. */
  repos: ReadonlyArray<RepoName>
  sources: ReadonlyArray<
    Readonly<{ source: DiscoverySource; found: number; outcome: SourceOutcome }>
  >
}>

export type InspectFailure = Readonly<{
  /** The name as the caller passed it. */
  repo: string
  reason:
    | 'invalid-name'
    | 'not-found'
    | 'forbidden'
    | 'private'
    | 'overloaded'
    | 'rate-limited'
    | 'error'
  message: string
}>

export type RateLimit = Readonly<{ remaining: number; resetAt: string }>

export type InspectResult = Readonly<{
  /** One per repository that could be read, sorted by name. */
  reports: ReadonlyArray<RepoReport>
  failures: ReadonlyArray<InspectFailure>
  /** GraphQL budget after the last request. `null` when no request completed. */
  rateLimit: RateLimit | null
}>
