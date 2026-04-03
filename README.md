# Promat

Promat is a programmatic markdown transformer for repositories that want generated README sections without giving up reviewable markdown.

The first production surface in this repository is a GitHub Action that manages badge sections. A repository owner writes a small Promat spec inside HTML comments, Promat regenerates the owned section, and GitHub Actions opens a pull request when the generated badge output changes.

## What Promat does today

- Manages badge sections inside Markdown files.
- Treats the Promat spec as the source of truth and the generated block as owned output.
- Fails loudly when someone edits generated content directly without changing the spec.
- Opens pull requests with regenerated README content instead of pushing silent changes to default branches.
- Ships as a JavaScript GitHub Action bundle committed in-repo and intended to be pinned by full commit SHA.

## Scope of the first production release

Promat v0 is intentionally narrow.

- Supported managed section type: `badges`
- Unsupported section types fail the action instead of writing placeholder content.
- Parser and core stay as internal workspace packages in this repository.
- npm publication is not part of the first release path.
- GitHub App hosting is intentionally out of scope.

## How a managed section works

A managed section uses three comment markers.

1. `promat:spec` contains the declarative badge specification.
2. `promat:begin` marks the start of generated content.
3. `promat:end` marks the end of generated content.

Promat owns the content between `begin` and `end`. If a human edits that generated region directly and the spec did not change, the action fails with drift detection instead of silently overwriting or adopting the edit.

Example:

```md
<!-- promat:spec:badges status dynamic=true
static|label=Promat|message=Action-first
static|label=Scope|message=Badges-v0
-->
<!-- promat:begin:badges status -->
![Promat](https://img.shields.io/badge/Promat-Action--first-2ea44f)
![Scope](https://img.shields.io/badge/Scope-Badges--v0-2ea44f)
<!-- promat:end:badges status -->
```

`dynamic=true` means Promat recomputes the section every run. It does not mean humans may edit the generated block.

## GitHub Action usage

Promat is designed to be consumed from a release commit SHA, not a moving version tag.

```yaml
name: Refresh README badges

on:
  pull_request:
    types: [closed]
  workflow_dispatch:

jobs:
  promat:
    if: github.event_name == 'workflow_dispatch' || github.event.pull_request.merged == true
    runs-on: ubuntu-latest
    permissions:
      contents: write
      pull-requests: write
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
          persist-credentials: true

      - uses: neg4n/promat@YOUR_RELEASE_COMMIT_SHA
        with:
          readme: README.md
```

### Why full SHA pinning

GitHub Actions are part of your supply chain. Promat’s release flow is built around a committed `packages/promat-action/dist` bundle, so consumers can pin an exact release commit instead of trusting a mutable tag such as `v0`.

## Immutable release model

Promat’s maintainer release flow now separates immutable version releases from movable compatibility tags.

- Immutable version release: a GitHub release such as `v0.1.0`
- Optional compatibility tag: a movable ref such as `v0`
- Secure default for consumers: the exact release commit SHA printed by the release workflow

The intent is:

1. Build and commit the action bundle.
2. Create a draft GitHub release for a version tag such as `v0.1.0`.
3. Attach verifiable release assets before publication.
4. Publish the release so the version tag and assets become immutable when repository settings enforce immutable releases.
5. Optionally move a convenience tag such as `v0` to the same commit without tying that convenience tag to a GitHub release.

This fits GitHub’s immutable-release model for action repositories. A release-specific tag stays fixed, while a compatibility tag may continue moving. Consumers should still pin the printed commit SHA rather than relying on `v0`.

## Local development

Promat is a pnpm + Nx workspace.

```bash
pnpm install
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Useful targets:

```bash
pnpm exec nx run parser:test
pnpm exec nx run core:test
pnpm exec nx run promat-action:test
pnpm exec nx run promat-action:build
pnpm release:check
pnpm release:bundle
```

## Repository layout

- `packages/parser` parses Promat comment blocks and section specs.
- `packages/core` integrates with the Markdown pipeline and exposes the section callback contract.
- `packages/promat-action` is the GitHub Action bundle, drift policy, cache handling, and PR orchestration layer.
- `ai/plans/promat-go-to-prod.md` is the checked-in living execution plan for turning the repo into a production-ready action.

## Current release policy

The repository is optimized for an action-first release model.

- CI validates lint, typecheck, test, and build across the whole workspace.
- The release workflow builds and commits the action bundle before creating a draft release.
- Immutable GitHub releases should use version tags such as `v0.1.0`.
- Optional compatibility tags such as `v0` are movable refs and should not be treated as the secure default.
- Maintainers should enable immutable releases in repository settings before publishing public releases.
- Release docs should always publish the exact commit SHA to pin.
- No npm publish step is required for the first release.

## Roadmap after v0

The current architecture leaves room for more section types later, but they are intentionally deferred until the badge flow is battle-tested.

Possible follow-up areas after the first production release:

- contributor sections
- license sections
- related project lists
- local tooling and CLI flows
