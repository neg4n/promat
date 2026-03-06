import htm from 'htm'
import type { Node } from 'unist'

type HtmlNode = Node & { [key: string]: unknown }

type HtmlChild = HtmlNode | string | number | boolean | null | undefined | ReadonlyArray<HtmlChild>

type HtmlProps = Readonly<Record<string, unknown>> | null

const toText = (value: string): HtmlNode => ({
  type: 'text',
  value,
})

const normalizeChildren = (children: ReadonlyArray<HtmlChild>): HtmlNode[] => {
  const result: HtmlNode[] = []

  for (const child of children) {
    if (child == null || child === false) {
      continue
    }

    if (typeof child === 'string' || typeof child === 'number') {
      result.push(toText(String(child)))
      continue
    }

    if (Array.isArray(child)) {
      result.push(...normalizeChildren(child))
      continue
    }

    if (typeof child === 'object' && 'type' in child) {
      result.push(child as HtmlNode)
    }
  }

  return result
}

const ensureBlockChildren = (children: ReadonlyArray<HtmlChild>): HtmlNode[] => {
  const normalized = normalizeChildren(children)
  if (normalized.length === 0) {
    return []
  }

  const [first] = normalized
  if (first && first.type === 'paragraph') {
    return normalized
  }

  return [
    {
      type: 'paragraph',
      children: normalized,
    },
  ]
}

const toValue = (children: ReadonlyArray<HtmlChild>): string => {
  return normalizeChildren(children)
    .map(child => {
      if (typeof child === 'string') {
        return child
      }
      if ('value' in child && typeof child['value'] === 'string') {
        return child['value']
      }
      return ''
    })
    .join('')
}

const h = (tag: string, props: HtmlProps, ...children: HtmlChild[]): HtmlNode | HtmlNode[] => {
  const attrs = props ?? {}

  switch (tag) {
    case 'fragment':
      return normalizeChildren(children)
    case 'p':
    case 'paragraph':
      return {
        type: 'paragraph',
        children: normalizeChildren(children),
      }
    case 'strong':
      return {
        type: 'strong',
        children: normalizeChildren(children),
      }
    case 'em':
      return {
        type: 'emphasis',
        children: normalizeChildren(children),
      }
    case 'a':
      return {
        type: 'link',
        url: typeof attrs['href'] === 'string' ? attrs['href'] : '',
        title: typeof attrs['title'] === 'string' ? attrs['title'] : undefined,
        children: normalizeChildren(children),
      }
    case 'img':
      return {
        type: 'image',
        url: typeof attrs['src'] === 'string' ? attrs['src'] : '',
        alt: typeof attrs['alt'] === 'string' ? attrs['alt'] : '',
        title: typeof attrs['title'] === 'string' ? attrs['title'] : undefined,
      }
    case 'code':
      return {
        type: 'inlineCode',
        value: toValue(children),
      }
    case 'pre':
      return {
        type: 'code',
        lang: typeof attrs['lang'] === 'string' ? attrs['lang'] : undefined,
        meta: typeof attrs['meta'] === 'string' ? attrs['meta'] : undefined,
        value: toValue(children),
      }
    case 'br':
      return { type: 'break' }
    case 'hr':
      return { type: 'thematicBreak' }
    case 'ul':
    case 'ol':
      return {
        type: 'list',
        ordered: tag === 'ol',
        spread: false,
        children: normalizeChildren(children).map(child => {
          if (child.type === 'listItem') {
            return child
          }
          return {
            type: 'listItem',
            spread: false,
            children: ensureBlockChildren([child]),
          }
        }),
      }
    case 'li':
      return {
        type: 'listItem',
        spread: false,
        children: ensureBlockChildren(children),
      }
    case 'blockquote':
      return {
        type: 'blockquote',
        children: ensureBlockChildren(children),
      }
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6':
      return {
        type: 'heading',
        depth: Number(tag.slice(1)),
        children: normalizeChildren(children),
      }
    default:
      return {
        type: 'html',
        value: `<${tag}>${toValue(children)}</${tag}>`,
      }
  }
}

export const html = htm.bind(h)

export type PromatHtml = typeof html
export type PromatHtmlNode = HtmlNode
export type PromatHtmlResult = HtmlNode | HtmlNode[] | ReadonlyArray<HtmlNode | HtmlNode[]>
