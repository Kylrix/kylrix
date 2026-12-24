// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const RouteComponent = (Route as any).component

const mocks = vi.hoisted(() => ({
  shellState: null as { user?: { id: string } | null } | null,
  shellUser: null as { id: string } | null,
  collection: { rows: [] as Array<Record<string, unknown>>, offline: false },
  localIdeas: [] as Array<Record<string, unknown>>,
  localGoals: [] as Array<Record<string, unknown>>,
  cachedIdeas: [] as Array<Record<string, unknown>>,
  cachedGoals: [] as Array<Record<string, unknown>>,
  getCurrentSession: vi.fn(),
  listTags: vi.fn(),
  useLocalFirstCollection: vi.fn(),
  useLocalRows: vi.fn(),
  useCachedRows: vi.fn(),
  useShellSession: vi.fn(),
  openMenu: vi.fn(),
  openSearch: vi.fn(),
  staticPageHead: vi.fn((key: string) => ({ kind: 'head', key })),
  colorForTag: vi.fn((tag: string) => `color:${tag}`),
}))

const loaderData = vi.hoisted(() => ({
  current: {
    signedIn: false,
    tags: [] as Array<Record<string, unknown>>,
    offline: false,
    fromServer: false,
  },
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({
    path,
    ...config,
    useLoaderData: () => loaderData.current,
  }),
}))

vi.mock('../lib/site-meta', () => ({
  staticPageHead: mocks.staticPageHead,
}))

vi.mock('../components/shell/PageHeader', () => ({
  PageHeader: ({ title, description }: { title: string; description: string }) => (
    <div>
      <h1>{title}</h1>
      <p>{description}</p>
    </div>
  ),
  EmptyState: ({
    title,
    description,
    action,
  }: {
    title: string
    description: string
    action?: ReactNode
  }) => (
    <div data-testid="empty-state">
      <h2>{title}</h2>
      <p>{description}</p>
      {action}
    </div>
  ),
}))

vi.mock('../components/auth/SignInButton', () => ({
  SignInButton: () => <button type="button">Sign in</button>,
}))

vi.mock('../components/context-menu/ContextMenuTarget', () => ({
  ContextMenuTarget: ({
    children,
    onMenu,
    onClick,
    onKeyDown,
    role,
    tabIndex,
    className,
  }: {
    children: ReactNode
    onMenu: () => void
    onClick: () => void
    onKeyDown: (event: React.KeyboardEvent) => void
    role: string
    tabIndex: number
    className: string
  }) => (
    <div
      role={role}
      tabIndex={tabIndex}
      className={className}
      data-testid="tag-card"
      onContextMenu={(event) => {
        event.preventDefault()
        onMenu()
      }}
      onClick={onClick}
      onKeyDown={onKeyDown}
    >
      {children}
    </div>
  ),
}))

vi.mock('../components/context-menu/ContextMenuProvider', () => ({
  useContextMenu: () => ({ openMenu: mocks.openMenu }),
}))

vi.mock('../components/objects/ObjectCardMeta', () => ({
  colorForTag: mocks.colorForTag,
}))

