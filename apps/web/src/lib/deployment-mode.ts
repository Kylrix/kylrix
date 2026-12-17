const CLOUD_ORIGINS = ['https://kylrix.tech', 'https://kylrix.space', 'https://www.kylrix.space']
const DEFAULT_REALTIME_HOST = 'realtime.kylrix.space'
const TRUTHY = new Set(['true', '1', 'yes', 'on'])

function readEnv(name: string): string {
  try {
    if (typeof process === 'undefined' || !process.env) return ''
    return String(process.env[name] ?? '').trim()
  } catch {
    return ''
  }
}

function readViteEnv(name: string): string {
  try {
    const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env
    return String(env?.[name] ?? '').trim()
  } catch {
    return ''
  }
}

export function isSelfHostedDeployment(): boolean {
  try {
    if (
      typeof process !== 'undefined' &&
      process.env &&
      (TRUTHY.has(String(process.env.SELFHOSTED ?? '').trim().toLowerCase()) ||
        TRUTHY.has(String(process.env.SELFHOST_MODE ?? '').trim().toLowerCase()))
    ) {
      return true
    }
  } catch {
    // Ignore unavailable process env in the browser.
  }
  return TRUTHY.has(readViteEnv('VITE_SELFHOSTED').toLowerCase())
}

export function cloudOriginsForDeployment(): string[] {
  return isSelfHostedDeployment() ? [] : [...CLOUD_ORIGINS]
}

export function configuredPublicOrigin(): string {
  const explicit =
    readEnv('KYLRIX_APP_URL') ||
    readEnv('BETTER_AUTH_URL') ||
    readEnv('NEXT_PUBLIC_APP_URL') ||
    readEnv('APP_URL') ||
    readEnv('NEXT_PUBLIC_APP_URI') ||
    readEnv('PUBLIC_APP_URL')
  if (explicit) return explicit.replace(/\/+$/, '')
  if (isSelfHostedDeployment()) return 'http://localhost:5003'
  return 'https://kylrix.tech'
}

function normalizeHost(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\//, '')
    .replace(/^wss?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/:80$|:443$/, '')
}

export function configuredRealtimeHost(): string {
  const explicit =
    readEnv('REALTIME_HOST') ||
    readEnv('NEXT_PUBLIC_REALTIME_HOST') ||
    readEnv('NEXT_PUBLIC_PARTYKIT_HOST') ||
    readViteEnv('VITE_REALTIME_HOST') ||
    readViteEnv('VITE_PARTYKIT_HOST') ||
    readViteEnv('VITE_PARTY_HOST')
  if (explicit) return normalizeHost(explicit)

  if (typeof document !== 'undefined') {
    const meta = document
      .querySelector('meta[name="kylrix-realtime-host"]')
      ?.getAttribute('content')
      ?.trim()
    if (meta) return meta === 'none' ? '' : normalizeHost(meta)
  }

  if (isSelfHostedDeployment()) return ''
  return DEFAULT_REALTIME_HOST
}

export { CLOUD_ORIGINS, DEFAULT_REALTIME_HOST }
