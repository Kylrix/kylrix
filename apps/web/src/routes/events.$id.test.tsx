// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loaderData: null as any,
  paramsId: 'e1',
  snapshot: undefined as any,
  cacheSync: null as any,
  localEvent: null as any,
  remoteEvent: null as any,
  publicEvent: null as any,
  pageHead: vi.fn((options: any) => options),
  ogImageUrl: vi.fn((options: any) => `og:${options.kind}:${options.id}`),
  plainExcerpt: vi.fn((text: string, fallback: string, max: number) => (text ? `excerpt:${text}:${max}` : fallback)),
  getShellState: vi.fn(),
  getCurrentSession: vi.fn(),
  getEvent: vi.fn(),
  getPublicEvent: vi.fn(),
  listObjectComments: vi.fn(),
  readCacheSync: vi.fn(),
  readCache: vi.fn(),
  getLocalEvent: vi.fn(),
  saveLocalEvent: vi.fn(),
  deleteLocalEvent: vi.fn(),
  buildPendingEventUpdate: vi.fn((event: any, patch: any, shareChanged?: boolean) => ({
    ...event,
    ...patch,
    shareChanged: Boolean(shareChanged),
    updatedAt: '2026-01-02T00:00:00.000Z',
    localOnly: true,
    pendingAction: 'update',
  })),
  buildPendingEventDelete: vi.fn((event: any) => ({
    ...event,
    updatedAt: '2026-01-02T00:00:00.000Z',
    localOnly: true,
    pendingDelete: true,
  })),
  enqueuePending: vi.fn(),
  cancelPending: vi.fn(),
  nudgeSync: vi.fn(),
  openShare: vi.fn(),
  navigate: vi.fn(),
  invalidate: vi.fn(),
  formatDateLabel: vi.fn((value: string | null | undefined) => `date:${value ?? ''}`),
  formatTimeLabel: vi.fn((value: string, allDay?: boolean) => `time:${value}:${allDay ? 'all' : 'clock'}`),
  sharedWorkspaceProps: [] as any[],
  commentProps: [] as any[],
  overflowProps: [] as any[],
  flowMenuProps: [] as any[],
  writeText: vi.fn(),
  createObjectURL: vi.fn(),
  revokeObjectURL: vi.fn(),
  lastBlob: null as any,
  downloadName: '',
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (options: Record<string, unknown>) => ({
    path,
    ...options,
    useLoaderData: () => mocks.loaderData,
    useParams: () => ({ id: mocks.paramsId }),
  }),
  Link: ({ to, children, ...rest }: any) => (
    <a href={typeof to === 'string' ? to : '#'} {...rest}>
      {children}
    </a>
  ),
  useNavigate: () => mocks.navigate,
  useRouter: () => ({ invalidate: mocks.invalidate }),
}))

vi.mock('../lib/site-meta', () => ({
  ogImageUrl: mocks.ogImageUrl,
  pageHead: mocks.pageHead,
  plainExcerpt: mocks.plainExcerpt,
}))

vi.mock('../lib/format', () => ({
  formatDateLabel: mocks.formatDateLabel,
  formatTimeLabel: mocks.formatTimeLabel,
}))

vi.mock('../components/share/SharedPageShell', () => ({
  SharedPageShell: ({ signedIn, children }: { signedIn: boolean; children: ReactNode }) => (
    <div data-testid="shell" data-signed-in={String(signedIn)}>
      {children}
    </div>
  ),
  SharedUnavailable: ({ icon, title, description }: any) => (
    <div data-testid="unavailable">
      {icon}
      <h2>{title}</h2>
      <p>{description}</p>
    </div>
  ),
}))

vi.mock('../components/share/SharedWorkspaceBar', () => ({
  SharedWorkspaceBar: (props: any) => {
    mocks.sharedWorkspaceProps.push(props)
    return <div data-testid="workspace-bar" />
  },
}))

vi.mock('../components/share/ShareSidebarProvider', () => ({
  useShareSidebar: () => ({ openShare: mocks.openShare }),
}))

vi.mock('../components/comments/ObjectComments', () => ({
  ObjectComments: (props: any) => {
    mocks.commentProps.push(props)
    return (
      <div data-testid="comments">
        {props.targetType}|{props.targetId}|{String(props.signedIn)}|{props.comments.length}
      </div>
    )
  },
}))

vi.mock('../components/auth/SignInButton', () => ({
  SignInButton: () => <button type="button">Sign in</button>,
}))

vi.mock('../components/flows/ObjectFlowMenu', () => ({
  ObjectFlowMenu: (props: any) => {
    mocks.flowMenuProps.push(props)
    return <div data-testid="flow-menu" data-workspace={String(props.workspaceId)} />
  },
}))

vi.mock('../components/context-menu/ObjectOverflowButton', () => ({
  ObjectOverflowButton: (props: any) => {
    mocks.overflowProps.push(props)
    return (
      <button type="button" onClick={() => void props.onDelete()} disabled={props.disabled}>
        Delete event
      </button>
    )
  },
}))

vi.mock('../components/markdown/MarkdownContent', () => ({
  MarkdownContent: ({ content }: { content: string }) => <div data-testid="markdown">{content}</div>,
}))

