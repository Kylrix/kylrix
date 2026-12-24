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

describe('agent session detail loader and head', () => {
  it('loads shell data in browser and server detail with fallbacks and redirects', async () => {
    expect(await (Route as any).loader({ params: { id: 's1' } })).toEqual({
      signedIn: true,
      sessionId: 's1',
      messages: [],
      session: null,
      handoff: null,
      offline: false,
      fromServer: false,
    })
    mocks.getShellState.mockReturnValueOnce({ user: null })
    expect(await (Route as any).loader({ params: { id: 's2' } })).toMatchObject({
      signedIn: false,
      sessionId: 's2',
    })

    vi.stubGlobal('window', undefined)
    try {
      mocks.getCurrentSession.mockRejectedValueOnce(new Error('offline'))
      expect(await (Route as any).loader({ params: { id: 's1' } })).toEqual({
        signedIn: false,
        sessionId: 's1',
        messages: [],
        session: null,
        handoff: null,
        offline: true,
        fromServer: false,
      })

      mocks.getCurrentSession.mockResolvedValueOnce(null)
      expect(await (Route as any).loader({ params: { id: 's1' } })).toEqual({
        signedIn: false,
        sessionId: 's1',
        messages: [],
        session: null,
        handoff: null,
        offline: false,
        fromServer: false,
      })

      const session = makeSession()
      const message = makeMessage()
      const handoff = makeHandoff()
      mocks.listAgentMessages.mockResolvedValueOnce([message])
      mocks.getAgentSession.mockResolvedValueOnce(session)
      mocks.getAgentSessionHandoff.mockResolvedValueOnce(handoff)
      expect(await (Route as any).loader({ params: { id: 's1' } })).toEqual({
        signedIn: true,
        sessionId: 's1',
        messages: [message],
        session,
        handoff,
        offline: false,
        fromServer: true,
      })

      mocks.getAgentSession.mockRejectedValueOnce(new Error('load failed'))
      expect(await (Route as any).loader({ params: { id: 's1' } })).toMatchObject({
        signedIn: true,
        session: null,
        offline: true,
        fromServer: false,
      })

      mocks.listAgentMessages.mockRejectedValueOnce(new Error('load failed'))
      mocks.getAgentSession.mockRejectedValueOnce(new Error('load failed'))
      mocks.getAgentSessionHandoff.mockRejectedValueOnce(new Error('load failed'))
      mocks.getPublicAgentSession.mockResolvedValueOnce({ id: 's1' })
      let caught: any = null
      try {
        await (Route as any).loader({ params: { id: 's1' } })
      } catch (error) {
        caught = error
      }
      expect(caught).toEqual({
        redirect: { to: '/agents/session/$id', params: { id: 's1' } },
      })
      expect(mocks.redirect).toHaveBeenCalledWith({
        to: '/agents/session/$id',
        params: { id: 's1' },
      })

      mocks.listAgentMessages.mockRejectedValueOnce(new Error('load failed'))
      mocks.getAgentSession.mockRejectedValueOnce(new Error('load failed'))
      mocks.getAgentSessionHandoff.mockRejectedValueOnce(new Error('load failed'))
      mocks.getPublicAgentSession.mockRejectedValueOnce(new Error('public failed'))
      expect(await (Route as any).loader({ params: { id: 's1' } })).toMatchObject({
        signedIn: true,
        session: null,
        offline: true,
      })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('builds head metadata from assistant, user, ciphertext, and missing data', () => {
    ;(Route as any).head({
      loaderData: {
        session: makeSession({ title: '', isPublic: false }),
        messages: [
          makeMessage({ role: 'assistant', content: 'cipher' }),
          makeMessage({ role: 'assistant', content: 'Assistant summary' }),
          makeMessage({ role: 'user', content: 'User summary' }),
        ],
      },
      params: { id: 's1' },
    })
    expect(mocks.pageHead).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Agent session · Kylrix',
        description: 'Assistant summary',
        path: '/agents/s1',
        image: { kind: 'image', args: { kind: 'agent-session', id: 's1', version: '2026-01-02T00:00:00.000Z' } },
        imageAlt: 'Agent session',
        noindex: true,
      }),
    )
    expect(mocks.plainExcerpt).toHaveBeenCalledWith(
      'Assistant summary',
      'Track this agent session on Kylrix.',
      160,
    )

    mocks.pageHead.mockClear()
    ;(Route as any).head({
      loaderData: {
        session: makeSession({ title: 'Named session', isPublic: true }),
        messages: [makeMessage({ role: 'user', content: 'User summary' })],
      },
      params: { id: 's2' },
    })
    expect(mocks.pageHead).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Named session · Kylrix',
        description: 'User summary',
        imageAlt: 'Named session',
        noindex: false,
      }),
    )

    mocks.pageHead.mockClear()
    ;(Route as any).head({
      loaderData: { session: null, messages: [makeMessage({ role: 'user', content: 'cipher' })] },
      params: { id: 's3' },
    })
    expect(mocks.plainExcerpt).toHaveBeenCalledWith(
      undefined,
      'Track this agent session on Kylrix.',
      160,
    )

    mocks.pageHead.mockClear()
    ;(Route as any).head({ loaderData: undefined, params: { id: 's4' } })
    expect(mocks.pageHead).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Agent session · Kylrix',
        image: { kind: 'image', args: { kind: 'agent-session', id: 's4', version: undefined } },
        noindex: false,
      }),
    )
  })
})

