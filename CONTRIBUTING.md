# Contributing

Promat is a pnpm and Nx monorepo. The public v0 surface is the GitHub Action in `packages/promat-action`.

## Workflow

1. Run `pnpm install`.
2. Create a branch from `main`.
3. Use conventional commits (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`). Nx Release uses them for versioning.
4. Keep the local suite green:

```sh
pnpm release:check
pnpm release:bundle
```

5. Open a PR. CI runs lint, typecheck, test and build on Node 24 and checks that the skill spec copy matches `packages/parser/SPEC.md`.

## Package Targets

Use package targets when narrowing feedback:

```sh
pnpm exec nx run parser:test
pnpm exec nx run core:test
pnpm exec nx run promat-action:test
pnpm exec nx run promat-action:build
```

## Parser Spec And Skill Sync

- `packages/parser/SPEC.md` is the source of truth for Promat DSL syntax.
- `.agents/skills/promat/references/spec.md` is a synced agent reference.
- If parser behavior or DSL docs change, sync the skill reference and validate it:

```sh
cmp packages/parser/SPEC.md .agents/skills/promat/references/spec.md
python3 /Users/igorklepacki/.codex/skills/.system/skill-creator/scripts/quick_validate.py .agents/skills/promat
```

## Releases

Merges to `main` run the action release workflow. The release flow versions only `promat-action`, commits the rebuilt `dist/index.cjs` bundle, tags it, and publishes a GitHub release whose notes include the commit SHA consumers should pin.

Do not add npm publishing back to the v0 release path unless the release model is intentionally changed.
