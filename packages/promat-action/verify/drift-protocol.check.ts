/**
 * Bounded exhaustive check of Promat's drift protocol across workflow runs, update PRs,
 * spec edits, hand edits, year rollovers and several README files (a monorepo).
 *
 * Every reachable sequence of the events below, up to the bounds in each scenario, is explored
 * breadth-first, so each counterexample is a shortest one. Rendering, drift detection and the
 * recorded manifest come from the real code (`generateMarkdown`, `evaluatePromatFile`). Only the
 * orchestration of `run()` in src/index.ts and of GitHub (cache, checkout, PR merge) is modeled here.
 *
 * Run: pnpm exec vitest run --config vitest.config.ts --project promat-action-verify
 */
import { describe, expect, it } from 'vitest'
import {
  evaluatePromatFile,
  type FileManifest,
  generateMarkdown,
  mergeManifestFiles,
  parsePromatSections,
} from '../src/index'

// ---------------------------------------------------------------------------------------------
// Model of a README: a spec and the region Promat owns. Everything else in the file is fixed.
// ---------------------------------------------------------------------------------------------

/** Two spec texts a person can switch between: same section, different holder. */
const SPECS = { A: 'Ada Lovelace', B: 'Bea Benson' } as const
type SpecId = keyof typeof SPECS

/** Who last wrote the region on main. Ghost variable: the code cannot see it, the properties can. */
type Author = 'nobody' | 'promat' | 'person'

/** `unrecognized` when the real output no longer carries either spec text intact. */
type Doc = Readonly<{ spec: SpecId | 'unrecognized'; content: string; author: Author }>

const specLine = (spec: SpecId) => `config|license=MIT|holder="${SPECS[spec]}"|since=2025`

const HAND_EDIT = 'Licensed MIT, edited by hand.'

const render = (doc: Doc): string =>
  [
    '# Package',
    '',
    '<!-- promat:spec:license legal',
    doc.spec === 'unrecognized' ? 'config|license=MIT' : specLine(doc.spec),
    '-->',
    '<!-- promat:begin:license legal -->',
    doc.content,
    '<!-- promat:end:license legal -->',
    '',
  ].join('\n')

const generated = new Map<string, Promise<string>>()
/** Real renderer, memoized: src/index.ts generateMarkdown. */
const generate = (doc: Doc, year: number): Promise<string> => {
  const key = `${doc.spec}|${doc.content}|${year}`
  let output = generated.get(key)
  if (!output) {
    output = generateMarkdown(render(doc), { year })
    generated.set(key, output)
  }
  return output
}

const regionOf = (markdown: string): string => parsePromatSections(markdown)[0]?.content ?? ''

/** Reads the spec back out of real output, so a renderer that damages it is caught. */
const specOf = (markdown: string): Doc['spec'] => {
  const text = parsePromatSections(markdown)[0]?.specText
  return (Object.keys(SPECS) as SpecId[]).find(spec => specLine(spec) === text) ?? 'unrecognized'
}

/** The file with every managed region emptied: what an update PR must leave untouched. */
const outsideRegions = (markdown: string): string =>
  markdown.replace(/(<!-- promat:begin:[^\n]*-->\n)[\s\S]*?(\n<!-- promat:end:)/g, '$1$2')

// ---------------------------------------------------------------------------------------------
// Model of GitHub around one caller workflow (.github/workflows/promat.yml).
// ---------------------------------------------------------------------------------------------

type Manifest = Readonly<Record<string, FileManifest>>

type Run = Readonly<{
  id: number
  /** run() `git fetch origin <base>` + `checkout -B <branch> origin/<base>`, before any file is read. */
  checkout: Readonly<Record<string, Doc>>
  /** index.ts restoreCache + readManifest: the newest saved manifest, or none. */
  manifest: Manifest | undefined
  /** index.ts `const year = new Date().getUTCFullYear()` at the start of run(). */
  year: number
}>

type PullRequest = Readonly<{
  /** The run that opened it. */
  run: number
  /** The commit run() branched from and read every file at: the run's checkout. */
  base: Readonly<Record<string, Doc>>
  /** Whole files written over that base (run(): `fs.writeFile` for each updated file). */
  files: Readonly<Record<string, Doc>>
}>

