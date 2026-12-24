// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const RouteComponent = (Route as any).component

const mocks = vi.hoisted(() => ({
  loaderData: {
    signedIn: true,
    form: null as any,
    responses: [] as any[],
    offline: false,
    fromServer: false,
  },
  params: { id: 'f1' },
  shellUser: { id: 'u1' } as { id: string } | null,
  liveForm: null as any,
  ulidCounter: 0,
  readCacheSync: vi.fn(),
  readCacheEntry: vi.fn(),
  writeCache: vi.fn(),
  getLocalForm: vi.fn(),
  buildPendingFormUpdate: vi.fn(),
  buildPendingFormDelete: vi.fn(),
  deleteLocalForm: vi.fn(),
  saveLocalForm: vi.fn(),
  cancelPending: vi.fn(),
  enqueuePending: vi.fn(),
  nudgeSync: vi.fn(),
  getFormDetail: vi.fn(),
  listFormResponses: vi.fn(),
  getCurrentSession: vi.fn(),
  getShellState: vi.fn(),
  useLiveObjectRow: vi.fn(),
  useShellSession: vi.fn(),
  useRouter: vi.fn(),
  navigate: vi.fn(),
  openShare: vi.fn(),
  shareConfig: null as any,
  overflowProps: null as any,
  flowMenuProps: null as any,
  pageHead: vi.fn((args: any) => ({ kind: 'page', args })),
  plainExcerpt: vi.fn((text: any, fallback: any) => text || fallback),
  ogImageUrl: vi.fn((args: any) => ({ kind: 'image', args })),
  formatRelativeTime: vi.fn((value?: string) => (value ? `rel:${value}` : null)),
  formatDateLabel: vi.fn((value?: string) => `date:${value}`),
  ulid: vi.fn(),
}))

vi.mock('@kylrix/protocol', () => ({
  ulid: (...args: any[]) => mocks.ulid(...args),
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
  useRouter: () => mocks.useRouter(),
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
      <button type="button" aria-label="overflow" onClick={() => void props.onDelete()}>
        overflow
      </button>
    )
  },
}))

vi.mock('../components/flows/ObjectFlowMenu', () => ({
  ObjectFlowMenu: (props: any) => {
    mocks.flowMenuProps = props
    return <div data-testid="flow-menu" />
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
  formatDateLabel: mocks.formatDateLabel,
  formatRelativeTime: mocks.formatRelativeTime,
}))

vi.mock('../lib/offline/form-store', () => ({
  buildPendingFormDelete: mocks.buildPendingFormDelete,
  buildPendingFormUpdate: mocks.buildPendingFormUpdate,
  deleteLocalForm: mocks.deleteLocalForm,
  getLocalForm: mocks.getLocalForm,
  saveLocalForm: mocks.saveLocalForm,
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
    return mocks.liveForm
  },
}))

vi.mock('../lib/offline/store', () => ({
  readCacheEntry: mocks.readCacheEntry,
  readCacheSync: mocks.readCacheSync,
  writeCache: mocks.writeCache,
}))

