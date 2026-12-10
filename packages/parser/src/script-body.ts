import type { PromatError } from './promat-types'

export const MAX_SCRIPT_BODY_BYTES = 32 * 1024

// The action's region scanner treats such a line as a code fence and blanks every line after it.
const FENCE_LINE = /^ {0,3}(`{3,}|~{3,})/

/**
 * Checks the body of a `script` spec. The body is used as written; only these problems are reported:
 * an empty body, a body over 32 KiB, and a line that opens a code fence.
 */
export const parseScriptBody = (
  specText: string,
  sectionId: string
): ReadonlyArray<PromatError> => {
  const error = (message: string, line?: number, offset = 0): PromatError => ({
    kind: 'spec-script',
    message,
    sectionType: 'script',
    sectionId,
    location: line === undefined ? { offset } : { offset, line, column: 1 },
  })

  if (specText.trim() === '') {
    return [error('the script is empty. Write an ES module with `export default` a function.')]
  }

  const errors: PromatError[] = []
  const bytes = new TextEncoder().encode(specText).length
  if (bytes > MAX_SCRIPT_BODY_BYTES) {
    errors.push(error(`the script is ${bytes} bytes; the limit is ${MAX_SCRIPT_BODY_BYTES}.`))
  }

  let offset = 0
  specText.split('\n').forEach((line, index) => {
    if (FENCE_LINE.test(line)) {
      errors.push(
        error(
          `line ${index + 1} starts with a code fence. Build fences with codeBlock(lang, text).`,
          index + 1,
          offset
        )
      )
    }
    offset += line.length + 1
  })

  return errors
}
