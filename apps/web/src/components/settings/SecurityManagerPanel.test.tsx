// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const mocks = vi.hoisted(() => ({
  routerInvalidate: vi.fn(),
  getSecurityManager: vi.fn(),
  reportTokenLeak: vi.fn(),
  restrictTokenScopes: vi.fn(),
  revokeTokenRemotely: vi.fn(),
  scanTokenActivity: vi.fn(),
  writeText: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    children,
    ...rest
  }: {
    to: string
    children: ReactNode
    [key: string]: unknown
  }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
  useRouter: () => ({ invalidate: mocks.routerInvalidate }),
}))

vi.mock('../../server/security-manager', () => ({
  getSecurityManager: mocks.getSecurityManager,
  reportTokenLeak: mocks.reportTokenLeak,
  restrictTokenScopes: mocks.restrictTokenScopes,
  revokeTokenRemotely: mocks.revokeTokenRemotely,
  scanTokenActivity: mocks.scanTokenActivity,
}))

import { SecurityManagerPanel } from './SecurityManagerPanel'

const baseState = (overrides: Record<string, unknown> = {}) => ({
  tokenId: 'tok-1',
  ownerId: 'u1',
  status: 'healthy',
  riskScore: 0,
  riskLevel: 'low',
  reason: null,
  firstSeenAt: null,
  lastSeenAt: null,
  lastIp: null,
  lastUserAgent: null,
  lastPath: null,
  requestCount: 0,
  windowStartedAt: null,
  windowCount: 0,
  indicators: [],
  leakDetectedAt: null,
  restrictedAt: null,
  revokedAt: null,
  scopesBeforeRestriction: [],
  createdAt: null,
  updatedAt: null,
  ...overrides,
})

const baseToken = (overrides: Record<string, unknown> = {}) => ({
  id: 'tok-1',
  name: 'Agent Key',
  prefix: 'kyl_abc',
  category: 'agent_key',
  agentId: null,
  workspaceId: null,
  scopes: ['read'],
  status: 'active',
  expiresAt: null,
  lastUsedAt: null,
  createdAt: null,
  grant: null,
  firstPartyClient: null,
  ...overrides,
})

const baseGrant = (overrides: Record<string, unknown> = {}) => ({
  id: 'grant-1',
  tokenId: 'tok-1',
  resourceType: 'idea',
  resourceId: 'idea-1',
  resources: [],
  permission: 'admin',
  createdAt: '2026-01-01T00:00:00.000Z',
  expiresAt: null,
  revokedAt: null,
  ...overrides,
})

const baseOverview = (overrides: Record<string, unknown> = {}) => ({
  enabled: true,
  generatedAt: '2026-01-01T00:00:00.000Z',
  summary: {
    tokens: 0,
    healthy: 0,
    watch: 0,
    restricted: 0,
    revoked: 0,
    leaks: 0,
    openIncidents: 0,
  },
  tokens: [],
  events: [],
  protections: [],
  endpoints: [],
  ...overrides,
})

const activeTokenItem = () => ({
  token: baseToken({
    id: 'tok-action',
    name: 'Action Key',
    category: 'agent_key',
    scopes: ['read'],
    status: 'active',
    grant: null,
  }),
  ownerId: 'u1',
  state: baseState({ tokenId: 'tok-action', status: 'healthy' }),
})

