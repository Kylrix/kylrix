// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loaderData: null as any,
  paramsId: 'i1',
  shellUser: { id: 'u1' },
  snapshot: undefined as any,
  cacheSync: null as any,
  cacheEntry: { items: [] as any[] } as any,
  localIdea: null as any,
  remoteIdea: null as any,
  sharedIdea: null as any,
  comments: [] as any[],
  pageHead: vi.fn((options: any) => options),
  ogImageUrl: vi.fn((options: any) => `og:${options.kind}:${options.id}:${options.version ?? 'none'}`),
  plainExcerpt: vi.fn((text: string | undefined, fallback: string) => (text ? `excerpt:${text}` : fallback)),
  getShellState: vi.fn(),
  getCurrentSession: vi.fn(),
  getIdea: vi.fn(),
  getPublicIdea: vi.fn(),
  listNoteComments: vi.fn(),
  readCacheSync: vi.fn(),
  readCache: vi.fn(),
  getLocalIdea: vi.fn(),
  saveLocalIdea: vi.fn(),
  deleteLocalIdea: vi.fn(),
  buildPendingIdeaUpdate: vi.fn((idea: any, patch: any) => ({
    ...idea,
    ...patch,
    updatedAt: '2026-01-02T00:00:00.000Z',
    localOnly: true,
    pendingAction: 'update',
  })),
  buildPendingIdeaDelete: vi.fn((idea: any) => ({
    ...idea,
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
  formatDateLabel: vi.fn((value: string | null | undefined) => (value ? `date:${value}` : 'No date')),
  formatRelativeTime: vi.fn((value: string | null | undefined) => `rel:${value ?? 'none'}`),
  sharedWorkspaceProps: [] as any[],
  commentProps: [] as any[],
  overflowProps: [] as any[],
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
  formatRelativeTime: mocks.formatRelativeTime,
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

vi.mock('../components/comments/NoteComments', () => ({
  NoteComments: (props: any) => {
    mocks.commentProps.push(props)
    return (
      <div data-testid="comments">
        {props.noteId}|{String(props.signedIn)}|{props.comments.length}
      </div>
    )
  },
}))

vi.mock('../components/auth/SignInButton', () => ({
  SignInButton: () => <button type="button">Sign in</button>,
}))

vi.mock('../components/context-menu/ObjectOverflowButton', () => ({
  ObjectOverflowButton: (props: any) => {
    mocks.overflowProps.push(props)
    return (
      <button type="button" onClick={() => void props.onDelete()} disabled={props.disabled}>
        Delete idea
      </button>
    )
  },
}))

vi.mock('../components/markdown/MarkdownContent', () => ({
  MarkdownContent: ({ content }: { content: string }) => <div data-testid="markdown">{content}</div>,
}))

vi.mock('../components/markdown/MarkdownEditor', () => ({
  MarkdownEditor: ({ value, onChange }: { value: string; onChange: (next: string) => void }) => (
    <textarea aria-label="Idea content" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}))

vi.mock('../server/comments', () => ({
  listNoteComments: mocks.listNoteComments,
}))

vi.mock('../server/public', () => ({
  getPublicIdea: mocks.getPublicIdea,
}))

vi.mock('../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))

vi.mock('../server/ideas', () => ({
  getIdea: mocks.getIdea,
}))

vi.mock('../lib/offline/store', () => ({
  readCache: mocks.readCache,
  readCacheSync: mocks.readCacheSync,
}))

vi.mock('../lib/local-first/shell-store', () => ({
  getShellState: mocks.getShellState,
}))

vi.mock('../lib/offline/idea-store', () => ({
  buildPendingIdeaDelete: mocks.buildPendingIdeaDelete,
  buildPendingIdeaUpdate: mocks.buildPendingIdeaUpdate,
  deleteLocalIdea: mocks.deleteLocalIdea,
  getLocalIdea: mocks.getLocalIdea,
  saveLocalIdea: mocks.saveLocalIdea,
}))

vi.mock('../lib/local-first/queue', () => ({
  cancelPending: mocks.cancelPending,
  enqueuePending: mocks.enqueuePending,
}))

vi.mock('../lib/local-first/sync', () => ({
  nudgeSync: mocks.nudgeSync,
}))

import { Route } from './idea.$id'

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

const makeIdea = (overrides: Record<string, any> = {}) => ({
  id: 'i1',
  title: 'Idea title',
  content: 'Idea content',
  summary: null,
  tags: ['tag1'],
  isPinned: false,
  isLocked: false,
  isEncrypted: false,
  isPublic: false,
  workspaceId: 'w1',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T01:00:00.000Z',
  ...overrides,
})

const makeShared = (overrides: Record<string, any> = {}) => ({
  id: 'i1',
  title: 'Shared title',
  content: 'Shared content',
  tags: ['shared'],
  updatedAt: '2026-01-03T00:00:00.000Z',
  ...overrides,
})

const makeLocal = (overrides: Record<string, any> = {}) => ({
  ...makeIdea(),
  localOnly: true,
  pendingAction: 'update',
  ...overrides,
})

const renderPage = (loaderData: any, paramsId = 'i1') => {
  mocks.loaderData = loaderData
  mocks.paramsId = paramsId
  ;(Route as any).useLoaderData = () => mocks.loaderData
  ;(Route as any).useParams = () => ({ id: mocks.paramsId })
  return render(<RouteComponent />)
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.loaderData = null
  mocks.paramsId = 'i1'
  mocks.shellUser = { id: 'u1' }
  mocks.snapshot = undefined
  mocks.cacheSync = null
  mocks.cacheEntry = { items: [] }
  mocks.localIdea = null
  mocks.remoteIdea = null
  mocks.sharedIdea = null
  mocks.comments = []
  mocks.sharedWorkspaceProps.length = 0
  mocks.commentProps.length = 0
  mocks.overflowProps.length = 0
  mocks.getShellState.mockReturnValue(undefined)
  mocks.getCurrentSession.mockReset().mockResolvedValue(null)
  mocks.getIdea.mockReset().mockResolvedValue(null)
  mocks.getPublicIdea.mockReset().mockResolvedValue(null)
  mocks.listNoteComments.mockReset().mockResolvedValue([])
  mocks.readCacheSync.mockReset().mockReturnValue(null)
  mocks.readCache.mockReset().mockResolvedValue([])
  mocks.getLocalIdea.mockReset().mockResolvedValue(null)
  mocks.saveLocalIdea.mockReset().mockResolvedValue(undefined)
  mocks.deleteLocalIdea.mockReset().mockResolvedValue(undefined)
  mocks.enqueuePending.mockReset().mockResolvedValue(undefined)
  mocks.cancelPending.mockReset().mockResolvedValue(undefined)
  mocks.nudgeSync.mockReset()
  mocks.openShare.mockReset()
  mocks.navigate.mockReset().mockResolvedValue(undefined)
  mocks.invalidate.mockReset().mockResolvedValue(undefined)
  mocks.ogImageUrl.mockClear()
  mocks.pageHead.mockClear()
  mocks.plainExcerpt.mockClear()
  mocks.formatDateLabel.mockClear()
  mocks.formatRelativeTime.mockClear()
})

describe('idea detail route loader and head', () => {
  it('handles browser loader cache states', async () => {
    const cached = makeIdea()
    mocks.snapshot = { user: { id: 'u1' } }
    mocks.getShellState.mockReturnValue(mocks.snapshot)
    mocks.readCacheSync.mockReturnValue({ items: [cached] })
    await expect((Route as any).loader({ params: { id: 'i1' } } as any)).resolves.toEqual({
      signedIn: true,
      idea: cached,
      shared: null,
      comments: [],
      offline: false,
      fromServer: false,
    })
    expect(mocks.readCacheSync).toHaveBeenCalledWith('ideas')

    mocks.readCacheSync.mockReturnValue({ items: [makeIdea({ id: 'other' })] })
    await expect((Route as any).loader({ params: { id: 'i1' } } as any)).resolves.toEqual(
      expect.objectContaining({ signedIn: true, idea: null }),
    )

    mocks.readCacheSync.mockReturnValue(undefined)
    await expect((Route as any).loader({ params: { id: 'i1' } } as any)).resolves.toEqual(
      expect.objectContaining({ signedIn: true, idea: null }),
    )

    mocks.getShellState.mockReturnValue({ user: null })
    await expect((Route as any).loader({ params: { id: 'i1' } } as any)).resolves.toEqual(
      expect.objectContaining({ signedIn: false, idea: null }),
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

    // session throws, public idea with failed comments
    mocks.getCurrentSession.mockRejectedValueOnce(new Error('session'))
    mocks.getPublicIdea.mockResolvedValueOnce(makeShared())
    mocks.listNoteComments.mockRejectedValueOnce(new Error('comments'))
    await expect(withSsr(() => (Route as any).loader({ params: { id: 'i1' } } as any))).resolves.toEqual({
      signedIn: false,
      idea: null,
      shared: makeShared(),
      comments: [],
      offline: false,
      fromServer: true,
    })

    // signed-in public idea with comments
    const publicIdea = makeIdea({ isPublic: true })
    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    mocks.getIdea.mockResolvedValueOnce(publicIdea)
    mocks.listNoteComments.mockResolvedValueOnce([{ id: 'c1' }])
    await expect(withSsr(() => (Route as any).loader({ params: { id: 'i1' } } as any))).resolves.toEqual({
      signedIn: true,
      idea: publicIdea,
      shared: null,
      comments: [{ id: 'c1' }],
      offline: false,
      fromServer: true,
    })
    expect(mocks.listNoteComments).toHaveBeenCalledWith({ data: { noteId: 'i1' } })

    // signed-in public idea with failed comments falls back to empty
    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    mocks.getIdea.mockResolvedValueOnce(publicIdea)
    mocks.listNoteComments.mockRejectedValueOnce(new Error('comments'))
    await expect(withSsr(() => (Route as any).loader({ params: { id: 'i1' } } as any))).resolves.toEqual({
      signedIn: true,
      idea: publicIdea,
      shared: null,
      comments: [],
      offline: false,
      fromServer: true,
    })

    // signed-in private idea skips comments
    const privateIdea = makeIdea({ isPublic: false })
    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    mocks.getIdea.mockResolvedValueOnce(privateIdea)
    mocks.listNoteComments.mockClear()
    await expect(withSsr(() => (Route as any).loader({ params: { id: 'i1' } } as any))).resolves.toEqual({
      signedIn: true,
      idea: privateIdea,
      shared: null,
      comments: [],
      offline: false,
      fromServer: true,
    })
    expect(mocks.listNoteComments).not.toHaveBeenCalled()

    // idea throws, public fallback succeeds with comments failure
    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    mocks.getIdea.mockRejectedValueOnce(new Error('idea'))
    mocks.getPublicIdea.mockResolvedValueOnce(makeShared())
    mocks.listNoteComments.mockRejectedValueOnce(new Error('comments'))
    await expect(withSsr(() => (Route as any).loader({ params: { id: 'i1' } } as any))).resolves.toEqual({
      signedIn: true,
      idea: null,
      shared: makeShared(),
      comments: [],
      offline: false,
      fromServer: true,
    })

    // idea throws and no public fallback -> offline true
    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    mocks.getIdea.mockRejectedValueOnce(new Error('idea'))
    mocks.getPublicIdea.mockRejectedValueOnce(new Error('public'))
    await expect(withSsr(() => (Route as any).loader({ params: { id: 'i1' } } as any))).resolves.toEqual({
      signedIn: true,
      idea: null,
      shared: null,
      comments: [],
      offline: true,
      fromServer: true,
    })

    // idea returns null, public fallback null -> offline false
    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    mocks.getIdea.mockResolvedValueOnce(null)
    mocks.getPublicIdea.mockResolvedValueOnce(null)
    await expect(withSsr(() => (Route as any).loader({ params: { id: 'i1' } } as any))).resolves.toEqual({
      signedIn: true,
      idea: null,
      shared: null,
      comments: [],
      offline: false,
      fromServer: true,
    })
  })

  it('builds head metadata for all fallback branches', () => {
    (Route as any).head({ loaderData: undefined, params: { id: 'p1' } } as any)
    expect(mocks.pageHead).toHaveBeenLastCalledWith({
      title: 'Shared idea · Kylrix',
      description: 'Read this shared idea on Kylrix.',
      path: '/idea/p1',
      image: undefined,
      imageAlt: 'Shared idea',
      type: 'article',
      noindex: false,
    })

    const shared = makeShared({ title: '', content: '', updatedAt: undefined })
    ;(Route as any).head({
      loaderData: { shared, idea: null },
      params: { id: 'p1' },
    } as any)
    expect(mocks.pageHead).toHaveBeenLastCalledWith({
      title: 'Shared idea · Kylrix',
      description: 'Read this shared idea on Kylrix.',
      path: '/idea/p1',
      image: 'og:idea:i1:none',
      imageAlt: 'Shared idea',
      type: 'article',
      noindex: false,
    })

    const idea = makeIdea({ id: 'i2', title: 'Private', content: 'Body', isPublic: false, updatedAt: 'u2' })
    ;(Route as any).head({
      loaderData: { shared: null, idea },
      params: { id: 'p1' },
    } as any)
    expect(mocks.pageHead).toHaveBeenLastCalledWith({
      title: 'Private · Kylrix',
      description: 'excerpt:Body',
      path: '/idea/p1',
      image: undefined,
      imageAlt: 'Private',
      type: 'article',
      noindex: true,
    })

    const publicIdea = makeIdea({ id: 'i3', title: '', content: '', isPublic: true, updatedAt: 'u3' })
    ;(Route as any).head({
      loaderData: { shared: null, idea: publicIdea },
      params: { id: 'p1' },
    } as any)
    expect(mocks.pageHead).toHaveBeenLastCalledWith(
      expect.objectContaining({
        title: 'Shared idea · Kylrix',
        description: 'Read this shared idea on Kylrix.',
        image: 'og:idea:i3:u3',
        imageAlt: 'Shared idea',
        noindex: false,
      }),
    )

    // shared title/content precedence and shared image id
    ;(Route as any).head({
      loaderData: {
        shared: makeShared({ id: 's1', title: 'Shared', content: 'Shared body' }),
        idea: makeIdea({ id: 'i4', title: 'Idea', content: 'Idea body', isPublic: true }),
      },
      params: { id: 'p1' },
    } as any)
    expect(mocks.pageHead).toHaveBeenLastCalledWith(
      expect.objectContaining({
        title: 'Shared · Kylrix',
        description: 'excerpt:Shared body',
        image: 'og:idea:s1:2026-01-03T00:00:00.000Z',
        imageAlt: 'Shared',
      }),
    )

    // shared falls back to idea title/content/updated when its fields are missing
    ;(Route as any).head({
      loaderData: {
        shared: makeShared({ id: 's2', title: '', content: undefined, updatedAt: undefined }),
        idea: makeIdea({ id: 'i5', title: 'Idea fallback', content: 'Idea fallback body', isPublic: true, updatedAt: 'u5' }),
      },
      params: { id: 'p1' },
    } as any)
    expect(mocks.pageHead).toHaveBeenLastCalledWith(
      expect.objectContaining({
        title: 'Idea fallback · Kylrix',
        description: 'excerpt:Idea fallback body',
        image: 'og:idea:s2:u5',
        imageAlt: 'Idea fallback',
      }),
    )

    // shared id missing falls back to param id
    ;(Route as any).head({
      loaderData: {
        shared: makeShared({ id: undefined, updatedAt: 'u6' }),
        idea: null,
      },
      params: { id: 'p1' },
    } as any)
    expect(mocks.pageHead).toHaveBeenLastCalledWith(
      expect.objectContaining({ image: 'og:idea:p1:u6' }),
    )
  })
})

describe('idea detail page rendering and interactions', () => {
  it('shows a loading shell then unavailable state for non-public idea', async () => {
    const pendingSession = deferred<any>()
    mocks.getCurrentSession.mockReturnValueOnce(pendingSession.promise)
    const view = renderPage({
      signedIn: true,
      idea: null,
      shared: null,
      comments: [],
      offline: false,
      fromServer: false,
    })
    expect(screen.getByTestId('shell')).toHaveAttribute('data-signed-in', 'true')
    expect(screen.queryByTestId('unavailable')).not.toBeInTheDocument()

    await act(async () => {
      pendingSession.resolve(null)
      await pendingSession.promise
    })
    await flush()
    await waitFor(() => expect(screen.getByTestId('unavailable')).toBeInTheDocument())
    expect(screen.getByText('This idea is not available')).toBeInTheDocument()
    expect(screen.getByText('Sign in to open this idea, or ask the owner for a public link.')).toBeInTheDocument()
    view.unmount()
  })

  it('renders shared read-only idea with content, tags, comments, and empty fallbacks', async () => {
    const shared = makeShared()
    const view = renderPage({
      signedIn: true,
      idea: null,
      shared,
      comments: [{ id: 'c1' }],
      offline: false,
      fromServer: true,
    })
    expect(screen.getByText('Shared idea')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Shared title' })).toBeInTheDocument()
    expect(screen.getByTestId('markdown')).toHaveTextContent('Shared content')
    expect(screen.getByText('shared')).toBeInTheDocument()
    expect(screen.getByTestId('comments')).toHaveTextContent('i1|true|1')
    expect(screen.getByText('Public link')).toBeInTheDocument()
    const bar = mocks.sharedWorkspaceProps.at(-1)!
    expect(bar.objectType).toBe('idea')
    expect(bar.itemData).toEqual({
      id: 'i1',
      title: 'Shared title',
      content: 'Shared content',
      fields: [{ label: 'Tag', value: 'shared' }],
    })
    expect(mocks.commentProps.at(-1)).toMatchObject({
      noteId: 'i1',
      signedIn: true,
      comments: [{ id: 'c1' }],
    })
    view.unmount()

    const empty = makeShared({ content: '', tags: [] })
    const view2 = renderPage({
      signedIn: false,
      idea: null,
      shared: empty,
      comments: [],
      offline: false,
      fromServer: true,
    })
    expect(screen.getByText('This idea has no content yet.')).toBeInTheDocument()
    expect(screen.queryByTestId('markdown')).not.toBeInTheDocument()
    expect(screen.getByTestId('comments')).toHaveTextContent('i1|false|0')
    expect(screen.queryByText('shared')).not.toBeInTheDocument()
    view2.unmount()
  })

  it('renders local offline mode with saved cache, hidden variants, and unavailable state', async () => {
    const cached = makeLocal({
      title: 'Cached title',
      content: 'Cached content',
      tags: ['t1', 't2'],
      isPinned: true,
      createdAt: 'c0',
    })
    mocks.getLocalIdea.mockResolvedValueOnce(cached)
    const view = renderPage({
      signedIn: false,
      idea: null,
      shared: null,
      comments: [],
      offline: true,
      fromServer: true,
    })
    await flush()
    expect(screen.getByRole('link', { name: /Ideas/ })).toBeInTheDocument()
    expect(screen.getByDisplayValue('Cached title')).toBeInTheDocument()
    expect(screen.getByLabelText('Idea content')).toHaveValue('Cached content')
    expect(screen.getByText('t1')).toBeInTheDocument()
    expect(screen.getByText('t2')).toBeInTheDocument()
    const saveButton = screen.getByRole('button', { name: 'Save' })
    expect(saveButton).toBeDisabled()
    forceClick(saveButton)
    expect(mocks.saveLocalIdea).not.toHaveBeenCalled()

    fireEvent.change(screen.getByDisplayValue('Cached title'), { target: { value: 'New offline' } })
    fireEvent.change(screen.getByLabelText('Idea content'), { target: { value: 'New content' } })
    expect(saveButton).not.toBeDisabled()
    const pendingSave = deferred<void>()
    mocks.saveLocalIdea.mockReturnValueOnce(pendingSave.promise)
    fireEvent.click(saveButton)
    await flush()
    forceClick(screen.getByRole('button', { name: 'Saving…' }))
    await act(async () => {
      pendingSave.resolve()
      await pendingSave.promise
    })
    await flush()
    expect(mocks.buildPendingIdeaUpdate).toHaveBeenCalledWith(cached, {
      title: 'New offline',
      content: 'New content',
    })
    expect(mocks.saveLocalIdea).toHaveBeenCalled()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('idea', 'i1', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    view.unmount()

    // readCache fallback finds row, then missing row -> unavailable
    mocks.getLocalIdea.mockResolvedValueOnce(null)
    mocks.readCache.mockResolvedValueOnce([makeIdea({ id: 'other' }), makeLocal({ id: 'i1', title: 'From cache', content: 'Body' })])
    const view2 = renderPage({
      signedIn: false,
      idea: null,
      shared: null,
      comments: [],
      offline: false,
      fromServer: true,
    })
    await flush()
    expect(screen.getByDisplayValue('From cache')).toBeInTheDocument()
    view2.unmount()

    mocks.getLocalIdea.mockResolvedValueOnce(null)
    mocks.readCache.mockResolvedValueOnce([])
    const view3 = renderPage({
      signedIn: false,
      idea: null,
      shared: null,
      comments: [],
      offline: true,
      fromServer: true,
    })
    await flush()
    expect(screen.getByTestId('unavailable')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
    view3.unmount()

    // encrypted and locked variants
    for (const flags of [{ isEncrypted: true }, { isLocked: true }]) {
      mocks.getLocalIdea.mockResolvedValue(makeLocal({ ...flags, tags: [] }))
      const hiddenView = renderPage({
        signedIn: false,
        idea: null,
        shared: null,
        comments: [],
        offline: true,
        fromServer: true,
      })
      await flush()
      expect(screen.getByText('Encrypted idea')).toBeInTheDocument()
      expect(screen.queryByLabelText('Idea content')).not.toBeInTheDocument()
      hiddenView.unmount()
    }
  })

  it('cancels local and pending load effects on unmount', async () => {
    const localPending = deferred<any>()
    mocks.getLocalIdea.mockReturnValueOnce(localPending.promise)
    const view = renderPage({
      signedIn: false,
      idea: null,
      shared: null,
      comments: [],
      offline: true,
      fromServer: true,
    })
    await flush()
    view.unmount()
    await act(async () => {
      localPending.resolve(makeLocal())
      await localPending.promise
    })

    const pendingLocal = deferred<any>()
    mocks.getLocalIdea.mockReset().mockReturnValueOnce(pendingLocal.promise)
    const view2 = renderPage({
      signedIn: true,
      idea: makeIdea(),
      shared: null,
      comments: [],
      offline: false,
      fromServer: true,
    })
    await flush()
    view2.unmount()
    await act(async () => {
      pendingLocal.resolve(makeLocal())
      await pendingLocal.promise
    })
  })

  it('loads browser data with all snapshot, session, remote, shared, and cancellation branches', async () => {
    // snapshot user + remote private idea
    const remote = makeIdea({ title: 'Remote', content: 'Remote body' })
    mocks.snapshot = { user: { id: 'u1' } }
    mocks.getShellState.mockReturnValue(mocks.snapshot)
    mocks.getIdea.mockResolvedValueOnce(remote)
    const view = renderPage({
      signedIn: true,
      idea: null,
      shared: null,
      comments: [],
      offline: false,
      fromServer: false,
    })
    await flush()
    expect(screen.getByDisplayValue('Remote')).toBeInTheDocument()
    expect(mocks.getCurrentSession).not.toHaveBeenCalled()
    view.unmount()

    // snapshot user + remote missing, public fallback rejects
    mocks.getIdea.mockResolvedValueOnce(null)
    mocks.getPublicIdea.mockRejectedValueOnce(new Error('public'))
    const viewRejected = renderPage({
      signedIn: true,
      idea: makeIdea({ title: 'Loader fallback' }),
      shared: null,
      comments: [],
      offline: false,
      fromServer: false,
    })
    await flush()
    expect(screen.getByDisplayValue('Loader fallback')).toBeInTheDocument()
    viewRejected.unmount()

    // snapshot user + remote public idea with comments
    const remotePublic = makeIdea({ isPublic: true })
    mocks.getIdea.mockResolvedValueOnce(remotePublic)
    mocks.listNoteComments.mockResolvedValueOnce([{ id: 'c2' }])
    const view2 = renderPage({
      signedIn: true,
      idea: null,
      shared: null,
      comments: [],
      offline: false,
      fromServer: false,
    })
    await flush()
    expect(screen.getByTestId('comments')).toHaveTextContent('i1|true|1')
    view2.unmount()

    // snapshot user + remote public idea comments failure
    mocks.getIdea.mockResolvedValueOnce(remotePublic)
    mocks.listNoteComments.mockRejectedValueOnce(new Error('comments'))
    const view3 = renderPage({
      signedIn: true,
      idea: null,
      shared: null,
      comments: [],
      offline: false,
      fromServer: false,
    })
    await flush()
    expect(screen.getByTestId('comments')).toHaveTextContent('i1|true|0')
    view3.unmount()

    // snapshot without user falls back to shared idea
    mocks.getShellState.mockReturnValue({ user: null })
    mocks.getPublicIdea.mockResolvedValueOnce(makeShared())
    mocks.listNoteComments.mockResolvedValueOnce([{ id: 'c3' }])
    const view4 = renderPage({
      signedIn: false,
      idea: null,
      shared: null,
      comments: [],
      offline: false,
      fromServer: false,
    })
    await flush()
    expect(screen.getByRole('heading', { name: 'Shared title' })).toBeInTheDocument()
    expect(screen.getByTestId('comments')).toHaveTextContent('i1|false|1')
    view4.unmount()

    // snapshot null -> current session rejection -> shared fallback with comment failure
    mocks.getShellState.mockReturnValue(undefined)
    mocks.getCurrentSession.mockRejectedValueOnce(new Error('session'))
    mocks.getPublicIdea.mockResolvedValueOnce(makeShared({ id: 's2' }))
    mocks.listNoteComments.mockRejectedValueOnce(new Error('comments'))
    const view5 = renderPage({
      signedIn: false,
      idea: null,
      shared: null,
      comments: [],
      offline: false,
      fromServer: false,
    })
    await flush()
    expect(screen.getByRole('heading', { name: 'Shared title' })).toBeInTheDocument()
    view5.unmount()

    // snapshot null -> session success, idea fails, shared null -> offline true
    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    mocks.getIdea.mockRejectedValueOnce(new Error('idea'))
    mocks.getPublicIdea.mockResolvedValueOnce(null)
    const view6 = renderPage({
      signedIn: true,
      idea: null,
      shared: null,
      comments: [],
      offline: false,
      fromServer: false,
    })
    await flush()
    expect(screen.getByTestId('unavailable')).toBeInTheDocument()
    view6.unmount()

    // snapshot null -> session success, idea throws but loader has local idea
    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    mocks.getIdea.mockRejectedValueOnce(new Error('idea'))
    mocks.getPublicIdea.mockResolvedValueOnce(null)
    const localLoaderIdea = makeIdea({ title: 'Local loader' })
    const view7 = renderPage({
      signedIn: true,
      idea: localLoaderIdea,
      shared: null,
      comments: [],
      offline: false,
      fromServer: false,
    })
    await flush()
    expect(screen.getByDisplayValue('Local loader')).toBeInTheDocument()
    view7.unmount()
  })

  it('handles loader effect cancellation at each async boundary', async () => {
    // cancel after remote getIdea resolves
    const remotePending = deferred<any>()
    mocks.snapshot = { user: { id: 'u1' } }
    mocks.getShellState.mockReturnValue(mocks.snapshot)
    mocks.getIdea.mockReturnValueOnce(remotePending.promise)
    const v1 = renderPage({
      signedIn: true,
      idea: null,
      shared: null,
      comments: [],
      offline: false,
      fromServer: false,
    })
    await flush()
    v1.unmount()
    await act(async () => {
      remotePending.resolve(makeIdea())
      await remotePending.promise
    })

    // cancel after public fallback resolves
    const sharedPending = deferred<any>()
    mocks.getIdea.mockResolvedValueOnce(null)
    mocks.getPublicIdea.mockReturnValueOnce(sharedPending.promise)
    const v2 = renderPage({
      signedIn: true,
      idea: null,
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

    // cancel while comments load for remote public idea
    const commentPending = deferred<any>()
    mocks.getIdea.mockResolvedValueOnce(makeIdea({ isPublic: true }))
    mocks.listNoteComments.mockReturnValueOnce(commentPending.promise)
    const v3 = renderPage({
      signedIn: true,
      idea: null,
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

    // cancel while comments load for shared idea
    const sharedCommentPending = deferred<any>()
    mocks.getIdea.mockResolvedValueOnce(null)
    mocks.getPublicIdea.mockResolvedValueOnce(makeShared())
    mocks.listNoteComments.mockReturnValueOnce(sharedCommentPending.promise)
    const v4 = renderPage({
      signedIn: true,
      idea: null,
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

  it('renders unavailable state when signed-in data has no idea', () => {
    const view = renderPage({
      signedIn: true,
      idea: null,
      shared: null,
      comments: [],
      offline: false,
      fromServer: true,
    })
    expect(screen.getByTestId('unavailable')).toBeInTheDocument()
    expect(screen.getByText('This idea is not public')).toBeInTheDocument()
    expect(
      screen.getByText('The link may be expired, or the owner turned sharing off.'),
    ).toBeInTheDocument()
    view.unmount()
  })

  it('syncs browser load from server snapshot flag without effects', async () => {
    mocks.snapshot = { user: { id: 'u1' } }
    mocks.getShellState.mockReturnValue(mocks.snapshot)
    const view = renderPage({
      signedIn: true,
      idea: makeIdea(),
      shared: null,
      comments: [],
      offline: false,
      fromServer: true,
    })
    expect(mocks.getIdea).not.toHaveBeenCalled()
    view.unmount()
  })
})

const forceClick = (element: HTMLElement) => {
  const key = Object.keys(element).find((item) => item.startsWith('__reactProps$'))
  const props = key ? (element as any)[key] : null
  if (!props?.onClick) throw new Error('missing onClick')
  act(() => {
    props.onClick({ preventDefault() {} })
  })
}

const renderOwner = (
  ideaOverrides: Record<string, any> = {},
  loaderOverrides: Record<string, any> = {},
) =>
  renderPage({
    signedIn: true,
    idea: makeIdea(ideaOverrides),
    shared: null,
    comments: [],
    offline: false,
    fromServer: true,
    ...loaderOverrides,
  })

describe('idea owner editing, pinning, tags, sharing, and removal', () => {
  it('saves edits and guards concurrent actions while busy', async () => {
    const idea = makeIdea({ createdAt: 'c1', tags: ['one'] })
    const view = renderOwner(idea)
    expect(screen.getByText(/Updated rel:2026-01-01T01:00:00.000Z/)).toBeInTheDocument()
    expect(screen.getByText(/Created date:c1/)).toBeInTheDocument()
    const saveButton = screen.getByRole('button', { name: 'Save' })
    expect(saveButton).toBeDisabled()

    // not dirty guard
    forceClick(saveButton)
    expect(mocks.saveLocalIdea).not.toHaveBeenCalled()

    fireEvent.change(screen.getByDisplayValue('Idea title'), { target: { value: 'Edited' } })
    const pendingSave = deferred<void>()
    mocks.saveLocalIdea.mockReturnValueOnce(pendingSave.promise)
    fireEvent.click(saveButton)
    await flush()
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()

    // busy guards via forced clicks/callbacks
    forceClick(screen.getByRole('button', { name: 'Saving…' }))
    forceClick(screen.getByRole('button', { name: /Pin idea/ }))
    fireEvent.change(screen.getByPlaceholderText('Add tag'), { target: { value: 'busy-tag' } })
    fireEvent.blur(screen.getByPlaceholderText('Add tag'))
    mocks.overflowProps.at(-1)!.onDelete()
    expect(mocks.saveLocalIdea).toHaveBeenCalledTimes(1)
    expect(mocks.navigate).not.toHaveBeenCalled()

    await act(async () => {
      pendingSave.resolve()
      await pendingSave.promise
    })
    await flush()
    expect(mocks.buildPendingIdeaUpdate).toHaveBeenCalledWith(idea, {
      title: 'Edited',
      content: 'Idea content',
    })
    expect(mocks.enqueuePending).toHaveBeenCalledWith('idea', 'i1', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    expect(screen.getByText('Saved')).toBeInTheDocument()
    view.unmount()

    // falsy createdAt hides Created label
    const noCreated = renderOwner(makeIdea({ createdAt: '' }))
    expect(screen.queryByText(/· Created/)).not.toBeInTheDocument()
    noCreated.unmount()
  })

  it('adds, deduplicates, ignores, removes tags and toggles pin state', async () => {
    const idea = makeIdea({ tags: ['tag1'] })
    const view = renderOwner(idea)
    const input = screen.getByPlaceholderText('Add tag')

    fireEvent.change(input, { target: { value: '   ' } })
    fireEvent.blur(input)
    expect(mocks.saveLocalIdea).not.toHaveBeenCalled()

    fireEvent.change(input, { target: { value: 'TAG1' } })
    fireEvent.blur(input)
    expect(mocks.saveLocalIdea).not.toHaveBeenCalled()
    expect(input).toHaveValue('')

    fireEvent.change(input, { target: { value: 'newtag' } })
    fireEvent.keyDown(input, { key: 'a' })
    expect(mocks.saveLocalIdea).not.toHaveBeenCalled()
    fireEvent.keyDown(input, { key: 'Enter' })
    await flush()
    expect(mocks.buildPendingIdeaUpdate).toHaveBeenLastCalledWith(idea, {
      tags: ['tag1', 'newtag'],
    })
    expect(mocks.enqueuePending).toHaveBeenCalledWith('idea', 'i1', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    expect(input).toHaveValue('')
    expect(screen.getByText('newtag')).toBeInTheDocument()

    fireEvent.change(input, { target: { value: 'comma' } })
    fireEvent.keyDown(input, { key: ',' })
    await flush()
    expect(mocks.buildPendingIdeaUpdate).toHaveBeenLastCalledWith(expect.anything(), {
      tags: ['tag1', 'newtag', 'comma'],
    })

    fireEvent.click(screen.getByRole('button', { name: 'Remove tag tag1' }))
    await flush()
    expect(mocks.buildPendingIdeaUpdate).toHaveBeenLastCalledWith(expect.anything(), {
      tags: ['newtag', 'comma'],
    })

    const pinButton = screen.getByRole('button', { name: /Pin idea/ })
    fireEvent.click(pinButton)
    await flush()
    expect(mocks.buildPendingIdeaUpdate).toHaveBeenLastCalledWith(expect.anything(), {
      isPinned: true,
    })
    expect(screen.getByRole('button', { name: /Pinned to top/ })).toBeInTheDocument()
    expect(screen.getByText('On')).toBeInTheDocument()
    view.unmount()
  })

  it('opens and drives share panel callbacks for private and public ideas', async () => {
    const view = renderOwner(makeIdea({ isPublic: false }))
    fireEvent.click(screen.getByRole('button', { name: /Share publicly/ }))
    expect(mocks.openShare).toHaveBeenCalledWith({
      resourceType: 'idea',
      resourceId: 'i1',
      title: 'Idea title',
      isPublic: false,
      accentColor: '#EC4899',
      description: 'Share this idea with a public link. Stop sharing anytime from this panel.',
      getShareUrl: expect.any(Function),
      enableShare: expect.any(Function),
      disableShare: expect.any(Function),
    })
    const config = mocks.openShare.mock.calls.at(-1)![0]
    const url = await config.getShareUrl()
    expect(url).toContain('/idea/i1')
    expect(mocks.buildPendingIdeaUpdate).toHaveBeenCalledWith(expect.anything(), {
      isPublic: true,
    })
    const savesAfterGetUrl = mocks.saveLocalIdea.mock.calls.length
    await act(async () => {
      const enabled = await config.enableShare()
      expect(enabled).toContain('/idea/i1')
      await config.disableShare()
    })
    expect(mocks.saveLocalIdea.mock.calls.length).toBeGreaterThan(savesAfterGetUrl)
    view.unmount()

    // public idea shows banner, comments, public share config, and empty title fallback
    mocks.comments = [{ id: 'c1' }]
    const publicView = renderOwner(makeIdea({ title: '', isPublic: true }), {
      comments: mocks.comments,
    })
    expect(screen.getByText('Anyone with this link can read the idea.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open public link' })).toBeInTheDocument()
    expect(screen.getByTestId('comments')).toHaveTextContent('i1|true|1')
    fireEvent.click(screen.getByRole('button', { name: /Manage sharing/ }))
    const publicConfig = mocks.openShare.mock.calls.at(-1)![0]
    expect(publicConfig.title).toBe('Untitled')
    expect(publicConfig.isPublic).toBe(true)
    const savesBefore = mocks.saveLocalIdea.mock.calls.length
    await expect(publicConfig.getShareUrl()).resolves.toContain('/idea/i1')
    expect(mocks.saveLocalIdea.mock.calls.length).toBe(savesBefore)
    publicView.unmount()
  })

  it('renders locked owner view and guards share panel', () => {
    const view = renderOwner(makeIdea({ isLocked: true, isPublic: true }), {
      comments: [{ id: 'c1' }],
    })
    expect(screen.getAllByText('Encrypted idea')).toHaveLength(1)
    expect(
      screen.getByText(
        'This idea is encrypted on the client. Open it in a Kylrix app with your vault unlocked to read or edit it.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText('Anyone with this link can read the idea.')).not.toBeInTheDocument()
    expect(screen.queryByDisplayValue('Idea title')).not.toBeInTheDocument()
    const share = screen.getByRole('button', { name: /Manage sharing/ })
    expect(share).toBeDisabled()
    forceClick(share)
    expect(mocks.openShare).not.toHaveBeenCalled()
    expect(screen.getByTestId('comments')).toHaveTextContent('i1|true|1')
    view.unmount()
  })

  it('removes local creates, queues deletes, and exposes fallback props', async () => {
    const idea = makeIdea({ workspaceId: null, title: '' })
    const view = renderOwner(idea)
    const props = mocks.overflowProps.at(-1)!
    expect(props).toMatchObject({
      kind: 'idea',
      id: 'i1',
      title: 'Untitled',
      workspaceId: null,
    })
    fireEvent.click(screen.getByRole('button', { name: 'Delete idea' }))
    await flush()
    expect(mocks.buildPendingIdeaDelete).toHaveBeenCalledWith(idea)
    expect(mocks.saveLocalIdea).toHaveBeenCalled()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('idea', 'i1', 'delete')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/ideas' })
    view.unmount()

    // pending local create removes locally and cancels pending create
    mocks.buildPendingIdeaDelete.mockClear()
    mocks.saveLocalIdea.mockClear()
    mocks.enqueuePending.mockClear()
    mocks.nudgeSync.mockClear()
    mocks.navigate.mockClear()
    mocks.getLocalIdea.mockResolvedValue(makeLocal({ pendingAction: 'create' }))
    const createView = renderOwner(makeIdea(), {})
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Delete idea' }))
    await flush()
    expect(mocks.deleteLocalIdea).toHaveBeenCalledWith('i1')
    expect(mocks.cancelPending).toHaveBeenCalledWith('idea', 'i1')
    expect(mocks.buildPendingIdeaDelete).not.toHaveBeenCalled()
    expect(mocks.enqueuePending).not.toHaveBeenCalled()
    expect(mocks.nudgeSync).not.toHaveBeenCalled()
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/ideas' })
    createView.unmount()
  })

  it('handles local sync events and removes the listener on unmount', async () => {
    const view = renderOwner(makeIdea())
    await act(async () => {
      window.dispatchEvent(new CustomEvent('kylrix-local-synced', { detail: { kind: 'goal', id: 'i1' } }))
      window.dispatchEvent(new CustomEvent('kylrix-local-synced', { detail: { kind: 'idea', id: 'other' } }))
    })
    expect(mocks.invalidate).not.toHaveBeenCalled()
    await act(async () => {
      window.dispatchEvent(new CustomEvent('kylrix-local-synced', { detail: { kind: 'idea', id: 'i1' } }))
    })
    expect(mocks.invalidate).toHaveBeenCalledTimes(1)
    view.unmount()
    await act(async () => {
      window.dispatchEvent(new CustomEvent('kylrix-local-synced', { detail: { kind: 'idea', id: 'i1' } }))
    })
    expect(mocks.invalidate).toHaveBeenCalledTimes(1)
  })

  it('keeps pending local idea over remote refresh', async () => {
    const local = makeLocal({ title: 'Local pending', content: 'Local body' })
    mocks.snapshot = { user: { id: 'u1' } }
    mocks.getShellState.mockReturnValue(mocks.snapshot)
    const remotePending = deferred<any>()
    mocks.getIdea.mockReturnValueOnce(remotePending.promise)
    mocks.getLocalIdea.mockResolvedValue(local)
    const view = renderPage({
      signedIn: true,
      idea: makeIdea({ title: 'Loader idea' }),
      shared: null,
      comments: [],
      offline: false,
      fromServer: false,
    })
    await flush()
    expect(screen.getByDisplayValue('Local pending')).toBeInTheDocument()
    await act(async () => {
      remotePending.resolve(makeIdea({ title: 'Remote title', content: 'Remote body' }))
      await remotePending.promise
    })
    await flush()
    expect(screen.getByDisplayValue('Local pending')).toBeInTheDocument()
    view.unmount()
  })
})
