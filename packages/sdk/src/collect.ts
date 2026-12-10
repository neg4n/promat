import { discoverRepos } from './github/discover'
import { inspectRepos } from './github/inspect'
import { aggregateStats } from './stats'
import type {
  DiscoverResult,
  DiscoverySource,
  GitHubAccess,
  InspectResult,
  PromatStats,
} from './types'

export type CollectOptions = GitHubAccess & Readonly<{ sources: ReadonlyArray<DiscoverySource> }>
export type PromatUsage = InspectResult &
  Readonly<{ discovery: DiscoverResult; stats: PromatStats }>

/** The three steps in one call: discover candidates, inspect them, count what the reports hold. */
export const collectPromatUsage = async ({
  sources,
  ...access
}: CollectOptions): Promise<PromatUsage> => {
  const discovery = await discoverRepos(sources, access)
  const inspection = await inspectRepos(discovery.repos, access)
  return { discovery, ...inspection, stats: aggregateStats(inspection.reports) }
}
