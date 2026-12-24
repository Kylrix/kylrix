// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

type AnyRow = Record<string, any>

const mocks = vi.hoisted(() => ({
  panelConfig: null as null | {
    key: string
    width: number
    presentation: string
    mobileHeight: number
    onClose: () => void
    render: (api: AnyRow) => ReactNode
  },
  api: {
    key: 'agent',
    close: vi.fn(),
    back: vi.fn(),
    send: vi.fn(),
    subscribe: vi.fn(),
  },
  workspace: {
    active: null as AnyRow | null,
    defaultWorkspaceName: 'My workspace',
    workspaces: [] as AnyRow[],
    setActive: vi.fn(),
  },
  ulid: vi.fn(),
  localSessionSeq: 0,
  listAgentSessions: vi.fn(),
  listAgentMessages: vi.fn(),
  createAgentSession: vi.fn(),
  runAgentTurn: vi.fn(),
  listLocalAgentSessions: vi.fn(),
  listLocalAgentMessages: vi.fn(),
  saveLocalAgentSession: vi.fn(),
  deleteLocalAgentSession: vi.fn(),
  saveLocalAgentMessage: vi.fn(),
  buildLocalAgentSession: vi.fn(),
  buildLocalAgentMessage: vi.fn(),
  buildPendingAgentUpdate: vi.fn(),
  buildPendingAgentDelete: vi.fn(),
  readCache: vi.fn(),
  writeCache: vi.fn(),
  openSearch: vi.fn(),
  cancelPending: vi.fn(),
  enqueuePending: vi.fn(),
  nudgeSync: vi.fn(),
  intervalCallbacks: [] as Array<() => void>,
}))

vi.mock('@kylrix/protocol', () => ({
  ulid: (...args: unknown[]) => mocks.ulid(...args),
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useSidebarPanel: (_open: boolean, config: NonNullable<typeof mocks.panelConfig>) => {
    mocks.panelConfig = config
  },
}))

vi.mock('../workspace/WorkspaceProvider', () => ({
  useWorkspace: () => mocks.workspace,
  workspaceScopeId: (workspace: AnyRow | null | undefined) => {
    if (!workspace) return null
    if (workspace.isPersonal && workspace.role === 'owner') return null
    return workspace.id
  },
}))

vi.mock('../../lib/offline/agent-store', () => ({
  buildLocalAgentMessage: mocks.buildLocalAgentMessage,
  buildLocalAgentSession: mocks.buildLocalAgentSession,
  buildPendingAgentDelete: mocks.buildPendingAgentDelete,
  buildPendingAgentUpdate: mocks.buildPendingAgentUpdate,
  deleteLocalAgentSession: mocks.deleteLocalAgentSession,
  listLocalAgentMessages: mocks.listLocalAgentMessages,
  listLocalAgentSessions: mocks.listLocalAgentSessions,
  saveLocalAgentMessage: mocks.saveLocalAgentMessage,
  saveLocalAgentSession: mocks.saveLocalAgentSession,
}))

vi.mock('../../lib/offline/store', () => ({
  readCache: mocks.readCache,
  writeCache: mocks.writeCache,
}))

vi.mock('../../lib/search/open-search', () => ({
  openSearch: mocks.openSearch,
}))

vi.mock('../../server/agents', () => ({
  createAgentSession: mocks.createAgentSession,
  listAgentMessages: mocks.listAgentMessages,
  listAgentSessions: mocks.listAgentSessions,
  runAgentTurn: mocks.runAgentTurn,
}))

vi.mock('../../lib/local-first/queue', () => ({
  cancelPending: mocks.cancelPending,
  enqueuePending: mocks.enqueuePending,
}))

vi.mock('../../lib/local-first/sync', () => ({
  nudgeSync: mocks.nudgeSync,
}))

vi.mock('../markdown/MarkdownContent', () => ({
  MarkdownContent: ({ content, className }: { content: string; className?: string }) => (
    <div data-testid="markdown" className={className}>
      {content}
    </div>
  ),
}))

vi.mock('../agents/ToolCallCard', () => ({
  ToolCallList: ({ calls }: { calls: unknown[] }) => (
    <div data-testid="tool-calls" data-count={calls.length} />
  ),
}))

vi.mock('../context-menu/ObjectOverflowButton', () => ({
  ObjectOverflowButton: ({
    id,
    title,
    workspaceId,
    onDelete,
  }: {
    id: string
    title: string
    workspaceId?: string | null
    onDelete: () => void
  }) => (
    <button
      type="button"
      aria-label={`overflow-${id}`}
      data-workspace={workspaceId === null ? 'null' : workspaceId === undefined ? 'undefined' : workspaceId}
      title={title}
      onClick={(event: { stopPropagation: () => void }) => {
        event.stopPropagation()
        onDelete()
      }}
    />
  ),
}))

import { WorkspaceCopilotPanel } from './WorkspaceCopilotPanel'

const workspaces = [
  {
    id: 'ws1',
    name: 'Workspace One',
    description: '',
    isAgentic: false,
    isPersonal: false,
    role: 'owner',
    scope: 'admin',
    keychainScope: true,
    keyScheme: 'pending',
  },
]

const session = (overrides: AnyRow = {}): AnyRow => ({
  id: 's1',
  title: 'Session One',
  harness: 'kylrix',
  status: 'active',
  isPinned: false,
  isPublic: false,
  workspaceId: 'ws1',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
  ...overrides,
})

const message = (overrides: AnyRow = {}): AnyRow => ({
  id: 'm1',
  role: 'assistant',
  content: 'Hello',
  source: 'kylrix',
  author: null,
  createdAt: '2026-01-02T00:00:01.000Z',
  ...overrides,
})

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const flush = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

const invokeOnClick = (element: Element) => {
  const key = Object.keys(element).find((item) => item.startsWith('__reactProps$'))
  const props = key ? (element as any)[key] : null
  if (!props?.onClick) throw new Error('missing onClick')
  act(() => {
    props.onClick({ preventDefault() {}, stopPropagation() {} })
  })
}

const invokeOnKeyDown = (element: Element, event: AnyRow) => {
  const key = Object.keys(element).find((item) => item.startsWith('__reactProps$'))
  const props = key ? (element as any)[key] : null
  if (!props?.onKeyDown) throw new Error('missing onKeyDown')
  act(() => {
    props.onKeyDown({ preventDefault() {}, stopPropagation() {}, ...event })
  })
}

