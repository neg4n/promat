# promat-action

Promat Action regenerates Promat-managed badge sections in Markdown files and opens a pull request when the generated output changes.

It is intentionally strict.

- Badge specs are the source of truth.
- Generated badge blocks are owned output.
- Human edits inside the managed block are treated as drift and fail the action.
- The recommended consumption model is full commit-SHA pinning.

## Managed badge example

<!-- promat:spec:badges status dynamic=true
static|label=Promat|message=Action-first|href=https://github.com/neg4n/promat
static|label=Scope|message=Badges-v0|href=https://github.com/neg4n/promat
-->

<!-- promat:begin:badges status -->

[![Promat: Action-first](https://img.shields.io/badge/Promat-Action--first-111111?style=flat\&color=111111\&labelColor=050505\&label=Promat\&message=Action-first)](https://github.com/neg4n/promat) [![Scope: Badges-v0](https://img.shields.io/badge/Scope-Badges--v0-111111?style=flat\&color=111111\&labelColor=050505\&label=Scope\&message=Badges-v0)](https://github.com/neg4n/promat)

<!-- promat:end:badges status -->

The section above is a real Promat-managed README block inside this repository.

## Usage

```yaml
- uses: actions/checkout@v4
  with:
    fetch-depth: 0
    persist-credentials: true

- uses: neg4n/promat@YOUR_RELEASE_COMMIT_SHA
  with:
    readme: README.md
```

Use a full release commit SHA in consuming repositories. Do not treat a moving tag such as `v0` as the secure default.

## Inputs

- `token`: GitHub token for API access and pull request creation. Defaults to `${{ github.token }}`.
- `readme`: Path or glob for README files containing Promat badge sections. Defaults to `README.md`.
- `base`: Base branch to open pull requests against. Defaults to the repository default branch.
- `commit-message`: Commit message used for generated badge updates.
- `pr-title`: Pull request title used for generated badge updates.
- `pr-body`: Pull request body text.
- `cache-key-suffix`: Optional suffix to namespace the Promat cache key.

## Outputs

- `changed`: `true` when Promat generated updated README content.
- `pr-url`: URL of the created update pull request, when one was created.

## Drift policy

Promat compares the current README block against the last known clean generated baseline.

- If the spec changed, Promat regenerates the section and opens a PR when the output changes.
- If a dynamic badge section regenerates differently, Promat opens a PR.
- If a human edited the generated block directly and the spec did not change, Promat fails loudly.

This is deliberate. The spec should be edited, not the owned output.

## Release notes for maintainers

This repository commits `packages/promat-action/dist` as part of release preparation. Consumers pin the resulting release commit SHA. The first production release path does not require npm publication.

## Immutable release model for maintainers

Promat uses two kinds of refs during release:

- Immutable version release tag: for example `v0.1.0`
- Optional movable compatibility tag: for example `v0`

The intended release flow is:

1. Run the `Release Action` workflow with `version_tag=v0.1.0`.
2. Optionally provide `channel_tag=v0` if you want a convenience tag moved to the same commit.
3. Let the workflow build `dist`, create a draft release, upload verifiable assets, publish the release, and print the exact commit SHA consumers should pin.

If repository immutable releases are enabled, the published version release becomes fixed. The compatibility tag remains movable because it is not itself a GitHub release.

Useful verification commands after a release:

```bash
gh release verify v0.1.0
gh release download v0.1.0 -p 'promat-action-v0.1.0.tgz' -D ./tmp/promat-release
gh release verify-asset v0.1.0 ./tmp/promat-release/promat-action-v0.1.0.tgz
```

These verification steps complement, but do not replace, full commit-SHA pinning in consuming repositories.
