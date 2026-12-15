# promat DSL (Markdown)

Promat DSL is a small, line‑based language embedded in GitHub Markdown. You use it to declare what promat should generate in specific README sections. Promat reads the DSL and replaces the matching content region.

In v0, `promat-action` generates **`badges`**, **`contributors`**, **`install`**, **`license`** and **`script`** sections. `related-projects` is reserved (see §4.6).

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
- `<section-type>`: `badges` | `contributors` | `install` | `license` | `script` (generated in v0) | `related-projects` (reserved).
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
- Leave a blank line between raw HTML (such as `</details>`) and the next marker. Markdown reads a marker on the line right after HTML as part of that HTML, so Promat cannot see the region and fails the run.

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

Unknown keys are accepted and ignored. A misspelled key (for example `lable=`) is silently ignored, not reported. `install` (§4.5) and the `maintenance-complete` card (§4.1) are the exceptions: they reject unknown keys.

---

## 4. Section types

Each section type defines which entry kinds you should use and what keys they accept.

### 4.1 `badges`

Define multiple badges in one section. Badges render in spec order on one line, separated by a space, except that a `maintenance-complete` card goes first. Each badge is a linked `<picture>` with a light and a dark variant, so it follows the reader's GitHub theme. Image URLs write a comma as `%2C`, because `srcset` is a comma-separated list and GitHub cuts a URL at a raw comma.

**Entry kinds**

- `config` (optional): defaults for every badge in the section. Only the first `config` line is used.
- One line per badge, written as `<type>|...` or `badge|type=<type>|...`, where `<type>` is one of `static`, `github-license`, `npm-downloads`, `tech-stack`, `coverage`, `maintenance-complete`.

**Keys for Shields badges and `config`**

- `label`, `message`, `href`, `alt`, `logo`
- `style`: `flat` (default) | `flat-square` | `plastic` | `for-the-badge` | `social`
- `baseTheme`: `dark` (default) | `light`: the variant used by the fallback `<img>` where `<picture>` is not supported
- `baseUrl` (default `https://img.shields.io`)
- `query.<name>` or `query-<name>`: extra query parameter for the badge URL
- `id` (optional): only used in error messages

Badge values override `config` values. A `maintenance-complete` card takes only `baseTheme` from `config`.

**Type‑specific keys**

- `static`: `label` (required), `message`.
- `github-license`: `repository` (`owner/repo` or URL), or `owner` and `repo`.
- `npm-downloads`: `package` (alias `packageName`), `period` (only `year`).
- `tech-stack`: `name` (required). `label` defaults to `stack`.
- `coverage`: `repository` (required, `owner/repo` or URL), `metric` (`lines` (default) | `statements` | `functions` | `branches`), `branch` (default `badges`), `path` (default `coverage.json`). `label` defaults to `coverage`, and `href` defaults to the file on GitHub, `https://github.com/<owner>/<repo>/blob/<branch>/<path>`. Shields reads the figure from that file, so a `message` on the line drops the badge with a warning, and a `config` `message` does not apply. The `coverage.yml` workflow publishes the file (see "Coverage badge" in the README). Only public repositories work, because raw.githubusercontent.com does not serve private files.

**The `maintenance-complete` card**

A 340 px wide card that says "This software is not abandoned. It is complete." and one sentence about the fixes the project still gets. The generator at neg4n.dev draws it. It floats to the right of the text that follows the region. A float starts at the row it is written on, so Promat writes the card first on the line, wherever its entry stands in the spec.

| Key | Rule |
| --- | --- |
| `href` | Required. The page or `#heading` that explains the card: its image says "Click to see what this means". A blank `href` or `#` counts as missing. |
| `scope` | The last sentence on the card. See below. |
| `alt` | Defaults to the text on the card. |
| `baseTheme` | `dark` (default) or `light`. Falls back to the `config` line's value. |
| `baseUrl` | Default `https://neg4n.dev`, for a self-hosted generator. |
| `id` | Only used in error messages. |

| `scope` | Sentence |
| --- | --- |
| `dependencies` (default) | It only receives security updates for its dependencies. |
| `first-party` | It only receives fixes for security vulnerabilities found in its own code. |
| `security` | It only receives security fixes. |

Any other key, such as `style`, `label` or `query.<name>`, drops the card with a warning. To place the card elsewhere, for example beside the title, give it its own `badges` section there.

