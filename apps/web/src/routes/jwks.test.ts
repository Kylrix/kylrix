import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  select: vi.fn(),
  from: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (options: Record<string, unknown>) => ({
    path,
    ...options,
  }),
}))

vi.mock('../server/db/client', () => ({
  db: { select: mocks.select },
}))

vi.mock('../server/db/schema', () => ({
  jwks: { table: 'jwks' },
}))

import { Route } from './[.]well-known/jwks[.]json'

const GET = (Route as any).server.handlers.GET

beforeEach(() => {
  vi.clearAllMocks()
  mocks.select.mockReturnValue({ from: mocks.from })
})

describe('jwks route', () => {
  it('formats public keys and skips oct keys and malformed entries', async () => {
    mocks.from.mockResolvedValueOnce([
      { id: 'k1', publicKey: null, alg: null },
      { id: 'k2', publicKey: JSON.stringify({ kty: 'oct', k: 'secret' }) },
      { id: 'k3', publicKey: '{bad' },
      {
        id: 'k4',
        publicKey: JSON.stringify({
          kty: 'EC',
          crv: 'P-256',
          x: 'x-value',
          y: 'y-value',
          n: 123,
          e: 'AQAB',
        }),
        alg: 'ES256',
      },
      {
        id: 'k5',
        publicKey: JSON.stringify({
          kty: 'RSA',
          alg: 'RS256',
          n: 'modulus',
          e: 'AQAB',
          crv: 42,
        }),
      },
    ])

    const res = await GET()
    expect(mocks.select).toHaveBeenCalled()
    expect(mocks.from).toHaveBeenCalledWith({ table: 'jwks' })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('application/json')
    expect(res.headers.get('cache-control')).toBe('public, max-age=3600')
    expect(await res.json()).toEqual({
      keys: [
        { kid: 'k1', kty: undefined, alg: 'EdDSA', use: 'sig' },
        {
          kid: 'k4',
          kty: 'EC',
          alg: 'ES256',
          use: 'sig',
          crv: 'P-256',
          x: 'x-value',
          y: 'y-value',
          e: 'AQAB',
        },
        {
          kid: 'k5',
          kty: 'RSA',
          alg: 'RS256',
          use: 'sig',
          n: 'modulus',
          e: 'AQAB',
        },
      ],
    })
  })

  it('returns an empty key set when the lookup fails', async () => {
    mocks.from.mockRejectedValueOnce(new Error('db down'))
    const res = await GET()
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('application/json')
    expect(await res.json()).toEqual({ keys: [] })
  })
})
