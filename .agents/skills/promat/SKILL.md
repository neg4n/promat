---
name: promat
description: Use when integrating Promat into repositories, adding or reviewing Promat-managed Markdown/README sections, maintaining Promat DSL docs, syncing parser specifications, or debugging Promat GitHub Action workflows, drift detection, badge generation, and secure action pinning.
---

# Promat

Use this skill for Promat authoring and integration work.

## Start Here

- Read `references/spec.md` when authoring or reviewing Promat DSL blocks.
- Read `references/integration.md` when adding Promat to another repository or reviewing workflow security.
- Treat `packages/parser/SPEC.md` as the source of truth for DSL syntax in this repository.
- Treat `references/spec.md` as a generated copy for agents; do not hand-edit it.
- To render a README before pushing, use the Preview Locally snippet in `packages/promat-action/README.md`. Never fill a region by hand.

## Integration Workflow

1. Inspect the target repository README and workflows before editing.
2. Add or update Promat spec blocks; edit specs, not generated regions.
3. Add a job that calls the reusable workflow `neg4n/promat/.github/workflows/promat.yml`, pinned to a full release commit SHA.
4. Use least-privilege workflow permissions.
5. Avoid running write-token automation on untrusted pull request code.
6. Preserve strict drift behavior: direct edits inside generated regions should fail.
7. For `script` sections, keep the output a function of the context (no clocks or randomness) and remember a release-dependent block opens a PR on every release.
8. Add a `maintenance-complete` card only when the owner says the project is complete and names the page `href` links to. Never invent the link.
9. For a coverage badge, call `neg4n/promat/.github/workflows/coverage.yml` from a job that `needs` the test job, runs only when `github.ref == 'refs/heads/main'`, and alone holds `contents: write`. The test job uploads the Istanbul `coverage-summary.json` as an artifact. Show the figure with a `coverage|repository=owner/repo` badge line. See `references/integration.md`.
10. For a command-line package use an `install` section with `global=true`. Set `allowBuild` only to dependencies the owner confirms need their build script, and list in `managers` only the managers whose command gives a working install.

## Promat Repository Maintenance

- After changing `packages/parser/SPEC.md`, sync `references/spec.md` from it.
- After changing parser behavior or DSL docs, run parser tests and skill validation.
- Keep `packages/promat-action/dist/index.cjs` tracked (`git add -f`); it is the only build output the action ships.
- Keep root `README.md` concise; move agent procedure into this skill and maintainer detail into `CONTRIBUTING.md` or `RELEASES.md`.
- The current public release pin is the `uses:` line in the root README's Setup block. A `script` section renders it from the latest release tag, and `readme.yml` refreshes it after every release; never hard-code a release SHA elsewhere.
- The root `action.yml` is the only action manifest; it points at `packages/promat-action/dist/index.cjs`.

## Validation

Run from the Promat repo when relevant:

```sh
cmp packages/parser/SPEC.md .agents/skills/promat/references/spec.md
python3 /Users/igorklepacki/.codex/skills/.system/skill-creator/scripts/quick_validate.py .agents/skills/promat
pnpm release:check
pnpm release:bundle
```
