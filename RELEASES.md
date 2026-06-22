# Releases

Promat publishes immutable GitHub Action releases from `main`.

## Current Release

- Version tag: `v0.2.1`
- Release commit SHA: `19ba3bc43b203d7d757b2afec7ec58ab55b57acc`
- Secure consumer default: pin the exact commit SHA, not the version tag
- GitHub release: https://github.com/neg4n/promat/releases/tag/v0.2.1

## Release Model

- Public release surface: `packages/promat-action`
- Public ref shape: immutable version tags such as `v0.2.1`
- Workflow runtime baseline: Node 22, with CI also covering Node 24
- Workflow action dependencies are pinned by full commit SHA
- Release commit contents include `packages/promat-action/dist`, `packages/promat-action/package.json`, and `packages/promat-action/CHANGELOG.md`
- The old npm publish workflow is retired for v0

## Maintainer Workflow

1. Enable immutable releases in repository settings.
2. Push releasable conventional commits to `main`.
3. Let `Release Action` version `promat-action`, generate the changelog, build `dist`, create the release commit, tag it, and publish the immutable release.
4. Publish the exact release commit SHA as the canonical action pin.

## Verification

```sh
gh release view v0.2.1
gh release download v0.2.1 -p 'SHA256SUMS.txt' -p 'promat-action-v0.2.1.tgz' -D ./tmp/promat-release
sha256sum -c ./tmp/promat-release/SHA256SUMS.txt
```

Package changelog: `packages/promat-action/CHANGELOG.md`.
