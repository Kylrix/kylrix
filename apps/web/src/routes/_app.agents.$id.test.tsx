// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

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
    const local = render(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Session' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'This session is not available' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
    local.unmount()

    mocks.shellUser = { id: 'u1' }
    mocks.loaderData.offline = false
    render(<Route.component />)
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
    render(<Route.component />)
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
    const first = render(<Route.component />)
    await flush()
    expect(screen.getByText('Loader message')).toBeInTheDocument()
    expect(screen.queryByText('Cached message')).not.toBeInTheDocument()
    first.unmount()

    mocks.loaderData = {
      ...mocks.loaderData,
      fromServer: false,
      messages: [loaderMessage],
    }
    const second = render(<Route.component />)
    await flush()
    expect(screen.getByText('Loader message')).toBeInTheDocument()
    second.unmount()

    mocks.loaderData = {
      ...mocks.loaderData,
      fromServer: false,
      messages: [],
    }
    render(<Route.component />)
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
    render(<Route.component />)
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
    render(<Route.component />)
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

describe('agent session handoff panel and live state', () => {
  it('renders brief, checkpoints, copy states, toggles open, and records checkpoints', async () => {
    const session = makeSession()
    const richHandoff = makeHandoff({
      brief: makeBrief({
        next: 'Start here',
        summary: 'Brief summary text',
        blockers: ['Blocker one', 'Blocker two'],
        open: ['Open one', 'Open two'],
        checkpointCount: undefined,
      }),
      checkpoints: [
        makeCheckpoint({ id: 'c1', seq: 5, title: 'Chosen title', harness: null, summary: 'First summary' }),
        makeCheckpoint({ id: 'c2', seq: 6, title: null, harness: 'harness-x', summary: 'Second summary' }),
      ],
      markdown: '# Handoff payload',
    })
    mocks.loaderData = {
      signedIn: true,
      sessionId: 's1',
      session,
      handoff: richHandoff,
      offline: false,
      fromServer: true,
      messages: [makeMessage()],
    }
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })
    let resetCopied: (() => void) | null = null
    const timeoutSpy = vi.spyOn(window, 'setTimeout').mockImplementation(((handler: any) => {
      resetCopied = handler
      return 1 as any
    }) as any)

    const saveCheckpointDeferred = deferred<void>()
    mocks.saveLocalAgentCheckpoint.mockReturnValueOnce(saveCheckpointDeferred.promise)
    const addCheckpointDeferred = deferred<void>()
    mocks.addAgentCheckpoint.mockReturnValueOnce(addCheckpointDeferred.promise)

    render(<Route.component />)
    await flush()

    expect(screen.getAllByText('Start here').length).toBeGreaterThan(0)
    expect(screen.getByText('Brief summary text')).toBeInTheDocument()
    expect(screen.getByText('Blockers: Blocker one; Blocker two')).toBeInTheDocument()
    expect(screen.getByText('Open: Open one; Open two')).toBeInTheDocument()
    expect(screen.getByText('2 checkpoints')).toBeInTheDocument()
    expect(screen.getByText('#5 · decision')).toBeInTheDocument()
    expect(screen.getByText('#6 · decision · harness-x')).toBeInTheDocument()
    expect(screen.getByText('**Chosen title:** First summary')).toBeInTheDocument()
    expect(screen.getByText('Second summary')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Copy handoff for the next agent' }))
    await flush()
    expect(writeText).toHaveBeenCalledWith('# Handoff payload')
    expect(screen.getByRole('button', { name: 'Copied handoff' })).toBeInTheDocument()
    expect(resetCopied).not.toBeNull()
    act(() => resetCopied?.())
    expect(screen.getByRole('button', { name: 'Copy handoff for the next agent' })).toBeInTheDocument()

    writeText.mockRejectedValueOnce(new Error('clipboard failed'))
    fireEvent.click(screen.getByRole('button', { name: 'Copy handoff for the next agent' }))
    await flush()
    expect(screen.getByRole('button', { name: 'Copy handoff for the next agent' })).toBeInTheDocument()
    timeoutSpy.mockRestore()

    fireEvent.click(screen.getByRole('button', { name: /Handoff/ }))
    expect(screen.queryByText('Brief summary text')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Handoff/ }))
    expect(screen.getByText('Brief summary text')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Record checkpoint/ }))
    expect(screen.getByRole('button', { name: 'Save checkpoint' })).toBeDisabled()
    const form = screen.getByPlaceholderText('What changed since the last checkpoint?').closest('form')!
    fireEvent.submit(form)
    expect(mocks.buildLocalAgentCheckpoint).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'decision' }))
    fireEvent.change(screen.getByPlaceholderText('What changed since the last checkpoint?'), {
      target: { value: 'Local progress summary' },
    })
    fireEvent.change(screen.getByPlaceholderText('Next step (optional)'), {
      target: { value: 'Follow up later' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save checkpoint' }))
    await flush()
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    saveCheckpointDeferred.resolve()
    await flush()

    expect(mocks.buildLocalAgentCheckpoint).toHaveBeenCalledWith('s1', {
      summary: 'Local progress summary',
      next: 'Follow up later',
      kind: 'decision',
    })
    expect(mocks.saveLocalAgentCheckpoint).toHaveBeenCalled()
    expect(mocks.addAgentCheckpoint).toHaveBeenCalledWith({
      data: {
        id: 's1',
        summary: 'Local progress summary',
        next: 'Follow up later',
        kind: 'decision',
      },
    })
    expect(screen.getByText('3 checkpoints')).toBeInTheDocument()
    expect(screen.getByText(/Draft · decision/)).toBeInTheDocument()
    addCheckpointDeferred.resolve()
    await flush()
    expect(mocks.deleteLocalAgentCheckpoint).toHaveBeenCalledWith('lc-1')
    expect(screen.getByText('2 checkpoints')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Record checkpoint/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('button', { name: 'Save checkpoint' })).not.toBeInTheDocument()
  })

  it('renders brief branches with only blockers, only open, and empty briefs', async () => {
    const session = makeSession()
    mocks.loaderData = {
      signedIn: true,
      sessionId: 's1',
      session,
      handoff: makeHandoff({
        brief: makeBrief({ next: '', summary: '', blockers: ['Only blocker'], open: [], checkpointCount: 1 }),
        checkpoints: [],
      }),
      offline: false,
      fromServer: true,
      messages: [],
    }
    const first = render(<Route.component />)
    await flush()
    expect(screen.getByText('1 checkpoint')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Handoff/ }))
    expect(screen.getByText('Blockers: Only blocker')).toBeInTheDocument()
    expect(screen.queryByText(/^Open:/)).not.toBeInTheDocument()
    first.unmount()

    mocks.loaderData = {
      ...mocks.loaderData,
      handoff: makeHandoff({
        brief: makeBrief({ next: '', summary: 'Only summary', blockers: [], open: ['Only open'], checkpointCount: 0 }),
        checkpoints: [],
      }),
    }
    const second = render(<Route.component />)
    await flush()
    expect(screen.getByText('0 checkpoints')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Handoff/ }))
    expect(screen.getByText('Only summary')).toBeInTheDocument()
    expect(screen.getByText('Open: Only open')).toBeInTheDocument()
    second.unmount()

    mocks.loaderData = {
      ...mocks.loaderData,
      handoff: makeHandoff({
        brief: { summary: '', next: '', blockers: [], open: [], checkpointCount: 0 },
        checkpoints: [],
      }),
    }
    render(<Route.component />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: /0 checkpoints/ }))
    expect(screen.getByRole('button', { name: /Copy handoff/ })).toBeInTheDocument()
  })

  it('shows checkpoint save errors for Error and non-Error rejections', async () => {
    const session = makeSession()
    mocks.loaderData = {
      signedIn: true,
      sessionId: 's1',
      session,
      handoff: makeHandoff(),
      offline: false,
      fromServer: true,
      messages: [],
    }
    mocks.saveLocalAgentCheckpoint.mockRejectedValueOnce(new Error('Save failed'))
    const first = render(<Route.component />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: /Record checkpoint/ }))
    fireEvent.change(screen.getByPlaceholderText('What changed since the last checkpoint?'), {
      target: { value: 'Will fail' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save checkpoint' }))
    await flush()
    expect(screen.getByText('Save failed')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save checkpoint' })).toBeEnabled()
    first.unmount()

    mocks.saveLocalAgentCheckpoint.mockRejectedValueOnce('unknown failure')
    render(<Route.component />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: /Record checkpoint/ }))
    fireEvent.change(screen.getByPlaceholderText('What changed since the last checkpoint?'), {
      target: { value: 'Will fail again' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save checkpoint' }))
    await flush()
    expect(screen.getByText('Could not save the checkpoint')).toBeInTheDocument()
  })

  it('applies non-local live updates and ignores local or older live rows', async () => {
    const base = makeSession({ title: 'Base session', updatedAt: '2026-01-02T00:00:00.000Z' })
    mocks.loaderData = {
      signedIn: true,
      sessionId: 's1',
      session: base,
      handoff: null,
      offline: false,
      fromServer: true,
      messages: [],
    }
    const view = render(<Route.component />)
    await flush()
    expect(screen.getByPlaceholderText('Session name')).toHaveValue('Base session')

    mocks.liveSession = makeSession({ title: 'Local live', localOnly: true })
    view.rerender(<Route.component />)
    await flush()
    expect(screen.getByPlaceholderText('Session name')).toHaveValue('Base session')

    mocks.liveSession = makeSession({ title: 'Live newer', updatedAt: '2026-02-01T00:00:00.000Z' })
    view.rerender(<Route.component />)
    await flush()
    expect(screen.getByPlaceholderText('Session name')).toHaveValue('Live newer')

    mocks.liveSession = makeSession({ title: 'Live older', updatedAt: '2026-01-01T00:00:00.000Z' })
    view.rerender(<Route.component />)
    await flush()
    expect(screen.getByPlaceholderText('Session name')).toHaveValue('Live newer')

    mocks.liveSession = makeSession({ title: 'No timestamp', updatedAt: undefined })
    view.rerender(<Route.component />)
    await flush()
    expect(screen.getByPlaceholderText('Session name')).toHaveValue('Live newer')
    view.unmount()

    // existing cachedThread updated branch and previous without updatedAt
    const cached = makeSession({ title: 'Cached old', updatedAt: undefined })
    mocks.readCacheSync.mockImplementation((key: string) =>
      key === 'agent:session:s1' ? { items: [cached] } : null,
    )
    mocks.readCacheEntry.mockImplementation((key: string) =>
      key === 'agent:session:s1' ? Promise.resolve({ items: [cached] }) : Promise.resolve(null),
    )
    mocks.liveSession = makeSession({ title: 'Live over cached', updatedAt: '2026-03-01T00:00:00.000Z' })
    const second = render(<Route.component />)
    await flush()
    expect(screen.getByPlaceholderText('Session name')).toHaveValue('Live over cached')
    second.unmount()
  })

  it('hydrates local pending session data and handles cancellation and pending deletes', async () => {
    const cachedSession = makeSession({ title: 'Cached local', updatedAt: undefined })
    mocks.shellUser = null
    mocks.readCacheSync.mockImplementation((key: string) =>
      key === 'agent:session:s1' ? { items: [cachedSession] } : null,
    )
    mocks.readCacheEntry.mockImplementation((key: string) =>
      key === 'agent:session:s1' ? Promise.resolve({ items: [cachedSession] }) : Promise.resolve(null),
    )
    const pendingLocal = makeSession({ title: 'Pending local' })
    mocks.getLocalAgentSession.mockResolvedValueOnce(pendingLocal)
    mocks.listLocalAgentMessages.mockResolvedValueOnce([
      makeMessage({ id: 'local-m', content: 'Local pending message' }),
    ])
    mocks.listLocalAgentCheckpoints.mockResolvedValueOnce([
      {
        id: 'pending-cp',
        sessionId: 's1',
        summary: 'Pending summary',
        kind: 'progress',
        createdAt: '2026-01-05T00:00:00.000Z',
        localOnly: true,
      },
    ])
    const first = render(<Route.component />)
    await flush()
    expect(screen.getByPlaceholderText('Session name')).toHaveValue('Pending local')
    expect(screen.getByText('Local pending message')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Handoff/ })).toBeInTheDocument()
    first.unmount()

    mocks.getLocalAgentSession.mockReset()
    mocks.listLocalAgentMessages.mockReset()
    mocks.listLocalAgentCheckpoints.mockReset()
    const pendingReads = deferred<any>()
    mocks.getLocalAgentSession.mockReturnValue(pendingReads.promise)
    mocks.listLocalAgentMessages.mockReturnValue(pendingReads.promise)
    mocks.listLocalAgentCheckpoints.mockReturnValue(pendingReads.promise)
    const second = render(<Route.component />)
    second.unmount()
    pendingReads.resolve([pendingLocal, [], []])
    await flush()

    // local mode cache read rejections
    mocks.shellUser = null
    mocks.getLocalAgentSession.mockReset().mockResolvedValue(null)
    mocks.listLocalAgentMessages.mockReset().mockResolvedValue([])
    mocks.listLocalAgentCheckpoints.mockReset().mockResolvedValue([])
    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockReset().mockRejectedValue(new Error('cache failed'))
    const third = render(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'This session is not available' })).toBeInTheDocument()
    third.unmount()

    // local mode cache read cancellation
    const cacheRead = deferred<any>()
    mocks.readCacheEntry.mockReset().mockReturnValue(cacheRead.promise)
    const fourth = render(<Route.component />)
    fourth.unmount()
    cacheRead.resolve([
      { items: [cachedSession] },
      { items: [] },
      { items: [] },
    ])
    await flush()

    // pending delete hides base messages and handoff
    const deletedSession = {
      ...makeSession({ title: 'Deleted local' }),
      localOnly: true,
      pendingDelete: true,
    }
    mocks.getLocalAgentSession.mockReset().mockResolvedValueOnce(deletedSession)
    mocks.listLocalAgentMessages.mockReset().mockResolvedValueOnce([])
    mocks.listLocalAgentCheckpoints.mockReset().mockResolvedValueOnce([])
    mocks.readCacheEntry.mockReset().mockImplementation((key: string) =>
      key === 'agent:session:s1' ? Promise.resolve({ items: [cachedSession] }) : Promise.resolve(null),
    )
    mocks.readCacheSync.mockReturnValue(null)
    render(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Nothing here yet' })).toBeInTheDocument()
  })
})