vi.mock('../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))

vi.mock('../server/tags', () => ({
  listTags: mocks.listTags,
}))

vi.mock('../lib/local-first/collection', () => ({
  useLocalFirstCollection: mocks.useLocalFirstCollection,
}))

vi.mock('../lib/local-first/hooks', () => ({
  useLocalRows: mocks.useLocalRows,
  useCachedRows: mocks.useCachedRows,
}))

vi.mock('../components/shell/ShellSessionProvider', () => ({
  useShellSession: mocks.useShellSession,
}))

vi.mock('../lib/local-first/shell-store', () => ({
  getShellState: () => mocks.shellState,
}))

vi.mock('../lib/search/open-search', () => ({
  openSearch: mocks.openSearch,
}))

import { Route } from './_app.tags'

beforeEach(() => {
  vi.resetAllMocks()
  mocks.shellState = null
  mocks.shellUser = { id: 'u1' }
  mocks.collection = { rows: [], offline: false }
  mocks.localIdeas = []
  mocks.localGoals = []
  mocks.cachedIdeas = []
  mocks.cachedGoals = []
  loaderData.current = {
    signedIn: false,
    tags: [],
    offline: false,
    fromServer: false,
  }
  mocks.getCurrentSession.mockResolvedValue({ id: 'u1' })
  mocks.listTags.mockResolvedValue([{ tag: 'Remote', ideas: 1, goals: 0, total: 1 }])
  mocks.useLocalFirstCollection.mockImplementation(() => mocks.collection)
  mocks.useLocalRows.mockImplementation((kind: string) =>
    kind === 'idea' ? { rows: mocks.localIdeas } : { rows: mocks.localGoals },
  )
  mocks.useCachedRows.mockImplementation((kind: string) =>
    kind === 'ideas' ? mocks.cachedIdeas : mocks.cachedGoals,
  )
  mocks.useShellSession.mockImplementation(() => ({ user: mocks.shellUser }))
  mocks.openMenu.mockImplementation(() => undefined)
  mocks.openSearch.mockImplementation(() => undefined)
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
  })
})

describe('tags route loader', () => {
  it('returns shell data in the browser without server calls', async () => {
    expect((Route as any).head()).toEqual({ kind: 'head', key: 'tags' })
    await expect((Route as any).loader()).resolves.toEqual({
      signedIn: false,
      tags: [],
      offline: false,
      fromServer: false,
    })
    expect(mocks.getCurrentSession).not.toHaveBeenCalled()

    mocks.shellState = { user: { id: 'u1' } }
    await expect((Route as any).loader()).resolves.toMatchObject({ signedIn: true })
  })

  it('loads session and tags on the server and falls back offline on failure', async () => {
    const originalWindow = globalThis.window
    vi.stubGlobal('window', undefined)
    try {
      await expect((Route as any).loader()).resolves.toEqual({
        signedIn: true,
        tags: [{ tag: 'Remote', ideas: 1, goals: 0, total: 1 }],
        offline: false,
        fromServer: true,
      })
      expect(mocks.listTags).toHaveBeenCalled()

      mocks.getCurrentSession.mockResolvedValueOnce(null)
      await expect((Route as any).loader()).resolves.toMatchObject({ signedIn: false })

      mocks.listTags.mockRejectedValueOnce(new Error('down'))
      await expect((Route as any).loader()).resolves.toEqual({
        signedIn: false,
        tags: [],
        offline: true,
        fromServer: false,
      })
    } finally {
      vi.stubGlobal('window', originalWindow)
    }
  })
})

