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

Use a full release commit SHA in consuming repositories. Version tags exist for immutable releases, not as the secure default pin.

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

Promat uses one public ref shape during release:

- Immutable version release tag: for example `v0.1.0`

The intended release flow is:

1. A push lands on `main`.
2. The release workflow runs `nx release version --projects=promat-action` and `nx release changelog ... --projects=promat-action`.
3. If conventional commits imply a new release, the workflow updates `packages/promat-action/package.json`, generates `packages/promat-action/CHANGELOG.md`, builds `dist`, and creates one release commit.
4. The workflow creates and pushes one immutable version tag such as `v0.1.0`.
5. The workflow creates a draft GitHub release, uploads release assets, publishes it, and prints the exact commit SHA consumers should pin.

If repository immutable releases are enabled, the published release and its tag become fixed. There are no compatibility tags in this release model.

Useful post-release commands:

```bash
gh release view v0.1.0
gh release download v0.1.0 -p 'SHA256SUMS.txt' -p 'promat-action-v0.1.0.tgz' -D ./tmp/promat-release
sha256sum -c ./tmp/promat-release/SHA256SUMS.txt
```

These verification steps complement, but do not replace, full commit-SHA pinning in consuming repositories.

Repository-level release operations are summarized in `RELEASES.md`. The project changelog for published versions is generated into `packages/promat-action/CHANGELOG.md`.
