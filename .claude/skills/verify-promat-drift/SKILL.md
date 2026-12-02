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

- `packages/promat-action/src/index.ts`: `evaluatePromatFile`, `findManagedDrift`, `recordSections`, `mergeManifestFiles`, `buildSectionManifest`, `generateMarkdown`, `spliceManagedRegions`, `locatePromatSections`, `maskFencedCode`, `MANIFEST_VERSION`, `MAX_RECORDED_HASHES`, or the cache, drift, write and PR steps of `run()`.
- `packages/promat-action/src/sections.ts` (rendered output feeds the hashes).
- `packages/core/src/remark-promat.ts`, `packages/parser/src/*` (how specs and regions are read).
- `.github/workflows/promat.yml` (checkout, concurrency, how the action is called).
- `packages/parser/SPEC.md` §1.2, §1.3 or §5.

To see whether covered code moved since the last confirmation:

```sh
git log --oneline d0c357a..HEAD -- packages/promat-action/src packages/core/src packages/parser/src .github/workflows/promat.yml
```

## Run it

```sh
pnpm exec vitest run --config vitest.config.ts --project promat-action-verify --silent=false
```

It takes about 12 seconds (most of it the combined scenario) and uses the repo's own Vitest 5.1.2 and Node, so there is nothing to install. The model is `packages/promat-action/verify/drift-protocol.check.ts`, registered as the `promat-action-verify` project in `vitest.config.ts`. It is not part of `pnpm test` or CI, to keep CI fast; run it on every change that touches the covered code.

Each property prints `holds over N states` or its shortest counterexample as numbered steps, for example:

```
NoFalseDrift / spec edits: "README.md" was last written by promat, yet the run failed as a hand edit
  0. start: every README has an empty region, no cache
  1. run 1 starts (checks out main, restores the newest cache)
  2. run 1 opens an update PR for README.md, packages/parser/README.md
  3. you edit the spec in README.md and push to main
  ...
```

## Baseline at d0c357a

`Tests 9 passed (9)`: both properties hold in every scenario, and `DetectsHandEdits` is reached. `KNOWN_FINDINGS` is empty.

History: at 7853444 the check found three bugs. All three were fixed in d0c357a, and each would show up again as a counterexample if reintroduced:

1. A stale PR merged after a spec edit was reported as a hand edit, because records were kept per spec. Records now keep every output for the section across spec edits (manifest v3).
2. Overlapping runs replaced each other's saved records. `run()` now restores the newest manifest again and merges it in with `mergeManifestFiles` before saving, and `promat.yml` serialises jobs with a `concurrency` group.
3. A PR opened while someone pushed reverted that push, because `run()` read an old checkout and wrote whole files onto a newer base. `run()` now fetches the base and runs `checkout -B` before reading any README.

If a new violation appears, report it with its trace. Add it to `KNOWN_FINDINGS` (which turns it into an expected failure) only when the user decides to ship with it, never to make a run pass.

## Real bug or modeling error?

A new counterexample is a real bug until shown otherwise. Replay it step by step against the code before you believe or dismiss it:

- Rendering, hashing, drift detection and the recorded manifest **are the real code**: `generateMarkdown`, `evaluatePromatFile` and `parsePromatSections` from `src/index.ts`.
- **Modeled by hand**, and so where a modeling error can hide:
  - `finishRun` mirrors `run()`:
    - read every file at the run's base commit;
    - evaluate the files in glob order, throwing on the first drift before `saveCache`;
    - merge the newest saved manifest in with the real `mergeManifestFiles`, then save;
    - open one PR per run, based on that same commit.
  - The cache keeps only its newest manifest, since restore by prefix returns the newest entry.
  - `mergeDoc` is a field-level three-way merge: spec and region conflict only with themselves.
  - Runs, PRs and hand edits are atomic steps.

  If a trace depends on one of these, check that piece against `src/index.ts`, `.github/workflows/promat.yml`, or real git in a scratch repo.

A pass covers only the bounds.

## Bounds and what is left out

- **Scenarios**, each over 2 README files (`README.md`, `packages/parser/README.md`):
  - `SEQUENTIAL`: at most 1 run at a time, 1 hand edit, 1 year rollover, no spec edits.
  - `OVERLAPPING`: as `SEQUENTIAL`, but 2 runs may overlap and there are no hand edits.
  - `SPEC_EDITS`: as `SEQUENTIAL`, but 1 spec edit and no hand edits.
  - `COMBINED`: 4 runs, 2 may overlap, 1 spec edit, 1 hand edit, 1 year rollover (160,677 states).
  - `SEQUENTIAL`, `OVERLAPPING` and `SPEC_EDITS` allow at most 3 runs.
  - `OVERLAPPING` and `COMBINED` stand for the action used directly; `promat.yml` itself no longer overlaps.
- **One section type:** a single `license` section per file. The year is the only external input that changes output; badges and contributors render the same for the same spec.
- **Not modeled:**
  - Cache misses and evictions. They only skip the check, as SPEC.md §1.3 says.
  - `MAX_RECORDED_HASHES` (20). It would need 21 distinct outputs for one spec, and only the year varies.
  - License-file bumping.
  - Several callers with different `readme` inputs. They get separate cache prefixes.
  - The moment between the second restore and the save: two saves in the same instant can still drop one record.
  - PR closing, and merge conflicts beyond field level.
  - Branch names and API failures.

To widen a scenario, raise its bounds in `drift-protocol.check.ts` and keep a full run under about 20 seconds.

## When a change is intended

- If you change the protocol on purpose, update the model in the same change, and keep every action pointing at the code it mirrors. Then run the check, show a property failing on a scratch break, revert the break, and confirm the baseline.
- Scratch breaks that must fail (edit `packages/promat-action/src/index.ts`, run, then restore the file):
  - In `mergeManifestFiles`, `return ours` first: `NoFalseDrift / overlapping runs` and `/ combined` fail.
  - Do that **and** replace `previous ? previous.contentHashes : current ? [current.contentHash] : []` in `recordSections` with `current ? [current.contentHash] : []`: `NoFalseDrift` fails in every scenario. Either change alone is masked by the other: the merge restores what the record dropped.
  - In `findManagedDrift`, replace the `!previous.contentHashes.includes(...)` condition with `false`: `DetectsHandEdits` fails.
  - In `spliceManagedRegions`, splice from `region.begin` instead of `region.begin + 1`: every test fails.
- The PR fix (branch before reading) lives in the order of steps in `run()`, which the model mirrors but does not execute. `packages/promat-action/test/manifest.test.ts` guards that order and the `concurrency` group.
- Then update the sync commit above (`d0c357a`) and the baseline, but **only after confirming** that the model describes the code at the new commit.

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
