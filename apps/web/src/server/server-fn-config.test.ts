import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => ({
    handler: <T>(handler: T) => handler,
  }),
}))

import { getAuthMethods } from './auth-methods'
import { getDiscordConfig } from './connect'

const envKeys = [
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'GITHUB_CLIENT_ID',
  'GITHUB_CLIENT_SECRET',
  'DISCORD_APPLICATION_ID',
  'NEXT_PUBLIC_DISCORD_APPLICATION_ID',
] as const

const saved = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]))

beforeEach(() => {
  for (const key of envKeys) delete process.env[key]
})

afterEach(() => {
  for (const key of envKeys) {
    const value = saved[key]
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

describe('getAuthMethods', () => {
  it('reports only fully configured providers', async () => {
    expect(await (getAuthMethods as () => Promise<unknown>)()).toEqual({
      google: false,
      github: false,
    })

    process.env.GOOGLE_CLIENT_ID = 'google-id'
    expect(await (getAuthMethods as () => Promise<unknown>)()).toEqual({
      google: false,
      github: false,
    })

    process.env.GOOGLE_CLIENT_SECRET = 'google-secret'
    process.env.GITHUB_CLIENT_ID = 'github-id'
    process.env.GITHUB_CLIENT_SECRET = 'github-secret'
    expect(await (getAuthMethods as () => Promise<unknown>)()).toEqual({
      google: true,
      github: true,
    })
  })
})

describe('getDiscordConfig', () => {
  it('prefers the server application id and falls back to the public variable', async () => {
    expect(await (getDiscordConfig as () => Promise<unknown>)()).toEqual({ applicationId: '' })

    process.env.NEXT_PUBLIC_DISCORD_APPLICATION_ID = 'public-id'
    expect(await (getDiscordConfig as () => Promise<unknown>)()).toEqual({
      applicationId: 'public-id',
    })

    process.env.DISCORD_APPLICATION_ID = 'server-id'
    expect(await (getDiscordConfig as () => Promise<unknown>)()).toEqual({
      applicationId: 'server-id',
    })
  })
})
