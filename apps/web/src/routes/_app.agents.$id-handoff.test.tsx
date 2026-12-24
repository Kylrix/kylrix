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

    render(<RouteComponent />)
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
    const first = render(<RouteComponent />)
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
    const second = render(<RouteComponent />)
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
    render(<RouteComponent />)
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
    const first = render(<RouteComponent />)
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
    render(<RouteComponent />)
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
    const view = render(<RouteComponent />)
    await flush()
    expect(screen.getByPlaceholderText('Session name')).toHaveValue('Base session')

    mocks.liveSession = makeSession({ title: 'Local live', localOnly: true })
    view.rerender(<RouteComponent />)
    await flush()
    expect(screen.getByPlaceholderText('Session name')).toHaveValue('Base session')

    mocks.liveSession = makeSession({ title: 'Live newer', updatedAt: '2026-02-01T00:00:00.000Z' })
    view.rerender(<RouteComponent />)
    await flush()
    expect(screen.getByPlaceholderText('Session name')).toHaveValue('Live newer')

    mocks.liveSession = makeSession({ title: 'Live older', updatedAt: '2026-01-01T00:00:00.000Z' })
    view.rerender(<RouteComponent />)
    await flush()
    expect(screen.getByPlaceholderText('Session name')).toHaveValue('Live newer')

    mocks.liveSession = makeSession({ title: 'No timestamp', updatedAt: undefined })
    view.rerender(<RouteComponent />)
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
    const second = render(<RouteComponent />)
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
    const first = render(<RouteComponent />)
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
    const second = render(<RouteComponent />)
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
    const third = render(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'This session is not available' })).toBeInTheDocument()
    third.unmount()

    // local mode cache read cancellation
    const cacheRead = deferred<any>()
    mocks.readCacheEntry.mockReset().mockReturnValue(cacheRead.promise)
    const fourth = render(<RouteComponent />)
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
    render(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Nothing here yet' })).toBeInTheDocument()
  })
})
