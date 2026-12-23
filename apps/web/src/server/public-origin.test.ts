import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../lib/deployment-mode', () => ({
  configuredPublicOrigin: vi.fn(() => 'https://kylrix.tech'),
}))

import { configuredPublicOrigin } from '../lib/deployment-mode'
import {
  canonicalMcpPath,
  mcpResourceMetadataUrl,
  publicOrigin,
} from './public-origin'

const originalNodeEnv = process.env.NODE_ENV
afterEach(() => {
  vi.clearAllMocks()
  if (originalNodeEnv === undefined) delete process.env.NODE_ENV
  else process.env.NODE_ENV = originalNodeEnv
})

describe('publicOrigin', () => {
  it('keeps loopback origins outside production', () => {
    delete process.env.NODE_ENV
    expect(publicOrigin(new Request('http://localhost:3005/mcp'))).toBe('http://localhost:3005')
    expect(publicOrigin(new Request('http://127.0.0.1:3005/mcp'))).toBe('http://127.0.0.1:3005')
    expect(publicOrigin(new Request('http://[::1]:3005/mcp'))).toBe('http://[::1]:3005')
  })

  it('uses the configured origin for non-loopback or production requests', () => {
    delete process.env.NODE_ENV
    expect(publicOrigin(new Request('https://evil.test/mcp'))).toBe('https://kylrix.tech')
    process.env.NODE_ENV = 'production'
    expect(publicOrigin(new Request('http://localhost:3005/mcp'))).toBe('https://kylrix.tech')
  })

  it('falls back to the request origin for invalid configured origins', () => {
    vi.mocked(configuredPublicOrigin).mockReturnValue('not a url')
    expect(publicOrigin(new Request('https://example.test/mcp'))).toBe('https://example.test')
  })

  it('falls back when process is unavailable', () => {
    vi.stubGlobal('process', undefined)
    expect(publicOrigin(new Request('https://example.test/mcp'))).toBe('https://example.test')
    vi.unstubAllGlobals()
  })

  it('treats a throwing process accessor as non-production', () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'process')
    vi.mocked(configuredPublicOrigin).mockReturnValue('https://kylrix.tech')
    Object.defineProperty(globalThis, 'process', {
      configurable: true,
      get() {
        throw new Error('process unavailable')
      },
    })
    try {
      expect(publicOrigin(new Request('https://example.test/mcp'))).toBe('https://kylrix.tech')
    } finally {
      if (descriptor) Object.defineProperty(globalThis, 'process', descriptor)
    }
  })
})

describe('canonicalMcpPath', () => {
  it('maps every MCP alias to a canonical path', () => {
    expect(canonicalMcpPath('/mcp')).toBe('/mcp')
    expect(canonicalMcpPath('/mcp/')).toBe('/mcp')
    expect(canonicalMcpPath('/api/v1/mcp')).toBe('/api/v1/mcp')
    expect(canonicalMcpPath('/api/v1/mcp/')).toBe('/api/v1/mcp')
    expect(canonicalMcpPath('/api/mcp')).toBe('/api/mcp')
    expect(canonicalMcpPath('/api/v1/mcp/stream')).toBe('/api/v1/mcp')
    expect(canonicalMcpPath('/api/mcp/stream')).toBe('/api/mcp')
    expect(canonicalMcpPath('/other')).toBe('/api/v1/mcp')
    expect(canonicalMcpPath('///')).toBe('/api/v1/mcp')
  })
})

describe('mcpResourceMetadataUrl', () => {
  it('builds the metadata URL with canonical path', () => {
    delete process.env.NODE_ENV
    const request = new Request('http://localhost:3005/api/v1/mcp/stream')
    expect(mcpResourceMetadataUrl(request)).toBe(
      'http://localhost:3005/.well-known/oauth-protected-resource/api/v1/mcp',
    )
  })
})
