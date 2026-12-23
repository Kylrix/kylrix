// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loaderData: { signedIn: false, payload: null as any },
  getPublicAgentMessage: vi.fn(),
  getCurrentSession: vi.fn(),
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
  Link: ({ to, params, children }: { to: string; params?: { id: string }; children: ReactNode }) => (
    <a href={`${to}/${params?.id ?? ''}`}>{children}</a>
  ),
}))

vi.mock('../lib/site-meta', () => ({
  ogImageUrl: mocks.ogImageUrl,
  pageHead: mocks.pageHead,
  plainExcerpt: mocks.plainExcerpt,
}))

vi.mock('../lib/format', () => ({
  formatDateLabel: (value: string) => `date:${value}`,
  isCiphertext: (value: string) => value.startsWith('enc:'),
}))

vi.mock('../server/agents', () => ({
  getPublicAgentMessage: mocks.getPublicAgentMessage,
}))

vi.mock('../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))

vi.mock('../components/brand/Logo', () => ({
  Logo: ({ to }: { to: string }) => <a href={to}>logo</a>,
}))

vi.mock('../components/auth/SignInButton', () => ({
  SignInButton: ({ className }: { className?: string }) => (
    <button className={className}>Sign in</button>
  ),
}))

vi.mock('../components/markdown/MarkdownContent', () => ({
  MarkdownContent: ({ content }: { content: string }) => <span data-testid="markdown">{content}</span>,
}))

import { Route } from './agents.chat.$id'

const basePayload = (overrides: Record<string, unknown> = {}) => ({
  sessionId: 's1',
  sessionTitle: 'Chat title',
  sessionIsPublic: false,
  message: {
    id: 'm1',
    role: 'assistant',
    content: 'Hello world',
    author: 'Kylie',
    createdAt: '2024-01-01',
  },
  ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.loaderData = { signedIn: false, payload: null }
  mocks.getCurrentSession.mockResolvedValue(null)
  mocks.getPublicAgentMessage.mockResolvedValue(null)
})

describe('public agent chat route', () => {
  it('loads session and message with failure fallbacks', async () => {
    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    mocks.getPublicAgentMessage.mockResolvedValueOnce(basePayload())
    await expect((Route as any).loader({ params: { id: 'm1' } })).resolves.toEqual({
      signedIn: true,
      payload: basePayload(),
    })
    expect(mocks.getPublicAgentMessage).toHaveBeenCalledWith({ data: { id: 'm1' } })

    mocks.getCurrentSession.mockRejectedValueOnce(new Error('no session'))
    mocks.getPublicAgentMessage.mockRejectedValueOnce(new Error('missing'))
    await expect((Route as any).loader({ params: { id: 'm2' } })).resolves.toEqual({
      signedIn: false,
      payload: null,
    })
  })

  it('builds metadata for missing, encrypted, and titled messages', () => {
    expect(
      (Route as any).head({ loaderData: undefined, params: { id: 'a' } }),
    ).toEqual({
      head: {
        title: 'Shared message · Kylrix',
        description: 'A shared message from Kylrix.',
        path: '/agents/chat/a',
        image: { image: { kind: 'agent-message', id: 'a' } },
        imageAlt: 'Shared message',
        type: 'article',
      },
    })

    let result = (Route as any).head({
      loaderData: {
        payload: basePayload({
          sessionTitle: '',
          message: { content: 'enc:secret' },
        }),
      },
      params: { id: 'b' },
    })
    expect(result.head.title).toBe('Shared message · Kylrix')
    expect(result.head.description).toBe('A shared message from Kylrix.')

    result = (Route as any).head({
      loaderData: {
        payload: basePayload({
          message: { content: 'Plain content' },
        }),
      },
      params: { id: 'c' },
    })
    expect(result.head.title).toBe('Chat title · Kylrix')
    expect(result.head.description).toBe('Plain content')
  })

  it('renders inaccessible messages', () => {
    mocks.loaderData = { signedIn: false, payload: null }
    const Page = (Route as any).component as () => ReactNode
    render(<Page />)
    expect(screen.getByText('This message is not public')).toBeInTheDocument()
    expect(screen.queryByText('Shared message')).not.toBeInTheDocument()
  })

  it('renders assistant encrypted messages and user plain messages', () => {
    mocks.loaderData = {
      signedIn: true,
      payload: basePayload({
        message: {
          id: 'm1',
          role: 'assistant',
          content: 'enc:secret',
          author: 'Kylie',
          createdAt: '2024-01-01',
        },
        sessionIsPublic: true,
      }),
    }
    const Page = (Route as any).component as () => ReactNode
    const first = render(<Page />)
    expect(screen.getByText('Shared message')).toBeInTheDocument()
    expect(screen.getByText(/date:2024-01-01/)).toBeInTheDocument()
    expect(screen.getByText('assistant · Kylie')).toBeInTheDocument()
    expect(screen.getByText('Encrypted message')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Open the full conversation/ })).toHaveAttribute(
      'href',
      '/agents/session/$id/s1',
    )
    first.unmount()

    mocks.loaderData = {
      signedIn: false,
      payload: basePayload({
        message: {
          id: 'm2',
          role: 'user',
          content: 'Plain reply',
          author: null,
          createdAt: null,
        },
        sessionIsPublic: false,
      }),
    }
    render(<Page />)
    expect(screen.getByTestId('markdown')).toHaveTextContent('Plain reply')
    expect(screen.queryByText(/assistant/)).not.toBeInTheDocument()
    expect(screen.queryByText(/date:/)).not.toBeInTheDocument()
    expect(screen.queryByText('Open the full conversation')).not.toBeInTheDocument()
  })

  it('renders assistant plain messages without an author', () => {
    mocks.loaderData = {
      signedIn: false,
      payload: basePayload({
        message: {
          id: 'm3',
          role: 'assistant',
          content: 'Plain assistant',
          author: null,
          createdAt: '2024-02-02',
        },
      }),
    }
    const Page = (Route as any).component as () => ReactNode
    render(<Page />)
    expect(screen.getByText('assistant')).toBeInTheDocument()
    expect(screen.getByTestId('markdown')).toHaveTextContent('Plain assistant')
  })
})
