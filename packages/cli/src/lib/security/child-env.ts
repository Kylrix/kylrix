const CREDENTIAL_ENV_KEYS = [
  'KYLRIX_AGENT_KEY',
  'KYLRIX_TOKEN',
  'KYLRIX_API_KEY',
  'KYLRIX_PAT',
  'KYLRIX_MEK',
  'KYLRIX_MEK_SESSION',
  'KYLRIX_MASTER_PASSWORD',
  'KYLRIX_MASTER_KEY',
  'KYLRIX_PASSWORD',
] as const

/**
 * Child processes inherit the parent environment, which may hold Kylrix
 * credentials and vault key material. Strip those unless explicitly kept.
 */
export function buildChildEnv(
  base: NodeJS.ProcessEnv = process.env,
  extra?: Record<string, string | undefined>,
  keep: readonly string[] = [],
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base, ...extra }
  for (const key of CREDENTIAL_ENV_KEYS) {
    if (!keep.includes(key)) delete env[key]
  }
  return env
}
