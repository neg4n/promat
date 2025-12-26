import {
  type PromatError,
  type PromatSectionType,
  parseSpecBlock,
  toSectionType,
} from '@promat/parser'
import type { Plugin } from 'unified'
import type { Literal, Node, Parent, Point } from 'unist'
import { visit } from 'unist-util-visit'

export type PromatRemarkOptions = Readonly<{
  onError?: (error: PromatError) => void
}>

type ParsedSpec = ReturnType<typeof parseSpecBlock>

type PromatSpecEntry = Readonly<{
  sectionType: PromatSectionType
  sectionId: string
  parsed: ParsedSpec
}>

type PromatComment =
  | Readonly<{
      kind: 'spec'
      sectionType: PromatSectionType
      sectionId: string
      specText: string
    }>
  | Readonly<{
      kind: 'begin' | 'end'
      sectionType: PromatSectionType
      sectionId: string
    }>

const COMMENT_PATTERN = /^<!--([\s\S]*?)-->$/
const HEADER_PATTERN = /^promat:(spec|begin|end):([a-z-]+)\s+([^\s]+)\s*$/

const makeSpecKey = (sectionType: PromatSectionType, sectionId: string): string =>
  `${sectionType}:${sectionId}`

const parsePromatComment = (value: string): PromatComment | undefined => {
  const match = COMMENT_PATTERN.exec(value)
  if (!match) {
    return undefined
  }

  const inner = match[1] ?? ''
  const lines = inner.split(/\r?\n/)
  const headerLine = lines[0]?.trim() ?? ''
  const headerMatch = HEADER_PATTERN.exec(headerLine)
  if (!headerMatch) {
    return undefined
  }

  const [, kind, rawType, sectionId] = headerMatch
  if (!rawType || !sectionId) {
    return undefined
  }
  const sectionType = toSectionType(rawType)
  if (!sectionType) {
    return undefined
  }

  if (kind === 'spec') {
    const specText = lines.slice(1).join('\n')
    return {
      kind: 'spec',
      sectionType,
      sectionId,
      specText,
    }
  }

  return {
    kind: kind as 'begin' | 'end',
    sectionType,
    sectionId,
  }
}

const reportSpecErrors = (
  parsed: ParsedSpec,
  options: PromatRemarkOptions | undefined,
  file: { message: (reason: string, place?: Point) => unknown },
  sectionType: PromatSectionType,
  sectionId: string,
  nodePosition?: { start: Point; end?: Point }
): void => {
  for (const error of parsed.errors) {
    options?.onError?.(error)

    const reason = `Promat spec error in ${sectionType} ${sectionId}: ${error.message}`

    if (nodePosition && error.location?.line) {
      const specContentStartLine = nodePosition.start.line + 1
      const absoluteLine = specContentStartLine + (error.location.line - 1)
      const absoluteColumn =
        error.location.column !== undefined
          ? error.location.column + (error.location.line === 1 ? nodePosition.start.column : 1)
          : undefined

      const place: Point = {
        line: absoluteLine,
        column: absoluteColumn ?? 1,
        offset: nodePosition.start.offset
          ? nodePosition.start.offset + (error.location.offset ?? 0)
          : undefined,
      }

      const message = file.message(reason, place) as {
        ruleId?: string
        source?: string
        cause?: Error
        file?: string
        url?: string
      }
      message.ruleId = error.kind
      message.source = '@promat/core'
      message.file = '<in-memory>'
      message.url = '<in-memory>'
      if (error.cause) {
        message.cause = error.cause
      }
    } else {
      const locationSuffix = error.location?.line ? ` (line ${error.location.line})` : ''
      const message = file.message(`${reason}${locationSuffix}`) as {
        ruleId?: string
        source?: string
        cause?: Error
        file?: string
        url?: string
      }
      message.ruleId = error.kind
      message.source = '@promat/core'
      message.file = '<in-memory>'
      message.url = '<in-memory>'
      if (error.cause) {
        message.cause = error.cause
      }
    }
  }
}

type TextNode = Literal & {
  type: 'text'
  value: string
}

const makeTextNode = (value: string): TextNode => ({
  type: 'text',
  value,
})

const makeParagraph = (value: string): Parent => ({
  type: 'paragraph',
  children: [makeTextNode(value)],
})

