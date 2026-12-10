import { glob } from 'node:fs/promises'
import path from 'node:path'

/** Files matching newline-separated glob patterns (`!` excludes, `#` comments), relative to `cwd`. */
export const resolvePaths = async (
  patterns: string,
  cwd: string = process.cwd()
): Promise<ReadonlyArray<string>> => {
  const lines = patterns
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line && !line.startsWith('#'))
  const include = lines.filter(line => !line.startsWith('!'))
  const exclude = lines.filter(line => line.startsWith('!')).map(line => line.slice(1))
  const files: string[] = []
  for await (const entry of glob(include, { cwd, exclude, withFileTypes: true })) {
    if (entry.isFile()) {
      files.push(path.join(entry.parentPath, entry.name))
    }
  }
  return files.sort()
}

/** Every file under `root`, recursively. */
export const listFiles = async (root: string): Promise<ReadonlyArray<string>> =>
  resolvePaths('**/*', root)
