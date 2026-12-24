// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'

const mocks = vi.hoisted(() => ({
  apiClose: vi.fn(),
  liveSession: null as any,
  overflowProps: null as any,
  metadataProps: null as any,
  frameProps: null as any,
  toolCallProps: null as any,
  readCacheSync: vi.fn(),
  readCacheEntry: vi.fn(),
  writeCache: vi.fn(),
  getLocalAgentSession: vi.fn(),
  listLocalAgentMessages: vi.fn(),
  listLocalAgentCheckpoints: vi.fn(),
  saveLocalAgentSession: vi.fn(),
  saveLocalAgentMessage: vi.fn(),
  saveLocalAgentCheckpoint: vi.fn(),
  deleteLocalAgentSession: vi.fn(),
  buildPendingAgentUpdate: vi.fn(),
  buildPendingAgentDelete: vi.fn(),
  buildLocalAgentMessage: vi.fn(),
  buildLocalAgentCheckpoint: vi.fn(),
  cancelPending: vi.fn(),
  enqueuePending: vi.fn(),
  nudgeSync: vi.fn(),
  getAgentSession: vi.fn(),
  listAgentMessages: vi.fn(),
  getAgentSessionHandoff: vi.fn(),
  runAgentTurn: vi.fn(),
  formatRelativeTime: vi.fn((value: string | null) => `rel:${value}`),
  writeText: vi.fn(),
  setTimeoutCallbacks: [] as Array<() => void>,
  scrollIntoView: vi.fn(),
  messageSeq: 0,
  checkpointSeq: 0,
}))

vi.mock('../context-menu/ObjectOverflowButton', () => ({
  ObjectOverflowButton: (props: any) => {
    mocks.overflowProps = props
    return (
      <button
        type="button"
        data-testid="overflow-button"
        onClick={() => void props.onDelete()}
      >
        overflow
      </button>
    )
  },
}))

vi.mock('../markdown/MarkdownContent', () => ({
  MarkdownContent: ({ content, className }: { content: string; className?: string }) => (
    <div data-testid="markdown-content" data-class={className}>
      {content}
    </div>
  ),
}))

vi.mock('../markdown/MarkdownEditor', () => ({
  MarkdownEditor: (props: {
    value: string
    onChange: (value: string) => void
    onKeyDown?: (event: React.KeyboardEvent) => void
    placeholder?: string
    minHeight?: number
    className?: string
  }) => (
    <textarea
      aria-label={props.placeholder}
      placeholder={props.placeholder}
      value={props.value}
      onChange={(event) => props.onChange(event.target.value)}
      onKeyDown={props.onKeyDown}
    />
  ),
}))

vi.mock('../sidebar/SidebarChrome', () => ({
  SidebarFrame: (props: any) => {
    mocks.frameProps = props
    return (
      <div data-testid="sidebar-frame" data-title={props.title}>
        <button type="button" data-testid="frame-close" onClick={props.onClose}>
          close
        </button>
        <div data-testid="frame-title">{props.title}</div>
        <div data-testid="frame-title-accessory">{props.titleAccessory}</div>
        <div data-testid="frame-subtitle">{props.subtitle}</div>
        <div data-testid="frame-header-actions">{props.headerActions}</div>
        <div data-testid="frame-body">{props.children}</div>
        <div data-testid="frame-footer">{props.footer}</div>
      </div>
    )
  },
  SidebarDoneButton: (props: {
    onClick: () => void
    disabled?: boolean
    busy?: boolean
    label: string
    accent?: string
    icon?: boolean
  }) => (
    <button
      type="button"
      data-testid={`done-${props.label}`}
      data-disabled={String(Boolean(props.disabled))}
      data-busy={String(Boolean(props.busy))}
      onClick={props.onClick}
    >
      {props.label}
    </button>
  ),
  SidebarGhostButton: ({ children, onClick }: any) => (
    <button type="button" onClick={onClick}>
      {children}
    </button>
  ),
  SidebarLabel: ({ children }: any) => <span>{children}</span>,
  SidebarCard: ({ children, className }: any) => (
    <div data-testid="sidebar-card" className={className}>
      {children}
    </div>
  ),
  SIDEBAR_INPUT: 'sidebar-input',
}))

vi.mock('../common/SyncStatusDot', () => ({
  SyncStatusDot: ({ kind, id }: { kind: string; id: string }) => (
    <span data-testid="sync-dot">
      {kind}:{id}
    </span>
  ),
}))

vi.mock('../common/ObjectMetadataCard', () => ({
  ObjectMetadataCard: (props: any) => {
    mocks.metadataProps = props
    return <div data-testid="metadata-card" />
  },
}))

vi.mock('./ToolCallCard', () => ({
  ToolCallList: (props: any) => {
    mocks.toolCallProps = props
    return <div data-testid="tool-calls">{props.calls.length}</div>
  },
}))

vi.mock('../../lib/format', () => ({
  formatRelativeTime: mocks.formatRelativeTime,
}))

vi.mock('../../lib/offline/agent-store', () => ({
  buildLocalAgentMessage: mocks.buildLocalAgentMessage,
  buildLocalAgentCheckpoint: mocks.buildLocalAgentCheckpoint,
  buildPendingAgentUpdate: mocks.buildPendingAgentUpdate,
  buildPendingAgentDelete: mocks.buildPendingAgentDelete,
  deleteLocalAgentSession: mocks.deleteLocalAgentSession,
  getLocalAgentSession: mocks.getLocalAgentSession,
  listLocalAgentCheckpoints: mocks.listLocalAgentCheckpoints,
  listLocalAgentMessages: mocks.listLocalAgentMessages,
  saveLocalAgentCheckpoint: mocks.saveLocalAgentCheckpoint,
  saveLocalAgentMessage: mocks.saveLocalAgentMessage,
  saveLocalAgentSession: mocks.saveLocalAgentSession,
}))

vi.mock('../../lib/local-first/queue', () => ({
  cancelPending: mocks.cancelPending,
  enqueuePending: mocks.enqueuePending,
}))

vi.mock('../../lib/local-first/sync', () => ({
  nudgeSync: mocks.nudgeSync,
}))

vi.mock('../../lib/offline/store', () => ({
  readCacheSync: mocks.readCacheSync,
  readCacheEntry: mocks.readCacheEntry,
  writeCache: mocks.writeCache,
}))

vi.mock('../../lib/local-first/freshness', () => ({
  LOCAL_FIRST_TTL_MS: 60_000,
}))

vi.mock('../../lib/local-first/hooks', () => ({
  useLiveObjectRow: () => mocks.liveSession,
}))

vi.mock('../../server/agents', () => ({
  getAgentSession: mocks.getAgentSession,
  getAgentSessionHandoff: mocks.getAgentSessionHandoff,
  listAgentMessages: mocks.listAgentMessages,
  runAgentTurn: mocks.runAgentTurn,
}))

import { AgentDetailSidebar } from './AgentDetailSidebar'

