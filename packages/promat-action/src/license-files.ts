/** Files searched when the `license-files` input is empty. */
export const DEFAULT_LICENSE_FILES = [
  '**/LICENSE',
  '**/LICENSE.md',
  '**/LICENSE.txt',
  '**/LICENCE',
  '**/LICENCE.md',
  '**/LICENCE.txt',
  '**/COPYING',
  '!**/node_modules/**',
  '!**/.promat/**',
].join('\n')

const COPYRIGHT_LINE = /^\s*copyright\b/i
// Notices that belong to the license text itself (the GPL family), not to the project.
const FOREIGN_NOTICE = /free software foundation/i
const YEAR_OR_RANGE = /(?<![\d-])((?:19|20)\d{2})(?:(\s*[-–—]\s*)((?:19|20)\d{2}))?(?![\d-])/g

/**
 * Extends the last year or year range on each `Copyright` line to `year`:
 * `2025` becomes `2025-2026` and `2023-2025` becomes `2023-2026`.
 * Lines without a year, lines already at `year`, and lines with a later year are left alone.
 */
export const bumpCopyrightYears = (text: string, year: number): string => {
  const lineEnding = text.includes('\r\n') ? '\r\n' : '\n'

  return text
    .split(/\r?\n/)
    .map(line => {
      if (!COPYRIGHT_LINE.test(line) || FOREIGN_NOTICE.test(line)) {
        return line
      }

      const last = [...line.matchAll(YEAR_OR_RANGE)].at(-1)
      const start = last?.[1]
      if (last?.index === undefined || start === undefined) {
        return line
      }

      const end = Number(last[3] ?? start)
      if (end >= year) {
        return line
      }

      const separator = last[2] ?? '-'
      const replacement = `${start}${separator}${year}`
      return line.slice(0, last.index) + replacement + line.slice(last.index + last[0].length)
    })
    .join(lineEnding)
}

/** Whether a `Copyright` line of `text`, other than the GPL's own notice, contains `holder` exactly. */
export const hasCopyrightHolder = (text: string, holder: string): boolean =>
  text
    .split(/\r?\n/)
    .some(line => COPYRIGHT_LINE.test(line) && !FOREIGN_NOTICE.test(line) && line.includes(holder))

const URL_SCHEME = /^[a-z][a-z0-9+.-]*:/i

/**
 * The file path a Markdown link points at, without its `?query` or `#fragment`.
 * `undefined` for links that are not local files: URLs, `//host` links and `#anchors`.
 */
export const localLinkPath = (href: string): string | undefined =>
  URL_SCHEME.test(href) || href.startsWith('//') || href.startsWith('#')
    ? undefined
    : href.replace(/[?#].*$/, '')
