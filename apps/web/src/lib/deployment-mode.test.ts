import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  canonicalRealtimePayload,
} from './realtime-signature'
import {
  cloudOriginsForDeployment,
  configuredPublicOrigin,
  configuredRealtimeHost,
  isSelfHostedDeployment,
} from './deployment-mode'

const keys = [
  'SELFHOSTED',
  'SELFHOST_MODE',
  'KYLRIX_APP_URL',
  'BETTER_AUTH_URL',
  'NEXT_PUBLIC_APP_URL',
  'APP_URL',
  'NEXT_PUBLIC_APP_URI',
  'PUBLIC_APP_URL',
  'NODE_ENV',
  'REALTIME_HOST',
  'NEXT_PUBLIC_REALTIME_HOST',
  'NEXT_PUBLIC_PARTYKIT_HOST',
]
const original = Object.fromEntries(keys.map((key) => [key, process.env[key]]))
afterEach(() => {
  vi.unstubAllGlobals()
  for (const key of keys) {
    if (original[key] === undefined) delete process.env[key]
    else process.env[key] = original[key]
  }
})

function clear() {
  for (const key of keys) delete process.env[key]
}

describe('deployment mode', () => {
  it('detects self-hosted flags and cloud origins', () => {
    clear()
    expect(isSelfHostedDeployment()).toBe(false)
    expect(cloudOriginsForDeployment()).toContain('https://kylrix.tech')
    process.env.SELFHOSTED = 'true'
    expect(isSelfHostedDeployment()).toBe(true)
    expect(cloudOriginsForDeployment()).toEqual([])
    delete process.env.SELFHOSTED
    process.env.SELFHOST_MODE = '1'
    expect(isSelfHostedDeployment()).toBe(true)
  })

  it('resolves configured public origin with normalization and rewrites', () => {
    clear()
    expect(configuredPublicOrigin()).toBe('https://kylrix.tech')
    process.env.SELFHOSTED = 'true'
    expect(configuredPublicOrigin()).toBe('http://localhost:5003')
    delete process.env.SELFHOSTED
    process.env.APP_URL = 'https://kylrix.space/'
    expect(configuredPublicOrigin()).toBe('https://kylrix.tech')
    process.env.APP_URL = 'https://www.kylrix.space'
    expect(configuredPublicOrigin()).toBe('https://kylrix.tech')
    process.env.NODE_ENV = 'production'
    process.env.APP_URL = 'http://localhost:3005'
    expect(configuredPublicOrigin()).toBe('https://kylrix.tech')
    process.env.KYLRIX_APP_URL = 'not a url/'
    expect(configuredPublicOrigin()).toBe('not a url')
    delete process.env.KYLRIX_APP_URL
    process.env.APP_URL = 'http://127.0.0.1:3005'
    expect(configuredPublicOrigin()).toBe('https://kylrix.tech')
    process.env.APP_URL = 'http://[::1]:3005'
    expect(configuredPublicOrigin()).toBe('https://kylrix.tech')
    process.env.APP_URL = 'https://app.example.test/'
    expect(configuredPublicOrigin()).toBe('https://app.example.test')
    process.env.SELFHOSTED = 'true'
    expect(configuredPublicOrigin()).toBe('https://app.example.test')
  })

  it('tolerates an unavailable process environment object', () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'process')
    Object.defineProperty(globalThis, 'process', {
      configurable: true,
      get() {
        throw new Error('process unavailable')
      },
    })
    try {
      expect(isSelfHostedDeployment()).toBe(false)
      expect(configuredPublicOrigin()).toBe('https://kylrix.tech')
      expect(configuredRealtimeHost()).toBe('realtime.kylrix.space')
    } finally {
      if (descriptor) Object.defineProperty(globalThis, 'process', descriptor)
      else delete (globalThis as { process?: unknown }).process
    }
  })

  it('tolerates an unavailable Vite environment object', () => {
    const meta = import.meta as unknown as Record<string, unknown>
    const descriptor = Object.getOwnPropertyDescriptor(meta, 'env')
    Object.defineProperty(meta, 'env', {
      configurable: true,
      get() {
        throw new Error('env unavailable')
      },
    })
    try {
      expect(isSelfHostedDeployment()).toBe(false)
    } finally {
      if (descriptor) Object.defineProperty(meta, 'env', descriptor)
      else delete meta.env
    }
  })

  it('resolves realtime host from env and defaults', () => {
    clear()
    expect(configuredRealtimeHost()).toBe('realtime.kylrix.space')
    process.env.SELFHOSTED = 'true'
    expect(configuredRealtimeHost()).toBe('')
    delete process.env.SELFHOSTED
    process.env.REALTIME_HOST = 'https://ws.example.test/path'
    expect(configuredRealtimeHost()).toBe('ws.example.test')
    process.env.REALTIME_HOST = 'wss://ws2.example.test:443/'
    expect(configuredRealtimeHost()).toBe('ws2.example.test')
  })

  it('reads realtime host overrides from document metadata', () => {
    clear()
    const meta = { getAttribute: () => ' https://meta.example.test:443/path ' }
    const querySelector = vi.fn((selector: string) =>
      selector === 'meta[name="kylrix-realtime-host"]' ? meta : null,
    )
    vi.stubGlobal('document', { querySelector })

    expect(configuredRealtimeHost()).toBe('meta.example.test')
    expect(querySelector).toHaveBeenCalledWith('meta[name="kylrix-realtime-host"]')

    meta.getAttribute = () => 'none'
    expect(configuredRealtimeHost()).toBe('')

    meta.getAttribute = () => '   '
    vi.stubGlobal('document', { querySelector: () => ({ getAttribute: () => '   ' }) })
    expect(configuredRealtimeHost()).toBe('realtime.kylrix.space')

    vi.stubGlobal('document', { querySelector: () => null })
    expect(configuredRealtimeHost()).toBe('realtime.kylrix.space')
    vi.unstubAllGlobals()
  })
})

describe('canonicalRealtimePayload extra', () => {
  it('serializes null payloads and fields', () => {
    expect(
      canonicalRealtimePayload({
        kind: 'k',
        action: 'a',
        id: '1',
        timestamp: 0,
        userId: 'u',
        workspaceId: null,
        payload: null,
      }),
    ).toContain('kylrix-realtime-v1\nk\na\n1\n0\nu\n\nnull')
  })
})
