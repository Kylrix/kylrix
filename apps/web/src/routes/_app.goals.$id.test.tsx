// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const RouteComponent = (Route as any).component

const mocks = vi.hoisted(() => ({
  loaderData: {
    signedIn: true,
    goal: null as any,
    offline: false,
    fromServer: false,
  },
  paramsId: 'g1',
  shellUser: { id: 'u1' } as { id: string } | null,
  liveGoal: null as any,
  cacheSync: null as any,
  cacheEntry: { items: [] as any[], savedAt: '' } as any,
  localGoal: null as any,
  remoteGoal: null as any,
  pageHead: vi.fn((options: any) => options),
  ogImageUrl: vi.fn((options: any) => options),
  plainExcerpt: vi.fn((text: string | undefined, fallback: string) => text ?? fallback),
  getShellState: vi.fn(),
  getCurrentSession: vi.fn(),
  getGoal: vi.fn(),
  openShare: vi.fn(),
  navigate: vi.fn(),
  sidebarPush: vi.fn(),
  openChoice: vi.fn(),
  choices: [] as Array<Record<string, any>>,
  readCacheEntry: vi.fn(),
  readCacheSync: vi.fn(),
  writeCache: vi.fn(),
  getLocalGoal: vi.fn(),
  saveLocalGoal: vi.fn(),
  deleteLocalGoal: vi.fn(),
  buildPendingGoalUpdate: vi.fn((goal: any, patch: any, share?: boolean) => ({
    ...goal,
    ...patch,
    localOnly: true,
    pendingAction: 'update',
    shareChanged: Boolean(share),
  })),
  buildPendingGoalDelete: vi.fn((goal: any) => ({
    ...goal,
    localOnly: true,
    pendingDelete: true,
  })),
  enqueuePending: vi.fn(),
  cancelPending: vi.fn(),
  nudgeSync: vi.fn(),
  formatDateLabel: vi.fn((value: string | null | undefined) =>
    value ? `date:${value}` : 'No date',
  ),
  datePickerProps: [] as Array<Record<string, any>>,
  overflowProps: [] as Array<Record<string, any>>,
  flowMenuProps: [] as Array<Record<string, any>>,
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (options: Record<string, unknown>) => ({
    path,
    ...options,
    useLoaderData: () => mocks.loaderData,
    useParams: () => ({ id: mocks.paramsId }),
  }),
  useNavigate: () => mocks.navigate,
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
}))

vi.mock('../lib/site-meta', () => ({
  ogImageUrl: mocks.ogImageUrl,
  pageHead: mocks.pageHead,
  plainExcerpt: mocks.plainExcerpt,
}))

vi.mock('../lib/format', () => ({
  formatDateLabel: mocks.formatDateLabel,
}))

vi.mock('../components/context-menu/ObjectOverflowButton', () => ({
  ObjectOverflowButton: (props: Record<string, any>) => {
    mocks.overflowProps.push(props)
    return (
      <button type="button" onClick={() => void props.onDelete()} disabled={props.disabled}>
        Delete goal
      </button>
    )
  },
}))

vi.mock('../components/flows/ObjectFlowMenu', () => ({
  ObjectFlowMenu: (props: Record<string, any>) => {
    mocks.flowMenuProps.push(props)
    return <div data-testid="flow-menu" data-workspace={String(props.workspaceId)} />
  },
}))

vi.mock('../components/auth/SignInButton', () => ({
  SignInButton: () => <button type="button">Sign in</button>,
}))

vi.mock('../components/shell/PageHeader', () => ({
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
  PageHeader: ({ title, description }: { title: string; description: string }) => (
    <div>
      <h1>{title}</h1>
      <p>{description}</p>
    </div>
  ),
}))

vi.mock('../components/shell/ShellSessionProvider', () => ({
  useShellSession: () => ({ user: mocks.shellUser }),
}))

vi.mock('../lib/local-first/shell-store', () => ({
  getShellState: mocks.getShellState,
}))

vi.mock('../components/share/ShareSidebarProvider', () => ({
  useShareSidebar: () => ({ openShare: mocks.openShare }),
}))

