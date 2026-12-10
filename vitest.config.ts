import { defineConfig } from 'vitest/config'
import { nxAwarePath } from './setup-utils.ts'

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
          root: nxAwarePath('./packages/parser', import.meta.url),
          include: ['test/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
          exclude: ['node_modules', 'dist'],
          typecheck: {
            enabled: true,
            tsconfig: './packages/parser/tsconfig.json',
          },
        },
        resolve: {
          alias: {
            '@promat/parser': nxAwarePath('./packages/parser/src', import.meta.url),
          },
        },
      },
      {
        test: {
          ...sharedTestOptions,
          name: 'core',
          root: nxAwarePath('./packages/core', import.meta.url),
          include: ['test/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
          exclude: ['node_modules', 'dist'],
          typecheck: {
            enabled: true,
            tsconfig: './packages/core/tsconfig.json',
          },
        },
        resolve: {
          alias: {
            '@promat/core': nxAwarePath('./packages/core/src', import.meta.url),
            '@promat/parser': nxAwarePath('./packages/parser/src', import.meta.url),
          },
        },
      },
      {
        test: {
          ...sharedTestOptions,
          name: 'promat-action',
          root: nxAwarePath('./packages/promat-action', import.meta.url),
          include: ['test/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
          exclude: ['node_modules', 'dist'],
          typecheck: {
            enabled: true,
            tsconfig: './packages/promat-action/tsconfig.json',
          },
        },
        resolve: {
          alias: {
            '@promat/core': nxAwarePath('./packages/core/src', import.meta.url),
            '@promat/parser': nxAwarePath('./packages/parser/src', import.meta.url),
            '@promat/promat-action': nxAwarePath('./packages/promat-action/src', import.meta.url),
          },
        },
      },
      {
        test: {
          ...sharedTestOptions,
          name: 'sdk',
          root: nxAwarePath('./packages/sdk', import.meta.url),
          include: ['test/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
          exclude: ['node_modules', 'dist'],
          typecheck: {
            enabled: true,
            tsconfig: './packages/sdk/tsconfig.json',
          },
        },
        resolve: {
          alias: {
            '@promat/sdk': nxAwarePath('./packages/sdk/src', import.meta.url),
            '@promat/parser': nxAwarePath('./packages/parser/src', import.meta.url),
            // Only for the parity test, which compares the SDK's section scan with the action's.
            '@promat/core': nxAwarePath('./packages/core/src', import.meta.url),
            '@promat/promat-action': nxAwarePath('./packages/promat-action/src', import.meta.url),
          },
        },
      },
      {
        test: {
          ...sharedTestOptions,
          name: 'promat-action-verify',
          root: nxAwarePath('./packages/promat-action', import.meta.url),
          include: ['verify/**/*.check.ts'],
          testTimeout: 600_000,
        },
        resolve: {
          alias: {
            '@promat/core': nxAwarePath('./packages/core/src', import.meta.url),
            '@promat/parser': nxAwarePath('./packages/parser/src', import.meta.url),
          },
        },
      },
    ],
  },
})
