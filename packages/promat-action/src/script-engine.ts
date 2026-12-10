import variant from '@jitl/quickjs-singlefile-cjs-release-sync'
import {
  newQuickJSWASMModuleFromVariant,
  type QuickJSContext,
  type QuickJSHandle,
} from 'quickjs-emscripten-core'

export type ScriptLimits = Readonly<{
  /** Interrupt-handler ticks. Deterministic for a given script and context. */
  steps: number
  /** Backstop for native work (regex backtracking) that ticks slowly. */
  wallMs: number
  memoryBytes: number
  /** 512 KiB overflows the WASM stack before QuickJS notices, and the module then aborts. */
  stackBytes: number
  outputBytes: number
}>

export const SCRIPT_LIMITS: ScriptLimits = {
  steps: 20_000,
  wallMs: 5_000,
  memoryBytes: 32 * 1024 * 1024,
  stackBytes: 256 * 1024,
  outputBytes: 64 * 1024,
}

export type ScriptFailure =
  | Readonly<{ kind: 'syntax'; message: string; line?: number }>
  | Readonly<{ kind: 'threw'; name: string; message: string; line?: number }>
  | Readonly<{ kind: 'no-default-function' }>
  | Readonly<{ kind: 'top-level-await' }>
  | Readonly<{ kind: 'not-a-string'; actual: string }>
  | Readonly<{ kind: 'over-limit'; limit: Exclude<keyof ScriptLimits, 'outputBytes'> }>
  | Readonly<{ kind: 'over-limit'; limit: 'outputBytes'; bytes: number }>
  | Readonly<{ kind: 'crashed'; message: string }>

export type ScriptOutcome =
  | Readonly<{ kind: 'markdown'; markdown: string }>
  | Readonly<{ kind: 'failed'; failure: ScriptFailure }>

const SCRIPT_FILE = 'promat-script.js'

/**
 * Runs inside the guest before the script. It makes every source of nondeterminism throw or read
 * as UTC, and evaluates to `run(namespace, contextJson)`, which calls the script's default export.
 */