vi.mock('../components/markdown/MarkdownEditor', () => ({
  MarkdownEditor: ({ value, onChange }: { value: string; onChange: (next: string) => void }) => (
    <textarea aria-label="Event description" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}))

vi.mock('../server/comments', () => ({
  listObjectComments: mocks.listObjectComments,
}))

vi.mock('../server/events', () => ({
  getEvent: mocks.getEvent,
  getPublicEvent: mocks.getPublicEvent,
}))

vi.mock('../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))

vi.mock('../lib/offline/store', () => ({
  readCache: mocks.readCache,
  readCacheSync: mocks.readCacheSync,
}))

vi.mock('../lib/local-first/shell-store', () => ({
  getShellState: mocks.getShellState,
}))

vi.mock('../lib/offline/event-store', () => ({
  buildPendingEventDelete: mocks.buildPendingEventDelete,
  buildPendingEventUpdate: mocks.buildPendingEventUpdate,
  deleteLocalEvent: mocks.deleteLocalEvent,
  getLocalEvent: mocks.getLocalEvent,
  saveLocalEvent: mocks.saveLocalEvent,
}))

vi.mock('../lib/local-first/queue', () => ({
  cancelPending: mocks.cancelPending,
  enqueuePending: mocks.enqueuePending,
}))

vi.mock('../lib/local-first/sync', () => ({
  nudgeSync: mocks.nudgeSync,
}))

import { Route } from './events.$id'

const RouteComponent = (Route as any).component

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

const localInput = (value: string | null) => {
  if (!value) return ''
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const makeEvent = (overrides: Record<string, any> = {}) => ({
  id: 'e1',
  title: 'Event title',
  description: 'Event description',
  startTime: '2026-01-01T10:00:00.000Z',
  endTime: '2026-01-01T11:00:00.000Z',
  location: 'Room A',
  meetingUrl: 'https://meet.example.com/abc',
  isAllDay: false,
  isPublic: false,
  workspaceId: 'w1',
  status: null,
  reminderEnabled: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T01:00:00.000Z',
  ...overrides,
})

const makeShared = (overrides: Record<string, any> = {}) => ({
  id: 'e1',
  title: 'Shared event',
  description: 'Shared description',
  startTime: '2026-01-01T10:00:00.000Z',
  endTime: '2026-01-01T11:00:00.000Z',
  location: 'Shared room',
  meetingUrl: 'https://meet.example.com/shared',
  isAllDay: false,
  ...overrides,
})

const makeLocal = (overrides: Record<string, any> = {}) => ({
  ...makeEvent(),
  localOnly: true,
  pendingAction: 'update',
  ...overrides,
})

const renderPage = (loaderData: any, paramsId = 'e1') => {
  mocks.loaderData = loaderData
  mocks.paramsId = paramsId
  ;(Route as any).useLoaderData = () => mocks.loaderData
  ;(Route as any).useParams = () => ({ id: mocks.paramsId })
  return render(<RouteComponent />)
}

const renderOwner = (
  eventOverrides: Record<string, any> = {},
  loaderOverrides: Record<string, any> = {},
) =>
  renderPage({
    signedIn: true,
    event: makeEvent(eventOverrides),
    shared: null,
    comments: [],
    offline: false,
    fromServer: true,
    ...loaderOverrides,
  })

const invokeOnClick = (element: HTMLElement) => {
  const key = Object.keys(element).find((item) => item.startsWith('__reactProps$'))
  const props = key ? (element as any)[key] : null
  if (!props?.onClick) throw new Error('missing onClick')
  act(() => {
    props.onClick({ preventDefault() {} })
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.loaderData = null
  mocks.paramsId = 'e1'
  mocks.snapshot = undefined
  mocks.cacheSync = null
  mocks.localEvent = null
  mocks.remoteEvent = null
  mocks.publicEvent = null
  mocks.sharedWorkspaceProps.length = 0
  mocks.commentProps.length = 0
  mocks.overflowProps.length = 0
  mocks.flowMenuProps.length = 0
  mocks.lastBlob = null
  mocks.getShellState.mockReturnValue(undefined)
  mocks.getCurrentSession.mockReset().mockResolvedValue(null)
  mocks.getEvent.mockReset().mockResolvedValue(null)
  mocks.getPublicEvent.mockReset().mockResolvedValue(null)
  mocks.listObjectComments.mockReset().mockResolvedValue([])
  mocks.readCacheSync.mockReset().mockReturnValue(null)
  mocks.readCache.mockReset().mockResolvedValue([])
  mocks.getLocalEvent.mockReset().mockResolvedValue(null)
  mocks.saveLocalEvent.mockReset().mockResolvedValue(undefined)
  mocks.deleteLocalEvent.mockReset().mockResolvedValue(undefined)
  mocks.enqueuePending.mockReset().mockResolvedValue(undefined)
  mocks.cancelPending.mockReset().mockResolvedValue(undefined)
  mocks.nudgeSync.mockReset()
  mocks.openShare.mockReset()
  mocks.navigate.mockReset().mockResolvedValue(undefined)
  mocks.invalidate.mockReset().mockResolvedValue(undefined)
  mocks.writeText.mockReset().mockResolvedValue(undefined)
  mocks.createObjectURL.mockReset().mockImplementation((blob: any) => {
    mocks.lastBlob = blob
    return 'blob:ics'
  })
  mocks.revokeObjectURL.mockReset()
  ;(URL as any).createObjectURL = mocks.createObjectURL
  ;(URL as any).revokeObjectURL = mocks.revokeObjectURL
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: mocks.writeText },
  })
  mocks.pageHead.mockClear()
  mocks.ogImageUrl.mockClear()
  mocks.plainExcerpt.mockClear()
  mocks.formatDateLabel.mockClear()
  mocks.formatTimeLabel.mockClear()
})

describe('event detail route loader and head', () => {
  it('handles browser loader cache states', async () => {
    const cached = makeEvent()
    mocks.snapshot = { user: { id: 'u1' } }
    mocks.getShellState.mockReturnValue(mocks.snapshot)
    mocks.readCacheSync.mockReturnValue({ items: [cached] })
    await expect((Route as any).loader({ params: { id: 'e1' } } as any)).resolves.toEqual({
      signedIn: true,
      event: cached,
      shared: null,
      comments: [],
      offline: false,
      fromServer: false,
    })
    expect(mocks.readCacheSync).toHaveBeenCalledWith('events')

    mocks.readCacheSync.mockReturnValue({ items: [makeEvent({ id: 'other' })] })
    await expect((Route as any).loader({ params: { id: 'e1' } } as any)).resolves.toEqual(
      expect.objectContaining({ signedIn: true, event: null }),
    )

    mocks.readCacheSync.mockReturnValue(undefined)
    await expect((Route as any).loader({ params: { id: 'e1' } } as any)).resolves.toEqual(
      expect.objectContaining({ signedIn: true, event: null }),
    )

    mocks.getShellState.mockReturnValue({ user: null })
    await expect((Route as any).loader({ params: { id: 'e1' } } as any)).resolves.toEqual(
      expect.objectContaining({ signedIn: false, event: null }),
    )
    expect(mocks.readCacheSync).toHaveBeenCalledTimes(3)
  })

  it('handles server loader paths', async () => {
    const withSsr = async <T,>(fn: () => Promise<T>): Promise<T> => {
      vi.stubGlobal('window', undefined)
      try {
        return await fn()
      } finally {
        vi.unstubAllGlobals()
      }
    }

    // session throws, public event with failed comments
    mocks.getCurrentSession.mockRejectedValueOnce(new Error('session'))
    mocks.getPublicEvent.mockResolvedValueOnce(makeShared())
    mocks.listObjectComments.mockRejectedValueOnce(new Error('comments'))
    await expect(withSsr(() => (Route as any).loader({ params: { id: 'e1' } } as any))).resolves.toEqual({
      signedIn: false,
      event: null,
      shared: makeShared(),
      comments: [],
      offline: false,
      fromServer: true,
    })

    // signed-in public event with comments
    const publicEvent = makeEvent({ isPublic: true })
    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    mocks.getEvent.mockResolvedValueOnce(publicEvent)
    mocks.listObjectComments.mockResolvedValueOnce([{ id: 'c1' }])
    await expect(withSsr(() => (Route as any).loader({ params: { id: 'e1' } } as any))).resolves.toEqual({
      signedIn: true,
      event: publicEvent,
      shared: null,
      comments: [{ id: 'c1' }],
      offline: false,
      fromServer: true,
    })
    expect(mocks.listObjectComments).toHaveBeenCalledWith({
      data: { targetType: 'event', targetId: 'e1' },
    })

    // signed-in public event with failed comments
    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    mocks.getEvent.mockResolvedValueOnce(publicEvent)
    mocks.listObjectComments.mockRejectedValueOnce(new Error('comments'))
    await expect(withSsr(() => (Route as any).loader({ params: { id: 'e1' } } as any))).resolves.toEqual({
      signedIn: true,
      event: publicEvent,
      shared: null,
      comments: [],
      offline: false,
      fromServer: true,
    })

    // signed-in private event skips comments
    const privateEvent = makeEvent({ isPublic: false })
    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    mocks.getEvent.mockResolvedValueOnce(privateEvent)
    mocks.listObjectComments.mockClear()
    await expect(withSsr(() => (Route as any).loader({ params: { id: 'e1' } } as any))).resolves.toEqual({
      signedIn: true,
      event: privateEvent,
      shared: null,
      comments: [],
      offline: false,
      fromServer: true,
    })
    expect(mocks.listObjectComments).not.toHaveBeenCalled()

    // event throws, public fallback succeeds with comments failure
    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    mocks.getEvent.mockRejectedValueOnce(new Error('event'))
    mocks.getPublicEvent.mockResolvedValueOnce(makeShared())
    mocks.listObjectComments.mockRejectedValueOnce(new Error('comments'))
    await expect(withSsr(() => (Route as any).loader({ params: { id: 'e1' } } as any))).resolves.toEqual({
      signedIn: true,
      event: null,
      shared: makeShared(),
      comments: [],
      offline: false,
      fromServer: true,
    })

    // event throws and no public fallback -> offline true
    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    mocks.getEvent.mockRejectedValueOnce(new Error('event'))
    mocks.getPublicEvent.mockRejectedValueOnce(new Error('public'))
    await expect(withSsr(() => (Route as any).loader({ params: { id: 'e1' } } as any))).resolves.toEqual({
      signedIn: true,
      event: null,
      shared: null,
      comments: [],
      offline: true,
      fromServer: true,
    })

    // event returns null, public fallback null -> offline false
    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    mocks.getEvent.mockResolvedValueOnce(null)
    mocks.getPublicEvent.mockResolvedValueOnce(null)
    await expect(withSsr(() => (Route as any).loader({ params: { id: 'e1' } } as any))).resolves.toEqual({
      signedIn: true,
      event: null,
      shared: null,
      comments: [],
      offline: false,
      fromServer: true,
    })
  })

  it('builds head metadata for all fallback branches', () => {
    (Route as any).head({ loaderData: undefined, params: { id: 'p1' } } as any)
    expect(mocks.pageHead).toHaveBeenLastCalledWith({
      title: 'Shared event · Kylrix',
      description: 'A shared event on Kylrix.',
      path: '/events/p1',
      image: undefined,
      imageAlt: 'Shared event',
      type: 'article',
      noindex: false,
    })

    ;(Route as any).head({
      loaderData: { shared: makeShared({ title: '', description: '' }), event: null },
      params: { id: 'p1' },
    } as any)
    expect(mocks.pageHead).toHaveBeenLastCalledWith({
      title: 'Shared event · Kylrix',
      description: 'A shared event on Kylrix.',
      path: '/events/p1',
      image: 'og:event:p1',
      imageAlt: 'Shared event',
      type: 'article',
      noindex: false,
    })

    const privateEvent = makeEvent({
      title: 'Private',
      description: 'Body',
      isPublic: false,
    })
    ;(Route as any).head({
      loaderData: { shared: null, event: privateEvent },
      params: { id: 'p1' },
    } as any)
    expect(mocks.pageHead).toHaveBeenLastCalledWith({
      title: 'Private · Kylrix',
      description: 'excerpt:Body:160',
      path: '/events/p1',
      image: undefined,
      imageAlt: 'Private',
      type: 'article',
      noindex: true,
    })

    const publicEvent = makeEvent({
      title: '',
      description: '',
      isPublic: true,
    })
    ;(Route as any).head({
      loaderData: { shared: null, event: publicEvent },
      params: { id: 'p1' },
    } as any)
    expect(mocks.pageHead).toHaveBeenLastCalledWith(
      expect.objectContaining({
        title: 'Shared event · Kylrix',
        description: 'A shared event on Kylrix.',
        image: 'og:event:p1',
        imageAlt: 'Shared event',
        noindex: false,
      }),
    )

    ;(Route as any).head({
      loaderData: {
        shared: makeShared({ title: 'Shared', description: 'Shared body' }),
        event: makeEvent({ title: 'Idea', description: 'Event body', isPublic: true }),
      },
      params: { id: 'p1' },
    } as any)
    expect(mocks.pageHead).toHaveBeenLastCalledWith(
      expect.objectContaining({
        title: 'Shared · Kylrix',
        description: 'excerpt:Shared body:160',
        image: 'og:event:p1',
        imageAlt: 'Shared',
      }),
    )

    ;(Route as any).head({
      loaderData: {
        shared: makeShared({ title: '', description: undefined }),
        event: makeEvent({ title: 'Event fallback', description: 'Event fallback body', isPublic: true }),
      },
      params: { id: 'p1' },
    } as any)
    expect(mocks.pageHead).toHaveBeenLastCalledWith(
      expect.objectContaining({
        title: 'Event fallback · Kylrix',
        description: 'excerpt:Event fallback body:160',
        imageAlt: 'Event fallback',
      }),
    )
  })
})

describe('event detail page rendering and effects', () => {
  it('shows loading shell then unavailable for signed-out missing event', async () => {
    const pendingSession = deferred<any>()
    mocks.getCurrentSession.mockReturnValueOnce(pendingSession.promise)
    const view = renderPage({
      signedIn: true,
      event: null,
      shared: null,
      comments: [],
      offline: false,
      fromServer: false,
    })
    expect(screen.getByTestId('shell')).toHaveAttribute('data-signed-in', 'true')
    await act(async () => {
      pendingSession.resolve(null)
      await pendingSession.promise
    })
    await flush()
    expect(screen.getByTestId('unavailable')).toBeInTheDocument()
    expect(screen.getByText('This event is not available')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
    view.unmount()
  })

  it('renders unavailable when signed-in data has no event', () => {
    const view = renderPage({
      signedIn: true,
      event: null,
      shared: null,
      comments: [],
      offline: false,
      fromServer: true,
    })
    expect(screen.getByText('This event is not public')).toBeInTheDocument()
    expect(
      screen.getByText('The link may be expired, or the owner turned sharing off.'),
    ).toBeInTheDocument()
    view.unmount()
  })

  it('renders shared event details, copy link timer, and calendar download', async () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      mocks.downloadName = this.download
    })
    vi.useFakeTimers()
    try {
      const shared = makeShared({
        title: 'Line\nBreak!!!',
        description: 'Desc\nLine',
        location: 'Loc\r\nOne',
        meetingUrl: 'https://meet.example.com/shared',
      })
      const view = renderPage({
        signedIn: true,
        event: null,
        shared,
        comments: [{ id: 'c1' }],
        offline: false,
        fromServer: true,
      })
      expect(screen.getByRole('heading', { name: /Line/ })).toBeInTheDocument()
      expect(screen.getByText('Shared event')).toBeInTheDocument()
      expect(screen.getByText('date:2026-01-01T10:00:00.000Z')).toBeInTheDocument()
      expect(
        screen.getByText(
          'time:2026-01-01T10:00:00.000Z:clock – time:2026-01-01T11:00:00.000Z:clock',
        ),
      ).toBeInTheDocument()
      expect(screen.getByText(/Loc\s+One/)).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Join meeting' })).toHaveAttribute(
        'href',
        'https://meet.example.com/shared',
      )
      expect(screen.getByTestId('markdown')).toHaveTextContent(/Desc\s+Line/)
      expect(screen.getByTestId('comments')).toHaveTextContent('event|e1|true|1')
      const bar = mocks.sharedWorkspaceProps.at(-1)!
      expect(bar.objectType).toBe('event')
      expect(bar.itemData).toEqual({
        id: 'e1',
        title: shared.title,
        description: shared.description,
        status: 'Scheduled',
        dueDate: 'date:2026-01-01T10:00:00.000Z time:2026-01-01T10:00:00.000Z:clock',
        fields: [
          { label: 'Location', value: 'Loc\r\nOne' },
          { label: 'Meeting link', value: 'https://meet.example.com/shared' },
        ],
      })

      fireEvent.click(screen.getByRole('button', { name: /Copy link/ }))
      await flush()
      expect(mocks.writeText).toHaveBeenCalledWith(window.location.href)
      expect(screen.getByRole('button', { name: /Link copied/ })).toBeInTheDocument()
      act(() => {
        vi.advanceTimersByTime(1600)
      })
      expect(screen.getByRole('button', { name: /Copy link/ })).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: /Export calendar event/ }))
      expect(clickSpy).toHaveBeenCalled()
      expect(mocks.createObjectURL).toHaveBeenCalled()
      expect(mocks.revokeObjectURL).toHaveBeenCalledWith('blob:ics')
      expect(mocks.downloadName).toBe('line-break-.ics')
      const text = await mocks.lastBlob.text()
      expect(text).toContain('SUMMARY:Line Break!!!')
      expect(text).toContain('LOCATION:Loc  One')
      expect(text).toContain('DESCRIPTION:Desc\\nLine')
      expect(text).toContain('URL:https://meet.example.com/shared')
      expect(text).toContain('DTEND:')
      view.unmount()
    } finally {
      vi.useRealTimers()
      clickSpy.mockRestore()
    }
  })

  it('covers shared event variants and meeting url sanitization', async () => {
    const variants: Array<Record<string, any>> = [
      {
        description: '',
        location: null,
        meetingUrl: null,
        isAllDay: true,
        endTime: '',
        expectedJoin: false,
        expectedWhere: false,
      },
      {
        location: '',
        meetingUrl: 'meet.example.com/x',
        endTime: '2026-01-01T10:00:00.000Z',
        expectedJoin: 'https://meet.example.com/x',
        expectedWhere: true,
      },
      {
        location: 'Room',
        meetingUrl: null,
        expectedJoin: false,
        expectedWhere: true,
      },
      {
        location: 'Room',
        meetingUrl: 'javascript:alert(1)',
        expectedJoin: false,
        expectedWhere: true,
      },
      {
        location: 'Room',
        meetingUrl: '//evil.com',
        expectedJoin: false,
        expectedWhere: true,
      },
      {
        location: 'Room',
        meetingUrl: 'http://[bad',
        expectedJoin: false,
        expectedWhere: true,
      },
      {
        location: 'Room',
        meetingUrl: 'HTTP://Example.com/A',
        expectedJoin: 'http://example.com/A',
        expectedWhere: true,
      },
    ]
    for (const variant of variants) {
      const view = renderPage({
        signedIn: false,
        event: null,
        shared: makeShared({ title: 'Variant', ...variant }),
        comments: [],
        offline: false,
        fromServer: true,
      })
      expect(screen.getAllByText('Variant').length).toBeGreaterThan(0)
      if (variant.isAllDay) {
        expect(screen.getAllByText('All day').length).toBeGreaterThanOrEqual(2)
      }
      if (variant.description === '') {
        expect(screen.getByTestId('markdown')).toHaveTextContent(
          'No additional details were added to this event.',
        )
      }
      if (variant.expectedJoin) {
        expect(screen.getByRole('link', { name: 'Join meeting' })).toHaveAttribute(
          'href',
          variant.expectedJoin,
        )
      } else {
        expect(screen.queryByRole('link', { name: 'Join meeting' })).not.toBeInTheDocument()
      }
      if (variant.expectedWhere) {
        expect(screen.getByText('Where')).toBeInTheDocument()
      } else {
        expect(screen.queryByText('Where')).not.toBeInTheDocument()
      }
      view.unmount()
    }

    // download fallback filename and optional lines
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      mocks.downloadName = this.download
    })
    const view = renderPage({
      signedIn: false,
      event: null,
      shared: makeShared({
        title: '   ',
        description: '',
        location: null,
        meetingUrl: null,
        endTime: '',
        isAllDay: true,
      }),
      comments: [],
      offline: false,
      fromServer: true,
    })
    fireEvent.click(screen.getByRole('button', { name: /Export calendar event/ }))
    expect(mocks.downloadName).toBe('event.ics')
    const text = await mocks.lastBlob.text()
    expect(text).not.toContain('LOCATION:')
    expect(text).not.toContain('DESCRIPTION:')
    expect(text).not.toContain('URL:')
    clickSpy.mockRestore()
    view.unmount()
  })

  it('handles clipboard failure silently', async () => {
    mocks.writeText.mockRejectedValueOnce(new Error('denied'))
    const view = renderPage({
      signedIn: true,
      event: null,
      shared: makeShared(),
      comments: [],
      offline: false,
      fromServer: true,
    })
    fireEvent.click(screen.getByRole('button', { name: /Copy link/ }))
    await flush()
    expect(screen.getByRole('button', { name: /Copy link/ })).toBeInTheDocument()
    view.unmount()
  })

  it('supports offline local editing, guards, fallbacks, and cache paths', async () => {
    const cached = makeLocal({
      title: 'Cached event',
      description: 'Cached description',
      startTime: '2026-01-01T10:00:00.000Z',
      endTime: '2026-01-01T11:00:00.000Z',
      location: null,
      meetingUrl: null,
      isAllDay: false,
      shareChanged: true,
    })
    mocks.getLocalEvent.mockResolvedValue(cached)
    const view = renderPage({
      signedIn: false,
      event: null,
      shared: null,
      comments: [],
      offline: true,
      fromServer: true,
    })
    await flush()
    expect(screen.getByRole('link', { name: /Events/ })).toBeInTheDocument()
    const titleInput = screen.getByPlaceholderText('Event title')
    const startInput = document.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]')[0]
    const endInput = document.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]')[1]
    expect(titleInput).toHaveValue('Cached event')
    expect(startInput.value).toBe(localInput('2026-01-01T10:00:00.000Z'))
    expect(endInput.value).toBe(localInput('2026-01-01T11:00:00.000Z'))
    expect(screen.getByLabelText('Event description')).toHaveValue('Cached description')
    const saveButton = screen.getByRole('button', { name: 'Save' })

    fireEvent.change(titleInput, { target: { value: '   ' } })
    expect(saveButton).toBeDisabled()
    invokeOnClick(saveButton)
    expect(mocks.saveLocalEvent).not.toHaveBeenCalled()

    fireEvent.change(titleInput, { target: { value: 'Edited offline' } })
    fireEvent.change(startInput, { target: { value: '' } })
    invokeOnClick(saveButton)
    expect(mocks.saveLocalEvent).not.toHaveBeenCalled()

    const newStart = '2026-01-02T09:30'
    fireEvent.change(startInput, { target: { value: newStart } })
    fireEvent.change(endInput, { target: { value: '' } })
    fireEvent.click(screen.getByLabelText('All day'))
    fireEvent.change(screen.getByPlaceholderText('Location'), { target: { value: '   ' } })
    fireEvent.change(screen.getByPlaceholderText('Meeting link'), { target: { value: '   ' } })
    fireEvent.change(screen.getByLabelText('Event description'), {
      target: { value: 'Offline notes' },
    })
    const pendingSave = deferred<void>()
    mocks.saveLocalEvent.mockReturnValueOnce(pendingSave.promise)
    fireEvent.click(saveButton)
    await flush()
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    invokeOnClick(screen.getByRole('button', { name: 'Saving…' }))
    await act(async () => {
      pendingSave.resolve()
      await pendingSave.promise
    })
    await flush()
    expect(mocks.buildPendingEventUpdate).toHaveBeenCalledWith(
      cached,
      {
        title: 'Edited offline',
        description: 'Offline notes',
        startTime: new Date(newStart).toISOString(),
        endTime: new Date(newStart).toISOString(),
        location: null,
        meetingUrl: null,
        isAllDay: true,
      },
      true,
    )
    expect(mocks.saveLocalEvent).toHaveBeenCalledTimes(1)
    expect(mocks.enqueuePending).toHaveBeenCalledWith('event', 'e1', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    view.unmount()

    // second cached row with non-empty end/location/meeting and false shareChanged
    mocks.getLocalEvent.mockResolvedValue(
      makeLocal({
        title: 'Second',
        description: '',
        startTime: '2026-02-01T08:00:00.000Z',
        endTime: '2026-02-01T09:00:00.000Z',
        location: 'Room B',
        meetingUrl: 'https://meet.example.com/b',
        isAllDay: false,
      }),
    )
    const view2 = renderPage({
      signedIn: false,
      event: null,
      shared: null,
      comments: [],
      offline: true,
      fromServer: true,
    })
    await flush()
    const start2 = document.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]')[0]
    const end2 = document.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]')[1]
    fireEvent.change(screen.getByPlaceholderText('Event title'), { target: { value: 'Second edit' } })
    fireEvent.change(start2, { target: { value: '2026-02-01T08:30' } })
    fireEvent.change(end2, { target: { value: '2026-02-01T09:30' } })
    fireEvent.change(screen.getByPlaceholderText('Location'), { target: { value: ' Room C ' } })
    fireEvent.change(screen.getByPlaceholderText('Meeting link'), {
      target: { value: ' https://meet.example.com/c ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await flush()
    expect(mocks.buildPendingEventUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'e1' }),
      {
        title: 'Second edit',
        description: '',
        startTime: new Date('2026-02-01T08:30').toISOString(),
        endTime: new Date('2026-02-01T09:30').toISOString(),
        location: ' Room C ',
        meetingUrl: ' https://meet.example.com/c ',
        isAllDay: false,
      },
      false,
    )
    view2.unmount()

    // readCache fallback then missing cache -> unavailable; invalid times fallback
    mocks.getLocalEvent.mockResolvedValueOnce(null)
    mocks.getLocalEvent.mockResolvedValueOnce(null)
    mocks.readCache.mockResolvedValueOnce([
      makeEvent({ id: 'other' }),
      makeLocal({ id: 'e1', title: 'From cache', startTime: 'bad', endTime: null as any }),
    ])
    const view3 = renderPage({
      signedIn: false,
      event: null,
      shared: null,
      comments: [],
      offline: false,
      fromServer: true,
    })
    await flush()
    expect(screen.getByDisplayValue('From cache')).toBeInTheDocument()
    const invalidInputs = document.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]')
    expect(invalidInputs[0].value).toBe('')
    expect(invalidInputs[1].value).toBe('')
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    view3.unmount()

    mocks.getLocalEvent.mockReset().mockResolvedValue(null)
    mocks.readCache.mockResolvedValueOnce([])
    const view4 = renderPage({
      signedIn: false,
      event: null,
      shared: null,
      comments: [],
      offline: true,
      fromServer: true,
    })
    await flush()
    expect(screen.getByTestId('unavailable')).toBeInTheDocument()
    view4.unmount()
  })

  it('cancels local cache and pending event effects on unmount', async () => {
    const pendingLocal = deferred<any>()
    mocks.getLocalEvent.mockReturnValue(pendingLocal.promise)
    const view = renderPage({
      signedIn: false,
      event: null,
      shared: null,
      comments: [],
      offline: true,
      fromServer: true,
    })
    await flush()
    view.unmount()
    await act(async () => {
      pendingLocal.resolve(makeLocal())
      await pendingLocal.promise
    })
  })

  it('loads browser data across snapshot, session, remote, shared, and cancellation branches', async () => {
    // snapshot user + remote private event
    const remote = makeEvent({ title: 'Remote', startTime: 'bad-time' })
    mocks.snapshot = { user: { id: 'u1' } }
    mocks.getShellState.mockReturnValue(mocks.snapshot)
    mocks.getEvent.mockResolvedValueOnce(remote)
    const view = renderPage({
      signedIn: true,
      event: null,
      shared: null,
      comments: [],
      offline: false,
      fromServer: false,
    })
    await flush()
    expect(screen.getByDisplayValue('Remote')).toBeInTheDocument()
    expect(mocks.getCurrentSession).not.toHaveBeenCalled()
    view.unmount()

    // snapshot user + remote public with comments
    const remotePublic = makeEvent({ isPublic: true })
    mocks.getEvent.mockResolvedValueOnce(remotePublic)
    mocks.listObjectComments.mockResolvedValueOnce([{ id: 'c2' }])
    const view2 = renderPage({
      signedIn: true,
      event: null,
      shared: null,
      comments: [],
      offline: false,
      fromServer: false,
    })
    await flush()
    expect(screen.getByTestId('comments')).toHaveTextContent('event|e1|true|1')
    view2.unmount()

    // snapshot user + remote public comments failure
    mocks.getEvent.mockResolvedValueOnce(remotePublic)
    mocks.listObjectComments.mockRejectedValueOnce(new Error('comments'))
    const view3 = renderPage({
      signedIn: true,
      event: null,
      shared: null,
      comments: [],
      offline: false,
      fromServer: false,
    })
    await flush()
    expect(screen.getByTestId('comments')).toHaveTextContent('event|e1|true|0')
    view3.unmount()

    // snapshot user + remote missing, public fallback rejects
    mocks.getEvent.mockResolvedValueOnce(null)
    mocks.getPublicEvent.mockRejectedValueOnce(new Error('public'))
    const view4 = renderPage({
      signedIn: true,
      event: makeEvent({ title: 'Loader fallback' }),
      shared: null,
      comments: [],
      offline: false,
      fromServer: false,
    })
    await flush()
    expect(screen.getByDisplayValue('Loader fallback')).toBeInTheDocument()
    view4.unmount()

    // snapshot null -> session rejection -> shared fallback comments failure
    mocks.getShellState.mockReturnValue(undefined)
    mocks.getCurrentSession.mockRejectedValueOnce(new Error('session'))
    mocks.getPublicEvent.mockResolvedValueOnce(makeShared())
    mocks.listObjectComments.mockRejectedValueOnce(new Error('comments'))
    const view5 = renderPage({
      signedIn: false,
      event: null,
      shared: null,
      comments: [],
      offline: false,
      fromServer: false,
    })
    await flush()
    expect(screen.getByRole('heading', { name: 'Shared event' })).toBeInTheDocument()
    view5.unmount()

    // snapshot null -> session success -> shared fallback comments success
    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    mocks.getPublicEvent.mockResolvedValueOnce(makeShared({ id: 's2' }))
    mocks.listObjectComments.mockResolvedValueOnce([{ id: 'c3' }])
    const view6 = renderPage({
      signedIn: true,
      event: null,
      shared: null,
      comments: [],
      offline: false,
      fromServer: false,
    })
    await flush()
    expect(screen.getByTestId('comments')).toHaveTextContent('event|s2|true|1')
    view6.unmount()

    // session success, event throws, public missing -> offline true
    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    mocks.getEvent.mockRejectedValueOnce(new Error('event'))
    mocks.getPublicEvent.mockResolvedValueOnce(null)
    const view7 = renderPage({
      signedIn: true,
      event: null,
      shared: null,
      comments: [],
      offline: false,
      fromServer: false,
    })
    await flush()
    expect(screen.getByTestId('unavailable')).toBeInTheDocument()
    view7.unmount()

    // session success, event throws, loader event exists -> no offline
    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    mocks.getEvent.mockRejectedValueOnce(new Error('event'))
    mocks.getPublicEvent.mockResolvedValueOnce(null)
    const view8 = renderPage({
      signedIn: true,
      event: makeEvent({ title: 'Local loader event' }),
      shared: null,
      comments: [],
      offline: false,
      fromServer: false,
    })
    await flush()
    expect(screen.getByDisplayValue('Local loader event')).toBeInTheDocument()
    view8.unmount()
  })

  it('cancels browser load at each async boundary', async () => {
    mocks.snapshot = { user: { id: 'u1' } }
    mocks.getShellState.mockReturnValue(mocks.snapshot)

    const remotePending = deferred<any>()
    mocks.getEvent.mockReturnValueOnce(remotePending.promise)
    const v1 = renderPage({
      signedIn: true,
      event: null,
      shared: null,
      comments: [],
      offline: false,
      fromServer: false,
    })
    await flush()
    v1.unmount()
    await act(async () => {
      remotePending.resolve(makeEvent())
      await remotePending.promise
    })

    const sharedPending = deferred<any>()
    mocks.getEvent.mockResolvedValueOnce(null)
    mocks.getPublicEvent.mockReturnValueOnce(sharedPending.promise)
    const v2 = renderPage({
      signedIn: true,
      event: null,
      shared: null,
      comments: [],
      offline: false,
      fromServer: false,
    })
    await flush()
    v2.unmount()
    await act(async () => {
      sharedPending.resolve(makeShared())
      await sharedPending.promise
    })

    const commentPending = deferred<any>()
    mocks.getEvent.mockResolvedValueOnce(makeEvent({ isPublic: true }))
    mocks.listObjectComments.mockReturnValueOnce(commentPending.promise)
    const v3 = renderPage({
      signedIn: true,
      event: null,
      shared: null,
      comments: [],
      offline: false,
      fromServer: false,
    })
    await flush()
    v3.unmount()
    await act(async () => {
      commentPending.resolve([{ id: 'c1' }])
      await commentPending.promise
    })

    const sharedCommentPending = deferred<any>()
    mocks.getEvent.mockResolvedValueOnce(null)
    mocks.getPublicEvent.mockResolvedValueOnce(makeShared())
    mocks.listObjectComments.mockReturnValueOnce(sharedCommentPending.promise)
    const v4 = renderPage({
      signedIn: true,
      event: null,
      shared: null,
      comments: [],
      offline: false,
      fromServer: false,
    })
    await flush()
    v4.unmount()
    await act(async () => {
      sharedCommentPending.resolve([{ id: 'c1' }])
      await sharedCommentPending.promise
    })
  })

  it('applies local pending event fields and keeps local values over remote refresh', async () => {
    const local = makeLocal({
      title: 'Local pending',
      description: 'Local desc',
      startTime: '2026-02-01T09:30:00.000Z',
      endTime: '2026-02-01T10:30:00.000Z',
      location: null,
      meetingUrl: 'https://meet.example.com/local',
      isAllDay: true,
      isPublic: true,
      reminderEnabled: false,
      shareChanged: true,
    })
    mocks.snapshot = { user: { id: 'u1' } }
    mocks.getShellState.mockReturnValue(mocks.snapshot)
    const remotePending = deferred<any>()
    mocks.getEvent.mockReturnValueOnce(remotePending.promise)
    mocks.getLocalEvent.mockResolvedValue(local)
    const view = renderPage({
      signedIn: true,
      event: makeEvent({ title: 'Loader' }),
      shared: null,
      comments: [],
      offline: false,
      fromServer: false,
    })
    await flush()
    expect(screen.getByDisplayValue('Local pending')).toBeInTheDocument()
    expect(screen.getByLabelText('Event description')).toHaveValue('Local desc')
    expect(screen.getByLabelText('All day')).toBeChecked()
    expect(screen.getByPlaceholderText('Where is it?')).toHaveValue('')
    expect(screen.getByPlaceholderText('Video call or meeting link')).toHaveValue(
      'https://meet.example.com/local',
    )
    expect(screen.getByRole('button', { name: 'Remind me before it starts' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    await act(async () => {
      remotePending.resolve(makeEvent({ title: 'Remote title', isPublic: false }))
      await remotePending.promise
    })
    await flush()
    expect(screen.getByDisplayValue('Local pending')).toBeInTheDocument()
    view.unmount()
  })

  it('handles sync events and removes listeners', async () => {
    const view = renderOwner()
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent('kylrix-local-synced', { detail: { kind: 'idea', id: 'e1' } }),
      )
      window.dispatchEvent(
        new CustomEvent('kylrix-local-synced', { detail: { kind: 'event', id: 'other' } }),
      )
    })
    expect(mocks.invalidate).not.toHaveBeenCalled()
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent('kylrix-local-synced', { detail: { kind: 'event', id: 'e1' } }),
      )
    })
    expect(mocks.invalidate).toHaveBeenCalledTimes(1)
    view.unmount()
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent('kylrix-local-synced', { detail: { kind: 'event', id: 'e1' } }),
      )
    })
    expect(mocks.invalidate).toHaveBeenCalledTimes(1)
  })
})

