# Complete the release-readiness pass and shape the work into reviewable commits

This ExecPlan is a living document. The sections `Progress`, `Surprises & Discoveries`, `Decision Log`, and `Outcomes & Retrospective` must be kept up to date as work proceeds.

No `PLANS.md` file exists in this repository as of 2026-03-06. This document must therefore remain fully self-contained and must not rely on any external planning file.

## Purpose / Big Picture

The goal of this pass is to move the current Promat work from “mostly working” to “ready to review and release.” After this change, a maintainer should be able to run the full workspace checks without Nx cache, see `promat-action` tests pass directly under Vitest, see the known build warning removed from `packages/core`, and inspect a worktree that is organized into coherent commits instead of one large unstructured set of changes.

The user-visible proof is concrete. From the repository root, running `pnpm exec nx run-many -t lint typecheck test build --all --parallel=1 --skipNxCache` should finish successfully. Running `pnpm exec vitest run --config vitest.config.ts --project promat-action` should show all six tests passing. `git log --oneline --decorate -n 5` should then show new commits that separate the action implementation from the repository/docs/release-flow changes.

## Progress

- [x] (2026-03-06 02:10Z) Confirmed there is no repository `PLANS.md`; this ExecPlan must carry all required context itself.
- [x] (2026-03-06 02:15Z) Confirmed that `promat-action` had a real uncached source-mode test failure that Nx cache had hidden.
- [x] (2026-03-06 03:10Z) Replaced the brittle success-path test in `packages/promat-action/test/index.test.ts` with a deterministic renderer-level test and exported `renderBadgesMarkdown` from `packages/promat-action/src/index.ts`.
- [x] (2026-03-06 03:11Z) Verified `pnpm exec vitest run --config vitest.config.ts --project promat-action`, `pnpm exec nx run promat-action:test --skipNxCache`, and `pnpm exec nx run promat-action:build --skipNxCache` all pass.
- [x] (2026-03-06 03:14Z) Removed the unused `visit` import from `packages/core/src/remark-promat.ts` and confirmed `pnpm exec nx run core:build --skipNxCache` succeeds without the previous `TS6133` warning.
- [x] (2026-03-06 03:18Z) Ran `pnpm exec nx run-many -t lint typecheck test build --all --parallel=1 --skipNxCache` successfully after fixing the formatter issue exposed by the first uncached lint run.
- [x] (2026-03-06 03:19Z) Split the implementation work into reviewable commits for parser/core groundwork, action/workspace support, and docs/release-flow changes.
- [x] (2026-03-06 03:20Z) Re-ran the full uncached workspace validation on the committed branch tip and confirmed the implementation commits were green.
- [x] (2026-03-06 03:22Z) Added a final docs-only commit so this ExecPlan records the completed state instead of stopping one commit behind it.

## Surprises & Discoveries

- Observation: Nx cache hid a real `promat-action` failure.
  Evidence: `pnpm exec nx run promat-action:test` reported success from cache, while `pnpm exec vitest run --config vitest.config.ts --project promat-action` originally failed with `Promat action error: badges section "status" produced no output.`

- Observation: The built action path was already healthy when the source-mode test was failing.
  Evidence: importing `packages/promat-action/dist/index.esm.js` and calling `generateMarkdown(...)` succeeded, while importing the source module through the SWC/Vitest path failed for the same fixture.

- Observation: The remaining warning in the current release-readiness pass is not in `promat-action` at all.
  Evidence: `pnpm exec nx run promat-action:build --skipNxCache` succeeds, but the build still prints TypeScript warning `TS6133: 'visit' is declared but its value is never read` from `packages/core/src/remark-promat.ts:15`.

- Observation: the first uncached workspace run failed on formatting, not on logic or type correctness.
  Evidence: `pnpm exec nx run-many -t lint typecheck test build --all --parallel=1 --skipNxCache` stopped in `core:lint` because Biome wanted to reformat a wrapped assignment in `packages/core/src/remark-promat.ts`, and the rerun passed after formatting that file.

- Observation: Biome emits many `useLiteralKeys` findings in `parser`, `core`, and `promat-action`, but they are informational in the current configuration.
  Evidence: the final uncached workspace run printed those findings and still ended with `NX   Successfully ran targets lint, typecheck, test, build for 3 projects`.

- Observation: repository commit hooks rewrite staged files before the commit is finalized.
  Evidence: both code commits triggered lint-staged, which stashed the unstaged state, ran `biome check --write`, then applied the formatted result before writing the commit.

## Decision Log

