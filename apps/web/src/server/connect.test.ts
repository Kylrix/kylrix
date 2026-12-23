import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => ({
    handler: (handler: () => unknown) => handler,
  }),
}))

import { getDiscordConfig } from './connect'

const saved = {
  DISCORD_APPLICATION_ID: process.env.DISCORD_APPLICATION_ID,
  NEXT_PUBLIC_DISCORD_APPLICATION_ID: process.env.NEXT_PUBLIC_DISCORD_APPLICATION_ID,
}

beforeEach(() => {
  delete process.env.DISCORD_APPLICATION_ID
  delete process.env.NEXT_PUBLIC_DISCORD_APPLICATION_ID
})

afterEach(() => {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

describe('getDiscordConfig', () => {
  const call = getDiscordConfig as unknown as () => Promise<{ applicationId: string }>

  it('returns empty, legacy, and primary application ids', async () => {
    await expect(call()).resolves.toEqual({ applicationId: '' })
    process.env.NEXT_PUBLIC_DISCORD_APPLICATION_ID = 'legacy'
    await expect(call()).resolves.toEqual({ applicationId: 'legacy' })
    process.env.DISCORD_APPLICATION_ID = 'primary'
    await expect(call()).resolves.toEqual({ applicationId: 'primary' })
  })
})