describe('tags page', () => {
  it('renders empty state with sign-in action when signed out', async () => {
    mocks.shellUser = null
    render(<RouteComponent />)
    expect(screen.getByText('Tags')).toBeInTheDocument()
    expect(screen.getByText('No tags yet')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
    expect(mocks.useLocalFirstCollection).toHaveBeenCalledWith(
      expect.objectContaining({
        cacheName: 'tags',
        enabled: false,
      }),
    )
    const options = mocks.useLocalFirstCollection.mock.calls[0][0] as {
      fetchRemote: () => Promise<unknown>
    }
    await expect(options.fetchRemote()).resolves.toEqual([
      { tag: 'Remote', ideas: 1, goals: 0, total: 1 },
    ])
  })

  it('renders empty state without sign-in button when signed in', () => {
    mocks.shellUser = { id: 'u1' }
    render(<RouteComponent />)
    expect(screen.getByText('No tags yet')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sign in' })).not.toBeInTheDocument()
  })

  it('aggregates local tags when signed in and merges with remote tags', () => {
    mocks.shellUser = { id: 'u1' }
    mocks.collection = {
      rows: [
        { tag: 'Alpha', ideas: 2, goals: 1, total: 3 },
        { tag: 'Gamma', ideas: 0, goals: 2, total: 2 },
      ],
      offline: false,
    }
    mocks.localIdeas = [
      { id: 'i1', tags: [' alpha ', '', 'Beta', 'beta'] },
      { id: 'i2', tags: ['Gamma'] },
    ]
    mocks.localGoals = [{ id: 'g1', tags: ['alpha'] }]
    render(<RouteComponent />)

    const cards = screen.getAllByTestId('tag-card')
    expect(cards).toHaveLength(3)
    expect(within(cards[0]).getByText('#Alpha')).toBeInTheDocument()
    expect(within(cards[0]).getByText('5 items')).toBeInTheDocument()
    expect(within(cards[0]).getByText('3 ideas')).toBeInTheDocument()
    expect(within(cards[0]).getByText('2 goals')).toBeInTheDocument()
    expect(within(cards[1]).getByText('#Gamma')).toBeInTheDocument()
    expect(within(cards[1]).getByText('3 items')).toBeInTheDocument()
    expect(within(cards[2]).getByText('#Beta')).toBeInTheDocument()
    expect(within(cards[2]).getByText('2 items')).toBeInTheDocument()
    expect(within(cards[2]).getByText('2 ideas')).toBeInTheDocument()
  })

  it('merges cached and local rows by id when signed out or offline', () => {
    mocks.shellUser = null
    mocks.cachedIdeas = [
      { id: 'i1', tags: ['CachedOnly'] },
      { id: 'i2', tags: ['Overridden'] },
    ]
    mocks.localIdeas = [{ id: 'i2', tags: ['Fresh'] }]
    mocks.cachedGoals = [{ id: 'g1', tags: ['GoalCached'] }]
    mocks.localGoals = [{ id: 'g2', tags: ['GoalLocal'] }]
    render(<RouteComponent />)
    expect(screen.getByText('#CachedOnly')).toBeInTheDocument()
    expect(screen.getByText('#Fresh')).toBeInTheDocument()
    expect(screen.queryByText('#Overridden')).not.toBeInTheDocument()
    expect(screen.getByText('#GoalCached')).toBeInTheDocument()
    expect(screen.getByText('#GoalLocal')).toBeInTheDocument()
    expect(screen.getAllByText('1 item').length).toBeGreaterThan(0)
    expect(screen.getAllByText('1 idea').length).toBeGreaterThan(0)
    expect(screen.getAllByText('1 goal').length).toBeGreaterThan(0)

    // Signed in but offline also uses cached rows.
    mocks.shellUser = { id: 'u1' }
    mocks.collection = { rows: [], offline: true }
    render(<RouteComponent />)
    expect(screen.getAllByText('#CachedOnly').length).toBe(2)
  })

  it('handles card clicks, keyboard navigation, context menu actions, and clipboard copy', () => {
    mocks.shellUser = { id: 'u1' }
    mocks.localIdeas = [{ id: 'i1', tags: ['Work'] }]
    render(<RouteComponent />)
    const card = screen.getByTestId('tag-card')
    const writeText = (navigator.clipboard as unknown as { writeText: ReturnType<typeof vi.fn> })
      .writeText

    fireEvent.click(card)
    expect(mocks.openSearch).toHaveBeenCalledWith('Work')

    fireEvent.keyDown(card, { key: 'a' })
    expect(mocks.openSearch).toHaveBeenCalledTimes(1)

    fireEvent.keyDown(card, { key: 'Enter' })
    expect(mocks.openSearch).toHaveBeenCalledTimes(2)

    fireEvent.keyDown(card, { key: ' ' })
    expect(mocks.openSearch).toHaveBeenCalledTimes(3)

    fireEvent.contextMenu(card)
    expect(mocks.openMenu).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Tag: #Work' }),
    )
    const menu = mocks.openMenu.mock.calls[0][0] as {
      items: Array<{ label: string; icon: unknown; onClick: () => void }>
    }
    expect(menu.items.map((item) => item.label)).toEqual([
      'Search tagged items',
      'Copy tag name',
    ])
    menu.items[0].onClick()
    expect(mocks.openSearch).toHaveBeenCalledTimes(4)
    menu.items[1].onClick()
    expect(writeText).toHaveBeenCalledWith('Work')
  })
})
