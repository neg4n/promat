export type { CollectOptions, PromatUsage } from './collect'
export { collectPromatUsage } from './collect'
export { discoverRepos } from './github/discover'
export { inspectRepos } from './github/inspect'
export { badgesOf, parseReadmeUsage } from './readme'
export { aggregateStats } from './stats'
export type {
  Adoption,
  BadgeStyle,
  BadgeType,
  BadgeUsage,
  Count,
  DiscoverResult,
  DiscoverySource,
  DslSectionUsage,
  GitHubAccess,
  InspectFailure,
  InspectResult,
  InstallManager,
  PromatReference,
  PromatStats,
  RateLimit,
  ReadmeUsage,
  RepoName,
  RepoReport,
  ReportWarning,
  ScriptSectionUsage,
  SectionUsage,
  SourceOutcome,
  Tally,
} from './types'
export { ADOPTIONS, BADGE_STYLES, BADGE_TYPES, INSTALL_MANAGERS } from './types'
