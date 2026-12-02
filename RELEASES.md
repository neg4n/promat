# Releases

Promat publishes immutable GitHub Action releases from `main`.

## Current Release

- Version tag: `v0.2.2`
- Release commit SHA: `462bef2fffdbf62ec358810c09ecd82a3518932e`
- Secure consumer default: pin the exact commit SHA, not the version tag
- GitHub release: https://github.com/neg4n/promat/releases/tag/v0.2.2
- Do not consume `v0.2.x`: it has no root `action.yml`, and its `packages/promat-action/action.yml` is not valid YAML. From `v0.3.0`, use `neg4n/promat@<sha>` or the reusable workflow `neg4n/promat/.github/workflows/promat.yml@<sha>`.

## Release Model

- Public surface: the root `action.yml`, which runs `packages/promat-action/dist/index.cjs`, and the reusable workflow `.github/workflows/promat.yml`.
- Every push to `main` runs `Release Action`. When the conventional commits since the last tag call for a new version, it commits the bumped `package.json`, `CHANGELOG.md` and bundle, tags that commit `v<version>`, and publishes a GitHub release with the changelog section as notes.
- Consumers pin the release commit SHA. Tags are for reading, not for pinning.
- Toolchain: Node 22.12+ locally; CI and the action run on Node 24. Workflow actions are pinned by full commit SHA.

## Maintainer Workflow

1. Keep immutable releases enabled in repository settings.
2. Merge conventional commits to `main`.
3. After `Release Action` publishes, update `Current Release` here and the pin in `.agents/skills/promat/references/integration.md`.

Check a release with `gh release view v<version>`. Package changelog: `packages/promat-action/CHANGELOG.md`.
