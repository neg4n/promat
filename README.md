# Promat

Write a one-line spec in an HTML comment. Promat keeps the Markdown under it current and sends you a pull request when it changes.

<!-- promat:spec:badges top
config|style=flat-square
github-license|owner=neg4n|repo=promat
static|label="runs on"|message="GitHub Actions"|logo=githubactions|href=packages/promat-action/README.md
static|label=sections|message="badges, contributors, install, license, script"|href=packages/parser/SPEC.md
-->
<!-- promat:begin:badges top -->

<a href="https://github.com/neg4n/promat/blob/HEAD/LICENSE"><picture><source media="(prefers-color-scheme: light)" srcset="https://img.shields.io/github/license/neg4n/promat?style=flat-square&color=f5f5f5&labelColor=e5e5e5&label=license&logo=github&logoColor=111111" /><source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/github/license/neg4n/promat?style=flat-square&color=111111&labelColor=050505&label=license&logo=github&logoColor=f5f5f5" /><img alt="License information for neg4n/promat" src="https://img.shields.io/github/license/neg4n/promat?style=flat-square&color=111111&labelColor=050505&label=license&logo=github&logoColor=f5f5f5" /></picture></a> <a href="packages/promat-action/README.md"><picture><source media="(prefers-color-scheme: light)" srcset="https://img.shields.io/badge/runs%20on-GitHub%20Actions-111111?style=flat-square&color=f5f5f5&labelColor=e5e5e5&label=runs+on&message=GitHub+Actions&logo=githubactions&logoColor=111111" /><source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/badge/runs%20on-GitHub%20Actions-111111?style=flat-square&color=111111&labelColor=050505&label=runs+on&message=GitHub+Actions&logo=githubactions&logoColor=f5f5f5" /><img alt="runs on: GitHub Actions" src="https://img.shields.io/badge/runs%20on-GitHub%20Actions-111111?style=flat-square&color=111111&labelColor=050505&label=runs+on&message=GitHub+Actions&logo=githubactions&logoColor=f5f5f5" /></picture></a> <a href="packages/parser/SPEC.md"><picture><source media="(prefers-color-scheme: light)" srcset="https://img.shields.io/badge/sections-badges%2C%20contributors%2C%20install%2C%20license%2C%20script-111111?style=flat-square&color=f5f5f5&labelColor=e5e5e5&label=sections&message=badges%2C+contributors%2C+install%2C+license%2C+script" /><source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/badge/sections-badges%2C%20contributors%2C%20install%2C%20license%2C%20script-111111?style=flat-square&color=111111&labelColor=050505&label=sections&message=badges%2C+contributors%2C+install%2C+license%2C+script" /><img alt="sections: badges, contributors, install, license, script" src="https://img.shields.io/badge/sections-badges%2C%20contributors%2C%20install%2C%20license%2C%20script-111111?style=flat-square&color=111111&labelColor=050505&label=sections&message=badges%2C+contributors%2C+install%2C+license%2C+script" /></picture></a>

<!-- promat:end:badges top -->

## Setup

Add `.github/workflows/readme.yml` to your repository. It is pinned to the latest release commit, and Promat keeps this block current:

<!-- promat:spec:script setup-workflow
export default ({ git, codeBlock }) => {
  const release = git.latestRelease
  if (!release) throw new Error('no vX.Y.Z tag is reachable from the base branch')
  return codeBlock('yaml', `
name: Refresh README
on:
  schedule: [{ cron: '0 6 * * 1' }]
  workflow_dispatch:

jobs:
  promat:
    permissions: { contents: write, pull-requests: write }
    uses: neg4n/promat/.github/workflows/promat.yml@${release.sha} # ${release.name}
`)
}
-->
<!-- promat:begin:script setup-workflow -->

```yaml
name: Refresh README
on:
  schedule: [{ cron: '0 6 * * 1' }]
  workflow_dispatch:

jobs:
  promat:
    permissions: { contents: write, pull-requests: write }
    uses: neg4n/promat/.github/workflows/promat.yml@b81c2cc0aa2e3d5b5750dc6fa2807e31e7769132 # v0.3.4
```

<!-- promat:end:script setup-workflow -->

Then add sections to your README. Each one is a spec followed by the region Promat owns:

```md
<!-- promat:spec:badges top
npm-downloads|package=@acme/widget|period=year
-->
<!-- promat:begin:badges top -->
<!-- promat:end:badges top -->
```

## Coverage badge

