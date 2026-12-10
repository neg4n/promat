import commonjs from '@rollup/plugin-commonjs'
import { nodeResolve } from '@rollup/plugin-node-resolve'
import typescript from '@rollup/plugin-typescript'
import { defineConfig } from 'rollup'
import dts from 'rollup-plugin-dts'
import { nxAwarePath } from '../../setup-utils.js'

// Nothing is external: @promat/parser (private, unpublished) and its dependencies are bundled,
// so a consumer installs one artifact. The SDK imports no Node built-ins, so it runs on workerd too.
export default defineConfig([
  {
    input: nxAwarePath('./src/index.ts', import.meta.url),
    output: [
      {
        file: nxAwarePath('./dist/index.esm.js', import.meta.url),
        format: 'esm',
        sourcemap: true,
      },
      {
        file: nxAwarePath('./dist/index.cjs', import.meta.url),
        format: 'cjs',
        sourcemap: true,
        exports: 'auto',
      },
    ],
    plugins: [
      nodeResolve({ preferBuiltins: false }),
      commonjs(),
      typescript({
        tsconfig: nxAwarePath('./tsconfig.build.json', import.meta.url),
        declaration: false,
        declarationMap: false,
      }),
    ],
  },
  {
    input: nxAwarePath('./src/index.ts', import.meta.url),
    output: {
      file: nxAwarePath('./dist/index.d.ts', import.meta.url),
      format: 'esm',
    },
    plugins: [
      dts({
        tsconfig: nxAwarePath('./tsconfig.build.json', import.meta.url),
      }),
    ],
  },
])