const mountPanel = (props: { open?: boolean; signedIn?: boolean } = {}) => {
  const onClose = vi.fn()
  render(
    <WorkspaceCopilotPanel
      open={props.open ?? true}
      signedIn={props.signedIn ?? true}
      onClose={onClose}
    />,
  )
  const panel = mocks.panelConfig!
  const view = render(<>{panel.render(mocks.api)}</>)
  return { view, onClose, panel }
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.panelConfig = null
  mocks.localSessionSeq = 0
  mocks.intervalCallbacks = []
  mocks.workspace = {
    active: workspaces[0],
    defaultWorkspaceName: 'My workspace',
    workspaces,
    setActive: vi.fn(),
  }
  mocks.ulid.mockImplementation(() => `ulid-${mocks.localSessionSeq++}`)
  mocks.listAgentSessions.mockResolvedValue([])
  mocks.listAgentMessages.mockResolvedValue([])
  mocks.createAgentSession.mockResolvedValue(undefined)
  mocks.runAgentTurn.mockResolvedValue(undefined)
  mocks.listLocalAgentSessions.mockResolvedValue([])
  mocks.listLocalAgentMessages.mockResolvedValue([])
  mocks.saveLocalAgentSession.mockResolvedValue(undefined)
  mocks.deleteLocalAgentSession.mockResolvedValue(undefined)
  mocks.saveLocalAgentMessage.mockResolvedValue(undefined)
  mocks.buildLocalAgentSession.mockImplementation((input: AnyRow) => ({
    id: `local-${++mocks.localSessionSeq}`,
    title: input.title?.trim().slice(0, 120) || 'New session',
    harness: 'kylrix',
    status: 'active',
    isPinned: false,
    isPublic: false,
    workspaceId: input.workspaceId ?? null,
    createdAt: '2026-01-03T00:00:00.000Z',
    updatedAt: '2026-01-03T00:00:00.000Z',
    localOnly: true,
    pendingAction: 'create',
  }))
  mocks.buildLocalAgentMessage.mockImplementation((sessionId: string, content: string) => ({
    id: 'msg-local',
    sessionId,
    role: 'user',
    content,
    source: 'kylrix-web-offline',
    author: null,
    createdAt: '2026-01-04T00:00:00.000Z',
    localOnly: true,
    pendingSend: true,
  }))
  mocks.buildPendingAgentUpdate.mockImplementation((existing: AnyRow, patch: AnyRow) => ({
    ...existing,
    ...patch,
    updatedAt: '2026-01-04T00:00:00.000Z',
    localOnly: true,
    pendingAction: existing.pendingAction === 'create' ? 'create' : 'update',
  }))
  mocks.buildPendingAgentDelete.mockImplementation((existing: AnyRow) => ({
    ...existing,
    updatedAt: '2026-01-04T00:00:00.000Z',
    localOnly: true,
    pendingDelete: true,
  }))
  mocks.readCache.mockResolvedValue([])
  mocks.writeCache.mockResolvedValue(undefined)
  mocks.cancelPending.mockResolvedValue(undefined)
  mocks.enqueuePending.mockResolvedValue(undefined)
  vi.spyOn(window, 'setInterval').mockImplementation(((fn: () => void) => {
    mocks.intervalCallbacks.push(fn)
    return 12345 as unknown as number
  }) as typeof window.setInterval)
})

