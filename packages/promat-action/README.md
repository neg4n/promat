# promat-action

Promat Action regenerates Promat-managed sections (badges, contributors, license) in Markdown files, extends copyright years in license files, and opens a pull request when anything changes.

## Usage

Most repositories should call the reusable workflow shown in the root `README.md`. To use the action directly:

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

- uses: neg4n/promat@<release-commit-sha>
  with:
    token: ${{ steps.app-token.outputs.token }}
    readme: README.md
```

Pin the full release commit SHA from `RELEASES.md`. Version tags exist for immutable releases, not as the secure default pin. The App token steps are optional; with the default `GITHUB_TOKEN`, update PRs do not trigger CI. The action runs on Node 24.

## Inputs

- `token`: GitHub token for API access and pull request creation. Defaults to `${{ github.token }}`.
- `readme`: Path or glob for README files containing Promat sections. Defaults to `README.md`.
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
- If a region matches neither the current output nor any output Promat recorded for the same spec, Promat fails: someone edited generated content directly. This check needs the cached manifest from an earlier run.

Edit the spec, not the owned output.

## DSL

The full Promat DSL specification lives in `packages/parser/SPEC.md`.
