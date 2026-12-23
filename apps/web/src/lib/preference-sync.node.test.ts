// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getMyPreferences: vi.fn(),
  updateMyPreferences: vi.fn(),
}))

vi.mock('../server/preferences', () => ({
  getMyPreferences: mocks.getMyPreferences,
  updateMyPreferences: mocks.updateMyPreferences,
}))

import {
  applyRemotePreferences,
  flushPendingPreferences,
  queuePreferencePatch,
  subscribeToLocalPreferenceChanges,
  syncPreferencesFromServer,
} from './preference-sync'

describe('preference sync without window', () => {
  it('skips browser-only preference work', async () => {
    queuePreferencePatch('user-node', { theme: 'dark' })
    await flushPendingPreferences('user-node')
    await syncPreferencesFromServer('user-node')
    const unsubscribe = subscribeToLocalPreferenceChanges('user-node')
    unsubscribe()
    applyRemotePreferences('user-node', {
      preferences: { activeWorkspaceId: 'ws1' },
    })
    expect(mocks.updateMyPreferences).not.toHaveBeenCalled()
    expect(mocks.getMyPreferences).not.toHaveBeenCalled()
  })
})