const flush = async (times = 12) => {
  for (let i = 0; i < times; i += 1) {
    await act(async () => {
      await Promise.resolve()
    })
  }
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

const makeSession = (overrides: Record<string, any> = {}) => ({
  id: 's1',
  title: 'Session one',
  harness: 'kylrix',
  status: 'active',
  isPinned: false,
  isPublic: false,
  workspaceId: 'w1',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
  ...overrides,
})

const makeMessage = (overrides: Record<string, any> = {}) => ({
  id: 'm1',
  role: 'user',
  content: 'Message content',
  source: null,
  author: null,
  createdAt: '2026-01-03T00:00:00.000Z',
  ...overrides,
})

const makeHandoff = (overrides: Record<string, any> = {}) => ({
  markdown: '# Handoff',
  brief: {
    next: 'Next step brief',
    summary: 'Summary brief',
    blockers: ['Blocker one'],
    open: ['Open one'],
    checkpointCount: 2,
  },
  checkpoints: [
    {
      id: 'cp1',
      seq: 1,
      kind: 'progress',
      summary: 'First checkpoint',
      title: 'First title',
    },
    {
      id: 'cp2',
      seq: 2,
      kind: 'decision',
      summary: 'Second checkpoint',
      title: null,
    },
  ],
  ...overrides,
})

const resetDefaults = () => {
  mocks.liveSession = null
  mocks.overflowProps = null
  mocks.metadataProps = null
  mocks.frameProps = null
  mocks.toolCallProps = null
  mocks.setTimeoutCallbacks = []
  mocks.messageSeq = 0
  mocks.checkpointSeq = 0

  mocks.apiClose.mockReset()
  mocks.readCacheSync.mockReset().mockReturnValue(null)
  mocks.readCacheEntry.mockReset().mockResolvedValue(null)
  mocks.writeCache.mockReset().mockResolvedValue(undefined)
  mocks.getLocalAgentSession.mockReset().mockResolvedValue(null)
  mocks.listLocalAgentMessages.mockReset().mockResolvedValue([])
  mocks.listLocalAgentCheckpoints.mockReset().mockResolvedValue([])
  mocks.saveLocalAgentSession.mockReset().mockResolvedValue(undefined)
  mocks.saveLocalAgentMessage.mockReset().mockResolvedValue(undefined)
  mocks.saveLocalAgentCheckpoint.mockReset().mockResolvedValue(undefined)
  mocks.deleteLocalAgentSession.mockReset().mockResolvedValue(undefined)
  mocks.buildPendingAgentUpdate.mockReset().mockImplementation((session: any, patch: any) => ({
    ...session,
    ...patch,
    updatedAt: '2026-02-01T00:00:00.000Z',
    localOnly: true,
    pendingAction: session.pendingAction === 'create' ? 'create' : 'update',
  }))
  mocks.buildPendingAgentDelete.mockReset().mockImplementation((session: any) => ({
    ...session,
    updatedAt: '2026-02-02T00:00:00.000Z',
    localOnly: true,
    pendingDelete: true,
  }))
  mocks.buildLocalAgentMessage.mockReset().mockImplementation((sessionId: string, content: string) => {
    mocks.messageSeq += 1
    return {
      id: `mq-${mocks.messageSeq}`,
      sessionId,
      role: 'user',
      content,
      source: 'kylrix-web-offline',
      author: null,
      createdAt: '2026-01-05T00:00:00.000Z',
      localOnly: true,
      pendingSend: true,
    }
  })
  mocks.buildLocalAgentCheckpoint.mockReset().mockImplementation((sessionId: string, input: any) => {
    mocks.checkpointSeq += 1
    return {
      id: `cpq-${mocks.checkpointSeq}`,
      sessionId,
      summary: input.summary,
      next: input.next,
      kind: input.kind,
      createdAt: '2026-01-06T00:00:00.000Z',
      localOnly: true,
    }
  })
  mocks.cancelPending.mockReset().mockResolvedValue(undefined)
  mocks.enqueuePending.mockReset().mockResolvedValue(undefined)
  mocks.nudgeSync.mockReset()
  mocks.getAgentSession.mockReset().mockResolvedValue(null)
  mocks.listAgentMessages.mockReset().mockResolvedValue([])
  mocks.getAgentSessionHandoff.mockReset().mockResolvedValue(null)
  mocks.runAgentTurn.mockReset().mockResolvedValue(undefined)
  mocks.formatRelativeTime.mockReset().mockImplementation((value: string | null) => `rel:${value}`)
  mocks.writeText.mockReset().mockResolvedValue(undefined)
  mocks.scrollIntoView.mockReset()

  vi.stubGlobal('navigator', {
    onLine: true,
    clipboard: { writeText: mocks.writeText },
  })
  Element.prototype.scrollIntoView = mocks.scrollIntoView as any
}

beforeEach(() => {
  vi.clearAllMocks()
  resetDefaults()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const renderSidebar = (id = 's1') => {
  const api = { close: () => mocks.apiClose() } as unknown as SidebarLayerApi
  const view = render(<AgentDetailSidebar api={api} id={id} />)
  return { api, view }
}

const renderWithSession = (overrides: Record<string, any> = {}, name = 'agent:session:s1') => {
  const session = makeSession(overrides)
  mocks.readCacheSync.mockImplementation((cacheName: string) => {
    if (cacheName === name) return { items: [session], savedAt: '2000-01-01T00:00:00.000Z' }
    return null
  })
  mocks.readCacheEntry.mockImplementation(async (cacheName: string) => {
    if (cacheName === name) return { items: [session], savedAt: '2000-01-01T00:00:00.000Z' }
    return null
  })
  return renderSidebar()
}

describe('AgentDetailSidebar loading and hydration', () => {
  it('hydrates initial detail cache values and cancels pending local loads on unmount', async () => {
    const session = makeSession({ title: 'Cached detail' })
    const message = makeMessage({ id: 'cached-msg', content: 'Cached message' })
    const handoff = makeHandoff()
    mocks.readCacheSync.mockImplementation((cacheName: string) => {
      if (cacheName === 'agent:session:s1') return { items: [{ id: 'other' }, session] }
      if (cacheName === 'agent:messages:s1') return { items: [message] }
      if (cacheName === 'agent:handoff:s1') return { items: [handoff] }
      return null
    })
    const pendingLocal = deferred<any>()
    mocks.getLocalAgentSession.mockReturnValue(pendingLocal.promise)

    const { view } = renderSidebar()
    expect(screen.getByTestId('frame-title')).toHaveTextContent('Cached detail')
    expect(screen.getByTestId('sync-dot')).toHaveTextContent('agent:s1')
    expect(screen.getByText('Cached message')).toBeInTheDocument()
    expect(screen.getByTestId('metadata-card')).toBeInTheDocument()
    expect(screen.getByText('2 checkpoints')).toBeInTheDocument()
    expect(mocks.overflowProps.title).toBe('Cached detail')
    expect(mocks.overflowProps.workspaceId).toBe('w1')
    view.unmount()
    pendingLocal.resolve(null)
    await flush()
  })

  it('hydrates fallback session list cache and empty handoff cache', async () => {
    const session = makeSession({ title: 'Cached list' })
    mocks.readCacheSync.mockImplementation((cacheName: string) => {
      if (cacheName === 'agent-sessions') return { items: [{ id: 'other' }, session] }
      if (cacheName === 'agent:handoff:s1') return { items: [] }
      return null
    })
    const pendingLocal = deferred<any>()
    mocks.getLocalAgentSession.mockReturnValue(pendingLocal.promise)
    const { view } = renderSidebar()
    expect(screen.getByTestId('frame-title')).toHaveTextContent('Cached list')
    view.unmount()
    pendingLocal.resolve(null)
    await flush()
  })

  it('shows loading and not-found states while local data resolves', async () => {
    const local = deferred<any>()
    mocks.getLocalAgentSession.mockReturnValue(local.promise)
    const { view } = renderSidebar()
    expect(screen.getByText('Loading session...')).toBeInTheDocument()
    expect(screen.getByTestId('frame-subtitle')).toHaveTextContent('Loading...')
    local.resolve(null)
    await flush()
    expect(screen.getByText('This session could not be found.')).toBeInTheDocument()
    expect(screen.getByTestId('frame-subtitle')).toHaveTextContent('Not found')
    expect(screen.getByTestId('frame-title')).toHaveTextContent('Agent session')
    expect(screen.queryByTestId('metadata-card')).not.toBeInTheDocument()
    view.unmount()
  })

  it('hydrates a local session with pending messages and checkpoints', async () => {
    const localSession = makeSession({
      title: 'Local title',
      localOnly: true,
      pendingAction: 'update',
      status: null,
      harness: null,
      workspaceId: null,
    })
    mocks.getLocalAgentSession.mockResolvedValue(localSession)
    mocks.listLocalAgentMessages.mockResolvedValue([
      makeMessage({ id: 'local-msg', content: 'Local message', source: 'local-source' }),
    ])
    mocks.listLocalAgentCheckpoints.mockResolvedValue([
      {
        id: 'local-cp',
        sessionId: 's1',
        summary: 'Local checkpoint',
        kind: 'blocker',
        createdAt: '2026-01-04T00:00:00.000Z',
        localOnly: true,
      },
    ])
    const remoteMessage = makeMessage({ id: 'remote-msg', content: 'Remote message' })
    mocks.listAgentMessages.mockResolvedValue([remoteMessage])
    const remoteHandoff = makeHandoff({ markdown: '# Remote handoff' })
    mocks.getAgentSessionHandoff.mockResolvedValue(remoteHandoff)

    const { view } = renderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Local title')).toBeInTheDocument()
    expect(screen.getByText('active')).toBeInTheDocument()
    expect(screen.getByText('kylrix')).toBeInTheDocument()
    expect(screen.getByText('Remote message')).toBeInTheDocument()
    expect(screen.getByText('3 checkpoints')).toBeInTheDocument()
    expect(mocks.getAgentSession).not.toHaveBeenCalled()
    expect(mocks.overflowProps.workspaceId).toBeNull()
    expect(screen.getByTestId('metadata-card')).toBeInTheDocument()
    view.unmount()
  })

  it('handles local pending deletion and skips cache entries', async () => {
    mocks.getLocalAgentSession.mockResolvedValue({ ...makeSession(), pendingDelete: true })
    const { view } = renderSidebar()
    await flush()
    expect(screen.getByText('This session could not be found.')).toBeInTheDocument()
    expect(mocks.readCacheEntry).not.toHaveBeenCalled()
    expect(mocks.getAgentSession).not.toHaveBeenCalled()
    view.unmount()
  })
})

describe('AgentDetailSidebar cache refresh and remote merge', () => {
  it('handles failed local and cache reads, uses list cache fallback, and tolerates remote failures', async () => {
    const cached = makeSession({ title: 'Cached list fallback' })
    mocks.getLocalAgentSession.mockRejectedValue(new Error('local fail'))
    mocks.listLocalAgentMessages.mockRejectedValue(new Error('messages fail'))
    mocks.listLocalAgentCheckpoints.mockRejectedValue(new Error('checkpoints fail'))
    mocks.readCacheEntry.mockRejectedValue(new Error('cache fail'))
    mocks.readCacheSync.mockImplementation((cacheName: string) =>
      cacheName === 'agent-sessions' ? { items: [{ id: 'other' }, cached] } : null,
    )
    mocks.getAgentSession.mockRejectedValue(new Error('session fail'))
    mocks.listAgentMessages.mockRejectedValue(new Error('remote messages fail'))
    mocks.getAgentSessionHandoff.mockRejectedValue(new Error('remote handoff fail'))
    const { view } = renderSidebar()
    await flush()
    expect(screen.getByTestId('frame-title')).toHaveTextContent('Cached list fallback')
    expect(screen.queryByText('Loading session...')).not.toBeInTheDocument()
    expect(mocks.writeCache).not.toHaveBeenCalled()
    view.unmount()
  })

  it('returns early for fresh cached data without fetching remote data', async () => {
    const session = makeSession({ title: 'Fresh cached' })
    const message = makeMessage({ id: 'fresh-msg', content: 'Fresh message' })
    const handoff = makeHandoff()
    const freshSavedAt = new Date().toISOString()
    mocks.readCacheEntry.mockImplementation(async (cacheName: string) => {
      if (cacheName === 'agent:session:s1') return { items: [session], savedAt: freshSavedAt }
      if (cacheName === 'agent:messages:s1') return { items: [message], savedAt: freshSavedAt }
      if (cacheName === 'agent:handoff:s1') return { items: [handoff], savedAt: freshSavedAt }
      return null
    })
    const { view } = renderSidebar()
    await flush()
    expect(screen.getByTestId('frame-title')).toHaveTextContent('Fresh cached')
    expect(screen.getByText('Fresh message')).toBeInTheDocument()
    expect(screen.getByText('2 checkpoints')).toBeInTheDocument()
    expect(mocks.getAgentSession).not.toHaveBeenCalled()
    expect(mocks.listAgentMessages).not.toHaveBeenCalled()
    expect(mocks.getAgentSessionHandoff).not.toHaveBeenCalled()
    view.unmount()
  })

  it('treats invalid saved timestamps as stale and renders not found when no cache or remote session exists', async () => {
    mocks.readCacheEntry.mockImplementation(async (cacheName: string) =>
      cacheName === 'agent:session:s1'
        ? { items: [{ id: 'other' }], savedAt: 'not-a-date' }
        : null,
    )
    mocks.listAgentMessages.mockResolvedValue(null)
    mocks.getAgentSessionHandoff.mockResolvedValue(undefined)
    const { view } = renderSidebar()
    await flush()
    expect(mocks.getAgentSession).toHaveBeenCalledWith({ data: { id: 's1' } })
    expect(screen.getByText('This session could not be found.')).toBeInTheDocument()
    expect(mocks.writeCache).not.toHaveBeenCalled()
    view.unmount()
  })

  it('treats old saved timestamps as stale and keeps a cached session when remote is absent', async () => {
    const cached = makeSession({ title: 'Stale cached' })
    mocks.readCacheSync.mockImplementation((cacheName: string) =>
      cacheName === 'agent:session:s1' ? null : null,
    )
    mocks.readCacheEntry.mockImplementation(async (cacheName: string) => {
      if (cacheName === 'agent:session:s1') {
        return { items: [cached], savedAt: '2000-01-01T00:00:00.000Z' }
      }
      return null
    })
    mocks.getAgentSession.mockResolvedValue(null)
    mocks.listAgentMessages.mockResolvedValue(null)
    mocks.getAgentSessionHandoff.mockResolvedValue(undefined)
    const { view } = renderSidebar()
    await flush()
    expect(screen.getByTestId('frame-title')).toHaveTextContent('Stale cached')
    expect(screen.queryByText('This session could not be found.')).not.toBeInTheDocument()
    expect(mocks.getAgentSession).toHaveBeenCalled()
    expect(mocks.writeCache).not.toHaveBeenCalled()
    view.unmount()
  })

  it('cancels after cache entry reads resolve', async () => {
    const pending = deferred<any>()
    mocks.readCacheEntry.mockReturnValue(pending.promise)
    const { view } = renderSidebar()
    await flush()
    view.unmount()
    pending.resolve(null)
    await flush()
  })

  it('applies newer remote sessions over local rows and writes refreshed data to cache', async () => {
    const local = makeSession({
      title: 'Local older',
      updatedAt: '2026-01-01T00:00:00.000Z',
      localOnly: false,
    })
    mocks.getLocalAgentSession.mockResolvedValue(local)
    mocks.readCacheEntry.mockImplementation(async (cacheName: string) => {
      if (cacheName === 'agent:session:s1') {
        return { items: [local], savedAt: '2000-01-01T00:00:00.000Z' }
      }
      return null
    })
    const remote = makeSession({ title: 'Remote newer', updatedAt: '2026-04-01T00:00:00.000Z' })
    const remoteMessages = [makeMessage({ id: 'remote-1', content: 'Remote refreshed' })]
    const remoteHandoff = makeHandoff({ markdown: '# Fresh handoff' })
    mocks.getAgentSession.mockResolvedValue(remote)
    mocks.listAgentMessages.mockResolvedValue(remoteMessages)
    mocks.getAgentSessionHandoff.mockResolvedValue(remoteHandoff)
    mocks.writeCache.mockRejectedValue(new Error('cache write failed'))
    const { view } = renderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Remote newer')).toBeInTheDocument()
    expect(screen.getByText('Remote refreshed')).toBeInTheDocument()
    expect(screen.getByText('2 checkpoints')).toBeInTheDocument()
    expect(mocks.writeCache).toHaveBeenCalledWith('agent:session:s1', [remote])
    expect(mocks.writeCache).toHaveBeenCalledWith('agent:messages:s1', remoteMessages)
    expect(mocks.writeCache).toHaveBeenCalledWith('agent:handoff:s1', [remoteHandoff])
    view.unmount()
  })

  it('skips remote session overwrite for older or null timestamps and pending local updates', async () => {
    const local = makeSession({
      title: 'Local null timestamp',
      updatedAt: null,
      localOnly: false,
    })
    mocks.getLocalAgentSession.mockResolvedValue(local)
    const remote = makeSession({ title: 'Remote null timestamp', updatedAt: null })
    mocks.getAgentSession.mockResolvedValue(remote)
    mocks.listAgentMessages.mockResolvedValue(null)
    mocks.getAgentSessionHandoff.mockResolvedValue(null)
    const { view } = renderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Local null timestamp')).toBeInTheDocument()
    expect(mocks.writeCache).toHaveBeenCalledWith('agent:handoff:s1', [])
    expect(mocks.writeCache).not.toHaveBeenCalledWith('agent:session:s1', expect.anything())
    expect(mocks.writeCache).not.toHaveBeenCalledWith('agent:messages:s1', expect.anything())
    view.unmount()

    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockResolvedValue(null)
    mocks.getLocalAgentSession.mockResolvedValue(
      makeSession({
        title: 'Pending local',
        updatedAt: '2026-01-01T00:00:00.000Z',
        pendingAction: 'update',
        localOnly: false,
      }),
    )
    mocks.getAgentSession.mockResolvedValue(
      makeSession({ title: 'Ignored remote', updatedAt: '2026-09-01T00:00:00.000Z' }),
    )
    const { view: updateView } = renderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Pending local')).toBeInTheDocument()
    updateView.unmount()
  })

  it('applies remote session when no local session exists and writes cache failures safely', async () => {
    const remote = makeSession({ title: 'Remote only' })
    mocks.getAgentSession.mockResolvedValue(remote)
    mocks.listAgentMessages.mockResolvedValue([makeMessage({ id: 'rmsg', content: 'Remote only msg' })])
    mocks.getAgentSessionHandoff.mockResolvedValue(null)
    mocks.writeCache.mockRejectedValue(new Error('write fail'))
    const { view } = renderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Remote only')).toBeInTheDocument()
    expect(screen.getByText('Remote only msg')).toBeInTheDocument()
    expect(mocks.writeCache).toHaveBeenCalledWith('agent:session:s1', [remote])
    view.unmount()
  })

  it('catches synchronous remote fetch errors and continues rendering', async () => {
    mocks.getAgentSession.mockImplementation(() => {
      throw new Error('sync throw')
    })
    const { view } = renderSidebar()
    await flush()
    expect(screen.getByText('This session could not be found.')).toBeInTheDocument()
    view.unmount()
  })
})

describe('AgentDetailSidebar sync events and live updates', () => {
  it('refreshes data from local sync events, handles failures, and ignores stale events', async () => {
    const { view } = renderWithSession({ title: 'Event session' })
    await flush()
    mocks.listLocalAgentMessages.mockClear()
    mocks.getAgentSessionHandoff.mockClear()
    mocks.listAgentMessages.mockClear()
    mocks.listLocalAgentCheckpoints.mockClear()

    act(() => {
      window.dispatchEvent(
        new CustomEvent('kylrix-local-synced', { detail: { kind: 'idea', id: 's1' } }),
      )
      window.dispatchEvent(
        new CustomEvent('kylrix-local-synced', { detail: { kind: 'agent', id: 'other' } }),
      )
    })
    await flush()
    expect(mocks.listAgentMessages).not.toHaveBeenCalled()

    mocks.listLocalAgentMessages.mockResolvedValue([
      makeMessage({ id: 'event-local', content: 'Event local message', pendingSend: true }),
    ])
    mocks.listLocalAgentCheckpoints.mockResolvedValue([
      {
        id: 'event-cp',
        sessionId: 's1',
        summary: 'Event checkpoint',
        kind: 'progress',
        createdAt: '2026-01-06T00:00:00.000Z',
        localOnly: true,
      },
    ])
    mocks.listAgentMessages.mockResolvedValue([
      makeMessage({ id: 'event-remote', content: 'Event remote message' }),
    ])
    mocks.getAgentSessionHandoff.mockResolvedValue(makeHandoff({ markdown: '# Event handoff' }))
    act(() => {
      window.dispatchEvent(
        new CustomEvent('kylrix-local-synced', { detail: { kind: 'agent', id: 's1' } }),
      )
    })
    await flush()
    expect(screen.getByText('Event local message')).toBeInTheDocument()
    expect(screen.getByText('Event remote message')).toBeInTheDocument()
    expect(screen.getByText('3 checkpoints')).toBeInTheDocument()

    mocks.listLocalAgentMessages.mockRejectedValue(new Error('local messages fail'))
    mocks.listLocalAgentCheckpoints.mockRejectedValue(new Error('local checkpoints fail'))
    mocks.listAgentMessages.mockRejectedValue(new Error('remote messages fail'))
    mocks.getAgentSessionHandoff.mockRejectedValue(new Error('remote handoff fail'))
    act(() => {
      window.dispatchEvent(
        new CustomEvent('kylrix-local-synced', { detail: { kind: 'agent', id: 's1' } }),
      )
    })
    await flush()
    expect(screen.queryByText('Event local message')).not.toBeInTheDocument()
    expect(screen.getByText('No messages yet')).toBeInTheDocument()
    expect(screen.getByText('0 checkpoints')).toBeInTheDocument()
    view.unmount()
  })

  it('ignores sync event updates that resolve after unmount', async () => {
    const { view } = renderWithSession({ title: 'Cancel event' })
    await flush()
    const pending = deferred<any[]>()
    mocks.listAgentMessages.mockReturnValue(pending.promise)
    act(() => {
      window.dispatchEvent(
        new CustomEvent('kylrix-local-synced', { detail: { kind: 'agent', id: 's1' } }),
      )
    })
    await flush()
    view.unmount()
    pending.resolve([])
    await flush()
  })

  it('applies live session updates only when newer and updates titles conditionally', async () => {
    const { view, api } = renderWithSession({
      title: 'Session one',
      updatedAt: '2026-01-02T00:00:00.000Z',
    })
    await flush()

    mocks.liveSession = makeSession({
      title: 'Older live',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    view.rerender(<AgentDetailSidebar api={api} id="s1" />)
    await flush()
    expect(screen.getByDisplayValue('Session one')).toBeInTheDocument()

    mocks.liveSession = makeSession({ title: 'Null live', updatedAt: null })
    view.rerender(<AgentDetailSidebar api={api} id="s1" />)
    await flush()
    expect(screen.getByDisplayValue('Session one')).toBeInTheDocument()

    mocks.liveSession = makeSession({
      title: 'Live title',
      updatedAt: '2026-03-01T00:00:00.000Z',
    })
    view.rerender(<AgentDetailSidebar api={api} id="s1" />)
    await flush()
    expect(screen.getByDisplayValue('Live title')).toBeInTheDocument()
    expect(screen.getByTestId('frame-title')).toHaveTextContent('Live title')

    mocks.liveSession = makeSession({
      title: 'Live title',
      updatedAt: '2026-04-01T00:00:00.000Z',
    })
    view.rerender(<AgentDetailSidebar api={api} id="s1" />)
    await flush()
    expect(screen.getByDisplayValue('Live title')).toBeInTheDocument()

    mocks.liveSession = makeSession({
      title: '',
      updatedAt: '2026-05-01T00:00:00.000Z',
    })
    view.rerender(<AgentDetailSidebar api={api} id="s1" />)
    await flush()
    expect(screen.getByDisplayValue('Live title')).toBeInTheDocument()
    view.unmount()
  })

  it('applies a live session when no session was previously loaded', async () => {
    const pendingLocal = deferred<any>()
    mocks.getLocalAgentSession.mockReturnValue(pendingLocal.promise)
    const { view, api } = renderSidebar()
    await flush()
    expect(screen.getByText('Loading session...')).toBeInTheDocument()
    mocks.liveSession = makeSession({
      title: 'Live only',
      updatedAt: '2026-06-01T00:00:00.000Z',
    })
    view.rerender(<AgentDetailSidebar api={api} id="s1" />)
    await flush()
    expect(screen.getByDisplayValue('Live only')).toBeInTheDocument()
    expect(screen.queryByText('Loading session...')).not.toBeInTheDocument()
    view.unmount()
    pendingLocal.resolve(null)
    await flush()
  })
})

describe('AgentDetailSidebar header actions and title editing', () => {
  it('edits titles, toggles pin and share, and guards concurrent actions while busy', async () => {
    const { view } = renderWithSession({ title: 'Original', workspaceId: 'w1' })
    await flush()
    mocks.buildPendingAgentUpdate.mockClear()
    mocks.saveLocalAgentSession.mockClear()
    mocks.enqueuePending.mockClear()
    mocks.nudgeSync.mockClear()

    const input = screen.getByPlaceholderText('Session name')
    fireEvent.change(input, { target: { value: '   ' } })
    fireEvent.blur(input)
    expect(mocks.buildPendingAgentUpdate).not.toHaveBeenCalled()

    fireEvent.change(input, { target: { value: 'Original' } })
    fireEvent.blur(input)
    expect(mocks.buildPendingAgentUpdate).not.toHaveBeenCalled()

    fireEvent.change(input, { target: { value: '  Updated title  ' } })
    input.focus()
    fireEvent.keyDown(input, { key: 'a' })
    fireEvent.keyDown(input, { key: 'Enter' })
    await flush()
    expect(mocks.buildPendingAgentUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Original' }),
      { title: 'Updated title' },
    )
    expect(mocks.saveLocalAgentSession).toHaveBeenCalled()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('agent', 's1', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    expect(screen.getByDisplayValue('Updated title')).toBeInTheDocument()

    const pin = screen.getByTitle('Pin session')
    fireEvent.click(pin)
    await flush()
    expect(screen.getByTitle('Unpin session')).toBeInTheDocument()
    fireEvent.click(screen.getByTitle('Unpin session'))
    await flush()
    expect(screen.getByTitle('Pin session')).toBeInTheDocument()

    fireEvent.click(screen.getByTitle('Share session'))
    await flush()
    expect(screen.getByTitle('Make private')).toBeInTheDocument()
    fireEvent.click(screen.getByTitle('Make private'))
    await flush()
    expect(screen.getByTitle('Share session')).toBeInTheDocument()

    const pendingSave = deferred<void>()
    mocks.saveLocalAgentSession.mockReturnValueOnce(pendingSave.promise)
    mocks.buildPendingAgentUpdate.mockClear()
    fireEvent.click(screen.getByTitle('Pin session'))
    await flush()
    expect(mocks.buildPendingAgentUpdate).toHaveBeenCalledTimes(1)
    expect(mocks.overflowProps.disabled).toBe(true)
    expect(screen.getByTitle('Pin session')).toBeDisabled()

    const busyInput = screen.getByPlaceholderText('Session name')
    fireEvent.change(busyInput, { target: { value: 'Busy title' } })
    fireEvent.blur(busyInput)
    fireEvent.click(screen.getByTestId('overflow-button'))
    await flush()
    expect(mocks.buildPendingAgentUpdate).toHaveBeenCalledTimes(1)
    expect(mocks.enqueuePending).toHaveBeenCalledTimes(5)
    expect(mocks.apiClose).not.toHaveBeenCalled()
    pendingSave.resolve()
    await flush()
    expect(mocks.overflowProps.disabled).toBe(false)
    view.unmount()
  })

  it('closes through the frame close callback', async () => {
    const { view } = renderWithSession()
    await flush()
    fireEvent.click(screen.getByTestId('frame-close'))
    expect(mocks.apiClose).toHaveBeenCalledTimes(1)
    view.unmount()
  })
})

describe('AgentDetailSidebar deletion', () => {
  it('deletes an unsynced local-only session and tolerates local delete failures', async () => {
    const localOnlySession = makeSession({
      title: '',
      localOnly: true,
      pendingAction: 'create',
    })
    mocks.readCacheSync.mockImplementation((cacheName: string) =>
      cacheName === 'agent:session:s1' ? { items: [localOnlySession] } : null,
    )
    mocks.readCacheEntry.mockImplementation(async (cacheName: string) =>
      cacheName === 'agent:session:s1'
        ? { items: [localOnlySession], savedAt: '2000-01-01T00:00:00.000Z' }
        : null,
    )
    mocks.deleteLocalAgentSession.mockRejectedValue(new Error('delete fail'))
    const { view } = renderSidebar()
    await flush()
    expect(screen.getByTestId('frame-title')).toHaveTextContent('Agent session')
    expect(mocks.overflowProps.title).toBe('Untitled')
    fireEvent.click(screen.getByTestId('overflow-button'))
    await flush()
    expect(mocks.deleteLocalAgentSession).toHaveBeenCalledWith('s1')
    expect(mocks.cancelPending).toHaveBeenCalledWith('agent', 's1')
    expect(mocks.buildPendingAgentDelete).not.toHaveBeenCalled()
    expect(mocks.apiClose).toHaveBeenCalledTimes(1)
    view.unmount()
  })

  it('queues a tombstone for a server-backed session', async () => {
    const { view } = renderWithSession({ title: 'Delete server', localOnly: false })
    await flush()
    fireEvent.click(screen.getByTestId('overflow-button'))
    await flush()
    expect(mocks.buildPendingAgentDelete).toHaveBeenCalled()
    expect(mocks.saveLocalAgentSession).toHaveBeenCalledWith(
      expect.objectContaining({ id: 's1', pendingDelete: true }),
    )
    expect(mocks.enqueuePending).toHaveBeenCalledWith('agent', 's1', 'delete')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    expect(mocks.apiClose).toHaveBeenCalledTimes(1)
    view.unmount()
  })

  it('queues a tombstone for a local-only session that was already synced', async () => {
    const { view } = renderWithSession({
      title: 'Local synced',
      localOnly: true,
      pendingAction: undefined,
    })
    await flush()
    fireEvent.click(screen.getByTestId('overflow-button'))
    await flush()
    expect(mocks.buildPendingAgentDelete).toHaveBeenCalled()
    expect(mocks.saveLocalAgentSession).toHaveBeenCalled()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('agent', 's1', 'delete')
    expect(mocks.apiClose).toHaveBeenCalledTimes(1)
    view.unmount()
  })
})

describe('AgentDetailSidebar messaging', () => {
  const messageEditor = () => screen.getByPlaceholderText('Send a message to this session...')

  it('sends online messages, refreshes remote messages and handoff, and clears the temp message', async () => {
    const { view } = renderWithSession({ title: 'Chat session', localOnly: false })
    await flush()
    mocks.runAgentTurn.mockClear()
    mocks.listAgentMessages.mockClear()
    mocks.getAgentSessionHandoff.mockClear()
    mocks.writeCache.mockClear()
    const remoteMessages = [makeMessage({ id: 'reply-1', content: 'Remote reply' })]
    const remoteHandoff = makeHandoff()
    mocks.listAgentMessages.mockResolvedValue(remoteMessages)
    mocks.getAgentSessionHandoff.mockResolvedValue(remoteHandoff)
    mocks.writeCache.mockRejectedValue(new Error('write fail'))

    fireEvent.change(messageEditor(), { target: { value: 'Hello online' } })
    fireEvent.click(screen.getByTestId('done-Send'))
    await flush()
    expect(mocks.buildLocalAgentMessage).toHaveBeenCalledWith('s1', 'Hello online')
    expect(mocks.runAgentTurn).toHaveBeenCalledWith({
      data: { sessionId: 's1', content: 'Hello online' },
    })
    expect(mocks.listAgentMessages).toHaveBeenCalledWith({ data: { sessionId: 's1' } })
    expect(mocks.getAgentSessionHandoff).toHaveBeenCalledWith({ data: { id: 's1' } })
    expect(screen.getByText('Remote reply')).toBeInTheDocument()
    expect(screen.queryByText('Hello online')).not.toBeInTheDocument()
    expect(messageEditor()).toHaveValue('')
    expect(mocks.writeCache).toHaveBeenCalledWith('agent:messages:s1', remoteMessages)
    expect(mocks.writeCache).toHaveBeenCalledWith('agent:handoff:s1', [remoteHandoff])
    view.unmount()
  })

  it('falls back to empty remote messages and null handoff when refresh requests fail', async () => {
    const { view } = renderWithSession({ title: 'Chat fallback', localOnly: false })
    await flush()
    mocks.listAgentMessages.mockReset().mockRejectedValue(new Error('list fail'))
    mocks.getAgentSessionHandoff.mockReset().mockRejectedValue(new Error('handoff fail'))
    mocks.writeCache.mockClear()

    fireEvent.change(messageEditor(), { target: { value: 'Refresh fail' } })
    fireEvent.click(screen.getByTestId('done-Send'))
    await flush()
    expect(screen.getByText('No messages yet')).toBeInTheDocument()
    expect(screen.getByText('0 checkpoints')).toBeInTheDocument()
    expect(mocks.writeCache).toHaveBeenCalledWith('agent:messages:s1', [])
    expect(mocks.writeCache).toHaveBeenCalledWith('agent:handoff:s1', [])
    view.unmount()
  })

  it('shows an error when an online turn fails while online', async () => {
    const { view } = renderWithSession({ title: 'Chat error', localOnly: false })
    await flush()
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.runAgentTurn.mockRejectedValue(new Error('turn failed'))

    fireEvent.change(messageEditor(), { target: { value: 'Fail online' } })
    fireEvent.click(screen.getByTestId('done-Send'))
    await flush()
    expect(consoleSpy).toHaveBeenCalledWith(
      '[agent-sidebar] run failed',
      expect.any(Error),
    )
    expect(
      screen.getByText('Sidekick could not finish that message. Try again.'),
    ).toBeInTheDocument()
    expect(screen.queryByText('Fail online')).not.toBeInTheDocument()
    expect(messageEditor()).toHaveValue('')
    view.unmount()
  })

  it('shows an error for a failed turn when navigator is unavailable', async () => {
    const { view } = renderWithSession({ title: 'Chat no navigator', localOnly: false })
    await flush()
    vi.stubGlobal('navigator', undefined)
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.runAgentTurn.mockRejectedValue(new Error('turn failed'))

    fireEvent.change(messageEditor(), { target: { value: 'No navigator fail' } })
    fireEvent.click(screen.getByTestId('done-Send'))
    await flush()
    expect(consoleSpy).toHaveBeenCalled()
    expect(
      screen.getByText('Sidekick could not finish that message. Try again.'),
    ).toBeInTheDocument()
    view.unmount()
  })

  it('queues the message locally when the network drops during a failed turn', async () => {
    const { view } = renderWithSession({ title: 'Chat offline drop', localOnly: false })
    await flush()
    mocks.buildLocalAgentMessage.mockClear()
    mocks.saveLocalAgentMessage.mockClear()
    mocks.nudgeSync.mockClear()
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.runAgentTurn.mockImplementation(async () => {
      ;(globalThis.navigator as any).onLine = false
      throw new Error('network lost')
    })

    fireEvent.change(messageEditor(), { target: { value: 'Drop offline' } })
    fireEvent.click(screen.getByTestId('done-Send'))
    await flush()
    expect(consoleSpy).not.toHaveBeenCalled()
    expect(mocks.buildLocalAgentMessage).toHaveBeenCalledTimes(2)
    expect(mocks.buildLocalAgentMessage).toHaveBeenLastCalledWith('s1', 'Drop offline')
    expect(mocks.saveLocalAgentMessage).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'mq-2', content: 'Drop offline', pendingSend: true }),
    )
    expect(mocks.nudgeSync).toHaveBeenCalled()
    expect(screen.queryByText('Sidekick could not finish that message. Try again.')).not.toBeInTheDocument()
    expect(screen.getByText('Drop offline')).toBeInTheDocument()
    view.unmount()
  })

  it('queues messages for pending local creates without calling the server', async () => {
    const { view } = renderWithSession({
      title: 'Pending create',
      localOnly: true,
      pendingAction: 'create',
    })
    await flush()
    mocks.runAgentTurn.mockClear()
    mocks.saveLocalAgentMessage.mockClear()
    mocks.nudgeSync.mockClear()

    fireEvent.change(messageEditor(), { target: { value: 'Create queue' } })
    fireEvent.keyDown(messageEditor(), { key: 'Enter' })
    await flush()
    expect(mocks.runAgentTurn).not.toHaveBeenCalled()
    expect(mocks.saveLocalAgentMessage).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'mq-1', content: 'Create queue' }),
    )
    expect(mocks.nudgeSync).toHaveBeenCalled()
    expect(screen.getByText('Create queue')).toBeInTheDocument()
    view.unmount()
  })

  it('queues messages directly when navigator is offline and tolerates missing shift branch', async () => {
    const { view } = renderWithSession({ title: 'Offline queue', localOnly: false })
    await flush()
    mocks.runAgentTurn.mockClear()
    mocks.saveLocalAgentMessage.mockClear()
    ;(globalThis.navigator as any).onLine = false

    fireEvent.change(messageEditor(), { target: { value: 'Offline body' } })
    fireEvent.keyDown(messageEditor(), { key: 'Enter', shiftKey: true })
    await flush()
    expect(mocks.runAgentTurn).not.toHaveBeenCalled()
    expect(mocks.saveLocalAgentMessage).not.toHaveBeenCalled()

    fireEvent.keyDown(messageEditor(), { key: 'a' })
    fireEvent.keyDown(messageEditor(), { key: 'Enter' })
    await flush()
    expect(mocks.runAgentTurn).not.toHaveBeenCalled()
    expect(mocks.saveLocalAgentMessage).toHaveBeenCalledWith(
      expect.objectContaining({ content: 'Offline body' }),
    )
    view.unmount()
  })

  it('ignores empty drafts and concurrent sends', async () => {
    const { view } = renderWithSession({ title: 'Send guards', localOnly: false })
    await flush()
    mocks.buildLocalAgentMessage.mockClear()
    mocks.runAgentTurn.mockClear()
    mocks.saveLocalAgentMessage.mockClear()

    fireEvent.click(screen.getByTestId('done-Send'))
    await flush()
    expect(mocks.buildLocalAgentMessage).not.toHaveBeenCalled()

    const pendingTurn = deferred<void>()
    mocks.runAgentTurn.mockReturnValueOnce(pendingTurn.promise)
    fireEvent.change(messageEditor(), { target: { value: 'First send' } })
    fireEvent.keyDown(messageEditor(), { key: 'Enter' })
    await flush()
    expect(screen.getByTestId('done-Send')).toHaveAttribute('data-busy', 'true')
    fireEvent.change(messageEditor(), { target: { value: 'Second send' } })
    fireEvent.click(screen.getByTestId('done-Send'))
    await flush()
    expect(mocks.runAgentTurn).toHaveBeenCalledTimes(1)
    expect(mocks.runAgentTurn).toHaveBeenCalledWith({
      data: { sessionId: 's1', content: 'First send' },
    })
    pendingTurn.resolve()
    await flush()
    expect(screen.getByTestId('done-Send')).toHaveAttribute('data-busy', 'false')
    expect(messageEditor()).toHaveValue('Second send')
    view.unmount()
  })
})