const PRELUDE = String.raw`(() => {
  'use strict'
  const deny = what => () => {
    throw new TypeError(what + ' is not available in a Promat script: its output must depend only on the context.')
  }
  const RealDate = Date
  const proto = RealDate.prototype
  const utc = RealDate.UTC
  const realParse = RealDate.parse
  const ZONELESS_ISO = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)$/
  const HAS_ZONE = /(?:^|[\s\d])(?:Z|GMT|UTC?|[ECMP][SD]T)\b|[+-]\d{2}:?\d{2}\s*(?:\(.*\))?$/i
  const parse = text => {
    const value = String(text)
    if (ZONELESS_ISO.test(value)) return realParse(value + 'Z')
    if (HAS_ZONE.test(value)) return realParse(value)
    const asUtc = realParse(value + ' GMT')
    return Number.isNaN(asUtc) ? realParse(value) : asUtc
  }
  function SafeDate(...args) {
    if (new.target === undefined) deny('Date()')()
    if (args.length === 0) deny('new Date()')()
    const time =
      args.length === 1
        ? typeof args[0] === 'string' ? parse(args[0]) : args[0]
        : utc(...args)
    return Reflect.construct(RealDate, [time], new.target)
  }
  Object.defineProperties(SafeDate, {
    name: { value: 'Date' },
    prototype: { value: proto },
    UTC: { value: utc, writable: true, configurable: true },
    parse: { value: parse, writable: true, configurable: true },
    now: { value: deny('Date.now()'), writable: true, configurable: true },
  })
  proto.constructor = SafeDate
  globalThis.Date = SafeDate

  for (const unit of ['FullYear', 'Month', 'Date', 'Day', 'Hours', 'Minutes', 'Seconds', 'Milliseconds']) {
    proto['get' + unit] = proto['getUTC' + unit]
    if (unit !== 'Day') proto['set' + unit] = proto['setUTC' + unit]
  }
  const toUTCString = proto.toUTCString
  const dateString = date => {
    const [weekday, day, month, year] = toUTCString.call(date).replace(',', '').split(' ')
    return weekday + ' ' + month + ' ' + day + ' ' + year
  }
  const timeString = date => toUTCString.call(date).split(' ')[4] + ' GMT+0000'
  const methods = {
    getTimezoneOffset() { return 0 },
    getYear() { return this.getUTCFullYear() - 1900 },
    setYear: undefined,
    toDateString() { return dateString(this) },
    toTimeString() { return timeString(this) },
    toString() { return Number.isNaN(this.getTime()) ? 'Invalid Date' : dateString(this) + ' ' + timeString(this) },
  }
  methods.toLocaleString = methods.toString
  methods.toLocaleDateString = methods.toDateString
  methods.toLocaleTimeString = methods.toTimeString
  for (const [name, value] of Object.entries(methods)) {
    if (value === undefined) delete proto[name]
    else Object.defineProperty(proto, name, { value, writable: true, configurable: true })
  }

  Math.random = deny('Math.random()')
  delete globalThis.WeakRef
  delete globalThis.FinalizationRegistry

  const deepFreeze = value => {
    if (value !== null && (typeof value === 'object' || typeof value === 'function') && !Object.isFrozen(value)) {
      Object.freeze(value)
      for (const key of Object.keys(value)) deepFreeze(value[key])
    }
    return value
  }
  const longestRun = (text, char) => {
    let longest = 0
    let current = 0
    for (const c of text) {
      current = c === char ? current + 1 : 0
      if (current > longest) longest = current
    }
    return longest
  }
  const codeBlock = (lang, text) => {
    if (typeof lang !== 'string' || typeof text !== 'string') {
      throw new TypeError('codeBlock(lang, text) takes two strings.')
    }
    if (/[\s\x60]/.test(lang)) throw new TypeError('codeBlock: lang must not contain spaces or backticks.')
    const body = text.replace(/^(?:\r?\n)+|(?:\r?\n)+$/g, '')
    const fence = '\x60'.repeat(Math.max(3, longestRun(body, '\x60') + 1))
    return fence + lang + '\n' + body + '\n' + fence
  }
  const RealPromise = Promise
  const describe = value => {
    if (value instanceof RealPromise) return 'a Promise'
    if (value === null) return 'null'
    if (Array.isArray(value)) return 'an array'
    return typeof value === 'object' ? 'an object' : typeof value
  }
  return (namespace, contextJson) => {
    if (namespace instanceof RealPromise) return { problem: 'top-level-await' }
    const main = namespace.default
    if (typeof main !== 'function') return { problem: 'no-default-function' }
    const value = main(deepFreeze({ ...JSON.parse(contextJson), codeBlock }))
    return typeof value === 'string' ? { value } : { problem: 'not-a-string', actual: describe(value) }
  }
})()`

const ONE_LINE = 300
const oneLine = (value: unknown): string => {
  const text = String(value ?? '')
    .replace(/\s*\n[\s\S]*$/, '')
    .trim()
  return text.length > ONE_LINE ? `${text.slice(0, ONE_LINE - 1)}…` : text
}

type GuestError = Readonly<{ name: string; message: string; line?: number }>

const LINE_IN_SCRIPT = new RegExp(`${SCRIPT_FILE.replace('.', '\\.')}:(\\d+)`)

const readGuestError = (vm: QuickJSContext, handle: QuickJSHandle): GuestError => {
  const dumped: unknown = vm.dump(handle)
  if (typeof dumped !== 'object' || dumped === null) {
    return { name: 'Error', message: oneLine(dumped) }
  }
  const line = LINE_IN_SCRIPT.exec(String(Reflect.get(dumped, 'stack') ?? ''))?.[1]
  return {
    name: oneLine(Reflect.get(dumped, 'name')) || 'Error',
    message: oneLine(Reflect.get(dumped, 'message')),
    ...(line ? { line: Number(line) } : {}),
  }
}

