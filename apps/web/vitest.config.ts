import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const root = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  resolve: {
    alias: {
      '#': path.join(root, 'src'),
      '@': path.join(root, 'src'),
    },
  },
  test: {
    environment: 'node',
    testTimeout: 120_000,
    hookTimeout: 120_000,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.{ts,tsx}'],
    // The suite covers invariants, not component branches:
    // 1. Secret custody and crypto (zero-exposure, at-rest, seals, workspace keys, vault crypto).
    // 2. Authorization and auth lifecycle (access, PAT scopes, bearer auth, lockdown, MCP).
    // 3. Local-first correctness (queue keys, merge/tombstones, sync finalization, IDB stores, moves).
    // 4. Data integrity and public-share safety (encrypted codec, additive migrations, vault authz).
    // 5. User-reported crash regressions (malformed auth methods, collaborators, search payloads).
    // Keep coverage informational; a global 100% gate invites low-signal branch-padding tests.
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'json-summary'],
      reportsDirectory: './coverage',
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/routeTree.gen.ts',
        'src/**/*.d.ts',
        'src/test/**',
        'src/**/*.test.{ts,tsx}',
      ],
    },
  },
})
