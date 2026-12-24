// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loaderData: {
    signedIn: true,
    flow: null as any,
    activation: null as any,
    runs: [] as any[],
    offline: false,
    fromServer: false,
  },
  params: { id: 'f1' },
  shellUser: { id: 'u1' } as { id: string } | null,
  liveFlow: null as any,
  readCacheSync: vi.fn(),
  readCacheEntry: vi.fn(),
  writeCache: vi.fn(),
  getLocalFlow: vi.fn(),
  buildPendingFlowUpdate: vi.fn(),
  buildPendingFlowDelete: vi.fn(),
  deleteLocalFlow: vi.fn(),
  saveLocalFlow: vi.fn(),
  cancelPending: vi.fn(),
  enqueuePending: vi.fn(),
  nudgeSync: vi.fn(),
  getFlow: vi.fn(),
  getFlowActivation: vi.fn(),
  listFlowRuns: vi.fn(),
  installFlow: vi.fn(),
  uninstallFlow: vi.fn(),
  updateFlowActivation: vi.fn(),
  runFlowNow: vi.fn(),
  getCurrentSession: vi.fn(),
  getShellState: vi.fn(),
  useLiveObjectRow: vi.fn(),
  useShellSession: vi.fn(),
  openShare: vi.fn(),
  shareConfig: null as any,
  overflowProps: null as any,
  builderProps: null as any,
  builderChange: null as (() => void) | null,
  pageHead: vi.fn((args: any) => ({ kind: 'page', args })),
  plainExcerpt: vi.fn((text: any, fallback: any) => text || fallback),
  ogImageUrl: vi.fn((args: any) => ({ kind: 'image', args })),
  formatRelativeTime: vi.fn((value?: string) => (value ? `rel:${value}` : null)),
  validateFlowDraft: vi.fn(),
  navigate: vi.fn(),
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
  useNavigate: () => mocks.navigate,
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
        disabled={props.disabled}
        onClick={() => void props.onDelete()}
      >
        overflow
      </button>
    )
  },
}))

vi.mock('../components/shell/PageHeader', () => ({
  PageHeader: ({
    title,
    description,
  }: {
    title: string
    description: string
  }) => (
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
  formatRelativeTime: mocks.formatRelativeTime,
}))

vi.mock('../lib/offline/flow-store', () => ({
  buildPendingFlowDelete: mocks.buildPendingFlowDelete,
  buildPendingFlowUpdate: mocks.buildPendingFlowUpdate,
  deleteLocalFlow: mocks.deleteLocalFlow,
  getLocalFlow: mocks.getLocalFlow,
  saveLocalFlow: mocks.saveLocalFlow,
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
    return mocks.liveFlow
  },
}))

vi.mock('../lib/offline/store', () => ({
  readCacheEntry: mocks.readCacheEntry,
  readCacheSync: mocks.readCacheSync,
  writeCache: mocks.writeCache,
}))

