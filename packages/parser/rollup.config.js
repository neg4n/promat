import commonjs from '@rollup/plugin-commonjs'
import { nodeResolve } from '@rollup/plugin-node-resolve'
import terser from '@rollup/plugin-terser'
import typescript from '@rollup/plugin-typescript'
import { defineConfig } from 'rollup'
import dts from 'rollup-plugin-dts'

const external = id => !id.startsWith('.') && !id.startsWith('/') && !id.includes('src/')

export default defineConfig([
  // ESM and CJS builds
  {
    input: new URL('./src/index.ts', import.meta.url).pathname,
    external,
    output: [
      {
        file: new URL('dist/index.esm.js', import.meta.url).pathname,
        format: 'esm',
        sourcemap: true,
      },
      {
        file: new URL('dist/index.cjs', import.meta.url).pathname,
        format: 'cjs',
        sourcemap: true,
        exports: 'auto',
      },
    ],
    plugins: [
      nodeResolve({
        preferBuiltins: true,
      }),
      commonjs(),
      typescript({
        tsconfig: new URL('./tsconfig.build.json', import.meta.url).pathname,
        declaration: false,
        declarationMap: false,
      }),
    ],
  },
  // Minified ESM build
  {
    input: new URL('./src/index.ts', import.meta.url).pathname,
    external,
    output: {
      file: new URL('dist/index.esm.min.js', import.meta.url).pathname,
      format: 'esm',
      sourcemap: true,
    },
    plugins: [
      nodeResolve({
        preferBuiltins: true,
      }),
      commonjs(),
      typescript({
        tsconfig: new URL('./tsconfig.build.json', import.meta.url).pathname,
        declaration: false,
        declarationMap: false,
      }),
      terser({
        compress: {
          pure_getters: true,
          unsafe: true,
          unsafe_comps: true,
        },
        mangle: {
          properties: {
            regex: /^_/,
          },
        },
      }),
    ],
  },
  // Type definitions
  {
    input: new URL('src/index.ts', import.meta.url).pathname,
    external,
    output: {
      file: new URL('dist/index.d.ts', import.meta.url).pathname,
      format: 'esm',
    },
    plugins: [
      dts({
        tsconfig: new URL('./tsconfig.build.json', import.meta.url).pathname,
      }),
    ],
  },
])
