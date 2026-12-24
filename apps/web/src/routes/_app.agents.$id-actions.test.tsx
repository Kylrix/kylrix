import { act, fireEvent, render, screen } from '@testing-library/react'

import type { ReactNode } from 'react'

import { beforeEach, describe, expect, it, vi } from 'vitest'

const RouteComponent = (Route as any).component

const mocks = vi.hoisted(() => ({
  loaderData: {
    signedIn: true,
    sessionId: 's1',
    messages: [] as any[],
    session: null as any,
    handoff: null as any,
    offline: false,
    fromServer: false,
  },
  params: { id: 's1' },
  shellUser: { id: 'u1' } as { id: string } | null,
  liveSession: null as any,
  onlineTick: 0,
  msgCounter: 0,
  cpCounter: 0,
  navigate: vi.fn(),
  openShare: vi.fn(),
  shareConfig: null as any,
  overflowProps: null as any,
  toolCallProps: null as any,
  markdownEditorProps: null as any,
  redirectResult: null as any,
  readCacheSync: vi.fn(),
  readCacheEntry: vi.fn(),
  writeCache: vi.fn(),
  getLocalAgentSession: vi.fn(),
  listLocalAgentMessages: vi.fn(),
  listLocalAgentCheckpoints: vi.fn(),
  saveLocalAgentSession: vi.fn(),
  deleteLocalAgentSession: vi.fn(),
  saveLocalAgentMessage: vi.fn(),
  saveLocalAgentCheckpoint: vi.fn(),
  deleteLocalAgentCheckpoint: vi.fn(),
  buildLocalAgentSession: vi.fn(),
  buildPendingAgentUpdate: vi.fn(),
  buildPendingAgentDelete: vi.fn(),
  buildLocalAgentMessage: vi.fn(),
  buildLocalAgentCheckpoint: vi.fn(),
  cancelPending: vi.fn(),
  enqueuePending: vi.fn(),
  nudgeSync: vi.fn(),
  useLiveObjectRow: vi.fn(),
  useOnlineTick: vi.fn(),
  useShellSession: vi.fn(),
  useShareSidebar: vi.fn(),
  useNavigate: vi.fn(),
  addAgentCheckpoint: vi.fn(),
  createAgentSession: vi.fn(),
  deleteAgentSession: vi.fn(),
  getAgentSession: vi.fn(),
  getAgentSessionHandoff: vi.fn(),
  getPublicAgentSession: vi.fn(),
  listAgentMessages: vi.fn(),
  runAgentTurn: vi.fn(),
  setAgentMessagePublic: vi.fn(),
  setAgentSessionPublic: vi.fn(),
  updateAgentSession: vi.fn(),
  getCurrentSession: vi.fn(),
  getShellState: vi.fn(),
  pageHead: vi.fn((args: any) => ({ kind: 'page', args })),
  plainExcerpt: vi.fn((text: any, fallback: any) => text || fallback),
  ogImageUrl: vi.fn((args: any) => ({ kind: 'image', args })),
  formatTimeLabel: vi.fn((value?: string) => (value ? `time:${value}` : '')),
  isCiphertext: vi.fn((value?: string) => value === 'cipher'),
  redirect: vi.fn((args: any) => ({ redirect: args })),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({
    path,
    ...config,
    useLoaderData: () => mocks.loaderData,
    useParams: () => mocks.params,
  }),
  Link: ({
    to,
    params,
    children,
    ...rest
  }: {
    to: string
    params?: Record<string, unknown>
    children: ReactNode
    [key: string]: unknown
  }) => (
    <a href={params ? `${to.replace('$id', String(params.id))}` : to} {...rest}>
      {children}
    </a>
  ),
  redirect: (args: any) => mocks.redirect(args),
  useNavigate: () => mocks.useNavigate(),
}))

vi.mock('../lib/site-meta', () => ({
  ogImageUrl: mocks.ogImageUrl,
  pageHead: mocks.pageHead,
  plainExcerpt: mocks.plainExcerpt,
}))

vi.mock('../components/context-menu/ObjectOverflowButton', () => ({
  ObjectOverflowButton: (props: any) => {
    mocks.overflowProps = props
    return (
      <button
        type="button"
        aria-label="overflow"
        disabled={Boolean(props.disabled)}
        onClick={() => void props.onDelete()}
      >
        overflow
      </button>
    )
  },
}))

