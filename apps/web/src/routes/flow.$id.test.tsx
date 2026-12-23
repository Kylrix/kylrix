// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loaderData: { signedIn: false, flow: null as any, comments: [] as unknown[] },
  getPublicFlow: vi.fn(),
  listObjectComments: vi.fn(),
  getCurrentSession: vi.fn(),
  installFlow: vi.fn(),
  invalidate: vi.fn(),
  openLogin: vi.fn(),
  pageHead: vi.fn((options: unknown) => ({ head: options })),
  ogImageUrl: vi.fn((options: unknown) => ({ image: options })),
  plainExcerpt: vi.fn((text: string | undefined, fallback: string, max: number) =>
    text ? text.slice(0, max) : fallback,
  ),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (options: Record<string, unknown>) => ({
    path,
    ...options,
    useLoaderData: () => mocks.loaderData,
  }),
  Link: ({ to, params, children, ...rest }: {
    to: string
    params?: { id?: string }
    children: ReactNode
    [key: string]: unknown
  }) => (
    <a href={params?.id ? `${to}/${params.id}` : to} {...rest}>
      {children}
    </a>
  ),
  useRouter: () => ({ invalidate: mocks.invalidate }),
}))

vi.mock('../lib/site-meta', () => ({
  ogImageUrl: mocks.ogImageUrl,
  pageHead: mocks.pageHead,
  plainExcerpt: mocks.plainExcerpt,
}))

vi.mock('../server/comments', () => ({
  listObjectComments: mocks.listObjectComments,
}))

vi.mock('../server/flows', () => ({
  getPublicFlow: mocks.getPublicFlow,
  installFlow: mocks.installFlow,
}))

vi.mock('../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))

vi.mock('../components/auth/LoginDrawerProvider', () => ({
  useLoginDrawer: () => ({ open: mocks.openLogin }),
}))

vi.mock('../components/comments/ObjectComments', () => ({
  ObjectComments: ({ targetType, targetId, signedIn, comments }: Record<string, unknown>) => (
    <div data-testid="comments">
      {String(targetType)}:{String(targetId)}:{String(signedIn)}:{(comments as unknown[]).length}
    </div>
  ),
}))

vi.mock('../components/share/SharedPageShell', () => ({
  SharedPageShell: ({ signedIn, children }: { signedIn: boolean; children: ReactNode }) => (
    <div data-testid="shell" data-signed-in={String(signedIn)}>
      {children}
    </div>
  ),
  SharedUnavailable: ({
    title,
    description,
    icon,
  }: {
    title: string
    description: string
    icon: ReactNode
  }) => (
    <div data-testid="unavailable">
      {icon}
      <h1>{title}</h1>
      <p>{description}</p>
    </div>
  ),
}))

vi.mock('../components/markdown/MarkdownContent', () => ({
  MarkdownContent: ({ content }: { content: string }) => <div data-testid="markdown">{content}</div>,
}))

import { Route } from './flow.$id'

const flow = (overrides: Record<string, unknown> = {}) => ({
  id: 'f1',
  name: 'Deploy flow',
  description: 'Automates deploys',
  kind: 'install',
  version: 2,
  stepCount: 2,
  triggerCount: 2,
  installCount: 2,
  isOwner: true,
  triggers: [{ title: 'Webhook', detail: 'Trigger detail' }],
  steps: [{ title: 'Notify', detail: 'Step detail' }],
  ...overrides,
})

const originalClipboard = navigator.clipboard

beforeEach(() => {
  vi.clearAllMocks()
  vi.useRealTimers()
  mocks.loaderData = { signedIn: false, flow: null, comments: [] }
  mocks.getCurrentSession.mockResolvedValue(null)
  mocks.getPublicFlow.mockResolvedValue(null)
  mocks.listObjectComments.mockResolvedValue([])
  mocks.installFlow.mockResolvedValue({ installed: true })
  mocks.invalidate.mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
  })
})

afterEach(() => {
  vi.useRealTimers()
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: originalClipboard,
  })
})

