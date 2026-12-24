//  @ts-check

import { tanstackConfig } from '@tanstack/eslint-config'

export default [
  ...tanstackConfig,
  {
    rules: {
      'import/no-cycle': 'off',
      'import/order': 'off',
      'sort-imports': 'off',
      '@typescript-eslint/array-type': 'off',
      '@typescript-eslint/require-await': 'off',
      'pnpm/json-enforce-catalog': 'off',
    },
  },
  {
    files: ['**/*.test.ts', '**/*.test.tsx'],
    rules: {
      // Vitest hoists vi.mock calls, so tests import mocked modules after them.
      'import/first': 'off',
      // Tests intentionally feed malformed runtime data that static types rule out.
      '@typescript-eslint/no-unnecessary-condition': 'off',
      // Test helpers commonly reuse fixture names in nested describes.
      'no-shadow': 'off',
      // Tests widen fixture literal types with assertions (`{} as Record<...>`,
      // `'u1' as string | null`) so mock assignments accept other states; the
      // autofix for this rule strips assertions TypeScript needs for inference.
      '@typescript-eslint/no-unnecessary-type-assertion': 'off',
      // Tests reference mocked modules via inline `import()` types so mocks stay dynamic.
      '@typescript-eslint/consistent-type-imports': 'off',
    },
  },
  {
    ignores: [
      'eslint.config.js',
      'prettier.config.js',
      '**/.cloudflare/**',
      '**/dist/**',
      '**/.wrangler/**',
    ],
  },
]