describe('AgentDetailSidebar handoff panel', () => {
  const openHandoff = () => {
    fireEvent.click(screen.getByText('Handoff').closest('button')!)
  }

  it('renders brief details, checkpoint rows, and copies handoff with toast reset and failure', async () => {
    const handoff = makeHandoff()
    mocks.getAgentSessionHandoff.mockResolvedValue(handoff)
    const timeoutSpy = vi.spyOn(window, 'setTimeout').mockImplementation(((handler: () => void) => {
      mocks.setTimeoutCallbacks.push(handler)
      return 1 as any
    }) as any)
    const { view } = renderWithSession({ title: 'Handoff session', localOnly: false })
    await flush()

    expect(screen.getByText('2 checkpoints')).toBeInTheDocument()
    expect(screen.queryByText('Start here')).not.toBeInTheDocument()
    openHandoff()
    expect(screen.getByText('Start here')).toBeInTheDocument()
    expect(screen.getByText('Next step brief')).toBeInTheDocument()
    expect(screen.getByText('Summary brief')).toBeInTheDocument()
    expect(screen.getByText('Blockers: Blocker one')).toBeInTheDocument()
    expect(screen.getByText('Open: Open one')).toBeInTheDocument()
    expect(screen.getByText('#1 · progress')).toBeInTheDocument()
    expect(screen.getByText('**First title:** First checkpoint')).toBeInTheDocument()
    expect(screen.getByText('#2 · decision')).toBeInTheDocument()
    expect(screen.getByText('Second checkpoint')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Copy handoff' }))
    await flush()
    expect(mocks.writeText).toHaveBeenCalledWith('# Handoff')
    expect(screen.getByText('Copied handoff')).toBeInTheDocument()
    expect(timeoutSpy).toHaveBeenCalledWith(expect.any(Function), 1500)
    act(() => {
      mocks.setTimeoutCallbacks[0]()
    })
    expect(screen.getByText('Copy handoff')).toBeInTheDocument()

    mocks.writeText.mockRejectedValueOnce(new Error('clipboard denied'))
    fireEvent.click(screen.getByRole('button', { name: 'Copy handoff' }))
    await flush()
    expect(screen.getByText('Copy handoff')).toBeInTheDocument()
    view.unmount()
  })

  it('returns early when copying without a handoff and renders empty handoff state', async () => {
    const { view } = renderWithSession({ title: 'No handoff', localOnly: false })
    await flush()
    openHandoff()
    expect(screen.getByText('0 checkpoints')).toBeInTheDocument()
    expect(screen.queryByText('Start here')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Copy handoff' }))
    await flush()
    expect(mocks.writeText).not.toHaveBeenCalled()
    view.unmount()
  })

  it('handles partial brief blockers, missing next and summary, and singular checkpoint counts', async () => {
    mocks.getAgentSessionHandoff.mockResolvedValue(
      makeHandoff({
        brief: {
          blockers: ['Blocker only'],
          open: [],
          checkpointCount: 1,
        },
        checkpoints: [],
      }),
    )
    const { view } = renderWithSession({ title: 'Blocker only', localOnly: false })
    await flush()
    openHandoff()
    expect(screen.getByText('1 checkpoint')).toBeInTheDocument()
    expect(screen.queryByText('Start here')).not.toBeInTheDocument()
    expect(screen.queryByText('Summary brief')).not.toBeInTheDocument()
    expect(screen.getByText('Blockers: Blocker only')).toBeInTheDocument()
    expect(screen.queryByText(/^Open:/)).not.toBeInTheDocument()
    view.unmount()
  })

  it('falls back to checkpoint list counts and renders open items without blockers', async () => {
    mocks.getAgentSessionHandoff.mockResolvedValue(
      makeHandoff({
        brief: {
          next: 'Next only',
          summary: 'Summary only',
          blockers: [],
          open: ['First open', 'Second open'],
        },
        checkpoints: [
          {
            id: 'cp-open',
            seq: 4,
            kind: 'handoff',
            summary: 'Open checkpoint',
            title: null,
          },
        ],
      }),
    )
    const { view } = renderWithSession({ title: 'Open only', localOnly: false })
    await flush()
    openHandoff()
    expect(screen.getByText('1 checkpoint')).toBeInTheDocument()
    expect(screen.getByText('Start here')).toBeInTheDocument()
    expect(screen.getByText('Next only')).toBeInTheDocument()
    expect(screen.getByText('Summary only')).toBeInTheDocument()
    expect(screen.getByText('Open: First open; Second open')).toBeInTheDocument()
    expect(screen.queryByText(/^Blockers:/)).not.toBeInTheDocument()
    expect(screen.getByText('#4 · handoff')).toBeInTheDocument()
    expect(screen.getByText('Open checkpoint')).toBeInTheDocument()
    view.unmount()
  })

  it('renders a zero count when a handoff has empty brief arrays and no checkpoint list', async () => {
    mocks.getAgentSessionHandoff.mockResolvedValue(
      makeHandoff({
        brief: { next: '', summary: '', blockers: [], open: [], checkpointCount: 0 },
        checkpoints: undefined,
      }),
    )
    const { view } = renderWithSession({ title: 'Empty handoff', localOnly: false })
    await flush()
    openHandoff()
    expect(screen.getByText('0 checkpoints')).toBeInTheDocument()
    expect(screen.queryByText(/^Blockers:/)).not.toBeInTheDocument()
    expect(screen.queryByText(/^Open:/)).not.toBeInTheDocument()
    view.unmount()
  })
})

describe('AgentDetailSidebar checkpoint editor', () => {
  it('creates checkpoints, guards empty and concurrent saves, resets state, and cancels', async () => {
    mocks.getAgentSessionHandoff.mockResolvedValue(makeHandoff())
    const { view } = renderWithSession({ title: 'Checkpoint session', localOnly: false })
    await flush()
    fireEvent.click(screen.getByText('Handoff').closest('button')!)
    fireEvent.click(screen.getByRole('button', { name: 'Checkpoint' }))

    const summaryEditor = () =>
      screen.getByPlaceholderText('What changed since the last checkpoint?')
    const nextInput = () => screen.getByPlaceholderText('Next step (optional)')
    fireEvent.click(screen.getByRole('button', { name: 'decision' }))
    fireEvent.change(summaryEditor(), { target: { value: 'Progress summary' } })
    fireEvent.change(nextInput(), { target: { value: 'Next up' } })

    const pendingSave = deferred<void>()
    mocks.saveLocalAgentCheckpoint.mockReturnValueOnce(pendingSave.promise)
    fireEvent.click(screen.getByTestId('done-Save checkpoint'))
    await flush(2)
    expect(mocks.buildLocalAgentCheckpoint).toHaveBeenCalledTimes(1)
    expect(mocks.buildLocalAgentCheckpoint).toHaveBeenCalledWith('s1', {
      summary: 'Progress summary',
      next: 'Next up',
      kind: 'decision',
    })
    expect(screen.getByTestId('done-Save checkpoint')).toHaveAttribute('data-busy', 'true')

    fireEvent.click(screen.getByTestId('done-Save checkpoint'))
    await flush(2)
    expect(mocks.buildLocalAgentCheckpoint).toHaveBeenCalledTimes(1)

    pendingSave.resolve()
    await flush()
    expect(mocks.saveLocalAgentCheckpoint).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'cpq-1', summary: 'Progress summary', kind: 'decision' }),
    )
    expect(mocks.nudgeSync).toHaveBeenCalled()
    expect(screen.queryByTestId('done-Save checkpoint')).not.toBeInTheDocument()
    expect(screen.getByText('3 checkpoints')).toBeInTheDocument()
    expect(screen.getByText('Draft · decision')).toBeInTheDocument()
    expect(screen.getByText('Progress summary')).toBeInTheDocument()
    expect(mocks.buildLocalAgentCheckpoint).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Checkpoint' }))
    fireEvent.click(screen.getByTestId('done-Save checkpoint'))
    await flush()
    expect(mocks.buildLocalAgentCheckpoint).toHaveBeenCalledTimes(1)

    fireEvent.change(summaryEditor(), { target: { value: 'Second summary' } })
    fireEvent.click(screen.getByTestId('done-Save checkpoint'))
    await flush()
    expect(mocks.buildLocalAgentCheckpoint).toHaveBeenLastCalledWith('s1', {
      summary: 'Second summary',
      next: undefined,
      kind: 'progress',
    })
    expect(screen.getByText('4 checkpoints')).toBeInTheDocument()
    expect(screen.getByText('Draft · progress')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Checkpoint' }))
    expect(summaryEditor()).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByPlaceholderText('What changed since the last checkpoint?')).not.toBeInTheDocument()
    view.unmount()
  })
})

