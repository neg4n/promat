# Releases

Promat publishes immutable GitHub Action releases from `main`.

## Current Release

- The current pin is the `uses:` line in the [README Setup block](README.md#setup). A `script` section renders it from the latest `vX.Y.Z` tag, and `readme.yml` opens a PR to refresh it after every release.
- Secure consumer default: pin the exact commit SHA, not the version tag.
- Do not consume `v0.2.x`: it has no root `action.yml`, and its `packages/promat-action/action.yml` is not valid YAML. From `v0.3.0`, use `neg4n/promat@<sha>` or the reusable workflow `neg4n/promat/.github/workflows/promat.yml@<sha>`.

## Release Model

- Public surface: the root `action.yml`, which runs `packages/promat-action/dist/index.cjs`, and the reusable workflows `.github/workflows/promat.yml` and `.github/workflows/coverage.yml`.
- Every push to `main` runs `Release Action`. When the conventional commits since the last tag call for a new version, it commits the bumped `package.json`, `CHANGELOG.md` and bundle, tags that commit `v<version>`, and publishes a GitHub release with the changelog section as notes.
- Consumers pin the release commit SHA. Tags are for reading, not for pinning.
- Toolchain: Node 22.12+ locally; CI and the action run on Node 24. Workflow actions are pinned by full commit SHA.

## Maintainer Workflow

1. Keep immutable releases enabled in repository settings.
2. Merge conventional commits to `main`.
3. After `Release Action` publishes, `Refresh README` runs and opens a PR that moves the pinned release in `README.md` and `packages/promat-action/README.md`. Merge it. Do not hard-code a release SHA anywhere else.

Check a release with `gh release view v<version>`. Package changelog: `packages/promat-action/CHANGELOG.md`.
