# promat-action

Promat Action regenerates Promat-managed sections (badges, contributors, install, license, script) in Markdown files, extends copyright years in license files, and opens a pull request when anything changes.

## Reusable Workflow

Most repositories should call the reusable workflow. It checks out the caller, runs this action from the same pinned commit, and opens the update PR:

<!-- promat:spec:script reusable-workflow
export default ({ git, codeBlock }) => {
  const release = git.latestRelease
  if (!release) throw new Error('no vX.Y.Z tag is reachable from the base branch')
  return codeBlock('yaml', `
jobs:
  promat:
    permissions: { contents: write, pull-requests: write }
    uses: neg4n/promat/.github/workflows/promat.yml@${release.sha} # ${release.name}
    with:
      readme: README.md
      app-client-id: \${{ vars.PROMAT_APP_CLIENT_ID }}
    secrets:
      app-private-key: \${{ secrets.PROMAT_APP_PRIVATE_KEY }}
`)
}
-->
<!-- promat:begin:script reusable-workflow -->

```yaml
jobs:
  promat:
    permissions: { contents: write, pull-requests: write }
    uses: neg4n/promat/.github/workflows/promat.yml@b81c2cc0aa2e3d5b5750dc6fa2807e31e7769132 # v0.3.4
    with:
      readme: README.md
      app-client-id: ${{ vars.PROMAT_APP_CLIENT_ID }}
    secrets:
      app-private-key: ${{ secrets.PROMAT_APP_PRIVATE_KEY }}
```

<!-- promat:end:script reusable-workflow -->

It accepts every action input below except `token`, plus:

- `app-client-id` (input) and `app-private-key` (secret): optional GitHub App credentials. Both are needed together.
- Outputs `changed` and `pr-url`, as the action.

### GitHub App Token

Without App credentials Promat uses `GITHUB_TOKEN`. That works, but GitHub does not run CI on pull requests opened with `GITHUB_TOKEN`, so update PRs show no checks. To fix that:

1. Create a GitHub App with **Contents: read and write** and **Pull requests: read and write**, and install it on your repositories.
2. Store its client ID as the `PROMAT_APP_CLIENT_ID` variable and its private key as the `PROMAT_APP_PRIVATE_KEY` secret, at repository or organization level.
3. Pass them as shown above.

## Direct Usage

To use the action in your own job:

<!-- promat:spec:script direct-usage
export default ({ git, codeBlock }) => {
  const release = git.latestRelease
  if (!release) throw new Error('no vX.Y.Z tag is reachable from the base branch')
  return codeBlock('yaml', `
- uses: actions/create-github-app-token@f418cff399f7aef4c2f0ad47e25ca7a6abbdd6fc # v3.4.0
  id: app-token
  with:
    client-id: \${{ vars.PROMAT_APP_CLIENT_ID }}
    private-key: \${{ secrets.PROMAT_APP_PRIVATE_KEY }}

- uses: actions/checkout@8e8c483db84b4bee98b60c0593521ed34d9990e8 # v6.0.1
  with:
    fetch-depth: 0
    persist-credentials: true
    token: \${{ steps.app-token.outputs.token }}

- uses: neg4n/promat@${release.sha} # ${release.name}
  with:
    token: \${{ steps.app-token.outputs.token }}
    readme: README.md
`)
}
-->
<!-- promat:begin:script direct-usage -->

```yaml
- uses: actions/create-github-app-token@f418cff399f7aef4c2f0ad47e25ca7a6abbdd6fc # v3.4.0
  id: app-token
  with:
    client-id: ${{ vars.PROMAT_APP_CLIENT_ID }}
    private-key: ${{ secrets.PROMAT_APP_PRIVATE_KEY }}

- uses: actions/checkout@8e8c483db84b4bee98b60c0593521ed34d9990e8 # v6.0.1
  with:
    fetch-depth: 0
    persist-credentials: true
    token: ${{ steps.app-token.outputs.token }}

- uses: neg4n/promat@b81c2cc0aa2e3d5b5750dc6fa2807e31e7769132 # v0.3.4
  with:
    token: ${{ steps.app-token.outputs.token }}
    readme: README.md
```

<!-- promat:end:script direct-usage -->

Both blocks above pin the latest release commit, and Promat keeps them current. Version tags exist for immutable releases, not as the secure default pin. The App token steps are optional; with the default `GITHUB_TOKEN`, update PRs do not trigger CI. The action runs on Node 24. Script sections need full history (`fetch-depth: 0`).

