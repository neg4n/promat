# Add an immutable release path for Promat's GitHub Action

This ExecPlan is a living document. The sections `Progress`, `Surprises & Discoveries`, `Decision Log`, and `Outcomes & Retrospective` must be kept up to date as work proceeds.

No `PLANS.md` file exists in this repository as of 2026-04-03. This document must therefore remain fully self-contained and must not rely on any external planning file.

## Purpose / Big Picture

Promat is already implemented as an action-first README automation tool, but its release flow still stops at “commit `dist`, push a tag.” After this change, a maintainer should be able to publish Promat as a proper GitHub Action release that fits GitHub’s immutable release model: create a draft release for a release-specific tag such as `v0.1.0`, attach verifiable assets, publish the draft, and optionally move a separate compatibility tag such as `v0` to the same commit. Consumers should still be told to pin the full commit SHA, but maintainers should gain a secure, repeatable public release process that works with GitHub’s immutable-release protections instead of fighting them.

The user-visible proof is twofold. First, the repository docs should explain the difference between immutable release tags and movable compatibility tags in plain language. Second, the release workflow at `.github/workflows/release-version.yml` should accept a version tag and optional channel tag, build the action bundle, create a draft release with attached assets, publish it, and print the exact commit SHA that downstream repositories should pin.

## Progress

- [x] (2026-04-03 04:03Z) Re-assessed the repository after the pause and confirmed the workspace is still green with `pnpm exec nx run-many -t lint typecheck test build --all --parallel=1 --skipNxCache`.
- [x] (2026-04-03 04:04Z) Confirmed the current release workflow only commits `dist`, pushes a tag, and does not create a GitHub release or model immutable version tags versus movable channel tags.
- [x] (2026-04-03 04:04Z) Verified current GitHub guidance from official docs: immutable releases should be created as drafts first, assets should be attached before publishing, and action repositories should use release-specific tags for immutable releases while keeping movable tags separate from releases.
- [x] (2026-04-03 04:12Z) Updated this ExecPlan and the broader production plan with the chosen immutable-release design for Promat.
- [x] (2026-04-03 04:12Z) Rewrote `.github/workflows/release-version.yml` to support immutable version releases, draft publication, verifiable assets, and optional movable channel tags.
- [x] (2026-04-03 04:12Z) Updated maintainer and consumer docs in `README.md` and `packages/promat-action/README.md`.
- [x] (2026-04-03 04:12Z) Re-ran the uncached workspace validation after the release-flow changes and confirmed the repository remains green.

## Surprises & Discoveries

- Observation: the repository is already functionally green today.
  Evidence: the uncached Nx workspace run completed successfully on 2026-04-03.

- Observation: GitHub’s immutable-release model for actions is more nuanced than simply “make tags immutable.”
  Evidence: official GitHub docs say immutable releases should use release-specific tags such as `v1.0.0`, while movable compatibility tags such as `v1` should not be tied to GitHub releases if you want to keep updating them.

- Observation: Promat’s release flow needed explicit verifiable assets because GitHub’s asset verification does not apply to the auto-generated source archives.
  Evidence: the workflow now packages a `promat-action-<version>.tgz` archive plus checksum and metadata files so maintainers have something concrete to verify with `gh release verify-asset`.

## Decision Log

- Decision: Keep full commit-SHA pinning as the recommended consumption model even after adding immutable releases.
  Rationale: immutable releases improve publisher-side integrity, but commit-SHA pinning is still the strongest consumer-side supply-chain posture for GitHub Actions.
  Date/Author: 2026-04-03 / Codex

- Decision: Model immutable releases with semver-style version tags and separate optional channel tags.
  Rationale: this matches GitHub’s documented action-release pattern and lets Promat support both a secure immutable release object and optional convenience tags such as `v0`.
  Date/Author: 2026-04-03 / Codex

- Decision: Publish a concrete action archive, checksum file, and metadata file as release assets.
  Rationale: those assets make the immutable release independently auditable and fit the `gh release verify-asset` workflow better than relying on GitHub’s generated source archives.
  Date/Author: 2026-04-03 / Codex

## Outcomes & Retrospective

This pass closed the operational gap between Promat’s implementation and its public release story. The repository now has a release workflow that models immutable version releases explicitly, keeps movable channel tags separate, and produces verifiable assets for maintainers. The codebase stayed green after the change, so the remaining work is no longer “design the release path,” but “run the first real release against the remote repository settings.”

## Context and Orientation

This repository is a pnpm and Nx monorepo for Promat. The main files relevant to this task are:

- `.github/workflows/release-version.yml`: the manual release workflow for the GitHub Action.
- `README.md`: the root project documentation that explains the release policy.
- `packages/promat-action/README.md`: the maintainer and consumer docs for the action package itself.
- `package.json`: the root scripts that the release workflow calls.
- `ai/plans/promat-go-to-prod.md`: the broader production-readiness plan that still lists the first public action release as unfinished.

An immutable release on GitHub is a published release whose Git tag and attached assets cannot be changed afterward. GitHub’s current best practice is to create the release as a draft, upload all assets to the draft, and only then publish it. For action repositories, GitHub also recommends using release-specific tags such as `v1.2.3` for immutable releases, while keeping movable tags such as `v1` or `v1.2` separate from releases so they can continue pointing at the latest compatible version.