```md
<!-- promat:spec:badges complete
maintenance-complete|scope=first-party|href=#maintenance
github-license|owner=neg4n|repo=promat
-->
<!-- promat:begin:badges complete -->
<!-- promat:end:badges complete -->
```

**Example**

```md
<!-- promat:spec:badges top
config|style=flat-square
static|label=Status|message=stable
github-license|owner=neg4n|repo=promat
npm-downloads|package=@promat/parser|period=year
coverage|repository=neg4n/promat|metric=branches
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

`promat-action` fails the run when no `Copyright` line of the file `href` links to contains `holder` as written, letter case included. It resolves `href` relative to the README, or to the repository root when it starts with `/`, and ignores a `?query` or `#fragment`. A missing file, or one outside the repository, also fails the run. URLs and `#anchor` links are not checked. Promat reads the file before extending its years.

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

### 4.5 `install`

Renders the install command for each package manager from one package list, which can start with the name in a `package.json`. GitHub Markdown has no tabs, so by default the first manager's command is shown and the others sit in one collapsed `<details>` block. Each command is its own code block, so each has its own copy button on GitHub:

````md
```sh
pnpm add d3-no-dom d3 linkedom
```

<details>
<summary>npm, yarn, bun</summary>

```sh
npm install d3-no-dom d3 linkedom
```

```sh
yarn add d3-no-dom d3 linkedom
```

```sh
bun add d3-no-dom d3 linkedom
```

</details>
````

With one manager the region is a single code block. Keep your `## Install` heading outside the region.

**Entry kinds**

- `config` (required): the only entry kind. Only the first `config` line is used.

**Keys**

- `from`: the path to a `package.json` in the repository. Its `name` is the first package in every command, so a rename reaches the README on the next run. The path must end in `package.json` and resolves as `href` does in §4.3: relative to the README, or to the repository root when it starts with `/`.
- `packages`: more packages, separated by spaces, printed after the `from` package in the order written. Required when `from` is absent. Quote the value when it lists more than one package.
- `managers` (default `"npm pnpm yarn bun"`, or `"npm pnpm bun"` with `global=true`): the package managers to show, separated by spaces, in order. The first one is the visible command.
- `layout` (default `fold`): `fold` shows the first manager and folds the rest, as above. `single` prints every command in one code block with `# or` lines between them. GitHub's copy button then copies the whole block, and pasted into a shell it runs every command, one package manager after another. A project install can then leave several lockfiles, and a global install installs the tool once per manager. `fold` gives each command its own copy button.
- `global` (default `false`): `true` prints the command that installs the packages for the whole machine, the way a command-line tool is installed. `false` is the same as leaving the key out.
- `allowBuild`: the names of dependencies whose build scripts npm and pnpm may run, separated by spaces. Each name adds `--allow-scripts=<name>` to the npm command and `--allow-build=<name>` to the pnpm command, in the order written, with or without `global`. The flags go after the command and before the packages. No other command changes. Needs `managers`, and `managers` must list `npm` or `pnpm`.

Any other key fails the run, unlike §3.4, so a key written today cannot change the output when a later version adds it.

| Manager | Command | With `global=true` |
| --- | --- | --- |
| `npm` | `npm install <packages>` | `npm install -g <packages>` |
| `pnpm` | `pnpm add <packages>` | `pnpm add -g <packages>` |
| `yarn` | `yarn add <packages>` | `yarn global add <packages>` |
| `bun` | `bun add <packages>` | `bun add -g <packages>` |

Yarn 2 and later have no global install, so `global=true` leaves `yarn` out of the default list. List `yarn` in `managers` to print the Yarn 1 command.

npm 12 and later and pnpm 10 and later skip the build scripts of dependencies (`postinstall` and the like), so a package that needs one, for example to download a binary, installs broken. `allowBuild` names the dependencies npm and pnpm should let through:

```text
npm install -g --allow-scripts=@acme/prebuilt acme-cli
pnpm add -g --allow-build=@acme/prebuilt acme-cli
```

npm 10 and 11 accept `--allow-scripts` and run the scripts anyway. Yarn 1 runs them without a flag. bun runs them only for packages on its own trusted list and has no flag for a dependency of the package being installed. That is why `allowBuild` needs `managers`. List only the managers whose command gives a working install. `--allow-build` needs pnpm 10.4 or later, and older pnpm rejects it. A name is a package name without a version. Every name you list can run code on the reader's machine, so list only the dependencies that need it.

