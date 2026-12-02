---
name: verify-promat-drift
description: Check Promat's drift protocol (hand-edit detection, recorded manifest, update PRs) against every ordering of runs, PR merges, spec edits, hand edits and year rollovers across several README files. Use before finishing any change to drift detection, the cache manifest, region splicing, run() orchestration, the reusable workflow, or the SPEC.md rules on ownership and drift.
---

# Verify the Promat drift protocol

Tests check the cases someone wrote down. This check walks **every** order of events up to a bound and calls the real drift code at each step, so it finds the orderings nobody thought of: a stale PR merged after a newer one, two runs overlapping, a spec pushed while a run is in flight.

## The promises

| Property | In one sentence | Harm when broken |
|---|---|---|
| `NoFalseDrift` | A run fails with "edited directly" only when a person edited a managed region by hand. | Promat blocks every later refresh of every README in the run, for something nobody did. |
| `PrTouchesOnlyRegions` | An update PR changes only managed regions; every other byte matches the `main` it was opened on. | Merging a Promat PR silently undoes someone's edit to the spec or the surrounding text. |
| `DetectsHandEdits` | (Sanity, not a rule.) Some ordering does catch a real hand edit. | If this stops being reachable, a pass of the other two is meaningless. |

These are the SPEC.md promises in §1.2 ("Promat changes only these lines; the rest of the file is left byte-for-byte intact") and §1.3 (ownership and drift).

## Does your change touch it?

Run the check if the diff touches any of these:

- `packages/promat-action/src/index.ts`: `evaluatePromatFile`, `findManagedDrift`, `recordSections`, `buildSectionManifest`, `generateMarkdown`, `spliceManagedRegions`, `locatePromatSections`, `maskFencedCode`, `MANIFEST_VERSION`, `MAX_RECORDED_HASHES`, or the cache, drift, write and PR steps of `run()`.
- `packages/promat-action/src/sections.ts` (rendered output feeds the hashes).
- `packages/core/src/remark-promat.ts`, `packages/parser/src/*` (how specs and regions are read).
- `.github/workflows/promat.yml` (checkout, concurrency, how the action is called).
- `packages/parser/SPEC.md` §1.2, §1.3 or §5.

To see whether covered code moved since the last confirmation:

```sh
git log --oneline 7853444..HEAD -- packages/promat-action/src packages/core/src packages/parser/src .github/workflows/promat.yml
```

## Run it

```sh
pnpm exec vitest run --config vitest.config.ts --project promat-action-verify --silent=false
```

It takes under a second and uses the repo's own Vitest 5.1.2 and Node, so there is nothing to install. The model is `packages/promat-action/verify/drift-protocol.check.ts`, registered as the `promat-action-verify` project in `vitest.config.ts`. It is not part of `pnpm test` or CI, because the known findings below are real bugs and would turn CI red.

Each property prints `holds over N states` or its shortest counterexample as numbered steps, for example:

```
NoFalseDrift / spec edits: "README.md" was last written by promat, yet the run failed as a hand edit
  0. start: every README has an empty region, no cache
  1. run 1 starts (checks out main, restores the newest cache)
  2. run 1 opens an update PR for README.md, packages/parser/README.md
  3. you edit the spec in README.md and push to main
  ...
```

## Baseline at 7853444

`Tests 4 passed | 3 expected fail (7)`. The expected failures are known findings in the current code, listed in `KNOWN_FINDINGS`:

1. **`NoFalseDrift / spec edits`: a stale PR merged after a spec edit is reported as a hand edit.** Run 1 opens a PR for spec A. You change the spec to B. Run 2 opens a second PR for B and records only B's output. You merge run 1's PR: git merges it cleanly, because the spec lines and the region lines do not touch (checked with real git). Run 3 sees spec B over A's output, which is in no record for B, and fails. Every later run fails the same way until the spec changes again, because a failing run never saves the cache. Cause: `findManagedDrift` only accepts content recorded under the *current* spec hash.
2. **`NoFalseDrift / overlapping runs`: two overlapping runs across New Year lose a recorded output.** Run 1 starts in 2025, run 2 starts in 2026, and both restore the same manifest. Each saves its own output, and the later save replaces the earlier one. Merging run 1's PR then fails run 3. Rare: it needs overlapping runs (the caller workflow has no `concurrency` group) and a stale PR whose output differs, which only the year does today.
3. **`PrTouchesOnlyRegions / spec edits`: a PR opened during a spec push reverts the spec.** `run()` computes whole files from the job's checkout, then branches from the newest `origin/<base>` (`git fetch` / `checkout -B`) and writes those whole files over it. Anything pushed to that file during the run, such as a spec edit, is reverted in the PR.

