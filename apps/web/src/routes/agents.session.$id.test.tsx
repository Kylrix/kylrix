// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loaderData: { signedIn: false, session: null as any, comments: [] as unknown[] },
  getPublicAgentSession: vi.fn(),
  listObjectComments: vi.fn(),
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
  getPublicAgentSession: mocks.getPublicAgentSession,
}))

vi.mock('../server/comments', () => ({
  listObjectComments: mocks.listObjectComments,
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

vi.mock('../components/comments/ObjectComments', () => ({
  ObjectComments: ({ targetType, targetId, signedIn, comments }: Record<string, unknown>) => (
    <div data-testid="comments">
      {String(targetType)}:{String(targetId)}:{String(signedIn)}:{(comments as unknown[]).length}
    </div>
  ),
}))

vi.mock('../components/markdown/MarkdownContent', () => ({
  MarkdownContent: ({ content }: { content: string }) => <span data-testid="markdown">{content}</span>,
}))

import { Route } from './agents.session.$id'

const session = (overrides: Record<string, unknown> = {}) => ({
  id: 's1',
  title: 'Shared title',
  updatedAt: '2024-01-01',
  messages: [
    { id: 'm1', role: 'user', content: 'Hello', author: null },
    { id: 'm2', role: 'assistant', content: 'Hi there', author: null },
  ],
  ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.loaderData = { signedIn: false, session: null, comments: [] }
  mocks.getCurrentSession.mockResolvedValue(null)
  mocks.getPublicAgentSession.mockResolvedValue(null)
  mocks.listObjectComments.mockResolvedValue([])
})

describe('public agent session route', () => {
  it('loads comments only when the session is public and handles failures', async () => {
    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    mocks.getPublicAgentSession.mockResolvedValueOnce(session())
    mocks.listObjectComments.mockResolvedValueOnce([{ id: 'c1' }])
    await expect((Route as any).loader({ params: { id: 's1' } })).resolves.toEqual({
      signedIn: true,
      session: session(),
      comments: [{ id: 'c1' }],
    })
    expect(mocks.listObjectComments).toHaveBeenCalledWith({
      data: { targetType: 'agent_session', targetId: 's1' },
    })

    mocks.getCurrentSession.mockRejectedValueOnce(new Error('no session'))
    mocks.getPublicAgentSession.mockResolvedValueOnce(session({ id: 's2' }))
    mocks.listObjectComments.mockRejectedValueOnce(new Error('comments'))
    await expect((Route as any).loader({ params: { id: 's2' } })).resolves.toEqual({
      signedIn: false,
      session: session({ id: 's2' }),
      comments: [],
    })

    mocks.getCurrentSession.mockResolvedValueOnce(null)
    mocks.getPublicAgentSession.mockRejectedValueOnce(new Error('hidden'))
    mocks.listObjectComments.mockClear()
    await expect((Route as any).loader({ params: { id: 's3' } })).resolves.toEqual({
      signedIn: false,
      session: null,
      comments: [],
    })
    expect(mocks.listObjectComments).not.toHaveBeenCalled()
  })

  it('builds metadata from assistant messages, user messages, or fallbacks', () => {
    let result = (Route as any).head({
      loaderData: undefined,
      params: { id: 's1' },
    })
    expect(result.head).toEqual({
      title: 'Shared chat · Kylrix',
      description: 'A shared conversation with Kylie on Kylrix.',
      path: '/agents/session/s1',
      image: { image: { kind: 'agent-session', id: 's1', version: undefined } },
      imageAlt: 'Shared chat',
      type: 'article',
    })

    result = (Route as any).head({
      loaderData: {
        session: session({
          title: '',
          updatedAt: undefined,
          messages: [
            { id: 'a1', role: 'assistant', content: 'enc:secret' },
            { id: 'a2', role: 'assistant', content: 'Assistant text' },
            { id: 'u1', role: 'user', content: 'User text' },
          ],
        }),
      },
      params: { id: 's2' },
    })
    expect(result.head.title).toBe('Shared chat · Kylrix')
    expect(result.head.description).toBe('Assistant text')
    expect(result.head.image).toEqual({
      image: { kind: 'agent-session', id: 's2', version: undefined },
    })

    result = (Route as any).head({
      loaderData: {
        session: session({
          messages: [
            { id: 'a1', role: 'assistant', content: 'enc:secret' },
            { id: 'u1', role: 'user', content: 'User text' },
          ],
        }),
      },
      params: { id: 's3' },
    })
    expect(result.head.description).toBe('User text')

    result = (Route as any).head({
      loaderData: {
        session: session({
          messages: [{ id: 'u1', role: 'user', content: 'enc:secret' }],
        }),
      },
      params: { id: 's4' },
    })
    expect(result.head.description).toBe('A shared conversation with Kylie on Kylrix.')
  })

  it('renders the unavailable state', () => {
    const Page = (Route as any).component as () => ReactNode
    render(<Page />)
    expect(screen.getByText('This chat is not public')).toBeInTheDocument()
    expect(screen.queryByTestId('comments')).not.toBeInTheDocument()
  })

  it('renders empty and populated conversations', () => {
    const Page = (Route as any).component as () => ReactNode
    mocks.loaderData = {
      signedIn: true,
      session: session({ messages: [], updatedAt: '' }),
      comments: [],
    }
    const first = render(<Page />)
    expect(screen.getByText('This shared chat has no messages yet.')).toBeInTheDocument()
    expect(screen.queryByText(/Updated/)).not.toBeInTheDocument()
    expect(screen.getByTestId('comments')).toHaveTextContent('agent_session:s1:true:0')
    first.unmount()

    mocks.loaderData = {
      signedIn: false,
      session: session({
        updatedAt: '2024-03-03',
        messages: [{ id: 'm1', role: 'assistant', content: 'enc:secret' }],
      }),
      comments: [{ id: 'c1' }, { id: 'c2' }],
    }
    const second = render(<Page />)
    expect(screen.getByText('1 message')).toBeInTheDocument()
    expect(screen.getByText(/date:2024-03-03/)).toBeInTheDocument()
    expect(screen.getByText('assistant')).toBeInTheDocument()
    expect(screen.getByText('Encrypted message')).toBeInTheDocument()
    expect(screen.getByTestId('comments')).toHaveTextContent('agent_session:s1:false:2')
    second.unmount()

    mocks.loaderData = {
      signedIn: false,
      session: session({
        updatedAt: '2024-04-04',
        messages: [
          { id: 'm1', role: 'user', content: 'User plain' },
          { id: 'm2', role: 'assistant', content: 'Assistant plain' },
        ],
      }),
      comments: [],
    }
    render(<Page />)
    expect(screen.getByText('2 messages')).toBeInTheDocument()
    expect(screen.getAllByTestId('markdown').map((el) => el.textContent)).toEqual([
      'User plain',
      'Assistant plain',
    ])
    expect(screen.queryByText('Encrypted message')).not.toBeInTheDocument()
  })
})