`coverage.yml` publishes your test coverage to the `badges` branch as `coverage.json`, where a Shields badge can read it. It needs an Istanbul json-summary from your tests (`c8 --reporter=json-summary`, or the `json-summary` reporter of Vitest or Jest), a public repository, and no ruleset that blocks pushes to `badges`. Upload the summary in your test job and call the workflow after it:

<!-- promat:spec:script coverage-workflow
export default ({ git, codeBlock }) => {
  const release = git.latestRelease
  if (!release) throw new Error('no vX.Y.Z tag is reachable from the base branch')
  return codeBlock('yaml', `
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      # Check out, install, then run the tests with coverage.
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        with:
          name: coverage-summary
          path: coverage/coverage-summary.json
          retention-days: 1

  coverage-badge:
    needs: test
    if: github.ref == 'refs/heads/main'
    permissions: { contents: write }
    uses: neg4n/promat/.github/workflows/coverage.yml@${release.sha} # ${release.name}
`)
}
-->
<!-- promat:begin:script coverage-workflow -->

```yaml
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      # Check out, install, then run the tests with coverage.
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        with:
          name: coverage-summary
          path: coverage/coverage-summary.json
          retention-days: 1

  coverage-badge:
    needs: test
    if: github.ref == 'refs/heads/main'
    permissions: { contents: write }
    uses: neg4n/promat/.github/workflows/coverage.yml@b81c2cc0aa2e3d5b5750dc6fa2807e31e7769132 # v0.3.4
```

<!-- promat:end:script coverage-workflow -->

Then add `coverage|repository=owner/repo` to a `badges` section. It shows line coverage. Add `metric=statements`, `functions` or `branches` to show another figure.

## Sections

**Badges.** Shields badges on one line, in spec order.

```text
config|style=flat-square
static|label=status|message=stable
github-license|owner=acme|repo=widget
npm-downloads|package=@acme/widget|period=year
tech-stack|name=TypeScript
coverage|repository=acme/widget
```

`maintenance-complete|scope=first-party|href=#maintenance` adds a card that says the project is complete and links to the page that explains it. It floats right, so Promat writes it first on the line.

**Contributors.** A [contrib.rocks](https://contrib.rocks) avatar grid for the current repository.

```text
config|max=24|columns=8
```

**Install.** One install command per package manager. The first is shown, the others fold into one `<details>` block; `layout=single` puts them all in one block. `from` takes the package name from a `package.json`, root or nested. `global=true` prints the global install of a command-line tool, and `allowBuild` adds npm's `--allow-scripts` and pnpm's `--allow-build` for dependencies that need their build script.

```text
config|packages="@acme/widget react"|managers="pnpm npm yarn bun"
```

**License.** A one-line notice whose year range ends at the current year. The run fails if no `Copyright` line in the linked LICENSE names the same holder.

```text
config|license=MIT|holder="Jane Doe"|since=2025
```

**Script.** An ES module whose default export returns Markdown, run in a sandbox with the repository's release tags. The Setup block above is one.

```text
export default ({ git, codeBlock }) => codeBlock('text', git.latestRelease?.name ?? 'unreleased')
```

**License files.** No markup needed. Promat extends the year on every `Copyright` line in `LICENSE`, `LICENCE` and `COPYING` files, so `2025` becomes `2025-2026`.

## Rules

- Edit the spec, never the region. A hand-edited region fails the run instead of being overwritten.
- Only regions change. The rest of the file stays byte-for-byte the same.
- Markers inside code fences are examples, like the ones above.

## Docs

- [Action inputs, GitHub App tokens, direct use, local preview](packages/promat-action/README.md)
- [Full DSL specification](packages/parser/SPEC.md)
- [Releases and pins](RELEASES.md) · [Contributing](CONTRIBUTING.md)

## Contributors

<!-- promat:spec:contributors people
config|repository=neg4n/promat
-->
<!-- promat:begin:contributors people -->

[![Contributors to neg4n/promat](https://contrib.rocks/image?repo=neg4n%2Fpromat)](https://github.com/neg4n/promat/graphs/contributors)

<!-- promat:end:contributors people -->

## License

<!-- promat:spec:license legal
config|license=MIT|holder="Igor Klepacki, trading as Enfour Digital"|since=2025
-->
<!-- promat:begin:license legal -->

Released under the [MIT](LICENSE) license. Copyright © 2025–2026 Igor Klepacki, trading as Enfour Digital.

<!-- promat:end:license legal -->