## Preview Locally

The action's bundle exports `generateMarkdown`, the function a run uses to fill regions. Run this from your repository root to render `README.md` in place, then read the result with `git diff`:

<!-- promat:spec:script preview-locally
export default ({ git, codeBlock }) => {
  const release = git.latestRelease
  if (!release) throw new Error('no vX.Y.Z tag is reachable from the base branch')
  return codeBlock('sh', `
# ${release.name}
curl -fsSL https://raw.githubusercontent.com/neg4n/promat/${release.sha}/packages/promat-action/dist/index.cjs -o /tmp/promat.cjs
node -e '
const fs = require("node:fs")
const path = require("node:path")
const { generateMarkdown, readGitSnapshot } = require("/tmp/promat.cjs")
const readme = "README.md"
generateMarkdown(fs.readFileSync(readme, "utf8"), {
  repository: "owner/repo",
  readGit: () => readGitSnapshot(process.cwd()),
  readLinkedFile: async link => {
    try { return fs.readFileSync(link.startsWith("/") ? "." + link : path.join(path.dirname(readme), link), "utf8") } catch {}
  },
  onMessage: message => console.error(message),
}).then(output => fs.writeFileSync(readme, output))
'
`)
}
-->
<!-- promat:begin:script preview-locally -->

```sh
# v0.3.4
curl -fsSL https://raw.githubusercontent.com/neg4n/promat/b81c2cc0aa2e3d5b5750dc6fa2807e31e7769132/packages/promat-action/dist/index.cjs -o /tmp/promat.cjs
node -e '
const fs = require("node:fs")
const path = require("node:path")
const { generateMarkdown, readGitSnapshot } = require("/tmp/promat.cjs")
const readme = "README.md"
generateMarkdown(fs.readFileSync(readme, "utf8"), {
  repository: "owner/repo",
  readGit: () => readGitSnapshot(process.cwd()),
  readLinkedFile: async link => {
    try { return fs.readFileSync(link.startsWith("/") ? "." + link : path.join(path.dirname(readme), link), "utf8") } catch {}
  },
  onMessage: message => console.error(message),
}).then(output => fs.writeFileSync(readme, output))
'
```

<!-- promat:end:script preview-locally -->

Replace `owner/repo` with your repository. The script changes only the regions, like a run. It does not check for drift, bump license years or open a pull request. Load the bundle with `require` as above: running the file itself starts the action, which needs a GitHub token. Script sections need full history, so run it in a full clone.

## Inputs

- `token`: GitHub token for API access and pull request creation. Defaults to `${{ github.token }}`.
- `readme`: Path or glob for README files containing Promat sections; newline-separated for several. Defaults to `README.md`.
- `base`: Base branch to open pull requests against. Defaults to the repository default branch.
- `commit-message`: Commit message used for Promat updates.
- `pr-title`: Pull request title used for Promat updates.
- `pr-body`: Pull request body text.
- `cache-key-suffix`: Optional suffix to namespace the Promat cache key.
- `license-files`: Newline-separated globs for license files. Empty uses every `LICENSE`, `LICENCE` and `COPYING` file (plain, `.md` or `.txt`) outside `node_modules`.
- `bump-license-years`: `false` leaves license files untouched. Defaults to `true`.

## License Files

License files need no Promat comments. On each run Promat extends the last year or year range on every `Copyright` line to the current UTC year, so `Copyright (c) 2025 Jane Doe` becomes `Copyright (c) 2025-2026 Jane Doe`. Lines without a year, lines already current, and the Free Software Foundation notice inside GPL texts are left alone. Changed license files go into the same update PR.

## Outputs

- `changed`: `true` when Promat generated updated README content.
- `pr-url`: URL of the created update pull request, when one was created.

## Drift Policy

- Specs are the source of truth; generated regions are owned output.
- Every run regenerates every region. When the output differs from the file, Promat opens a PR that changes only the managed regions.
- If a region matches neither the current output nor any output Promat recorded for that section (under any earlier spec), Promat fails: someone edited generated content directly. This check needs the cached manifest from an earlier run.
- Each run branches from the newest base before reading files, so an update PR changes only managed regions, even when something was pushed while the run was in flight.
- The reusable workflow runs one Promat job per repository and `readme` input at a time. When you call the action directly, overlapping runs are still safe: each run merges the newest saved manifest into its own before saving.

Edit the spec, not the owned output.

## DSL

The full Promat DSL specification lives in `packages/parser/SPEC.md`.