Each package is a name, optionally scoped, optionally followed by `@` and an exact version or a tag: `d3`, `@types/d3`, `d3@7.9.0`, `typescript@next`. Flags (`-D`), ranges (`d3@^7`, `x@>=1`) and protocols (`npm:x`, `file:../x`, `git+https://...`) are rejected for now, because a shell would interpret some of them. Later versions may allow ranges and protocols. The flags in the table and the `allowBuild` flags are the only ones Promat prints.

Without `global`, every command installs regular dependencies. `from` reads only `name`, so no version is printed. `promat-action` fails the run when the `from` file is missing, is outside the repository, is not valid JSON, has no valid `name`, or has `"private": true`. npm refuses to publish a private package, so name a package published another way in `packages` instead.

**Examples**

```md
<!-- promat:spec:install deps
config|packages="d3-no-dom d3 linkedom"|managers="pnpm npm yarn bun"
-->
<!-- promat:begin:install deps -->
<!-- promat:end:install deps -->
```

In a repository whose root `package.json` is named `bitf`, the root README renders:

````md
<!-- promat:spec:install self
config|from=package.json|managers="npm yarn pnpm bun"|layout=single
-->
<!-- promat:begin:install self -->

```sh
npm install bitf
# or
yarn add bitf
# or
pnpm add bitf
# or
bun add bitf
```

<!-- promat:end:install self -->
````

In a repository whose root `package.json` is named `acme-cli`, a command-line tool renders:

````md
<!-- promat:spec:install cli
config|from=package.json|global=true|managers="npm pnpm"|allowBuild=@acme/prebuilt
-->
<!-- promat:begin:install cli -->

```sh
npm install -g --allow-scripts=@acme/prebuilt acme-cli
```

<details>
<summary>pnpm</summary>

```sh
pnpm add -g --allow-build=@acme/prebuilt acme-cli
```

</details>

<!-- promat:end:install cli -->
````

### 4.6 Reserved section types

`related-projects` is parsed but not generated in v0. `promat-action` fails the whole run if a file contains a region of this type. The planned keys are listed for reference only.

#### `related-projects`

- `config`: `title`, `max-auto`, `order` (`manual-first` | `auto-first` | `mixed`), `layout` (`list` | `grid` | `inline`).
- `item`: `id`, `mode` (`manual` | `auto`), `title`, `href`, `description`, `owner`, `repo`, `tags`, `order`; auto sources also take `topic`, `limit`, `sort`.

---

## 5. Validation and errors

- Hard failures (the run stops): a spec error in a section, a region without a spec, a region hidden by HTML on the line before a marker, a reserved section type, a badges section that renders no badges, a `contributors`, `install` or `license` section with a missing or invalid key, an unknown key in an `install` section, an `install` section with `allowBuild` but no `managers`, or neither `npm` nor `pnpm` in it, an `install` section whose `from` file is missing, is not valid JSON, is private or has no valid `name`, a `license` section whose linked file is missing or has no `Copyright` line with its `holder`, or a `script` section that throws, has a syntax error, returns no string, emits a `<!-- promat:` comment, exceeds a limit, or runs in a shallow clone.
- Soft failures (warning, badge dropped): an unknown badge type, or invalid badge options such as an unsupported `style`, `period` or coverage `metric`, a missing required key, or a `message` on a `coverage` line. For a `maintenance-complete` card also a missing `href`, an unknown `scope`, or a key it does not take.
- `spec-lex` errors: an unterminated quote, an invalid escape, or an unexpected character.
- `spec-parse` errors: a missing `|key=value`, a missing `=`, or unquoted spaces in a value.
- `spec-script` errors: an empty script, a script over 32 KiB, or a line that starts with a code fence.
- A script failure names the section and, when known, the script line: `script section "latest" threw at line 4: TypeError: cannot read property 'name' of null`.

## 6. Practical tips

- Keep section ids stable; promat pairs spec and region by `<type>:<id>`.
- Prefer bare values unless you need spaces, `|` or `=`.
- Put the `config` line first (if you use it), then list badges.
- A `maintenance-complete` card floats beside what follows its region. Put the region above the introduction, or in its own section above the title.
- Give example blocks in documentation a unique id.