vi.mock('../server/flows', () => ({
  getFlow: mocks.getFlow,
  getFlowActivation: mocks.getFlowActivation,
  installFlow: mocks.installFlow,
  listFlowRuns: mocks.listFlowRuns,
  runFlowNow: mocks.runFlowNow,
  uninstallFlow: mocks.uninstallFlow,
  updateFlowActivation: mocks.updateFlowActivation,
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
  MarkdownEditor: ({
    value,
    onChange,
    placeholder,
  }: {
    value: string
    onChange: (value: string) => void
    placeholder: string
  }) => (
    <textarea
      aria-label="description editor"
      placeholder={placeholder}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}))

vi.mock('../components/flows/FlowBuilder', () => ({
  FlowBuilder: (props: any) => {
    mocks.builderProps = props
    return (
      <div data-testid="flow-builder">
        <div data-testid="builder-steps">{props.value.steps.length}</div>
        <button
          type="button"
          onClick={() => {
            props.onChange({
              steps: [{ title: 'Changed step' }],
              triggers: [{ title: 'Changed trigger' }],
            })
          }}
        >
          Change flow
        </button>
      </div>
    )
  },
  FlowRecipeSummary: ({
    triggers,
    steps,
  }: {
    triggers: any[]
    steps: any[]
  }) => (
    <div data-testid="recipe-summary">
      {steps.length} steps / {triggers.length} triggers
    </div>
  ),
}))

vi.mock('../lib/flows/flow-catalog', () => ({
  validateFlowDraft: mocks.validateFlowDraft,
}))

import { Route } from './_app.flows.$id'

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

const makeFlow = (overrides: Record<string, any> = {}) => ({
  id: 'f1',
  workflowId: 'wf1',
  name: 'Daily digest',
  description: 'Summarize the day',
  kind: 'automation',
  isPublic: false,
  workspaceId: 'w1',
  reviewStatus: null,
  stepCount: 1,
  triggerCount: 2,
  installCount: 3,
  version: 2,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
  steps: [{ title: 'Step one', params: { channel: 'general' } }, { title: 'Step two' }],
  triggers: [{ title: 'Trigger one', type: 'created' }],
  isOwner: true,
  ...overrides,
})

const resetDefaults = () => {
  mocks.loaderData = {
    signedIn: true,
    flow: null,
    activation: null,
    runs: [],
    offline: false,
    fromServer: false,
  }
  mocks.params = { id: 'f1' }
  mocks.shellUser = { id: 'u1' }
  mocks.liveFlow = null
  mocks.shareConfig = null
  mocks.overflowProps = null
  mocks.builderProps = null
  mocks.builderChange = null

  mocks.readCacheSync.mockReset().mockReturnValue(null)
  mocks.readCacheEntry.mockReset().mockResolvedValue(null)
  mocks.writeCache.mockReset().mockResolvedValue(undefined)
  mocks.getLocalFlow.mockReset().mockResolvedValue(null)
  mocks.buildPendingFlowUpdate.mockReset().mockImplementation((flow: any, patch: any) => ({
    ...flow,
    ...patch,
    steps: patch.steps ?? flow.steps,
    triggers: patch.triggers ?? flow.triggers,
    detailSteps: patch.steps ?? flow.steps,
    detailTriggers: patch.triggers ?? flow.triggers,
    localOnly: true,
    pendingAction: flow.localOnly && flow.pendingAction === 'create' ? 'create' : 'update',
  }))
  mocks.buildPendingFlowDelete.mockReset().mockImplementation((flow: any) => ({
    ...flow,
    localOnly: true,
    pendingDelete: true,
  }))
  mocks.deleteLocalFlow.mockReset().mockResolvedValue(undefined)
  mocks.saveLocalFlow.mockReset().mockResolvedValue(undefined)
  mocks.cancelPending.mockReset().mockResolvedValue(undefined)
  mocks.enqueuePending.mockReset().mockResolvedValue(undefined)
  mocks.nudgeSync.mockReset()
  mocks.getFlow.mockReset().mockResolvedValue(null)
  mocks.getFlowActivation.mockReset().mockResolvedValue(null)
  mocks.listFlowRuns.mockReset().mockResolvedValue([])
  mocks.installFlow.mockReset().mockResolvedValue(undefined)
  mocks.uninstallFlow.mockReset().mockResolvedValue(undefined)
  mocks.updateFlowActivation.mockReset().mockResolvedValue(undefined)
  mocks.runFlowNow.mockReset().mockResolvedValue({ ran: true })
  mocks.getCurrentSession.mockReset().mockResolvedValue({ id: 'u1' })
  mocks.getShellState.mockReset().mockReturnValue({ user: { id: 'u1' } })
  mocks.useLiveObjectRow.mockReset()
  mocks.useShellSession.mockReset().mockImplementation(() => ({ user: mocks.shellUser }))
  mocks.openShare.mockReset().mockImplementation((config: any) => {
    mocks.shareConfig = config
  })
  mocks.pageHead.mockReset().mockImplementation((args: any) => ({ kind: 'page', args }))
  mocks.plainExcerpt
    .mockReset()
    .mockImplementation((text: any, fallback: any) => text || fallback)
  mocks.ogImageUrl.mockReset().mockImplementation((args: any) => ({ kind: 'image', args }))
  mocks.formatRelativeTime
    .mockReset()
    .mockImplementation((value?: string) => (value ? `rel:${value}` : null))
  mocks.validateFlowDraft.mockReset().mockReturnValue([])
  mocks.navigate.mockReset().mockResolvedValue(undefined)
}

beforeEach(() => {
  vi.clearAllMocks()
  resetDefaults()
})

describe('flow detail loader and head', () => {
  it('loads shell state in the browser and server data in the loader', async () => {
    expect(await (Route as any).loader({ params: { id: 'f1' } })).toEqual({
      signedIn: true,
      flow: null,
      activation: null,
      runs: [],
      offline: false,
      fromServer: false,
    })
    mocks.getShellState.mockReturnValueOnce(null)
    expect(await (Route as any).loader({ params: { id: 'f1' } })).toMatchObject({
      signedIn: false,
    })
    expect(mocks.getShellState).toHaveBeenCalledTimes(2)

    vi.stubGlobal('window', undefined)
    try {
      const flow = makeFlow()
      const activation = { installed: true, enabled: true, surfaces: ['web'] }
      const runs = [{ id: 'r1' }]
      mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
      mocks.getFlow.mockResolvedValueOnce(flow)
      mocks.getFlowActivation.mockResolvedValueOnce(activation)
      mocks.listFlowRuns.mockResolvedValueOnce(runs)
      const loaded = await (Route as any).loader({ params: { id: 'f1' } })
      expect(loaded).toEqual({
        signedIn: true,
        flow,
        activation,
        runs,
        offline: false,
        fromServer: true,
      })
      expect(mocks.getFlow).toHaveBeenCalledWith({ data: { id: 'f1' } })
      expect(mocks.getFlowActivation).toHaveBeenCalledWith({ data: { id: 'f1' } })
      expect(mocks.listFlowRuns).toHaveBeenCalledWith({ data: { id: 'f1' } })

      mocks.getCurrentSession.mockResolvedValueOnce(null)
      mocks.getFlow.mockClear()
      mocks.getFlowActivation.mockClear()
      mocks.listFlowRuns.mockClear()
      expect(await (Route as any).loader({ params: { id: 'f2' } })).toEqual({
        signedIn: false,
        flow: null,
        activation: null,
        runs: [],
        offline: false,
        fromServer: true,
      })
      expect(mocks.getFlow).not.toHaveBeenCalled()

      mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
      mocks.getFlow.mockResolvedValueOnce(null)
      expect(await (Route as any).loader({ params: { id: 'f3' } })).toEqual({
        signedIn: true,
        flow: null,
        activation: null,
        runs: [],
        offline: false,
        fromServer: true,
      })
      expect(mocks.getFlowActivation).not.toHaveBeenCalled()

      mocks.getCurrentSession.mockRejectedValueOnce(new Error('offline'))
      expect(await (Route as any).loader({ params: { id: 'f1' } })).toEqual({
        signedIn: false,
        flow: null,
        activation: null,
        runs: [],
        offline: true,
        fromServer: false,
      })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('builds page head metadata for public, private, and missing flows', () => {
    const privateFlow = makeFlow({ isPublic: false })
    expect(
      (Route as any).head({
        loaderData: { flow: privateFlow },
        params: { id: 'f1' },
      }),
    ).toEqual({ kind: 'page', args: expect.any(Object) })
    expect(mocks.pageHead).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Daily digest · Kylrix',
        path: '/flows/f1',
        image: {
          kind: 'image',
          args: { kind: 'flow', id: 'f1', version: '2' },
        },
        imageAlt: 'Daily digest',
        noindex: true,
      }),
    )
    expect(mocks.plainExcerpt).toHaveBeenCalledWith(
      'Summarize the day',
      'Automate this workflow on Kylrix.',
      160,
    )

    const publicFlow = makeFlow({
      name: '',
      description: '',
      isPublic: true,
      version: 0,
    })
    mocks.pageHead.mockClear()
    mocks.ogImageUrl.mockClear()
    mocks.plainExcerpt.mockClear()
    ;(Route as any).head({
      loaderData: { flow: publicFlow },
      params: { id: 'f9' },
    })
    expect(mocks.pageHead).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Flow · Kylrix',
        imageAlt: 'Flow',
        noindex: false,
        image: { kind: 'image', args: { kind: 'flow', id: 'f9', version: null } },
      }),
    )
    expect(mocks.plainExcerpt).toHaveBeenCalledWith(
      '',
      'Automate this workflow on Kylrix.',
      160,
    )

    mocks.pageHead.mockClear()
    mocks.ogImageUrl.mockClear()
    ;(Route as any).head({ loaderData: undefined, params: { id: 'fx' } })
    expect(mocks.pageHead).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Flow · Kylrix',
        noindex: false,
        image: { kind: 'image', args: { kind: 'flow', id: 'fx', version: null } },
      }),
    )
  })
})