vi.mock('../server/forms', () => ({
  getFormDetail: mocks.getFormDetail,
  listFormResponses: mocks.listFormResponses,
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

import { Route } from './_app.forms.$id'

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

const makeField = (overrides: Record<string, any> = {}) => ({
  id: 'field-1',
  label: 'Full name',
  type: 'text',
  required: false,
  options: [] as string[],
  ...overrides,
})

const makeForm = (overrides: Record<string, any> = {}) => ({
  id: 'f1',
  title: 'Feedback form',
  description: 'Tell us what you think',
  isPublished: false,
  isClosed: false,
  status: 'draft',
  workspaceId: 'w1',
  fieldCount: 1,
  responseCount: 1,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
  fields: [makeField()],
  ...overrides,
})

const makeResponse = (overrides: Record<string, any> = {}) => ({
  id: 'r1',
  createdAt: '2026-01-03T00:00:00.000Z',
  answers: { 'field-1': 'Hello' },
  ...overrides,
})

const resetDefaults = () => {
  mocks.loaderData = {
    signedIn: true,
    form: null,
    responses: [],
    offline: false,
    fromServer: false,
  }
  mocks.params = { id: 'f1' }
  mocks.shellUser = { id: 'u1' }
  mocks.liveForm = null
  mocks.ulidCounter = 0
  mocks.shareConfig = null
  mocks.overflowProps = null
  mocks.flowMenuProps = null

  mocks.readCacheSync.mockReset().mockReturnValue(null)
  mocks.readCacheEntry.mockReset().mockResolvedValue(null)
  mocks.writeCache.mockReset().mockResolvedValue(undefined)
  mocks.getLocalForm.mockReset().mockResolvedValue(null)
  mocks.buildPendingFormUpdate.mockReset().mockImplementation((form: any, patch: any) => {
    const detailFields = patch.detailFields ?? form.fields
    return {
      ...form,
      ...patch,
      fields: detailFields.map((field: any) => field.label),
      detailFields,
      fieldCount: detailFields.length,
      localOnly: true,
      pendingAction: form.localOnly && form.pendingAction === 'create' ? 'create' : 'update',
    }
  })
  mocks.buildPendingFormDelete.mockReset().mockImplementation((form: any) => ({
    ...form,
    fields: [],
    localOnly: true,
    pendingDelete: true,
  }))
  mocks.deleteLocalForm.mockReset().mockResolvedValue(undefined)
  mocks.saveLocalForm.mockReset().mockResolvedValue(undefined)
  mocks.cancelPending.mockReset().mockResolvedValue(undefined)
  mocks.enqueuePending.mockReset().mockResolvedValue(undefined)
  mocks.nudgeSync.mockReset()
  mocks.getFormDetail.mockReset().mockResolvedValue(null)
  mocks.listFormResponses.mockReset().mockResolvedValue([])
  mocks.getCurrentSession.mockReset().mockResolvedValue({ id: 'u1' })
  mocks.getShellState.mockReset().mockReturnValue({ user: { id: 'u1' } })
  mocks.useLiveObjectRow.mockReset()
  mocks.useShellSession.mockReset().mockImplementation(() => ({ user: mocks.shellUser }))
  mocks.useRouter.mockReset().mockReturnValue({ navigate: mocks.navigate })
  mocks.navigate.mockReset().mockResolvedValue(undefined)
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
  mocks.formatDateLabel.mockReset().mockImplementation((value?: string) => `date:${value}`)
  mocks.ulid.mockReset().mockImplementation(() => `ulid-${++mocks.ulidCounter}`)
}

beforeEach(() => {
  vi.clearAllMocks()
  resetDefaults()
})

describe('form detail loader and head', () => {
  it('loads shell data in the browser and form detail from the server loader', async () => {
    expect(await (Route as any).loader({ params: { id: 'f1' } })).toEqual({
      signedIn: true,
      form: null,
      responses: [],
      offline: false,
      fromServer: false,
    })
    mocks.getShellState.mockReturnValueOnce(null)
    expect(await (Route as any).loader({ params: { id: 'f1' } })).toMatchObject({
      signedIn: false,
    })

    vi.stubGlobal('window', undefined)
    try {
      const form = makeForm()
      const responses = [makeResponse()]
      mocks.getFormDetail.mockResolvedValueOnce(form)
      mocks.listFormResponses.mockResolvedValueOnce(responses)
      expect(await (Route as any).loader({ params: { id: 'f1' } })).toEqual({
        signedIn: true,
        form,
        responses,
        offline: false,
        fromServer: true,
      })
      expect(mocks.getFormDetail).toHaveBeenCalledWith({ data: { id: 'f1' } })
      expect(mocks.listFormResponses).toHaveBeenCalledWith({ data: { formId: 'f1' } })

      mocks.getCurrentSession.mockResolvedValueOnce(null)
      mocks.getFormDetail.mockClear()
      mocks.listFormResponses.mockClear()
      expect(await (Route as any).loader({ params: { id: 'f2' } })).toEqual({
        signedIn: false,
        form: null,
        responses: [],
        offline: false,
        fromServer: true,
      })
      expect(mocks.getFormDetail).not.toHaveBeenCalled()

      mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
      mocks.getFormDetail.mockResolvedValueOnce(null)
      expect(await (Route as any).loader({ params: { id: 'f3' } })).toEqual({
        signedIn: true,
        form: null,
        responses: [],
        offline: false,
        fromServer: true,
      })
      expect(mocks.listFormResponses).not.toHaveBeenCalled()

      mocks.getCurrentSession.mockRejectedValueOnce(new Error('offline'))
      expect(await (Route as any).loader({ params: { id: 'f1' } })).toEqual({
        signedIn: false,
        form: null,
        responses: [],
        offline: true,
        fromServer: false,
      })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('builds head metadata for draft, live, and missing forms', () => {
    const draft = makeForm({ isPublished: false })
    ;(Route as any).head({
      loaderData: { form: draft },
      params: { id: 'f1' },
    })
    expect(mocks.pageHead).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Feedback form · Kylrix',
        path: '/forms/f1',
        image: {
          kind: 'image',
          args: { kind: 'form', id: 'f1', version: '2026-01-02T00:00:00.000Z' },
        },
        imageAlt: 'Feedback form',
        noindex: true,
      }),
    )
    expect(mocks.plainExcerpt).toHaveBeenCalledWith(
      'Tell us what you think',
      'Build and share this form on Kylrix.',
      160,
    )

    const published = makeForm({ title: '', description: '', isPublished: true })
    mocks.pageHead.mockClear()
    ;(Route as any).head({
      loaderData: { form: published },
      params: { id: 'f8' },
    })
    expect(mocks.pageHead).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Form · Kylrix',
        imageAlt: 'Form',
        noindex: false,
      }),
    )

    mocks.pageHead.mockClear()
    ;(Route as any).head({ loaderData: undefined, params: { id: 'fx' } })
    expect(mocks.pageHead).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Form · Kylrix',
        noindex: false,
        image: { kind: 'image', args: { kind: 'form', id: 'fx', version: undefined } },
      }),
    )
  })
})

