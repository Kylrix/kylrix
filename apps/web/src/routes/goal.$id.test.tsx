// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loaderData: { signedIn: false, goal: null as any, comments: [] as unknown[] },
  getPublicGoal: vi.fn(),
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
}))

vi.mock('../server/comments', () => ({
  listObjectComments: mocks.listObjectComments,
}))

vi.mock('../server/goals', () => ({
  getPublicGoal: mocks.getPublicGoal,
}))

vi.mock('../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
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

vi.mock('../components/share/SharedWorkspaceBar', () => ({
  SharedWorkspaceBar: ({ objectType, signedIn, itemData }: Record<string, unknown>) => (
    <div data-testid="workspace-bar">
      {String(objectType)}:{String(signedIn)}:{JSON.stringify(itemData)}
    </div>
  ),
}))

vi.mock('../components/markdown/MarkdownContent', () => ({
  MarkdownContent: ({ content }: { content: string }) => <div data-testid="description">{content}</div>,
}))

import { Route } from './goal.$id'

const goal = (overrides: Record<string, unknown> = {}) => ({
  id: 'g1',
  title: 'Ship tests',
  description: 'Full coverage',
  status: 'todo',
  priority: 'medium',
  dueDate: null,
  tags: ['engineering'],
  ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.loaderData = { signedIn: false, goal: null, comments: [] }
  mocks.getCurrentSession.mockResolvedValue(null)
  mocks.getPublicGoal.mockResolvedValue(null)
  mocks.listObjectComments.mockResolvedValue([])
})

describe('shared goal route', () => {
  it('loads goal and comments with failure fallbacks', async () => {
    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    mocks.getPublicGoal.mockResolvedValueOnce(goal())
    mocks.listObjectComments.mockResolvedValueOnce([{ id: 'c1' }])
    await expect((Route as any).loader({ params: { id: 'g1' } })).resolves.toEqual({
      signedIn: true,
      goal: goal(),
      comments: [{ id: 'c1' }],
    })
    expect(mocks.listObjectComments).toHaveBeenCalledWith({
      data: { targetType: 'goal', targetId: 'g1' },
    })

    mocks.getCurrentSession.mockRejectedValueOnce(new Error('no session'))
    mocks.getPublicGoal.mockResolvedValueOnce(goal({ id: 'g2' }))
    mocks.listObjectComments.mockRejectedValueOnce(new Error('comments'))
    await expect((Route as any).loader({ params: { id: 'g2' } })).resolves.toEqual({
      signedIn: false,
      goal: goal({ id: 'g2' }),
      comments: [],
    })

    mocks.getPublicGoal.mockRejectedValueOnce(new Error('hidden'))
    mocks.listObjectComments.mockClear()
    await expect((Route as any).loader({ params: { id: 'g3' } })).resolves.toEqual({
      signedIn: false,
      goal: null,
      comments: [],
    })
    expect(mocks.listObjectComments).not.toHaveBeenCalled()
  })

  it('builds metadata with goal title or fallback', () => {
    expect((Route as any).head({ loaderData: undefined, params: { id: 'g1' } })).toEqual({
      head: {
        title: 'Shared goal · Kylrix',
        description: 'A shared goal on Kylrix.',
        path: '/goal/g1',
        image: { image: { kind: 'goal', id: 'g1' } },
        imageAlt: 'Shared goal',
        type: 'article',
      },
    })

    expect(
      (Route as any).head({
        loaderData: { goal: goal({ title: '', description: 'Details' }) },
        params: { id: 'g2' },
      }).head,
    ).toEqual({
      title: 'Shared goal · Kylrix',
      description: 'Details',
      path: '/goal/g2',
      image: { image: { kind: 'goal', id: 'g2' } },
      imageAlt: 'Shared goal',
      type: 'article',
    })
  })

  it('renders unavailable goals', () => {
    const Page = (Route as any).component as () => ReactNode
    render(<Page />)
    expect(screen.getByTestId('shell')).toHaveAttribute('data-signed-in', 'false')
    expect(screen.getByText('This goal is not available')).toBeInTheDocument()
    expect(screen.queryByTestId('comments')).not.toBeInTheDocument()
  })

  it('renders goal details, tags, and fallbacks', () => {
    const Page = (Route as any).component as () => ReactNode
    mocks.loaderData = {
      signedIn: true,
      goal: goal({
        status: 'in_progress',
        priority: 'urgent',
        dueDate: '2024-05-05',
        tags: ['one', 'two'],
      }),
      comments: [{ id: 'c1' }],
    }
    const first = render(<Page />)
    expect(screen.getByTestId('workspace-bar')).toHaveTextContent(
      'goal:true:{"id":"g1","title":"Ship tests","description":"Full coverage","status":"In progress","priority":"urgent","dueDate":"date:2024-05-05","fields":[{"label":"Tag","value":"one"},{"label":"Tag","value":"two"}]}',
    )
    expect(screen.getByText('In progress')).toBeInTheDocument()
    expect(screen.getByText('Urgent priority')).toBeInTheDocument()
    expect(screen.getAllByText(/date:2024-05-05/).length).toBeGreaterThan(0)
    expect(screen.getByTestId('description')).toHaveTextContent('Full coverage')
    expect(screen.getByText('#one')).toBeInTheDocument()
    expect(screen.getByText('#two')).toBeInTheDocument()
    expect(screen.getByTestId('comments')).toHaveTextContent('goal:g1:true:1')
    first.unmount()

    mocks.loaderData = {
      signedIn: false,
      goal: goal({
        status: 'mystery',
        priority: 'unknown',
        description: '',
        dueDate: null,
        tags: [],
      }),
      comments: [],
    }
    const second = render(<Page />)
    expect(screen.getByText('mystery')).toBeInTheDocument()
    expect(screen.getByText('Unknown priority')).toBeInTheDocument()
    expect(screen.getByText('No description was added to this goal.')).toBeInTheDocument()
    expect(screen.queryByText(/Due /)).not.toBeInTheDocument()
    expect(second.container.querySelector('#one')).toBeNull()

    for (const status of ['done', 'blocked', 'cancelled']) {
      mocks.loaderData = {
        signedIn: false,
        goal: goal({ status, priority: 'low' }),
        comments: [],
      }
      render(<Page />)
    }
  })
})
