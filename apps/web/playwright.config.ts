import { defineConfig } from '@playwright/test'

const port = Number(process.env.SMOKE_PORT || 3017)
const managedBaseUrl = `http://127.0.0.1:${port}`
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? managedBaseUrl
const useManagedServer = !process.env.PLAYWRIGHT_BASE_URL

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL,
    ...(process.env.PLAYWRIGHT_CHANNEL ?? (process.env.CI ? undefined : 'chrome')
      ? { channel: process.env.PLAYWRIGHT_CHANNEL ?? 'chrome' }
      : {}),
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: useManagedServer
    ? {
        command: 'node scripts/smoke-server.mjs',
        url: `${managedBaseUrl}/api/health`,
        reuseExistingServer: false,
        timeout: 120_000,
      }
    : undefined,
})
