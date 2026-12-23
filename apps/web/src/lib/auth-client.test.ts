import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  captured: {
    createConfigs: [] as unknown[],
    pluginCalls: [] as Array<{ name: string; args: unknown[] }>,
  },
  createAuthClient: vi.fn((config: unknown) => {
    mocks.captured.createConfigs.push(config)
    return { config }
  }),
  oauthProviderClient: vi.fn((...args: unknown[]) => {
    mocks.captured.pluginCalls.push({ name: 'oauth-provider', args })
    return { plugin: 'oauth-provider' }
  }),
  passkeyClient: vi.fn((...args: unknown[]) => {
    mocks.captured.pluginCalls.push({ name: 'passkey', args })
    return { plugin: 'passkey' }
  }),
  emailOTPClient: vi.fn((...args: unknown[]) => {
    mocks.captured.pluginCalls.push({ name: 'email-otp', args })
    return { plugin: 'email-otp' }
  }),
  multiSessionClient: vi.fn((...args: unknown[]) => {
    mocks.captured.pluginCalls.push({ name: 'multi-session', args })
    return { plugin: 'multi-session' }
  }),
  twoFactorClient: vi.fn((...args: unknown[]) => {
    mocks.captured.pluginCalls.push({ name: 'two-factor', args })
    return { plugin: 'two-factor' }
  }),
  usernameClient: vi.fn((...args: unknown[]) => {
    mocks.captured.pluginCalls.push({ name: 'username', args })
    return { plugin: 'username' }
  }),
}))

vi.mock('better-auth/react', () => ({ createAuthClient: mocks.createAuthClient }))
vi.mock('@better-auth/oauth-provider/client', () => ({
  oauthProviderClient: mocks.oauthProviderClient,
}))
vi.mock('@better-auth/passkey/client', () => ({ passkeyClient: mocks.passkeyClient }))
vi.mock('better-auth/client/plugins', () => ({
  emailOTPClient: mocks.emailOTPClient,
  multiSessionClient: mocks.multiSessionClient,
  twoFactorClient: mocks.twoFactorClient,
  usernameClient: mocks.usernameClient,
}))

import { authClient } from './auth-client'

describe('authClient', () => {
  it('configures the shared auth client with every client plugin', () => {
    expect(mocks.captured.createConfigs).toHaveLength(1)
    expect(authClient).toEqual({
      config: {
        plugins: [
          { plugin: 'email-otp' },
          { plugin: 'username' },
          { plugin: 'passkey' },
          { plugin: 'two-factor' },
          { plugin: 'oauth-provider' },
          { plugin: 'multi-session' },
        ],
      },
    })
    expect(mocks.captured.createConfigs[0]).toEqual({
      plugins: [
        { plugin: 'email-otp' },
        { plugin: 'username' },
        { plugin: 'passkey' },
        { plugin: 'two-factor' },
        { plugin: 'oauth-provider' },
        { plugin: 'multi-session' },
      ],
    })
    expect(mocks.captured.pluginCalls).toEqual([
      { name: 'email-otp', args: [] },
      { name: 'username', args: [] },
      { name: 'passkey', args: [] },
      { name: 'two-factor', args: [] },
      { name: 'oauth-provider', args: [] },
      { name: 'multi-session', args: [] },
    ])
  })
})
