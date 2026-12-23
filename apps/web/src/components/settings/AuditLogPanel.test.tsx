// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminAuditEntry } from '../../server/admin'

const mocks = vi.hoisted(() => ({
  getAdminAuditLogs: vi.fn(),
  getMyAuditLogs: vi.fn(),
  openChoice: vi.fn(),
}))

vi.mock('lucide-react', () => {
  const icon = (name: string) => (props: { size?: number; className?: string }) => (
    <span data-icon={name} data-size={props.size} className={props.className} />
  )
  return {
    Activity: icon('activity'),
    ChevronDown: icon('chevron-down'),
    Loader2: icon('loader'),
    RefreshCw: icon('refresh'),
    Search: icon('search'),
    UserRound: icon('user-round'),
  }
})

vi.mock('./SidebarChoiceField', () => ({
  useSidebarChoice: () => mocks.openChoice,
  SidebarChoiceButton: ({ value, onClick }: { value: string; onClick: () => void }) => (
    <button type="button" onClick={onClick}>
      {value}
    </button>
  ),
}))

vi.mock('../../server/admin', () => ({
  getAdminAuditLogs: mocks.getAdminAuditLogs,
}))

vi.mock('../../server/audit-actions', () => ({
  getMyAuditLogs: mocks.getMyAuditLogs,
}))

import { AuditLogPanel } from './AuditLogPanel'

const emptyResult = {
  entries: [],
  nextCursor: null,
  nextCursorId: null,
  hasMore: false,
}

const entry = (overrides: Partial<AdminAuditEntry> = {}): AdminAuditEntry => ({
  id: 'evt-1',
  workspaceId: null,
  userId: 'user-1',
  actorEmail: null,
  actorUserId: null,
  actorType: null,
  actorId: null,
  onBehalfOfUserId: null,
  action: 'ideas.createIdea',
  resourceType: null,
  resourceId: null,
  status: 'success',
  source: null,
  method: null,
  path: null,
  ip: null,
  userAgent: null,
  metadata: null,
  createdAt: '',
  ...overrides,
})

const flush = async (ticks = 8) => {
  await act(async () => {
    for (let index = 0; index < ticks; index += 1) await Promise.resolve()
  })
}

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const emptyFilters = {
  action: null,
  actionPrefix: null,
  workspaceId: null,
  actorUserId: null,
  onBehalfOfUserId: null,
  resourceType: null,
  resourceId: null,
  status: null,
  source: null,
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getAdminAuditLogs.mockReset().mockResolvedValue(emptyResult)
  mocks.getMyAuditLogs.mockReset().mockResolvedValue(emptyResult)
  mocks.openChoice.mockReset()
})

