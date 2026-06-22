# Promat Integration Security Guide

Use this reference when adding Promat to another repository or reviewing Promat workflow security.

## Secure Defaults

- Pin Promat by full release commit SHA, not by tag.
- Current public release pin: `19ba3bc43b203d7d757b2afec7ec58ab55b57acc`.
- Pin third-party workflow actions by full commit SHA.
- Grant only required permissions: `contents: write` and `pull-requests: write`.
- Do not use `permissions: write-all`.
- Avoid running write-token Promat jobs on untrusted pull request code.
- Prefer `workflow_dispatch`, scheduled maintenance, or trusted `push` to the default branch.
- Keep `fetch-depth: 0` so Promat can work with repository history.
- Keep `persist-credentials: true` when Promat must push an update branch.

## Ready Workflow

```yaml
name: Refresh README badges

on:
  push:
    branches: [main]
  workflow_dispatch:

jobs:
  promat:
    runs-on: ubuntu-latest
    permissions:
      contents: write
      pull-requests: write
    steps:
      - uses: actions/checkout@8e8c483db84b4bee98b60c0593521ed34d9990e8 # v6.0.1
        with:
          fetch-depth: 0
          persist-credentials: true

      - uses: neg4n/promat@19ba3bc43b203d7d757b2afec7ec58ab55b57acc
        with:
          readme: README.md
```

## README Authoring

- Add Promat specs in HTML comments.
- Keep generated regions between `promat:begin` and `promat:end`.
- Edit the spec when content should change.
- Do not manually edit generated regions; Promat treats that as drift.
- Read `spec.md` for the complete DSL syntax.

## Review Checklist

- Workflow uses full SHAs for `actions/checkout` and `neg4n/promat`.
- Workflow is not triggered by untrusted pull request code with write permissions.
- README has matching `promat:spec`, `promat:begin`, and `promat:end` markers.
- Section IDs are stable and descriptive.
- Generated badge output is not hand-edited.
