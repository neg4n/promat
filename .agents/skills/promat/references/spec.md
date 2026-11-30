# promat DSL (Markdown)

Promat DSL is a small, line‑based language embedded in GitHub Markdown. You use it to declare what promat should generate in specific README sections. Promat reads the DSL and replaces the matching content region.

In v0, `promat-action` generates **`badges`** sections only. Other section types are reserved (see §4.2).

---

## 1. How to place promat blocks

Each promat‑managed section has:

1) a **spec block** (your DSL), and
2) a **content region** (promat overwrites this).

### 1.1 Spec block

```md
<!-- promat:spec:<section-type> <section-id> [dynamic=true|false]
<dsl lines...>
-->
```

- The header is the first line of the comment; DSL starts on the next line. DSL on the header line is not read.
- `<section-type>`: `badges` (generated in v0) | `contributors` | `install` | `license` | `related-projects` (reserved).
- `<section-id>`: identifier used to pair spec and region. Use `[A-Za-z0-9_-]+`.
- `dynamic=true|false` (default `false`): informational in v0. Every section is regenerated on every run; the flag is recorded and logged only.
- All tokens are case‑sensitive. A header with an unknown type or a `dynamic` value other than `true`/`false` is not a promat comment at all.
- HTML comments must have whitespace after `<!--` and before `-->`. `-->` cannot appear anywhere inside a spec, even quoted.
- Trailing empty lines in the spec block are trimmed. Leading lines are kept.
- The spec may appear anywhere in the same file; by convention it sits directly above its region.

Example:

```md
<!-- promat:spec:badges status dynamic=true
npm-downloads|package=@promat/parser|period=year
-->
```

### 1.2 Content region

```md
<!-- promat:begin:<section-type> <section-id> -->
(promat generated Markdown here)
<!-- promat:end:<section-type> <section-id> -->
```

- Type and id must match the spec block exactly. `begin`/`end` take no flags.
- Each marker must be a whole line starting at column 0.
- Everything between `begin` and `end` is owned by promat. Promat changes only these lines; the rest of the file is left byte‑for‑byte intact.
- Pairing rules: an unterminated `begin`, an `end` before its `begin`, or a spec without a region is ignored. Do not nest regions or reuse a `<type>:<id>` pair in one file.
- Markers inside fenced code blocks are examples, not live sections.

### 1.3 Ownership and drift

- Edit the spec, not the region.
- Promat fails a run when a region differs from every output Promat produced or accepted for the same spec text. This needs a manifest from an earlier run; the first run, a cache miss, a changed spec, or a renamed id is not checked.
- The spec hash covers the spec body exactly (comments and whitespace included), not the header.

---

## 2. DSL line syntax

Inside a spec block, each non‑empty line is one entry:

```text
<kind>|key=value|key2=value2|...
```

Rules:

- `|` separates fields. Spaces and tabs around `|` and `=` are allowed.
- `key=value` pairs come after the entry kind.
- Every line must have **at least one** `key=value` pair.
- Kinds and keys are case‑sensitive.
- Empty lines are ignored.
- Lines whose first non‑blank character is `#` are comments. A `#` later in a line is not a comment.

Example:

```text
static|label="CI status"|message=passing
```

---

## 3. Values and escaping

### 3.1 Bare values

Use bare values when they contain no spaces, `|` or `=`, and do not start with `"`.

Examples:

```text
package=@promat/parser
period=year
```

### 3.2 Quoted values

Use double quotes for spaces or reserved characters. Quote any value that contains `=`, such as a URL with a query string:

```text
label="CI status"
href="https://example.com/docs?tab=install"
```

Escapes inside quotes:

- `\"` → `"`
- `\\` → `\`

Any other backslash inside quotes is a `spec-lex` error. `""` is a valid empty value.

Example:

```text
label="Promat \"official\" CLI"
```

### 3.3 Duplicate keys

If a key appears more than once on the same line, the last value wins:

```text
static|label=old|label=new
```

### 3.4 Unknown keys

Unknown keys are accepted and ignored. A misspelled key (for example `lable=`) is silently ignored, not reported.

---

## 4. Section types

Each section type defines which entry kinds you should use and what keys they accept.

### 4.1 `badges`

Define multiple badges in one section. Badges render in spec order on one line, separated by a space.

**Entry kinds**

- `config` (optional): defaults for every badge in the section. Only the first `config` line is used.
- One line per badge, written as `<type>|...` or `badge|type=<type>|...`, where `<type>` is one of `static`, `github-license`, `npm-downloads`, `tech-stack`.

**Keys for badges and `config`**

- `label`, `message`, `href`, `alt`, `logo`
- `style`: `flat` (default) | `flat-square` | `plastic` | `for-the-badge` | `social`
- `baseTheme`: `dark` (default) | `light`
- `baseUrl` (default `https://img.shields.io`)
- `query.<name>` or `query-<name>`: extra query parameter for the badge URL
- `id` (optional): only used in error messages

Badge values override `config` values.

**Type‑specific keys**

- `static`: `label` (required), `message`.
- `github-license`: `repository` (`owner/repo` or URL), or `owner` and `repo`.
- `npm-downloads`: `package` (alias `packageName`), `period` (only `year`).
- `tech-stack`: `name` (required). `label` defaults to `stack`.

**Example**

```md
<!-- promat:spec:badges top
config|style=flat-square
static|label=Status|message=stable
github-license|owner=neg4n|repo=promat
npm-downloads|package=@promat/parser|period=year
-->
<!-- promat:begin:badges top -->
<!-- promat:end:badges top -->
```

### 4.2 Reserved section types

`contributors`, `install`, `license` and `related-projects` are parsed but not generated in v0. `promat-action` fails the whole run if a file contains a region of one of these types. The planned keys are listed for reference only.

#### `contributors`

- `config`: `owner`, `repo`, `provider` (e.g. `github-graph`, `contrib.rocks`), `width`, `height`, `href`, `title`.

#### `install`

- `config`: `package`, `heading`, `default-scope` (`prod` | `dev` | `global`), `extra-packages`.
- `manager` (one per tool): `tool` (`npm` | `pnpm` | `yarn` | `bun`), `scope`, `flags`, `label`, `package`, `extra-packages`.

#### `license`

- `config`: `owner`, `repo`, `license` (e.g. `MIT`), `variant` (`full` | `summary` | `link-only`), `source-file`, `year`, `holder`, `heading`.

#### `related-projects`

- `config`: `title`, `max-auto`, `order` (`manual-first` | `auto-first` | `mixed`), `layout` (`list` | `grid` | `inline`).
- `item`: `id`, `mode` (`manual` | `auto`), `title`, `href`, `description`, `owner`, `repo`, `tags`, `order`; auto sources also take `topic`, `limit`, `sort`.

---

## 5. Validation and errors

- Hard failures (the run stops): a spec error in a section, a region without a spec, a reserved section type, or a badges section that renders no badges.
- Soft failures (warning, badge dropped): an unknown badge type, or invalid badge options such as an unsupported `style` or `period`, or a missing required key.
- `spec-lex` errors: an unterminated quote, an invalid escape, or an unexpected character.
- `spec-parse` errors: a missing `|key=value`, a missing `=`, or unquoted spaces in a value.

## 6. Practical tips

- Keep section ids stable; promat pairs spec and region by `<type>:<id>`.
- Prefer bare values unless you need spaces, `|` or `=`.
- Put the `config` line first (if you use it), then list badges.
- Give example blocks in documentation a unique id.