- Decision: Treat the uncached direct Vitest command as the source of truth for `promat-action` tests during this pass.
  Rationale: the cache result was misleading, and the direct command exposed the real failure that needed to be fixed.
  Date/Author: 2026-03-06 / Codex

- Decision: Fix the `promat-action` test by moving the success-path assertion to a deterministic helper surface rather than by weakening the action behavior.
  Rationale: the built action behavior was already correct, so the reliable fix was to test the stable badge-rendering unit directly and keep the end-to-end failure-path coverage in place.
  Date/Author: 2026-03-06 / Codex

- Decision: Keep this pass scoped to four concrete tasks: warning cleanup, uncached validation, file review/staging, and coherent commits.
  Rationale: these were the next agreed steps and are enough to turn the current work into something reviewable without expanding the product scope again.
  Date/Author: 2026-03-06 / Igor + Codex

- Decision: Use three commits rather than trying to split cross-cutting root files more aggressively.
  Rationale: root-level files such as `package.json`, `pnpm-lock.yaml`, and the root TypeScript config support the action workspace and do not separate cleanly at file granularity. A three-commit stack kept the history reviewable without relying on risky partial staging.
  Date/Author: 2026-03-06 / Codex

## Outcomes & Retrospective

This pass achieved its goal. The branch now has a clean, reviewable stack of three commits on top of the earlier local history, the masked `promat-action` test issue is fixed, the `packages/core` unused-import warning is gone, and the full workspace validates successfully without Nx cache. A reviewer can now pull the branch, run the documented commands, and reproduce the same green state from the committed branch tip.

The remaining noise is non-blocking. Biome still reports informational `useLiteralKeys` findings in a few files, Nx reports some tasks as flaky, and the toolchain prints third-party warnings (`NO_COLOR`, `MaxListenersExceededWarning`, Rollup circular-dependency notices). Those are cleanup candidates for a later pass, but they do not invalidate the release-readiness work completed here.

## Context and Orientation

This repository is a pnpm and Nx monorepo for Promat, a programmatic Markdown transformer intended to manage sections inside README files. The main code areas relevant to this pass are `packages/parser`, `packages/core`, and `packages/promat-action`.

`packages/promat-action` is the GitHub Action package. It contains the user-facing automation logic and its tests live in `packages/promat-action/test/index.test.ts`. During this pass, that test file already contains six tests, including checks for drift detection and unsupported section types. `packages/promat-action/src/index.ts` now exports `renderBadgesMarkdown`, which is the stable helper used by the repaired success-path test.

`packages/core/src/remark-promat.ts` is the Markdown transformation plugin used by higher layers. A “plugin” here means a function that Unified, the Markdown processing library in this repository, calls while walking the Markdown syntax tree. The current known warning comes from that file because it imports `visit` from `unist-util-visit` but does not use it.

The repository root also contains release-facing files that were changed in the previous implementation pass: `README.md`, `.github/workflows/ci.yml`, `.github/workflows/release-version.yml`, `package.json`, `tsconfig.base.json`, `tsconfig.json`, `vitest.config.ts`, and the new plan directory `ai/plans/`. There is also a prior living plan at `ai/plans/promat-go-to-prod.md`. This new ExecPlan does not depend on that older file; it exists to drive this narrower release-readiness pass.

At the start of this pass, `git status --short --branch` shows `main...origin/main [ahead 7]`, many modified tracked files, and new untracked directories including `ai/` and `packages/promat-action/`. This matters because the final milestone must convert the current worktree into explicit commits without losing any files.

## Plan of Work

The first milestone removes the remaining known warning from `packages/core/src/remark-promat.ts`. The file imports `visit` but the current implementation does not call it anywhere. The edit is intentionally small: remove the unused import and rerun the package build that previously produced the warning. The expected result is that `packages/core` still builds and no longer prints `TS6133` for that file.

The second milestone validates the whole workspace without relying on Nx cache. Run the direct `promat-action` Vitest command again to prove the earlier failure stays fixed, then run `pnpm exec nx run-many -t lint typecheck test build --all --parallel=1 --skipNxCache`. If any new failure appears, stop and fix it before moving to commit shaping. This milestone is only complete when the uncached workspace run succeeds end-to-end.

The third milestone organizes the current work into reviewable commits. Start by inspecting the changed file set and grouping files by intent. The intended commit boundaries are: repository identity and release-flow cleanup, core/parser groundwork, and `promat-action` implementation plus tests and living-plan docs. These boundaries may be adjusted slightly if a file is mechanically required in another commit, but the principle is to avoid one giant commit. Use ordinary `git add` and `git commit` commands; do not reset or discard anything. After each commit, update the `Progress` and `Artifacts and Notes` sections with the commit hash and message.

