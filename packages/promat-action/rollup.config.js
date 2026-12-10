import { builtinModules } from 'node:module'
import commonjs from '@rollup/plugin-commonjs'
import json from '@rollup/plugin-json'
import { nodeResolve } from '@rollup/plugin-node-resolve'
import typescript from '@rollup/plugin-typescript'
import { defineConfig } from 'rollup'
import { nxAwarePath } from '../../setup-utils.js'

const external = id => builtinModules.includes(id) || id.startsWith('node:')

// The action runs one self-contained CommonJS file (action.yml `runs.main`). Nothing else is shipped.
export default defineConfig({
  input: nxAwarePath('./src/index.ts', import.meta.url),
  external,
  output: {
    file: nxAwarePath('./dist/index.cjs', import.meta.url),
    format: 'cjs',
    exports: 'auto',
    // The QuickJS loader uses dynamic imports; they must land in the one file too.
    inlineDynamicImports: true,
  },
  plugins: [
    nodeResolve({ preferBuiltins: true }),
    json(),
    commonjs(),
    typescript({
      tsconfig: nxAwarePath('./tsconfig.build.json', import.meta.url),
      declaration: false,
      declarationMap: false,
    }),
  ],
})