describe('form detail rendering and caching', () => {
  it('renders a loaded form with metadata, questions, responses, and sharing actions', async () => {
    const form = makeForm({
      title: 'Loaded form',
      description: 'Loaded description',
      isPublished: true,
      isClosed: false,
      fieldCount: 2,
      responseCount: 2,
      fields: [
        makeField({ id: 'a', label: 'Name', required: true, options: ['X', 'Y'], type: 'select' }),
        makeField({ id: '', label: 'Email', type: 'email', options: [] }),
      ],
    })
    const responses = [
      makeResponse({ id: 'r1', answers: { a: 'Answer', missing: '', empty: 'No' } }),
      makeResponse({ id: 'r2', answers: { a: 'Second' } }),
    ]
    mocks.loaderData.form = form
    mocks.loaderData.responses = responses
    render(<RouteComponent />)
    await flush()

    expect(screen.getByRole('heading', { name: 'Loaded form' })).toBeInTheDocument()
    expect(screen.getAllByTestId('markdown-content')[0]).toHaveTextContent('Loaded description')
    expect(screen.getByRole('button', { name: /Manage sharing/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open public form' })).toHaveAttribute(
      'href',
      '/form/f1',
    )
    expect(screen.getByText('Live')).toBeInTheDocument()
    expect(screen.getByText('2 fields')).toBeInTheDocument()
    expect(screen.getByText('2 responses')).toBeInTheDocument()
    expect(screen.getAllByText('Name').length).toBeGreaterThan(0)
    expect(screen.getByText('*')).toBeInTheDocument()
    expect(screen.getByText('X · Y')).toBeInTheDocument()
    expect(screen.getByText('Email')).toBeInTheDocument()
    expect(screen.getByText('email')).toBeInTheDocument()
    expect(screen.getByText('Response 2')).toBeInTheDocument()
    expect(screen.getByText('Response 1')).toBeInTheDocument()
    expect(screen.getByText('Answer')).toBeInTheDocument()
    expect(screen.getByText('missing')).toBeInTheDocument()
    expect(screen.getByText('No')).toBeInTheDocument()
    expect(screen.getByText('—')).toBeInTheDocument()
    expect(screen.getAllByText('date:2026-01-03T00:00:00.000Z')).toHaveLength(2)
    expect(screen.getByText('Updated rel:2026-01-02T00:00:00.000Z')).toBeInTheDocument()
    expect(mocks.flowMenuProps).toEqual({ kind: 'form', id: 'f1', workspaceId: 'w1' })
    expect(mocks.overflowProps).toMatchObject({
      kind: 'form',
      id: 'f1',
      title: 'Loaded form',
      workspaceId: 'w1',
    })

    fireEvent.click(screen.getByRole('button', { name: /Manage sharing/ }))
    expect(mocks.shareConfig).toMatchObject({
      resourceType: 'form',
      resourceId: 'f1',
      title: 'Loaded form',
      isPublic: true,
      accentColor: '#6366F1',
    })
    let shareLink: string | null = null
    await act(async () => {
      shareLink = await mocks.shareConfig.getShareUrl()
    })
    expect(shareLink).toBe(`${window.location.origin}/form/f1`)
    expect(mocks.buildPendingFormUpdate).not.toHaveBeenCalled()

    await act(async () => {
      await mocks.shareConfig.disableShare()
    })
    expect(mocks.buildPendingFormUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'f1' }),
      { isPublished: false },
    )
    expect(mocks.saveLocalForm).toHaveBeenCalled()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('form', 'f1', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalled()
  })

  it('renders a draft empty-responses form and private share panel callbacks', async () => {
    const form = makeForm({
      title: '',
      description: '',
      isPublished: false,
      isClosed: false,
      fieldCount: 1,
      responseCount: 1,
      workspaceId: null,
      fields: [],
    })
    mocks.loaderData.form = form
    render(<RouteComponent />)
    await flush()

    expect(screen.getByRole('heading', { name: 'Untitled form' })).toBeInTheDocument()
    expect(screen.queryAllByTestId('markdown-content')).toHaveLength(0)
    expect(screen.getByText('Draft')).toBeInTheDocument()
    expect(screen.getByText('1 field')).toBeInTheDocument()
    expect(screen.getByText('1 response')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'No responses yet' })).toBeInTheDocument()
    expect(mocks.overflowProps.workspaceId).toBeNull()
    expect(mocks.flowMenuProps.workspaceId).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /^Share$/ }))
    expect(mocks.shareConfig).toMatchObject({
      resourceType: 'form',
      resourceId: 'f1',
      title: 'Untitled',
      isPublic: false,
    })
    let link: string | null = null
    await act(async () => {
      link = await mocks.shareConfig.getShareUrl()
    })
    expect(link).toBe(`${window.location.origin}/form/f1`)
    expect(mocks.buildPendingFormUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'f1' }),
      { isPublished: true },
    )
    await act(async () => {
      expect(await mocks.shareConfig.enableShare()).toBe(`${window.location.origin}/form/f1`)
    })

    fireEvent.click(screen.getByRole('button', { name: /Close/ }))
    await flush()
    expect(mocks.buildPendingFormUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'f1' }),
      { isClosed: true },
    )
    expect(screen.getByRole('button', { name: /Reopen/ })).toBeInTheDocument()
    expect(screen.getByText('Closed')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Reopen/ }))
    await flush()
    expect(mocks.buildPendingFormUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'f1' }),
      { isClosed: false },
    )
  })

  it('shows local unavailable and signed-in not-found states', async () => {
    mocks.shellUser = null
    mocks.loaderData.signedIn = false
    const first = render(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Form' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'This form is not available' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
    first.unmount()

    mocks.shellUser = { id: 'u1' }
    mocks.loaderData.offline = false
    render(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Form not found' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Back to forms/i })).toHaveAttribute('href', '/forms')
  })

  it('hydrates synchronous caches and cached responses', async () => {
    const detail = makeForm({ title: 'Cached detail', fields: [makeField()] })
    const cachedResponses = [makeResponse({ id: 'rc', answers: { 'field-1': 'Cached answer' } })]
    mocks.shellUser = null
    mocks.readCacheSync.mockImplementation((key: string) => {
      if (key === 'form:f1') return { items: [detail] }
      if (key === `form-responses:f1`) return { items: cachedResponses }
      return null
    })
    mocks.readCacheEntry.mockImplementation((key: string) =>
      Promise.resolve(key === 'form:f1' ? { items: [detail] } : null),
    )
    const first = render(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Cached detail' })).toBeInTheDocument()
    expect(screen.getByText('Cached answer')).toBeInTheDocument()
    first.unmount()

    const summary = makeForm({ title: 'Cached list', description: '', fields: undefined })
    mocks.readCacheSync.mockImplementation((key: string) =>
      key === 'forms' ? { items: [summary] } : null,
    )
    mocks.readCacheEntry.mockImplementation((key: string) =>
      Promise.resolve(key === 'forms' ? { items: [summary] } : null),
    )
    render(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Cached list' })).toBeInTheDocument()
    expect(screen.getByText('No responses yet')).toBeInTheDocument()
  })

  it('loads local-mode cache detail, list fallback, and handles cache failures', async () => {
    mocks.shellUser = null
    const detail = makeForm({ title: 'Local detail cache' })
    mocks.readCacheEntry.mockImplementation((key: string) =>
      Promise.resolve(key === 'form:f1' ? { items: [detail] } : null),
    )
    const first = render(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Local detail cache' })).toBeInTheDocument()
    first.unmount()

    mocks.readCacheEntry.mockReset()
    const summary = makeForm({ title: 'Local list cache', description: 'list', fields: undefined })
    mocks.readCacheEntry.mockImplementation((key: string) =>
      Promise.resolve(
        key === 'forms' ? { items: [{ id: 'other', title: 'Other' }, summary] } : { items: [] },
      ),
    )
    const second = render(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Local list cache' })).toBeInTheDocument()
    second.unmount()

    mocks.readCacheEntry.mockReset().mockRejectedValue(new Error('bad cache'))
    mocks.readCacheSync.mockReturnValue(null)
    render(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'This form is not available' })).toBeInTheDocument()
  })

  it('cancels local cache reads on unmount before and after list lookup', async () => {
    mocks.shellUser = null
    const detail = deferred<any>()
    mocks.readCacheEntry.mockReturnValueOnce(detail.promise)
    const first = render(<RouteComponent />)
    first.unmount()
    detail.resolve({ items: [makeForm({ title: 'Ignored' })] })
    await flush()

    mocks.readCacheEntry.mockReset()
    const list = deferred<any>()
    mocks.readCacheEntry.mockImplementation((key: string) =>
      key === 'form:f1' ? Promise.resolve({ items: [] }) : list.promise,
    )
    const second = render(<RouteComponent />)
    await flush()
    second.unmount()
    list.resolve({ items: [makeForm({ title: 'Ignored list' })] })
    await flush()
  })

  it('handles local live form fields with detail fields or legacy label arrays', async () => {
    mocks.shellUser = null
    mocks.readCacheEntry.mockResolvedValue(null)
    const view = render(<RouteComponent />)
    await flush()

    mocks.liveForm = {
      id: 'f1',
      title: 'Local live detail',
      detailFields: [makeField({ id: 'lf1', label: 'Live question' })],
      fields: ['Live question'],
    }
    view.rerender(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Local live detail' })).toBeInTheDocument()
    expect(screen.getByText('Live question')).toBeInTheDocument()

    mocks.liveForm = {
      id: 'f1',
      title: 'Legacy local',
      fields: ['Legacy one', 'Legacy two'],
    }
    view.rerender(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Legacy local' })).toBeInTheDocument()
    expect(screen.getByText('Legacy one')).toBeInTheDocument()
    expect(screen.getByText('Legacy two')).toBeInTheDocument()

    mocks.liveForm = {
      id: 'f1',
      title: 'Non string fields',
      fields: [makeField({ id: 'o1', label: 'Object field' })],
    }
    view.rerender(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Non string fields' })).toBeInTheDocument()
    expect(screen.getByText('Object field')).toBeInTheDocument()
  })

  it('handles local live pending rows, local non-local rows, and update ordering', async () => {
    const base = makeForm({ title: 'Base form' })
    mocks.loaderData.form = base
    const view = render(<RouteComponent />)
    await flush()

    mocks.liveForm = {
      id: 'f1',
      title: 'Pending local',
      detailFields: [makeField({ id: 'p1', label: 'Pending field' })],
    }
    view.rerender(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Pending local' })).toBeInTheDocument()
    expect(screen.getByText('Pending field')).toBeInTheDocument()
    view.unmount()

    mocks.shellUser = null
    mocks.loaderData.form = null
    mocks.readCacheEntry.mockResolvedValue(null)
    const localView = render(<RouteComponent />)
    await flush()
    mocks.liveForm = makeForm({ title: 'Local mode live', fields: [makeField({ label: 'Local q' })] })
    localView.rerender(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Local mode live' })).toBeInTheDocument()
    localView.unmount()

    mocks.shellUser = { id: 'u1' }
    mocks.liveForm = null
    mocks.loaderData.form = null
    const second = render(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Form not found' })).toBeInTheDocument()

    mocks.liveForm = makeForm({
      title: 'Live newer',
      updatedAt: '2026-02-01T00:00:00.000Z',
    })
    second.rerender(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Live newer' })).toBeInTheDocument()
    mocks.liveForm = makeForm({
      title: 'Live older',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    second.rerender(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Live newer' })).toBeInTheDocument()
    mocks.liveForm = makeForm({
      title: 'Live newest',
      updatedAt: '2026-03-01T00:00:00.000Z',
    })
    second.rerender(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Live newest' })).toBeInTheDocument()
  })

  it('handles pending form hydration and cancellation', async () => {
    const local = {
      ...makeForm({ title: 'Pending form' }),
      localOnly: true,
      pendingAction: 'update',
      detailFields: [makeField({ id: 'p1', label: 'Pending question' })],
    }
    mocks.loaderData.form = makeForm({ title: 'Loader form' })
    mocks.getLocalForm.mockResolvedValueOnce(local)
    const first = render(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Pending form' })).toBeInTheDocument()
    expect(screen.getByText('Pending question')).toBeInTheDocument()
    first.unmount()

    mocks.getLocalForm.mockReset()
    const pending = deferred<any>()
    mocks.getLocalForm.mockReturnValueOnce(pending.promise)
    const second = render(<RouteComponent />)
    second.unmount()
    pending.resolve(local)
    await flush()
  })
})

describe('form detail revalidation, sync, editing, and actions', () => {
  it('uses fresh cached detail and responses without refetching', async () => {
    const now = new Date().toISOString()
    const detail = makeForm({ title: 'Fresh detail', fields: [makeField()] })
    mocks.loaderData.form = null
    mocks.readCacheEntry.mockImplementation((key: string) => {
      if (key === 'form:f1') return Promise.resolve({ items: [detail], savedAt: now })
      if (key === 'forms') return Promise.resolve(null)
      if (key === 'form-responses:f1') {
        return Promise.resolve({
          items: [makeResponse({ id: 'fresh-r', answers: { 'field-1': 'Fresh answer' } })],
          savedAt: now,
        })
      }
      return Promise.resolve(null)
    })
    render(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Fresh detail' })).toBeInTheDocument()
    expect(screen.getByText('Fresh answer')).toBeInTheDocument()
    expect(mocks.getFormDetail).not.toHaveBeenCalled()
    expect(mocks.listFormResponses).not.toHaveBeenCalled()
  })

  it('revalidates when cache freshness checks fail and when a cache item is missing', async () => {
    const cases: Array<(now: string) => Record<string, any>> = [
      // detail exists but no savedAt
      () => ({
        'form:f1': { items: [makeForm({ title: 'No savedAt' })] },
        forms: null,
        'form-responses:f1': null,
      }),
      // invalid savedAt
      () => ({
        'form:f1': { items: [makeForm({ title: 'Invalid saved' })], savedAt: 'nope' },
        forms: null,
        'form-responses:f1': { items: [], savedAt: new Date().toISOString() },
      }),
      // expired TTL
      () => ({
        'form:f1': { items: [makeForm({ title: 'Expired' })], savedAt: '2020-01-01T00:00:00Z' },
        forms: null,
        'form-responses:f1': { items: [], savedAt: new Date().toISOString() },
      }),
      // responses missing savedAt
      (now) => ({
        'form:f1': { items: [makeForm({ title: 'No response saved' })], savedAt: now },
        forms: null,
        'form-responses:f1': { items: [] },
      }),
      // invalid responses savedAt
      (now) => ({
        'form:f1': { items: [makeForm({ title: 'Invalid response saved' })], savedAt: now },
        forms: null,
        'form-responses:f1': { items: [], savedAt: 'bad' },
      }),
      // responses expired
      (now) => ({
        'form:f1': { items: [makeForm({ title: 'Responses expired' })], savedAt: now },
        forms: null,
        'form-responses:f1': { items: [], savedAt: '2020-01-01T00:00:00Z' },
      }),
      // fresh cache metadata but item missing
      (now) => ({
        'form:f1': { items: [], savedAt: now },
        forms: null,
        'form-responses:f1': { items: [], savedAt: now },
      }),
    ]
    for (const build of cases) {
      const now = new Date().toISOString()
      const entries = build(now)
      mocks.getFormDetail.mockResolvedValue(null)
      mocks.readCacheEntry.mockReset().mockImplementation((key: string) =>
        Promise.resolve(entries[key] ?? null),
      )
      const view = render(<RouteComponent />)
      await flush()
      expect(mocks.getFormDetail).toHaveBeenCalledWith({ data: { id: 'f1' } })
      view.unmount()
      mocks.getFormDetail.mockClear()
    }
  })

  it('hydrates detail or list caches, preserves existing data, and survives read failures', async () => {
    const now = new Date().toISOString()
    const cachedDetail = makeForm({ title: 'Cache detail', fields: [makeField({ id: 'c1', label: 'Cached q' })] })
    const loaderForm = makeForm({ title: 'Loader form' })
    mocks.loaderData.form = loaderForm
    mocks.readCacheEntry.mockImplementation((key: string) => {
      if (key === 'form:f1') return Promise.resolve({ items: [cachedDetail], savedAt: now })
      if (key === 'forms') return Promise.resolve(null)
      if (key === 'form-responses:f1') return Promise.resolve({ items: [makeResponse()], savedAt: now })
      return Promise.resolve(null)
    })
    mocks.getFormDetail.mockResolvedValue(null)
    const withDetail = render(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Loader form' })).toBeInTheDocument()
    expect(mocks.getFormDetail).not.toHaveBeenCalled()
    withDetail.unmount()

    const listSummary = makeForm({
      title: 'List summary',
      description: '',
      fields: undefined,
      fieldCount: 1,
      responseCount: 0,
    })
    mocks.loaderData.form = null
    mocks.readCacheEntry.mockReset().mockImplementation((key: string) => {
      if (key === 'form:f1') return Promise.resolve({ items: [] })
      if (key === 'forms') return Promise.resolve({ items: [listSummary] })
      return Promise.resolve(null)
    })
    mocks.getFormDetail.mockReset().mockResolvedValue(null)
    const fromList = render(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'List summary' })).toBeInTheDocument()
    fromList.unmount()

    // cached list hit while a loader form exists -> cached && !form is false
    mocks.loaderData.form = loaderForm
    mocks.readCacheEntry.mockReset().mockImplementation((key: string) => {
      if (key === 'form:f1') return Promise.resolve({ items: [] })
      if (key === 'forms') return Promise.resolve({ items: [listSummary] })
      return Promise.resolve(null)
    })
    mocks.getFormDetail.mockReset().mockResolvedValue(null)
    const withForm = render(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Loader form' })).toBeInTheDocument()
    withForm.unmount()

    // all cache reads reject -> catch callbacks run, network still attempted
    mocks.loaderData.form = null
    mocks.readCacheEntry.mockReset().mockRejectedValue(new Error('cache down'))
    mocks.getFormDetail.mockReset().mockResolvedValue(null)
    const failedReads = render(<RouteComponent />)
    await flush()
    expect(mocks.getFormDetail).toHaveBeenCalled()
    failedReads.unmount()
  })

  it('revalidates remote detail, responses, and form list cache updates', async () => {
    const remote = makeForm({
      title: 'Remote form',
      fields: [makeField({ id: 'rfield', label: 'Remote question' })],
    })
    const nextResponses = [makeResponse({ id: 'nr', answers: { rfield: 'Remote answer' } })]
    const existingOther = makeForm({ id: 'other', title: 'Other', fields: [] })
    const staleSelf = makeForm({ id: 'f1', title: 'Stale', fields: [] })

    mocks.readCacheEntry.mockImplementation((key: string) => {
      if (key === 'forms') return Promise.resolve({ items: [staleSelf, existingOther] })
      if (key === 'form:f1') return Promise.resolve({ items: [] })
      return Promise.resolve(null)
    })
    mocks.getFormDetail.mockResolvedValue(remote)
    mocks.listFormResponses.mockResolvedValue(nextResponses)
    let formWriteCalls = 0
    mocks.writeCache.mockImplementation((key: string) => {
      if (key === 'form:f1') {
        formWriteCalls += 1
        if (formWriteCalls === 1) return Promise.reject(new Error('form write fail'))
      }
      if (key === 'form-responses:f1') return Promise.reject(new Error('responses write fail'))
      if (key === 'forms') return Promise.reject(new Error('forms write fail'))
      return Promise.resolve(undefined)
    })

    const first = render(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Remote form' })).toBeInTheDocument()
    expect(screen.getByText('Remote answer')).toBeInTheDocument()
    expect(mocks.writeCache).toHaveBeenCalledWith('forms', [remote, existingOther])
    first.unmount()

    // list hit missing remote id -> replace map branch and items containing other rows
    mocks.readCacheEntry.mockReset().mockImplementation((key: string) => {
      if (key === 'forms') return Promise.resolve({ items: [staleSelf, existingOther] })
      return Promise.resolve(null)
    })
    mocks.getFormDetail.mockReset().mockResolvedValue(remote)
    mocks.listFormResponses.mockReset().mockResolvedValue(nextResponses)
    mocks.writeCache.mockReset().mockResolvedValue(undefined)
    const second = render(<RouteComponent />)
    await flush()
    expect(mocks.writeCache).toHaveBeenCalledWith('forms', [remote, existingOther])
    second.unmount()

    // no list rows and missing responses -> prepend branch, null responses branch
    mocks.readCacheEntry.mockReset().mockResolvedValue(null)
    mocks.getFormDetail.mockReset().mockResolvedValue(remote)
    mocks.listFormResponses.mockReset().mockRejectedValue(new Error('no responses'))
    mocks.writeCache.mockReset().mockResolvedValue(undefined)
    const third = render(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Remote form' })).toBeInTheDocument()
    expect(mocks.writeCache).toHaveBeenCalledWith('forms', [remote])
    expect(mocks.writeCache).not.toHaveBeenCalledWith('form-responses:f1', expect.anything())
    third.unmount()

    // getFormDetail rejection and null both resolve with offline=false
    mocks.getFormDetail.mockReset().mockRejectedValue(new Error('network'))
    mocks.listFormResponses.mockReset()
    const fourth = render(<RouteComponent />)
    await flush()
    expect(mocks.listFormResponses).not.toHaveBeenCalled()
    fourth.unmount()
  })

  it('ignores cancelled revalidation requests at each phase', async () => {
    mocks.loaderData.form = makeForm({ title: 'Initial' })

    const reads = deferred<any>()
    mocks.readCacheEntry.mockReturnValueOnce(reads.promise).mockReturnValue(reads.promise).mockReturnValue(reads.promise)
    const first = render(<RouteComponent />)
    first.unmount()
    reads.resolve(null)
    await flush()
    expect(mocks.getFormDetail).not.toHaveBeenCalled()

    mocks.readCacheEntry.mockReset().mockResolvedValue(null)
    const remoteDeferred = deferred<any>()
    mocks.getFormDetail.mockReturnValueOnce(remoteDeferred.promise)
    const second = render(<RouteComponent />)
    await flush()
    second.unmount()
    remoteDeferred.resolve(makeForm({ title: 'Ignored remote' }))
    await flush()
    expect(mocks.listFormResponses).not.toHaveBeenCalled()

    const responsesDeferred = deferred<any>()
    mocks.getFormDetail.mockReset().mockResolvedValueOnce(makeForm({ title: 'Remote before responses' }))
    mocks.listFormResponses.mockReset().mockReturnValueOnce(responsesDeferred.promise)
    const third = render(<RouteComponent />)
    await flush()
    third.unmount()
    responsesDeferred.resolve([makeResponse()])
    await flush()
  })

  it('handles revalidation catch and offline detection when navigator is unavailable or offline', async () => {
    mocks.getFormDetail.mockReset().mockImplementation(() => {
      throw new Error('sync boom')
    })
    vi.stubGlobal('navigator', undefined)
    try {
      const first = render(<RouteComponent />)
      await flush()
      expect(screen.getByRole('heading', { name: 'Form not found' })).toBeInTheDocument()
      first.unmount()

      vi.stubGlobal('navigator', { onLine: true })
      const second = render(<RouteComponent />)
      await flush()
      expect(screen.getByRole('heading', { name: 'Form not found' })).toBeInTheDocument()
      second.unmount()

      vi.stubGlobal('navigator', { onLine: false })
      const third = render(<RouteComponent />)
      await flush()
      expect(screen.getByRole('heading', { name: 'This form is not available' })).toBeInTheDocument()
      third.unmount()
    } finally {
      vi.unstubAllGlobals()
    }

    // catch after unmount: throw from rows.some while unmounting
    // eslint-disable-next-line prefer-const
    let view: ReturnType<typeof render>
    mocks.loaderData.form = makeForm({ title: 'Before rows' })
    mocks.getFormDetail.mockReset().mockResolvedValue(makeForm({ title: 'Remote rows' }))
    mocks.listFormResponses.mockReset().mockResolvedValue([])
    mocks.readCacheEntry.mockReset().mockImplementation((key: string) => {
      if (key === 'forms') {
        return Promise.resolve({
          items: {
            find: () => [],
            some: () => {
              view.unmount()
              throw new Error('boom after unmount')
            },
          },
        })
      }
      return Promise.resolve(null)
    })
    mocks.writeCache.mockReset().mockResolvedValue(undefined)
    view = render(<RouteComponent />)
    await flush()
  })

  it('handles sync and remote events, ignoring unrelated details and bumping revalidation', async () => {
    const now = new Date().toISOString()
    const detail = makeForm({ title: 'Event form' })
    mocks.readCacheEntry.mockImplementation((key: string) => {
      if (key === 'form:f1') return Promise.resolve({ items: [detail], savedAt: now })
      if (key === 'form-responses:f1') {
        return Promise.resolve({ items: [], savedAt: now })
      }
      return Promise.resolve(null)
    })
    mocks.getFormDetail.mockResolvedValue(null)
    render(<RouteComponent />)
    await flush()
    expect(mocks.getFormDetail).not.toHaveBeenCalled()

    await act(async () => {
      window.dispatchEvent(new CustomEvent('kylrix-local-synced', { detail: { kind: 'goal', id: 'f1' } }))
      window.dispatchEvent(new CustomEvent('kylrix-local-synced', { detail: { kind: 'form', id: 'other' } }))
      window.dispatchEvent(new CustomEvent('kylrix-remote-change', { detail: null }))
      window.dispatchEvent(new CustomEvent('kylrix-remote-change', { detail: { kind: 'goal', id: 'f1' } }))
      window.dispatchEvent(new CustomEvent('kylrix-remote-change', { detail: { kind: 'form', id: 'other' } }))
    })
    await flush()
    expect(mocks.getFormDetail).not.toHaveBeenCalled()

    await act(async () => {
      window.dispatchEvent(new CustomEvent('kylrix-local-synced', { detail: { kind: 'form', id: 'f1' } }))
    })
    await flush()
    expect(mocks.getFormDetail).toHaveBeenCalledTimes(1)

    // revalidation tick is non-zero now, so matching remote event triggers again even with fresh caches
    await act(async () => {
      window.dispatchEvent(new CustomEvent('kylrix-remote-change', { detail: { kind: 'form', id: 'f1' } }))
    })
    await flush()
    expect(mocks.getFormDetail).toHaveBeenCalledTimes(2)
  })

  it('clears pending local forms on matching sync events and rejects unrelated sync events', async () => {
    const local = {
      ...makeForm({ title: 'Local pending' }),
      localOnly: true,
      pendingAction: 'update',
    }
    mocks.loaderData.form = makeForm({ title: 'Loader pending' })
    mocks.getLocalForm.mockResolvedValueOnce(local)
    mocks.readCacheEntry.mockResolvedValue(null)
    mocks.getFormDetail.mockResolvedValue(null)
    render(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Local pending' })).toBeInTheDocument()

    await act(async () => {
      window.dispatchEvent(new CustomEvent('kylrix-local-synced', { detail: { kind: 'goal', id: 'f1' } }))
    })
    await flush()
    expect(screen.getByRole('heading', { name: 'Local pending' })).toBeInTheDocument()

    await act(async () => {
      window.dispatchEvent(new CustomEvent('kylrix-local-synced', { detail: { kind: 'form', id: 'f1' } }))
    })
    await flush()
    expect(screen.getByRole('heading', { name: 'Loader pending' })).toBeInTheDocument()
  })

  it('shows pending form rows without detail fields', async () => {
    const local = {
      ...makeForm({ title: 'No detail fields' }),
      localOnly: true,
      pendingAction: 'update',
      detailFields: undefined,
      fields: ['Plain field'],
    }
    mocks.loaderData.form = makeForm({ title: 'Base' })
    mocks.getLocalForm.mockResolvedValueOnce(local)
    render(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'No detail fields' })).toBeInTheDocument()
    expect(screen.queryByText('Plain field')).not.toBeInTheDocument()
  })

  it('removes created and existing forms and navigates to the list', async () => {
    const form = makeForm({ title: 'To delete' })
    mocks.loaderData.form = form
    const first = render(<RouteComponent />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'overflow' }))
    await flush()
    const pending = mocks.buildPendingFormDelete.mock.results[0].value
    expect(mocks.buildPendingFormDelete).toHaveBeenCalledWith(expect.objectContaining({ id: 'f1' }))
    expect(mocks.saveLocalForm).toHaveBeenCalledWith(pending)
    expect(mocks.enqueuePending).toHaveBeenCalledWith('form', 'f1', 'delete')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/forms' })
    first.unmount()

    mocks.navigate.mockClear()
    mocks.saveLocalForm.mockClear()
    mocks.enqueuePending.mockClear()
    mocks.cancelPending.mockClear()
    const created = {
      ...makeForm({ title: 'Created local' }),
      localOnly: true,
      pendingAction: 'create',
      detailFields: [makeField({ id: 'cf', label: 'Created question' })],
    }
    mocks.loaderData.form = null
    mocks.getLocalForm.mockResolvedValueOnce(created)
    render(<RouteComponent />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'overflow' }))
    await flush()
    expect(mocks.deleteLocalForm).toHaveBeenCalledWith('f1')
    expect(mocks.cancelPending).toHaveBeenCalledWith('form', 'f1')
    expect(mocks.saveLocalForm).not.toHaveBeenCalled()
    expect(mocks.enqueuePending).not.toHaveBeenCalled()
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/forms' })
  })

  it('edits fields and saves a pending form with duplicate submit protection', async () => {
    const form = makeForm({
      title: 'Original title',
      description: 'Original desc',
      fields: [
        makeField({ id: 'fld1', label: 'First', type: 'text', required: false, options: [] }),
        makeField({ id: '', label: 'Second', type: 'select', required: true, options: ['A', 'B'] }),
      ],
    })
    mocks.loaderData.form = form
    const pendingSave = deferred<void>()
    mocks.saveLocalForm.mockReturnValueOnce(pendingSave.promise)
    const view = render(<RouteComponent />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: /Edit/ }))
    expect(screen.getByRole('heading', { name: 'Edit form' })).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Form title')).toHaveValue('Original title')
    expect(screen.getByLabelText('description editor')).toHaveValue('Original desc')
    expect(screen.getByText('Options (one per line)')).toBeInTheDocument()
    const questionInputs = screen.getAllByPlaceholderText('Question')
    expect(questionInputs[0]).toHaveValue('First')
    expect(questionInputs[1]).toHaveValue('Second')

    fireEvent.change(screen.getByPlaceholderText('Form title'), {
      target: { value: '  Updated title  ' },
    })
    fireEvent.change(screen.getByLabelText('description editor'), {
      target: { value: 'Updated desc' },
    })
    fireEvent.change(questionInputs[0], { target: { value: 'Updated first' } })
    const selects = screen.getAllByRole('combobox')
    fireEvent.change(selects[0], { target: { value: 'checkbox' } })
    const checkboxes = screen.getAllByRole('checkbox')
    fireEvent.click(checkboxes[0])
    const optionsAreas = screen.getAllByLabelText(/Options \(one per line\)/)
    expect(optionsAreas).toHaveLength(2)
    fireEvent.change(optionsAreas[0], { target: { value: 'One\nTwo' } })
    fireEvent.change(optionsAreas[1], { target: { value: 'Alpha\nBeta, Gamma \n, ' } })

    fireEvent.click(screen.getByRole('button', { name: /Add question/ }))
    expect(screen.getAllByPlaceholderText('Question')).toHaveLength(3)
    expect(screen.getByText('3')).toBeInTheDocument()
    const removeButtons = screen.getAllByRole('button', { name: 'Remove question' })
    fireEvent.click(removeButtons[2])
    expect(screen.getAllByPlaceholderText('Question')).toHaveLength(2)

    fireEvent.click(screen.getByRole('button', { name: /Save form/ }))
    await flush()
    expect(screen.getByRole('button', { name: /Saving…/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    pendingSave.resolve()
    await flush()

    expect(mocks.saveLocalForm).toHaveBeenCalled()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('form', 'f1', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    expect(screen.getByRole('heading', { name: 'Updated title' })).toBeInTheDocument()
    expect(screen.getByText('Updated desc')).toBeInTheDocument()
    expect(screen.getByText('Updated first')).toBeInTheDocument()
    expect(screen.getByText('Second')).toBeInTheDocument()
    expect(screen.getByText('One · Two')).toBeInTheDocument()
    expect(screen.getByText('Alpha · Beta · Gamma')).toBeInTheDocument()
    expect(mocks.buildPendingFormUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'f1' }),
      expect.objectContaining({
        title: 'Updated title',
        description: 'Updated desc',
        detailFields: [
          {
            id: 'fld1',
            label: 'Updated first',
            type: 'checkbox',
            required: true,
            options: ['One', 'Two'],
          },
          {
            id: '',
            label: 'Second',
            type: 'select',
            required: true,
            options: ['Alpha', 'Beta', 'Gamma'],
          },
        ],
      }),
    )
    expect(mocks.overflowProps.title).toBe('  Updated title  ')
    view.unmount()
  })

  it('cancels editing from top and bottom cancel buttons and keeps draft title for overflow', async () => {
    const form = makeForm({ title: 'Cancel source' })
    mocks.loaderData.form = form
    const first = render(<RouteComponent />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: /Edit/ }))
    fireEvent.change(screen.getByPlaceholderText('Form title'), { target: { value: 'Draft title' } })
    fireEvent.click(screen.getByRole('button', { name: /Cancel editing/ }))
    expect(screen.getByRole('heading', { name: 'Cancel source' })).toBeInTheDocument()
    expect(mocks.overflowProps.title).toBe('Draft title')
    first.unmount()

    mocks.loaderData.form = form
    const second = render(<RouteComponent />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: /Edit/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('heading', { name: 'Cancel source' })).toBeInTheDocument()
    expect(mocks.overflowProps.title).toBe('Cancel source')
    second.unmount()
  })

  it('validates title, empty questions, choice options, and untitled fallback', async () => {
    const form = makeForm({
      title: '',
      fields: [
        makeField({ id: 't1', label: 'Plain', type: 'text', required: false, options: [] }),
        makeField({ id: 'c1', label: '  Choice  ', type: 'radio', required: false, options: [] }),
      ],
    })
    mocks.loaderData.form = form
    render(<RouteComponent />)
    await flush()
    expect(mocks.overflowProps.title).toBe('Untitled')
    fireEvent.click(screen.getByRole('button', { name: /Edit/ }))
    const titleInput = screen.getByPlaceholderText('Form title')
    fireEvent.change(titleInput, { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: /Save form/ }))
    expect(screen.getByText('Give the form a title')).toBeInTheDocument()
    expect(mocks.saveLocalForm).not.toHaveBeenCalled()

    fireEvent.change(titleInput, { target: { value: 'Valid title' } })
    let removeButtons = screen.getAllByRole('button', { name: 'Remove question' })
    fireEvent.click(removeButtons[0])
    removeButtons = screen.getAllByRole('button', { name: 'Remove question' })
    fireEvent.click(removeButtons[0])
    expect(screen.getByText('No questions yet.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Save form/ }))
    expect(screen.getByText('Add at least one question')).toBeInTheDocument()

    // add a valid non-choice and an invalid choice
    fireEvent.click(screen.getByRole('button', { name: /Add question/ }))
    fireEvent.click(screen.getByRole('button', { name: /Add question/ }))
    const questionInputs = screen.getAllByPlaceholderText('Question')
    fireEvent.change(questionInputs[0], { target: { value: 'Plain' } })
    fireEvent.change(questionInputs[1], { target: { value: '  Choice  ' } })
    fireEvent.change(screen.getAllByRole('combobox')[1], { target: { value: 'radio' } })
    fireEvent.click(screen.getByRole('button', { name: /Save form/ }))
    expect(screen.getByText('Add at least two options for "Choice"')).toBeInTheDocument()

    fireEvent.change(screen.getAllByLabelText(/Options \(one per line\)/)[0], {
      target: { value: 'Yes,No' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Save form/ }))
    await flush()
    expect(screen.getByRole('heading', { name: 'Valid title' })).toBeInTheDocument()
    expect(mocks.saveLocalForm).toHaveBeenCalled()
  })
})
