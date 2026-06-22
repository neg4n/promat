# Promat

Programmatic Markdown sections for repositories that want generated README content without giving up reviewable Markdown.

<!-- promat:spec:badges status dynamic=true
static|label=Promat|message=Action-first|href=https://github.com/neg4n/promat
static|label=Scope|message=Badges-v0|href=https://github.com/neg4n/promat
-->

<!-- promat:begin:badges status -->

[![Promat: Action-first](https://img.shields.io/badge/Promat-Action--first-111111?style=flat\&color=111111\&labelColor=050505\&label=Promat\&message=Action-first)](https://github.com/neg4n/promat) [![Scope: Badges-v0](https://img.shields.io/badge/Scope-Badges--v0-111111?style=flat\&color=111111\&labelColor=050505\&label=Scope\&message=Badges-v0)](https://github.com/neg4n/promat)

<!-- promat:end:badges status -->

Promat v0 ships as a GitHub Action for managed badge sections. You write a small Promat spec in HTML comments, Promat regenerates the owned region, and the action opens a pull request when generated output changes.

## Use It

Pin Promat by full release commit SHA.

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

## Markup

```md
<!-- promat:spec:badges status dynamic=true
static|label=Promat|message=Managed
-->
<!-- promat:begin:badges status -->
Promat generated Markdown goes here.
<!-- promat:end:badges status -->
```

Edit the spec, not the generated region. Direct edits inside generated regions are treated as drift.

## More

- Action inputs and behavior: `packages/promat-action/README.md`
- DSL specification: `packages/parser/SPEC.md`
- Release model: `RELEASES.md`
- Contributing: `CONTRIBUTING.md`