describe('event owner editing and sharing', () => {
  it('saves edits, handles guards and busy states, and clears saved on changes', async () => {
    const event = makeEvent()
    const view = renderOwner()
    await flush()
    const titleInput = screen.getByPlaceholderText('Event title')
    const descriptionInput = screen.getByLabelText('Event description')
    const startInput = document.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]')[0]
    const endInput = document.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]')[1]
    const locationInput = screen.getByPlaceholderText('Where is it?')
    const meetingInput = screen.getByPlaceholderText('Video call or meeting link')
    const allDay = screen.getByLabelText('All day')
    expect(titleInput).toHaveValue('Event title')
    expect(descriptionInput).toHaveValue('Event description')
    expect(startInput.value).toBe(localInput(event.startTime))
    expect(endInput.value).toBe(localInput(event.endTime))
    expect(locationInput).toHaveValue('Room A')
    expect(meetingInput).toHaveValue('https://meet.example.com/abc')
    expect(allDay).not.toBeChecked()
    expect(screen.queryByText('Saved')).not.toBeInTheDocument()
    const saveButton = screen.getByRole('button', { name: 'Save' })

    fireEvent.change(titleInput, { target: { value: '   ' } })
    expect(saveButton).toBeDisabled()
    invokeOnClick(saveButton)
    expect(mocks.saveLocalEvent).not.toHaveBeenCalled()

    fireEvent.change(titleInput, { target: { value: 'Edited title' } })
    fireEvent.change(startInput, { target: { value: '' } })
    expect(saveButton).toBeDisabled()
    invokeOnClick(saveButton)
    expect(mocks.saveLocalEvent).not.toHaveBeenCalled()

    fireEvent.change(startInput, { target: { value: '2026-03-01T09:00' } })
    fireEvent.change(endInput, { target: { value: '' } })
    fireEvent.change(descriptionInput, { target: { value: 'Updated description' } })
    fireEvent.change(locationInput, { target: { value: '   ' } })
    fireEvent.change(meetingInput, { target: { value: '   ' } })
    fireEvent.click(allDay)
    const pendingSave = deferred<void>()
    mocks.saveLocalEvent.mockReturnValueOnce(pendingSave.promise)
    fireEvent.click(saveButton)
    await flush()
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    invokeOnClick(screen.getByRole('button', { name: 'Saving…' }))
    expect(mocks.saveLocalEvent).toHaveBeenCalledTimes(1)
    await act(async () => {
      pendingSave.resolve()
      await pendingSave.promise
    })
    await flush()
    expect(mocks.buildPendingEventUpdate).toHaveBeenCalledWith(
      event,
      {
        title: 'Edited title',
        description: 'Updated description',
        startTime: new Date('2026-03-01T09:00').toISOString(),
        endTime: new Date('2026-03-01T09:00').toISOString(),
        location: null,
        meetingUrl: null,
        isAllDay: true,
      },
      false,
    )
    expect(mocks.enqueuePending).toHaveBeenCalledWith('event', 'e1', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    expect(screen.getByText('Saved')).toBeInTheDocument()
    fireEvent.change(titleInput, { target: { value: 'Edited again' } })
    expect(screen.queryByText('Saved')).not.toBeInTheDocument()
    view.unmount()

    const view2 = renderOwner()
    await flush()
    fireEvent.change(screen.getByPlaceholderText('Event title'), { target: { value: 'Second' } })
    fireEvent.change(document.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]')[1], {
      target: { value: '2026-03-01T10:00' },
    })
    fireEvent.change(screen.getByPlaceholderText('Where is it?'), { target: { value: ' Room Z ' } })
    fireEvent.change(screen.getByPlaceholderText('Video call or meeting link'), {
      target: { value: ' https://meet.example.com/z ' },
    })
    fireEvent.change(screen.getByLabelText('Event description'), { target: { value: 'D2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await flush()
    expect(mocks.buildPendingEventUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'e1' }),
      {
        title: 'Second',
        description: 'D2',
        startTime: new Date(localInput('2026-01-01T10:00:00.000Z')).toISOString(),
        endTime: new Date('2026-03-01T10:00').toISOString(),
        location: ' Room Z ',
        meetingUrl: 'https://meet.example.com/z',
        isAllDay: false,
      },
      false,
    )
    view2.unmount()
  })

  it('toggles reminders with busy guard and updates aria state', async () => {
    const view = renderOwner({ reminderEnabled: true })
    await flush()
    const reminder = screen.getByRole('button', { name: 'Turn off the start reminder' })
    expect(reminder).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(reminder)
    await flush()
    expect(mocks.buildPendingEventUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'e1' }),
      { reminderEnabled: false },
      false,
    )
    expect(
      screen.getByRole('button', { name: 'Remind me before it starts' }),
    ).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(screen.getByRole('button', { name: 'Remind me before it starts' }))
    await flush()
    expect(
      screen.getByRole('button', { name: 'Turn off the start reminder' }),
    ).toHaveAttribute('aria-pressed', 'true')

    const pendingSave = deferred<void>()
    mocks.saveLocalEvent.mockReturnValueOnce(pendingSave.promise)
    fireEvent.change(screen.getByPlaceholderText('Event title'), { target: { value: 'Busy check' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await flush()
    const callsBefore = mocks.buildPendingEventUpdate.mock.calls.length
    invokeOnClick(screen.getByRole('button', { name: 'Turn off the start reminder' }))
    expect(mocks.buildPendingEventUpdate.mock.calls.length).toBe(callsBefore)
    await act(async () => {
      pendingSave.resolve()
      await pendingSave.promise
    })
    await flush()
    view.unmount()
  })

  it('opens share panel, handles public toggles, and renders public banner and comments', async () => {
    const view = renderOwner({ title: '', workspaceId: null, isPublic: false })
    await flush()
    expect(mocks.flowMenuProps.at(-1)).toMatchObject({ kind: 'event', id: 'e1', workspaceId: null })
    expect(mocks.overflowProps.at(-1)).toMatchObject({
      kind: 'event',
      id: 'e1',
      title: 'Untitled',
      workspaceId: null,
      disabled: false,
    })
    fireEvent.click(screen.getByRole('button', { name: 'Share publicly' }))
    expect(mocks.openShare).toHaveBeenCalledTimes(1)
    const shareConfig = mocks.openShare.mock.calls[0][0]
    expect(shareConfig).toMatchObject({
      resourceType: 'event',
      resourceId: 'e1',
      title: 'Untitled',
      isPublic: false,
      accentColor: '#22C55E',
      description: 'Share this event with a public link. Stop sharing anytime from this panel.',
    })

    await expect(shareConfig.getShareUrl()).resolves.toBe(`${window.location.origin}/events/e1`)
    const createdCall = mocks.buildPendingEventUpdate.mock.calls.at(-1)!
    expect(createdCall[1]).toEqual({ isPublic: true })
    expect(createdCall[2]).toBe(true)
    expect(mocks.saveLocalEvent).toHaveBeenCalled()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('event', 'e1', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    await flush()
    expect(screen.getByText('Anyone with this link can view the event.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open public link' })).toHaveAttribute(
      'href',
      '/events/$id',
    )
    expect(screen.getByTestId('comments')).toHaveTextContent('event|e1|true|0')
    expect(screen.getByRole('button', { name: 'Manage sharing' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    // when already public, getShareUrl returns the shared url directly
    fireEvent.click(screen.getByRole('button', { name: 'Manage sharing' }))
    const publicConfig = mocks.openShare.mock.calls.at(-1)![0]
    expect(publicConfig.isPublic).toBe(true)
    mocks.buildPendingEventUpdate.mockClear()
    await expect(publicConfig.getShareUrl()).resolves.toBe(`${window.location.origin}/events/e1`)
    expect(mocks.buildPendingEventUpdate).not.toHaveBeenCalled()

    // enableShare / disableShare
    await expect(publicConfig.enableShare()).resolves.toBe(`${window.location.origin}/events/e1`)
    await flush()
    mocks.buildPendingEventUpdate.mockClear()
    await publicConfig.disableShare()
    await flush()
    expect(mocks.buildPendingEventUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'e1' }),
      { isPublic: false },
      true,
    )
    expect(screen.queryByText('Anyone with this link can view the event.')).not.toBeInTheDocument()
    view.unmount()
  })

  it('deletes local and synced events and navigates back', async () => {
    const event = makeEvent()
    const view = renderOwner()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Delete event' }))
    await flush()
    expect(mocks.buildPendingEventDelete).toHaveBeenCalledWith(event)
    expect(mocks.saveLocalEvent).toHaveBeenCalled()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('event', 'e1', 'delete')
    expect(mocks.nudgeSync).toHaveBeenCalledWith()
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/events' })
    view.unmount()

    mocks.buildPendingEventDelete.mockClear()
    mocks.enqueuePending.mockClear()
    mocks.nudgeSync.mockClear()
    mocks.navigate.mockClear()
    mocks.deleteLocalEvent.mockClear()
    mocks.cancelPending.mockClear()
    mocks.getLocalEvent.mockResolvedValueOnce(
      makeLocal({ pendingAction: 'create', title: 'New event' }),
    )
    const view2 = renderOwner()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Delete event' }))
    await flush()
    expect(mocks.deleteLocalEvent).toHaveBeenCalledWith('e1')
    expect(mocks.cancelPending).toHaveBeenCalledWith('event', 'e1')
    expect(mocks.buildPendingEventDelete).not.toHaveBeenCalled()
    expect(mocks.enqueuePending).not.toHaveBeenCalled()
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/events' })
    view2.unmount()
  })

  it('renders overflow fallback title and workspace while local pending values update', async () => {
    const view = renderOwner({ title: '', workspaceId: undefined })
    await flush()
    expect(mocks.overflowProps.at(-1)).toMatchObject({
      title: 'Untitled',
      workspaceId: null,
    })
    fireEvent.change(screen.getByPlaceholderText('Event title'), { target: { value: 'New title' } })
    expect(mocks.overflowProps.at(-1)).toMatchObject({ title: 'New title' })
    view.unmount()
  })
})
