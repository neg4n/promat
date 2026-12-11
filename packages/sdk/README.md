# @promat/sdk

Finds GitHub repositories that use Promat and counts what they use: section types, badge types and styles, licenses, install managers, script sections and the Promat version each workflow pins.

The package is private and not published. Its `dist` bundles `@promat/parser`, so it has no runtime dependencies. It uses the global `fetch` (or one you pass) and no Node built-ins, so it also runs on Cloudflare Workers.

## Three steps

Each step works on its own, and every result is plain JSON.

```ts
import { aggregateStats, discoverRepos, inspectRepos } from '@promat/sdk'

const access = { token: process.env.GITHUB_TOKEN ?? '' }

// 1. Candidates only. Nothing is decided here.
const { repos } = await discoverRepos([{ kind: 'owner', login: 'neg4n' }], access)

// 2. One report per repository, read at its default branch.
const { reports, failures, rateLimit } = await inspectRepos(repos, access)

// 3. Pure: counts whatever reports it gets, stored or fresh.
const stats = aggregateStats(reports)
```

`collectPromatUsage({ token, sources })` runs all three and returns `{ discovery, reports, failures, rateLimit, stats }`.

- `discoverRepos` sources: `{ kind: 'owner', login }` lists the public, non-fork, non-archived repositories of a user or organization. `{ kind: 'code-search', signal: 'workflow' | 'markers' }` asks REST code search for workflow files that name `neg4n/promat`, or for Markdown files with a `promat:spec` comment.
- `inspectRepos` classifies each repository as `active` (a workflow references Promat and a README has sections), `workflow-only`, `markers-only` or `none`. A report keeps every section's spec entries as written, so a new statistic needs no refetch. Key stored reports by `report.id`, which survives renames.
- `aggregateStats` returns `{ uses, repos }` rows: `uses` counts occurrences, `repos` counts repositories. Badge types and styles outside the set Promat renders count as `other`, so text from someone's spec never becomes a key. A `maintenance-complete` card has no style and is not counted in `badgeStyles`.

Problems are values, not exceptions. A repository that cannot be read is a `failures` entry with a `reason`; a README that is too large or a tree GitHub truncated is a `warnings` entry on the report. Only an empty or rejected token throws. The SDK never sleeps: a spent budget ends the run with `rateLimit.resetAt`, or `retryAt` on a discovery source.

## Payload CMS job

An illustrative sketch, not type-checked against Payload. It stores one row per repository and recomputes the stats from the stored rows.

```ts
import type { TaskConfig } from 'payload'
import { aggregateStats, discoverRepos, inspectRepos } from '@promat/sdk'

export const promatStats: TaskConfig<'promatStats'> = {
  slug: 'promatStats',
  handler: async ({ req: { payload } }) => {
    const access = { token: process.env.GITHUB_TOKEN ?? '' }
    const { repos } = await discoverRepos([{ kind: 'owner', login: 'neg4n' }], access)
    const { reports, failures } = await inspectRepos(repos, access)

    for (const report of reports.filter(report => report.adoption !== 'none')) {
      const { docs } = await payload.find({
        collection: 'promat-repos',
        where: { repoId: { equals: report.id } },
        limit: 1,
      })
      const data = { repoId: report.id, name: report.name, report }
      if (docs[0]) await payload.update({ collection: 'promat-repos', id: docs[0].id, data })
      else await payload.create({ collection: 'promat-repos', data })
    }

    const stored = await payload.find({ collection: 'promat-repos', pagination: false })
    const stats = aggregateStats(stored.docs.map(doc => doc.report))
    await payload.updateGlobal({ slug: 'promat-stats', data: { stats } })
    return { output: { inspected: reports.length, failed: failures.length } }
  },
}
```

## Limits

- Default branches only. A repository adopting Promat on a branch shows up after the merge.
- Public repositories only. Discovery asks for public ones, and `inspectRepos` refuses a private one, so a token that can see private repositories cannot leak their names.
- README files are the root `README.md` plus files named exactly `README.md` elsewhere in the tree (skipping `node_modules`, at most 50 per repository). A Promat section in a file with another name is not counted. Nested files are read only for repositories already classified from their workflows or root README.
- Code search sees default branches only, lags behind pushes, allows 10 requests a minute and returns at most 1000 results. Use it to find candidates beyond one owner, not as data.
- Workflow references are read line by line from `uses:` keys, not with a YAML parser. Promat's tags resolve a pinned commit to a version; the 100 newest tags are read, and an older pin counts as `untagged`.
- A token is required, because GitHub's GraphQL API refuses anonymous requests. A fine-grained token with read access to public repositories is enough.