type Stop = Readonly<{ limit: 'steps' | 'wallMs' }>

const classify = (error: GuestError, stopped: Stop | undefined): ScriptFailure => {
  if (stopped) {
    return { kind: 'over-limit', limit: stopped.limit }
  }
  if (error.name === 'InternalError' && error.message === 'out of memory') {
    return { kind: 'over-limit', limit: 'memoryBytes' }
  }
  if (error.name === 'InternalError' && error.message === 'stack overflow') {
    return { kind: 'over-limit', limit: 'stackBytes' }
  }
  return { kind: 'threw', ...error }
}

const failed = (failure: ScriptFailure): ScriptOutcome => ({ kind: 'failed', failure })

/**
 * Evaluates `source` as an ES module in a fresh QuickJS WASM instance and calls its default export
 * with the frozen context plus `codeBlock`. Strings in, one string out: no host function is ever
 * exposed and no module loader is installed, so imports fail. Never throws.
 */
export const evaluateScript = async (
  input: Readonly<{ source: string; contextJson: string; limits?: ScriptLimits }>
): Promise<ScriptOutcome> => {
  const limits = input.limits ?? SCRIPT_LIMITS
  try {
    // A fresh module per call: a trap or a corrupted heap cannot reach the next section.
    const quickjs = await newQuickJSWASMModuleFromVariant(variant)
    const runtime = quickjs.newRuntime()
    runtime.setMemoryLimit(limits.memoryBytes)
    runtime.setMaxStackSize(limits.stackBytes)
    let steps = 0
    let stopped: Stop | undefined
    const deadline = Date.now() + limits.wallMs
    runtime.setInterruptHandler(() => {
      steps += 1
      if (steps > limits.steps) stopped ??= { limit: 'steps' }
      else if (Date.now() > deadline) stopped ??= { limit: 'wallMs' }
      return stopped !== undefined
    })
    const vm = runtime.newContext()

    const prelude = vm.evalCode(PRELUDE, 'promat-prelude.js')
    if (prelude.error) {
      return failed({ kind: 'crashed', message: readGuestError(vm, prelude.error).message })
    }
    const run = prelude.value

    const loaded = vm.evalCode(input.source, SCRIPT_FILE, { type: 'module', strict: true })
    if (loaded.error) {
      const error = readGuestError(vm, loaded.error)
      return failed(
        error.name === 'SyntaxError' && !stopped
          ? { kind: 'syntax', message: error.message, ...(error.line ? { line: error.line } : {}) }
          : classify(error, stopped)
      )
    }

    const called = vm.callFunction(run, vm.undefined, loaded.value, vm.newString(input.contextJson))
    if (called.error) {
      return failed(classify(readGuestError(vm, called.error), stopped))
    }

    const problem = vm.getProp(called.value, 'problem').consume(handle => vm.dump(handle))
    if (problem === 'no-default-function' || problem === 'top-level-await') {
      return failed({ kind: problem })
    }
    const value = vm.getProp(called.value, 'value')
    if (problem !== undefined || vm.typeof(value) !== 'string') {
      const actual = vm.getProp(called.value, 'actual').consume(handle => vm.dump(handle))
      return failed({ kind: 'not-a-string', actual: oneLine(actual) || 'not a string' })
    }

    const markdown = vm.getString(value)
    const bytes = new TextEncoder().encode(markdown).length
    if (bytes > limits.outputBytes) {
      return failed({ kind: 'over-limit', limit: 'outputBytes', bytes })
    }
    return { kind: 'markdown', markdown }
  } catch (error) {
    // Host-side traps (WASM aborts, a stack overflow in the glue) cost this section, not the run.
    return failed({
      kind: 'crashed',
      message: oneLine(error instanceof Error ? error.message : error),
    })
  }
}
