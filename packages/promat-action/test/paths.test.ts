import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEFAULT_LICENSE_FILES } from '../src/license-files'
import { listFiles, readRepositoryFile, resolvePaths } from '../src/paths'

const tree = async (files: ReadonlyArray<string>): Promise<string> => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'promat-paths-'))
  for (const file of files) {
    await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true })
    await fs.writeFile(path.join(root, file), file)
  }
  return root
}

const relative = (root: string, files: ReadonlyArray<string>) =>
  files.map(file => path.relative(root, file).split(path.sep).join('/')).sort()

describe('resolvePaths', () => {
  it('finds license files at any depth with the default patterns', async () => {
    const root = await tree([
      'LICENSE',
      'packages/a/LICENSE.md',
      'packages/a/index.ts',
      'node_modules/dep/LICENSE',
      '.promat/action-src/LICENSE',
    ])
    expect(relative(root, await resolvePaths(DEFAULT_LICENSE_FILES, root))).toEqual([
      'LICENSE',
      'packages/a/LICENSE.md',
    ])
  })

  it('takes several README patterns, comments and exclusions, and never returns directories', async () => {
    const root = await tree(['README.md', 'docs/README.md', 'vendor/README.md', 'README.md.d/x'])
    const patterns = '# readmes\n**/README.md\n!vendor/**\n'
    expect(relative(root, await resolvePaths(patterns, root))).toEqual([
      'README.md',
      'docs/README.md',
    ])
  })

  it('lists every file below a directory', async () => {
    const root = await tree(['a.json', 'nested/b.json'])
    expect(relative(root, await listFiles(root))).toEqual(['a.json', 'nested/b.json'])
  })
})

describe('readRepositoryFile', () => {
  it('reads a file relative to the README directory', async () => {
    const root = await tree(['LICENSE', 'packages/a/LICENSE.md', 'packages/a/README.md'])
    const readme = path.join(root, 'packages/a/README.md')

    expect(await readRepositoryFile(root, readme, 'LICENSE.md')).toBe('packages/a/LICENSE.md')
    expect(await readRepositoryFile(root, readme, './LICENSE.md')).toBe('packages/a/LICENSE.md')
    expect(await readRepositoryFile(root, readme, '../../LICENSE')).toBe('LICENSE')
  })

  it('reads a path with a leading slash from the repository root, as GitHub links it', async () => {
    const root = await tree(['LICENSE', 'packages/a/README.md'])

    expect(
      await readRepositoryFile(root, path.join(root, 'packages/a/README.md'), '/LICENSE')
    ).toBe('LICENSE')
  })

  it('refuses missing files, directories and paths outside the repository', async () => {
    const parent = await tree(['outside/LICENSE', 'repo/README.md', 'repo/docs/x'])
    const root = path.join(parent, 'repo')
    const readme = path.join(root, 'README.md')

    expect(await readRepositoryFile(root, readme, 'LICENSE')).toBeUndefined()
    expect(await readRepositoryFile(root, readme, 'docs')).toBeUndefined()
    expect(await readRepositoryFile(root, readme, '../outside/LICENSE')).toBeUndefined()
  })
})
