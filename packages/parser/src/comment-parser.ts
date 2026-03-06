import type { PromatComment } from './promat-types'
import { toSectionType } from './promat-types'

const COMMENT_PATTERN = /^<!--\s+([\s\S]*?)\s+-->$/

const parseHeaderOptions = (
  tokens: ReadonlyArray<string>
): Readonly<Record<string, string>> | undefined => {
  if (tokens.length === 0) {
    return {}
  }

  const options: Record<string, string> = {}

  for (const token of tokens) {
    const separatorIndex = token.indexOf('=')
    if (separatorIndex <= 0 || separatorIndex === token.length - 1) {
      return undefined
    }

    const key = token.slice(0, separatorIndex)
    const value = token.slice(separatorIndex + 1)
    if (!key || !value) {
      return undefined
    }

    options[key] = value
  }

  return options
}

const parseCommentHeader = (
  headerLine: string
):
  | {
      kind: string
      sectionType: string
      sectionId: string
      options: Readonly<Record<string, string>>
    }
  | undefined => {
  const parts = headerLine.trim().split(/\s+/)

  if (parts.length < 2) {
    return undefined
  }

  const headerPart = parts[0]
  if (!headerPart) {
    return undefined
  }

  const headerSegments = headerPart.split(':')

  if (headerSegments.length !== 3) {
    return undefined
  }

  const [keyword, kind, sectionType] = headerSegments

  if (keyword !== 'promat' || !kind || !sectionType) {
    return undefined
  }

  if (kind !== 'spec' && kind !== 'begin' && kind !== 'end') {
    return undefined
  }

  const sectionId = parts[1]

  if (!sectionId) {
    return undefined
  }

  if (/\s/.test(sectionId)) {
    return undefined
  }

  const options = parseHeaderOptions(parts.slice(2))
  if (!options) {
    return undefined
  }

  return {
    kind,
    sectionType,
    sectionId,
    options,
  }
}

export const parsePromatComment = (value: string): PromatComment | undefined => {
  const match = COMMENT_PATTERN.exec(value)
  if (!match) {
    return undefined
  }

  const inner = match[1] ?? ''
  const lines = inner.split(/\r?\n/)
  const headerLine = lines[0]?.trim() ?? ''

  const parsed = parseCommentHeader(headerLine)
  if (!parsed) {
    return undefined
  }

  const { kind, sectionType: rawType, sectionId, options } = parsed
  const sectionType = toSectionType(rawType)
  if (!sectionType) {
    return undefined
  }

  if (kind !== 'spec' && Object.keys(options).length > 0) {
    return undefined
  }

  if (kind === 'spec') {
    const dynamicValue = options['dynamic']
    if (dynamicValue && dynamicValue !== 'true' && dynamicValue !== 'false') {
      return undefined
    }

    const dynamic = dynamicValue === 'true'

    const contentLines = lines.slice(1)
    let lastLineIndex = contentLines.length - 1
    for (let i = contentLines.length - 1; i >= 0; i--) {
      if (contentLines[i]?.trim() !== '') {
        lastLineIndex = i
        break
      }
    }
    const specText = contentLines.slice(0, lastLineIndex + 1).join('\n')
    return {
      kind: 'spec',
      sectionType,
      sectionId,
      specText,
      dynamic,
    }
  }

  return {
    kind: kind as 'begin' | 'end',
    sectionType,
    sectionId,
  }
}
