# promat DSL (Markdown)

Promat DSL is a small, line‑based language embedded in GitHub Markdown. You use it to declare what promat should generate in specific README sections. Promat reads the DSL and replaces the matching content region.

In v0, `promat-action` generates **`badges`**, **`contributors`**, **`license`** and **`script`** sections. `install` and `related-projects` are reserved (see §4.5).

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
- `<section-type>`: `badges` | `contributors` | `license` | `script` (generated in v0) | `install` | `related-projects` (reserved).
- A `script` spec holds JavaScript instead of DSL lines; §2 and §3 do not apply to it (see §4.4).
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
- Promat fails a run when a region differs from every output Promat produced or accepted for that `<type>:<id>`, under this spec or an earlier one. An update PR for an older spec can therefore still be merged after the spec changes, while a hand edit pushed together with a spec change is still caught.
- This needs a manifest from an earlier run. The first run, a cache miss, or a renamed id is not checked.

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

Define multiple badges in one section. Badges render in spec order on one line, separated by a space. Each badge is a linked `<picture>` with a light and a dark shields.io variant, so it follows the reader's GitHub theme.

**Entry kinds**

- `config` (optional): defaults for every badge in the section. Only the first `config` line is used.
- One line per badge, written as `<type>|...` or `badge|type=<type>|...`, where `<type>` is one of `static`, `github-license`, `npm-downloads`, `tech-stack`.

**Keys for badges and `config`**

- `label`, `message`, `href`, `alt`, `logo`
- `style`: `flat` (default) | `flat-square` | `plastic` | `for-the-badge` | `social`
- `baseTheme`: `dark` (default) | `light`: the variant used by the fallback `<img>` where `<picture>` is not supported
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

### 4.2 `contributors`