For Promat, that means the release workflow must produce two related but distinct outputs. The first is an immutable GitHub release for a version tag such as `v0.1.0`. The second is an optional movable channel tag such as `v0` that points at the same commit for convenience but is not itself a GitHub release. Consumers should still be instructed to pin the exact commit SHA printed by the workflow.

## Plan of Work

The first milestone updates the design documents so the release intent is explicit. Extend `ai/plans/promat-go-to-prod.md` so the remaining release milestone no longer just says “cut a release,” but specifically says that the first public release should use GitHub immutable releases with a release-specific tag and optional movable compatibility tags. This keeps the broader production plan aligned with the narrower immutable-release plan.

The second milestone rewrites `.github/workflows/release-version.yml`. Replace the single `tag` input with a release-specific version tag input such as `v0.1.0` and an optional channel tag input such as `v0`. Validate that the version tag does not already exist. Run the existing workspace quality and bundle commands. Commit `packages/promat-action/dist` if it changed, then record the resulting commit SHA. Package verifiable release assets, including at least one archive file and a checksum file, because immutable releases only protect attached assets and GitHub’s `gh release verify-asset` command works on uploaded assets, not the auto-generated source archives. Create the release as a draft first, attach all assets, then publish it. Only after the immutable version release exists should the workflow optionally move the channel tag.

The third milestone updates docs. The root `README.md` should explain that Promat uses immutable GitHub releases for version tags and optional movable channel tags for convenience, while still recommending full commit-SHA pinning as the secure default. `packages/promat-action/README.md` should add a short maintainer-facing release section that explains the same model and shows the relevant verification commands: `gh release verify <tag>` and `gh release verify-asset <tag> <path>`.

The final milestone validates the repository again and records the results in this plan. The acceptance bar is not “a real release was published,” because that requires repository settings and remote side effects. Instead, acceptance means the workflow and docs encode the right model, the workspace remains green, and a maintainer can follow the updated docs to publish an immutable release once the repository setting is enabled.

## Concrete Steps

Run all commands from `/Users/igorklepacki/Desktop/programming/promat`.

Before editing, inspect the current state:

    git status --short --branch
    sed -n '1,240p' .github/workflows/release-version.yml
    sed -n '1,220p' README.md
    sed -n '1,220p' packages/promat-action/README.md

After editing the workflow and docs, run the uncached workspace validation again:

    pnpm exec nx run-many -t lint typecheck test build --all --parallel=1 --skipNxCache

Expected success output includes:

    NX   Successfully ran targets lint, typecheck, test, build for 3 projects

The final docs should mention these maintainer verification commands:

    gh release verify v0.1.0
    gh release verify-asset v0.1.0 ./promat-action-v0.1.0.tgz

## Validation and Acceptance

This task is accepted when all of the following are true.

The repository docs explain immutable version releases and optional movable channel tags in plain language. The release workflow creates a draft release, uploads assets, publishes it, and prints the release commit SHA. The workflow does not treat a movable compatibility tag as an immutable GitHub release. The repository still passes lint, typecheck, test, and build after the workflow/docs changes.

## Idempotence and Recovery

The doc edits and workflow edits are safe to repeat. The workflow itself must be idempotent in the sense that it should refuse to recreate an existing version release tag rather than mutating it. That failure mode is desirable because it protects immutability. If a draft release is created and something fails before publication, the maintainer should be able to delete that draft manually on GitHub and rerun the workflow with the same version tag before immutability is triggered.

## Artifacts and Notes

Initial evidence for this pass:

    git status --short --branch
    ## main...origin/main [ahead 11]
     M ai/plans/release-readiness-pass.md

    pnpm exec nx run-many -t lint typecheck test build --all --parallel=1 --skipNxCache
    NX   Successfully ran targets lint, typecheck, test, build for 3 projects

Final validation evidence:

    pnpm exec nx run-many -t lint typecheck test build --all --parallel=1 --skipNxCache
    NX   Successfully ran targets lint, typecheck, test, build for 3 projects

    git status --short --branch
    ## main...origin/main [ahead 11]
     M .github/workflows/release-version.yml
     M README.md
     M ai/plans/promat-go-to-prod.md
     M ai/plans/release-readiness-pass.md
     M packages/promat-action/README.md
    ?? ai/plans/immutable-action-release-path.md

## Interfaces and Dependencies

The new release workflow in `.github/workflows/release-version.yml` must end with these maintainer-facing concepts present in some form:

- a required immutable version tag input such as `v0.1.0`
- an optional movable channel tag input such as `v0`
- a recorded release commit SHA
- a draft GitHub release that becomes published only after assets are attached
- attached assets that can be checked with `gh release verify-asset`

The existing root scripts in `package.json` must remain usable:

    "release:check": "nx run-many -t lint typecheck test build --all"
    "release:bundle": "nx run promat-action:build"

## Revision Note

Initial version created on 2026-04-03 to resume Promat work after the pause and integrate immutable releases into the action-first release strategy. Updated the same day after the workflow and docs were rewritten so the document now records the chosen asset model, channel-tag model, and final green validation result.
