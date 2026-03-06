import {
  makeSpecKey,
  type PromatError,
  type PromatSectionType,
  parsePromatComment,
  parseSpecBlock,
} from '@promat/parser'
import type { Root } from 'mdast'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { gfmFromMarkdown, gfmToMarkdown } from 'mdast-util-gfm'
import { toMarkdown } from 'mdast-util-to-markdown'
import { gfm } from 'micromark-extension-gfm'
import type { Plugin } from 'unified'
import type { Node, Parent, Point } from 'unist'
import { html, type PromatHtml, type PromatHtmlResult } from './html'

export type PromatRemarkOptions = Readonly<{
  onSection: PromatSectionHandler
  onError?: (error: PromatError) => void
}>

type ParsedSpec = ReturnType<typeof parseSpecBlock>

export type PromatSectionSpec = Readonly<{
  sectionType: PromatSectionType
  sectionId: string
  specText: string
  dynamic: boolean
  entries: ParsedSpec['entries']
  errors: ParsedSpec['errors']
}>

export type PromatSectionContent = string | Node | ReadonlyArray<Node> | PromatHtmlResult

export type PromatSectionResult =
  | Readonly<{ action: 'keep' }>
  | Readonly<{ action: 'remove' }>
  | Readonly<{ action: 'replace'; content: PromatSectionContent }>

export type PromatSectionContext = Readonly<{
  sectionType: PromatSectionType
  sectionId: string
  spec?: PromatSectionSpec
  previous: Readonly<{
    nodes: ReadonlyArray<Node>
    markdown: string
  }>
  html: PromatHtml
  keep: () => PromatSectionResult
  remove: () => PromatSectionResult
  replace: (content: PromatSectionContent) => PromatSectionResult
}>

export type PromatSectionHandler = (
  context: PromatSectionContext
) =>
  | Promise<PromatSectionResult | PromatSectionContent | undefined>
  | PromatSectionResult
  | PromatSectionContent
  | undefined

type PromatSpecEntry = Readonly<{
  sectionType: PromatSectionType
  sectionId: string
  specText: string
  parsed: ParsedSpec
  dynamic: boolean
}>

