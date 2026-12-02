# Promat Agent Guidance

Use the repo-local Promat skill at `.agents/skills/promat/SKILL.md` for Promat DSL, integration, workflow, or README automation work.

## Required Checks

- After every AI turn that changes Promat parser behavior, DSL docs, README Promat blocks, or agent guidance, check whether `packages/parser/SPEC.md` needs an update.
- If `packages/parser/SPEC.md` changes, sync it to `.agents/skills/promat/references/spec.md`.
- Before finishing relevant work, verify:

```sh
cmp packages/parser/SPEC.md .agents/skills/promat/references/spec.md
python3 /Users/igorklepacki/.codex/skills/.system/skill-creator/scripts/quick_validate.py .agents/skills/promat
```

- Run parser tests after parser or spec changes.
- Before finishing a change to drift detection, the cache manifest, region splicing, `run()` or `.github/workflows/promat.yml`, follow `.claude/skills/verify-promat-drift/SKILL.md`.
- Keep `packages/promat-action/dist/index.cjs` tracked (`git add -f`); it is the only build output the action ships.
- Keep public README content concise; move agent procedure into `.agents/skills/promat` and maintainer detail into `CONTRIBUTING.md` or `RELEASES.md`.
