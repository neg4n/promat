import { createToken, type IToken, Lexer } from 'chevrotain'

import type { PromatError, PromatErrorLocation, PromatSectionType, SpecEntry } from './promat-types'

const Pipe = createToken({
  name: 'Pipe',
  pattern: /\|/,
})

const Equals = createToken({
  name: 'Equals',
  pattern: /=/,
})

const StringLiteral = createToken({
  name: 'StringLiteral',
  // Matches a double-quoted string with support for escaping \" and \\.
  pattern: /"([^"\\]|\\["\\])*"/,
})

const BareValue = createToken({
  name: 'BareValue',
  // Any non-empty run of non-whitespace characters that does not contain
  // pipe, equals, or quotes. Whitespace is tokenised separately and skipped.
  pattern: /[^"|\s=][^|\s=]*/,
})

const WhiteSpace = createToken({
  name: 'WhiteSpace',
  pattern: /[ \t]+/,
  group: Lexer.SKIPPED,
})

const allTokens = [WhiteSpace, Pipe, Equals, StringLiteral, BareValue]

const specLexer = new Lexer(allTokens)

const normalizeValue = (rawTokenImage: string | undefined): string => {
  const raw = rawTokenImage ?? ''
  if (raw.length >= 2 && raw.startsWith('"') && raw.endsWith('"')) {
    const inner = raw.slice(1, -1)
    return inner.replace(/\\(["\\])/g, (_, captured: string) => captured)
  }

  return raw
}

const makeLocation = (offset: number, line: number, column?: number): PromatErrorLocation =>
  column === undefined ? { offset, line } : { offset, line, column }

const parseLineTokens = (
  tokens: ReadonlyArray<IToken>,
  sectionType: PromatSectionType,
  sectionId: string,
  lineNumber: number
): { entry?: SpecEntry; error?: PromatError } => {
  if (tokens.length === 0) {
    return {}
  }

  let index = 0
  const first = tokens[index]
  if (!first) {
    return {}
  }

  if (first.tokenType !== BareValue) {
    return {
      error: {
        kind: 'spec-parse',
        message: 'Expected entry kind identifier at start of line.',
        sectionType,
        sectionId,
        location: makeLocation(first.startOffset, lineNumber, first.startColumn),
      },
    }
  }

  const kind = first.image
  index += 1

  const params: Record<string, string> = {}

  if (index >= tokens.length) {
    return {
      error: {
        kind: 'spec-parse',
        message: 'Expected at least one "|key=value" pair after entry kind.',
        sectionType,
        sectionId,
        location: makeLocation(first.startOffset, lineNumber, first.startColumn),
      },
    }
  }

  while (index < tokens.length) {
    const pipeToken = tokens[index]
    if (!pipeToken) {
      return {
        error: {
          kind: 'spec-parse',
          message: 'Expected "|" before key=value pair.',
          sectionType,
          sectionId,
          location: makeLocation(first.startOffset, lineNumber, first.startColumn),
        },
      }
    }
    if (pipeToken.tokenType !== Pipe) {
      return {
        error: {
          kind: 'spec-parse',
          message: 'Expected "|" before key=value pair.',
          sectionType,
          sectionId,
          location: makeLocation(pipeToken.startOffset, lineNumber, pipeToken.startColumn),
        },
      }
    }

    index += 1
    if (index >= tokens.length) {
      return {
        error: {
          kind: 'spec-parse',
          message: 'Expected key identifier after "|".',
          sectionType,
          sectionId,
          location: makeLocation(pipeToken.startOffset, lineNumber, pipeToken.startColumn),
        },
      }
    }

    const keyToken = tokens[index]
    if (!keyToken) {
      return {
        error: {
          kind: 'spec-parse',
          message: 'Expected key identifier after "|".',
          sectionType,
          sectionId,
          location: makeLocation(pipeToken.startOffset, lineNumber, pipeToken.startColumn),
        },
      }
    }
    if (keyToken.tokenType !== BareValue) {
      return {
        error: {
          kind: 'spec-parse',
          message: 'Expected key identifier after "|".',
          sectionType,
          sectionId,
          location: makeLocation(keyToken.startOffset, lineNumber, keyToken.startColumn),
        },
      }
    }

    const key = keyToken.image
    index += 1

    const possibleEquals = tokens[index]
    if (possibleEquals === undefined || possibleEquals.tokenType !== Equals) {
      const token = possibleEquals ?? keyToken
      return {
        error: {
          kind: 'spec-parse',
          message: 'Expected "=" after key identifier.',
          sectionType,
          sectionId,
          location: makeLocation(token.startOffset, lineNumber, token.startColumn),
        },
      }
    }

    const equalsToken = possibleEquals
    index += 1

    if (index >= tokens.length) {
      return {
        error: {
          kind: 'spec-parse',
          message: 'Expected value after "=".',
          sectionType,
          sectionId,
          location: makeLocation(equalsToken.startOffset, lineNumber, equalsToken.startColumn),
        },
      }
    }

    const valueToken = tokens[index]
    if (!valueToken) {
      return {
        error: {
          kind: 'spec-parse',
          message: 'Expected value after "=".',
          sectionType,
          sectionId,
          location: makeLocation(keyToken.startOffset, lineNumber, keyToken.startColumn),
        },
      }
    }
    const isString = valueToken.tokenType === StringLiteral
    const isBare = valueToken.tokenType === BareValue
    if (!isString && !isBare) {
      return {
        error: {
          kind: 'spec-parse',
          message: 'Expected string or bare value after "=".',
          sectionType,
          sectionId,
          location: makeLocation(valueToken.startOffset, lineNumber, valueToken.startColumn),
        },
      }
    }

    const value = normalizeValue(valueToken.image)
    params[key] = value
    index += 1
  }

  return {
    entry: {
      kind,
      params,
      line: lineNumber,
      original: '',
    },
  }
}

export type ParsedSpecBlock = Readonly<{
  entries: ReadonlyArray<SpecEntry>
  errors: ReadonlyArray<PromatError>
}>

export const parseSpecBlock = (
  specText: string,
  sectionType: PromatSectionType,
  sectionId: string
): ParsedSpecBlock => {
  const errors: PromatError[] = []
  const entries: SpecEntry[] = []

  const normalized = specText.replace(/\r\n/g, '\n')
  const lines = normalized.split('\n')

  for (let index = 0; index < lines.length; index += 1) {
    const lineNumber = index + 1
    const rawLine = lines[index] ?? ''
    const trimmed = rawLine.trim()

    if (trimmed === '' || trimmed.startsWith('#')) {
      continue
    }

    const lexResult = specLexer.tokenize(trimmed)

    if (lexResult.errors.length > 0) {
      const lexError = lexResult.errors[0]
      if (!lexError) {
        continue
      }
      errors.push({
        kind: 'spec-lex',
        message: lexError.message,
        sectionType,
        sectionId,
        location: makeLocation(lexError.offset, lineNumber, lexError.column),
      })
      continue
    }

    const { entry, error } = parseLineTokens(lexResult.tokens, sectionType, sectionId, lineNumber)

    if (error !== undefined) {
      errors.push(error)
      continue
    }

    if (entry !== undefined) {
      entries.push({
        ...entry,
        original: rawLine,
      })
    }
  }

  return {
    entries,
    errors,
  }
}
