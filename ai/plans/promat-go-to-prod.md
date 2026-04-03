# Make Promat's GitHub Action Production-Ready for Badge-Managed READMEs

This ExecPlan is a living document. The sections `Progress`, `Surprises & Discoveries`, `Decision Log`, and `Outcomes & Retrospective` must be kept up to date as work proceeds.

This document lives at `ai/plans/promat-go-to-prod.md`. No repository `PLANS.md` file exists as of 2026-03-06, so this ExecPlan must remain fully self-contained and must not rely on any external planning file.

## Purpose / Big Picture

Promat should become a reliable GitHub Action that manages badge sections inside repository READMEs and opens pull requests when generated badge output changes. A maintainer should be able to add a Promat badge block to a README, run a workflow in that repository, and observe one of three outcomes: no change, an automated pull request with regenerated badge content, or a hard failure when someone manually edited a managed section without changing the Promat spec.

This plan intentionally does not pursue a GitHub App, a hosted service, a standalone CLI, or npm publication in the first production milestone. The first public release is a GitHub Action release, documented for full commit-SHA pinning by consuming repositories.

## Progress

- [x] (2026-03-06 00:00Z) Audited the repository state, local commits, current uncommitted work, and workspace health.
- [x] (2026-03-06 00:00Z) Confirmed current implementation boundaries: parser and core exist, `promat-action` exists, and only badge rendering is implemented.
- [x] (2026-03-06 00:00Z) Collected current failures and release blockers from lint, typecheck, test, and build runs.
- [x] (2026-03-06 00:00Z) Locked product decisions with the maintainer: action-first, per-repo execution, badges-only for v0, strict drift handling, full commit-SHA pinning, PR-opening automation, Rollup retained, GitHub App skipped, no CLI in this plan, no npm publishing in v0, libraries treated as internal support packages, and `dist` committed for releases.
- [x] (2026-03-06 00:00Z) Created `ai/plans/` and saved this ExecPlan as `ai/plans/promat-go-to-prod.md`.
- [x] (2026-03-06 00:00Z) Replaced template-era repository identity and release assumptions with Promat-specific docs, metadata, and release flow.
- [x] (2026-03-06 00:00Z) Made the monorepo green for the chosen action-first release path.
- [x] (2026-03-06 00:00Z) Implemented strict badge-section ownership, drift detection, and PR automation semantics.
- [ ] Cut and document the first public GitHub Action release using an immutable version release tag, attached verifiable assets, and the printed release commit SHA.
- [x] (2026-03-06 00:00Z) Dogfooded the action in this repository against a real managed badge section in `packages/promat-action/README.md`.

## Surprises & Discoveries

- Observation: The repository still presented itself publicly as the old template instead of Promat during the initial audit.
  Evidence: `README.md` began with “Good TypeScript Libraries Template”, and the root `package.json` still used the template name and description.

- Observation: The architecture was already farther along than the public docs suggested.
  Evidence: `ARCHITECTURE.md` described a parser/core/action split, and `packages/promat-action/src/index.ts` already contained manifest hashing, section parsing, badge rendering, and PR creation logic.

- Observation: `promat-action` was blocked at the bundle layer more than the test layer.
  Evidence: `pnpm exec nx run promat-action:test` passed while `pnpm exec nx run promat-action:build` originally failed due to missing Node typings and a Rollup package metadata import failure.

- Observation: The manifest format already stored enough information to support smart drift handling, but the logic was not using it yet.
  Evidence: `SectionManifest` stored `specHash` and `contentHash`, but the previous run path only compared content hashes for dynamic sections.

- Observation: Immutable releases do not eliminate the need for SHA pinning.
  Evidence: GitHub’s release verification model protects published releases and attached assets, but action consumers still get the strongest supply-chain posture by pinning the exact release commit SHA.

## Decision Log

- Decision: The first production surface is the GitHub Action, not a CLI and not a GitHub App.
  Rationale: The maintainer wants repo-local automation without running servers. A per-repo action uses the target repository’s own workflow and token, which is much simpler than a hosted GitHub App.
  Date/Author: 2026-03-06 / Igor + Codex

- Decision: The first production operating model is per-repo execution.
  Rationale: Each repository should run Promat inside its own workflow with its own permissions instead of relying on a central orchestrator.
  Date/Author: 2026-03-06 / Igor + Codex

- Decision: The first production scope is badges only.
  Rationale: A narrow, reliable release is preferable to shipping placeholders or half-supported section types.
  Date/Author: 2026-03-06 / Igor + Codex

- Decision: Unsupported managed section types must fail loudly instead of writing placeholder README content.
  Rationale: Placeholder output is acceptable during prototyping but is not acceptable for a production README management tool.
  Date/Author: 2026-03-06 / Codex

- Decision: Manual edits inside a managed section, when the spec has not changed, are treated as drift and must fail the action.
  Rationale: The maintainer chose strict ownership over convenience.
  Date/Author: 2026-03-06 / Igor + Codex

- Decision: Public documentation must recommend full commit-SHA pinning for consuming repositories.
  Rationale: The maintainer prioritizes supply-chain safety over convenience tags.
  Date/Author: 2026-03-06 / Igor + Codex

- Decision: The first production automation opens pull requests when generated output changes.
  Rationale: This matches the desired hands-off repository management flow better than check-only mode.
  Date/Author: 2026-03-06 / Igor + Codex