const fullOverview = () =>
  baseOverview({
    summary: {
      tokens: 6,
      healthy: 2,
      watch: 1,
      restricted: 1,
      revoked: 2,
      leaks: 1,
      openIncidents: 1,
    },
    tokens: [
      {
        token: baseToken({
          id: 'tok-1',
          name: '',
          prefix: 'kyl_1',
          category: 'collaborator_token',
          workspaceId: 'ws-1',
          scopes: ['read'],
          grant: baseGrant({
            tokenId: 'tok-1',
            resourceType: 'idea',
            resourceId: 'idea-1',
            resources: [{ resourceType: 'idea_note', resourceId: 'id-1' }],
            permission: 'admin',
          }),
        }),
        ownerId: 'u1',
        state: baseState({
          tokenId: 'tok-1',
          status: 'healthy',
          lastSeenAt: '2026-05-01T12:00:00.000Z',
          lastIp: '1.2.3.4',
          lastPath: '/api/v1/ideas',
          reason: 'reported leak',
          indicators: ['ip_rotation', 'new_region'],
        }),
      },
      {
        token: baseToken({
          id: 'tok-2',
          name: 'Scoped Editor',
          prefix: 'kyl_2',
          category: 'collaborator_token',
          scopes: ['read', 'write'],
          grant: baseGrant({
            tokenId: 'tok-2',
            resourceType: 'goal_item',
            resourceId: 'goal-1',
            resources: [],
            permission: 'editor',
          }),
        }),
        ownerId: 'u1',
        state: baseState({
          tokenId: 'tok-2',
          status: 'restricted',
          riskScore: 7,
          lastPath: '/only-path',
        }),
      },
      {
        token: baseToken({
          id: 'tok-3',
          name: 'Objects Viewer',
          prefix: 'kyl_3',
          category: 'collaborator_token',
          scopes: ['read'],
          grant: baseGrant({
            tokenId: 'tok-3',
            resourceType: 'idea',
            resourceId: 'idea-3',
            resources: [
              { resourceType: 'idea', resourceId: 'i1' },
              { resourceType: 'goal', resourceId: 'g1' },
            ],
            permission: 'viewer',
          }),
        }),
        ownerId: 'u1',
        state: baseState({ tokenId: 'tok-3', status: 'healthy' }),
      },
      {
        token: baseToken({
          id: 'tok-4',
          name: 'Sparse Scoped',
          prefix: 'kyl_4',
          category: 'collaborator_token',
          scopes: ['read'],
          grant: baseGrant({
            tokenId: 'tok-4',
            resourceType: 'idea',
            resourceId: 'idea-4',
            resources: [undefined],
            permission: 'admin',
          }),
        }),
        ownerId: 'u1',
        state: baseState({
          tokenId: 'tok-4',
          status: 'watch',
          riskScore: 3,
          lastIp: '9.9.9.9',
        }),
      },
      {
        token: baseToken({
          id: 'tok-5',
          name: 'Agent Key',
          prefix: 'kyl_5',
          category: 'agent_key',
          status: 'revoked',
          scopes: ['read', 'write'],
          grant: null,
        }),
        ownerId: 'u1',
        state: baseState({ tokenId: 'tok-5', status: 'healthy' }),
      },
      {
        token: baseToken({
          id: 'tok-6',
          name: 'Collaborator Holder',
          prefix: 'kyl_6',
          category: 'collaborator_token',
          scopes: [],
          grant: null,
        }),
        ownerId: 'u1',
        state: baseState({ tokenId: 'tok-6', status: 'revoked' }),
      },
    ],
    events: [
      {
        id: 'e1',
        ownerId: 'u1',
        tokenId: 'tok-1',
        tokenName: 'Agent Key',
        tokenPrefix: 'kyl',
        type: 'leak_reported',
        severity: 'critical',
        message: 'Key leaked',
        path: '/api/v1/leak',
        ip: '1.2.3.4',
        userAgent: null,
        metadata: null,
        createdAt: '2026-05-01T12:00:00.000Z',
      },
      {
        id: 'e2',
        ownerId: 'u1',
        tokenId: null,
        tokenName: null,
        tokenPrefix: null,
        type: 'rate_spike',
        severity: 'warning',
        message: 'Rate spike detected',
        path: null,
        ip: null,
        userAgent: null,
        metadata: null,
        createdAt: '2026-05-02T12:00:00.000Z',
      },
      {
        id: 'e3',
        ownerId: 'u1',
        tokenId: 'tok-2',
        tokenName: null,
        tokenPrefix: null,
        type: 'key_revoked',
        severity: 'info',
        message: 'Key revoked',
        path: '/api/v1/revoke',
        ip: null,
        userAgent: null,
        metadata: null,
        createdAt: '2026-05-03T12:00:00.000Z',
      },
    ],
    protections: ['Leak detection active', 'Remote revoke ready'],
    endpoints: [
      {
        method: 'POST',
        path: '/api/v1/security/leak',
        scope: 'security:write',
        description: 'Report a leak',
      },
      {
        method: 'GET',
        path: '/api/v1/security/overview',
        scope: 'security:read',
        description: 'View overview',
      },
    ],
  })

const flush = async () => {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  })
}

const clickAndFlush = async (element: HTMLElement) => {
  await act(async () => {
    fireEvent.click(element)
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  })
}

const createDeferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  mocks.getSecurityManager.mockReset()
  mocks.getSecurityManager.mockResolvedValue(baseOverview())
  mocks.reportTokenLeak.mockReset()
  mocks.reportTokenLeak.mockResolvedValue(undefined)
  mocks.restrictTokenScopes.mockReset()
  mocks.restrictTokenScopes.mockResolvedValue(undefined)
  mocks.revokeTokenRemotely.mockReset()
  mocks.revokeTokenRemotely.mockResolvedValue(undefined)
  mocks.scanTokenActivity.mockReset()
  mocks.scanTokenActivity.mockResolvedValue(baseOverview())
  mocks.routerInvalidate.mockReset()
  mocks.routerInvalidate.mockResolvedValue(undefined)
  mocks.writeText.mockReset()
  mocks.writeText.mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: mocks.writeText },
  })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('SecurityManagerPanel', () => {
  it('shows the Teams upgrade prompt without loading data', () => {
    const view = render(<SecurityManagerPanel hasTeams={false} />)
    expect(screen.getByText('Security Manager is unlocked with Teams')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Upgrade to Teams plan' })).toHaveAttribute(
      'href',
      '/pricing',
    )
    expect(mocks.getSecurityManager).not.toHaveBeenCalled()
    view.unmount()
  })

  it('shows loading and configuration load errors', async () => {
    const pending = createDeferred<unknown>()
    mocks.getSecurityManager.mockReturnValueOnce(pending.promise)
    const first = render(<SecurityManagerPanel hasTeams />)
    expect(screen.getByText(/Loading Security Manager/)).toBeInTheDocument()

    await act(async () => {
      pending.reject(new Error('load failed'))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByText('load failed')).toBeInTheDocument()
    expect(screen.getByText(/No keys are visible yet/)).toBeInTheDocument()
    expect(screen.queryByText('Remote control endpoints')).not.toBeInTheDocument()
    first.unmount()

    mocks.getSecurityManager.mockRejectedValueOnce('bad response')
    const second = render(<SecurityManagerPanel hasTeams />)
    await flush()
    expect(screen.getByText('Could not load Security Manager')).toBeInTheDocument()
    second.unmount()
  })

  it('renders tokens, protections, endpoints, and incidents', async () => {
    mocks.getSecurityManager.mockResolvedValue(fullOverview())
    const view = render(<SecurityManagerPanel hasTeams />)
    await flush()

    expect(screen.getByText('6 keys')).toBeInTheDocument()
    expect(screen.getByText('Leak detection active')).toBeInTheDocument()
    expect(screen.getByText('Remote revoke ready')).toBeInTheDocument()

    const untitledRow = screen.getByText('Untitled key').closest('li')!
    expect(within(untitledRow).getByText(/Scoped key · idea note id-1 · full control/)).toBeInTheDocument()
    expect(within(untitledRow).getByText(/ · workspace key · last seen /)).toBeInTheDocument()
    expect(within(untitledRow).getByText('ip 1.2.3.4 · /api/v1/ideas')).toBeInTheDocument()
    expect(within(untitledRow).getByText('reported leak')).toBeInTheDocument()
    expect(within(untitledRow).getByText('ip_rotation')).toBeInTheDocument()

    const editorRow = screen.getByText('Scoped Editor').closest('li')!
    expect(within(editorRow).getByText(/Scoped key · goal item goal-1 · view \+ edit · no activity yet/)).toBeInTheDocument()
    expect(within(editorRow).getByText('/only-path')).toBeInTheDocument()
    expect(within(editorRow).getByText('risk 7')).toBeInTheDocument()
    expect(within(editorRow).getByRole('button', { name: 'Restrict' })).toBeDisabled()
    expect(within(editorRow).getByRole('button', { name: 'Report leak' })).toBeEnabled()

    const viewerRow = screen.getByText('Objects Viewer').closest('li')!
    expect(within(viewerRow).getByText(/Scoped key · 2 objects · view only/)).toBeInTheDocument()

    const sparseRow = screen.getByText('Sparse Scoped').closest('li')!
    expect(within(sparseRow).getByText(/Scoped key · 1 objects · full control/)).toBeInTheDocument()
    expect(within(sparseRow).getByText('ip 9.9.9.9')).toBeInTheDocument()
    expect(within(sparseRow).getByText('risk 3')).toBeInTheDocument()

    const agentRow = screen.getByText('Agent Key').closest('li')!
    expect(within(agentRow).getByText(/Agent key · 2 permissions · no activity yet/)).toBeInTheDocument()
    expect(within(agentRow).getByText('Healthy')).toBeInTheDocument()
    expect(within(agentRow).queryByRole('button', { name: 'Report leak' })).not.toBeInTheDocument()

    const collaboratorRow = screen.getByText('Collaborator Holder').closest('li')!
    expect(within(collaboratorRow).getByText(/Agent key · 0 permissions · no activity yet/)).toBeInTheDocument()
    expect(within(collaboratorRow).getByText('Revoked')).toBeInTheDocument()
    expect(within(collaboratorRow).queryByRole('button', { name: 'Revoke now' })).not.toBeInTheDocument()

    expect(screen.getAllByText('Watching').length).toBeGreaterThan(1)
    expect(screen.getAllByText('Restricted').length).toBeGreaterThan(1)
    expect(screen.getAllByRole('button', { name: 'Report leak' })).toHaveLength(4)
    expect(screen.getAllByRole('button', { name: 'Restrict' })).toHaveLength(4)
    expect(screen.getAllByRole('button', { name: 'Revoke now' })).toHaveLength(4)

    expect(screen.getByText('Key leaked')).toBeInTheDocument()
    expect(screen.getByText('Rate spike detected')).toBeInTheDocument()
    expect(screen.getByText('Key revoked')).toBeInTheDocument()
    expect(screen.getByText('POST')).toBeInTheDocument()
    expect(screen.getByText('/api/v1/security/leak')).toBeInTheDocument()
    expect(screen.getByText('Report a leak')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Copy URL' })).toHaveLength(2)
    view.unmount()
  })

  it('renders empty key and incident states', async () => {
    mocks.getSecurityManager.mockResolvedValue(
      baseOverview({ protections: ['Only protection'] }),
    )
    const view = render(<SecurityManagerPanel hasTeams />)
    await flush()
    expect(screen.getByText('0 keys')).toBeInTheDocument()
    expect(screen.getByText(/No keys are visible yet/)).toBeInTheDocument()
    expect(screen.getByText('Only protection')).toBeInTheDocument()
    expect(screen.getByText('No incidents recorded yet.')).toBeInTheDocument()
    view.unmount()
  })

  it('runs actions, guards duplicate clicks, and refreshes the overview', async () => {
    const overview = baseOverview({ tokens: [activeTokenItem()] })
    const refreshed = baseOverview({
      tokens: [activeTokenItem()],
      protections: ['Refreshed protection'],
    })
    mocks.getSecurityManager
      .mockReset()
      .mockResolvedValueOnce(overview)
      .mockResolvedValue(refreshed)
    const reportDeferred = createDeferred<void>()
    mocks.reportTokenLeak.mockReturnValueOnce(reportDeferred.promise)

    const view = render(<SecurityManagerPanel hasTeams />)
    await flush()

    const reportButton = () => screen.getByRole('button', { name: 'Report leak' })
    act(() => {
      reportButton().click()
      reportButton().click()
    })
    expect(mocks.reportTokenLeak).toHaveBeenCalledTimes(1)
    expect(mocks.reportTokenLeak).toHaveBeenCalledWith({
      data: {
        id: 'tok-action',
        reason: 'Reported leaked from Security Manager',
      },
    })
    expect(reportButton()).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Scan now' })).toBeDisabled()

    await act(async () => {
      reportDeferred.resolve()
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.getSecurityManager).toHaveBeenCalledTimes(2)
    expect(mocks.routerInvalidate).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Refreshed protection')).toBeInTheDocument()
    expect(reportButton()).toBeEnabled()

    await clickAndFlush(screen.getByRole('button', { name: 'Restrict' }))
    expect(mocks.restrictTokenScopes).toHaveBeenCalledWith({
      data: {
        id: 'tok-action',
        reason: 'Restricted from Security Manager',
      },
    })
    expect(mocks.routerInvalidate).toHaveBeenCalledTimes(2)

    await clickAndFlush(screen.getByRole('button', { name: 'Revoke now' }))
    expect(mocks.revokeTokenRemotely).toHaveBeenCalledWith({
      data: {
        id: 'tok-action',
        reason: 'Revoked remotely from Security Manager',
      },
    })
    expect(mocks.routerInvalidate).toHaveBeenCalledTimes(3)
    view.unmount()
  })

  it('shows action errors and resets the busy state', async () => {
    const overview = baseOverview({ tokens: [activeTokenItem()] })
    mocks.getSecurityManager.mockReset().mockResolvedValue(overview)
    mocks.reportTokenLeak.mockRejectedValueOnce(new Error('Leak report failed'))
    mocks.restrictTokenScopes.mockRejectedValueOnce('bad action')

    const view = render(<SecurityManagerPanel hasTeams />)
    await flush()

    await clickAndFlush(screen.getByRole('button', { name: 'Report leak' }))
    expect(screen.getByText('Leak report failed')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Report leak' })).toBeEnabled()
    expect(mocks.routerInvalidate).not.toHaveBeenCalled()
    expect(mocks.getSecurityManager).toHaveBeenCalledTimes(1)

    await clickAndFlush(screen.getByRole('button', { name: 'Restrict' }))
    expect(screen.getByText('Action failed')).toBeInTheDocument()
    expect(screen.queryByText('Leak report failed')).not.toBeInTheDocument()
    view.unmount()
  })

  it('scans activity with a pending guard and handles scan failures', async () => {
    const pending = createDeferred<unknown>()
    mocks.scanTokenActivity.mockReturnValueOnce(pending.promise)
    const view = render(<SecurityManagerPanel hasTeams />)
    await flush()

    const scanButton = screen.getByRole('button', { name: 'Scan now' })
    act(() => {
      scanButton.click()
      scanButton.click()
    })
    expect(mocks.scanTokenActivity).toHaveBeenCalledTimes(1)
    expect(scanButton).toBeDisabled()

    await act(async () => {
      pending.resolve(baseOverview({ protections: ['Updated protection'] }))
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByText('Updated protection')).toBeInTheDocument()
    expect(scanButton).toBeEnabled()
    expect(mocks.getSecurityManager).toHaveBeenCalledTimes(1)

    mocks.scanTokenActivity.mockRejectedValueOnce(new Error('scan exploded'))
    await clickAndFlush(screen.getByRole('button', { name: 'Scan now' }))
    expect(screen.getByText('scan exploded')).toBeInTheDocument()

    mocks.scanTokenActivity.mockRejectedValueOnce('scan string')
    await clickAndFlush(screen.getByRole('button', { name: 'Scan now' }))
    expect(screen.getByText('Scan failed')).toBeInTheDocument()
    expect(screen.queryByText('scan exploded')).not.toBeInTheDocument()
    view.unmount()
  })

  it('copies endpoint URLs, clears copied state, and ignores clipboard failures', async () => {
    mocks.getSecurityManager.mockResolvedValue(
      baseOverview({
        endpoints: [
          {
            method: 'POST',
            path: '/api/v1/security/leak',
            scope: 'security:write',
            description: 'Report a leak',
          },
          {
            method: 'GET',
            path: '/api/v1/security/overview',
            scope: 'security:read',
            description: 'View overview',
          },
        ],
      }),
    )
    const origin = window.location.origin
    const view = render(<SecurityManagerPanel hasTeams />)
    await flush()

    const leakRow = screen.getByText('/api/v1/security/leak').closest('li')!
    const overviewRow = screen.getByText('/api/v1/security/overview').closest('li')!
    await act(async () => {
      fireEvent.click(within(leakRow).getByRole('button', { name: 'Copy URL' }))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.writeText).toHaveBeenCalledWith(`${origin}/api/v1/security/leak`)
    expect(within(leakRow).getByRole('button', { name: 'Copied' })).toBeInTheDocument()

    await act(async () => {
      fireEvent.click(within(overviewRow).getByRole('button', { name: 'Copy URL' }))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.writeText).toHaveBeenLastCalledWith(`${origin}/api/v1/security/overview`)
    expect(within(leakRow).getByRole('button', { name: 'Copy URL' })).toBeInTheDocument()
    expect(within(overviewRow).getByRole('button', { name: 'Copied' })).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(1500)
    })
    expect(screen.queryByRole('button', { name: 'Copied' })).not.toBeInTheDocument()

    mocks.writeText.mockRejectedValueOnce(new Error('clipboard blocked'))
    await act(async () => {
      fireEvent.click(within(leakRow).getByRole('button', { name: 'Copy URL' }))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.queryByRole('button', { name: 'Copied' })).not.toBeInTheDocument()
    view.unmount()
  })
})
