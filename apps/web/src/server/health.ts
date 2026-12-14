import { createServerFn } from '@tanstack/react-start'

/**
 * Probes where runtime env actually lives. Returns counts and booleans only —
 * never values. If the Worker boundary hides process.env, this reports it
 * instead of letting a server function fail silently in production.
 */
export const systemHealth = createServerFn({ method: 'GET' }).handler(async () => {
  const processEnv =
    (globalThis as unknown as { process?: { env?: Record<string, string> } }).process?.env ?? {}
  const processKeys = Object.keys(processEnv)

  let workerEnvKeys = 0
  try {
    const workersModule = 'cloudflare:workers'
    const worker = (await import(/* @vite-ignore */ workersModule)) as {
      env?: Record<string, unknown>
    }
    workerEnvKeys = worker.env ? Object.keys(worker.env).length : 0
  } catch {
    workerEnvKeys = 0
  }

  return {
    processKeys: processKeys.length,
    hasTursoUrl: processKeys.includes('TURSO_DATABASE_URL'),
    hasTursoToken: processKeys.includes('TURSO_AUTH_TOKEN'),
    workerEnvKeys,
  }
})