vi.mock('../components/markdown/MarkdownEditor', () => ({
  MarkdownEditor: ({
    value,
    onChange,
  }: {
    value: string
    onChange: (next: string) => void
  }) => (
    <textarea
      aria-label="Description editor"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}))

vi.mock('../components/sidebar/NativeSidebar', () => ({
  useNativeSidebar: () => ({ push: mocks.sidebarPush }),
}))

vi.mock('../components/sidebar/SidebarPickers', () => ({
  DatePickerLayer: (props: Record<string, any>) => {
    mocks.datePickerProps.push(props)
    return (
      <button type="button" onClick={() => props.onPick('2025-08-09')}>
        Pick date
      </button>
    )
  },
}))

vi.mock('../components/settings/SidebarChoiceField', () => ({
  SidebarChoiceButton: ({
    value,
    onClick,
  }: {
    value: string
    onClick: () => void
  }) => (
    <button type="button" onClick={onClick}>
      {value}
    </button>
  ),
  useSidebarChoice: () => mocks.openChoice,
}))

vi.mock('../lib/local-first/freshness', () => ({
  LOCAL_FIRST_TTL_MS: 60_000,
}))

vi.mock('../lib/offline/store', () => ({
  readCacheEntry: mocks.readCacheEntry,
  readCacheSync: mocks.readCacheSync,
  writeCache: mocks.writeCache,
}))

vi.mock('../lib/offline/goal-store', () => ({
  buildPendingGoalDelete: mocks.buildPendingGoalDelete,
  buildPendingGoalUpdate: mocks.buildPendingGoalUpdate,
  deleteLocalGoal: mocks.deleteLocalGoal,
  getLocalGoal: mocks.getLocalGoal,
  saveLocalGoal: mocks.saveLocalGoal,
}))

vi.mock('../lib/local-first/queue', () => ({
  cancelPending: mocks.cancelPending,
  enqueuePending: mocks.enqueuePending,
}))

vi.mock('../lib/local-first/sync', () => ({
  nudgeSync: mocks.nudgeSync,
}))

vi.mock('../lib/local-first/hooks', () => ({
  useLiveObjectRow: () => mocks.liveGoal,
}))

vi.mock('../server/goals', () => ({
  getGoal: mocks.getGoal,
}))

vi.mock('../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))

import { Route } from './_app.goals.$id'

const goalRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'g1',
  title: 'Ship tests',
  description: 'Full coverage',
  status: 'todo',
  priority: 'medium',
  dueDate: null,
  completedAt: null,
  workspaceId: 'w1',
  tags: ['engineering'],
  isPublic: false,
  isEncrypted: false,
  reminderEnabled: true,
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-02T00:00:00.000Z',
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
    for (let index = 0; index < 6; index += 1) {
      await Promise.resolve()
    }
  })
}

beforeEach(() => {
  for (const value of Object.values(mocks)) {
    if (typeof value === 'function' && 'mockReset' in value) {
      ;(value as ReturnType<typeof vi.fn>).mockReset()
    }
  }
  mocks.loaderData = {
    signedIn: true,
    goal: null,
    offline: false,
    fromServer: false,
  }
  mocks.paramsId = 'g1'
  mocks.shellUser = { id: 'u1' }
  mocks.liveGoal = null
  mocks.cacheSync = null
  mocks.cacheEntry = { items: [], savedAt: '' }
  mocks.localGoal = null
  mocks.remoteGoal = null
  mocks.choices = []
  mocks.datePickerProps = []
  mocks.overflowProps = []
  mocks.flowMenuProps = []

  mocks.pageHead.mockImplementation((options: any) => options)
  mocks.ogImageUrl.mockImplementation((options: any) => options)
  mocks.plainExcerpt.mockImplementation((text: string | undefined, fallback: string) =>
    text ?? fallback,
  )
  mocks.getShellState.mockReturnValue(null)
  mocks.getCurrentSession.mockResolvedValue(null)
  mocks.getGoal.mockImplementation(async () => mocks.remoteGoal)
  mocks.openShare.mockImplementation(() => undefined)
  mocks.navigate.mockResolvedValue(undefined)
  mocks.sidebarPush.mockImplementation(() => undefined)
  mocks.openChoice.mockImplementation((config: Record<string, any>) => {
    mocks.choices.push(config)
  })
  mocks.readCacheEntry.mockImplementation(async () => mocks.cacheEntry)
  mocks.readCacheSync.mockImplementation(() => mocks.cacheSync)
  mocks.writeCache.mockResolvedValue(undefined)
  mocks.getLocalGoal.mockImplementation(async () => mocks.localGoal)
  mocks.saveLocalGoal.mockResolvedValue(undefined)
  mocks.deleteLocalGoal.mockResolvedValue(undefined)
  mocks.buildPendingGoalUpdate.mockImplementation((goal: any, patch: any, share?: boolean) => ({
    ...goal,
    ...patch,
    localOnly: true,
    pendingAction: 'update',
    shareChanged: Boolean(share),
  }))
  mocks.buildPendingGoalDelete.mockImplementation((goal: any) => ({
    ...goal,
    localOnly: true,
    pendingDelete: true,
  }))
  mocks.enqueuePending.mockResolvedValue(undefined)
  mocks.cancelPending.mockResolvedValue(undefined)
  mocks.nudgeSync.mockImplementation(() => undefined)
  mocks.formatDateLabel.mockImplementation((value: string | null | undefined) =>
    value ? `date:${value}` : 'No date',
  )
})