describe('public flow route', () => {
  it('loads flow and comments with failure fallbacks', async () => {
    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    mocks.getPublicFlow.mockResolvedValueOnce(flow())
    mocks.listObjectComments.mockResolvedValueOnce([{ id: 'c1' }])
    await expect((Route as any).loader({ params: { id: 'f1' } })).resolves.toEqual({
      signedIn: true,
      flow: flow(),
      comments: [{ id: 'c1' }],
    })
    expect(mocks.listObjectComments).toHaveBeenCalledWith({
      data: { targetType: 'flow', targetId: 'f1' },
    })

    mocks.getCurrentSession.mockRejectedValueOnce(new Error('session'))
    mocks.getPublicFlow.mockResolvedValueOnce(flow({ id: 'f2' }))
    mocks.listObjectComments.mockRejectedValueOnce(new Error('comments'))
    await expect((Route as any).loader({ params: { id: 'f2' } })).resolves.toEqual({
      signedIn: false,
      flow: flow({ id: 'f2' }),
      comments: [],
    })

    mocks.getPublicFlow.mockRejectedValueOnce(new Error('hidden'))
    mocks.listObjectComments.mockClear()
    await expect((Route as any).loader({ params: { id: 'f3' } })).resolves.toEqual({
      signedIn: false,
      flow: null,
      comments: [],
    })
    expect(mocks.listObjectComments).not.toHaveBeenCalled()
  })

  it('builds metadata with version and fallbacks', () => {
    expect((Route as any).head({ loaderData: undefined, params: { id: 'f1' } })).toEqual({
      head: {
        title: 'Shared flow · Kylrix',
        description: 'A public automation flow on Kylrix.',
        path: '/flow/f1',
        image: { image: { kind: 'flow', id: 'f1', version: null } },
        imageAlt: 'Shared flow',
        type: 'article',
      },
    })

    expect(
      (Route as any).head({
        loaderData: { flow: flow({ name: '', version: 3, description: 'Flow body' }) },
        params: { id: 'f2' },
      }).head,
    ).toEqual({
      title: 'Shared flow · Kylrix',
      description: 'Flow body',
      path: '/flow/f2',
      image: { image: { kind: 'flow', id: 'f2', version: '3' } },
      imageAlt: 'Shared flow',
      type: 'article',
    })

    expect(
      (Route as any).head({
        loaderData: { flow: flow({ version: 0 }) },
        params: { id: 'f3' },
      }).head.image,
    ).toEqual({ image: { kind: 'flow', id: 'f3', version: null } })
  })

  it('renders unavailable flows', () => {
    const Page = (Route as any).component as () => ReactNode
    render(<Page />)
    expect(screen.getByText('This flow is not public')).toBeInTheDocument()
    expect(screen.queryByTestId('comments')).not.toBeInTheDocument()
  })

  it('renders full flow details, owner controls, triggers, and steps', () => {
    mocks.loaderData = { signedIn: true, flow: flow(), comments: [{ id: 'c1' }] }
    const Page = (Route as any).component as () => ReactNode
    render(<Page />)
    expect(screen.getByText('install · v2')).toBeInTheDocument()
    expect(screen.getByText('Deploy flow')).toBeInTheDocument()
    expect(screen.getByText('Install flow')).toBeInTheDocument()
    expect(screen.getByText('2 steps')).toBeInTheDocument()
    expect(screen.getByText('2 triggers')).toBeInTheDocument()
    expect(screen.getByText('2 installs')).toBeInTheDocument()
    expect(screen.getAllByTestId('markdown').map((el) => el.textContent)).toEqual([
      'Automates deploys',
      'Trigger detail',
      'Step detail',
    ])
    expect(screen.getByRole('link', { name: /Manage/ })).toHaveAttribute('href', '/flows/$id/f1')
    expect(screen.getByTestId('comments')).toHaveTextContent('flow:f1:true:1')
  })

  it('renders singular counts, minimal content, and no sections when empty', () => {
    mocks.loaderData = {
      signedIn: false,
      flow: flow({
        name: '',
        description: '',
        stepCount: 1,
        triggerCount: 1,
        installCount: 1,
        isOwner: false,
        triggers: [{ title: 'Trigger', detail: '' }],
        steps: [{ title: 'Step', detail: '' }],
      }),
      comments: [],
    }
    const Page = (Route as any).component as () => ReactNode
    const first = render(<Page />)
    expect(screen.getByText('Untitled flow')).toBeInTheDocument()
    expect(screen.getByText('1 step')).toBeInTheDocument()
    expect(screen.getByText('1 trigger')).toBeInTheDocument()
    expect(screen.getByText('1 install')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Manage/ })).not.toBeInTheDocument()
    expect(screen.queryByTestId('markdown')).not.toBeInTheDocument()
    first.unmount()

    mocks.loaderData = {
      signedIn: false,
      flow: flow({ triggers: [], steps: [] }),
      comments: [],
    }
    render(<Page />)
    expect(screen.queryByText('Triggers')).not.toBeInTheDocument()
    expect(screen.queryByText('Steps')).not.toBeInTheDocument()
  })

  it('opens the login drawer when signed-out users install', async () => {
    mocks.loaderData = { signedIn: false, flow: flow(), comments: [] }
    const Page = (Route as any).component as () => ReactNode
    render(<Page />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Install flow/ }))
      await Promise.resolve()
    })
    expect(mocks.openLogin).toHaveBeenCalledTimes(1)
    expect(mocks.installFlow).not.toHaveBeenCalled()
  })

  it('installs flows once, invalidates the router, and copies links', async () => {
    vi.useFakeTimers()
    let resolveInstall!: (value: unknown) => void
    mocks.installFlow.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveInstall = resolve
      }),
    )
    mocks.loaderData = { signedIn: true, flow: flow(), comments: [] }
    const Page = (Route as any).component as () => ReactNode
    render(<Page />)
    const installButton = screen.getByRole('button', { name: /Install flow/ })
    fireEvent.click(installButton)
    expect(mocks.installFlow).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: /Installing…/ })).toBeDisabled()

    await act(async () => {
      resolveInstall({ installed: true })
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.invalidate).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: /Installed/ })).toBeDisabled()

    const shareButton = screen.getByRole('button', { name: /Share/ })
    await act(async () => {
      fireEvent.click(shareButton)
      await Promise.resolve()
    })
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(window.location.href)
    expect(screen.getByRole('button', { name: /Link copied/ })).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(1600)
    })
    expect(screen.getByRole('button', { name: /Share/ })).toBeInTheDocument()
  })

  it('handles install errors, false install results, and clipboard failures', async () => {
    mocks.loaderData = { signedIn: true, flow: flow(), comments: [] }
    const Page = (Route as any).component as () => ReactNode

    mocks.installFlow.mockRejectedValueOnce(new Error('Install exploded'))
    const first = render(<Page />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Install flow/ }))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByText('Install exploded')).toBeInTheDocument()

    mocks.installFlow.mockRejectedValueOnce('bad')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Install flow/ }))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByText('Could not install this flow')).toBeInTheDocument()
    first.unmount()

    mocks.installFlow.mockResolvedValueOnce(undefined)
    const second = render(<Page />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Install flow/ }))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByRole('button', { name: /Install flow/ })).not.toBeDisabled()

    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Share/ }))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByText('Could not copy the link')).toBeInTheDocument()
    second.unmount()
  })

  it('renders with an empty share URL during server rendering', () => {
    mocks.loaderData = { signedIn: false, flow: flow(), comments: [] }
    const Page = (Route as any).component as () => ReactNode
    const originalWindow = globalThis.window
    vi.stubGlobal('window', undefined)
    try {
      expect(renderToString(<Page />)).toContain('Deploy flow')
    } finally {
      vi.stubGlobal('window', originalWindow)
    }
  })
})