type State = Readonly<{
  main: Readonly<Record<string, Doc>>
  year: number
  /** Cache entries are saved under unique keys and restored newest-first by prefix, so only the newest matters. */
  cache: Manifest | undefined
  running: ReadonlyArray<Run>
  prs: ReadonlyArray<PullRequest>
  started: number
  specEdits: number
  handEdits: number
  yearTicks: number
}>

export type Bounds = Readonly<{
  files: ReadonlyArray<string>
  maxRuns: number
  maxConcurrentRuns: number
  maxSpecEdits: number
  maxHandEdits: number
  maxYearTicks: number
}>

type Step = Readonly<{ label: string; state: State; event?: RunEvent }>

/** What a finished run observed, for the properties. */
type RunEvent =
  | Readonly<{ kind: 'drift'; file: string; author: Author }>
  | Readonly<{ kind: 'pr'; pr: PullRequest; texts: Readonly<Record<string, string>> }>
  | Readonly<{ kind: 'quiet' }>

const START_YEAR = 2025

const initialState = (bounds: Bounds): State => ({
  main: Object.fromEntries(
    bounds.files.map(file => [file, { spec: 'A', content: '', author: 'nobody' }])
  ),
  year: START_YEAR,
  cache: undefined,
  running: [],
  prs: [],
  started: 0,
  specEdits: 0,
  handEdits: 0,
  yearTicks: 0,
})

/** run() from index.ts after restore: evaluate each file in order, stop the whole run on the first drift. */
const finishRun = async (state: State, run: Run, files: ReadonlyArray<string>) => {
  const persisted: Record<string, FileManifest> = { ...(run.manifest ?? {}) }
  const updated: Record<string, Doc> = {}
  const texts: Record<string, string> = {}

  for (const file of files) {
    const doc = run.checkout[file] as Doc
    const original = render(doc)
    const output = await generate(doc, run.year)
    const evaluation = evaluatePromatFile({
      original,
      generated: output,
      cachedSections: run.manifest?.[file]?.sections,
    })

    if (evaluation.driftMessage) {
      // run(): `throw promatError(... driftMessage)`, before the cache save and before any PR.
      return { event: { kind: 'drift', file, author: doc.author } as const, state }
    }

    persisted[file] = { sections: evaluation.record }
    if (evaluation.hasChanges) {
      updated[file] = { spec: specOf(output), content: regionOf(output), author: 'promat' }
      texts[file] = output
    }
  }

  // run(): restore the newest manifest again, merge it in, then saveCache under a fresh key.
  const next: State = { ...state, cache: mergeManifestFiles(persisted, state.cache ?? {}) }
  if (Object.keys(updated).length === 0) {
    return { event: { kind: 'quiet' } as const, state: next }
  }

  const pr: PullRequest = { run: run.id, base: run.checkout, files: updated }
  return { event: { kind: 'pr', pr, texts } as const, state: { ...next, prs: [...next.prs, pr] } }
}

/** Git three-way merge at field granularity: the spec lines and the region lines never touch. */
const mergeDoc = (base: Doc, ours: Doc, theirs: Doc): Doc | undefined => {
  const pick = <K extends 'spec' | 'content'>(key: K): Doc[K] | undefined => {
    if (theirs[key] === base[key]) return ours[key]
    if (ours[key] === base[key] || ours[key] === theirs[key]) return theirs[key]
    return undefined
  }
  const spec = pick('spec')
  const content = pick('content')
  if (spec === undefined || content === undefined) return undefined
  return {
    spec,
    content,
    author:
      content === theirs.content && theirs.content !== base.content ? theirs.author : ours.author,
  }
}

