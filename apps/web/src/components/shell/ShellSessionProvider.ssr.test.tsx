// @vitest-environment node
import { renderToString } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/local-first/shell-store', () => ({
  getShellState: () => null,
  refreshShell: vi.fn(),
  seedShell: vi.fn(),
  subscribeShell: vi.fn(),
}))

vi.mock('../../lib/local-first/profile-cache', () => ({
  updateCachedProfileAvatar: vi.fn(),
}))

vi.mock('../../lib/offline/store', () => ({
  readCacheEntry: vi.fn(),
  writeCache: vi.fn(),
}))

vi.mock('../../lib/multi-account', () => ({
  rememberKnownAccount: vi.fn(),
}))

import { ShellSessionProvider, useShellSession } from './ShellSessionProvider'

function Probe() {
  const state = useShellSession()
  return <span>{state.user?.name ?? 'none'}</span>
}

describe('ShellSessionProvider server rendering', () => {
  it('renders with the initial shell state snapshot without browser globals', () => {
    const html = renderToString(
      <ShellSessionProvider
        initial={{
          user: {
            id: 'u1',
            email: 'ada@example.com',
            name: 'Ada',
            username: 'ada',
            image: null,
          },
          workspaces: [],
          notifications: [],
        } as never}
      >
        <Probe />
      </ShellSessionProvider>,
    )
    expect(html).toContain('Ada')
  })
})