const buildPlaceholderNodes = (
  label: string,
  sectionId: string,
  parsed?: ParsedSpec
): ReadonlyArray<Node> => {
  const entries = parsed?.entries.length ?? 0
  const errors = parsed?.errors.length ?? 0
  const lines = [`Promat ${label} placeholder for "${sectionId}".`, `Entries: ${entries}.`]

  if (!parsed) {
    lines.push('Spec block missing; output generated with defaults.')
  }

  if (errors > 0) {
    lines.push(`Spec errors: ${errors}.`)
  }

  return lines.map(makeParagraph)
}

const placeholderRenderers: Record<
  PromatSectionType,
  (sectionId: string, parsed?: ParsedSpec) => ReadonlyArray<Node>
> = {
  badges: (sectionId, parsed) => buildPlaceholderNodes('badges', sectionId, parsed),
  contributors: (sectionId, parsed) => buildPlaceholderNodes('contributors', sectionId, parsed),
  install: (sectionId, parsed) => buildPlaceholderNodes('install', sectionId, parsed),
  license: (sectionId, parsed) => buildPlaceholderNodes('license', sectionId, parsed),
  'related-projects': (sectionId, parsed) =>
    buildPlaceholderNodes('related-projects', sectionId, parsed),
}

const findMatchingEnd = (
  children: ReadonlyArray<Node>,
  startIndex: number,
  sectionType: PromatSectionType,
  sectionId: string
): number => {
  for (let index = startIndex; index < children.length; index += 1) {
    const node = children[index]
    if (!node || node.type !== 'html') {
      continue
    }

    const htmlNode = node as { value?: string }
    if (typeof htmlNode.value !== 'string') {
      continue
    }

    const comment = parsePromatComment(htmlNode.value)
    if (!comment || comment.kind !== 'end') {
      continue
    }

    if (comment.sectionType === sectionType && comment.sectionId === sectionId) {
      return index
    }
  }

  return -1
}

const processParent = (
  parent: Parent,
  specs: Map<string, PromatSpecEntry>,
  file: { message: (message: string) => void }
): void => {
  const children = parent.children as Node[]
  let index = 0

  while (index < children.length) {
    const node = children[index]

    if (node && node.type === 'html') {
      const htmlNode = node as { value?: string }
      if (typeof htmlNode.value === 'string') {
        const comment = parsePromatComment(htmlNode.value)
        if (comment?.kind === 'begin') {
          const endIndex = findMatchingEnd(
            children,
            index + 1,
            comment.sectionType,
            comment.sectionId
          )
          if (endIndex !== -1) {
            const specKey = makeSpecKey(comment.sectionType, comment.sectionId)
            const specEntry = specs.get(specKey)
            if (!specEntry) {
              file.message(
                `Promat spec block missing for ${comment.sectionType} ${comment.sectionId}.`
              )
            }

            const placeholder = placeholderRenderers[comment.sectionType](
              comment.sectionId,
              specEntry?.parsed
            )

            const insertIndex = index + 1
            const deleteCount = endIndex - insertIndex
            children.splice(insertIndex, deleteCount, ...placeholder)

            const newEndIndex = insertIndex + placeholder.length
            index = newEndIndex + 1
            continue
          }
        }
      }
    }

    if (node && typeof node === 'object' && 'children' in node) {
      processParent(node as Parent, specs, file)
    }

    index += 1
  }
}

export const remarkPromat: Plugin<[PromatRemarkOptions?]> = options => {
  return (tree, file) => {
    const specs = new Map<string, PromatSpecEntry>()

    visit(tree, 'html', node => {
      const htmlNode = node as { value?: string; position?: { start: Point; end?: Point } }
      if (typeof htmlNode.value !== 'string') {
        return
      }

      const comment = parsePromatComment(htmlNode.value)
      if (!comment || comment.kind !== 'spec') {
        return
      }

      const parsed = parseSpecBlock(comment.specText, comment.sectionType, comment.sectionId)
      reportSpecErrors(
        parsed,
        options,
        file,
        comment.sectionType,
        comment.sectionId,
        htmlNode.position
      )
      specs.set(makeSpecKey(comment.sectionType, comment.sectionId), {
        sectionType: comment.sectionType,
        sectionId: comment.sectionId,
        parsed,
      })
    })

    if (tree && typeof tree === 'object' && 'children' in tree) {
      processParent(tree as Parent, specs, file)
    }
  }
}