describe('agent session rendering and cache hydration', () => {
  it('renders local and signed-in unavailable or missing states', async () => {
    mocks.shellUser = null
    const local = render(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Session' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'This session is not available' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
    local.unmount()

    mocks.shellUser = { id: 'u1' }
    mocks.loaderData.offline = false
    render(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Session not found' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Back to sessions/i })).toHaveAttribute('href', '/agents')
  })

  it('uses cached thread data in local mode and cached sync data for initial state', async () => {
    const cachedSession = makeSession({ title: 'Cached session' })
    const cachedMessage = makeMessage({ id: 'cm', role: 'assistant', content: 'Cached message' })
    const cachedHandoff = makeHandoff({ brief: makeBrief({ checkpointCount: 0, next: '' }), checkpoints: [] })
    mocks.shellUser = null
    mocks.readCacheSync.mockImplementation((key: string) => {
      if (key === 'agent:session:s1') return { items: [cachedSession] }
      if (key === 'agent:messages:s1') return { items: [cachedMessage] }
      if (key === 'agent:handoff:s1') return { items: [cachedHandoff] }
      return null
    })
    mocks.readCacheEntry.mockImplementation((key: string) => {
      if (key === 'agent:session:s1') return Promise.resolve({ items: [cachedSession] })
      if (key === 'agent:messages:s1') return Promise.resolve({ items: [cachedMessage] })
      if (key === 'agent:handoff:s1') return Promise.resolve({ items: [cachedHandoff] })
      return Promise.resolve(null)
    })
    render(<RouteComponent />)
    await flush()
    expect(screen.getByDisplayValue('Cached session')).toBeInTheDocument()
    expect(screen.getByText('Cached message')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Handoff/ })).toBeInTheDocument()
  })

  it('chooses loader versus cached messages based on fromServer and loader length', async () => {
    const loaderMessage = makeMessage({ id: 'lm', content: 'Loader message' })
    const cachedMessage = makeMessage({ id: 'cm', content: 'Cached message' })
    const session = makeSession()
    mocks.readCacheSync.mockImplementation((key: string) =>
      key === 'agent:messages:s1' ? { items: [cachedMessage] } : null,
    )
    mocks.loaderData = {
      signedIn: true,
      sessionId: 's1',
      session,
      messages: [loaderMessage],
      handoff: null,
      offline: false,
      fromServer: true,
    }
    const first = render(<RouteComponent />)
    await flush()
    expect(screen.getByText('Loader message')).toBeInTheDocument()
    expect(screen.queryByText('Cached message')).not.toBeInTheDocument()
    first.unmount()

    mocks.loaderData = {
      ...mocks.loaderData,
      fromServer: false,
      messages: [loaderMessage],
    }
    const second = render(<RouteComponent />)
    await flush()
    expect(screen.getByText('Loader message')).toBeInTheDocument()
    second.unmount()

    mocks.loaderData = {
      ...mocks.loaderData,
      fromServer: false,
      messages: [],
    }
    render(<RouteComponent />)
    await flush()
    expect(screen.getByText('Cached message')).toBeInTheDocument()
  })

  it('renders message variants, system skips, tool calls, encryption, and sharing controls', async () => {
    const session = makeSession({ title: 'Chat session', isPinned: true, isPublic: true })
    mocks.loaderData = {
      signedIn: true,
      sessionId: 's1',
      session,
      handoff: null,
      offline: false,
      fromServer: true,
      messages: [
        makeMessage({ id: 'sys', role: 'system', content: 'ignored' }),
        makeMessage({ id: 'u1', role: 'user', content: 'My message', createdAt: null }),
        makeMessage({
          id: 'a1',
          role: 'assistant',
          content: 'Assistant message',
          source: 'other',
          author: 'Agent A',
          toolCalls: [{ name: 'tool' }] as any,
          isPublic: true,
        }),
        makeMessage({
          id: 'a2',
          role: 'assistant',
          content: 'cipher',
          source: 'kylrix-sidekick',
          author: null,
          isPublic: false,
        }),
        makeMessage({
          id: 'a3',
          role: 'assistant',
          content: 'Local flag false',
          source: 'kylrix-sidekick',
          author: 'Bot',
          localOnly: false,
          isPublic: false,
        }),
      ],
    }
    render(<RouteComponent />)
    await flush()

    expect(screen.getByDisplayValue('Chat session')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Unpin session' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Manage sharing' })).toBeInTheDocument()
    expect(screen.getByText('My message')).toBeInTheDocument()
    expect(screen.getByText('Assistant message')).toBeInTheDocument()
    expect(screen.getByText('assistant · Agent A')).toBeInTheDocument()
    expect(screen.getByTestId('tool-calls')).toHaveTextContent('1')
    expect(mocks.toolCallProps).toMatchObject({ variant: 'page', compact: true })
    expect(screen.getByText('Encrypted message')).toBeInTheDocument()
    expect(screen.getByText('sidekick')).toBeInTheDocument()
    expect(screen.getByText('sidekick · Bot')).toBeInTheDocument()
    expect(screen.getAllByText('time:2026-01-03T00:00:00.000Z').length).toBeGreaterThan(0)
    expect(screen.getAllByRole('button', { name: 'Share message publicly' })).toHaveLength(3)
    expect(screen.getByRole('button', { name: 'Manage message sharing' })).toBeInTheDocument()
    expect(screen.getByLabelText('Send message')).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Manage sharing' }))
  })

  it('renders empty messages and pending checkpoints without a handoff', async () => {
    const session = makeSession({ title: '', isPinned: false, isPublic: false, workspaceId: null })
    mocks.shellUser = null
    mocks.readCacheSync.mockImplementation((key: string) =>
      key === 'agent:session:s1' ? { items: [session] } : null,
    )
    mocks.readCacheEntry.mockImplementation((key: string) =>
      key === 'agent:session:s1' ? Promise.resolve({ items: [session] }) : Promise.resolve(null),
    )
    mocks.loaderData = {
      signedIn: false,
      sessionId: 's1',
      session: null,
      handoff: null,
      offline: false,
      fromServer: false,
      messages: [],
    }
    mocks.listLocalAgentCheckpoints.mockResolvedValueOnce([
      {
        id: 'pc1',
        sessionId: 's1',
        summary: 'Pending local checkpoint',
        kind: 'progress',
        createdAt: '2026-01-04T00:00:00.000Z',
        localOnly: true,
      },
    ])
    render(<RouteComponent />)
    await flush()
    expect(screen.getByPlaceholderText('Session name')).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Pin session' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Share session publicly' })).toBeInTheDocument()
    expect(mocks.overflowProps).toMatchObject({
      kind: 'agent',
      id: 's1',
      title: 'Untitled session',
      workspaceId: null,
    })
    expect(screen.getByRole('button', { name: /Handoff/ })).toBeInTheDocument()
    expect(screen.getByText('1 checkpoint')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Handoff/ }))
    expect(screen.getByText(/Draft · progress/)).toBeInTheDocument()
  })
})