`it.fails` keeps the suite green on this baseline and prints each counterexample. If a known finding starts passing, the code changed: confirm the fix and move it out of `KNOWN_FINDINGS`. Never add a new violation to `KNOWN_FINDINGS` to make the run pass; report it.

## Real bug or modeling error?

A new counterexample is a real bug until shown otherwise. Replay it step by step against the code before you believe or dismiss it:

- Rendering, hashing, drift detection and the recorded manifest **are the real code**: `generateMarkdown`, `evaluatePromatFile` and `parsePromatSections` from `src/index.ts`.
- **Modeled by hand**, and so where a modeling error can hide:
  - `finishRun` mirrors `run()`: evaluate the files in glob order, throw on the first drift before `saveCache`, persist `{...cached.files, [file]: record}`, open one PR per run.
  - The cache keeps only its newest manifest, since restore by prefix returns the newest entry.
  - `mergeDoc` is a field-level three-way merge: spec and region conflict only with themselves.
  - Runs, PRs and hand edits are atomic steps.

  If a trace depends on one of these, check that piece against `src/index.ts`, `.github/workflows/promat.yml`, or real git in a scratch repo.

A pass covers only the bounds.

## Bounds and what is left out

- **Scenarios** (`SEQUENTIAL`, `OVERLAPPING`, `SPEC_EDITS`), each over 2 README files (`README.md`, `packages/parser/README.md`) and at most 3 runs:
  - `SEQUENTIAL`: at most 1 run at a time, 1 hand edit, 1 year rollover, no spec edits.
  - `OVERLAPPING`: as `SEQUENTIAL`, but 2 runs may overlap and there are no hand edits.
  - `SPEC_EDITS`: as `SEQUENTIAL`, but 1 spec edit and no hand edits.
- **One section type:** a single `license` section per file. The year is the only external input that changes output; badges and contributors render the same for the same spec.
- **Not modeled:**
  - Cache misses and evictions. They only skip the check, as SPEC.md §1.3 says.
  - `MAX_RECORDED_HASHES` (20). It would need 21 distinct outputs for one spec, and only the year varies.
  - License-file bumping.
  - Several callers with different `readme` inputs. They get separate cache prefixes.
  - PR closing, and merge conflicts beyond field level.
  - Branch names and API failures.

To widen a scenario, raise its bounds in `drift-protocol.check.ts` and keep a full run under about 10 seconds.

## When a change is intended

- If you change the protocol on purpose, update the model in the same change, and keep every action pointing at the code it mirrors. Then run the check, show a property failing on a scratch break, revert the break, and confirm the baseline.
- Scratch breaks that must fail:
  - Drop the `previous.contentHashes` line in `recordSections`: `NoFalseDrift / sequential` fails.
  - Make `findManagedDrift` never report: `DetectsHandEdits` fails.
  - Splice from `region.begin` instead of `region.begin + 1` in `spliceManagedRegions`: `PrTouchesOnlyRegions` fails in every scenario.
- Then update the sync commit above (`7853444`) and the baseline, but **only after confirming** that the model describes the code at the new commit.

## Keep the rest in sync too

The drift check covers ordering. Spec ↔ code ↔ docs sync is covered by ordinary checks; run them with it:

```sh
pnpm release:check                                                          # lint, typecheck, tests, build
cmp packages/parser/SPEC.md .agents/skills/promat/references/spec.md        # skill copy of the spec
```

- `packages/promat-action/test/index.test.ts` renders every SPEC.md example and checks that the root README is regenerated unchanged.
- `packages/promat-action/test/manifest.test.ts` checks:
  - every `core.getInput` name is declared in `action.yml`;
  - the reusable workflow forwards exactly the action's inputs.
- After any change to the bundle, `packages/promat-action/dist/index.cjs` must be rebuilt and committed with `git add -f`.
