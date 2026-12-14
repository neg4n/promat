import { PROMAT_SECTION_TYPES } from '@promat/parser'
import { badgesOf } from './readme'
import {
  ADOPTIONS,
  BADGE_STYLES,
  BADGE_TYPES,
  type Count,
  INSTALL_GLOBAL_MANAGERS,
  INSTALL_MANAGERS,
  type InstallManager,
  type PromatStats,
  type RepoReport,
  type SectionUsage,
  type Tally,
} from './types'

type Mutable = { uses: number; repos: number }

/**
 * Counts the keys `pick` returns per report. With `keys`, every key is present (zero included) and any
 * other key is refused by the types; without, the rows are the keys seen, sorted.
 */
const tally = <K extends string>(
  reports: ReadonlyArray<RepoReport>,
  pick: (report: RepoReport) => ReadonlyArray<K>,
  keys: ReadonlyArray<K> = []
): Tally<K> => {
  const rows = new Map<K, Mutable>(keys.map(key => [key, { uses: 0, repos: 0 }]))
  for (const report of reports) {
    const picked = pick(report)
    for (const key of picked) {
      const row = rows.get(key) ?? { uses: 0, repos: 0 }
      row.uses += 1
      rows.set(key, row)
    }
    for (const key of new Set(picked)) {
      const row = rows.get(key)
      if (row) row.repos += 1
    }
  }
  const ordered = keys.length > 0 ? [...rows] : [...rows].sort(([a], [b]) => (a < b ? -1 : 1))
  // `Object.fromEntries` types its keys as `string`; every key here is a `K` from `rows`.
  return Object.fromEntries(ordered.map(([key, row]): [K, Count] => [key, { ...row }])) as Tally<K>
}

const sectionsOf = (report: RepoReport): ReadonlyArray<SectionUsage> =>
  report.files.flatMap(file => file.sections)

const configOf = (section: SectionUsage): Readonly<Record<string, string>> =>
  section.type === 'script'
    ? {}
    : (section.entries.find(entry => entry.kind === 'config')?.params ?? {})

const isInstallManager = (value: string): value is InstallManager =>
  INSTALL_MANAGERS.some(manager => manager === value)

const installManagersOf = (section: SectionUsage): ReadonlyArray<InstallManager | 'other'> => {
  if (section.type !== 'install') {
    return []
  }
  const config = configOf(section)
  const listed = config['managers']?.split(/\s+/).filter(Boolean)
  const defaults = config['global'] === 'true' ? INSTALL_GLOBAL_MANAGERS : INSTALL_MANAGERS
  return (listed ?? defaults).map(name => (isInstallManager(name) ? name : 'other'))
}

const licenseOf = (section: SectionUsage): ReadonlyArray<string> => {
  const license = section.type === 'license' ? configOf(section)['license']?.trim() : undefined
  return license ? [license] : []
}

/** Counts what it is given. A report with adoption `none` counts in `repos.inspected` and `adoption` only. */
export const aggregateStats = (reports: ReadonlyArray<RepoReport>): PromatStats => {
  const adopters = reports.filter(report => report.adoption !== 'none')

  return {
    repos: { inspected: reports.length, adopters: adopters.length },
    adoption: tally(reports, report => [report.adoption], ADOPTIONS),
    files: adopters.reduce((sum, report) => sum + report.files.length, 0),
    versions: tally(adopters, report =>
      report.references.map(
        reference => reference.version ?? (reference.ref === null ? 'local' : 'untagged')
      )
    ),
    via: tally(adopters, report => report.references.map(reference => reference.via), [
      'reusable-workflow',
      'action',
    ]),
    sections: tally(
      adopters,
      report => sectionsOf(report).map(section => section.type),
      PROMAT_SECTION_TYPES
    ),
    badges: tally(
      adopters,
      report => sectionsOf(report).flatMap(section => badgesOf(section).map(badge => badge.type)),
      [...BADGE_TYPES, 'other']
    ),
    badgeStyles: tally(
      adopters,
      report =>
        sectionsOf(report).flatMap(section =>
          badgesOf(section).flatMap(badge => (badge.style === null ? [] : [badge.style]))
        ),
      [...BADGE_STYLES, 'other']
    ),
    licenses: tally(adopters, report => sectionsOf(report).flatMap(licenseOf)),
    installManagers: tally(adopters, report => sectionsOf(report).flatMap(installManagersOf), [
      ...INSTALL_MANAGERS,
      'other',
    ]),
  }
}