const successors = async (state: State, bounds: Bounds): Promise<ReadonlyArray<Step>> => {
  const steps: Step[] = []

  if (state.started < bounds.maxRuns && state.running.length < bounds.maxConcurrentRuns) {
    steps.push({
      label: `run ${state.started + 1} starts (checks out main, restores the newest cache)`,
      state: {
        ...state,
        started: state.started + 1,
        running: [
          ...state.running,
          { id: state.started + 1, checkout: state.main, manifest: state.cache, year: state.year },
        ],
      },
    })
  }

  for (const [index, run] of state.running.entries()) {
    const rest = { ...state, running: state.running.filter((_, other) => other !== index) }
    const finished = await finishRun(rest, run, bounds.files)
    const what =
      finished.event.kind === 'drift'
        ? `fails: "${finished.event.file}" reported as edited by hand`
        : finished.event.kind === 'pr'
          ? `opens an update PR for ${Object.keys(finished.event.pr.files).join(', ')}`
          : 'finds nothing to change'
    steps.push({ label: `run ${run.id} ${what}`, state: finished.state, event: finished.event })
  }

  for (const [index, pr] of state.prs.entries()) {
    const main: Record<string, Doc> = { ...state.main }
    let clean = true
    for (const [file, doc] of Object.entries(pr.files)) {
      const merged = mergeDoc(pr.base[file] as Doc, state.main[file] as Doc, doc)
      if (!merged) {
        clean = false
        break
      }
      main[file] = merged
    }
    if (clean) {
      steps.push({
        label: `you merge run ${pr.run}'s update PR`,
        state: { ...state, main, prs: state.prs.filter((_, other) => other !== index) },
      })
    }
  }

  for (const file of bounds.files) {
    const doc = state.main[file] as Doc
    if (state.specEdits < bounds.maxSpecEdits) {
      steps.push({
        label: `you edit the spec in ${file} and push to main`,
        state: {
          ...state,
          specEdits: state.specEdits + 1,
          main: { ...state.main, [file]: { ...doc, spec: doc.spec === 'A' ? 'B' : 'A' } },
        },
      })
    }
    if (state.handEdits < bounds.maxHandEdits && doc.content !== HAND_EDIT) {
      steps.push({
        label: `someone edits the generated region in ${file} by hand`,
        state: {
          ...state,
          handEdits: state.handEdits + 1,
          main: { ...state.main, [file]: { ...doc, content: HAND_EDIT, author: 'person' } },
        },
      })
    }
  }

  if (state.yearTicks < bounds.maxYearTicks) {
    steps.push({
      label: `the year turns ${state.year + 1}`,
      state: { ...state, year: state.year + 1, yearTicks: state.yearTicks + 1 },
    })
  }

  return steps
}

// ---------------------------------------------------------------------------------------------
// Properties.
// ---------------------------------------------------------------------------------------------

export type Property = Readonly<{
  name: string
  /** Returns a reason when the step breaks the property. */
  check: (step: Step) => string | undefined
}>

/** Promat only reports drift when a person edited the region by hand. */
export const NoFalseDrift: Property = {
  name: 'NoFalseDrift',
  check: step =>
    step.event?.kind === 'drift' && step.event.author !== 'person'
      ? `"${step.event.file}" was last written by ${step.event.author}, yet the run failed as a hand edit`
      : undefined,
}

/** An update PR changes only managed regions: every other byte matches the main it was opened on. */
export const PrTouchesOnlyRegions: Property = {
  name: 'PrTouchesOnlyRegions',
  check: step => {
    if (step.event?.kind !== 'pr') return undefined
    const { pr, texts } = step.event
    const changed = Object.entries(texts).find(
      ([file, text]) => outsideRegions(text) !== outsideRegions(render(pr.base[file] as Doc))
    )
    return changed ? `the PR changes "${changed[0]}" outside its managed region` : undefined
  },
}

/** Not a safety rule: proves the model can reach a real hand-edit detection, so a pass is not vacuous. */
export const DetectsHandEdits: Property = {
  name: 'DetectsHandEdits',
  check: step =>
    step.event?.kind === 'drift' && step.event.author === 'person' ? 'reached' : undefined,
}

export type Result = Readonly<{
  states: number
  violation: { reason: string; trace: ReadonlyArray<string> } | undefined
}>

const keyOf = (state: State): string => JSON.stringify(state)

