# Releases

Promat publishes immutable GitHub Action releases from `main`.

## Current Release

- Version tag: `v0.2.2`
- Release commit SHA: `462bef2fffdbf62ec358810c09ecd82a3518932e`
- Secure consumer default: pin the exact commit SHA, not the version tag
- GitHub release: https://github.com/neg4n/promat/releases/tag/v0.2.2
- Do not consume `v0.2.x`: it has no root `action.yml`, and its `packages/promat-action/action.yml` is not valid YAML. From `v0.3.0`, use `neg4n/promat@<sha>` or the reusable workflow `neg4n/promat/.github/workflows/promat.yml@<sha>`.

## Release Model

- Public release surface: root `action.yml` (bundle in `packages/promat-action/dist`) and the reusable workflow `.github/workflows/promat.yml`
- Public ref shape: immutable version tags such as `v0.2.2`
- Toolchain baseline: Node 22.12+, with CI also covering Node 24. The action itself runs on `node24`
- Workflow action dependencies are pinned by full commit SHA
- Release commit contents include `packages/promat-action/dist`, `packages/promat-action/package.json`, and `packages/promat-action/CHANGELOG.md`
- The old npm publish workflow is retired for v0

## Maintainer Workflow

1. Enable immutable releases in repository settings.
2. Push releasable conventional commits to `main`.
3. Let `Release Action` version `promat-action`, generate the changelog, build `dist`, create the release commit, tag it, and publish the immutable release.
4. Publish the exact release commit SHA as the canonical action pin: update `Current Release` here and the pin in `.agents/skills/promat/references/integration.md`.

## Verification

```sh
gh release view v0.2.2
gh release download v0.2.2 -p 'SHA256SUMS.txt' -p 'promat-action-v0.2.2.tgz' -D ./tmp/promat-release
sha256sum -c ./tmp/promat-release/SHA256SUMS.txt
```

Package changelog: `packages/promat-action/CHANGELOG.md`.
