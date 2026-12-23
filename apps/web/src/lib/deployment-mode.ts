const CLOUD_ORIGINS = ['https://kylrix.tech', 'https://kylrix.space', 'https://www.kylrix.space']
const DEFAULT_REALTIME_HOST = 'realtime.kylrix.space'
const TRUTHY = new Set(['true', '1', 'yes', 'on'])

function readEnv(name: string): string {
  try {
    const proc = (
      globalThis as {
        process?: { env?: Record<string, string | undefined> }
      }
    ).process
    return String(proc?.env?.[name] ?? '').trim()
  } catch {
    return ''
  }
}

function readViteEnv(name: string): string {
  try {
    const meta = import.meta as unknown as {
      env?: Record<string, string | undefined>
    }
    return String(meta.env?.[name] ?? '').trim()
  } catch {
    return ''
  }
}

export function isSelfHostedDeployment(): boolean {
  if (
    TRUTHY.has(readEnv('SELFHOSTED').toLowerCase()) ||
    TRUTHY.has(readEnv('SELFHOST_MODE').toLowerCase())
  ) {
    return true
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
  if (explicit) {
    const trimmed = explicit.replace(/\/+$/, '')
    if (!isSelfHostedDeployment()) {
      try {
        const url = new URL(trimmed)
        const hostname = url.hostname.replace(/^\[|\]$/g, '')
        if (hostname === 'kylrix.space' || hostname === 'www.kylrix.space') {
          return 'https://kylrix.tech'
        }
        if (
          readEnv('NODE_ENV') === 'production' &&
          (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1')
        ) {
          return 'https://kylrix.tech'
        }
      } catch {
        /* keep configured value */
      }
    }
    return trimmed
  }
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
