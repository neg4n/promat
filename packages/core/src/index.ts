import { html, type PromatHtml, type PromatHtmlNode, type PromatHtmlResult } from './html'
import { remarkPromat } from './remark-promat'

export { html, remarkPromat }
export type {
  PromatRemarkOptions,
  PromatSectionContent,
  PromatSectionContext,
  PromatSectionHandler,
  PromatSectionResult,
  PromatSectionSpec,
} from './remark-promat'
export type { PromatHtml, PromatHtmlNode, PromatHtmlResult }