- Decision: Keep Rollup rather than switching bundlers in this plan.
  Rationale: The maintainer prefers repairing the current build stack over introducing a new packaging tool.
  Date/Author: 2026-03-06 / Igor + Codex

- Decision: Perform full repository identity cleanup before release.
  Rationale: Shipping Promat while the repo still looks like a template would undermine trust and adoption.
  Date/Author: 2026-03-06 / Igor + Codex

- Decision: `@promat/parser` and `@promat/core` remain internal support packages for this release plan.
  Rationale: They are important implementation modules, but the first public release narrative should stay focused on the GitHub Action.
  Date/Author: 2026-03-06 / Igor + Codex

- Decision: Do not include npm publishing in v0.
  Rationale: The first release vehicle is the GitHub Action repository itself, with a committed `dist` bundle and pinned release commit SHA.
  Date/Author: 2026-03-06 / Igor + Codex

- Decision: Skip GitHub App evaluation in this plan.
  Rationale: The maintainer explicitly rejected carrying the GitHub App path forward for now.
  Date/Author: 2026-03-06 / Igor + Codex

- Decision: Integrate GitHub immutable releases into the first public action release flow.
  Rationale: immutable version releases strengthen the publisher-side integrity story and fit the action-first model, as long as movable compatibility tags stay separate from the immutable version release itself.
  Date/Author: 2026-04-03 / Igor + Codex

## Outcomes & Retrospective

The repository now has the production-ready action baseline described by this plan: Promat-specific docs, a green workspace, strict drift detection, a buildable action bundle, and a self-managed badge example in `packages/promat-action/README.md`. The remaining work is operational release execution: enabling immutable releases in repository settings, choosing a version tag, publishing the immutable release with attached assets, optionally updating a compatibility tag such as `v0`, and publishing the resulting commit SHA for consumers.

## Context and Orientation

This repository is a TypeScript monorepo managed with Nx and pnpm.

- `packages/parser` parses Promat README comment blocks and section specs.
- `packages/core` integrates with the Markdown pipeline and exposes the section callback contract.
- `packages/promat-action` is the GitHub Action layer with rendering, drift policy, cache handling, git commands, and PR orchestration.
- `.github/workflows/ci.yml` and `.github/workflows/release-version.yml` describe CI and release automation.
- `README.md` and `packages/promat-action/README.md` are the public entrypoints for users.

## Plan of Work

Milestone 1 makes the repository honest and green. Replace template-era identity, fix stale CI references, add missing Node typing support, and remove npm-oriented release assumptions.

Milestone 2 makes badge management deterministic and strict. Keep the parser/core/action split, keep Rollup, support only `badges`, enforce drift detection with `specHash` and `contentHash`, and add tests for first adoption, spec changes, dynamic updates, and manual drift failures.

Milestone 3 cuts the first public GitHub Action release. Document full commit-SHA pinning, commit the action bundle in `packages/promat-action/dist`, create an immutable GitHub release for a version tag such as `v0.1.0`, optionally move a compatibility tag such as `v0`, and dogfood the action in this repository against a real managed badge section.

## Concrete Steps

All commands below run from the repository root.

    git status --short --branch
    git log --reverse --oneline origin/main..HEAD
    pnpm exec nx run-many -t lint typecheck test build --all

At the start of release preparation:

    pnpm release:check
    pnpm release:bundle
    git add packages/promat-action/dist
    git status --short packages/promat-action/dist

## Validation and Acceptance

Acceptance requires all of the following:

- The repository clearly presents itself as Promat.
- The workspace passes lint, typecheck, test, and build.
- The action bundle builds successfully with Rollup.
- Managed badge sections regenerate correctly.
- Dynamic changes open pull requests.
- Manual edits inside managed blocks fail as drift.
- Public docs show full commit-SHA pinning.
- The repository contains at least one real managed badge section.

## Idempotence and Recovery

This plan is safe to resume. Milestone 1 can be repeated by re-running the workspace quality commands. Milestone 2 can be repeated by re-running unit tests and README fixture scenarios. Milestone 3 can be repeated by rebuilding `dist`, regenerating the release commit, and updating documented release commit SHAs in examples.

## Artifacts and Notes

Current repo audit evidence:

    git status --short --branch
    ## main...origin/main [ahead 7]

Current validation evidence after implementation:

    pnpm exec nx run-many -t lint typecheck test build --all --parallel=1
    NX   Successfully ran targets lint, typecheck, test, build for 3 projects

## Interfaces and Dependencies

The first production release keeps the current README block syntax.

    <!-- promat:spec:badges <section-id> [dynamic=true] -->
    <!-- promat:begin:badges <section-id> -->
    <!-- promat:end:badges <section-id> -->

The section key remains `<sectionType>:<sectionId>`.

The action keeps the manifest model used in `packages/promat-action/src/index.ts`:

    type SectionManifest = Readonly<{
      dynamic: boolean
      specHash: string
      contentHash: string
    }>

`specHash` must be meaningful in production logic. `packages/promat-action/src/index.ts` remains the action orchestration entry point, and `packages/promat-action/rollup.config.js` remains the bundler entry point.

## Revision Note

Initial draft created on 2026-03-06 from a repository audit plus maintainer preference decisions. Updated the same day after implementation to reflect the completed workspace hardening, drift-policy rollout, docs rewrite, and dogfooding pass.