vi.mock('../components/shell/PageHeader', () => ({
  PageHeader: ({ title, description }: { title: string; description: string }) => (
    <div data-testid="page-header">
      <h1>{title}</h1>
      <p>{description}</p>
    </div>
  ),
  EmptyState: ({
    icon,
    title,
    description,
    action,
  }: {
    icon?: ReactNode
    title: string
    description: string
    action?: ReactNode
  }) => (
    <div data-testid="empty-state">
      {icon}
      <h2>{title}</h2>
      <p>{description}</p>
      {action}
    </div>
  ),
}))

vi.mock('../components/auth/SignInButton', () => ({
  SignInButton: () => <button type="button">Sign in</button>,
}))

vi.mock('../components/shell/ShellSessionProvider', () => ({
  useShellSession: () => mocks.useShellSession(),
}))

vi.mock('../lib/local-first/shell-store', () => ({
  getShellState: mocks.getShellState,
}))

vi.mock('../lib/local-first/freshness', () => ({
  LOCAL_FIRST_TTL_MS: 60_000,
}))

vi.mock('../components/share/ShareSidebarProvider', () => ({
  useShareSidebar: () => ({ openShare: mocks.openShare }),
}))

vi.mock('../lib/format', () => ({
  formatTimeLabel: mocks.formatTimeLabel,
  isCiphertext: mocks.isCiphertext,
}))

vi.mock('../lib/offline/agent-store', () => ({
  buildLocalAgentCheckpoint: mocks.buildLocalAgentCheckpoint,
  buildLocalAgentMessage: mocks.buildLocalAgentMessage,
  buildPendingAgentDelete: mocks.buildPendingAgentDelete,
  buildPendingAgentUpdate: mocks.buildPendingAgentUpdate,
  deleteLocalAgentCheckpoint: mocks.deleteLocalAgentCheckpoint,
  deleteLocalAgentSession: mocks.deleteLocalAgentSession,
  getLocalAgentSession: mocks.getLocalAgentSession,
  listLocalAgentCheckpoints: mocks.listLocalAgentCheckpoints,
  listLocalAgentMessages: mocks.listLocalAgentMessages,
  saveLocalAgentCheckpoint: mocks.saveLocalAgentCheckpoint,
  saveLocalAgentMessage: mocks.saveLocalAgentMessage,
  saveLocalAgentSession: mocks.saveLocalAgentSession,
}))

vi.mock('../lib/offline/online', () => ({
  useOnlineTick: () => mocks.useOnlineTick(),
}))

vi.mock('../lib/local-first/queue', () => ({
  cancelPending: mocks.cancelPending,
  enqueuePending: mocks.enqueuePending,
}))

vi.mock('../lib/local-first/sync', () => ({
  nudgeSync: mocks.nudgeSync,
}))

vi.mock('../lib/local-first/hooks', () => ({
  useLiveObjectRow: (...args: any[]) => {
    mocks.useLiveObjectRow(...args)
    return mocks.liveSession
  },
}))

vi.mock('../lib/offline/store', () => ({
  readCacheEntry: mocks.readCacheEntry,
  readCacheSync: mocks.readCacheSync,
  writeCache: mocks.writeCache,
}))

vi.mock('../server/agents', () => ({
  addAgentCheckpoint: mocks.addAgentCheckpoint,
  createAgentSession: mocks.createAgentSession,
  deleteAgentSession: mocks.deleteAgentSession,
  getAgentSession: mocks.getAgentSession,
  getAgentSessionHandoff: mocks.getAgentSessionHandoff,
  getPublicAgentSession: mocks.getPublicAgentSession,
  listAgentMessages: mocks.listAgentMessages,
  runAgentTurn: mocks.runAgentTurn,
  setAgentMessagePublic: mocks.setAgentMessagePublic,
  setAgentSessionPublic: mocks.setAgentSessionPublic,
  updateAgentSession: mocks.updateAgentSession,
}))