describe('AgentDetailSidebar conversation rendering', () => {
  it('renders user and assistant messages with authors, sources, visibility, and tool calls', async () => {
    const toolCalls = [{ id: 'call-1', name: 'search', arguments: { q: 'books' } }]
    const messages = [
      makeMessage({
        id: 'u1',
        role: 'user',
        author: 'Alice',
        source: 'kylrix-web',
        isPublic: true,
        content: 'User authored message',
      }),
      makeMessage({
        id: 'u2',
        role: 'user',
        author: '',
        source: '',
        isPublic: false,
        content: 'User default author',
      }),
      makeMessage({
        id: 'a1',
        role: 'assistant',
        content: 'Assistant with tools',
        source: 'kylrix-agent',
        isPublic: true,
        toolCalls,
      }),
      makeMessage({
        id: 'a2',
        role: 'assistant',
        content: 'Assistant empty tools',
        toolCalls: [],
      }),
      makeMessage({
        id: 'a3',
        role: 'assistant',
        content: 'Assistant without tools',
      }),
    ]
    mocks.listAgentMessages.mockResolvedValue(messages)
    mocks.getAgentSessionHandoff.mockResolvedValue(null)
    const { view } = renderWithSession({ title: 'Conversation', localOnly: false })
    await flush()

    expect(screen.getByText('Alice')).toBeInTheDocument()
    expect(screen.getByText('You')).toBeInTheDocument()
    expect(screen.getAllByText('Sidekick')).toHaveLength(3)
    expect(screen.getByText('kylrix-web')).toBeInTheDocument()
    expect(screen.getByText('kylrix-agent')).toBeInTheDocument()
    expect(screen.getByText('User authored message')).toBeInTheDocument()
    expect(screen.getByText('Assistant with tools')).toBeInTheDocument()
    expect(screen.getByText('Assistant empty tools')).toBeInTheDocument()
    expect(screen.getByText('Assistant without tools')).toBeInTheDocument()
    expect(screen.getByTestId('tool-calls')).toHaveTextContent('1')
    expect(mocks.toolCallProps).toMatchObject({
      calls: toolCalls,
      variant: 'dark',
      compact: true,
    })
    expect(mocks.scrollIntoView).toHaveBeenCalledWith({ block: 'end' })
    view.unmount()
  })
})