describe('goals detail loader and head', () => {
  it('loads from the shell snapshot in the browser', async () => {
    mocks.getShellState.mockReturnValue(null)
    await expect((Route as any).loader({ params: { id: 'g1' } })).resolves.toEqual({
      signedIn: false,
      goal: null,
      offline: false,
      fromServer: false,
    })
    mocks.getShellState.mockReturnValue({ user: { id: 'u1' } })
    await expect((Route as any).loader({ params: { id: 'g1' } })).resolves.toEqual({
      signedIn: true,
      goal: null,
      offline: false,
      fromServer: false,
    })
  })

  it('loads from the server when window is unavailable', async () => {
    const originalWindow = globalThis.window
    vi.stubGlobal('window', undefined)
    try {
      const remote = goalRow()
      mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
      mocks.getGoal.mockResolvedValueOnce(remote)
      await expect((Route as any).loader({ params: { id: 'g1' } })).resolves.toEqual({
        signedIn: true,
        goal: remote,
        offline: false,
        fromServer: true,
      })
      expect(mocks.getGoal).toHaveBeenCalledWith({ data: { id: 'g1' } })

      mocks.getCurrentSession.mockResolvedValueOnce(null)
      mocks.getGoal.mockClear()
      await expect((Route as any).loader({ params: { id: 'g2' } })).resolves.toEqual({
        signedIn: false,
        goal: null,
        offline: false,
        fromServer: true,
      })
      expect(mocks.getGoal).not.toHaveBeenCalled()

      mocks.getCurrentSession.mockRejectedValueOnce(new Error('offline'))
      await expect((Route as any).loader({ params: { id: 'g3' } })).resolves.toEqual({
        signedIn: false,
        goal: null,
        offline: true,
        fromServer: false,
      })
    } finally {
      vi.stubGlobal('window', originalWindow)
    }
  })

  it('builds head metadata for missing, public, and private goals', () => {
    expect(
      (Route as any).head({ loaderData: undefined, params: { id: 'g1' } }),
    ).toEqual({
      title: 'Goal · Kylrix',
      description: 'Track this goal on Kylrix.',
      path: '/goals/g1',
      image: { kind: 'goal', id: 'g1', version: undefined },
      imageAlt: 'Goal',
      noindex: false,
    })

    const publicGoal = goalRow({
      title: 'Public goal',
      description: 'Public details',
      isPublic: true,
      updatedAt: '2025-05-01',
    })
    expect(
      (Route as any).head({ loaderData: { goal: publicGoal }, params: { id: 'g2' } }),
    ).toEqual({
      title: 'Public goal · Kylrix',
      description: 'Public details',
      path: '/goals/g2',
      image: { kind: 'goal', id: 'g2', version: '2025-05-01' },
      imageAlt: 'Public goal',
      noindex: false,
    })

    expect(
      (Route as any).head({
        loaderData: { goal: goalRow({ title: '', description: undefined, isPublic: false }) },
        params: { id: 'g3' },
      }),
    ).toEqual({
      title: 'Goal · Kylrix',
      description: 'Track this goal on Kylrix.',
      path: '/goals/g3',
      image: { kind: 'goal', id: 'g3', version: '2025-01-02T00:00:00.000Z' },
      imageAlt: 'Goal',
      noindex: true,
    })
  })
})