Renders a [contrib.rocks](https://contrib.rocks) avatar grid that links to the repository's GitHub contributors graph. The image is served live by contrib.rocks, so the region only changes when the spec does.

**Entry kinds**

- `config` (optional): the only entry kind. Only the first `config` line is used.

**Keys**

- `repository` (`owner/repo` or URL), or `owner` and `repo`. Default: the repository the action runs in.
- `max`: most avatars to show (contrib.rocks default 100).
- `columns`: avatars per row (contrib.rocks default 12).
- `anon`: `true` to include anonymous contributors (default `false`).
- `alt` (default `Contributors to <owner>/<repo>`), `href` (default `https://github.com/<owner>/<repo>/graphs/contributors`).

**Example**

```md
<!-- promat:spec:contributors people
config|max=24|columns=8
-->
<!-- promat:begin:contributors people -->
<!-- promat:end:contributors people -->
```

### 4.3 `license`

Renders a one‑line license notice whose copyright range ends at the current year (UTC):

```text
Released under the [MIT](LICENSE) license. Copyright © 2025–2026 Jane Doe.
```

**Entry kinds**

- `config` (required): the only entry kind. Only the first `config` line is used.

**Keys**

- `license` (required): the license name or SPDX id, for example `MIT` or `Apache-2.0`.
- `holder` (required): the copyright holder. Quote it when it contains spaces.
- `since`: the first year of the range. Omitted, or equal to the current year, renders a single year.
- `href` (default `LICENSE`): the link target for the license name.

**Example**

```md
<!-- promat:spec:license legal
config|license=MIT|holder="Jane Doe"|since=2025
-->
<!-- promat:begin:license legal -->
<!-- promat:end:license legal -->
```

License files need no Promat comments. `promat-action` separately extends the last year or year range on each `Copyright` line of `LICENSE`, `LICENCE` and `COPYING` files to the current year (`2025` → `2025-2026`). Lines without a year, lines already current, and the Free Software Foundation notice inside GPL texts are left alone.

### 4.4 `script`

Renders the Markdown returned by your own JavaScript. The spec body is an ES module whose default export receives a frozen context and returns a string:

```md
<!-- promat:spec:script latest
export default ({ git, codeBlock }) => {
  const release = git.latestRelease
  if (!release) throw new Error('no vX.Y.Z tag is reachable from the base branch')
  return `Latest release: **${release.name}** (\`${release.sha.slice(0, 7)}\`, ${release.date.slice(0, 10)})`
}
-->
<!-- promat:begin:script latest -->
<!-- promat:end:script latest -->
```

**Context (API 1)**

| Field | Value |
| --- | --- |
| `api` | `1` |
| `repository` | `"owner/repo"` of the repository being processed, or `null` |
| `year` | the current UTC year, as `license` sections use |
| `git.tags` | every tag reachable from the base branch: releases first, highest version first, then the rest by name |
| `git.latestRelease` | the first tag in `git.tags` with a `version`, or `null` |
| `codeBlock(lang, text)` | returns a fenced code block: trims the newlines around `text` and uses a fence longer than any backtick run in it |

Each tag is `{ name, sha, date, version }`: `sha` is the commit the tag points at (annotated tags are peeled), `date` is the tag or commit date as ISO 8601 UTC (`2026-12-10T01:31:54Z`), and `version` is `[major, minor, patch]` for `vX.Y.Z` and `X.Y.Z` names, `null` otherwise (pre-releases included). Fields are only ever added; a breaking change will be API 2, chosen in the spec header.

**Rules**

- The module must `export default` a function. It runs once, synchronously, and must return a string. A returned Promise, top-level `await`, or any other value fails the run.
- No line of the script may start with a code fence (three or more backticks or tildes, after at most three spaces); build fences with `codeBlock`. `-->` ends the comment, so write `i-- > 0` or `'--' + '>'`.
- The output may not contain a `<!-- promat:` comment. CRLF line endings become LF. Like every section, the output is normalized by the Markdown serializer.
- Nothing but the ECMAScript built-ins exists: no `process`, `require`, `fetch`, `console`, timers, `WeakRef` or modules. `import` fails.
- Limits: a 32 KiB script, a step budget (about 10^8 simple loop iterations), 5 s of wall time, 32 MiB of memory, 256 KiB of stack and 64 KiB of output.
- Script sections need the repository's full history and tags (`fetch-depth: 0`, as the reusable workflow checks out). A shallow clone fails the run.

**Determinism.** The output must depend only on the context, or every run would open a new PR. `Date.now()`, `new Date()` and `Date()` without arguments, and `Math.random()` throw. Dates are UTC: `new Date(2026, 0, 1)` is midnight UTC, local getters such as `getHours()` return UTC values, `toString()` prints `GMT+0000`, and date strings without a zone are read as UTC.

**Churn.** A script whose output changes with every release, such as the latest release commit, gets an update PR after every release. That is intended. Keep the output to facts that change when you want a PR.

### 4.5 Reserved section types

`install` and `related-projects` are parsed but not generated in v0. `promat-action` fails the whole run if a file contains a region of one of these types. The planned keys are listed for reference only.

#### `install`

- `config`: `package`, `heading`, `default-scope` (`prod` | `dev` | `global`), `extra-packages`.
- `manager` (one per tool): `tool` (`npm` | `pnpm` | `yarn` | `bun`), `scope`, `flags`, `label`, `package`, `extra-packages`.

#### `related-projects`

- `config`: `title`, `max-auto`, `order` (`manual-first` | `auto-first` | `mixed`), `layout` (`list` | `grid` | `inline`).
- `item`: `id`, `mode` (`manual` | `auto`), `title`, `href`, `description`, `owner`, `repo`, `tags`, `order`; auto sources also take `topic`, `limit`, `sort`.

---

## 5. Validation and errors

- Hard failures (the run stops): a spec error in a section, a region without a spec, a reserved section type, a badges section that renders no badges, a `contributors` or `license` section with a missing or invalid key, or a `script` section that throws, has a syntax error, returns no string, emits a `<!-- promat:` comment, exceeds a limit, or runs in a shallow clone.
- Soft failures (warning, badge dropped): an unknown badge type, or invalid badge options such as an unsupported `style` or `period`, or a missing required key.
- `spec-lex` errors: an unterminated quote, an invalid escape, or an unexpected character.
- `spec-parse` errors: a missing `|key=value`, a missing `=`, or unquoted spaces in a value.
- `spec-script` errors: an empty script, a script over 32 KiB, or a line that starts with a code fence.
- A script failure names the section and, when known, the script line: `script section "latest" threw at line 4: TypeError: cannot read property 'name' of null`.

## 6. Practical tips

- Keep section ids stable; promat pairs spec and region by `<type>:<id>`.
- Prefer bare values unless you need spaces, `|` or `=`.
- Put the `config` line first (if you use it), then list badges.
- Give example blocks in documentation a unique id.