describe('flow detail rendering and caching', () => {
  it('renders a loaded flow, opens the share panel for private and public flows', async () => {
    const flow = makeFlow({
      name: '',
      description: '',
      stepCount: 2,
      triggerCount: 1,
      isPublic: false,
      workspaceId: null,
    })
    mocks.loaderData.flow = flow
    mocks.readCacheSync.mockImplementation((key: string) =>
      key === 'flows'
        ? { items: [{ id: 'f1', name: 'One' }, { id: 'f2', name: 'Two' }] }
        : null,
    )
    const view = render(<Route.component />)
    await flush()

    expect(screen.getByRole('heading', { name: 'Untitled flow' })).toBeInTheDocument()
    expect(screen.getByText(/automation · 2 steps · 1 trigger/)).toBeInTheDocument()
    expect(screen.getByText('No description yet. Use Edit to add one.')).toBeInTheDocument()
    expect(screen.getByText('Sign in to install and run this flow.')).toBeInTheDocument()
    expect(screen.getByText('2 steps / 1 triggers')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /All flows/i })).toHaveAttribute('href', '/flows')
    expect(mocks.overflowProps.workspaceId).toBeNull()
    expect(mocks.builderProps).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /Share$/ }))
    expect(mocks.shareConfig).toMatchObject({
      resourceType: 'flow',
      resourceId: 'f1',
      title: 'Untitled',
      isPublic: false,
      accentColor: '#A855F7',
    })
    let link: string | null = null
    await act(async () => {
      link = await mocks.shareConfig.getShareUrl()
    })
    expect(link).toBe(`${window.location.origin}/flow/f1`)
    expect(mocks.buildPendingFlowUpdate).toHaveBeenCalledWith(flow, { isPublic: true })
    expect(mocks.saveLocalFlow).toHaveBeenCalled()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('flow', 'f1', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    await flush()
    expect(screen.getByRole('heading', { name: 'Untitled flow' })).toBeInTheDocument()

    await act(async () => {
      await mocks.shareConfig.disableShare()
    })
    await act(async () => {
      expect(await mocks.shareConfig.enableShare()).toBe(`${window.location.origin}/flow/f1`)
    })

    view.unmount()

    const publicFlow = makeFlow({
      name: 'Public flow',
      description: 'Public description',
      isPublic: true,
      stepCount: 1,
      triggerCount: 1,
      workspaceId: 'w9',
    })
    mocks.loaderData.flow = publicFlow
    mocks.readCacheSync.mockReturnValue(null)
    mocks.buildPendingFlowUpdate.mockClear()
    mocks.saveLocalFlow.mockClear()
    mocks.openShare.mockClear()
    render(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Public flow' })).toBeInTheDocument()
    expect(screen.getByText(/1 step · 1 trigger/)).toBeInTheDocument()
    expect(screen.getByTestId('markdown-content')).toHaveTextContent('Public description')
    expect(screen.getByText('2 steps / 1 triggers')).toBeInTheDocument()
    expect(mocks.overflowProps.workspaceId).toBe('w9')
    fireEvent.click(screen.getByRole('button', { name: /Manage sharing/ }))
    expect(mocks.shareConfig).toMatchObject({
      title: 'Public flow',
      isPublic: true,
    })
    let publicLink: string | null = null
    await act(async () => {
      publicLink = await mocks.shareConfig.getShareUrl()
    })
    expect(publicLink).toBe(`${window.location.origin}/flow/f1`)
    expect(mocks.buildPendingFlowUpdate).not.toHaveBeenCalled()
  })

  it('shows local unavailable and signed-in not-found states', async () => {
    mocks.shellUser = null
    mocks.loaderData.signedIn = false
    const first = render(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Flow' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'This flow is not available' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
    first.unmount()

    mocks.shellUser = { id: 'u1' }
    mocks.loaderData.offline = false
    render(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Flow not found' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Back to flows/i })).toHaveAttribute('href', '/flows')
  })

  it('hydrates from synchronous caches, including list fallback metadata', async () => {
    const detail = makeFlow({ name: 'Cached detail', description: 'Cached' })
    mocks.shellUser = null
    mocks.readCacheSync.mockImplementation((key: string) =>
      key === 'flow:f1' ? { items: [detail] } : null,
    )
    mocks.readCacheEntry.mockImplementation((key: string) =>
      Promise.resolve(key === 'flow:f1' ? { items: [detail] } : null),
    )
    const first = render(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Cached detail' })).toBeInTheDocument()
    first.unmount()

    const summary = makeFlow({
      name: 'Cached list',
      description: '',
      steps: undefined,
      triggers: undefined,
    })
    mocks.readCacheSync.mockImplementation((key: string) =>
      key === 'flows' ? { items: [summary] } : null,
    )
    mocks.readCacheEntry.mockImplementation((key: string) =>
      Promise.resolve(key === 'flows' ? { items: [summary] } : null),
    )
    render(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Cached list' })).toBeInTheDocument()
    expect(screen.getByText('No description yet. Use Edit to add one.')).toBeInTheDocument()
  })

  it('loads local-mode cache detail, list fallback, and handles cache failures', async () => {
    mocks.shellUser = null
    const detail = makeFlow({ name: 'Local detail cache' })
    mocks.readCacheEntry.mockImplementation((key: string) =>
      Promise.resolve(key === 'flow:f1' ? { items: [detail] } : null),
    )
    const first = render(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Local detail cache' })).toBeInTheDocument()
    expect(mocks.readCacheEntry).toHaveBeenCalledTimes(1)
    first.unmount()

    mocks.readCacheEntry.mockReset()
    const summary = makeFlow({
      name: 'Local list cache',
      description: 'list',
      steps: undefined,
      triggers: undefined,
    })
    mocks.readCacheEntry.mockImplementation((key: string) =>
      Promise.resolve(key === 'flows' ? { items: [{ id: 'other', name: 'Other' }, summary] } : { items: [] }),
    )
    const second = render(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Local list cache' })).toBeInTheDocument()
    expect(screen.getByText('0 steps / 0 triggers')).toBeInTheDocument()
    second.unmount()

    mocks.readCacheEntry.mockReset().mockRejectedValue(new Error('bad cache'))
    mocks.readCacheSync.mockReturnValue(null)
    render(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'This flow is not available' })).toBeInTheDocument()
    expect(mocks.readCacheEntry).toHaveBeenCalledTimes(2)
  })

  it('cancels local cache reads on unmount before and after list lookup', async () => {
    mocks.shellUser = null
    const detail = deferred<any>()
    mocks.readCacheEntry.mockReturnValueOnce(detail.promise)
    const first = render(<Route.component />)
    expect(mocks.readCacheEntry).toHaveBeenCalledTimes(1)
    first.unmount()
    detail.resolve({ items: [makeFlow({ name: 'Ignored detail' })] })
    await flush()

    mocks.readCacheEntry.mockReset()
    const list = deferred<any>()
    mocks.readCacheEntry.mockImplementation((key: string) =>
      key === 'flow:f1' ? Promise.resolve({ items: [] }) : list.promise,
    )
    const second = render(<Route.component />)
    await flush()
    expect(mocks.readCacheEntry).toHaveBeenCalledTimes(2)
    second.unmount()
    list.resolve({ items: [makeFlow({ name: 'Ignored list' })] })
    await flush()
  })

  it('applies live local and non-local rows including update ordering', async () => {
    const base = makeFlow({ name: 'Base flow' })
    mocks.loaderData.flow = base
    const view = render(<Route.component />)
    await flush()

    mocks.liveFlow = {
      id: 'f1',
      name: 'Local live',
      detailSteps: [{ title: 'Live step' }],
      detailTriggers: [{ title: 'Live trigger' }],
    }
    view.rerender(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Local live' })).toBeInTheDocument()
    expect(mocks.builderProps).toBeNull()

    mocks.liveFlow = {
      id: 'f1',
      name: 'Local pending action',
      pendingAction: 'update',
    }
    view.rerender(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Local pending action' })).toBeInTheDocument()

    mocks.liveFlow = {
      id: 'f1',
      name: 'Local only',
      localOnly: true,
    }
    view.rerender(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Local only' })).toBeInTheDocument()
    view.unmount()

    mocks.liveFlow = null
    mocks.loaderData.flow = null
    mocks.shellUser = { id: 'u1' }
    const second = render(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Flow not found' })).toBeInTheDocument()

    mocks.liveFlow = makeFlow({
      name: 'Live newer',
      description: 'desc',
      updatedAt: '2026-02-01T00:00:00.000Z',
    })
    second.rerender(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Live newer' })).toBeInTheDocument()

    mocks.liveFlow = makeFlow({
      name: 'Live older',
      description: 'desc',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    second.rerender(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Live newer' })).toBeInTheDocument()

    mocks.liveFlow = makeFlow({
      name: 'Live newest',
      description: 'desc',
      updatedAt: '2026-03-01T00:00:00.000Z',
    })
    second.rerender(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Live newest' })).toBeInTheDocument()
  })

  it('uses non-local live rows in local mode and clears pending rows', async () => {
    mocks.shellUser = null
    mocks.readCacheEntry.mockResolvedValue(null)
    const view = render(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'This flow is not available' })).toBeInTheDocument()

    const live = makeFlow({ name: 'Local mode live', description: 'live' })
    mocks.liveFlow = live
    view.rerender(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Local mode live' })).toBeInTheDocument()
  })

  it('handles pending flow hydration from getLocalFlow and cancellation', async () => {
    const local = {
      ...makeFlow({ name: 'Pending flow' }),
      localOnly: true,
      pendingAction: 'update',
      detailSteps: [{ title: 'Pending step' }],
      detailTriggers: [{ title: 'Pending trigger' }],
    }
    mocks.loaderData.flow = makeFlow({ name: 'Loader flow' })
    mocks.getLocalFlow.mockResolvedValueOnce(local)
    const first = render(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Pending flow' })).toBeInTheDocument()
    first.unmount()

    mocks.getLocalFlow.mockReset()
    const pending = deferred<any>()
    mocks.getLocalFlow.mockReturnValueOnce(pending.promise)
    const second = render(<Route.component />)
    second.unmount()
    pending.resolve(local)
    await flush()
  })

  it('writes detail cache only for fresh signed-in data and skips when offline', async () => {
    const flow = makeFlow()
    mocks.loaderData.flow = flow
    const first = render(<Route.component />)
    await flush()
    expect(mocks.writeCache).toHaveBeenCalledWith('flow:f1', [flow])
    first.unmount()

    mocks.writeCache.mockClear()
    mocks.loaderData.flow = flow
    mocks.loaderData.offline = true
    mocks.shellUser = { id: 'u1' }
    mocks.readCacheSync.mockImplementation((key: string) =>
      key === 'flow:f1' ? { items: [flow] } : null,
    )
    const second = render(<Route.component />)
    await flush()
    expect(mocks.writeCache).not.toHaveBeenCalled()
    second.unmount()
  })
})

describe('flow detail revalidation', () => {
  it('uses fresh cached detail without remote fetch and renders activation plus runs', async () => {
    const detail = makeFlow({ name: 'Fresh cache' })
    const activation = { installed: true, enabled: true, surfaces: ['web'] }
    mocks.readCacheEntry.mockImplementation((key: string) =>
      key === 'flow:f1'
        ? Promise.resolve({ items: [detail], savedAt: new Date().toISOString() })
        : Promise.resolve({ items: [] }),
    )
    mocks.getFlowActivation.mockResolvedValueOnce(activation)
    mocks.listFlowRuns.mockResolvedValueOnce([
      {
        id: 'r1',
        trigger: 'manual',
        surface: 'web',
        status: 'error',
        error: 'Boom',
        durationMs: 120,
        createdAt: '2026-01-03T00:00:00.000Z',
      },
      {
        id: 'r2',
        trigger: 'schedule',
        surface: 'mcp',
        status: 'skipped',
        error: null,
        durationMs: null,
        createdAt: '2026-01-04T00:00:00.000Z',
      },
      {
        id: 'r3',
        trigger: 'hook',
        surface: 'api',
        status: 'ok',
        error: '',
        durationMs: 0,
        createdAt: '2026-01-05T00:00:00.000Z',
      },
    ])
    render(<Route.component />)
    await flush()

    expect(screen.getByRole('heading', { name: 'Fresh cache' })).toBeInTheDocument()
    expect(mocks.getFlow).not.toHaveBeenCalled()
    expect(mocks.listFlowRuns).toHaveBeenCalledWith({ data: { id: 'f1' } })
    expect(screen.getByText('Installed and active')).toBeInTheDocument()
    expect(screen.getByText('Recent runs')).toBeInTheDocument()
    expect(screen.getByText('Boom')).toBeInTheDocument()
    expect(screen.getByText('120ms')).toBeInTheDocument()
    expect(screen.getByText('0ms')).toBeInTheDocument()
    expect(screen.getAllByText('rel:2026-01-03T00:00:00.000Z').length).toBeGreaterThan(0)
  })

  it('keeps an existing loader detail when cached detail is already hydrated', async () => {
    const loaderFlow = makeFlow({ name: 'Loader detail' })
    const cachedDetail = makeFlow({ name: 'Cached detail' })
    mocks.loaderData.flow = loaderFlow
    mocks.readCacheEntry.mockImplementation((key: string) =>
      key === 'flow:f1'
        ? Promise.resolve({ items: [cachedDetail], savedAt: new Date().toISOString() })
        : Promise.resolve(null),
    )
    mocks.listFlowRuns.mockResolvedValueOnce([])
    render(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Loader detail' })).toBeInTheDocument()
    expect(mocks.getFlow).not.toHaveBeenCalled()
    expect(screen.queryByText('Recent runs')).not.toBeInTheDocument()
  })

  it('refreshes remote detail, replaces or prepends list cache rows, and handles rejected subfetches', async () => {
    const base = makeFlow({ name: 'Base' })
    const remote = makeFlow({ name: 'Remote flow' })
    const other = { id: 'f2', name: 'Other' }
    mocks.loaderData.flow = base
    mocks.readCacheEntry.mockImplementation((key: string) =>
      key === 'flow:f1'
        ? Promise.resolve({ items: [] })
        : Promise.resolve({ items: [{ id: 'f1', name: 'List flow' }, other] }),
    )
    mocks.getFlow.mockResolvedValueOnce(remote)
    mocks.getFlowActivation.mockRejectedValueOnce(new Error('activation failed'))
    mocks.listFlowRuns.mockRejectedValueOnce(new Error('runs failed'))
    let rejectedDetail = false
    mocks.writeCache.mockImplementation((key: string, items: any[]) => {
      if (key === 'flow:f1' && items[0]?.name === 'Remote flow' && !rejectedDetail) {
        rejectedDetail = true
        return Promise.reject(new Error('detail cache failed'))
      }
      if (key === 'flows') return Promise.reject(new Error('list cache failed'))
      return Promise.resolve(undefined)
    })
    render(<Route.component />)
    await flush()

    expect(screen.getByRole('heading', { name: 'Remote flow' })).toBeInTheDocument()
    expect(mocks.writeCache).toHaveBeenCalledWith('flows', [remote, other])
    expect(mocks.listFlowRuns).toHaveBeenCalledWith({ data: { id: 'f1' } })
  })

  it('handles cache read and remote fetch failures, prepends new list rows, and skips activation/runs when absent', async () => {
    const remote = makeFlow({ name: 'Remote new' })
    mocks.readCacheEntry.mockRejectedValue(new Error('cache failed'))
    mocks.getFlow.mockResolvedValueOnce(remote)
    mocks.getFlowActivation.mockResolvedValueOnce({
      installed: true,
      enabled: false,
      surfaces: ['web'],
    })
    mocks.listFlowRuns.mockResolvedValueOnce([])
    const first = render(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Remote new' })).toBeInTheDocument()
    expect(mocks.writeCache).toHaveBeenCalledWith('flows', [remote])
    expect(screen.getByText('Installed, paused')).toBeInTheDocument()
    first.unmount()

    mocks.readCacheEntry.mockResolvedValue(null)
    mocks.getFlow.mockRejectedValueOnce(new Error('remote failed'))
    mocks.getFlowActivation.mockResolvedValueOnce({ installed: true, enabled: true, surfaces: ['web'] })
    mocks.listFlowRuns.mockClear()
    render(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Flow not found' })).toBeInTheDocument()
    expect(mocks.listFlowRuns).not.toHaveBeenCalled()
  })

  it('cancels signed-in cache reads after reads, after remote fetch, and during activation fetches', async () => {
    const detailRead = deferred<any>()
    mocks.readCacheEntry.mockImplementation((key: string) =>
      key === 'flow:f1' ? detailRead.promise : Promise.resolve(null),
    )
    const first = render(<Route.component />)
    first.unmount()
    detailRead.resolve({ items: [] })
    await flush()

    mocks.readCacheEntry.mockReset().mockResolvedValue(null)
    const remoteRead = deferred<any>()
    mocks.getFlow.mockReturnValueOnce(remoteRead.promise)
    const second = render(<Route.component />)
    await flush()
    expect(mocks.getFlow).toHaveBeenCalledTimes(1)
    second.unmount()
    remoteRead.resolve(makeFlow({ name: 'Late remote' }))
    await flush()

    mocks.readCacheEntry.mockReset()
    const base = makeFlow({ name: 'Base ready' })
    mocks.loaderData.flow = base
    mocks.readCacheEntry.mockImplementation((key: string) =>
      key === 'flow:f1'
        ? Promise.resolve({ items: [], savedAt: undefined })
        : Promise.resolve({ items: [{ id: 'f1', name: 'Cached list' }] }),
    )
    mocks.getFlow.mockResolvedValueOnce(null)
    const activation = deferred<any>()
    const runs = deferred<any>()
    mocks.getFlowActivation.mockReturnValueOnce(activation.promise)
    mocks.listFlowRuns.mockReturnValueOnce(runs.promise)
    const third = render(<Route.component />)
    await flush()
    expect(mocks.getFlowActivation).toHaveBeenCalledWith({ data: { id: 'f1' } })
    expect(mocks.listFlowRuns).toHaveBeenCalledWith({ data: { id: 'f1' } })
    third.unmount()
    activation.resolve({ installed: true, enabled: true, surfaces: ['web'] })
    runs.resolve([{ id: 'late-run' }])
    await flush()
  })

  it('handles revalidation failures according to navigator state and cancellation', async () => {
    const base = makeFlow({ name: 'Base' })
    mocks.loaderData.flow = base
    mocks.readCacheEntry.mockResolvedValue(null)
    mocks.getFlow.mockImplementationOnce(() => {
      throw new Error('sync fail')
    })
    const first = render(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Base' })).toBeInTheDocument()
    first.unmount()

    vi.stubGlobal('navigator', undefined)
    try {
      mocks.getFlow.mockImplementationOnce(() => {
        throw new Error('sync fail no navigator')
      })
      const second = render(<Route.component />)
      await flush()
      expect(screen.getByRole('heading', { name: 'Base' })).toBeInTheDocument()
      second.unmount()
    } finally {
      vi.unstubAllGlobals()
    }

    vi.stubGlobal('navigator', { onLine: false })
    try {
      mocks.getFlow.mockImplementationOnce(() => {
        throw new Error('offline sync fail')
      })
      const third = render(<Route.component />)
      await flush()
      expect(screen.getByRole('heading', { name: 'This flow is not available' })).toBeInTheDocument()
      third.unmount()
    } finally {
      vi.unstubAllGlobals()
    }

    const read = deferred<any>()
    mocks.readCacheEntry.mockReturnValueOnce(read.promise)
    mocks.getFlow.mockImplementationOnce(() => {
      throw new Error('cancelled sync fail')
    })
    const fourth = render(<Route.component />)
    fourth.unmount()
    read.resolve(null)
    await flush()
  })

  it('listens for matching local sync events and ignores unrelated ones', async () => {
    const detail = makeFlow({ name: 'Cached fresh' })
    mocks.readCacheEntry.mockImplementation((key: string) =>
      key === 'flow:f1'
        ? Promise.resolve({ items: [detail], savedAt: new Date().toISOString() })
        : Promise.resolve({ items: [] }),
    )
    mocks.getFlow.mockResolvedValueOnce(makeFlow({ name: 'After sync' }))
    mocks.getFlowActivation.mockResolvedValue({ installed: true, enabled: true, surfaces: ['web'] })
    render(<Route.component />)
    await flush()
    expect(mocks.getFlow).not.toHaveBeenCalled()

    await act(async () => {
      window.dispatchEvent(
        new CustomEvent('kylrix-local-synced', { detail: { kind: 'goal', id: 'f1' } }),
      )
      window.dispatchEvent(
        new CustomEvent('kylrix-local-synced', { detail: { kind: 'flow', id: 'other' } }),
      )
    })
    await flush()
    expect(mocks.getFlow).not.toHaveBeenCalled()

    await act(async () => {
      window.dispatchEvent(
        new CustomEvent('kylrix-local-synced', { detail: { kind: 'flow', id: 'f1' } }),
      )
    })
    await flush()
    expect(mocks.getFlow).toHaveBeenCalledWith({ data: { id: 'f1' } })
    expect(screen.getByRole('heading', { name: 'After sync' })).toBeInTheDocument()
  })
})

describe('flow detail editing and removal', () => {
  it('edits, validates, and saves via form and builder paths', async () => {
    const flow = makeFlow({
      name: 'Original',
      description: 'Original desc',
      steps: [
        { title: 'Step A', params: { channel: 'general' } },
        { title: 'Step B' },
      ],
      triggers: [{ title: 'Trigger A', tags: ['tag'] }],
    })
    mocks.loaderData.flow = flow
    render(<Route.component />)
    await flush()

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(screen.getByPlaceholderText('Flow name')).toHaveValue('Original')
    expect(screen.getByLabelText('description editor')).toHaveValue('Original desc')
    expect(mocks.builderProps.value.steps[0].params).toEqual({ channel: 'general' })
    expect(mocks.builderProps.value.steps[1].params).toBeUndefined()

    fireEvent.change(screen.getByPlaceholderText('Flow name'), {
      target: { value: 'Updated name' },
    })
    fireEvent.change(screen.getByLabelText('description editor'), {
      target: { value: 'Updated desc' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Change flow' }))
    expect(mocks.builderProps.value.steps[0].title).toBe('Changed step')

    mocks.validateFlowDraft.mockReturnValueOnce(['Issue one'])
    const form = screen.getByPlaceholderText('Flow name').closest('form')!
    fireEvent.submit(form)
    await flush()
    expect(screen.getByText('Issue one')).toBeInTheDocument()
    expect(mocks.buildPendingFlowUpdate).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Save flow' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Change flow' }))
    await flush()
    expect(screen.queryByText('Issue one')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save flow' })).not.toBeDisabled()

    fireEvent.change(screen.getByPlaceholderText('Flow name'), {
      target: { value: '' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save flow' }))
    await flush()
    expect(mocks.validateFlowDraft).toHaveBeenLastCalledWith({
      steps: [{ title: 'Changed step' }],
      triggers: [{ title: 'Changed trigger' }],
    })
    expect(mocks.buildPendingFlowUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'f1' }),
      expect.objectContaining({
        name: 'Original',
        description: 'Updated desc',
        steps: [{ title: 'Changed step' }],
        triggers: [{ title: 'Changed trigger' }],
      }),
    )
    expect(mocks.saveLocalFlow).toHaveBeenCalled()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('flow', 'f1', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    expect(screen.queryByPlaceholderText('Flow name')).not.toBeInTheDocument()
    expect(screen.getByText('1 steps / 1 triggers')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    await flush()
    expect(mocks.builderProps.value.steps[0].title).toBe('Changed step')
    fireEvent.change(screen.getByPlaceholderText('Flow name'), {
      target: { value: 'Builder named' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save flow' }))
    await flush()
    expect(mocks.buildPendingFlowUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'f1' }),
      expect.objectContaining({ name: 'Builder named' }),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.change(screen.getByPlaceholderText('Flow name'), {
      target: { value: 'Form saved' },
    })
    fireEvent.submit(screen.getByPlaceholderText('Flow name').closest('form')!)
    await flush()
    expect(mocks.buildPendingFlowUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'f1' }),
      expect.objectContaining({ name: 'Form saved', description: 'Updated desc' }),
    )
    expect(screen.queryByPlaceholderText('Flow name')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByPlaceholderText('Flow name')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel editing' }))
    expect(screen.queryByPlaceholderText('Flow name')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(screen.queryByPlaceholderText('Flow name')).not.toBeInTheDocument()
  })

  it('guards duplicate saves while a save is already in flight', async () => {
    mocks.loaderData.flow = makeFlow({ name: 'Busy flow' })
    const pendingSave = deferred<void>()
    mocks.saveLocalFlow.mockReturnValueOnce(pendingSave.promise)
    render(<Route.component />)
    await flush()

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.change(screen.getByPlaceholderText('Flow name'), {
      target: { value: 'Busy updated' },
    })
    const form = screen.getByPlaceholderText('Flow name').closest('form')!
    fireEvent.submit(form)
    await flush()
    const savingButtons = screen.getAllByRole('button', { name: 'Saving…' })
    expect(savingButtons).toHaveLength(2)
    savingButtons.forEach((button) => expect(button).toBeDisabled())
    expect(screen.getByRole('button', { name: 'Edit' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Share' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'overflow' })).toBeDisabled()

    fireEvent.submit(form)
    await flush()
    expect(mocks.buildPendingFlowUpdate).toHaveBeenCalledTimes(1)
    expect(mocks.saveLocalFlow).toHaveBeenCalledTimes(1)

    await act(async () => {
      pendingSave.resolve()
    })
    await flush()
    expect(screen.queryByPlaceholderText('Flow name')).not.toBeInTheDocument()
  })

  it('removes synced flows and local pending flows through the right paths', async () => {
    mocks.loaderData.flow = makeFlow({ name: 'To remove' })
    const first = render(<Route.component />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'overflow' }))
    await flush()
    expect(mocks.buildPendingFlowDelete).toHaveBeenCalled()
    expect(mocks.saveLocalFlow).toHaveBeenCalled()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('flow', 'f1', 'delete')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/flows' })
    first.unmount()

    mocks.saveLocalFlow.mockClear()
    mocks.enqueuePending.mockClear()
    mocks.deleteLocalFlow.mockClear()
    mocks.cancelPending.mockClear()
    mocks.buildPendingFlowDelete.mockClear()
    mocks.navigate.mockClear()
    mocks.getLocalFlow.mockResolvedValueOnce({
      ...makeFlow({ name: 'Local create' }),
      localOnly: true,
      pendingAction: 'create',
      detailSteps: [],
      detailTriggers: [],
    })
    const second = render(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Local create' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'overflow' }))
    await flush()
    expect(mocks.deleteLocalFlow).toHaveBeenCalledWith('f1')
    expect(mocks.cancelPending).toHaveBeenCalledWith('flow', 'f1')
    expect(mocks.buildPendingFlowDelete).not.toHaveBeenCalled()
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/flows' })
    second.unmount()

    mocks.getLocalFlow.mockResolvedValueOnce({
      ...makeFlow({ name: 'Local update' }),
      localOnly: true,
      pendingAction: 'update',
      detailSteps: [],
      detailTriggers: [],
    })
    render(<Route.component />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'overflow' }))
    await flush()
    expect(mocks.buildPendingFlowDelete).toHaveBeenCalled()
  })
})

describe('flow activation controls', () => {
  it('installs flows and reports update errors', async () => {
    mocks.loaderData.flow = makeFlow()
    const activation = { installed: false, enabled: false, surfaces: ['web'] }
    mocks.loaderData.activation = activation
    mocks.getFlowActivation.mockResolvedValue(activation)
    render(<Route.component />)
    await flush()
    expect(screen.getByText('Not installed')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Install flow' }))
    await flush()
    expect(mocks.installFlow).toHaveBeenCalledWith({ data: { id: 'f1' } })

    mocks.installFlow.mockRejectedValueOnce(new Error('install failed'))
    fireEvent.click(screen.getByRole('button', { name: 'Install flow' }))
    await flush()
    expect(mocks.installFlow).toHaveBeenCalledTimes(2)

    mocks.installFlow.mockRejectedValueOnce('raw failure')
    fireEvent.click(screen.getByRole('button', { name: 'Install flow' }))
    await flush()
    expect(mocks.installFlow).toHaveBeenCalledTimes(3)
  })

  it('toggles activation, surfaces, runs, and uninstalls', async () => {
    mocks.loaderData.flow = makeFlow()
    let activation = { installed: true, enabled: false, surfaces: ['web', 'mcp'] }
    mocks.loaderData.activation = activation
    mocks.getFlowActivation.mockImplementation(async () => activation)
    mocks.updateFlowActivation.mockImplementation(async ({ data }: any) => {
      activation = {
        ...activation,
        enabled: data.enabled !== undefined ? data.enabled : activation.enabled,
        surfaces: data.surfaces !== undefined ? data.surfaces : activation.surfaces,
      }
    })
    mocks.uninstallFlow.mockImplementation(async () => {
      activation = { ...activation, installed: false }
    })
    render(<Route.component />)
    await flush()
    expect(screen.getByText('Installed, paused')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Paused' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Run now' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'App' })).not.toBeDisabled()
    expect(screen.getByRole('button', { name: 'MCP' })).not.toBeDisabled()
    expect(screen.getByRole('button', { name: 'API' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Paused' }))
    await flush()
    expect(mocks.updateFlowActivation).toHaveBeenCalledWith({
      data: { id: 'f1', enabled: true, surfaces: undefined },
    })
    expect(screen.getByText('Installed and active')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Active' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Run now' })).not.toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'App' }))
    await flush()
    expect(mocks.updateFlowActivation).toHaveBeenLastCalledWith({
      data: { id: 'f1', enabled: undefined, surfaces: ['mcp'] },
    })
    expect(screen.getByRole('button', { name: 'MCP' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'App' }))
    await flush()
    expect(mocks.updateFlowActivation).toHaveBeenLastCalledWith({
      data: { id: 'f1', enabled: undefined, surfaces: ['mcp', 'web'] },
    })

    mocks.runFlowNow.mockResolvedValueOnce({ ran: true })
    fireEvent.click(screen.getByRole('button', { name: 'Run now' }))
    await flush()
    expect(screen.getByText('Flow started.')).toBeInTheDocument()

    mocks.runFlowNow.mockResolvedValueOnce({ ran: false, reason: 'Cooldown' })
    fireEvent.click(screen.getByRole('button', { name: 'Run now' }))
    await flush()
    expect(screen.getByText('Cooldown')).toBeInTheDocument()

    mocks.runFlowNow.mockResolvedValueOnce({ ran: false, reason: '' })
    fireEvent.click(screen.getByRole('button', { name: 'Run now' }))
    await flush()
    expect(screen.getByText('Flow did not run.')).toBeInTheDocument()

    mocks.runFlowNow.mockRejectedValueOnce(new Error('run failed'))
    fireEvent.click(screen.getByRole('button', { name: 'Run now' }))
    await flush()
    expect(screen.getByText('run failed')).toBeInTheDocument()

    mocks.runFlowNow.mockRejectedValueOnce('raw run failure')
    fireEvent.click(screen.getByRole('button', { name: 'Run now' }))
    await flush()
    expect(screen.getByText('Could not run this flow')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Active' }))
    await flush()
    expect(mocks.updateFlowActivation).toHaveBeenLastCalledWith({
      data: { id: 'f1', enabled: false, surfaces: undefined },
    })
    expect(screen.getByRole('button', { name: 'Paused' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Uninstall' }))
    await flush()
    expect(mocks.uninstallFlow).toHaveBeenCalledWith({ data: { id: 'f1' } })
    expect(screen.getByText('Not installed')).toBeInTheDocument()
  })

  it('ignores activation changes and run actions in local mode', async () => {
    mocks.shellUser = null
    const flow = makeFlow({ name: 'Local activation' })
    mocks.loaderData.flow = flow
    mocks.loaderData.activation = {
      installed: true,
      enabled: true,
      surfaces: ['web', 'mcp'],
    }
    mocks.readCacheSync.mockImplementation((key: string) =>
      key === 'flow:f1' ? { items: [flow] } : null,
    )
    mocks.readCacheEntry.mockImplementation((key: string) =>
      Promise.resolve(key === 'flow:f1' ? { items: [flow] } : null),
    )
    render(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Local activation' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Active' }))
    fireEvent.click(screen.getByRole('button', { name: 'Run now' }))
    fireEvent.click(screen.getByRole('button', { name: 'Uninstall' }))
    fireEvent.click(screen.getByRole('button', { name: 'App' }))
    await flush()
    expect(mocks.updateFlowActivation).not.toHaveBeenCalled()
    expect(mocks.runFlowNow).not.toHaveBeenCalled()
    expect(mocks.uninstallFlow).not.toHaveBeenCalled()
  })
})

describe('flow detail remaining branches', () => {
  it('hydrates local-mode live detail rows with provided and fallback detail arrays', async () => {
    mocks.shellUser = null
    mocks.readCacheEntry.mockResolvedValue(null)
    const view = render(<Route.component />)
    await flush()

    mocks.liveFlow = {
      id: 'f1',
      name: 'Local live detail',
      detailSteps: [{ title: 'Live step' }],
      detailTriggers: [{ title: 'Live trigger' }],
    }
    view.rerender(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Local live detail' })).toBeInTheDocument()
    expect(screen.getByText('1 steps / 1 triggers')).toBeInTheDocument()

    mocks.liveFlow = {
      id: 'f1',
      name: 'Local live fallback',
      localOnly: true,
    }
    view.rerender(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Local live fallback' })).toBeInTheDocument()
    expect(screen.getByText('0 steps / 0 triggers')).toBeInTheDocument()
  })

  it('sets the flow from cached list data when no loader or detail cache exists', async () => {
    const summary = makeFlow({ name: 'Cached list flow', description: 'list description' })
    mocks.loaderData.flow = null
    mocks.readCacheEntry.mockImplementation((key: string) =>
      Promise.resolve(key === 'flows' ? { items: [summary] } : null),
    )
    render(<Route.component />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Cached list flow' })).toBeInTheDocument()
    expect(screen.getByTestId('markdown-content')).toHaveTextContent('list description')
    expect(screen.getByText('0 steps / 0 triggers')).toBeInTheDocument()
    expect(mocks.getFlow).toHaveBeenCalledWith({ data: { id: 'f1' } })
  })
})