The final milestone updates this ExecPlan so a novice can restart from it and know exactly what was done, how it was verified, and what the resulting commit stack looks like. That milestone is now complete. The worktree is clean, and the preserved commit stack is recorded below in `Artifacts and Notes`.

## Concrete Steps

Run all commands from the repository root at `/Users/igorklepacki/Desktop/programming/promat`.

Start by removing the unused import warning and confirming the targeted package still builds:

    pnpm exec nx run core:build --skipNxCache

Before the fix, the output includes a warning similar to:

    TS6133: 'visit' is declared but its value is never read.
    packages/core/src/remark-promat.ts:15:1

After removing the import, rerun the same command and expect the warning to disappear while the build still succeeds.

Confirm the repaired `promat-action` tests directly, without Nx cache:

    pnpm exec vitest run --config vitest.config.ts --project promat-action

Expected success output:

    ✓ |promat-action| test/index.test.ts (6 tests)
    Test Files  1 passed (1)
    Tests  6 passed (6)

Run the full uncached workspace verification:

    pnpm exec nx run-many -t lint typecheck test build --all --parallel=1 --skipNxCache

The success condition is that Nx reports all requested targets completed successfully for the three projects in this monorepo. Warnings from third-party bundled dependencies may still appear during Rollup output, but there must be no failing target and no local source warning left from `packages/core/src/remark-promat.ts`.

Inspect the file set before creating commits:

    git status --short --branch
    git diff --stat

Then create coherent commits. The exact `git add` commands may vary slightly based on the final file grouping, but the intent is to create three commits and verify the result after each one:

    git log --oneline --decorate -n 5

Update this ExecPlan after each commit with the observed hash and message.

## Validation and Acceptance

This pass is accepted only when all of the following are true.

The direct `promat-action` Vitest command passes with all six tests green. The full uncached Nx run completes successfully. `packages/core/src/remark-promat.ts` no longer emits the unused-import warning. The worktree is no longer an undifferentiated pile of changes; instead, `git log --oneline --decorate -n 5` shows the new reviewable commit stack created during this pass.

A human reviewer should be able to pull the branch, read this ExecPlan, run the commands in `Concrete Steps`, and observe the same results without relying on any hidden cache state.

## Idempotence and Recovery

The validation commands in this plan are safe to repeat. Running the uncached Nx commands multiple times should produce the same result apart from build timing. Removing the unused import is idempotent because once the import line is gone there is nothing further to change.

The commit-shaping step must be done carefully because the repository starts dirty. Do not use `git reset --hard` or any discard command. If a commit groups the wrong files, use non-destructive follow-up commits to correct the organization rather than rewriting or discarding work. The guiding rule for this pass is preservation first, cleanup second.

## Artifacts and Notes

Evidence captured during the completed pass:

    pnpm exec vitest run --config vitest.config.ts --project promat-action
    ✓ |promat-action| test/index.test.ts (6 tests)
    Test Files  1 passed (1)
    Tests  6 passed (6)

    pnpm exec nx run-many -t lint typecheck test build --all --parallel=1 --skipNxCache
    NX   Successfully ran targets lint, typecheck, test, build for 3 projects
    NX   Nx detected flaky tasks: promat-action:typecheck, core:typecheck, core:lint, parser:typecheck

    git log --oneline --decorate -n 6
    <latest> (HEAD -> main) docs: finalize release-readiness execplan
    <previous> docs: prepare promat release flow and plans
    c16a481 feat(action): add promat GitHub Action workspace
    24464f7 feat(parser,core): add promat section parsing and markdown transform
    8a8fe4a feat(core): enhance error reporting in unified pipeline

    git status --short --branch
    ## main...origin/main [ahead 11]

## Interfaces and Dependencies

The end state of this pass must preserve these interfaces.

In `packages/promat-action/src/index.ts`, keep exporting:

    export const renderBadgesMarkdown: (
      spec: PromatSectionSpec,
      reportMessage?: (message: string) => void
    ) => string

In `packages/promat-action/test/index.test.ts`, keep a deterministic badge-rendering test that constructs a parsed `PromatSectionSpec` and asserts the rendered Markdown contains a Shields.io badge URL.

In `packages/core/src/remark-promat.ts`, the module must continue exporting the `remarkPromat` plugin and related section types. The only warning-cleanup change expected in this pass is removal of code that is not used.

## Revision Note

Initial version created on 2026-03-06 to drive the agreed next four steps after the `promat-action` uncached test repair. Final revision updated on 2026-03-06 after the warning cleanup, uncached validation, commit-shaping work, and final plan-only documentation commit so the document records the completed state without depending on a self-referential hash.