describe('AgentDetailSidebar cancellation and cache edge cases', () => {
  it('returns early when unmounted while remote fetch is still pending', async () => {
    const pendingRemote = deferred<any>()
    mocks.getAgentSession.mockReturnValue(pendingRemote.promise)
    mocks.listAgentMessages.mockReturnValue(pendingRemote.promise)
    mocks.getAgentSessionHandoff.mockReturnValue(pendingRemote.promise)
    const { view } = renderSidebar()
    await flush()
    view.unmount()
    pendingRemote.resolve(null)
    await flush()
    expect(mocks.apiClose).not.toHaveBeenCalled()
  })

  it('hydrates an empty cached handoff entry as null', async () => {
    mocks.getAgentSession.mockResolvedValue(makeSession({ title: 'Empty cached handoff' }))
    mocks.readCacheEntry.mockImplementation(async (cacheName: string) => {
      if (cacheName === 'agent:handoff:s1') {
        return { items: [], savedAt: '2000-01-01T00:00:00.000Z' }
      }
      return null
    })
    const { view } = renderSidebar()
    await flush()
    expect(screen.getByTestId('frame-title')).toHaveTextContent('Empty cached handoff')
    expect(screen.getByText('0 checkpoints')).toBeInTheDocument()
    view.unmount()
  })
})

describe('AgentDetailSidebar live null timestamp handling', () => {
  it('applies a live update when the existing session has no updatedAt value', async () => {
    const local = makeSession({
      title: 'Local null timestamp',
      updatedAt: null,
      localOnly: false,
    })
    mocks.getLocalAgentSession.mockResolvedValue(local)
    const { view, api } = renderSidebar()
    await flush()
    mocks.liveSession = makeSession({
      title: 'Live after local null',
      updatedAt: '2026-03-01T00:00:00.000Z',
    })
    view.rerender(<AgentDetailSidebar api={api} id="s1" />)
    await flush()
    expect(screen.getByTestId('frame-title')).toHaveTextContent('Live after local null')
    expect(screen.getByDisplayValue('Live after local null')).toBeInTheDocument()
    view.unmount()
  })
})
