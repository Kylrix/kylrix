import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getShellUser: vi.fn(),
}))

vi.mock('./shell-store', () => ({
  getShellUser: mocks.getShellUser,
}))

import {
  discordStatusCacheKey,
  telegramPreferencesCacheKey,
  telegramStatusCacheKey,
  workspaceDefaultInviteCacheKey,
  workspaceScopedInvitesCacheKey,
} from './connection-cache'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('connection cache keys', () => {
  it('scopes keys to the signed-in user', () => {
    mocks.getShellUser.mockReturnValue({ id: 'user-1' })
    expect(telegramStatusCacheKey()).toBe('telegram:status:user-1')
    expect(telegramPreferencesCacheKey()).toBe('telegram:preferences:user-1')
    expect(discordStatusCacheKey()).toBe('discord:status:user-1')
    expect(workspaceDefaultInviteCacheKey('ws-1')).toBe('workspace:invite-default:user-1:ws-1')
    expect(workspaceScopedInvitesCacheKey('ws-1')).toBe('workspace:invites:user-1:ws-1')
  })

  it('falls back to guest scope', () => {
    mocks.getShellUser.mockReturnValue(null)
    expect(telegramStatusCacheKey()).toBe('telegram:status:guest')
    expect(discordStatusCacheKey()).toBe('discord:status:guest')
    expect(workspaceDefaultInviteCacheKey('ws-2')).toBe('workspace:invite-default:guest:ws-2')
  })
})
