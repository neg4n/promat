import { glob, readFile } from 'node:fs/promises'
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

/**
 * Reads the file a link in `readmePath` points at: relative to the README's directory, or to `root`
 * for a leading `/`, as GitHub resolves links. `undefined` when it is not a readable file inside `root`.
 */
export const readRepositoryFile = async (
  root: string,
  readmePath: string,
  linkPath: string
): Promise<string | undefined> => {
  const target = linkPath.startsWith('/')
    ? path.join(root, linkPath)
    : path.resolve(path.dirname(readmePath), linkPath)
  const relative = path.relative(root, target)
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    return undefined
  }
  try {
    return await readFile(target, 'utf8')
  } catch {
    // Missing, a directory, or unreadable: the link does not point at a file the run can check.
    return undefined
  }
}
