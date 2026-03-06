# Promat Architecture (Business Logic)

Promat is organized as a small pipeline that turns README‑embedded DSL blocks into verified, deterministic content. The core idea is to separate “parsing and orchestration” from “rendering and side effects,” so each layer remains small, testable, and reusable in other environments beyond GitHub Actions.

## 1. Promat DSL as the source of truth

The README is the canonical data source. Promat uses a lightweight DSL embedded in HTML comment blocks to declare sections that should be managed. Each section has:

- A spec block that defines intent and parameters.
- A begin/end region that owns the generated output.

The spec header can include `dynamic=true`, marking the section as “recompute every run” for cases where output may change without spec edits. This is how Promat can detect frequently changing content without requiring user interaction.

## 2. Parser: structural understanding only

`@promat/parser` reads the DSL and produces a structured representation of each section:

- Section identity and type.
- Parsed entries and key/value parameters.
- Validation errors with locations.
- Spec header metadata (including `dynamic`).

The parser does not render anything and has no side effects. Its job is to guarantee that downstream consumers always receive a well‑structured view of the README.

## 3. Core: remark integration, with a callback contract

`@promat/core` integrates with remark to walk the Markdown AST and identify promat regions. It does not render content itself. Instead, it exposes a required callback API that delegates section resolution to external consumers.

When a promat region is found, `remarkPromat` calls the user’s handler with a minimal context:

- `spec`: parsed spec metadata (type/id/dynamic/entries/errors).
- `previous`: existing region content in both node and markdown form.
- `html`: a template‑tag helper that builds AST‑safe nodes (no React).
- `keep()`, `remove()`, `replace(...)`: explicit actions to control updates.

This model keeps the core layer pure and makes it safe for tools beyond GitHub Actions (CLI, local tooling, other automation pipelines) to drive the same logic.

### Why the callback contract matters

Instead of shipping a fixed renderer inside core, Promat treats rendering as a business decision owned by the consumer. The core only guarantees a precise view of the README and a controlled way to change it. This is what keeps the architecture extensible without tightening coupling.

## 4. Action: rendering and side effects live here

`promat-action` is the orchestration layer for GitHub Actions. It is responsible for:

- Running remark with `@promat/core` and providing the `onSection` callback.
- Rendering sections (e.g., badges) using external services and libraries.
- Converting generated output into AST‑valid nodes via core’s `html` helper and markdown parsing.
- Detecting diffs, caching snapshots, and creating pull requests.

All mutable operations—git branching, pushing, PR creation, cache management—are intentionally confined to the action layer.

## 5. Rendering flow in practice

When the action runs:

1. The README is parsed by `remarkPromat`.
2. For each promat region, the action receives a context describing the section.
3. The action decides how to render:
   - If the section is `badges`, it uses `@igorklepacki/github-badges` to build badge links.
   - For unsupported types (for now), it returns a placeholder.
4. The output is returned to core using `replace(...)`, which writes it into the AST.

This makes the action’s renderer the only place where business logic evolves, while the core remains stable and generic.

## 6. Why this split is clean

- **Pure core:** No external calls, no badges, no assumptions about content types.
- **Single responsibility:** Core is strictly a remark adapter and callback coordinator.
- **Composable rendering:** Consumers can implement their own renderers without patching core.
- **Future‑proof:** New section types (tables, inlined fetches, generated docs) can be added in the action layer without breaking the base system.

## 7. Practical extension path

To add a new section type:

1. Extend DSL spec entries in `@promat/parser`.
2. Implement a renderer in `promat-action` that knows how to generate output.
3. Return output via the callback, letting core insert it safely into the README.

This preserves a predictable, testable pipeline while enabling new functionality in isolated layers.