describe('WorkspaceCopilotPanel', () => {

  it('creates a fresh session while sending, locks concurrent actions, and updates the title', async () => {
    mocks.listAgentSessions.mockResolvedValueOnce([]).mockResolvedValue([
      session({ id: 'local-1', title: 'Server Renamed', workspaceId: 'ws1' }),
    ])
    mocks.listAgentMessages.mockResolvedValue([
      message({ id: 'reply', role: 'assistant', content: 'Done', source: 'kylrix' }),
    ])
    const pendingRun = deferred<void>()
    mocks.runAgentTurn.mockReturnValueOnce(pendingRun.promise)

    const { view } = mountPanel()
    await flush()
    expect(screen.getByText('What should Sidekick do?')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'List my goals' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'List my goals' }))
    await flush()
    expect(mocks.createAgentSession).toHaveBeenCalledWith({
      data: { id: 'local-1', title: 'Session · /list goals', workspaceId: 'ws1' },
    })
    expect(mocks.runAgentTurn).toHaveBeenCalledWith({
      data: { sessionId: 'local-1', content: '/list goals' },
    })
    expect(screen.getByText('Sidekick is running tools…')).toBeInTheDocument()
    expect(screen.getByText('/list goals')).toBeInTheDocument()

    // Buttons disabled while sending still guard their handlers.
    const newButton = screen.getByRole('button', { name: 'New session' })
    invokeOnClick(newButton)
    expect(mocks.buildLocalAgentSession).toHaveBeenCalledTimes(1)
    const chatInput = screen.getByPlaceholderText(
      'Ask Sidekick to do anything, or type / for commands…',
    )
    fireEvent.change(chatInput, { target: { value: 'queued text' } })
    const sendButton = screen.getByRole('button', { name: 'Send message' })
    invokeOnClick(sendButton)
    expect(mocks.runAgentTurn).toHaveBeenCalledTimes(1)

    await act(async () => {
      pendingRun.resolve(undefined)
    })
    await flush()
    expect(screen.getByText('Done')).toBeInTheDocument()
    expect(screen.getByText('Server Renamed')).toBeInTheDocument()
    view.unmount()
  })

  it('updates an existing New session title and skips server session creation for online sessions', async () => {
    const existing = session({
      id: 's1',
      title: 'New session',
      workspaceId: 'ws1',
      localOnly: false,
    })
    mocks.listAgentSessions
      .mockResolvedValueOnce([existing])
      .mockResolvedValue([session({ ...existing, title: 'Server Title' })])
    const pendingRun = deferred<void>()
    mocks.runAgentTurn.mockReturnValueOnce(pendingRun.promise)

    const { view } = mountPanel()
    await flush()
    const input = screen.getByPlaceholderText(
      'Ask Sidekick to do anything, or type / for commands…',
    )
    fireEvent.change(input, { target: { value: 'Hello world' } })
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: false })
    await flush()
    expect(mocks.createAgentSession).not.toHaveBeenCalled()
    expect(mocks.buildPendingAgentUpdate).toHaveBeenCalledWith(existing, { title: 'Hello world' })
    expect(screen.getAllByText('Hello world').length).toBeGreaterThan(0)
    // Polling skips while a send is in flight.
    const poll = mocks.intervalCallbacks.at(-1)!
    await act(async () => {
      poll()
    })
    expect(mocks.listLocalAgentMessages).toHaveBeenCalledTimes(1)

    await act(async () => {
      pendingRun.resolve(undefined)
    })
    await flush()
    expect(screen.getByText('Server Title')).toBeInTheDocument()
    view.unmount()
  })

  it('promotes an existing local-only pending session online and handles delete failures', async () => {
    const localSession = session({
      id: 'l1',
      title: 'Local Ready',
      workspaceId: 'ws1',
      localOnly: true,
      pendingAction: 'create',
    })
    mocks.listLocalAgentSessions
      .mockResolvedValueOnce([localSession])
      .mockResolvedValue([])
    mocks.deleteLocalAgentSession.mockRejectedValueOnce(new Error('delete failed'))

    const { view } = mountPanel()
    await flush()
    expect(screen.getByText('Local Ready')).toBeInTheDocument()
    const input = screen.getByPlaceholderText(
      'Ask Sidekick to do anything, or type / for commands…',
    )
    fireEvent.change(input, { target: { value: 'Now online' } })
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: false })
    await flush()
    expect(mocks.createAgentSession).toHaveBeenCalledWith({
      data: { id: 'l1', title: 'Local Ready', workspaceId: 'ws1' },
    })
    expect(mocks.deleteLocalAgentSession).toHaveBeenCalledWith('l1')
    expect(mocks.cancelPending).toHaveBeenCalledWith('agent', 'l1')
    expect(mocks.runAgentTurn).toHaveBeenCalled()
    view.unmount()
  })

  it('falls back offline, queues duplicate local messages once, and catches local save/delete errors', async () => {
    mocks.listAgentSessions.mockResolvedValue([
      session({ id: 's-existing', title: 'Existing local context', workspaceId: 'ws1' }),
    ])
    mocks.createAgentSession.mockRejectedValue(new Error('offline'))
    mocks.saveLocalAgentSession.mockRejectedValue(new Error('save failed'))
    mocks.saveLocalAgentMessage.mockRejectedValue(new Error('message save failed'))
    mocks.buildLocalAgentMessage.mockReturnValue({
      id: 'dup-msg',
      sessionId: 'local-1',
      role: 'user',
      content: 'offline text',
      source: 'kylrix-web-offline',
      author: null,
      createdAt: '2026-01-04T00:00:00.000Z',
      localOnly: true,
      pendingSend: true,
    })

    const { view } = mountPanel()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Session history' }))
    await flush()
    const input = screen.getByPlaceholderText(
      'Start a new session — ask Sidekick or type / for commands…',
    )
    fireEvent.change(input, { target: { value: 'First offline' } })
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: false })
    await flush()
    expect(
      screen.getByText('Sidekick is offline right now — your message will run when you reconnect.'),
    ).toBeInTheDocument()
    expect(screen.getByText('offline text')).toBeInTheDocument()

    const chatInput = screen.getByPlaceholderText(
      'Ask Sidekick to do anything, or type / for commands…',
    )
    fireEvent.change(chatInput, { target: { value: 'Second offline' } })
    fireEvent.keyDown(chatInput, { key: 'Enter', shiftKey: false })
    await flush()
    expect(screen.getAllByText('offline text')).toHaveLength(1)
    expect(mocks.enqueuePending).toHaveBeenCalledWith('agent', 'local-1', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    view.unmount()
  })

  it('handles search commands, run failures online/offline, and navigator absence', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.listAgentSessions.mockResolvedValue([
      session({ id: 's1', title: 'Existing', workspaceId: 'ws1' }),
    ])
    const { view, onClose } = mountPanel()
    await flush()
    const input = screen.getByPlaceholderText(
      'Ask Sidekick to do anything, or type / for commands…',
    )
    fireEvent.change(input, { target: { value: '/search need help' } })
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: false })
    expect(mocks.openSearch).toHaveBeenCalledWith('need help')
    expect(mocks.api.close).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
    fireEvent.change(input, { target: { value: '/search' } })
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: false })
    expect(mocks.openSearch).toHaveBeenLastCalledWith('')

    mocks.runAgentTurn.mockRejectedValueOnce(new Error('boom'))
    fireEvent.change(input, { target: { value: 'Hello' } })
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: false })
    await flush()
    expect(errorSpy).toHaveBeenCalled()
    expect(
      screen.getByText('Sidekick could not finish that request. Try again.'),
    ).toBeInTheDocument()

    const onLineDescriptor = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine')
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: false })
    try {
      mocks.runAgentTurn.mockRejectedValueOnce(new Error('offline boom'))
      fireEvent.change(input, { target: { value: 'Offline attempt' } })
      fireEvent.keyDown(input, { key: 'Enter', shiftKey: false })
      await flush()
      expect(
        screen.getByText('Sidekick is offline right now — your message will run when you reconnect.'),
      ).toBeInTheDocument()
    } finally {
      delete (window.navigator as any).onLine
      if (onLineDescriptor) {
        Object.defineProperty(Navigator.prototype, 'onLine', onLineDescriptor)
      }
    }

    vi.stubGlobal('navigator', undefined)
    try {
      mocks.runAgentTurn.mockRejectedValueOnce(new Error('no navigator'))
      fireEvent.change(input, { target: { value: 'No navigator' } })
      fireEvent.keyDown(input, { key: 'Enter', shiftKey: false })
      await flush()
      expect(
        screen.getByText('Sidekick could not finish that request. Try again.'),
      ).toBeInTheDocument()
    } finally {
      vi.unstubAllGlobals()
    }
    errorSpy.mockRestore()
    view.unmount()
  })

  it('reports a catch-all send failure and creates local sessions via New session', async () => {
    const existing = session({
      id: 's1',
      title: 'New session',
      workspaceId: 'ws1',
      localOnly: false,
    })
    mocks.listAgentSessions
      .mockResolvedValueOnce([existing])
      .mockResolvedValue([session({ id: 'local-1', title: 'Fresh', workspaceId: 'ws1' })])
    mocks.enqueuePending.mockRejectedValueOnce(new Error('queue failed'))
    mocks.saveLocalAgentSession.mockRejectedValueOnce(new Error('save failed'))

    const { view } = mountPanel()
    await flush()
    const input = screen.getByPlaceholderText(
      'Ask Sidekick to do anything, or type / for commands…',
    )
    fireEvent.change(input, { target: { value: 'Could not send' } })
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: false })
    await flush()
    expect(screen.getByText('Could not send your message. Try again.')).toBeInTheDocument()
    expect(mocks.runAgentTurn).not.toHaveBeenCalled()

    // New session uses pendingAction=create patch path on next send.
    fireEvent.click(screen.getByRole('button', { name: 'New session' }))
    await flush()
    expect(screen.getByText('New session')).toBeInTheDocument()
    fireEvent.change(input, { target: { value: 'Seed Title' } })
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: false })
    await flush()
    expect(mocks.createAgentSession).toHaveBeenCalledWith({
      data: { id: 'local-1', title: 'Seed Title', workspaceId: 'ws1' },
    })
    expect(mocks.runAgentTurn).toHaveBeenCalledWith({
      data: { sessionId: 'local-1', content: 'Seed Title' },
    })
    view.unmount()
  })


  it('manages session history with scope tabs, rename, pin, delete, and previews', async () => {
    const alpha = session({
      id: 'sA',
      title: 'Alpha',
      workspaceId: 'ws1',
      updatedAt: '2026-01-05T00:00:00.000Z',
      harness: 'kylrix',
    })
    const beta = session({
      id: 'sB',
      title: 'Beta',
      workspaceId: 'ws1',
      updatedAt: '2026-01-04T00:00:00.000Z',
      harness: null,
    })
    const gamma = session({
      id: 'sC',
      title: 'Gamma',
      workspaceId: 'ws1',
      updatedAt: null,
      harness: 'unknown-src',
    })
    const personal = session({
      id: 'sP',
      title: 'Personal One',
      workspaceId: null,
      updatedAt: '2026-01-03T00:00:00.000Z',
      harness: null,
    })
    const noWorkspaceField = session({
      id: 'sNoWs',
      title: 'No Workspace Field',
      workspaceId: undefined,
      updatedAt: '2026-01-01T00:00:00.000Z',
      harness: null,
    })
    const localNew = session({
      id: 'lnew',
      title: 'Local New',
      workspaceId: 'ws1',
      localOnly: true,
      pendingAction: 'create',
      updatedAt: '2026-01-02T00:00:00.000Z',
      harness: null,
    })
    const localUpdate = session({
      id: 'lupdate',
      title: 'Local Update',
      workspaceId: 'ws1',
      localOnly: true,
      pendingAction: 'update',
      updatedAt: '2026-01-02T12:00:00.000Z',
      harness: null,
    })
    mocks.listAgentSessions.mockResolvedValue([alpha, beta, gamma, personal])
    mocks.listLocalAgentSessions.mockResolvedValue([
      noWorkspaceField,
      localNew,
      localUpdate,
    ])
    mocks.listLocalAgentMessages.mockImplementation(async (sessionId: string) => {
      if (sessionId === 'sA') {
        return [
          message({
            id: 'a-msg',
            sessionId: 'sA',
            role: 'user',
            content: 'Alpha message',
            createdAt: '2026-01-05T10:00:00.000Z',
          }),
        ]
      }
      if (sessionId === 'sC') {
        return [
          message({
            id: 'c1',
            sessionId: 'sC',
            content: 'Gamma one',
            createdAt: '2026-01-05T11:00:00.000Z',
          }),
          message({
            id: 'c2',
            sessionId: 'sC',
            content: 'Gamma two',
            createdAt: '2026-01-05T11:00:01.000Z',
          }),
        ]
      }
      return []
    })

    const { view } = mountPanel()
    await flush()
    expect(screen.getAllByText('Alpha').length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: 'Session history' }))
    await flush()
    expect(screen.getByText('Session history')).toBeInTheDocument()
    expect(screen.getByText('Workspace One')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Sessions here travel with this workspace. Switch workspaces and they stay put.',
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        'Every conversation in this context, most recent first',
      ),
    ).toBeInTheDocument()

    // Scope tabs switch between workspace, personal, and all rows.
    fireEvent.click(screen.getByRole('button', { name: 'Personal' }))
    expect(
      screen.getByText(
        'Personal sessions follow you everywhere. Workspace sessions live under their workspace.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('Personal One')).toBeInTheDocument()
    expect(screen.queryByText('Beta')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'All' }))
    expect(
      screen.getByText(
        'Everything you own in one list, so a session never looks lost after a workspace switch.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('No Workspace Field')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'overflow-sNoWs' }),
    ).toHaveAttribute('data-workspace', 'null')
    expect(screen.getByRole('button', { name: 'overflow-sP' })).toHaveAttribute(
      'data-workspace',
      'null',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Workspace' }))

    // Opening rows by click and keyboard updates the previews and counts.
    const betaRow = screen.getByText('Beta').closest('[role="button"]') as HTMLElement
    fireEvent.click(betaRow)
    await flush()
    expect(screen.getByPlaceholderText('Ask Sidekick to do anything, or type / for commands…')).toBeInTheDocument()
    expect(screen.getByText('Beta')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Session history' }))
    await flush()
    const betaRowAgain = screen.getByText('Beta').closest('[role="button"]') as HTMLElement
    expect(within(betaRowAgain).getByText('No messages yet — start the conversation.')).toBeInTheDocument()
    expect(within(betaRowAgain).getByText('0 messages')).toBeInTheDocument()

    const alphaRow = screen.getByText('Alpha').closest('[role="button"]') as HTMLElement
    fireEvent.keyDown(alphaRow, { key: 'x' })
    expect(screen.getByText('Session history')).toBeInTheDocument()
    fireEvent.keyDown(alphaRow, { key: 'Enter' })
    await flush()
    expect(screen.getByText('Alpha message')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Session history' }))
    await flush()
    // Singular message count after opening Alpha (1 message).
    const alphaRowAgain = screen.getByText('Alpha').closest('[role="button"]') as HTMLElement
    expect(within(alphaRowAgain).getByText('1 message')).toBeInTheDocument()
    // Unopened row uses the open conversation preview.
    const gammaRow = screen.getByText('Gamma').closest('[role="button"]') as HTMLElement
    expect(within(gammaRow).getByText('Open conversation')).toBeInTheDocument()
    expect(within(gammaRow).getByText('new')).toBeInTheDocument()
    expect(within(gammaRow).getByText('unknown-src')).toBeInTheDocument()
    expect(within(gammaRow).getByText(/workspace/)).toBeInTheDocument()

    // Rename flows: guard while renaming, Escape, blank, Enter, and Save.
    let row = screen.getByText('Alpha').closest('[role="button"]') as HTMLElement
    fireEvent.click(within(row).getByRole('button', { name: 'Rename session' }))
    let renameInput = within(row).getByDisplayValue('Alpha')
    fireEvent.click(row)
    fireEvent.keyDown(row, { key: 'Enter' })
    expect(screen.getByText('Session history')).toBeInTheDocument()
    fireEvent.change(renameInput, { target: { value: 'Discarded' } })
    fireEvent.keyDown(renameInput, { key: 'Escape' })
    expect(within(row).queryByDisplayValue('Discarded')).not.toBeInTheDocument()

    fireEvent.click(within(row).getByRole('button', { name: 'Rename session' }))
    renameInput = within(row).getByDisplayValue('Alpha')
    fireEvent.change(renameInput, { target: { value: '   ' } })
    fireEvent.keyDown(renameInput, { key: 'Enter' })
    await flush()
    expect(within(row).queryByRole('button', { name: 'Save name' })).not.toBeInTheDocument()

    fireEvent.click(within(row).getByRole('button', { name: 'Rename session' }))
    renameInput = within(row).getByDisplayValue('Alpha')
    fireEvent.change(renameInput, { target: { value: 'Alpha Active' } })
    fireEvent.keyDown(renameInput, { key: 'Enter' })
    await flush()
    expect(screen.getByText('Alpha Active')).toBeInTheDocument()

    row = screen.getByText('Alpha Active').closest('[role="button"]') as HTMLElement
    fireEvent.click(within(row).getByRole('button', { name: 'Rename session' }))
    renameInput = within(row).getByDisplayValue('Alpha Active')
    fireEvent.change(renameInput, { target: { value: 'Alpha Saved' } })
    fireEvent.click(within(row).getByRole('button', { name: 'Save name' }))
    await flush()
    expect(screen.getByText('Alpha Saved')).toBeInTheDocument()
    row = screen.getByText('Alpha Saved').closest('[role="button"]') as HTMLElement

    // Pin toggles cover success and failed persistence.
    fireEvent.click(within(row).getByRole('button', { name: 'Pin session' }))
    await flush()
    expect(within(row).getByRole('button', { name: 'Unpin session' })).toBeInTheDocument()
    mocks.enqueuePending.mockRejectedValueOnce(new Error('queue failed'))
    const betaRowPin = screen.getByText('Beta').closest('[role="button"]') as HTMLElement
    fireEvent.click(within(betaRowPin).getByRole('button', { name: 'Pin session' }))
    await flush()
    expect(within(betaRowPin).getByRole('button', { name: 'Unpin session' })).toBeInTheDocument()

    // Rename failure path catches persistence errors.
    mocks.enqueuePending.mockRejectedValueOnce(new Error('rename queue failed'))
    row = screen.getByText('Alpha Saved').closest('[role="button"]') as HTMLElement
    fireEvent.click(within(row).getByRole('button', { name: 'Rename session' }))
    renameInput = within(row).getByDisplayValue('Alpha Saved')
    fireEvent.change(renameInput, { target: { value: 'Alpha Rename Fail' } })
    fireEvent.keyDown(renameInput, { key: 'Enter' })
    await flush()
    expect(screen.getByText('Alpha Rename Fail')).toBeInTheDocument()

    // Deleting a local-only create session with a failing local delete.
    mocks.deleteLocalAgentSession.mockRejectedValueOnce(new Error('delete failed'))
    const localNewRow = screen.getByText('Local New').closest('[role="button"]') as HTMLElement
    fireEvent.click(within(localNewRow).getByRole('button', { name: 'Rename session' }))
    const staleRename = within(localNewRow).getByDisplayValue('Local New')
    fireEvent.change(staleRename, { target: { value: 'Stale Name' } })
    const staleKey = Object.keys(staleRename).find((item) => item.startsWith('__reactProps$'))!
    const staleOnKeyDown = (staleRename as any)[staleKey].onKeyDown
    fireEvent.click(screen.getByRole('button', { name: 'overflow-lnew' }))
    await flush()
    expect(screen.queryByText('Local New')).not.toBeInTheDocument()
    act(() => {
      staleOnKeyDown({ key: 'Enter', preventDefault() {}, stopPropagation() {} })
    })
    await flush()
    expect(mocks.cancelPending).toHaveBeenCalledWith('agent', 'lnew')

    // Deleting a local pending update session uses the soft-delete path.
    fireEvent.click(screen.getByRole('button', { name: 'overflow-lupdate' }))
    await flush()
    expect(screen.queryByText('Local Update')).not.toBeInTheDocument()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('agent', 'lupdate', 'delete')

    // Deleting a remote non-active session with a failing local save.
    mocks.saveLocalAgentSession.mockRejectedValueOnce(new Error('save failed'))
    fireEvent.click(screen.getByRole('button', { name: 'overflow-sB' }))
    await flush()
    expect(screen.queryByText('Beta')).not.toBeInTheDocument()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('agent', 'sB', 'delete')

    // Back button returns to chat and keeps the active title.
    fireEvent.click(screen.getByRole('button', { name: 'Back to the conversation' }))
    expect(screen.getByText('Alpha Rename Fail')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Session history' }))
    await flush()

    // Deleting the active session resets the active thread.
    fireEvent.click(screen.getByRole('button', { name: 'overflow-sA' }))
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Close session history' }))
    expect(screen.getByText('Agent session')).toBeInTheDocument()
    expect(screen.getByText('What should Sidekick do?')).toBeInTheDocument()
    view.unmount()
  }, 30_000)


  it('coerces workspace scope to personal when workspace context becomes personal', async () => {
    mocks.listAgentSessions.mockResolvedValue([
      session({ id: 'ws-s1', title: 'Workspace Session', workspaceId: 'ws1' }),
    ])
    const { view } = mountPanel()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Session history' }))
    expect(screen.getByRole('button', { name: 'Workspace' })).toBeInTheDocument()

    mocks.workspace = {
      active: null,
      defaultWorkspaceName: 'Personal Space',
      workspaces: [],
      setActive: vi.fn(),
    }
    view.rerender(<>{mocks.panelConfig!.render(mocks.api)}</>)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Session history' }))
    await flush()

    expect(screen.queryByRole('button', { name: 'Workspace' })).not.toBeInTheDocument()
    expect(
      screen.getByText('Start a personal session. It stays with you in every workspace.'),
    ).toBeInTheDocument()
    view.unmount()
  })

  it('handles personal context, remote/local fetch failures, empty states, and New session errors', async () => {
    mocks.workspace = {
      active: null,
      defaultWorkspaceName: 'Personal Space',
      workspaces: [],
      setActive: vi.fn(),
    }
    mocks.listAgentSessions.mockRejectedValueOnce(new Error('remote failed'))
    mocks.readCache.mockRejectedValueOnce(new Error('cache failed'))
    mocks.listLocalAgentSessions.mockRejectedValueOnce(new Error('local failed'))
    const localNew = session({
      id: 'p1',
      title: '',
      workspaceId: null,
      localOnly: true,
      pendingAction: 'create',
    })
    mocks.buildLocalAgentSession.mockReturnValueOnce(localNew)
    mocks.saveLocalAgentSession.mockRejectedValueOnce(new Error('save failed'))

    const { view } = mountPanel()
    await flush()
    expect(screen.getByText('What should Sidekick do?')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Session history' }))
    await flush()
    expect(screen.queryByRole('button', { name: 'Workspace' })).not.toBeInTheDocument()
    expect(
      screen.getByText('Start a personal session. It stays with you in every workspace.'),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'All' }))
    expect(
      screen.getByText('Nothing yet. Create a session and it will show up here.'),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Personal' }))

    const newButtons = screen.getAllByRole('button', { name: 'New session' })
    fireEvent.click(newButtons[newButtons.length - 1])
    await flush()
    expect(mocks.buildLocalAgentSession).toHaveBeenCalledWith({
      title: 'New session',
      workspaceId: null,
    })
    expect(screen.getByText('Agent session')).toBeInTheDocument()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('agent', 'p1', 'upsert')
    view.unmount()
  })

  it('sends from the session history composer in personal scope with title fallbacks', async () => {
    mocks.workspace = {
      active: null,
      defaultWorkspaceName: 'Personal Space',
      workspaces: [],
      setActive: vi.fn(),
    }
    const first = session({
      id: 'ps1',
      title: '',
      workspaceId: null,
      updatedAt: '2026-01-05T00:00:00.000Z',
    })
    const second = session({
      id: 'ps2',
      title: 'Second',
      workspaceId: null,
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    mocks.listAgentSessions.mockResolvedValue([first, second])
    const freshLocal = session({
      id: 'ps1',
      title: '',
      workspaceId: null,
      localOnly: true,
      pendingAction: 'create',
    })
    mocks.buildLocalAgentSession.mockReturnValueOnce(freshLocal)

    const { view } = mountPanel()
    await flush()
    expect(screen.getByText('Agent session')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Session history' }))
    await flush()
    expect(screen.getByRole('button', { name: 'overflow-ps1' })).toHaveAttribute(
      'title',
      'Untitled session',
    )
    expect(screen.getByText('Untitled session')).toBeInTheDocument()

    const sessionInput = screen.getByPlaceholderText(
      'Start a new session — ask Sidekick or type / for commands…',
    )
    invokeOnClick(screen.getByRole('button', { name: 'Start session' }))
    fireEvent.change(sessionInput, { target: { value: 'Session send' } })
    fireEvent.keyDown(sessionInput, { key: 'Enter', shiftKey: true })
    fireEvent.keyDown(sessionInput, { key: 'a' })
    expect(mocks.runAgentTurn).not.toHaveBeenCalled()
    fireEvent.keyDown(sessionInput, { key: 'Enter', shiftKey: false })
    await flush()
    expect(mocks.createAgentSession).toHaveBeenCalledWith({
      data: { id: 'ps1', title: 'New session', workspaceId: null },
    })
    expect(mocks.runAgentTurn).toHaveBeenCalledWith({
      data: { sessionId: 'ps1', content: 'Session send' },
    })

    expect(mocks.runAgentTurn).toHaveBeenCalledTimes(1)
    view.unmount()
  })

  it('shows loading sessions, workspace empty copy, and starts a session from the tabs bar', async () => {
    const pendingSessions = deferred<AnyRow[]>()
    mocks.listAgentSessions.mockReturnValueOnce(pendingSessions.promise)

    const { view } = mountPanel()
    fireEvent.click(screen.getByRole('button', { name: 'Session history' }))
    expect(screen.getByText('Loading sessions…')).toBeInTheDocument()
    await act(async () => {
      pendingSessions.resolve([])
    })
    await flush()
    expect(
      screen.getByText(
        'Start a session for this workspace. Anything you write is available to your external agents too.',
      ),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'New' }))
    await flush()
    expect(mocks.buildLocalAgentSession).toHaveBeenCalledWith({
      title: 'New session',
      workspaceId: 'ws1',
    })
    expect(screen.getByPlaceholderText('Ask Sidekick to do anything, or type / for commands…')).toBeInTheDocument()
    view.unmount()
  })

  it('handles signed-out session refresh, remote refresh failures, and cancelled hydration', async () => {
    mocks.listLocalAgentSessions.mockResolvedValueOnce([
      session({ id: 's1', title: '', workspaceId: 'ws1' }),
    ])
    mocks.listLocalAgentMessages.mockRejectedValueOnce(new Error('local messages failed'))
    const signedOut = mountPanel({ signedIn: false })
    await flush()
    expect(screen.getByText('Sign in to chat with your workspace agent.')).toBeInTheDocument()
    expect(mocks.listAgentSessions).not.toHaveBeenCalled()
    expect(mocks.listAgentMessages).not.toHaveBeenCalled()
    signedOut.view.unmount()

    mocks.listAgentSessions.mockResolvedValueOnce([
      session({ id: 's1', title: 'Refresh Fail', workspaceId: 'ws1' }),
    ])
    mocks.listAgentMessages.mockRejectedValueOnce(new Error('refresh failed'))
    const signedIn = mountPanel()
    await flush()
    expect(screen.getByText('Refresh Fail')).toBeInTheDocument()
    signedIn.view.unmount()

    const pending = deferred<AnyRow[]>()
    mocks.listAgentSessions.mockReturnValueOnce(pending.promise)
    const cancelled = mountPanel()
    await flush()
    cancelled.view.unmount()
    await act(async () => {
      pending.resolve([])
    })
    await flush()
  })

  it('polls active sessions, handles sync events, and covers local-only and missing sessions', async () => {
    const live = session({ id: 's1', title: 'Live', workspaceId: 'ws1', localOnly: false })
    const localOne = message({ id: 'l1', sessionId: 's1', content: 'local one' })
    const localTwo = message({ id: 'l2', sessionId: 's1', content: 'local two' })
    const remoteOne = message({ id: 'r1', sessionId: 's1', content: 'remote one' })
    mocks.listAgentSessions.mockResolvedValue([live])
    mocks.listLocalAgentMessages.mockResolvedValue([localOne])
    mocks.listAgentMessages.mockRejectedValueOnce(new Error('first refresh failed'))

    const { view } = mountPanel()
    await flush()
    expect(screen.getByText('local one')).toBeInTheDocument()
    mocks.listAgentMessages.mockResolvedValue([remoteOne])

    const poll = mocks.intervalCallbacks.at(-1)!
    await act(async () => {
      poll()
    })
    await flush()
    expect(screen.getByText('remote one')).toBeInTheDocument()

    mocks.listLocalAgentMessages.mockResolvedValueOnce([localTwo])
    mocks.listAgentMessages.mockResolvedValueOnce([remoteOne])
    await act(async () => {
      poll()
    })
    await flush()
    expect(screen.getByText('local two')).toBeInTheDocument()

    mocks.listLocalAgentMessages.mockRejectedValueOnce(new Error('poll local failed'))
    mocks.listAgentMessages.mockRejectedValueOnce(new Error('poll remote failed'))
    await act(async () => {
      poll()
    })
    await flush()
    expect(screen.getByText('remote one')).toBeInTheDocument()

    // Sync events ignore non-agent details and refresh matching active sessions.
    const initialCalls = mocks.listAgentSessions.mock.calls.length
    await act(async () => {
      window.dispatchEvent(new CustomEvent('kylrix-local-synced', { detail: null }))
      window.dispatchEvent(
        new CustomEvent('kylrix-local-synced', { detail: { kind: 'note', id: 's1' } }),
      )
    })
    expect(mocks.listAgentSessions).toHaveBeenCalledTimes(initialCalls)

    const remoteCalls = mocks.listAgentMessages.mock.calls.length
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent('kylrix-local-synced', { detail: { kind: 'agent', id: 's1' } }),
      )
    })
    await flush()
    expect(mocks.listAgentMessages.mock.calls.length).toBeGreaterThan(remoteCalls)

    // Replace sessions with another id, then trigger active-id sync and polling.
    const other = session({ id: 'other', title: 'Other', workspaceId: 'ws1' })
    mocks.listAgentSessions.mockResolvedValue([other])
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent('kylrix-local-synced', { detail: { kind: 'agent', id: 'x' } }),
      )
    })
    await flush()
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent('kylrix-local-synced', { detail: { kind: 'agent', id: 's1' } }),
      )
    })
    await flush()
    await act(async () => {
      poll()
    })
    await flush()

    // Restore a local-only active session and poll it.
    const localOnly = session({ ...live, localOnly: true })
    mocks.listAgentSessions.mockResolvedValue([localOnly])
    mocks.listLocalAgentMessages.mockResolvedValue([localTwo])
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent('kylrix-local-synced', { detail: { kind: 'agent', id: 'other' } }),
      )
    })
    await flush()
    const remoteCountBeforeLocalOnly = mocks.listAgentMessages.mock.calls.length
    await act(async () => {
      poll()
    })
    await flush()
    expect(mocks.listAgentMessages).toHaveBeenCalledTimes(remoteCountBeforeLocalOnly)

    // Empty sync fetch keeps the current state.
    mocks.listAgentSessions.mockResolvedValue([])
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent('kylrix-local-synced', { detail: { kind: 'agent', id: 'other' } }),
      )
    })
    await flush()
    view.unmount()
  })

  it('abandons polling pulls when unmounted after local or remote awaits', async () => {
    const live = session({ id: 's1', title: 'Poll Cancel', workspaceId: 'ws1' })
    mocks.listAgentSessions.mockResolvedValue([live])
    const first = mountPanel()
    await flush()
    const pendingLocal = deferred<AnyRow[]>()
    mocks.listLocalAgentMessages.mockReturnValueOnce(pendingLocal.promise)
    const poll = mocks.intervalCallbacks.at(-1)!
    act(() => {
      poll()
    })
    first.view.unmount()
    await act(async () => {
      pendingLocal.resolve([])
    })
    await flush()

    const second = mountPanel()
    await flush()
    const pendingRemote = deferred<AnyRow[]>()
    mocks.listLocalAgentMessages.mockResolvedValueOnce([])
    mocks.listAgentMessages.mockReturnValueOnce(pendingRemote.promise)
    const pollTwo = mocks.intervalCallbacks.at(-1)!
    act(() => {
      pollTwo()
    })
    await flush()
    second.view.unmount()
    await act(async () => {
      pendingRemote.resolve([])
    })
    await flush()
  })

  it('covers signed-in chat close wiring and the session composer button', async () => {
    mocks.listAgentSessions.mockResolvedValue([])
    const { view, onClose } = mountPanel()
    await flush()
    const close = screen.getByRole('button', { name: 'Close agent sessions' })
    fireEvent.click(close)
    expect(mocks.api.close).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
    view.unmount()
  })

  it('registers the panel, wires close results, and renders the signed-out fallback', async () => {
    const onClose = vi.fn()
    const closed = render(
      <WorkspaceCopilotPanel open={false} signedIn={false} onClose={onClose} />,
    )
    const panel = mocks.panelConfig!
    expect(panel).toMatchObject({
      key: 'agent',
      width: 520,
      presentation: 'bottom',
      mobileHeight: 60,
    })
    expect(panel.onClose).toBe(onClose)
    const closedView = render(<>{panel.render(mocks.api)}</>)
    await flush()
    expect(screen.getByText('Sign in to chat with your workspace agent.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close agent sessions' }))
    expect(mocks.api.close).toHaveBeenCalledWith(undefined)
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(mocks.listLocalAgentSessions).not.toHaveBeenCalled()
    closedView.unmount()
    closed.unmount()

    const opened = mountPanel({ open: true, signedIn: false })
    await flush()
    expect(mocks.listLocalAgentSessions).toHaveBeenCalledTimes(1)
    expect(mocks.listAgentSessions).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Close agent sessions' }))
    expect(opened.onClose).toHaveBeenCalledTimes(1)
    opened.view.unmount()
  })

  it('hydrates merged sessions and renders every message and source variant', async () => {
    const pinned = session({
      id: 's1',
      title: 'Pinned Session',
      harness: 'claude-code',
      isPinned: true,
      updatedAt: '2026-01-05T00:00:00.000Z',
    })
    const remoteTwo = session({
      id: 's2',
      title: 'Remote Two',
      harness: null,
      updatedAt: '2026-01-04T00:00:00.000Z',
      workspaceId: 'ws1',
    })
    const pendingDeleteRemote = session({
      id: 's3',
      title: 'Pending Delete',
      workspaceId: 'ws1',
    })
    const localTwo = session({
      id: 's2',
      title: 'Local Override',
      harness: null,
      updatedAt: '2026-01-06T00:00:00.000Z',
      workspaceId: 'ws1',
      localOnly: true,
    })
    const localFour = session({
      id: 's4',
      title: 'Local Four',
      harness: 'weird-harness',
      updatedAt: null,
      workspaceId: 'ws1',
      localOnly: true,
      pendingAction: 'create',
    })
    const localPersonal = session({
      id: 's5',
      title: '',
      harness: null,
      workspaceId: null,
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    const localDeleted = session({
      id: 's6',
      title: 'Deleted Local',
      workspaceId: 'ws1',
      pendingDelete: true,
    })
    mocks.listAgentSessions.mockResolvedValue([pinned, remoteTwo, pendingDeleteRemote])
    mocks.listLocalAgentSessions.mockResolvedValue([
      localTwo,
      { ...pendingDeleteRemote, pendingDelete: true },
      localFour,
      localPersonal,
      localDeleted,
    ])
    mocks.listLocalAgentMessages.mockResolvedValue([
      message({
        id: 'p1',
        sessionId: 's1',
        role: 'user',
        content: 'Queued local',
        source: 'kylrix-web-offline',
        author: null,
        createdAt: '2026-01-05T10:00:04.000Z',
        pendingSend: true,
      }),
    ])
    mocks.listAgentMessages.mockResolvedValue([
      message({
        id: 'm1',
        content: '  Hello   world  ',
        source: 'kylrix',
        author: 'Alice',
        createdAt: '2026-01-05T10:00:00.000Z',
        toolCalls: [{ name: 'list_goals', status: 'success', arguments: { q: 'x' }, durationMs: 5 }],
      }),
      message({
        id: 'm2',
        role: 'system',
        content: 'System note',
        source: null,
        createdAt: '2026-01-05T10:00:01.000Z',
      }),
      message({
        id: 'm3',
        role: 'tool',
        content: 'Tool note',
        source: 'mcp',
        createdAt: '2026-01-05T10:00:02.000Z',
      }),
      message({
        id: 'm4',
        content: 'Unknown source reply',
        source: 'weird',
        author: null,
        createdAt: '2026-01-05T10:00:03.000Z',
        toolCalls: [],
      }),
      message({
        id: 'm5',
        content: 'No source',
        source: null,
        author: null,
        createdAt: null,
      }),
      message({
        id: 'm6',
        role: 'user',
        content: 'User note',
        source: 'kylrix-web',
        author: null,
        createdAt: '2026-01-05T10:00:05.000Z',
      }),
      message({
        id: 'm7',
        content: 'No source two',
        source: null,
        author: null,
        createdAt: null,
      }),
    ])

    const { view } = mountPanel()
    await flush()

    expect(mocks.writeCache).toHaveBeenCalledWith('agent-sessions', [
      pinned,
      remoteTwo,
      pendingDeleteRemote,
    ])
    expect(screen.getByText('Pinned Session')).toBeInTheDocument()
    const rendered = screen.getAllByTestId('markdown').map((node) => node.textContent)
    expect(rendered).toContain('  Hello   world  ')
    expect(screen.getByText('System note')).toBeInTheDocument()
    expect(screen.getByText('Tool note')).toBeInTheDocument()
    expect(screen.getByText('Unknown source reply')).toBeInTheDocument()
    expect(screen.getByText('Kylrix · Alice')).toBeInTheDocument()
    expect(screen.getByText('weird')).toBeInTheDocument()
    expect(screen.getByText('Waiting to sync…')).toBeInTheDocument()
    expect(screen.getByTestId('tool-calls')).toHaveAttribute('data-count', '1')

    // Slash menu filters, handles spaces, and inserts the chosen command.
    const input = screen.getByPlaceholderText('Ask Sidekick to do anything, or type / for commands…')
    fireEvent.change(input, { target: { value: '/' } })
    expect(screen.getByRole('button', { name: /Create an idea or note/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Create an idea or note/ }))
    expect(input).toHaveValue('/idea ')
    fireEvent.change(input, { target: { value: '/goal' } })
    fireEvent.click(screen.getByRole('button', { name: /Create a goal/ }))
    expect(input).toHaveValue('/goal ')
    fireEvent.change(input, { target: { value: '/zzz' } })
    expect(screen.queryByRole('button', { name: /Create a goal/ })).not.toBeInTheDocument()
    fireEvent.change(input, { target: { value: '/idea with space' } })
    expect(screen.queryByRole('button', { name: /Create an idea or note/ })).not.toBeInTheDocument()

    // Command chips update the input too.
    fireEvent.change(input, { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: '/vault' }))
    expect(input).toHaveValue('/vault')

    // Shift+Enter does not send, plain Enter is handled elsewhere.
    mocks.runAgentTurn.mockResolvedValue(undefined)
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true })
    expect(mocks.runAgentTurn).not.toHaveBeenCalled()
    view.unmount()
  })
})