describe('goals detail local mode', () => {
  it('shows the unavailable state when signed out with no cache', async () => {
    mocks.shellUser = null
    render(<RouteComponent />)
    await flush()
    expect(screen.getByTestId('empty-state')).toBeInTheDocument()
    expect(screen.getByText('This goal is not available')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
  })

  it('uses a matching cached goal and renders offline fields and tags', async () => {
    mocks.shellUser = null
    const cached = {
      items: [
        goalRow({ id: 'other' }),
        goalRow({
          id: 'g1',
          status: 'done',
          priority: 'high',
          dueDate: '2025-05-06T00:00:00.000Z',
          tags: ['one', 'two'],
        }),
      ],
    }
    mocks.cacheSync = cached
    mocks.cacheEntry = cached
    render(<RouteComponent />)
    await flush()
    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument()
    expect(screen.getByText('date:2025-05-06T00:00:00.000Z')).toBeInTheDocument()
    expect(screen.getByText('one')).toBeInTheDocument()
    expect(screen.getByText('two')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Ship tests')).toBeInTheDocument()
  })

  it('falls back for unknown status, missing dates, and empty tags', async () => {
    mocks.shellUser = null
    const cached = {
      items: [
        goalRow({
          id: 'g1',
          status: 'cancelled',
          priority: 'low',
          dueDate: null,
          tags: [],
        }),
      ],
    }
    mocks.cacheSync = cached
    mocks.cacheEntry = cached
    render(<RouteComponent />)
    await flush()
    expect(screen.getByRole('button', { name: 'cancelled' })).toBeInTheDocument()
    expect(screen.getByText('No due date')).toBeInTheDocument()
    expect(screen.queryByText('one')).not.toBeInTheDocument()
  })

  it('handles offline choice, picker, editing, and saves', async () => {
    mocks.shellUser = null
    const cached = {
      items: [
        {
          ...goalRow({
            id: 'g1',
            status: 'todo',
            priority: 'medium',
            dueDate: null,
            tags: ['one'],
            shareChanged: true,
          }),
          localOnly: true,
        },
      ],
    }
    mocks.cacheSync = cached
    mocks.cacheEntry = cached
    render(<RouteComponent />)
    await flush()

    fireEvent.click(screen.getByRole('button', { name: 'To do' }))
    expect(mocks.choices.at(-1)).toMatchObject({
      title: 'Goal status',
      subtitle: 'Track where this goal stands',
      value: 'todo',
      accent: '#A855F7',
    })
    act(() => {
      mocks.choices.at(-1)!.onSelect('done')
    })
    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Medium' }))
    expect(mocks.choices.at(-1)).toMatchObject({
      title: 'Goal priority',
      value: 'medium',
      accent: '#A855F7',
    })
    act(() => {
      mocks.choices.at(-1)!.onSelect('high')
    })
    expect(screen.getByRole('button', { name: 'High' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'No due date' }))
    const pickerConfig = mocks.sidebarPush.mock.calls.at(-1)![0]
    expect(pickerConfig).toMatchObject({
      key: 'goal-due-date',
      width: 460,
      presentation: 'bottom',
      mobileHeight: 78,
      title: 'Due date',
    })
    const pickerView = render(pickerConfig.render({ close: vi.fn() }))
    fireEvent.click(screen.getByRole('button', { name: 'Pick date' }))
    pickerView.unmount()
    expect(mocks.datePickerProps.at(-1)).toMatchObject({
      value: null,
      title: 'Due date',
      accent: '#A855F7',
    })
    expect(screen.getByRole('button', { name: 'date:2025-08-09' })).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText('Goal title'), {
      target: { value: 'Updated offline' },
    })
    fireEvent.change(screen.getByLabelText('Description editor'), {
      target: { value: 'Offline description' },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await flush()
    expect(mocks.saveLocalGoal).toHaveBeenCalledTimes(1)
    expect(mocks.buildPendingGoalUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'g1', shareChanged: true }),
      {
        title: 'Updated offline',
        description: 'Offline description',
        status: 'done',
        priority: 'high',
        dueDate: new Date('2025-08-09T00:00:00').toISOString(),
      },
      true,
    )
    expect(mocks.enqueuePending).toHaveBeenCalledWith('goal', 'g1', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    expect(screen.getByDisplayValue('Updated offline')).toBeInTheDocument()
  })

  it('returns early when offline values are unchanged and shows a saving state', async () => {
    mocks.shellUser = null
    const cached = {
      items: [goalRow({ id: 'g1', dueDate: null })],
    }
    mocks.cacheSync = cached
    mocks.cacheEntry = cached
    const pending = deferred<void>()
    mocks.saveLocalGoal.mockImplementationOnce(() => pending.promise)
    render(<RouteComponent />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await flush()
    expect(mocks.saveLocalGoal).not.toHaveBeenCalled()

    fireEvent.change(screen.getByPlaceholderText('Goal title'), {
      target: { value: 'Changed' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    pending.resolve()
    await flush()
    expect(mocks.saveLocalGoal).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
  })

  it('loads local goals in local mode and cancels stale work', async () => {
    mocks.shellUser = { id: 'u1' }
    mocks.loaderData = { signedIn: true, goal: null, offline: true, fromServer: false }
    mocks.localGoal = {
      ...goalRow({
        id: 'g1',
        title: 'Local goal',
        description: 'Local description',
        status: 'blocked',
        priority: 'low',
        dueDate: '2025-03-04T00:00:00.000Z',
        tags: ['local'],
        isPublic: true,
        reminderEnabled: false,
      }),
      localOnly: true,
    }
    const view = render(<RouteComponent />)
    await flush()
    expect(screen.getByDisplayValue('Local goal')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Local description')).toBeInTheDocument()
    expect(screen.getByText('local')).toBeInTheDocument()
    view.unmount()
  })

  it('falls back to cache entry and handles rejected cache reads', async () => {
    mocks.shellUser = null
    mocks.cacheEntry = {
      items: [goalRow({ id: 'g1', title: 'From entry', status: 'in_progress' })],
    }
    const first = render(<RouteComponent />)
    await flush()
    expect(screen.getByDisplayValue('From entry')).toBeInTheDocument()
    first.unmount()

    mocks.cacheEntry = { items: [], savedAt: '' }
    mocks.readCacheEntry.mockRejectedValueOnce(new Error('cache unavailable'))
    render(<RouteComponent />)
    await flush()
    expect(screen.getByText('This goal is not available')).toBeInTheDocument()
  })

  it('ignores a local goal that resolves after unmount', async () => {
    mocks.shellUser = null
    const pending = deferred<any>()
    mocks.getLocalGoal.mockReturnValueOnce(pending.promise)
    const view = render(<RouteComponent />)
    view.unmount()
    await act(async () => {
      pending.resolve(goalRow())
      await Promise.resolve()
    })
  })

  it('handles clear picker selections and an empty cached goal in local mode', async () => {
    mocks.shellUser = null
    mocks.cacheSync = { items: [goalRow({ id: 'other' })] }
    mocks.getLocalGoal.mockResolvedValueOnce(goalRow({ id: 'g1', dueDate: null }))
    render(<RouteComponent />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'No due date' }))
    const config = mocks.sidebarPush.mock.calls.at(-1)![0]
    const view = render(config.render({}))
    mocks.datePickerProps.at(-1)!.onPick(null)
    view.unmount()
    await flush()
    expect(screen.getByRole('button', { name: 'No due date' })).toBeInTheDocument()
  })

  it('triggers local mode from the offline loader flag', async () => {
    mocks.shellUser = { id: 'u1' }
    mocks.loaderData = { signedIn: true, goal: null, offline: true, fromServer: false }
    const cached = {
      items: [goalRow({ id: 'g1', title: 'Loader offline' })],
    }
    mocks.cacheSync = cached
    mocks.cacheEntry = cached
    render(<RouteComponent />)
    await flush()
    expect(screen.getByDisplayValue('Loader offline')).toBeInTheDocument()
  })
})

describe('goals detail signed-in flow', () => {
  it('shows not found when no goal exists', async () => {
    mocks.loaderData = { signedIn: true, goal: null, offline: false, fromServer: false }
    render(<RouteComponent />)
    await flush()
    expect(screen.getByText('Goal not found')).toBeInTheDocument()
    expect(screen.getByText('It may have been moved to trash.')).toBeInTheDocument()
  })

  it('uses fresh cache and avoids the network call', async () => {
    mocks.loaderData = {
      signedIn: true,
      goal: goalRow(),
      offline: false,
      fromServer: true,
    }
    mocks.cacheEntry = {
      items: [goalRow()],
      savedAt: new Date().toISOString(),
    }
    render(<RouteComponent />)
    await flush()
    expect(mocks.getGoal).not.toHaveBeenCalled()
    expect(screen.getByDisplayValue('Ship tests')).toBeInTheDocument()
  })

  it('uses a cached row when loader goal is missing and stays fresh', async () => {
    mocks.loaderData = { signedIn: true, goal: null, offline: false, fromServer: false }
    mocks.cacheEntry = {
      items: [goalRow({ title: 'Cached goal' })],
      savedAt: new Date().toISOString(),
    }
    render(<RouteComponent />)
    await flush()
    expect(mocks.getGoal).not.toHaveBeenCalled()
    expect(screen.getByDisplayValue('Cached goal')).toBeInTheDocument()
  })

  it('revalidates for stale, missing, invalid, and fresh-but-missing caches', async () => {
    mocks.loaderData = {
      signedIn: true,
      goal: goalRow(),
      offline: false,
      fromServer: true,
    }
    mocks.remoteGoal = null
    const cases = [
      { items: [], savedAt: '' },
      { items: [], savedAt: new Date().toISOString() },
      { items: [goalRow()], savedAt: 'bad-date' },
      { items: [goalRow()], savedAt: new Date(Date.now() - 120_000).toISOString() },
    ]
    for (const entry of cases) {
      mocks.cacheEntry = entry
      mocks.getGoal.mockClear()
      const view = render(<RouteComponent />)
      await flush()
      expect(mocks.getGoal).toHaveBeenCalledTimes(1)
      view.unmount()
    }
  })

  it('handles a rejected cache read and cancellation after cache read', async () => {
    mocks.loaderData = {
      signedIn: true,
      goal: goalRow(),
      offline: false,
      fromServer: true,
    }
    mocks.readCacheEntry.mockRejectedValueOnce(new Error('cache failed'))
    mocks.remoteGoal = null
    const first = render(<RouteComponent />)
    await flush()
    expect(mocks.getGoal).toHaveBeenCalledTimes(1)
    first.unmount()

    mocks.getGoal.mockClear()
    const pending = deferred<any>()
    mocks.readCacheEntry.mockReturnValueOnce(pending.promise)
    const view = render(<RouteComponent />)
    view.unmount()
    await act(async () => {
      pending.resolve({ items: [], savedAt: '' })
      await Promise.resolve()
    })
    expect(mocks.getGoal).not.toHaveBeenCalled()
  })

  it('merges remote goals, updates cache rows, and handles errors', async () => {
    mocks.loaderData = {
      signedIn: true,
      goal: goalRow({ updatedAt: '2025-01-01T00:00:00.000Z' }),
      offline: false,
      fromServer: true,
    }
    mocks.cacheEntry = {
      items: [
        goalRow({ id: 'g1', updatedAt: '2025-01-01T00:00:00.000Z' }),
        goalRow({ id: 'g1', updatedAt: '2025-05-01T00:00:00.000Z' }),
        goalRow({ id: 'other', updatedAt: '2025-04-01T00:00:00.000Z' }),
      ],
      savedAt: '',
    }
    mocks.remoteGoal = goalRow({
      title: 'Remote goal',
      updatedAt: '2025-02-01T00:00:00.000Z',
    })
    mocks.writeCache.mockRejectedValueOnce(new Error('write failed'))
    render(<RouteComponent />)
    await flush()
    expect(mocks.getGoal).toHaveBeenCalledWith({ data: { id: 'g1' } })
    expect(mocks.writeCache).toHaveBeenCalledWith('goals', [
      expect.objectContaining({ id: 'g1', title: 'Remote goal' }),
      expect.objectContaining({ id: 'g1', updatedAt: '2025-05-01T00:00:00.000Z' }),
      expect.objectContaining({ id: 'other', updatedAt: '2025-04-01T00:00:00.000Z' }),
    ])
    expect(screen.getByDisplayValue('Remote goal')).toBeInTheDocument()
  })

  it('keeps newer local goals when the remote copy is older', async () => {
    mocks.loaderData = {
      signedIn: true,
      goal: goalRow({ title: 'Newer local', updatedAt: '2025-05-01T00:00:00.000Z' }),
      offline: false,
      fromServer: true,
    }
    mocks.cacheEntry = { items: [], savedAt: '' }
    mocks.remoteGoal = goalRow({
      title: 'Older remote',
      updatedAt: '2025-02-01T00:00:00.000Z',
    })
    render(<RouteComponent />)
    await flush()
    expect(screen.getByDisplayValue('Newer local')).toBeInTheDocument()
  })

  it('sets a new goal when remote loads into an empty slot and appends to empty cache rows', async () => {
    mocks.loaderData = { signedIn: true, goal: null, offline: false, fromServer: false }
    mocks.cacheEntry = null
    mocks.remoteGoal = goalRow({ title: 'New remote' })
    render(<RouteComponent />)
    await flush()
    expect(screen.getByDisplayValue('New remote')).toBeInTheDocument()
    expect(mocks.writeCache).toHaveBeenCalledWith('goals', [mocks.remoteGoal])
  })

  it('handles stale remote work after unmount and offline failures', async () => {
    mocks.loaderData = {
      signedIn: true,
      goal: goalRow(),
      offline: false,
      fromServer: true,
    }
    mocks.cacheEntry = { items: [], savedAt: '' }
    const pending = deferred<any>()
    mocks.getGoal.mockReturnValueOnce(pending.promise)
    const view = render(<RouteComponent />)
    await flush()
    view.unmount()
    await act(async () => {
      pending.resolve(goalRow({ title: 'Ignored' }))
      await Promise.resolve()
    })

    const rejected = deferred<any>()
    mocks.getGoal.mockReturnValueOnce(rejected.promise)
    const online = Object.getOwnPropertyDescriptor(navigator, 'onLine')
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
    try {
      const second = render(<RouteComponent />)
      await flush()
      await act(async () => {
        rejected.reject(new Error('offline'))
        await Promise.resolve()
      })
      expect(second.getByText('This goal is not available')).toBeInTheDocument()
      second.unmount()
    } finally {
      if (online) Object.defineProperty(navigator, 'onLine', online)
      else delete (navigator as unknown as Record<string, unknown>).onLine
    }

    mocks.getGoal.mockRejectedValueOnce(new Error('online failure'))
    const third = render(<RouteComponent />)
    await flush()
    expect(third.getByDisplayValue('Ship tests')).toBeInTheDocument()
    third.unmount()
  })

  it('handles server errors while unmounted and without navigator', async () => {
    mocks.loaderData = {
      signedIn: true,
      goal: goalRow(),
      offline: false,
      fromServer: true,
    }
    mocks.cacheEntry = { items: [], savedAt: '' }
    const pending = deferred<any>()
    mocks.getGoal.mockReturnValueOnce(pending.promise)
    const view = render(<RouteComponent />)
    await flush()
    view.unmount()
    await act(async () => {
      pending.reject(new Error('late'))
      await Promise.resolve()
    })

    mocks.getGoal.mockRejectedValueOnce(new Error('no navigator'))
    mocks.cacheEntry = { items: [], savedAt: '' }
    const second = render(<RouteComponent />)
    await flush()
    const originalNavigator = globalThis.navigator
    try {
      vi.stubGlobal('navigator', undefined)
      // Trigger the next rejection while navigator is absent.
      mocks.getGoal.mockRejectedValueOnce(new Error('no navigator'))
      second.unmount()
    } finally {
      vi.stubGlobal('navigator', originalNavigator)
    }
  })

  it('loads pending local goals and resets form fields from remote goals', async () => {
    mocks.loaderData = {
      signedIn: true,
      goal: goalRow({ updatedAt: '2025-01-01T00:00:00.000Z' }),
      offline: false,
      fromServer: true,
    }
    mocks.cacheEntry = { items: [], savedAt: '' }
    const pending = deferred<any>()
    mocks.getGoal.mockReturnValueOnce(pending.promise)
    mocks.localGoal = {
      ...goalRow({
        id: 'g1',
        title: 'Pending local',
        description: 'Pending description',
        status: 'in_progress',
        priority: 'high',
        dueDate: '2025-04-05T00:00:00.000Z',
        tags: ['pending'],
        isPublic: true,
        reminderEnabled: false,
      }),
      localOnly: true,
      pendingAction: 'update',
    }
    const first = render(<RouteComponent />)
    await flush()
    expect(screen.getByDisplayValue('Pending local')).toBeInTheDocument()
    await act(async () => {
      pending.resolve(goalRow({ title: 'Remote changed', updatedAt: '2025-02-01T00:00:00.000Z' }))
      await Promise.resolve()
    })
    await flush()
    expect(screen.getByDisplayValue('Pending local')).toBeInTheDocument()
    first.unmount()

    mocks.loaderData = {
      signedIn: true,
      goal: goalRow({ dueDate: null }),
      offline: false,
      fromServer: true,
    }
    mocks.localGoal = {
      ...goalRow({ id: 'g1', dueDate: null }),
      localOnly: true,
      pendingAction: 'update',
    }
    const second = render(<RouteComponent />)
    await flush()
    expect(second.getByRole('button', { name: 'No due date' })).toBeInTheDocument()
    second.unmount()
  })

  it('handles unmount during local pending load and empty pending loads', async () => {
    mocks.loaderData = {
      signedIn: true,
      goal: goalRow(),
      offline: false,
      fromServer: true,
    }
    mocks.cacheEntry = { items: [], savedAt: '' }
    const pending = deferred<any>()
    mocks.getLocalGoal.mockReturnValueOnce(pending.promise)
    const view = render(<RouteComponent />)
    await flush()
    view.unmount()
    await act(async () => {
      pending.resolve(goalRow())
      await Promise.resolve()
    })

    mocks.getLocalGoal.mockResolvedValueOnce(null)
    const second = render(<RouteComponent />)
    await flush()
    expect(second.getByDisplayValue('Ship tests')).toBeInTheDocument()
    second.unmount()
  })

  it('responds to sync events for matching goals only', async () => {
    mocks.loaderData = {
      signedIn: true,
      goal: goalRow(),
      offline: false,
      fromServer: true,
    }
    mocks.cacheEntry = { items: [], savedAt: '' }
    mocks.localGoal = null
    mocks.remoteGoal = null
    render(<RouteComponent />)
    await flush()
    expect(mocks.getGoal).toHaveBeenCalledTimes(1)

    await act(async () => {
      window.dispatchEvent(
        new CustomEvent('kylrix-local-synced', { detail: { kind: 'idea', id: 'g1' } }),
      )
      window.dispatchEvent(
        new CustomEvent('kylrix-local-synced', { detail: { kind: 'goal', id: 'other' } }),
      )
    })
    await flush()
    expect(mocks.getGoal).toHaveBeenCalledTimes(1)

    await act(async () => {
      window.dispatchEvent(
        new CustomEvent('kylrix-local-synced', { detail: { kind: 'goal', id: 'g1' } }),
      )
    })
    await flush()
    expect(mocks.getGoal).toHaveBeenCalledTimes(2)
  })

  it('handles live updates, pending local rows, and local-mode live rows', async () => {
    mocks.loaderData = { signedIn: true, goal: null, offline: false, fromServer: false }
    mocks.cacheEntry = null
    mocks.remoteGoal = null
    mocks.liveGoal = {
      ...goalRow({ id: 'g1', title: 'Live remote', updatedAt: '2025-02-01' }),
    }
    const view = render(<RouteComponent />)
    await flush()
    expect(screen.getByDisplayValue('Live remote')).toBeInTheDocument()

    mocks.liveGoal = {
      ...goalRow({ id: 'g1', title: 'Older live', updatedAt: '2025-01-01' }),
    }
    view.rerender(<RouteComponent />)
    await flush()
    expect(screen.getByDisplayValue('Live remote')).toBeInTheDocument()

    mocks.liveGoal = {
      ...goalRow({ id: 'g1', title: 'Newer live', updatedAt: '2025-03-01' }),
    }
    view.rerender(<RouteComponent />)
    await flush()
    expect(screen.getByDisplayValue('Newer live')).toBeInTheDocument()
    view.unmount()

    mocks.shellUser = null
    const localLive = {
      ...goalRow({ id: 'g1', title: 'Local live' }),
      localOnly: true,
      pendingAction: 'update',
    }
    mocks.cacheSync = { items: [localLive] }
    mocks.cacheEntry = { items: [localLive] }
    mocks.liveGoal = localLive
    const localView = render(<RouteComponent />)
    await flush()
    expect(localView.getByDisplayValue('Local live')).toBeInTheDocument()
    localView.unmount()

    mocks.shellUser = null
    const liveLocal = goalRow({ id: 'g1', title: 'Live local mode', localOnly: false })
    mocks.cacheSync = { items: [liveLocal] }
    mocks.cacheEntry = { items: [liveLocal] }
    mocks.liveGoal = liveLocal
    const localRemoteView = render(<RouteComponent />)
    await flush()
    expect(localRemoteView.getByDisplayValue('Live local mode')).toBeInTheDocument()
    localRemoteView.unmount()
  })

  it('saves edits, tags, choices, dates, reminders, and sharing', async () => {
    const remote = goalRow({
      dueDate: '2025-06-07T00:00:00.000Z',
      completedAt: '2025-06-08T00:00:00.000Z',
      tags: ['alpha'],
      isPublic: false,
      reminderEnabled: true,
    })
    mocks.loaderData = { signedIn: true, goal: remote, offline: false, fromServer: true }
    mocks.cacheEntry = { items: [], savedAt: '' }
    render(<RouteComponent />)
    await flush()
    expect(screen.getByText('Completed date:2025-06-08T00:00:00.000Z')).toBeInTheDocument()
    expect(screen.getByText('alpha')).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText('Goal title'), {
      target: { value: 'Edited title' },
    })
    fireEvent.change(screen.getByLabelText('Description editor'), {
      target: { value: 'Edited description' },
    })

    fireEvent.click(screen.getByRole('button', { name: 'To do' }))
    act(() => {
      mocks.choices.at(-1)!.onSelect('in_progress')
    })
    expect(screen.getByRole('button', { name: 'In progress' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Medium' }))
    act(() => {
      mocks.choices.at(-1)!.onSelect('high')
    })
    expect(screen.getByRole('button', { name: 'High' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'date:2025-06-07' }))
    const pickerConfig = mocks.sidebarPush.mock.calls.at(-1)![0]
    const pickerView = render(pickerConfig.render({}))
    fireEvent.click(screen.getByRole('button', { name: 'Pick date' }))
    pickerView.unmount()
    expect(screen.getByRole('button', { name: 'date:2025-08-09' })).toBeInTheDocument()

    const tagInput = screen.getByPlaceholderText('Add tag')
    fireEvent.change(tagInput, { target: { value: '  Beta ' } })
    fireEvent.keyDown(tagInput, { key: 'Enter' })
    expect(screen.getByText('beta')).toBeInTheDocument()
    fireEvent.change(tagInput, { target: { value: 'beta' } })
    fireEvent.keyDown(tagInput, { key: ',' })
    expect(screen.getAllByText('beta')).toHaveLength(1)
    fireEvent.change(tagInput, { target: { value: '   ' } })
    fireEvent.keyDown(tagInput, { key: 'Enter' })
    fireEvent.keyDown(tagInput, { key: 'a' })
    fireEvent.click(screen.getByRole('button', { name: 'Remove tag beta' }))
    expect(screen.queryByText('beta')).not.toBeInTheDocument()

    const pendingSave = deferred<void>()
    mocks.saveLocalGoal.mockImplementationOnce(() => pendingSave.promise)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    pendingSave.resolve()
    await flush()
    expect(mocks.buildPendingGoalUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'g1' }),
      expect.objectContaining({
        title: 'Edited title',
        description: 'Edited description',
        status: 'in_progress',
        priority: 'high',
        dueDate: new Date('2025-08-09T00:00:00').toISOString(),
        tags: ['alpha'],
      }),
      false,
    )
    expect(mocks.enqueuePending).toHaveBeenCalledWith('goal', 'g1', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    expect(screen.getByText('Saved')).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText('Goal title'), {
      target: { value: 'Edited again' },
    })
    expect(screen.queryByText('Saved')).not.toBeInTheDocument()

    mocks.saveLocalGoal.mockResolvedValue(undefined)
    fireEvent.click(screen.getByRole('button', { name: 'Turn off the due-date reminder' }))
    await flush()
    expect(screen.getByRole('button', { name: 'Remind me before the due date' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Remind me before the due date' }))
    await flush()
    expect(screen.getByRole('button', { name: 'Turn off the due-date reminder' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    fireEvent.click(screen.getByRole('button', { name: 'Share publicly' }))
    const share = mocks.openShare.mock.calls.at(-1)![0]
    expect(share).toMatchObject({
      resourceType: 'goal',
      resourceId: 'g1',
      title: 'Edited again',
      isPublic: false,
      accentColor: '#A855F7',
    })
    await act(async () => {
      await expect(share.enableShare()).resolves.toBe(
        `${window.location.origin}/goal/g1`,
      )
    })
    expect(mocks.buildPendingGoalUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'g1' }),
      { isPublic: true },
      true,
    )
    expect(screen.getByRole('button', { name: 'Manage sharing' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Manage sharing' }))
    const sharePublic = mocks.openShare.mock.calls.at(-1)![0]
    await act(async () => {
      await expect(sharePublic.getShareUrl()).resolves.toBe(
        `${window.location.origin}/goal/g1`,
      )
    })
    await act(async () => {
      await sharePublic.disableShare()
    })
    expect(screen.getByRole('button', { name: 'Share publicly' })).toBeInTheDocument()
  })

  it('uses untitled share fallback and getShareUrl enabling path', async () => {
    mocks.loaderData = {
      signedIn: true,
      goal: goalRow({ title: '', workspaceId: null, isPublic: false }),
      offline: false,
      fromServer: true,
    }
    mocks.cacheEntry = { items: [], savedAt: '' }
    render(<RouteComponent />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Share publicly' }))
    const share = mocks.openShare.mock.calls.at(-1)![0]
    expect(share.title).toBe('Untitled')
    await act(async () => {
      await expect(share.getShareUrl()).resolves.toBe(
        `${window.location.origin}/goal/g1`,
      )
    })
    expect(mocks.overflowProps.at(-1)?.workspaceId).toBeNull()
    expect(mocks.overflowProps.at(-1)?.title).toBe('Untitled')
  })

  it('saves goals without a due date and removes goals through each delete flow', async () => {
    mocks.loaderData = {
      signedIn: true,
      goal: goalRow({ dueDate: null }),
      offline: false,
      fromServer: true,
    }
    mocks.cacheEntry = { items: [], savedAt: '' }
    const first = render(<RouteComponent />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await flush()
    expect(mocks.buildPendingGoalUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'g1' }),
      expect.objectContaining({ dueDate: null }),
      false,
    )
    first.unmount()

    mocks.buildPendingGoalDelete.mockClear()
    mocks.saveLocalGoal.mockClear()
    mocks.enqueuePending.mockClear()
    mocks.navigate.mockClear()
    const second = render(<RouteComponent />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Delete goal' }))
    await flush()
    expect(mocks.buildPendingGoalDelete).toHaveBeenCalled()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('goal', 'g1', 'delete')
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/goals' })
    second.unmount()

    mocks.loaderData = { signedIn: true, goal: null, offline: false, fromServer: false }
    mocks.localGoal = {
      ...goalRow({ id: 'g1' }),
      localOnly: true,
      pendingAction: 'create',
    }
    mocks.deleteLocalGoal.mockClear()
    mocks.cancelPending.mockClear()
    mocks.navigate.mockClear()
    const third = render(<RouteComponent />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Delete goal' }))
    await flush()
    expect(mocks.deleteLocalGoal).toHaveBeenCalledWith('g1')
    expect(mocks.cancelPending).toHaveBeenCalledWith('goal', 'g1')
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/goals' })
    third.unmount()

    mocks.localGoal = {
      ...goalRow({ id: 'g1' }),
      localOnly: true,
    }
    mocks.deleteLocalGoal.mockClear()
    mocks.cancelPending.mockClear()
    mocks.navigate.mockClear()
    const fourth = render(<RouteComponent />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Delete goal' }))
    await flush()
    expect(mocks.deleteLocalGoal).toHaveBeenCalledWith('g1')
    expect(mocks.cancelPending).toHaveBeenCalledWith('goal', 'g1')
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/goals' })
    fourth.unmount()
  })

  it('renders goals with missing fields and keeps pending goal during reset', async () => {
    mocks.loaderData = {
      signedIn: true,
      goal: goalRow({
        title: 'Fallback',
        description: '',
        status: 'cancelled',
        priority: 'low',
        dueDate: null,
        tags: null,
        isPublic: true,
        completedAt: null,
      }),
      offline: false,
      fromServer: true,
    }
    mocks.cacheEntry = { items: [], savedAt: '' }
    render(<RouteComponent />)
    await flush()
    expect(screen.getByRole('button', { name: 'cancelled' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Low' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'No due date' })).toBeInTheDocument()
    expect(screen.getByText('Not completed yet')).toBeInTheDocument()
  })

  it('handles pending local goal with an existing remote goal', async () => {
    mocks.loaderData = {
      signedIn: true,
      goal: goalRow(),
      offline: false,
      fromServer: true,
    }
    mocks.cacheEntry = { items: [], savedAt: '' }
    mocks.localGoal = {
      ...goalRow({ id: 'g1', title: 'Pending existing' }),
      localOnly: true,
    }
    const view = render(<RouteComponent />)
    await flush()
    expect(view.getByDisplayValue('Pending existing')).toBeInTheDocument()
    view.unmount()
  })
})
