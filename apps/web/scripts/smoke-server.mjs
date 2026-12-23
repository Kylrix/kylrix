#!/usr/bin/env node
/**
 * Managed Node server for Playwright smoke tests.
 *
 * Bootstraps an isolated temporary SQLite database, starts the self-host build
 * on a fixed loopback port, and tears everything down when Playwright exits.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { webRoot } from './selfhost-paths.mjs'

const port = Number(process.env.SMOKE_PORT || 3017)
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`[smoke-server] Invalid SMOKE_PORT: ${process.env.SMOKE_PORT}`)
  process.exit(1)
}

const serverEntry = path.join(webRoot, 'dist', 'server', 'index.js')
if (!fs.existsSync(serverEntry)) {
  console.error('[smoke-server] Self-host build not found. Run "pnpm build:selfhost" first.')
  process.exit(1)
}

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kylrix-smoke-'))
const dbPath = path.join(tempDir, 'smoke.db')
const origin = `http://127.0.0.1:${port}`
const env = {
  ...process.env,
  NODE_ENV: 'production',
  SELFHOSTED: 'true',
  SELFHOST_MODE: 'true',
  BIND_HOST: '127.0.0.1',
  PORT: String(port),
  TURSO_DATABASE_URL: `file:${dbPath}`,
  TURSO_AUTH_TOKEN: '',
  BETTER_AUTH_SECRET: crypto.randomBytes(32).toString('hex'),
  KYLRIX_MEK: crypto.randomBytes(32).toString('hex'),
  APP_URL: origin,
  BETTER_AUTH_URL: origin,
  NEXT_PUBLIC_APP_URL: origin,
  NEXT_PUBLIC_APP_URI: origin,
  NEXT_PUBLIC_ORIGIN: origin,
  AUTH_EMAIL_PASSWORD_SIGNUP: 'true',
  AUTH_PASSKEY_SIGNUP: 'false',
  AUTH_PASSWORDLESS_MODE: 'false',
  PRICING_TIERS_ENABLED: 'false',
}

let child = null
let cleaned = false
function cleanup() {
  if (cleaned) return
  cleaned = true
  if (child && !child.killed) {
    try {
      child.kill('SIGTERM')
    } catch {}
  }
  try {
    fs.rmSync(tempDir, { recursive: true, force: true })
  } catch {}
}

process.on('exit', cleanup)
process.on('SIGINT', () => {
  cleanup()
  process.exit(130)
})
process.on('SIGTERM', () => {
  cleanup()
  process.exit(143)
})

const bootstrap = spawnSync(
  process.execPath,
  [path.join(webRoot, 'scripts', 'selfhost-bootstrap.mjs')],
  { cwd: webRoot, env, stdio: 'inherit' },
)
if (bootstrap.status !== 0) {
  console.error('[smoke-server] Schema bootstrap failed.')
  cleanup()
  process.exit(bootstrap.status ?? 1)
}

child = spawn(process.execPath, [path.join(webRoot, 'server.mjs')], {
  cwd: webRoot,
  env,
  stdio: 'inherit',
})
child.on('exit', (code, signal) => {
  if (!cleaned) {
    console.error(
      `[smoke-server] Server exited unexpectedly (${signal ?? code ?? 'unknown'}).`,
    )
    cleanup()
    process.exit(code && code !== 0 ? code : 1)
  }
})
child.on('error', (error) => {
  console.error('[smoke-server] Failed to start server:', error)
  cleanup()
  process.exit(1)
})

async function waitForReady() {
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    if (child.exitCode !== null) return false
    try {
      const response = await fetch(`${origin}/api/health`)
      if (response.ok) {
        console.log(`[smoke-server] Ready at ${origin}`)
        return true
      }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  return false
}

const ready = await waitForReady()
if (!ready) {
  console.error('[smoke-server] Server did not become ready in time.')
  cleanup()
  process.exit(1)
}
