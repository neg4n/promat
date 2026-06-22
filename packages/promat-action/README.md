# promat-action

Promat Action regenerates Promat-managed badge sections in Markdown files and opens a pull request when generated output changes.

## Usage

```yaml
- uses: actions/checkout@8e8c483db84b4bee98b60c0593521ed34d9990e8 # v6.0.1
  with:
    fetch-depth: 0
    persist-credentials: true

- uses: neg4n/promat@19ba3bc43b203d7d757b2afec7ec58ab55b57acc
  with:
    readme: README.md
```

Pin the full release commit SHA. Version tags exist for immutable releases, not as the secure default pin.

## Inputs

- `token`: GitHub token for API access and pull request creation. Defaults to `${{ github.token }}`.
- `readme`: Path or glob for README files containing Promat badge sections. Defaults to `README.md`.
- `base`: Base branch to open pull requests against. Defaults to the repository default branch.
- `commit-message`: Commit message used for generated badge updates.
- `pr-title`: Pull request title used for generated badge updates.
- `pr-body`: Pull request body text.
- `cache-key-suffix`: Optional suffix to namespace the Promat cache key.

## Outputs

- `changed`: `true` when Promat generated updated README content.
- `pr-url`: URL of the created update pull request, when one was created.

## Drift Policy

- Badge specs are the source of truth.
- Generated badge blocks are owned output.
- If the spec changes, Promat regenerates the section and opens a PR when output changes.
- If a dynamic badge section regenerates differently, Promat opens a PR.
- If a human edits generated content directly and the spec did not change, Promat fails.

Edit the spec, not the owned output.

## DSL

The full Promat DSL specification lives in `packages/parser/SPEC.md`.
