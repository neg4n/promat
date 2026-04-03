# Releases

Promat publishes immutable GitHub Action releases from `main`.

## Release model

- Public release surface: `packages/promat-action`
- Public ref shape: immutable version tags such as `v0.2.1`
- Secure consumer default: pin the exact release commit SHA, not the version tag
- Release commit contents: `packages/promat-action/dist`, `packages/promat-action/package.json`, and the Nx-generated `packages/promat-action/CHANGELOG.md`

## Changelogs

- Project changelog: [packages/promat-action/CHANGELOG.md](/Users/igorklepacki/Desktop/programming/promat/packages/promat-action/CHANGELOG.md)
- GitHub release notes: derived from the latest Nx changelog entry for the released version

## Maintainer workflow

1. Enable immutable releases in the repository settings before publishing public releases.
2. Push releasable conventional commits to `main`.
3. Let the `Release Action` workflow version `promat-action`, generate the changelog, build `dist`, create the release commit, and publish the immutable release.
4. Publish the exact release commit SHA as the canonical action pin.

## Verification

```bash
gh release view v0.2.1
gh release download v0.2.1 -p 'SHA256SUMS.txt' -p 'promat-action-v0.2.1.tgz' -D ./tmp/promat-release
sha256sum -c ./tmp/promat-release/SHA256SUMS.txt
```