/** Breadth-first over every reachable state; returns the shortest trace to a step the property flags. */
export const explore = async (bounds: Bounds, property: Property): Promise<Result> => {
  const start = initialState(bounds)
  const parents = new Map<string, { parent: string | undefined; label: string }>([
    [
      keyOf(start),
      { parent: undefined, label: 'start: every README has an empty region, no cache' },
    ],
  ])
  const traceTo = (key: string, last: string): string[] => {
    const labels = [last]
    let cursor: string | undefined = key
    while (cursor) {
      const node = parents.get(cursor)
      if (!node) break
      labels.unshift(node.label)
      cursor = node.parent
    }
    return labels
  }

  let frontier = [start]
  while (frontier.length > 0) {
    const next: State[] = []
    for (const state of frontier) {
      const key = keyOf(state)
      for (const step of await successors(state, bounds)) {
        const reason = property.check(step)
        if (reason) {
          return { states: parents.size, violation: { reason, trace: traceTo(key, step.label) } }
        }
        const childKey = keyOf(step.state)
        if (!parents.has(childKey)) {
          parents.set(childKey, { parent: key, label: step.label })
          next.push(step.state)
        }
      }
    }
    frontier = next
  }
  return { states: parents.size, violation: undefined }
}

// ---------------------------------------------------------------------------------------------
// Scenarios. Bounds are kept small enough for a run of a few seconds.
// ---------------------------------------------------------------------------------------------

const MONOREPO = ['README.md', 'packages/parser/README.md'] as const

/** One run at a time, specs fixed; hand edits, a year rollover and stale PRs still happen. */
export const SEQUENTIAL: Bounds = {
  files: MONOREPO,
  maxRuns: 3,
  maxConcurrentRuns: 1,
  maxSpecEdits: 0,
  maxHandEdits: 1,
  maxYearTicks: 1,
}

/** As SEQUENTIAL, but two runs may overlap: the action used directly, without promat.yml's concurrency group. */
export const OVERLAPPING: Bounds = { ...SEQUENTIAL, maxConcurrentRuns: 2, maxHandEdits: 0 }

/** As SEQUENTIAL, plus one spec edit: the spec-driven change workflow. */
export const SPEC_EDITS: Bounds = { ...SEQUENTIAL, maxHandEdits: 0, maxSpecEdits: 1 }

/** Everything at once: overlapping runs, a spec edit, a hand edit and a year rollover, 4 runs. */
export const COMBINED: Bounds = {
  files: MONOREPO,
  maxRuns: 4,
  maxConcurrentRuns: 2,
  maxSpecEdits: 1,
  maxHandEdits: 1,
  maxYearTicks: 1,
}

const report = (result: Result) =>
  result.violation
    ? `${result.violation.reason}\n${result.violation.trace.map((label, index) => `  ${index}. ${label}`).join('\n')}`
    : `holds over ${result.states} states`

/**
 * Known findings: properties the current code breaks in these scenarios. Each runs as an expected
 * failure and prints its counterexample. If one starts passing, the code changed: recheck and move it
 * to the passing list. See .claude/skills/verify-promat-drift/SKILL.md.
 */
const KNOWN_FINDINGS = new Set<string>([])

describe('drift protocol', () => {
  it('can detect a real hand edit (model is not vacuous)', async () => {
    const result = await explore(SEQUENTIAL, DetectsHandEdits)
    expect(result.violation, 'no run ever caught a hand edit').toBeDefined()
    console.info(`DetectsHandEdits / sequential: reached\n${report(result)}`)
  })

  for (const [scenario, bounds] of [
    ['sequential', SEQUENTIAL],
    ['overlapping runs', OVERLAPPING],
    ['spec edits', SPEC_EDITS],
    ['combined', COMBINED],
  ] as const) {
    for (const property of [NoFalseDrift, PrTouchesOnlyRegions]) {
      const name = `${property.name} / ${scenario}`
      const test = KNOWN_FINDINGS.has(name) ? it.fails : it
      test(name, async () => {
        const result = await explore(bounds, property)
        console.info(`${name}: ${report(result)}`)
        expect(result.violation, report(result)).toBeUndefined()
      })
    }
  }
})
