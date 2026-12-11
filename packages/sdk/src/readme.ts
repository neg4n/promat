import {
  makeSpecKey,
  type PromatComment,
  parsePromatComment,
  parseScriptBody,
  parseSpecBlock,
} from '@promat/parser'
import {
  BADGE_STYLES,
  BADGE_TYPES,
  type BadgeStyle,
  type BadgeType,
  type BadgeUsage,
  type SectionUsage,
  UNSTYLED_BADGE_TYPES,
  type UnstyledBadgeType,
} from './types'

type SpecComment = Extract<PromatComment, { kind: 'spec' }>

const FENCE_PATTERN = /^ {0,3}(`{3,}|~{3,})/

/** Blanks fenced code lines, as promat-action's `maskFencedCode` does, so documented examples are not counted. */
const maskFencedCode = (lines: ReadonlyArray<string>): ReadonlyArray<string> => {
  let openFence: string | undefined

  return lines.map(line => {
    const fence = FENCE_PATTERN.exec(line)?.[1]
    if (openFence === undefined) {
      if (fence) {
        openFence = fence
        return ''
      }
      return line
    }
    if (fence && fence[0] === openFence[0] && fence.length >= openFence.length) {
      openFence = undefined
    }
    return ''
  })
}

/**
 * The specs whose region promat-action would render, in the order of their begin markers. Same rules as the
 * action's `locatePromatSections` (a parity test compares them): the last spec for a key wins, the last begin
 * for a key wins, and the section counts only when its last end comes after that begin.
 */
const locateSpecs = (markdown: string): ReadonlyArray<SpecComment> => {
  const lines = maskFencedCode(markdown.split(/\r?\n/))
  const specs = new Map<string, SpecComment>()
  const begins = new Map<string, number>()
  const ends = new Map<string, number>()

  for (const match of lines.join('\n').matchAll(/<!--\s+[\s\S]*?\s+-->/g)) {
    const comment = parsePromatComment(match[0])
    if (comment?.kind === 'spec') {
      specs.set(makeSpecKey(comment.sectionType, comment.sectionId), comment)
    }
  }

  lines.forEach((line, index) => {
    const comment = parsePromatComment(line.trim())
    if (comment?.kind === 'begin') {
      begins.set(makeSpecKey(comment.sectionType, comment.sectionId), index)
    } else if (comment?.kind === 'end') {
      ends.set(makeSpecKey(comment.sectionType, comment.sectionId), index)
    }
  })

  return [...begins].flatMap(([key, begin]) => {
    const end = ends.get(key)
    const spec = specs.get(key)
    return end !== undefined && end > begin && spec !== undefined ? [spec] : []
  })
}

const toUsage = (spec: SpecComment): SectionUsage => {
  const common = { id: spec.sectionId, dynamic: spec.dynamic }
  if (spec.sectionType === 'script') {
    return {
      ...common,
      type: spec.sectionType,
      specErrors: parseScriptBody(spec.specText, spec.sectionId).length,
      bytes: new TextEncoder().encode(spec.specText).length,
    }
  }
  const { entries, errors } = parseSpecBlock(spec.specText, spec.sectionType, spec.sectionId)
  return {
    ...common,
    type: spec.sectionType,
    specErrors: errors.length,
    entries: entries.map(({ kind, params }) => ({ kind, params })),
  }
}

/**
 * The sections Promat manages in this Markdown: a spec comment plus a begin/end region with the same
 * `<type>:<id>`, outside fenced code. Sections with spec errors are included, with `specErrors` set.
 */
export const parseReadmeUsage = (markdown: string): ReadonlyArray<SectionUsage> =>
  locateSpecs(markdown).map(toUsage)

const isBadgeType = (value: string | undefined): value is BadgeType =>
  BADGE_TYPES.some(type => type === value)
const isBadgeStyle = (value: string): value is BadgeStyle =>
  BADGE_STYLES.some(style => style === value)
const isUnstyled = (type: BadgeType): type is UnstyledBadgeType =>
  UNSTYLED_BADGE_TYPES.some(unstyled => unstyled === type)

/**
 * The badges a `badges` section declares (SPEC.md 4.1). Type: the entry kind, or `type` of a `badge` entry.
 * Style: the badge's `style`, else the first `config` entry's, else `flat`; `null` for a card, which has none.
 * Empty for any other section.
 */
export const badgesOf = (section: SectionUsage): ReadonlyArray<BadgeUsage> => {
  if (section.type !== 'badges') {
    return []
  }
  const config = section.entries.find(entry => entry.kind === 'config')?.params ?? {}
  return section.entries.flatMap((entry): ReadonlyArray<BadgeUsage> => {
    if (entry.kind === 'config') {
      return []
    }
    const kind = entry.kind.trim()
    const type = kind === 'badge' ? entry.params['type'] : kind
    const style = entry.params['style'] ?? config['style'] ?? 'flat'
    const counted = isBadgeStyle(style) ? style : 'other'
    if (!isBadgeType(type)) {
      return [{ type: 'other', style: counted }]
    }
    return [isUnstyled(type) ? { type, style: null } : { type, style: counted }]
  })
}