describe('agent session revalidation, events, polling, and offline sync', () => {
  it('uses fresh cached session without refetching and revalidates stale cache variants', async () => {
    const now = new Date().toISOString()
    const cachedSession = makeSession({ title: 'Fresh session' })
    mocks.loaderData = {
      signedIn: true,
      sessionId: 's1',
      session: null,
      handoff: null,
      offline: false,
      fromServer: false,
      messages: [],
    }
    mocks.readCacheEntry.mockImplementation((key: string) => {
      if (key === 'agent:session:s1') return Promise.resolve({ items: [cachedSession], savedAt: now })
      if (key === 'agent:messages:s1') {
        return Promise.resolve({ items: [makeMessage({ id: 'cm', content: 'Cached body' })] })
      }
      if (key === 'agent:handoff:s1') return Promise.resolve({ items: [] })
      return Promise.resolve(null)
    })
    const first = render(<Route.component />)
    await flush()
    expect(screen.getByPlaceholderText('Session name')).toHaveValue('Fresh session')
    expect(screen.getByText('Cached body')).toBeInTheDocument()
    expect(mocks.getAgentSession).not.toHaveBeenCalled()
    expect(mocks.listAgentMessages).not.toHaveBeenCalled()
    first.unmount()

    const cases: Array<(now: string) => Record<string, any>> = [
      () => ({ 'agent:session:s1': { items: [cachedSession] } }),
      () => ({ 'agent:session:s1': { items: [cachedSession], savedAt: 'bad' } }),
      () => ({
        'agent:session:s1': { items: [cachedSession], savedAt: '2020-01-01T00:00:00Z' },
      }),
      (now) => ({ 'agent:session:s1': { items: [], savedAt: now } }),
    ]
    for (const build of cases) {
      const entries = build(new Date().toISOString())
      mocks.readCacheEntry.mockReset().mockImplementation((key: string) =>
        Promise.resolve(entries[key] ?? null),
      )
      mocks.getAgentSession.mockReset().mockResolvedValue(null)
      mocks.listAgentMessages.mockReset().mockResolvedValue([])
      mocks.getAgentSessionHandoff.mockReset().mockResolvedValue(null)
      const view = render(<Route.component />)
      await flush()
      expect(mocks.getAgentSession).toHaveBeenCalledWith({ data: { id: 's1' } })
      view.unmount()
    }
  })

  it('hydrates cached session, messages, and handoff only when missing', async () => {
    const cachedSession = makeSession({ title: 'Hydrated session' })
    const cachedMessage = makeMessage({ id: 'hm', content: 'Hydrated message' })
    const cachedHandoff = makeHandoff({ markdown: '# Hydrated handoff' })
    mocks.readCacheEntry.mockImplementation((key: string) => {
      if (key === 'agent:session:s1') return Promise.resolve({ items: [cachedSession] })
      if (key === 'agent:messages:s1') return Promise.resolve({ items: [cachedMessage] })
      if (key === 'agent:handoff:s1') return Promise.resolve({ items: [cachedHandoff] })
      return Promise.resolve(null)
    })
    const first = render(<Route.component />)
    await flush()
    expect(screen.getByPlaceholderText('Session name')).toHaveValue('Hydrated session')
    expect(screen.getByText('Hydrated message')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Handoff/ })).toBeInTheDocument()
    first.unmount()

    // loader values already present -> hydration conditions false
    const session = makeSession({ title: 'Loader value' })
    const handoff = makeHandoff({ markdown: '# Loader handoff' })
    mocks.loaderData = {
      signedIn: true,
      sessionId: 's1',
      session,
      handoff,
      offline: false,
      fromServer: true,
      messages: [makeMessage({ id: 'lm', content: 'Loader body' })],
    }
    mocks.readCacheEntry.mockImplementation((key: string) => {
      if (key === 'agent:session:s1') return Promise.resolve({ items: [cachedSession] })
      if (key === 'agent:messages:s1') return Promise.resolve({ items: [cachedMessage] })
      if (key === 'agent:handoff:s1') return Promise.resolve({ items: [cachedHandoff] })
      return Promise.resolve(null)
    })
    const second = render(<Route.component />)
    await flush()
    expect(screen.getByPlaceholderText('Session name')).toHaveValue('Loader value')
    expect(screen.getByText('Loader body')).toBeInTheDocument()
    second.unmount()

    // entry items missing / empty paths
    mocks.loaderData = {
      ...mocks.loaderData,
      session: null,
      handoff: null,
      messages: [],
      fromServer: false,
    }
    mocks.readCacheEntry.mockImplementation((key: string) => {
      if (key === 'agent:session:s1') return Promise.resolve({ items: [{ id: 'other' }] })
      if (key === 'agent:messages:s1') return Promise.resolve({ items: [] })
      if (key === 'agent:handoff:s1') return Promise.resolve({ items: [] })
      return Promise.resolve(null)
    })
    render(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Session not found' })).toBeInTheDocument()
  })

  it('revalidates remote session, messages, handoff, and cache write failures', async () => {
    const remoteSession = makeSession({ title: 'Remote session' })
    const remoteMessage = makeMessage({ id: 'rm', content: 'Remote message' })
    const remoteHandoff = makeHandoff({ markdown: '# Remote handoff' })
    mocks.readCacheEntry.mockResolvedValue(null)
    mocks.listAgentMessages.mockResolvedValue([remoteMessage])
    mocks.getAgentSession.mockResolvedValue(remoteSession)
    mocks.getAgentSessionHandoff.mockResolvedValue(remoteHandoff)
    const writeCounts: Record<string, number> = {}
    mocks.writeCache.mockImplementation((key: string) => {
      writeCounts[key] = (writeCounts[key] ?? 0) + 1
      if (writeCounts[key] === 1) return Promise.reject(new Error('write fail'))
      return Promise.resolve(undefined)
    })
    const first = render(<Route.component />)
    await flush()
    expect(screen.getByPlaceholderText('Session name')).toHaveValue('Remote session')
    expect(screen.getByText('Remote message')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Handoff/ })).toBeInTheDocument()
    expect(mocks.writeCache).toHaveBeenCalledWith('agent:session:s1', [remoteSession])
    expect(mocks.writeCache).toHaveBeenCalledWith('agent:messages:s1', [remoteMessage])
    expect(mocks.writeCache).toHaveBeenCalledWith('agent:handoff:s1', [remoteHandoff])
    first.unmount()

    // remote handoff null writes [] and remote messages null skips write
    mocks.listAgentMessages.mockReset().mockRejectedValue(new Error('messages fail'))
    mocks.getAgentSession.mockReset().mockResolvedValue(remoteSession)
    mocks.getAgentSessionHandoff.mockReset().mockResolvedValue(null)
    mocks.writeCache.mockReset().mockResolvedValue(undefined)
    const second = render(<Route.component />)
    await flush()
    expect(mocks.writeCache).toHaveBeenCalledWith('agent:handoff:s1', [])
    second.unmount()

    // remote handoff undefined skips both set and write
    mocks.listAgentMessages.mockReset().mockResolvedValue([remoteMessage])
    mocks.getAgentSession.mockReset().mockResolvedValue(remoteSession)
    mocks.getAgentSessionHandoff.mockReset().mockResolvedValue(undefined)
    mocks.writeCache.mockReset().mockResolvedValue(undefined)
    const third = render(<Route.component />)
    await flush()
    expect(screen.getByText('Remote message')).toBeInTheDocument()
    third.unmount()
  })

  it('handles remote fetch rejections, public redirects, and public lookup failures', async () => {
    mocks.readCacheEntry.mockResolvedValue(null)
    mocks.listAgentMessages.mockRejectedValue(new Error('messages rejected'))
    mocks.getAgentSession.mockRejectedValue(new Error('session rejected'))
    mocks.getAgentSessionHandoff.mockRejectedValue(new Error('handoff rejected'))
    mocks.getPublicAgentSession.mockResolvedValue(null)
    const rejected = render(<Route.component />)
    await flush()
    expect(mocks.getPublicAgentSession).not.toHaveBeenCalled()
    rejected.unmount()

    // remoteSession missing, cachedSession missing, remoteMessages present -> public session redirect
    mocks.listAgentMessages.mockReset().mockResolvedValue([makeMessage({ content: 'Public msg' })])
    mocks.getAgentSession.mockReset().mockResolvedValue(null)
    mocks.getAgentSessionHandoff.mockReset().mockResolvedValue(null)
    mocks.getPublicAgentSession.mockReset().mockResolvedValue({ id: 's1' })
    const publicRedirect = render(<Route.component />)
    await flush()
    expect(mocks.getPublicAgentSession).toHaveBeenCalledWith({ data: { id: 's1' } })
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: '/agents/session/$id',
      params: { id: 's1' },
      replace: true,
    })
    publicRedirect.unmount()

    // shared session null -> navigate false; public fetch error catch -> null
    mocks.navigate.mockClear()
    mocks.getPublicAgentSession.mockReset().mockResolvedValue(null)
    const publicNone = render(<Route.component />)
    await flush()
    expect(mocks.navigate).not.toHaveBeenCalled()
    publicNone.unmount()

    mocks.getPublicAgentSession.mockReset().mockRejectedValue(new Error('public down'))
    const publicError = render(<Route.component />)
    await flush()
    expect(mocks.navigate).not.toHaveBeenCalled()
    publicError.unmount()

    // cachedSession present avoids public redirect
    const cachedSession = makeSession({ title: 'Cached' })
    mocks.readCacheEntry.mockImplementation((key: string) =>
      key === 'agent:session:s1' ? Promise.resolve({ items: [cachedSession] }) : Promise.resolve(null),
    )
    mocks.listAgentMessages.mockReset().mockResolvedValue([makeMessage({ content: 'Remote msg' })])
    mocks.getAgentSession.mockReset().mockResolvedValue(null)
    mocks.getAgentSessionHandoff.mockReset().mockResolvedValue(null)
    mocks.getPublicAgentSession.mockReset().mockResolvedValue({ id: 's1' })
    mocks.navigate.mockClear()
    const cached = render(<Route.component />)
    await flush()
    expect(mocks.getPublicAgentSession).not.toHaveBeenCalled()
    expect(mocks.navigate).not.toHaveBeenCalled()
    cached.unmount()

    // cancelled public lookup skips navigate
    mocks.readCacheEntry.mockResolvedValue(null)
    const publicDeferred = deferred<any>()
    mocks.getPublicAgentSession.mockReset().mockReturnValueOnce(publicDeferred.promise)
    mocks.navigate.mockClear()
    const cancelledPublic = render(<Route.component />)
    await flush()
    cancelledPublic.unmount()
    publicDeferred.resolve({ id: 's1' })
    await flush()
    expect(mocks.navigate).not.toHaveBeenCalled()
  })

  it('cancels revalidation at read, remote, and remote-session phases and handles catch offline states', async () => {
    const reads = deferred<any>()
    mocks.readCacheEntry.mockReturnValue(reads.promise)
    const first = render(<Route.component />)
    first.unmount()
    reads.resolve([null, null, null])
    await flush()
    expect(mocks.getAgentSession).not.toHaveBeenCalled()

    const remoteSession = deferred<any>()
    mocks.readCacheEntry.mockReset().mockResolvedValue(null)
    mocks.getAgentSession.mockReset().mockReturnValueOnce(remoteSession.promise)
    mocks.listAgentMessages.mockReset().mockResolvedValue([])
    mocks.getAgentSessionHandoff.mockReset().mockResolvedValue(null)
    const second = render(<Route.component />)
    await flush()
    second.unmount()
    remoteSession.resolve(makeSession({ title: 'Ignored remote' }))
    await flush()
    expect(mocks.writeCache).not.toHaveBeenCalled()

    // sync throw with navigator missing, online, and offline
    mocks.readCacheEntry.mockReset().mockResolvedValue(null)
    mocks.listAgentMessages.mockReset().mockImplementation(() => {
      throw new Error('sync throw')
    })
    mocks.getAgentSession.mockReset().mockResolvedValue(null)
    mocks.getAgentSessionHandoff.mockReset().mockResolvedValue(null)
    vi.stubGlobal('navigator', undefined)
    try {
      const noNavigator = render(<Route.component />)
      await flush()
      expect(screen.getByRole('heading', { name: 'Session not found' })).toBeInTheDocument()
      noNavigator.unmount()

      vi.stubGlobal('navigator', { onLine: true })
      const online = render(<Route.component />)
      await flush()
      expect(screen.getByRole('heading', { name: 'Session not found' })).toBeInTheDocument()
      online.unmount()

      vi.stubGlobal('navigator', { onLine: false })
      const offline = render(<Route.component />)
      await flush()
      expect(screen.getByRole('heading', { name: 'This session is not available' })).toBeInTheDocument()
      offline.unmount()
    } finally {
      vi.unstubAllGlobals()
    }

    // throw after unmount inside catch, so isCancelled short-circuits
    let view: ReturnType<typeof render>
    mocks.listAgentMessages.mockReset().mockImplementation(() => {
      view.unmount()
      throw new Error('after unmount')
    })
    view = render(<Route.component />)
    await flush()
  })

  it('handles sync events, local message reload success and rejection, and filtering', async () => {
    const now = new Date().toISOString()
    const session = makeSession({ title: 'Event session' })
    mocks.loaderData = {
      signedIn: true,
      sessionId: 's1',
      session,
      handoff: null,
      offline: false,
      fromServer: true,
      messages: [],
    }
    mocks.readCacheEntry.mockImplementation((key: string) =>
      key === 'agent:session:s1'
        ? Promise.resolve({ items: [session], savedAt: now })
        : Promise.resolve(null),
    )
    mocks.getAgentSession.mockResolvedValue(null)
    mocks.listAgentMessages.mockResolvedValue([])
    mocks.getAgentSessionHandoff.mockResolvedValue(null)
    mocks.listLocalAgentMessages.mockResolvedValue([
      makeMessage({ id: 'local-sync', content: 'Synced local message' }),
    ])
    const view = render(<Route.component />)
    await flush()
    mocks.getAgentSession.mockClear()
    mocks.listLocalAgentMessages.mockClear()

    await act(async () => {
      window.dispatchEvent(new CustomEvent('kylrix-local-synced', { detail: null }))
      window.dispatchEvent(new CustomEvent('kylrix-local-synced', { detail: { kind: 'goal', id: 's1' } }))
      window.dispatchEvent(new CustomEvent('kylrix-local-synced', { detail: { kind: 'agent', id: 'other' } }))
    })
    await flush()
    expect(mocks.listLocalAgentMessages).not.toHaveBeenCalled()

    mocks.listLocalAgentMessages.mockRejectedValueOnce(new Error('local fail'))
    await act(async () => {
      window.dispatchEvent(new CustomEvent('kylrix-local-synced', { detail: { kind: 'agent', id: 's1' } }))
    })
    await flush()
    expect(mocks.listLocalAgentMessages).toHaveBeenCalled()
    expect(mocks.getAgentSession).toHaveBeenCalled()

    mocks.getAgentSession.mockClear()
    await act(async () => {
      window.dispatchEvent(new CustomEvent('kylrix-local-synced', { detail: { kind: 'agent', id: 's1' } }))
    })
    await flush()
    expect(screen.getByText('Synced local message')).toBeInTheDocument()
    view.unmount()
  })

  it('polls messages on interval, focus, and visibility and skips hidden documents', async () => {
    const session = makeSession({ title: 'Polling session' })
    mocks.loaderData = {
      signedIn: true,
      sessionId: 's1',
      session,
      handoff: null,
      offline: false,
      fromServer: true,
      messages: [],
    }
    const now = new Date().toISOString()
    mocks.readCacheEntry.mockImplementation((key: string) =>
      key === 'agent:session:s1'
        ? Promise.resolve({ items: [session], savedAt: now })
        : Promise.resolve(null),
    )
    let intervalCallback: (() => void) | null = null
    const setIntervalSpy = vi
      .spyOn(window, 'setInterval')
      .mockImplementation(((callback: any) => {
        intervalCallback = callback
        return 777 as any
      }) as any)
    const clearIntervalSpy = vi.spyOn(window, 'clearInterval').mockImplementation(() => undefined)
    const hiddenDescriptor = Object.getOwnPropertyDescriptor(document, 'hidden')
    let hidden = false
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => hidden,
    })
    try {
      mocks.listAgentMessages.mockResolvedValue([])
      const view = render(<Route.component />)
      await flush()
      expect(intervalCallback).not.toBeNull()
      expect(mocks.listAgentMessages).not.toHaveBeenCalled()

      hidden = true
      await act(async () => {
        intervalCallback?.()
      })
      await flush()
      expect(mocks.listAgentMessages).not.toHaveBeenCalled()

      hidden = false
      // matching signature (0:) does not bump revalidate tick
      await act(async () => {
        intervalCallback?.()
      })
      await flush()
      expect(mocks.listAgentMessages).toHaveBeenCalledTimes(1)
      expect(mocks.getAgentSession).not.toHaveBeenCalled()

      // different signature bumps revalidate tick
      mocks.getAgentSession.mockClear()
      const latestMessage = makeMessage({ id: 'm-new', content: 'Fresh message' })
      mocks.listAgentMessages.mockResolvedValue([latestMessage])
      await act(async () => {
        intervalCallback?.()
      })
      await flush()
      expect(mocks.getAgentSession).toHaveBeenCalled()

      // rejection keeps polling
      mocks.listAgentMessages.mockRejectedValueOnce(new Error('poll failed'))
      await act(async () => {
        intervalCallback?.()
      })
      await flush()

      // focus/visibility events trigger ticks
      mocks.listAgentMessages.mockResolvedValue([])
      await act(async () => {
        window.dispatchEvent(new Event('focus'))
        document.dispatchEvent(new Event('visibilitychange'))
      })
      await flush()
      expect(mocks.listAgentMessages).toHaveBeenCalled()

      view.unmount()
      expect(clearIntervalSpy).toHaveBeenCalledWith(777)
      const callsAfterUnmount = mocks.listAgentMessages.mock.calls.length
      await act(async () => {
        window.dispatchEvent(new Event('focus'))
      })
      expect(mocks.listAgentMessages.mock.calls.length).toBe(callsAfterUnmount)
    } finally {
      setIntervalSpy.mockRestore()
      clearIntervalSpy.mockRestore()
      if (hiddenDescriptor) Object.defineProperty(document, 'hidden', hiddenDescriptor)
    }
  })

  it('synchronizes pending deletes, creates, updates, messages, and checkpoints with retry safety', async () => {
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
    mocks.readCacheEntry.mockResolvedValue(null)

    // pending delete
    mocks.getLocalAgentSession.mockResolvedValueOnce({
      ...session,
      localOnly: true,
      pendingDelete: true,
    })
    const deleteView = render(<Route.component />)
    await flush()
    expect(mocks.deleteAgentSession).toHaveBeenCalledWith({ data: { id: 's1' } })
    expect(mocks.deleteLocalAgentSession).toHaveBeenCalledWith('s1')
    deleteView.unmount()
    mocks.deleteAgentSession.mockClear()
    mocks.deleteLocalAgentSession.mockClear()

    // pending create public
    mocks.getLocalAgentSession.mockResolvedValueOnce({
      ...session,
      localOnly: true,
      pendingAction: 'create',
      isPublic: true,
    })
    const createView = render(<Route.component />)
    await flush()
    expect(mocks.createAgentSession).toHaveBeenCalledWith({
      data: { id: 's1', title: session.title, workspaceId: session.workspaceId },
    })
    expect(mocks.setAgentSessionPublic).toHaveBeenCalledWith({
      data: { id: 's1', isPublic: true },
    })
    expect(mocks.deleteLocalAgentSession).toHaveBeenCalledWith('s1')
    createView.unmount()
    mocks.createAgentSession.mockClear()
    mocks.setAgentSessionPublic.mockClear()
    mocks.deleteLocalAgentSession.mockClear()

    // pending create private and pending update
    mocks.getLocalAgentSession.mockResolvedValueOnce({
      ...session,
      localOnly: true,
      pendingAction: 'create',
      isPublic: false,
    })
    const privateCreate = render(<Route.component />)
    await flush()
    expect(mocks.createAgentSession).toHaveBeenCalled()
    expect(mocks.setAgentSessionPublic).not.toHaveBeenCalled()
    privateCreate.unmount()
    mocks.createAgentSession.mockClear()

    mocks.getLocalAgentSession.mockResolvedValueOnce({
      ...session,
      title: 'Updated title',
      isPinned: true,
      isPublic: true,
      localOnly: true,
      pendingAction: 'update',
    })
    const updateView = render(<Route.component />)
    await flush()
    expect(mocks.updateAgentSession).toHaveBeenCalledWith({
      data: { id: 's1', title: 'Updated title', isPinned: true },
    })
    expect(mocks.setAgentSessionPublic).toHaveBeenCalledWith({
      data: { id: 's1', isPublic: true },
    })
    expect(mocks.deleteLocalAgentSession).toHaveBeenCalledWith('s1')
    updateView.unmount()
    mocks.getLocalAgentSession.mockReset().mockResolvedValue(null)

    // pending messages alone trigger tick; checkpoints sync individually
    mocks.listLocalAgentMessages.mockResolvedValueOnce([makeMessage({ id: 'pm', localOnly: true })])
    const messageView = render(<Route.component />)
    await flush()
    expect(mocks.getAgentSession).toHaveBeenCalled()
    messageView.unmount()
    mocks.listLocalAgentMessages.mockReset().mockResolvedValue([])

    mocks.listLocalAgentCheckpoints.mockResolvedValueOnce([
      { id: 'cp1', sessionId: 's1', summary: 'One', kind: 'progress', createdAt: '2026-01-01', localOnly: true },
      { id: 'cp2', sessionId: 's1', summary: 'Two', kind: 'decision', createdAt: '2026-01-02', localOnly: true },
    ])
    const checkpointView = render(<Route.component />)
    await flush()
    expect(mocks.addAgentCheckpoint).toHaveBeenCalledTimes(2)
    expect(mocks.deleteLocalAgentCheckpoint).toHaveBeenCalledWith('cp1')
    expect(mocks.deleteLocalAgentCheckpoint).toHaveBeenCalledWith('cp2')
    checkpointView.unmount()
    mocks.listLocalAgentCheckpoints.mockReset().mockResolvedValue([])
    mocks.addAgentCheckpoint.mockClear()
    mocks.deleteLocalAgentCheckpoint.mockClear()

    // checkpoint sync error keeps queued state and resets syncing guard
    mocks.listLocalAgentCheckpoints.mockResolvedValueOnce([
      { id: 'cp-err', sessionId: 's1', summary: 'Err', kind: 'progress', createdAt: '2026-01-01', localOnly: true },
    ])
    mocks.addAgentCheckpoint.mockRejectedValueOnce(new Error('sync failed'))
    const errorView = render(<Route.component />)
    await flush()
    expect(mocks.addAgentCheckpoint).toHaveBeenCalledTimes(1)
    expect(mocks.deleteLocalAgentCheckpoint).not.toHaveBeenCalled()
    errorView.unmount()
    mocks.listLocalAgentCheckpoints.mockReset().mockResolvedValue([])

    // syncing guard prevents concurrent duplicate sync
    mocks.addAgentCheckpoint.mockReset()
    const checkpointDeferred = deferred<void>()
    mocks.listLocalAgentCheckpoints.mockResolvedValueOnce([
      { id: 'cp-wait', sessionId: 's1', summary: 'Wait', kind: 'progress', createdAt: '2026-01-01', localOnly: true },
    ])
    mocks.addAgentCheckpoint.mockReturnValueOnce(checkpointDeferred.promise)
    const syncingView = render(<Route.component />)
    await flush()
    expect(mocks.addAgentCheckpoint).toHaveBeenCalledTimes(1)
    mocks.onlineTick = 1
    syncingView.rerender(<Route.component />)
    await flush()
    expect(mocks.addAgentCheckpoint).toHaveBeenCalledTimes(1)
    checkpointDeferred.resolve()
    await flush()
    syncingView.unmount()
  })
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
    render(<Route.component />)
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
    const view = render(<Route.component />)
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
    const view = render(<Route.component />)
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
    const view = render(<Route.component />)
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
    const untitled = render(<Route.component />)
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
    const view = render(<Route.component />)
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
    const localView = render(<Route.component />)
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
      const view = render(<Route.component />)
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
      const failed = render(<Route.component />)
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
      const offlineView = render(<Route.component />)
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
      const dropView = render(<Route.component />)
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
      const createView = render(<Route.component />)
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
      const pendingView = render(<Route.component />)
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
      const view = render(<Route.component />)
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
      view.rerender(<Route.component />)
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
    const view = render(<Route.component />)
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
