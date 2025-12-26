import { defineConfig } from 'vitest/config'

const sharedCoverage = {
  reporter: ['text', 'html', 'lcov', 'json-summary', 'json'],
  exclude: [
    'node_modules/',
    'dist/',
    'test/',
    '**/*.d.ts',
    'packages/**/rollup.config.js',
    'vitest.config.ts',
  ],
}

const sharedTestOptions = {
  globals: true,
  environment: 'node' as const,
}

export default defineConfig({
  test: {
    coverage: {
      ...sharedCoverage,
    },
    projects: [
      {
        test: {
          ...sharedTestOptions,
          name: 'parser',
          root: new URL('./packages/parser', import.meta.url).pathname,
          include: ['test/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
          exclude: ['node_modules', 'dist'],
          typecheck: {
            enabled: true,
            tsconfig: './packages/parser/tsconfig.json',
          },
        },
        resolve: {
          alias: {
            '@promat/parser': new URL('./packages/parser/src', import.meta.url).pathname,
          },
        },
      },
      {
        test: {
          ...sharedTestOptions,
          name: 'core',
          root: new URL('./packages/core', import.meta.url).pathname,
          include: ['test/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
          exclude: ['node_modules', 'dist'],
          typecheck: {
            enabled: true,
            tsconfig: './packages/core/tsconfig.json',
          },
        },
        resolve: {
          alias: {
            '@promat/core': new URL('./packages/core/src', import.meta.url).pathname,
            '@promat/parser': new URL('./packages/parser/src', import.meta.url).pathname,
          },
        },
      },
    ],
  },
})
