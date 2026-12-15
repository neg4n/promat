# Promat Integration Security Guide

Use this reference when adding Promat to another repository or reviewing Promat workflow security.

## Secure Defaults

- Prefer the reusable workflow `neg4n/promat/.github/workflows/promat.yml`; it runs the action from the same commit it is pinned to.
- Pin Promat by full release commit SHA, not by tag. Take the current pin from the Setup block of the Promat repository README; Promat keeps that block on the latest release.
- Require `v0.3.0` or later. `v0.2.x` releases have no root `action.yml` and ship an invalid action manifest.
- Pin third-party workflow actions by full commit SHA.
- Grant only required permissions: `contents: write` and `pull-requests: write`.
- Do not use `permissions: write-all`.
- Avoid running write-token Promat jobs on untrusted pull request code.
- Prefer `workflow_dispatch`, scheduled maintenance, or trusted `push` to the default branch.
- Use a GitHub App token (`app-client-id` input plus `app-private-key` secret) when update PRs must trigger CI; `GITHUB_TOKEN` PRs do not.
- Store the App client ID as a repository or organization variable and the private key as a secret; never commit either.

## Ready Workflow

```yaml
name: Refresh README

on:
  push:
    branches: [main]
  workflow_dispatch:

jobs:
  promat:
    permissions:
      contents: write
      pull-requests: write
    uses: neg4n/promat/.github/workflows/promat.yml@<release-commit-sha>
    with:
      readme: README.md
      app-client-id: ${{ vars.PROMAT_APP_CLIENT_ID }}
    secrets:
      app-private-key: ${{ secrets.PROMAT_APP_PRIVATE_KEY }}
```

## Coverage Workflow

`neg4n/promat/.github/workflows/coverage.yml` publishes `coverage.json` to a `badges` branch. A `coverage|repository=owner/repo` line in a `badges` section shows it.

- The test job uploads the Istanbul `coverage-summary.json` as an artifact (default name `coverage-summary`) and keeps read-only permissions.
- A separate job calls the workflow with `needs: <test job>`, `if: github.ref == 'refs/heads/main'`, and `permissions: { contents: write }`. No other job gets write access.
- Pin the workflow by full release commit SHA. The current snippet is in the Coverage badge section of the Promat README.
- The workflow never checks out or runs the caller's code, and it publishes only for branch pushes.
- The repository must be public, and no ruleset may block pushes to the data branch.

## README Authoring

- Add Promat specs in HTML comments.
- Keep generated regions between `promat:begin` and `promat:end`.
- Edit the spec when content should change.
- Do not manually edit generated regions; Promat treats that as drift.
- Read `spec.md` for the complete DSL syntax.
- `script` sections run JavaScript in a sandbox with the repository's tags; they need `fetch-depth: 0`, which the reusable workflow already uses.

## Review Checklist

- Workflow pins `neg4n/promat` (reusable workflow or action) and any third-party actions by full SHA.
- Workflow is not triggered by untrusted pull request code with write permissions.
- README has matching `promat:spec`, `promat:begin`, and `promat:end` markers.
- Section IDs are stable and descriptive.
- Generated section output is not hand-edited.

### License notices

- The README `holder` and the LICENSE `Copyright` line hold the same string. Promat fails the run otherwise.
- Set `since` to the first year already in LICENSE.
- README ranges use an en dash (`2024–2026`), LICENSE ranges a hyphen (`2024-2026`). Promat writes both, and LICENSE needs no Promat markers.
- Use a single year when the work started this year.
- In neg4n's own repositories the holder is `Igor Klepacki, trading as Enfour Digital`, and LICENSE is Promat's MIT text with only the Copyright line changed.
