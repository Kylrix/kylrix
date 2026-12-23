import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => ({
    handler: (handler: () => unknown) => handler,
  }),
}))

import { getAuthMethods } from './auth-methods'

const keys = [
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'GITHUB_CLIENT_ID',
  'GITHUB_CLIENT_SECRET',
] as const
const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]))

beforeEach(() => {
  for (const key of keys) delete process.env[key]
})

afterEach(() => {
  for (const key of keys) {
    if (saved[key] === undefined) delete process.env[key]
    else process.env[key] = saved[key]
  }
})

describe('getAuthMethods', () => {
  const call = getAuthMethods as unknown as () => Promise<{
    google: boolean
    github: boolean
  }>

  it('requires both client id and secret for each provider', async () => {
    await expect(call()).resolves.toEqual({ google: false, github: false })

    process.env.GOOGLE_CLIENT_ID = 'google-id'
    process.env.GITHUB_CLIENT_SECRET = 'github-secret'
    await expect(call()).resolves.toEqual({ google: false, github: false })

    process.env.GOOGLE_CLIENT_SECRET = 'google-secret'
    process.env.GITHUB_CLIENT_ID = 'github-id'
    await expect(call()).resolves.toEqual({ google: true, github: true })
  })
})
