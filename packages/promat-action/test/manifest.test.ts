import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url))
const readRepoFile = (relativePath: string) => readFileSync(repoRoot + relativePath, 'utf8')

type ActionManifest = {
  inputs: Record<string, unknown>
  outputs: Record<string, unknown>
  runs: { using: string; main: string }
}

type ReusableWorkflow = {
  jobs: { promat: { steps: Array<{ id?: string; with?: Record<string, unknown> }> } }
}

const action = parse(readRepoFile('action.yml')) as ActionManifest
const inputNames = Object.keys(action.inputs)

describe('root action.yml', () => {
  it('points at the tracked action bundle', () => {
    expect(action.runs.using).toBe('node24')
    expect(existsSync(repoRoot + action.runs.main)).toBe(true)
  })

  it('declares every input the action reads', () => {
    const source = readRepoFile('packages/promat-action/src/index.ts')
    const readInputs = [...source.matchAll(/core\.getInput\('([^']+)'\)/g)].map(match => match[1])

    expect(readInputs.length).toBeGreaterThan(0)
    expect(inputNames).toEqual(expect.arrayContaining(readInputs))
  })
})

describe('reusable promat workflow', () => {
  it('forwards every action input', () => {
    const workflow = parse(readRepoFile('.github/workflows/promat.yml')) as ReusableWorkflow
    const step = workflow.jobs.promat.steps.find(candidate => candidate.id === 'promat')

    expect(Object.keys(step?.with ?? {}).sort()).toEqual([...inputNames].sort())
  })
})
