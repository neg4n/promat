# promat DSL (Markdown)

Promat DSL is a small, line‑based language embedded in GitHub Markdown. You use it to declare what promat should generate in specific README sections (badges, install commands, etc.). Promat reads the DSL and replaces the matching content region.

---

## 1. How to place promat blocks

Each promat‑managed section has:

1) a **spec block** (your DSL), and  
2) a **content region** (promat overwrites this).

### 1.1 Spec block

```md
<!-- promat:spec:<section-type> <section-id>
<dsl lines...>
-->
```

- `<section-type>`: `badges` | `contributors` | `install` | `license` | `related-projects`
- `<section-id>`: any identifier you choose (no spaces), used to pair spec and region.
- Optional flags: `dynamic=true` to mark sections that should be re-checked every run.
- HTML comments must have whitespace after `<!--` and before `-->`.
- Trailing empty lines in the spec block are automatically trimmed.

Example with dynamic sections:

```md
<!-- promat:spec:badges status dynamic=true
badge|id=ci|type=github-actions|owner=promat-org|repo=promat|workflow=ci.yml
-->
```

### 1.2 Content region

```md
<!-- promat:begin:<section-type> <section-id> -->
(promat generated Markdown here)
<!-- promat:end:<section-type> <section-id> -->
```

- Type and id must match the spec block exactly.
- Everything between `begin` and `end` is owned by promat.
- HTML comments must have whitespace after `<!--` and before `-->`.

---

## 2. DSL line syntax

Inside a spec block, each non‑empty line is one entry:

```text
<kind>|key=value|key2=value2|...
```

Rules:

- `|` separates fields.
- `key=value` pairs come after the entry kind.
- Every line must have **at least one** `key=value` pair.
- Empty lines are ignored.
- Lines starting with `#` are comments and ignored.

Example:

```text
badge|id=ci|type=github-actions|workflow=ci.yml|label="CI status"
```

---

## 3. Values and escaping

### 3.1 Bare values

Use bare values when they contain no spaces and none of these characters: `|` `=` `"`.

Examples:

```text
type=github-actions
workflow=ci.yml
package=@promat/parser
```

### 3.2 Quoted values

Use double quotes if you need spaces or reserved characters:

```text
label="CI status"
href="https://example.com/docs"
```

Escapes inside quotes:

- `\"` → `"`
- `\\` → `\`

Example:

```text
title="Promat \"official\" CLI"
```

### 3.3 Duplicate keys

If a key appears more than once on the same line, the last value wins:

```text
badge|id=x|label=old|label=new
```

### 3.4 Unknown keys

Unknown keys are allowed. Promat may ignore them but should preserve them for future versions.

---

## 4. Section types

Each section type defines which entry kinds you should use and what keys they accept.

### 4.1 `badges`

Define multiple badges in one section.

**Entry kinds**

- `config` (optional, max 1)
- `badge` (one per badge)

**Common badge keys**

- `id` (required): stable badge id.
- `type` (required): badge type (e.g. `github-actions`, `npm`, `custom`).
- `label` (optional)
- `href` (optional)
- `alt` (optional)
- `style` (optional)
- `order` (optional number)

**Type‑specific keys (examples)**

- `type=github-actions`: `owner`, `repo`, `workflow`, optional `branch`
- `type=npm`: `package`, optional `tag`
- `type=custom`: `image`, optional `href`

**Example**

```md
<!-- promat:spec:badges top
config|heading="Status"|layout=row
badge|id=ci|type=github-actions|owner=promat-org|repo=promat|workflow=ci.yml|label=CI
badge|id=npm|type=npm|package=@promat/parser
-->
<!-- promat:begin:badges top -->
<!-- promat:end:badges top -->
```

### 4.2 `contributors`

Generate a contributors graph/image.

**Entry kinds**

- `config` (recommended exactly 1)

**Keys**

- `owner` (required)
- `repo` (required)
- `provider` (optional, e.g. `github-graph`, `contrib.rocks`)
- `width`, `height` (optional)
- `href`, `title` (optional)

**Example**

```md
<!-- promat:spec:contributors contrib
config|owner=promat-org|repo=promat|provider=github-graph
-->
<!-- promat:begin:contributors contrib -->
<!-- promat:end:contributors contrib -->
```

### 4.3 `install`

Generate install commands for multiple package managers.

**Entry kinds**

- `config` (optional, max 1)
- `manager` (one per tool you want)

**`config` keys**

- `package` (required): main package name.
- `heading` (optional)
- `default-scope` (optional): `prod` | `dev` | `global`
- `extra-packages` (optional)

**`manager` keys**

- `tool` (required): `npm` | `pnpm` | `yarn` | `bun`
- `scope` (optional): overrides `default-scope`
- `flags` (optional)
- `label` (optional)
- `package`, `extra-packages` (optional overrides)

**Example**

```md
<!-- promat:spec:install main
config|package=@promat/parser|default-scope=dev
manager|tool=npm|flags="--save-dev"
manager|tool=pnpm|flags=-D
manager|tool=yarn|flags="--dev"
manager|tool=bun|flags=-d
-->
<!-- promat:begin:install main -->
<!-- promat:end:install main -->
```

### 4.4 `license`

Insert consistent license text/snippet.

**Entry kinds**

- `config` (recommended exactly 1)

**Keys**

- `owner` (required)
- `repo` (required)
- `license` (optional id like `MIT`)
- `variant` (optional): `full` | `summary` | `link-only`
- `source-file`, `year`, `holder`, `heading` (optional)

**Example**

```md
<!-- promat:spec:license license
config|owner=promat-org|repo=promat|license=MIT|variant=summary
-->
<!-- promat:begin:license license -->
<!-- promat:end:license license -->
```

### 4.5 `related-projects`

Mix manual related projects with auto‑filled ones.

**Entry kinds**

- `config` (optional, max 1)
- `item` (one per manual project or auto source)

**`config` keys**

- `title` (optional)
- `max-auto` (optional number)
- `order` (optional): `manual-first` | `auto-first` | `mixed`
- `layout` (optional): `list` | `grid` | `inline`

**`item` keys**

Common:

- `id` (required)
- `mode` (optional): `manual` (default) | `auto`
- `title`, `href` (required for manual)
- `description`, `owner`, `repo`, `tags`, `order` (optional)

Auto source (`mode=auto`) typical keys:

- `owner` (required)
- `topic` (optional)
- `limit` (optional number)
- `sort` (optional): `stars-desc`, `updated-desc`, etc.

**Example**

```md
<!-- promat:spec:related-projects related
config|title="Related projects"|max-auto=5|order=manual-first
item|id=promat-cli|mode=manual|title="promat CLI"|href="https://github.com/promat-org/promat-cli"
item|id=org-promat|mode=auto|owner=promat-org|topic=promat|limit=5|sort=stars-desc
-->
<!-- promat:begin:related-projects related -->
<!-- promat:end:related-projects related -->
```

---

## 5. Practical tips

- Keep ids stable. Promat uses them to update in place.
- Prefer bare values unless you need spaces or `|`/`=`.
- Put one `config` line first (if you use it), then list entries.
- If promat reports `spec-parse` errors, check for:
  - missing `|key=value`,
  - missing `=`,
  - unquoted spaces in values.

That’s all you need to author promat DSL blocks cleanly and consistently.
