import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { parseTagRefs, readGitSnapshot } from '@promat/promat-action'
import { afterAll, describe, expect, it } from 'vitest'

const sha = (digit: string) => digit.repeat(40)
const ref = (name: string, object: string, peeled: string, unix: number) =>
  [name, object, peeled, String(unix)].join('\0')

describe('parseTagRefs', () => {
  it('peels annotated tags and orders releases first, highest version first', () => {
    const tags = parseTagRefs(
      [
        ref('v0.10.0', sha('1'), sha('a'), 1_700_000_000),
        ref('nightly', sha('2'), '', 1_700_000_100),
        ref('v0.9.3', sha('3'), '', 1_690_000_000),
        ref('1.0.0-rc.1', sha('4'), sha('b'), 1_710_000_000),
        ref('v0.2.0', sha('5'), sha('c'), 1_600_000_000),
        ref('alpha', sha('6'), '', 1_600_000_000),
      ].join('\n')
    )

    expect(tags.map(tag => tag.name)).toEqual([
      'v0.10.0',
      'v0.9.3',
      'v0.2.0',
      '1.0.0-rc.1',
      'alpha',
      'nightly',
    ])
    expect(tags[0]).toEqual({
      name: 'v0.10.0',
      sha: sha('a'),
      date: '2023-11-14T22:13:20Z',
      version: [0, 10, 0],
    })
    expect(tags[1]?.sha).toBe(sha('3'))
    expect(tags.find(tag => tag.name === '1.0.0-rc.1')?.version).toBeNull()
  })

  it('skips lines it cannot read', () => {
    expect(
      parseTagRefs(
        [
          '',
          'garbage',
          ref('v1.0.0', 'nothex', '', 1),
          ref('v1.0.1', sha('d'), '', Number.NaN),
        ].join('\n')
      )
    ).toEqual([])
  })
})

describe('readGitSnapshot', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'promat-git-'))
  afterAll(() => rmSync(root, { recursive: true, force: true }))

  const env = {
    ...process.env,
    GIT_AUTHOR_NAME: 'a',
    GIT_AUTHOR_EMAIL: 'a@example.com',
    GIT_COMMITTER_NAME: 'a',
    GIT_COMMITTER_EMAIL: 'a@example.com',
    GIT_AUTHOR_DATE: '2026-01-01T00:00:00Z',
    GIT_COMMITTER_DATE: '2026-01-01T00:00:00Z',
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_SYSTEM: '/dev/null',
  }
  const git = (cwd: string, ...args: string[]) =>
    execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim()

  const repo = path.join(root, 'repo')
  git(root, 'init', '--quiet', '--initial-branch=main', repo)
  git(repo, 'commit', '--quiet', '--allow-empty', '-m', 'one')
  const first = git(repo, 'rev-parse', 'HEAD')
  git(repo, 'tag', '-a', 'v1.0.0', '-m', 'release')
  git(repo, 'commit', '--quiet', '--allow-empty', '-m', 'two')
  const second = git(repo, 'rev-parse', 'HEAD')
  git(repo, 'tag', 'v1.1.0')
  git(repo, 'checkout', '--quiet', '-b', 'side')
  git(repo, 'commit', '--quiet', '--allow-empty', '-m', 'unmerged')
  git(repo, 'tag', 'v9.0.0')
  git(repo, 'checkout', '--quiet', 'main')

  it('lists the tags reachable from HEAD with their commits', async () => {
    const snapshot = await readGitSnapshot(repo)

    expect(snapshot.tags).toEqual([
      { name: 'v1.1.0', sha: second, date: '2026-01-01T00:00:00Z', version: [1, 1, 0] },
      { name: 'v1.0.0', sha: first, date: '2026-01-01T00:00:00Z', version: [1, 0, 0] },
    ])
  })

  it('refuses a shallow clone', async () => {
    const shallow = path.join(root, 'shallow')
    git(root, 'clone', '--quiet', '--depth=1', `file://${repo}`, shallow)

    await expect(readGitSnapshot(shallow)).rejects.toThrow(
      'script sections need full history (fetch-depth: 0).'
    )
  })
})
