# Promat

Programmatic Markdown sections for repositories that want generated README content without giving up reviewable Markdown.

<!-- promat:spec:badges status dynamic=true
static|label=Promat|message=Action-first|href=https://github.com/neg4n/promat
static|label=Scope|message=Badges-v0|href=https://github.com/neg4n/promat
-->

<!-- promat:begin:badges status -->

[![Promat: Action-first](https://img.shields.io/badge/Promat-Action--first-111111?style=flat\&color=111111\&labelColor=050505\&label=Promat\&message=Action-first)](https://github.com/neg4n/promat) [![Scope: Badges-v0](https://img.shields.io/badge/Scope-Badges--v0-111111?style=flat\&color=111111\&labelColor=050505\&label=Scope\&message=Badges-v0)](https://github.com/neg4n/promat)

<!-- promat:end:badges status -->

Promat v0 ships as a GitHub Action for managed badge, contributor and license sections, and keeps license-file years current. You write a small Promat spec in HTML comments, Promat regenerates the owned region, and the action opens a pull request when generated output changes.

## Use It

Call the reusable workflow and pin it by full release commit SHA (see `RELEASES.md`). The job runs the Promat action from that same commit.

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

The GitHub App inputs are optional. Without them Promat uses `GITHUB_TOKEN`, and its update PRs will not trigger your CI. To call the action directly instead, see `packages/promat-action/README.md`.

## Markup

```md
<!-- promat:spec:badges example
static|label=Promat|message=Managed
-->
<!-- promat:begin:badges example -->
Promat generated Markdown goes here.
<!-- promat:end:badges example -->
```

Edit the spec, not the generated region. Direct edits inside generated regions are treated as drift.

## More

- Action inputs and behavior: `packages/promat-action/README.md`
- DSL specification: `packages/parser/SPEC.md`
- Release model: `RELEASES.md`
- Contributing: `CONTRIBUTING.md`