const reportSpecErrors = (
  parsed: ParsedSpec,
  options: PromatRemarkOptions,
  file: { message: (reason: string, place?: Point) => unknown },
  sectionType: PromatSectionType,
  sectionId: string,
  nodePosition?: { start: Point; end?: Point }
) => {
  for (const error of parsed.errors) {
    options.onError?.(error)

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

const parseMarkdownNodes = (markdown: string): ReadonlyArray<Node> => {
  if (!markdown.trim()) {
    return []
  }

  const tree = fromMarkdown(markdown, {
    extensions: [gfm()],
    mdastExtensions: [gfmFromMarkdown()],
  }) as Root

  return tree.children as Node[]
}

const toMarkdownString = (nodes: ReadonlyArray<Node>): string => {
  if (nodes.length === 0) {
    return ''
  }

  const root: Root = {
    type: 'root',
    children: nodes as Root['children'],
  }

  return toMarkdown(root, {
    extensions: [gfmToMarkdown()],
  })
}

const isNode = (value: unknown): value is Node => {
  return !!value && typeof value === 'object' && !Array.isArray(value) && 'type' in value
}

const normalizeResult = (
  result: PromatSectionResult | PromatSectionContent | undefined,
  context: PromatSectionContext
): PromatSectionResult => {
  if (!result) {
    return context.keep()
  }

  if (typeof result === 'string' || Array.isArray(result) || isNode(result)) {
    return context.replace(result as PromatSectionContent)
  }

  return result as PromatSectionResult
}

const flattenNodes = (value: PromatSectionContent): ReadonlyArray<Node> => {
  if (Array.isArray(value)) {
    const flattened: Node[] = []
    for (const entry of value) {
      if (Array.isArray(entry)) {
        flattened.push(...(entry as Node[]))
      } else {
        flattened.push(entry as Node)
      }
    }
    return flattened
  }

  if (typeof value === 'string') {
    return parseMarkdownNodes(value)
  }

  return [value as Node]
}

const normalizeContent = (content: PromatSectionContent): ReadonlyArray<Node> => {
  if (typeof content === 'string') {
    return parseMarkdownNodes(content)
  }

  return flattenNodes(content)
}

const findMatchingEnd = (
  children: ReadonlyArray<Node>,
  startIndex: number,
  sectionType: PromatSectionType,
  sectionId: string
) => {
  for (let index = startIndex; index < children.length; index += 1) {
    const node = children[index]
    if (node?.type !== 'html') {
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

const findMatchingBegin = (
  children: ReadonlyArray<Node>,
  startIndex: number,
  sectionType: PromatSectionType,
  sectionId: string
) => {
  for (let index = startIndex; index < children.length; index += 1) {
    const node = children[index]
    if (node?.type !== 'html') {
      continue
    }

    const htmlNode = node as { value?: string }
    if (typeof htmlNode.value !== 'string') {
      continue
    }

    const comment = parsePromatComment(htmlNode.value)
    if (!comment || comment.kind !== 'begin') {
      continue
    }

    if (comment.sectionType === sectionType && comment.sectionId === sectionId) {
      return index
    }
  }

  return -1
}

const collectSpecs = (
  parent: Parent,
  specs: Map<string, PromatSpecEntry>,
  file: { message: (reason: string, place?: Point) => unknown },
  options: PromatRemarkOptions
) => {
  const children = parent.children as Node[]

  for (let index = 0; index < children.length; index += 1) {
    const node = children[index]

    if (node?.type === 'html') {
      const htmlNode = node as { value?: string; position?: { start: Point; end?: Point } }
      if (typeof htmlNode.value === 'string') {
        const comment = parsePromatComment(htmlNode.value)
        if (comment?.kind === 'spec') {
          const beginIndex = findMatchingBegin(
            children,
            index + 1,
            comment.sectionType,
            comment.sectionId
          )
          const specNodes = beginIndex === -1 ? [] : children.slice(index + 1, beginIndex)
          const specText = toMarkdownString(specNodes).trim()
          const parsed = parseSpecBlock(specText, comment.sectionType, comment.sectionId)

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
            specText,
            parsed,
            dynamic: comment.dynamic,
          })
        }
      }
    }

    if (node && typeof node === 'object' && 'children' in node) {
      collectSpecs(node as Parent, specs, file, options)
    }
  }
}

const processParent = async (
  parent: Parent,
  specs: Map<string, PromatSpecEntry>,
  file: { message: (message: string) => void },
  options: PromatRemarkOptions
) => {
  const children = parent.children as Node[]
  let index = 0

  while (index < children.length) {
    const node = children[index]

    if (node?.type === 'html') {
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

            const insertIndex = index + 1
            const deleteCount = endIndex - insertIndex
            const previousNodes = children.slice(insertIndex, endIndex)

            const spec = specEntry
              ? {
                  sectionType: specEntry.sectionType,
                  sectionId: specEntry.sectionId,
                  specText: specEntry.specText,
                  dynamic: specEntry.dynamic,
                  entries: specEntry.parsed.entries,
                  errors: specEntry.parsed.errors,
                }
              : undefined

            const context: PromatSectionContext = {
              sectionType: comment.sectionType,
              sectionId: comment.sectionId,
              ...(spec ? { spec } : {}),
              previous: {
                nodes: previousNodes,
                markdown: toMarkdownString(previousNodes),
              },
              html,
              keep: () => ({ action: 'keep' }),
              remove: () => ({ action: 'remove' }),
              replace: content => ({ action: 'replace', content }),
            }

            const resolved = normalizeResult(await options.onSection(context), context)

            if (resolved.action === 'replace') {
              const replacement = normalizeContent(resolved.content)
              children.splice(insertIndex, deleteCount, ...replacement)
              index = insertIndex + replacement.length + 1
              continue
            }

            if (resolved.action === 'remove') {
              children.splice(insertIndex, deleteCount)
              index = insertIndex + 1
              continue
            }

            index = endIndex + 1
            continue
          }
        }
      }
    }

    if (node && typeof node === 'object' && 'children' in node) {
      await processParent(node as Parent, specs, file, options)
    }

    index += 1
  }
}

export const remarkPromat: Plugin<[PromatRemarkOptions]> = options => {
  if (!options?.onSection) {
    throw new Error('remarkPromat requires an onSection callback.')
  }

  return async (tree, file) => {
    const specs = new Map<string, PromatSpecEntry>()

    if (tree && typeof tree === 'object' && 'children' in tree) {
      collectSpecs(tree as Parent, specs, file, options)
      await processParent(tree as Parent, specs, file, options)
    }
  }
}
