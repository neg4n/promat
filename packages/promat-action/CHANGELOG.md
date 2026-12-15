## 0.3.8 (2026-12-15)

### 🩹 Fixes

- **action:** add npm --allow-scripts for allowBuild ([98cf442](https://github.com/neg4n/promat/commit/98cf442))

### ❤️ Thank You

- Igor Klepacki @neg4n

## 0.3.7 (2026-12-15)

### 🩹 Fixes

- **action:** encode commas in badge image URLs ([a4a00cb](https://github.com/neg4n/promat/commit/a4a00cb))

### ❤️ Thank You

- Igor Klepacki @neg4n

## 0.3.6 (2026-12-15)

### 🚀 Features

- **action:** add a coverage badge type ([cd88da8](https://github.com/neg4n/promat/commit/cd88da8))

### ❤️ Thank You

- Igor Klepacki @neg4n

## 0.3.5 (2026-12-15)

### 🚀 Features

- **action:** add global and allowBuild to install sections ([6ed0b22](https://github.com/neg4n/promat/commit/6ed0b22))

### ❤️ Thank You

- Igor Klepacki @neg4n

## 0.3.4 (2026-12-11)

### 🚀 Features

- **action:** maintenance-complete card in badges sections ([928a08c](https://github.com/neg4n/promat/commit/928a08c))

### ❤️ Thank You

- Igor Klepacki @neg4n

## 0.3.3 (2026-12-11)

### 🚀 Features

- **action:** install sections read the package name from package.json ([619453a](https://github.com/neg4n/promat/commit/619453a))

### ❤️ Thank You

- Igor Klepacki @neg4n

## 0.3.2 (2026-12-10)

### 🚀 Features

- **action:** fail when the license holder is missing from LICENSE ([71db8b8](https://github.com/neg4n/promat/commit/71db8b8))
- **action:** install sections ([c548179](https://github.com/neg4n/promat/commit/c548179))

### 🩹 Fixes

- **action:** fail when a region's end marker is swallowed by HTML ([d9e7c23](https://github.com/neg4n/promat/commit/d9e7c23))

### ❤️ Thank You

- Igor Klepacki @neg4n

## 0.3.1 (2026-12-10)

### 🚀 Features

- **action:** script sections rendered in a QuickJS sandbox ([61441b2](https://github.com/neg4n/promat/commit/61441b2))

### 🩹 Fixes

- **action:** glob with node:fs instead of @actions/glob ([7d11033](https://github.com/neg4n/promat/commit/7d11033))

### ❤️ Thank You

- Igor Klepacki @neg4n

## 0.3.0 (2026-12-10)

### 🚀 Features

- **action:** render badges as theme-aware pictures ([80ff1a3](https://github.com/neg4n/promat/commit/80ff1a3))
- **action:** generate contributors and license sections and extend license-file years ([96de795](https://github.com/neg4n/promat/commit/96de795))
- ⚠️  **action:** publish root action.yml and a reusable Promat workflow ([dce55c6](https://github.com/neg4n/promat/commit/dce55c6))

### 🩹 Fixes

- **action:** no false drift after spec edits or overlapping runs; PRs never revert concurrent pushes ([1bf2e3f](https://github.com/neg4n/promat/commit/1bf2e3f))
- **action:** generate from in-comment specs and only rewrite managed regions ([aee256e](https://github.com/neg4n/promat/commit/aee256e))
- ⚠️  **deps:** upgrade vulnerable dependencies ([9040232](https://github.com/neg4n/promat/commit/9040232))

### ⚠️  Breaking Changes

- **action:** publish root action.yml and a reusable Promat workflow  ([dce55c6](https://github.com/neg4n/promat/commit/dce55c6))
  the action now lives at the repository root and runs on
  node24. Use `neg4n/promat@<sha>` or
  `neg4n/promat/.github/workflows/promat.yml@<sha>`; v0.2.x is not usable.
- **deps:** upgrade vulnerable dependencies  ([9040232](https://github.com/neg4n/promat/commit/9040232))
  Node 22.12 or newer is required to build and test.

### ❤️ Thank You

- Igor Klepacki @neg4n

## 0.2.2 (2026-06-22)

This was a version bump only for promat-action to align it with other projects, there were no code changes.

## 0.2.1 (2026-04-03)

### 🩹 Fixes

- **release:** harden immutable release publishing ([440c01f](https://github.com/neg4n/promat/commit/440c01f))

### ❤️ Thank You

- Igor Klepacki @neg4n

## 0.2.0 (2026-04-03)

### 🚀 Features

- **release:** add immutable action release flow ([2ec20aa](https://github.com/neg4n/promat/commit/2ec20aa))
- **action:** add promat GitHub Action workspace ([c16a481](https://github.com/neg4n/promat/commit/c16a481))

### ❤️ Thank You

- Igor Klepacki @neg4n