describe('AuditLogPanel', () => {
  it('loads account logs, applies trimmed filters, refreshes applied filters, and resets', async () => {
    const pending = deferred<typeof emptyResult>()
    mocks.getMyAuditLogs.mockReturnValueOnce(pending.promise)
    const view = render(<AuditLogPanel mode="account" />)

    expect(screen.getByText('Account audit trail')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Every action tied to your account, including who acted and on whose behalf it happened.',
      ),
    ).toBeInTheDocument()
    expect(mocks.getMyAuditLogs).toHaveBeenCalledWith({
      data: { ...emptyFilters, limit: 100 },
    })
    expect(mocks.getAdminAuditLogs).not.toHaveBeenCalled()
    expect(screen.getByText('Loading audit events…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Apply filters' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Reset' })).toBeDisabled()
    expect(view.container.querySelectorAll('[data-icon="loader"]')).toHaveLength(2)

    await act(async () => {
      pending.resolve(emptyResult)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByText('No audit events match these filters.')).toBeInTheDocument()
    expect(screen.getByText(/Showing 0 events$/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeEnabled()
    expect(view.container.querySelector('[data-icon="refresh"]')).toBeTruthy()
    expect(view.container.querySelector('[data-icon="search"]')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument()

    const fields: Array<{
      placeholder: string
      value: string
      key: string
      trimmed: string
    }> = [
      {
        placeholder: 'e.g. ideas.createIdea',
        value: '  ideas.createIdea  ',
        key: 'action',
        trimmed: 'ideas.createIdea',
      },
      {
        placeholder: 'e.g. vault.',
        value: '  vault.  ',
        key: 'actionPrefix',
        trimmed: 'vault.',
      },
      {
        placeholder: 'workspace id',
        value: '  ws-1  ',
        key: 'workspaceId',
        trimmed: 'ws-1',
      },
      {
        placeholder: 'who performed it',
        value: '  actor-1  ',
        key: 'actorUserId',
        trimmed: 'actor-1',
      },
      {
        placeholder: 'account acted for',
        value: '  behalf-1  ',
        key: 'onBehalfOfUserId',
        trimmed: 'behalf-1',
      },
      {
        placeholder: 'e.g. vault',
        value: '  vault  ',
        key: 'resourceType',
        trimmed: 'vault',
      },
      {
        placeholder: 'specific object id',
        value: '  resource-1  ',
        key: 'resourceId',
        trimmed: 'resource-1',
      },
    ]

    for (const field of fields) {
      const input = screen.getByPlaceholderText(field.placeholder)
      fireEvent.change(input, { target: { value: field.value } })
      const before = mocks.getMyAuditLogs.mock.calls.length
      fireEvent.keyDown(input, { key: 'a' })
      expect(mocks.getMyAuditLogs.mock.calls.length).toBe(before)
      fireEvent.keyDown(input, { key: 'Enter' })
      await flush()
      expect(mocks.getMyAuditLogs.mock.calls.length).toBe(before + 1)
      const data = mocks.getMyAuditLogs.mock.calls.at(-1)![0].data
      expect(data[field.key]).toBe(field.trimmed)
    }

    fireEvent.click(screen.getByRole('button', { name: 'All sources' }))
    const sourceChoice = mocks.openChoice.mock.calls.at(-1)![0]
    expect(sourceChoice).toMatchObject({
      title: 'Audit source',
      subtitle: 'Filter events by request source',
      value: '',
      accent: '#6366F1',
    })
    expect(sourceChoice.options.map((option: { value: string }) => option.value)).toEqual([
      '',
      'web',
      'api',
      'mcp',
      'auth',
      'worker',
      'system',
      'public',
    ])
    act(() => sourceChoice.onSelect('  api  '))

    fireEvent.click(screen.getByRole('button', { name: 'All statuses' }))
    const statusChoice = mocks.openChoice.mock.calls.at(-1)![0]
    expect(statusChoice).toMatchObject({
      title: 'Audit status',
      subtitle: 'Filter events by outcome',
      value: '',
      accent: '#6366F1',
    })
    expect(statusChoice.options.map((option: { value: string }) => option.value)).toEqual([
      '',
      'success',
      'error',
      'denied',
    ])
    act(() => statusChoice.onSelect('  error  '))
    expect(screen.getByRole('button', { name: 'api' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'error' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }))
    await flush()
    expect(mocks.getMyAuditLogs).toHaveBeenLastCalledWith({
      data: {
        action: 'ideas.createIdea',
        actionPrefix: 'vault.',
        workspaceId: 'ws-1',
        actorUserId: 'actor-1',
        onBehalfOfUserId: 'behalf-1',
        resourceType: 'vault',
        resourceId: 'resource-1',
        status: 'error',
        source: 'api',
        limit: 100,
      },
    })

    fireEvent.change(screen.getByPlaceholderText('e.g. ideas.createIdea'), {
      target: { value: 'unsaved.action' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    await flush()
    expect(mocks.getMyAuditLogs.mock.calls.at(-1)![0].data.action).toBe('ideas.createIdea')

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    await flush()
    expect(mocks.getMyAuditLogs).toHaveBeenLastCalledWith({
      data: { ...emptyFilters, limit: 100 },
    })
    expect(screen.getByPlaceholderText('e.g. ideas.createIdea')).toHaveValue('')
    expect(screen.getByRole('button', { name: 'All sources' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'All statuses' })).toBeInTheDocument()
    view.unmount()
  })

  it('renders all audit entry variants and expanded details in admin mode', async () => {
    const numericCreated = '1700000000000'
    const isoCreated = '2026-01-02T03:04:05.000Z'
    const entries = [
      entry({
        id: 'evt-a',
        workspaceId: 'workspace-identifier-long',
        userId: 'user-a',
        actorEmail: 'a@example.com',
        actorUserId: 'actor-identifier-long',
        actorType: 'user',
        actorId: 'actor-identifier-long',
        onBehalfOfUserId: 'other-identifier-long',
        action: 'ideas.createIdea',
        resourceType: 'note',
        resourceId: 'resource-identifier-long',
        status: 'success',
        source: 'web',
        method: 'POST',
        path: '/api/v1/ideas',
        ip: '1.2.3.4',
        userAgent: 'Agent/1.0',
        metadata: '{"ok":true}',
        createdAt: numericCreated,
      }),
      entry({
        id: 'evt-b',
        userId: '',
        actorEmail: null,
        actorUserId: null,
        actorType: null,
        actorId: null,
        onBehalfOfUserId: null,
        action: 'ideas.deleteIdea',
        resourceType: null,
        resourceId: null,
        status: 'ok',
        source: null,
        method: null,
        path: null,
        ip: null,
        userAgent: null,
        metadata: null,
        workspaceId: null,
        createdAt: '',
      }),
      entry({
        id: 'evt-c',
        workspaceId: 'ws-short',
        userId: 'user-c',
        actorEmail: null,
        actorUserId: 'actor-user',
        actorType: 'agent',
        actorId: 'short',
        onBehalfOfUserId: 'actor-user',
        action: 'vault.read',
        resourceType: 'vault',
        resourceId: null,
        status: 'error',
        source: 'api',
        method: null,
        path: '/vault',
        ip: '5.6.7.8',
        userAgent: 'ua',
        metadata: 'meta',
        createdAt: 'not-a-date',
      }),
      entry({
        id: 'evt-d',
        workspaceId: 'ws-long-identifier',
        userId: 'user-d',
        actorEmail: null,
        actorUserId: null,
        actorType: 'service',
        actorId: null,
        onBehalfOfUserId: 'longer-than-fourteen',
        action: 'goals.updateGoal',
        resourceType: 'goal',
        resourceId: 'short-res',
        status: 'failed',
        source: 'mcp',
        method: 'GET',
        path: '/mcp',
        ip: null,
        userAgent: null,
        metadata: null,
        createdAt: isoCreated,
      }),
      entry({
        id: 'evt-e',
        userId: 'user-e',
        actorEmail: 'e@example.com',
        action: 'events.deleteEvent',
        resourceType: 'event',
        resourceId: null,
        status: 'DENIED',
        source: 'auth',
        method: 'GET',
        path: '/auth',
        createdAt: 'invalid-date',
      }),
      entry({
        id: 'evt-f',
        userId: 'user-f',
        action: 'tags.updateTag',
        resourceType: null,
        resourceId: null,
        status: 'pending',
        source: 'worker',
        method: null,
        path: null,
        createdAt: '2026-02-03T04:05:06.000Z',
      }),
    ]
    mocks.getAdminAuditLogs.mockResolvedValueOnce({
      entries,
      nextCursor: null,
      nextCursorId: null,
      hasMore: false,
    })
    const view = render(<AuditLogPanel mode="admin" />)
    await flush()

    expect(mocks.getAdminAuditLogs).toHaveBeenCalledWith({
      data: { ...emptyFilters, limit: 100 },
    })
    expect(screen.getByText('System audit trail')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Every audited action across the deployment. Filter by actor, workspace, source, and status.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByText(/Showing 6 events$/)).toBeInTheDocument()

    const numericDate = new Date(Number(numericCreated)).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    })
    const isoDate = new Date(isoCreated).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    })
    expect(screen.getByText(numericDate)).toBeInTheDocument()
    expect(screen.getByText(isoDate)).toBeInTheDocument()
    expect(screen.getByText('not-a-date')).toBeInTheDocument()
    expect(screen.getByText('invalid-date')).toBeInTheDocument()
    expect(screen.getAllByText('—').length).toBeGreaterThan(0)

    expect(screen.getByText(/note:resource-i…/)).toBeInTheDocument()
    expect(screen.getByText(/user:actor-iden…/)).toBeInTheDocument()
    expect(screen.getByText(/for other-iden…/)).toBeInTheDocument()
    expect(screen.getByText(/ws workspace-…/)).toBeInTheDocument()
    expect(screen.getByText(/web · POST/)).toBeInTheDocument()
    expect(screen.getByText('a@example.com')).toBeInTheDocument()
    expect(screen.getByText('unknown actor', { exact: false })).toBeInTheDocument()
    expect(screen.getByText(/agent:short/)).toBeInTheDocument()
    expect(screen.getByText(/service$/)).toBeInTheDocument()
    expect(screen.getByText(/ws ws-short/)).toBeInTheDocument()
    expect(screen.getAllByText(/api$/).length).toBeGreaterThan(0)
    expect(screen.getByText(/mcp · GET/)).toBeInTheDocument()
    expect(screen.getByText(/goal:short-res/)).toBeInTheDocument()

    fireEvent.click(screen.getByText('ideas.createIdea'))
    expect(screen.getByText('event: evt-a')).toBeInTheDocument()
    expect(screen.getByText('account: user-a')).toBeInTheDocument()
    expect(screen.getByText('actor user: actor-identifier-long')).toBeInTheDocument()
    expect(screen.getByText('on behalf: other-identifier-long')).toBeInTheDocument()
    expect(screen.getByText('workspace: workspace-identifier-long')).toBeInTheDocument()
    expect(screen.getByText('resource: note:resource-identifier-long')).toBeInTheDocument()
    expect(screen.getByText('request: POST /api/v1/ideas')).toBeInTheDocument()
    expect(screen.getByText('ip: 1.2.3.4')).toBeInTheDocument()
    expect(screen.getByText('user agent: Agent/1.0')).toBeInTheDocument()
    expect(screen.getByText('metadata: {"ok":true}')).toBeInTheDocument()
    expect(view.container.querySelector('[data-icon="chevron-down"]')!.className).toContain(
      'rotate-180',
    )

    fireEvent.click(screen.getByText('ideas.deleteIdea'))
    expect(screen.queryByText('event: evt-a')).not.toBeInTheDocument()
    expect(screen.getByText('event: evt-b')).toBeInTheDocument()
    expect(screen.getByText('account: —')).toBeInTheDocument()
    expect(screen.getByText('actor user: —')).toBeInTheDocument()
    expect(screen.getByText('on behalf: —')).toBeInTheDocument()
    expect(screen.getByText('workspace: —')).toBeInTheDocument()
    expect(screen.getByText('resource: —')).toBeInTheDocument()
    expect(screen.getByText(/request: —/)).toBeInTheDocument()
    expect(screen.getByText('ip: —')).toBeInTheDocument()
    expect(screen.getByText('user agent: —')).toBeInTheDocument()
    expect(screen.queryByText(/metadata:/)).not.toBeInTheDocument()

    fireEvent.click(screen.getByText('vault.read'))
    expect(screen.getByText('event: evt-c')).toBeInTheDocument()
    expect(screen.getByText('resource: vault')).toBeInTheDocument()
    expect(screen.getByText('request: — /vault')).toBeInTheDocument()
    expect(screen.getByText('metadata: meta')).toBeInTheDocument()

    fireEvent.click(screen.getByText('goals.updateGoal'))
    expect(screen.getByText('event: evt-d')).toBeInTheDocument()
    expect(screen.getByText('resource: goal:short-res')).toBeInTheDocument()
    expect(screen.getByText('request: GET /mcp')).toBeInTheDocument()
    expect(screen.getByText('on behalf: longer-than-fourteen')).toBeInTheDocument()

    fireEvent.click(screen.getByText('goals.updateGoal'))
    expect(screen.queryByText('event: evt-d')).not.toBeInTheDocument()
    view.unmount()
  })

  it('paginates with cursor branches, loading indicators, and load-more errors', async () => {
    const pageOne = entry({ id: 'evt-1', action: 'page.one', status: 'success' })
    const pageTwo = entry({ id: 'evt-2', action: 'page.two', status: 'ok' })
    const pageThree = entry({ id: 'evt-3', action: 'page.three', status: 'denied' })
    const pendingMore = deferred<{
      entries: AdminAuditEntry[]
      nextCursor: string | null
      nextCursorId: string | null
      hasMore: boolean
    }>()
    mocks.getAdminAuditLogs
      .mockResolvedValueOnce({
        entries: [pageOne],
        nextCursor: 'cursor-1',
        nextCursorId: 'cursor-id-1',
        hasMore: true,
      })
      .mockReturnValueOnce(pendingMore.promise)

    render(<AuditLogPanel mode="admin" />)
    await flush()
    expect(screen.getByText(/Showing 1 event · more available$/)).toBeInTheDocument()
    const loadMore = screen.getByRole('button', { name: 'Load more' })
    expect(loadMore).toBeEnabled()
    expect(loadMore.querySelector('[data-icon="loader"]')).toBeNull()

    fireEvent.click(loadMore)
    expect(mocks.getAdminAuditLogs).toHaveBeenLastCalledWith({
      data: {
        ...emptyFilters,
        limit: 100,
        before: 'cursor-1',
        beforeId: 'cursor-id-1',
      },
    })
    expect(screen.getByRole('button', { name: 'Load more' })).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Load more' }).querySelector('[data-icon="loader"]'),
    ).toBeTruthy()

    await act(async () => {
      pendingMore.resolve({
        entries: [pageTwo],
        nextCursor: 'cursor-2',
        nextCursorId: 'cursor-id-2',
        hasMore: true,
      })
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByText(/Showing 2 events · more available$/)).toBeInTheDocument()
    expect(screen.getByText('page.two')).toBeInTheDocument()

    mocks.getAdminAuditLogs.mockResolvedValueOnce({
      entries: [pageThree],
      nextCursor: null,
      nextCursorId: null,
      hasMore: false,
    })
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
    await flush()
    expect(mocks.getAdminAuditLogs).toHaveBeenLastCalledWith({
      data: {
        ...emptyFilters,
        limit: 100,
        before: 'cursor-2',
        beforeId: 'cursor-id-2',
      },
    })
    expect(screen.getByText(/Showing 3 events$/)).toBeInTheDocument()
    expect(screen.getByText('page.three')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument()

    mocks.getAdminAuditLogs.mockResolvedValueOnce({
      entries: [entry({ id: 'evt-4', action: 'page.four' })],
      nextCursor: 'missing-cursor-id',
      nextCursorId: null,
      hasMore: true,
    })
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    await flush()
    expect(screen.getByText('page.four')).toBeInTheDocument()
    const callsBefore = mocks.getAdminAuditLogs.mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
    expect(mocks.getAdminAuditLogs.mock.calls.length).toBe(callsBefore)

    mocks.getAdminAuditLogs.mockResolvedValueOnce({
      entries: [entry({ id: 'evt-5', action: 'page.five' })],
      nextCursor: null,
      nextCursorId: 'orphan-cursor-id',
      hasMore: true,
    })
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    await flush()
    expect(screen.getByText('page.five')).toBeInTheDocument()
    const callsBeforeSecond = mocks.getAdminAuditLogs.mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
    expect(mocks.getAdminAuditLogs.mock.calls.length).toBe(callsBeforeSecond)
  })

  it('surfaces first-page and load-more errors with retries and error clearing', async () => {
    mocks.getMyAuditLogs.mockRejectedValueOnce(new Error('Boom'))
    const view = render(<AuditLogPanel mode="account" />)
    await flush()
    expect(screen.getByText('Boom')).toBeInTheDocument()
    expect(screen.getByText('No audit events match these filters.')).toBeInTheDocument()

    mocks.getMyAuditLogs.mockRejectedValueOnce('offline')
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    await flush()
    expect(screen.getByText('Could not load audit events.')).toBeInTheDocument()

    const pendingRefresh = deferred<typeof emptyResult>()
    mocks.getMyAuditLogs.mockReturnValueOnce(pendingRefresh.promise)
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    expect(screen.queryByText('Could not load audit events.')).not.toBeInTheDocument()
    await act(async () => {
      pendingRefresh.resolve({
        entries: [entry({ id: 'evt-1', action: 'retry.ok' })],
        nextCursor: 'cursor-1',
        nextCursorId: 'cursor-id-1',
        hasMore: true,
      })
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByText('retry.ok')).toBeInTheDocument()

    mocks.getMyAuditLogs.mockRejectedValueOnce(new Error('More failed'))
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
    await flush()
    expect(screen.getByText('More failed')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Load more' })).toBeEnabled()

    mocks.getMyAuditLogs.mockRejectedValueOnce('more offline')
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
    await flush()
    expect(screen.getByText('Could not load more audit events.')).toBeInTheDocument()

    mocks.getMyAuditLogs.mockResolvedValueOnce({
      entries: [entry({ id: 'evt-2', action: 'retry.more' })],
      nextCursor: null,
      nextCursorId: null,
      hasMore: false,
    })
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
    await flush()
    expect(screen.queryByText('Could not load more audit events.')).not.toBeInTheDocument()
    expect(screen.getByText('retry.more')).toBeInTheDocument()
    view.unmount()
  })
})