vi.mock('../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))

vi.mock('../components/markdown/MarkdownContent', () => ({
  MarkdownContent: ({ content, className }: { content: string; className: string }) => (
    <div data-testid="markdown-content" className={className}>
      {content}
    </div>
  ),
}))

vi.mock('../components/markdown/MarkdownEditor', () => ({
  MarkdownEditor: (props: any) => {
    mocks.markdownEditorProps = props
    return (
      <textarea
        aria-label={props.placeholder}
        placeholder={props.placeholder}
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
        onKeyDown={props.onKeyDown}
      />
    )
  },
}))

vi.mock('../components/agents/ToolCallCard', () => ({
  ToolCallList: (props: any) => {
    mocks.toolCallProps = props
    return <div data-testid="tool-calls">{props.calls.length}</div>
  },
}))

import { Route } from './_app.agents.$id'

const flush = async () => {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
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

const makeSession = (overrides: Record<string, any> = {}) => ({
  id: 's1',
  title: 'Session title',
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
  role: 'assistant',
  content: 'Hello there',
  source: 'kylrix-sidekick',
  author: null,
  createdAt: '2026-01-03T00:00:00.000Z',
  isPublic: false,
  ...overrides,
})

const makeBrief = (overrides: Record<string, any> = {}) => ({
  summary: 'Brief summary',
  next: 'Next step',
  blockers: [] as string[],
  open: [] as string[],
  checkpointCount: 1,
  ...overrides,
})

const makeCheckpoint = (overrides: Record<string, any> = {}) => ({
  id: 'cp-remote',
  seq: 2,
  kind: 'decision',
  harness: 'claude',
  title: 'Chose approach',
  summary: 'We chose the local-first path',
  ...overrides,
})

const makeHandoff = (overrides: Record<string, any> = {}) => ({
  brief: makeBrief(),
  checkpoints: [makeCheckpoint()],
  markdown: '# Handoff markdown',
  ...overrides,
})

const resetDefaults = () => {
  mocks.loaderData = {
    signedIn: true,
    sessionId: 's1',
    messages: [],
    session: null,
    handoff: null,
    offline: false,
    fromServer: false,
  }
  mocks.params = { id: 's1' }
  mocks.shellUser = { id: 'u1' }
  mocks.liveSession = null
  mocks.onlineTick = 0
  mocks.msgCounter = 0
  mocks.cpCounter = 0
  mocks.shareConfig = null
  mocks.overflowProps = null
  mocks.toolCallProps = null
  mocks.markdownEditorProps = null
  mocks.redirectResult = null

  mocks.readCacheSync.mockReset().mockReturnValue(null)
  mocks.readCacheEntry.mockReset().mockResolvedValue(null)
  mocks.writeCache.mockReset().mockResolvedValue(undefined)
  mocks.getLocalAgentSession.mockReset().mockResolvedValue(null)
  mocks.listLocalAgentMessages.mockReset().mockResolvedValue([])
  mocks.listLocalAgentCheckpoints.mockReset().mockResolvedValue([])
  mocks.saveLocalAgentSession.mockReset().mockResolvedValue(undefined)
  mocks.deleteLocalAgentSession.mockReset().mockResolvedValue(undefined)
  mocks.saveLocalAgentMessage.mockReset().mockResolvedValue(undefined)
  mocks.saveLocalAgentCheckpoint.mockReset().mockResolvedValue(undefined)
  mocks.deleteLocalAgentCheckpoint.mockReset().mockResolvedValue(undefined)
  mocks.buildLocalAgentSession.mockReset().mockImplementation((input: any) => ({
    id: `built-${++mocks.msgCounter}`,
    title: input.title ?? 'New session',
    harness: 'kylrix',
    status: 'active',
    isPinned: false,
    isPublic: false,
    workspaceId: input.workspaceId ?? null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    localOnly: true,
    pendingAction: 'create',
  }))
  mocks.buildPendingAgentUpdate.mockReset().mockImplementation((session: any, patch: any) => ({
    ...session,
    ...patch,
    localOnly: true,
    pendingAction: session.pendingAction === 'create' ? 'create' : 'update',
  }))
  mocks.buildPendingAgentDelete.mockReset().mockImplementation((session: any) => ({
    ...session,
    localOnly: true,
    pendingDelete: true,
  }))
  mocks.buildLocalAgentMessage.mockReset().mockImplementation((sessionId: string, content: string) => ({
    id: `lm-${++mocks.msgCounter}`,
    sessionId,
    role: 'user',
    content,
    source: 'kylrix-web-offline',
    author: null,
    createdAt: '2026-01-04T00:00:00.000Z',
    localOnly: true,
    pendingSend: true,
  }))
  mocks.buildLocalAgentCheckpoint.mockReset().mockImplementation((sessionId: string, input: any) => ({
    id: `lc-${++mocks.cpCounter}`,
    sessionId,
    summary: input.summary,
    next: input.next,
    kind: input.kind,
    createdAt: '2026-01-04T00:00:00.000Z',
    localOnly: true,
  }))
  mocks.cancelPending.mockReset().mockResolvedValue(undefined)
  mocks.enqueuePending.mockReset().mockResolvedValue(undefined)
  mocks.nudgeSync.mockReset()
  mocks.useLiveObjectRow.mockReset()
  mocks.useOnlineTick.mockReset().mockImplementation(() => mocks.onlineTick)
  mocks.useShellSession.mockReset().mockImplementation(() => ({ user: mocks.shellUser }))
  mocks.useShareSidebar.mockReset().mockReturnValue({ openShare: mocks.openShare })
  mocks.useNavigate.mockReset().mockReturnValue(mocks.navigate)
  mocks.navigate.mockReset().mockResolvedValue(undefined)
  mocks.openShare.mockReset().mockImplementation((config: any) => {
    mocks.shareConfig = config
  })

  mocks.addAgentCheckpoint.mockReset().mockResolvedValue(undefined)
  mocks.createAgentSession.mockReset().mockResolvedValue(undefined)
  mocks.deleteAgentSession.mockReset().mockResolvedValue(undefined)
  mocks.getAgentSession.mockReset().mockResolvedValue(null)
  mocks.getAgentSessionHandoff.mockReset().mockResolvedValue(null)
  mocks.getPublicAgentSession.mockReset().mockResolvedValue(null)
  mocks.listAgentMessages.mockReset().mockResolvedValue([])
  mocks.runAgentTurn.mockReset().mockResolvedValue(undefined)
  mocks.setAgentMessagePublic.mockReset().mockResolvedValue(undefined)
  mocks.setAgentSessionPublic.mockReset().mockResolvedValue(undefined)
  mocks.updateAgentSession.mockReset().mockResolvedValue(undefined)
  mocks.getCurrentSession.mockReset().mockResolvedValue({ id: 'u1' })
  mocks.getShellState.mockReset().mockReturnValue({ user: { id: 'u1' } })

  mocks.pageHead.mockReset().mockImplementation((args: any) => ({ kind: 'page', args }))
  mocks.plainExcerpt
    .mockReset()
    .mockImplementation((text: any, fallback: any) => text || fallback)
  mocks.ogImageUrl.mockReset().mockImplementation((args: any) => ({ kind: 'image', args }))
  mocks.formatTimeLabel
    .mockReset()
    .mockImplementation((value?: string) => (value ? `time:${value}` : ''))
  mocks.isCiphertext.mockReset().mockImplementation((value?: string) => value === 'cipher')
  mocks.redirect.mockReset().mockImplementation((args: any) => {
    mocks.redirectResult = { redirect: args }
    return mocks.redirectResult
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  resetDefaults()
  Element.prototype.scrollIntoView = vi.fn()
})

describe('agent session actions and composer', () => {
  const freshCache = (session: any) =>
    mocks.readCacheEntry.mockImplementation((key: string) =>
      key === 'agent:session:s1'
        ? Promise.resolve({ items: [session], savedAt: new Date().toISOString() })
        : Promise.resolve(null),
    )

  it('treats signed-in cache read failures as misses', async () => {
    mocks.readCacheEntry.mockRejectedValue(new Error('cache failed'))
    const session = makeSession()
    mocks.loaderData = {
      signedIn: true,
      sessionId: 's1',
      session,
      handoff: null,
      offline: false,
      fromServer: true,
      messages: [makeMessage({ content: 'Still visible' })],
    }
    render(<RouteComponent />)
    await flush()
    expect(mocks.getAgentSession).toHaveBeenCalled()
    expect(screen.getByText('Still visible')).toBeInTheDocument()
  })

  it('saves titles, guards empty/same/busy blur, and toggles pin state', async () => {
    const session = makeSession({ title: 'Alpha' })
    mocks.loaderData = {
      signedIn: true,
      sessionId: 's1',
      session,
      handoff: null,
      offline: false,
      fromServer: true,
      messages: [],
    }
    freshCache(session)
    const view = render(<RouteComponent />)
    await flush()
    const input = screen.getByPlaceholderText('Session name')
    expect(input).toHaveValue('Alpha')

    fireEvent.change(input, { target: { value: '' } })
    fireEvent.blur(input)
    await flush()
    expect(mocks.saveLocalAgentSession).not.toHaveBeenCalled()

    fireEvent.change(input, { target: { value: 'Alpha' } })
    fireEvent.blur(input)
    await flush()
    expect(mocks.saveLocalAgentSession).not.toHaveBeenCalled()

    fireEvent.change(input, { target: { value: 'Beta' } })
    fireEvent.keyDown(input, { key: 'a' })
    expect(mocks.saveLocalAgentSession).not.toHaveBeenCalled()

    input.focus()
    fireEvent.keyDown(input, { key: 'Enter' })
    await flush()
    expect(mocks.saveLocalAgentSession).toHaveBeenCalledWith(
      expect.objectContaining({ id: 's1', title: 'Beta', pendingAction: 'update' }),
    )
    await flush()
    expect(mocks.updateAgentSession).toHaveBeenCalledWith({
      data: { id: 's1', title: 'Beta', isPinned: false },
    })
    expect(screen.getByPlaceholderText('Session name')).toHaveValue('Beta')

    // busy guard while a title save is in flight
    const pendingSave = deferred<void>()
    mocks.saveLocalAgentSession.mockReturnValueOnce(pendingSave.promise)
    fireEvent.change(input, { target: { value: 'Gamma' } })
    fireEvent.blur(input)
    await flush()
    fireEvent.change(input, { target: { value: 'Delta' } })
    fireEvent.blur(input)
    await flush()
    expect(mocks.saveLocalAgentSession).toHaveBeenCalledTimes(2)
    pendingSave.resolve()
    await flush()

    const pinButton = screen.getByRole('button', { name: 'Pin session' })
    fireEvent.click(pinButton)
    await flush()
    expect(mocks.saveLocalAgentSession).toHaveBeenCalledWith(
      expect.objectContaining({ isPinned: true, pendingAction: 'update' }),
    )
    await flush()
    const unpinButton = screen.getByRole('button', { name: 'Unpin session' })
    fireEvent.click(unpinButton)
    await flush()
    expect(mocks.saveLocalAgentSession).toHaveBeenCalledWith(
      expect.objectContaining({ isPinned: false, pendingAction: 'update' }),
    )
    view.unmount()
  })

  it('updates previous-null session branches in local mode and opens session share config', async () => {
    const cachedSession = makeSession({ title: 'Local title', isPublic: false })
    mocks.shellUser = null
    mocks.readCacheEntry.mockImplementation((key: string) =>
      key === 'agent:session:s1'
        ? Promise.resolve({ items: [cachedSession] })
        : Promise.resolve(null),
    )
    const view = render(<RouteComponent />)
    await flush()
    const input = screen.getByPlaceholderText('Session name')
    fireEvent.change(input, { target: { value: 'Local renamed' } })
    fireEvent.blur(input)
    await flush()
    expect(mocks.saveLocalAgentSession).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Local renamed', localOnly: true, pendingAction: 'update' }),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Pin session' }))
    await flush()
    expect(mocks.saveLocalAgentSession).toHaveBeenCalledWith(
      expect.objectContaining({ isPinned: true }),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Share session publicly' }))
    expect(mocks.shareConfig).toMatchObject({
      resourceType: 'agent session',
      resourceId: 's1',
      title: 'Local renamed',
      isPublic: false,
    })
    const url = `${window.location.origin}/agents/session/s1`
    expect(await mocks.shareConfig.getShareUrl()).toBe(url)
    await flush()
    expect(await mocks.shareConfig.enableShare()).toBe(url)
    await flush()
    expect(await mocks.shareConfig.disableShare()).toBeUndefined()
    await flush()
    view.unmount()
  })

  it('returns existing session share URLs, handles untitled sessions, and message share flows', async () => {
    const session = makeSession({ title: 'Chat title', isPublic: true })
    const messageOne = makeMessage({ id: 'm1', content: 'First message', isPublic: false })
    const messageTwo = makeMessage({ id: 'm2', content: 'Second message', isPublic: false })
    mocks.loaderData = {
      signedIn: true,
      sessionId: 's1',
      session,
      handoff: null,
      offline: false,
      fromServer: true,
      messages: [messageOne, messageTwo],
    }
    freshCache(session)
    const view = render(<RouteComponent />)
    await flush()

    fireEvent.click(screen.getByRole('button', { name: 'Manage sharing' }))
    expect(mocks.shareConfig.title).toBe('Chat title')
    expect(mocks.shareConfig.isPublic).toBe(true)
    expect(await mocks.shareConfig.getShareUrl()).toBe(
      `${window.location.origin}/agents/session/s1`,
    )
    await mocks.shareConfig.enableShare()
    await mocks.shareConfig.disableShare()
    await flush()

    const shareButtons = screen.getAllByRole('button', { name: 'Share message publicly' })
    expect(shareButtons).toHaveLength(2)
    const pendingShare = deferred<void>()
    mocks.setAgentMessagePublic.mockReturnValueOnce(pendingShare.promise)
    fireEvent.click(shareButtons[0])
    const config = mocks.shareConfig
    expect(config).toMatchObject({
      resourceType: 'agent message',
      resourceId: 'm1',
      title: 'Chat title · message',
      isPublic: false,
    })
    const firstUrlPromise = config.getShareUrl()
    await flush()
    // second panel open and repeat share call are blocked while one is pending
    expect(shareButtons[0]).toBeDisabled()
    fireEvent.click(shareButtons[1])
    expect(mocks.shareConfig).toBe(config)
    pendingShare.resolve()
    expect(await firstUrlPromise).toBe(
      `${window.location.origin}/agents/chat/s1__m1`,
    )
    await flush()
    expect(mocks.setAgentMessagePublic).toHaveBeenCalledTimes(1)
    expect(mocks.setAgentMessagePublic).toHaveBeenCalledWith({
      data: { sessionId: 's1', messageId: 'm1', isPublic: true },
    })

    // once public, getShareUrl short-circuits and manage button appears
    fireEvent.click(screen.getByRole('button', { name: 'Manage message sharing' }))
    const manageConfig = mocks.shareConfig
    expect(manageConfig.title).toBe('Chat title · message')
    expect(manageConfig.isPublic).toBe(true)
    expect(await manageConfig.getShareUrl()).toBe(
      `${window.location.origin}/agents/chat/s1__m1`,
    )
    await manageConfig.enableShare()
    await manageConfig.disableShare()
    await flush()
    expect(mocks.setAgentMessagePublic).toHaveBeenCalledTimes(3)
    view.unmount()

    // untitled session uses fallback message panel title
    mocks.loaderData = {
      ...mocks.loaderData,
      session: makeSession({ title: '' }),
      messages: [makeMessage({ id: 'm3', content: 'Solo message' })],
    }
    freshCache(makeSession({ title: '' }))
    const untitled = render(<RouteComponent />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Share session publicly' }))
    expect(mocks.shareConfig.title).toBe('Untitled session')
    fireEvent.click(screen.getByRole('button', { name: 'Share message publicly' }))
    expect(mocks.shareConfig.title).toBe('Session message')
    await mocks.shareConfig.enableShare()
    await mocks.shareConfig.disableShare()
    await flush()
    untitled.unmount()
  })

  it('deletes local-create sessions and tombstones existing sessions', async () => {
    const session = makeSession({ title: 'Existing' })
    mocks.loaderData = {
      signedIn: true,
      sessionId: 's1',
      session,
      handoff: null,
      offline: false,
      fromServer: true,
      messages: [],
    }
    freshCache(session)
    const view = render(<RouteComponent />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'overflow' }))
    await flush()
    expect(mocks.buildPendingAgentDelete).toHaveBeenCalledWith(
      expect.objectContaining({ id: 's1', title: 'Existing' }),
    )
    expect(mocks.saveLocalAgentSession).toHaveBeenCalledWith(
      expect.objectContaining({ id: 's1', pendingDelete: true, localOnly: true }),
    )
    expect(mocks.enqueuePending).toHaveBeenCalledWith('agent', 's1', 'delete')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    expect(mocks.deleteLocalAgentSession).not.toHaveBeenCalled()
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/agents' })
    view.unmount()
    mocks.saveLocalAgentSession.mockClear()
    mocks.enqueuePending.mockClear()
    mocks.navigate.mockClear()

    const localCreate = makeSession({
      title: 'New local',
      localOnly: true,
      pendingAction: 'create',
      isPublic: false,
    })
    mocks.shellUser = null
    mocks.readCacheEntry.mockImplementation((key: string) =>
      key === 'agent:session:s1'
        ? Promise.resolve({ items: [localCreate] })
        : Promise.resolve(null),
    )
    mocks.deleteLocalAgentSession.mockRejectedValueOnce(new Error('local delete failed'))
    const localView = render(<RouteComponent />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'overflow' }))
    await flush()
    expect(mocks.deleteLocalAgentSession).toHaveBeenCalledWith('s1')
    expect(mocks.cancelPending).toHaveBeenCalledWith('agent', 's1')
    expect(mocks.saveLocalAgentSession).not.toHaveBeenCalled()
    expect(mocks.enqueuePending).not.toHaveBeenCalled()
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/agents' })
    localView.unmount()
  })

  it('sends online turns, refreshes thread, and reports online failures', async () => {
    const session = makeSession()
    mocks.loaderData = {
      signedIn: true,
      sessionId: 's1',
      session,
      handoff: null,
      offline: false,
      fromServer: true,
      messages: [],
    }
    freshCache(session)
    const remoteMessage = makeMessage({ id: 'rm', content: 'Remote reply' })
    const remoteHandoff = makeHandoff({ markdown: '# After turn' })
    mocks.runAgentTurn.mockResolvedValue(undefined)
    mocks.listAgentMessages.mockResolvedValue([remoteMessage])
    mocks.getAgentSessionHandoff.mockResolvedValue(remoteHandoff)
    vi.stubGlobal('navigator', undefined)
    try {
      const view = render(<RouteComponent />)
      await flush()
      mocks.writeCache.mockClear()
      const counts: Record<string, number> = {}
      mocks.writeCache.mockImplementation((key: string) => {
        counts[key] = (counts[key] ?? 0) + 1
        if (counts[key] === 1) return Promise.reject(new Error('cache write failed'))
        return Promise.resolve(undefined)
      })
      const editor = screen.getByPlaceholderText('Message this session')
      const sendButton = screen.getByRole('button', { name: 'Send message' })
      expect(sendButton).toBeDisabled()
      fireEvent.submit(editor.closest('form')!)
      await flush()
      expect(mocks.runAgentTurn).not.toHaveBeenCalled()

      fireEvent.change(editor, { target: { value: 'Hello agent' } })
      expect(sendButton).toBeEnabled()
      fireEvent.keyDown(editor, { key: 'a' })
      fireEvent.keyDown(editor, { key: 'Enter', shiftKey: true })
      await flush()
      expect(mocks.runAgentTurn).not.toHaveBeenCalled()

      fireEvent.keyDown(editor, { key: 'Enter' })
      await flush()
      await flush()
      expect(mocks.runAgentTurn).toHaveBeenCalledWith({
        data: { sessionId: 's1', content: 'Hello agent' },
      })
      expect(mocks.listAgentMessages).toHaveBeenCalledWith({ data: { sessionId: 's1' } })
      expect(mocks.getAgentSessionHandoff).toHaveBeenCalledWith({ data: { id: 's1' } })
      expect(screen.getByText('Remote reply')).toBeInTheDocument()
      expect(screen.queryByText('Hello agent')).not.toBeInTheDocument()
      expect(mocks.writeCache).toHaveBeenCalledWith('agent:messages:s1', [remoteMessage])
      expect(mocks.writeCache).toHaveBeenCalledWith('agent:handoff:s1', [remoteHandoff])
      view.unmount()
    } finally {
      vi.unstubAllGlobals()
    }

    // online failure logs and discards the optimistic message
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.stubGlobal('navigator', { onLine: true })
    mocks.runAgentTurn.mockReset().mockRejectedValue(new Error('run broke'))
    mocks.saveLocalAgentMessage.mockClear()
    try {
      const failed = render(<RouteComponent />)
      await flush()
      const editor = screen.getByPlaceholderText('Message this session')
      fireEvent.change(editor, { target: { value: 'Failing turn' } })
      fireEvent.submit(editor.closest('form')!)
      await flush()
      await flush()
      expect(errorSpy).toHaveBeenCalledWith('[agent-session] run failed', expect.any(Error))
      expect(mocks.saveLocalAgentMessage).not.toHaveBeenCalled()
      failed.unmount()
    } finally {
      errorSpy.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it('queues turns when offline, after a mid-turn disconnect, and for pending creates', async () => {
    const session = makeSession()
    mocks.loaderData = {
      signedIn: true,
      sessionId: 's1',
      session,
      handoff: null,
      offline: false,
      fromServer: true,
      messages: [],
    }
    freshCache(session)
    mocks.saveLocalAgentMessage.mockClear()
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const nav = { onLine: false }
    vi.stubGlobal('navigator', nav)
    try {
      const offlineView = render(<RouteComponent />)
      await flush()
      const editor = screen.getByPlaceholderText('Message this session')
      fireEvent.change(editor, { target: { value: 'Offline note' } })
      fireEvent.submit(editor.closest('form')!)
      await flush()
      expect(mocks.saveLocalAgentMessage).toHaveBeenCalled()
      expect(screen.getByText('Offline note')).toBeInTheDocument()
      offlineView.unmount()
      mocks.saveLocalAgentMessage.mockClear()

      // mid-turn disconnect falls through to the local queue
      nav.onLine = true
      mocks.runAgentTurn.mockReset().mockImplementation(() => {
        nav.onLine = false
        return Promise.reject(new Error('dropped'))
      })
      const dropView = render(<RouteComponent />)
      await flush()
      const dropEditor = screen.getByPlaceholderText('Message this session')
      fireEvent.change(dropEditor, { target: { value: 'Drop fallback' } })
      fireEvent.submit(dropEditor.closest('form')!)
      await flush()
      await flush()
      expect(errorSpy).not.toHaveBeenCalled()
      expect(mocks.saveLocalAgentMessage).toHaveBeenCalled()
      dropView.unmount()
      mocks.saveLocalAgentMessage.mockClear()

      // signed-in local-only create session queues instead of calling the server
      nav.onLine = true
      const localOnlySession = makeSession({
        title: 'Creating',
        localOnly: true,
        pendingAction: 'create',
      })
      mocks.loaderData = {
        ...mocks.loaderData,
        session: localOnlySession,
      }
      freshCache(localOnlySession)
      mocks.runAgentTurn.mockReset().mockResolvedValue(undefined)
      const createView = render(<RouteComponent />)
      await flush()
      const createEditor = screen.getByPlaceholderText('Message this session')
      fireEvent.change(createEditor, { target: { value: 'Pending create text' } })
      fireEvent.submit(createEditor.closest('form')!)
      await flush()
      expect(mocks.saveLocalAgentMessage).toHaveBeenCalled()
      expect(mocks.runAgentTurn).not.toHaveBeenCalled()
      createView.unmount()
      mocks.saveLocalAgentMessage.mockClear()

      // pendingSession create branch while server create is in flight
      mocks.loaderData = {
        ...mocks.loaderData,
        session,
      }
      freshCache(session)
      const createDeferred = deferred<void>()
      mocks.createAgentSession.mockReturnValueOnce(createDeferred.promise)
      mocks.getLocalAgentSession.mockResolvedValueOnce({
        ...session,
        localOnly: true,
        pendingAction: 'create',
      })
      const pendingView = render(<RouteComponent />)
      await flush()
      expect(mocks.createAgentSession).toHaveBeenCalled()
      const pendingEditor = screen.getByPlaceholderText('Message this session')
      fireEvent.change(pendingEditor, { target: { value: 'Pending create session' } })
      fireEvent.submit(pendingEditor.closest('form')!)
      await flush()
      expect(mocks.saveLocalAgentMessage).toHaveBeenCalled()
      createDeferred.resolve()
      await flush()
      pendingView.unmount()
    } finally {
      errorSpy.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it('handles failed post-turn refreshes and live updates without previous timestamps', async () => {
    const session = makeSession({ updatedAt: undefined as any })
    mocks.loaderData = {
      signedIn: true,
      sessionId: 's1',
      session,
      handoff: null,
      offline: false,
      fromServer: true,
      messages: [],
    }
    freshCache(session)
    mocks.runAgentTurn.mockResolvedValue(undefined)
    mocks.listAgentMessages.mockRejectedValue(new Error('messages down'))
    mocks.getAgentSessionHandoff.mockRejectedValue(new Error('handoff down'))
    vi.stubGlobal('navigator', { onLine: true })
    try {
      const view = render(<RouteComponent />)
      await flush()
      const editor = screen.getByPlaceholderText('Message this session')
      fireEvent.change(editor, { target: { value: 'Refresh fallback' } })
      fireEvent.submit(editor.closest('form')!)
      await flush()
      await flush()
      expect(mocks.runAgentTurn).toHaveBeenCalled()
      expect(screen.queryByText('Refresh fallback')).not.toBeInTheDocument()
      expect(mocks.writeCache).toHaveBeenCalledWith('agent:handoff:s1', [])
      expect(mocks.saveLocalAgentMessage).not.toHaveBeenCalled()

      mocks.liveSession = makeSession({ title: 'Live newer', updatedAt: '2026-02-01T00:00:00.000Z' })
      view.rerender(<RouteComponent />)
      await flush()
      expect(screen.getByPlaceholderText('Session name')).toHaveValue('Live newer')
      view.unmount()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('guards sends while in flight and handles local-mode composer events', async () => {
    const cachedSession = makeSession({ title: 'Composer local' })
    mocks.shellUser = null
    mocks.readCacheEntry.mockImplementation((key: string) =>
      key === 'agent:session:s1'
        ? Promise.resolve({ items: [cachedSession] })
        : Promise.resolve(null),
    )
    const saveDeferred = deferred<void>()
    mocks.saveLocalAgentMessage.mockReturnValueOnce(saveDeferred.promise)
    const view = render(<RouteComponent />)
    await flush()
    const editor = screen.getByPlaceholderText('Message this session')
    const sendButton = screen.getByRole('button', { name: 'Send message' })
    expect(sendButton).toBeDisabled()
    fireEvent.submit(editor.closest('form')!)
    await flush()
    expect(mocks.saveLocalAgentMessage).not.toHaveBeenCalled()

    fireEvent.change(editor, { target: { value: 'First local' } })
    fireEvent.submit(editor.closest('form')!)
    await flush()
    expect(sendButton).toBeDisabled()
    expect(mocks.saveLocalAgentMessage).toHaveBeenCalledTimes(1)

    // send is ignored while the first queued save is still pending
    fireEvent.change(editor, { target: { value: 'Second local' } })
    fireEvent.keyDown(editor, { key: 'Enter' })
    await flush()
    expect(mocks.saveLocalAgentMessage).toHaveBeenCalledTimes(1)
    saveDeferred.resolve()
    await flush()
    expect(mocks.saveLocalAgentMessage).toHaveBeenCalledTimes(1)
    expect(sendButton).toBeEnabled()
    expect(screen.getByText('First local')).toBeInTheDocument()
    view.unmount()
  })
})
