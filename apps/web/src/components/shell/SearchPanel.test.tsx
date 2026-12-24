// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  navigate: vi.fn((_options?: any) => Promise.resolve()),
  openDetail: vi.fn(),
  onClose: vi.fn(),
  onOpenAgent: vi.fn(),
  active: null as any,
  live: { results: [] as any[], loading: false } as { results: any[]; loading: boolean },
  lastLive: null as any,
  searchLocal: vi.fn((..._args: any[]) => [] as any[]),
  invalidateSearch: vi.fn(),
  hydrate: vi.fn(() => Promise.resolve()),
  subscribeLocal: vi.fn((_listener: () => void) => vi.fn()),
  readCacheEntry: vi.fn((_name: string) => Promise.resolve(null as any)),
  writeCache: vi.fn((_name: string, _rows: unknown) => Promise.resolve()),
  searchAll: vi.fn((_args: any) => Promise.resolve({ hits: [] as any[], hasMore: false })),
  listSearchUsers: vi.fn(() => Promise.resolve([] as any[])),
}))

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => mocks.navigate,
}))

vi.mock('../sidebar/object-sidebar-context', () => ({
  useObjectSidebar: () => ({ openDetail: mocks.openDetail }),
}))

vi.mock('../workspace/WorkspaceProvider', () => ({
  useWorkspace: () => ({ active: mocks.active }),
}))

vi.mock('../brand/Logo', () => ({
  LogoMark: () => <span data-testid="logo" />,
}))

vi.mock('../common/IdentityAvatar', () => ({
  IdentityAvatar: (props: any) => (
    <span data-testid="avatar">
      {props.displayName}|{props.username ?? ''}|{props.src ?? ''}
    </span>
  ),
}))

vi.mock('../../lib/offline/quick-search', () => ({
  invalidateLocalSearchIndex: mocks.invalidateSearch,
  searchLocalEverythingSync: mocks.searchLocal,
}))

vi.mock('../../lib/offline/store', () => ({
  hydrateOfflineMemory: mocks.hydrate,
  readCacheEntry: mocks.readCacheEntry,
  subscribeLocalChanges: mocks.subscribeLocal,
  writeCache: mocks.writeCache,
}))

vi.mock('../../lib/local-first/user-search', () => ({
  useLiveUserSearch: (query: string, options: any) => {
    mocks.lastLive = { query, options }
    return mocks.live
  },
}))

vi.mock('../../server/search', () => ({
  listSearchUsers: mocks.listSearchUsers,
  searchAll: mocks.searchAll,
}))

vi.mock('../../server/user-search', () => ({
  listSearchUsers: mocks.listSearchUsers,
}))

import { NativeSidebarHost, NativeSidebarProvider } from '../sidebar/NativeSidebar'
import { SearchPanel } from './SearchPanel'

let rafQueue: FrameRequestCallback[] = []
let rafId = 0
const cancelRafMock = vi.fn()
const mediaListeners = new Set<() => void>()

const stubBrowser = () => {
  rafQueue = []
  rafId = 0
  cancelRafMock.mockClear()
  const raf = vi.fn((callback: FrameRequestCallback) => {
    rafQueue.push(callback)
    return ++rafId
  })
  vi.stubGlobal('requestAnimationFrame', raf)
  vi.stubGlobal('cancelAnimationFrame', cancelRafMock)
  window.requestAnimationFrame = raf as typeof requestAnimationFrame
  window.cancelAnimationFrame = cancelRafMock as typeof cancelAnimationFrame
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  )
  const scrollIntoView = vi.fn()
  const animate = vi.fn(() => ({ cancel: vi.fn() }))
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
    configurable: true,
    value: scrollIntoView,
  })
  Object.defineProperty(HTMLElement.prototype, 'animate', {
    configurable: true,
    value: animate,
  })
  return { raf, scrollIntoView, animate }
}

const flushRaf = () => {
  act(() => {
    const pending = rafQueue.splice(0)
    pending.forEach((callback) => callback(0))
  })
}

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

const user = {
  id: 'u1',
  name: 'Alice',
  username: 'alice',
  email: 'alice@example.com',
  image: '/alice.png',
}

const workspace = {
  id: 'w1',
  name: 'Work',
  isPersonal: false,
  role: 'owner',
}

const makeHit = (overrides: Record<string, any> = {}) => ({
  id: 'i1',
  kind: 'idea',
  title: 'Idea one',
  snippet: 'Snippet one',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

const panelTree = (props: Record<string, any> = {}) => (
  <NativeSidebarProvider>
    <SearchPanel
      open
      onClose={mocks.onClose}
      user={user as any}
      online
      preset={null}
      onOpenAgent={mocks.onOpenAgent}
      {...props}
    />
    <NativeSidebarHost />
  </NativeSidebarProvider>
)

const renderPanel = (props: Record<string, any> = {}) => render(panelTree(props))

const typeQuery = (value: string) => {
  const input = screen.getByLabelText('Search your workspace')
  fireEvent.change(input, { target: { value } })
  return input
}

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
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
  })
  vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'))
  localStorage.clear()
  mocks.active = null
  mocks.live = { results: [], loading: false }
  mocks.lastLive = null
  mocks.searchLocal.mockReset().mockReturnValue([])
  mocks.invalidateSearch.mockReset()
  mocks.hydrate.mockReset().mockResolvedValue(undefined)
  mocks.subscribeLocal.mockReset().mockReturnValue(vi.fn())
  mocks.readCacheEntry.mockReset().mockResolvedValue(null)
  mocks.writeCache.mockReset().mockResolvedValue(undefined)
  mocks.searchAll.mockReset().mockResolvedValue({ hits: [], hasMore: false })
  mocks.listSearchUsers.mockReset().mockResolvedValue([])
  mocks.navigate.mockReset().mockResolvedValue(undefined)
  stubBrowser()
})

afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('SearchPanel static views and navigation', () => {
  it('renders history, shortcuts, apps, scope chips, and navigation actions', () => {
    localStorage.setItem(
      'kylrix_search_history',
      JSON.stringify(['alpha', 'beta', 42, 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta']),
    )
    mocks.active = workspace
    const view = renderPanel()
    expect(screen.getByText('Find anything')).toBeInTheDocument()
    expect(screen.getByText('Entire account')).toBeInTheDocument()
    expect(screen.getByText('Recent searches')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'alpha' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '42' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sidekick' })).toBeInTheDocument()
    expect(screen.getByText('ESC')).toBeInTheDocument()

    const input = screen.getByLabelText('Search your workspace')
    act(() => {
      vi.advanceTimersByTime(40)
    })
    expect(document.activeElement).toBe(input)

    fireEvent.click(screen.getByRole('button', { name: 'beta' }))
    expect(input).toHaveValue('beta')
    expect(screen.getByRole('button', { name: 'Clear search' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(input).toHaveValue('')

    fireEvent.click(screen.getByRole('button', { name: 'This workspace · Work' }))
    expect(screen.getByText('Work')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'All workspaces' }))
    expect(screen.getByText('Entire account')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /View all shortcuts/ }))
    expect(screen.getByText('Quick keys')).toBeInTheDocument()
    expect(screen.getByText('Ctrl + Shift + V')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Back to search' }))
    expect(screen.queryByText('Quick keys')).not.toBeInTheDocument()

    const ideasButton = screen.getByRole('button', { name: 'Ideas' })
    fireEvent.mouseEnter(ideasButton)
    expect(ideasButton.style.borderColor).toContain('color-mix')
    fireEvent.mouseLeave(ideasButton)
    expect(ideasButton.style.borderColor).toBe('rgba(var(--ob-ink-rgb), 0.12)')

    fireEvent.click(screen.getByRole('button', { name: 'Sidekick' }))
    expect(mocks.onOpenAgent).toHaveBeenCalledTimes(1)
    expect(mocks.onClose).toHaveBeenCalled()
    view.unmount()

    const view2 = renderPanel()
    fireEvent.click(screen.getByRole('button', { name: /Workflows/ }))
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/flows' })
    view2.unmount()

    const view3 = renderPanel()
    fireEvent.click(screen.getByRole('button', { name: 'Ideas' }))
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/ideas' })
    view3.unmount()

    const view4 = renderPanel()
    fireEvent.click(screen.getByRole('button', { name: 'Close search' }))
    expect(mocks.onClose).toHaveBeenCalled()
    view4.unmount()
  })

  it('handles history parsing failures, preset updates, and empty history', () => {
    localStorage.setItem('kylrix_search_history', 'not json')
    const view = renderPanel()
    expect(screen.queryByText('Recent searches')).not.toBeInTheDocument()
    view.unmount()

    localStorage.setItem('kylrix_search_history', JSON.stringify({ a: 1 }))
    const view2 = renderPanel()
    expect(screen.queryByText('Recent searches')).not.toBeInTheDocument()
    view2.unmount()

    localStorage.setItem('kylrix_search_history', JSON.stringify(['one']))
    const view3 = renderPanel({ preset: { query: 'preset query', nonce: 1 } })
    const input = screen.getByLabelText('Search your workspace')
    expect(input).toHaveValue('preset query')
    const selectSpy = vi.spyOn(input, 'select')
    act(() => {
      vi.advanceTimersByTime(40)
    })
    expect(selectSpy).toHaveBeenCalled()
    view3.rerender(
      <NativeSidebarProvider>
        <SearchPanel
          open
          onClose={mocks.onClose}
          user={user as any}
          online
          preset={{ query: 'second preset', nonce: 2 }}
          onOpenAgent={mocks.onOpenAgent}
        />
        <NativeSidebarHost />
      </NativeSidebarProvider>,
    )
    expect(input).toHaveValue('second preset')
    view3.unmount()

    localStorage.setItem('kylrix_search_history', 'null')
    const view4 = renderPanel()
    expect(screen.queryByText('Recent searches')).not.toBeInTheDocument()
    view4.unmount()
  })

  it('handles keyboard navigation and empty state guidance variants', () => {
    const view = renderPanel({ user: null, online: false })
    typeQuery('a')
    expect(screen.getByText('No matches found')).toBeInTheDocument()
    expect(screen.getByText('Sign in to search items saved on the server.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Browse notes and ideas/ }))
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/ideas' })
    view.unmount()

    const view2 = renderPanel({ user, online: false })
    typeQuery('ab')
    expect(screen.getByText('You are offline — only local results are available.')).toBeInTheDocument()
    view2.unmount()

    const view3 = renderPanel({ user, online: true })
    typeQuery('a')
    expect(screen.getByText('Keep typing to search the entire server as well.')).toBeInTheDocument()
    view3.unmount()

    mocks.live = { results: [], loading: true }
    const view4 = renderPanel({ user, online: true })
    typeQuery('ab')
    expect(screen.getByText('Searching server…')).toBeInTheDocument()
    expect(screen.getByText('No local matches — checking your synced account.')).toBeInTheDocument()
    view4.unmount()
  })
})

describe('SearchPanel local results and interactions', () => {
  it('opens different hit kinds, records history, and supports keyboard selection', async () => {
    const hits = [
      makeHit({ id: 'i1', kind: 'idea', title: 'Idea one', snippet: '' }),
      makeHit({
        id: 'u1',
        kind: 'user',
        title: 'Alice',
        snippet: 'Me',
        username: 'alice',
        isSelf: true,
        image: '/alice.png',
      }),
    ]
    mocks.searchLocal.mockReturnValue(hits)
    const view = renderPanel()
    typeQuery('idea')
    expect(screen.getByText('Ideas · 1')).toBeInTheDocument()
    expect(screen.getByText('People · 1')).toBeInTheDocument()
    expect(screen.getByText('Idea')).toBeInTheDocument()
    expect(screen.getByText('You')).toBeInTheDocument()
    expect(screen.getByTestId('avatar')).toHaveTextContent('Alice|alice|/alice.png')
    const ideaRow = screen.getByText('Idea one').closest('button')!.parentElement!
    fireEvent.mouseEnter(ideaRow)
    expect(ideaRow).toHaveClass('border-[#6366F1]/60')

    const input = screen.getByLabelText('Search your workspace')
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(mocks.onClose).toHaveBeenCalled()
    view.unmount()

    for (const [hit, assertion] of [
      [makeHit({ id: 'i2', kind: 'idea' }), () => expect(mocks.openDetail).toHaveBeenCalledWith('idea', 'i2')],
      [
        makeHit({ id: 's1', kind: 'agent_session' }),
        () => expect(mocks.openDetail).toHaveBeenCalledWith('agent', 's1'),
      ],
      [
        makeHit({ id: 'v1', kind: 'vault' }),
        () => expect(mocks.openDetail).toHaveBeenCalledWith('vault', 'v1'),
      ],
    ] as const) {
      mocks.openDetail.mockClear()
      mocks.searchLocal.mockReturnValue([hit])
      const v = renderPanel()
      typeQuery('item')
      fireEvent.click(screen.getByRole('button', { name: new RegExp(hit.title) }))
      assertion()
      v.unmount()
    }

    mocks.navigate.mockClear()
    mocks.searchLocal.mockReturnValue([
      makeHit({ id: 'bob', kind: 'user', title: 'Bob', username: 'bob' }),
    ])
    const vUser = renderPanel()
    typeQuery('bob')
    fireEvent.click(screen.getByRole('button', { name: /Bob/ }))
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/u/$username', params: { username: 'bob' } })
    vUser.unmount()

    mocks.navigate.mockClear()
    mocks.searchLocal.mockReturnValue([
      makeHit({ id: 'me', kind: 'user', title: 'Me', username: null, isSelf: true }),
    ])
    const vSelf = renderPanel()
    typeQuery('me')
    fireEvent.click(screen.getByRole('button', { name: /Me/ }))
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/settings' })
    vSelf.unmount()

    mocks.navigate.mockClear()
    mocks.openDetail.mockClear()
    mocks.searchLocal.mockReturnValue([
      makeHit({ id: 'ghost', kind: 'user', title: 'Ghost', username: null, isSelf: false }),
    ])
    const vGhost = renderPanel()
    typeQuery('ghost')
    fireEvent.click(screen.getByRole('button', { name: /Ghost/ }))
    expect(mocks.navigate).not.toHaveBeenCalled()
    expect(mocks.openDetail).not.toHaveBeenCalled()
    vGhost.unmount()

    mocks.openDetail.mockClear()
    mocks.searchLocal.mockReturnValue([
      makeHit({ id: 'i9', kind: 'idea', title: 'First' }),
      makeHit({ id: 'i10', kind: 'idea', title: 'Second' }),
    ])
    const vKeys = renderPanel()
    const input2 = typeQuery('two')
    fireEvent.keyDown(input2, { key: 'ArrowDown' })
    fireEvent.keyDown(input2, { key: 'ArrowDown' })
    fireEvent.keyDown(input2, { key: 'ArrowDown' })
    fireEvent.keyDown(input2, { key: 'ArrowUp' })
    fireEvent.keyDown(input2, { key: 'ArrowUp' })
    fireEvent.keyDown(input2, { key: 'ArrowUp' })
    fireEvent.keyDown(input2, { key: 'x' })
    fireEvent.keyDown(input2, { key: 'Enter' })
    expect(mocks.openDetail).toHaveBeenCalled()
    vKeys.unmount()

    mocks.openDetail.mockClear()
    mocks.searchLocal.mockReturnValue([makeHit({ id: 'first', kind: 'idea', title: 'Only' })])
    const vEnter = renderPanel()
    const input3 = typeQuery('only')
    fireEvent.keyDown(input3, { key: 'Enter' })
    expect(mocks.openDetail).toHaveBeenCalledWith('idea', 'first')
    vEnter.unmount()

    // Enter on empty results triggers remote load from offset 0 and guards duplicates
    mocks.searchAll.mockClear()
    const pendingEnter = deferred<{ hits: any[]; hasMore: boolean }>()
    mocks.searchAll.mockReturnValueOnce(pendingEnter.promise)
    mocks.searchLocal.mockReturnValue([])
    const vEnterRemote = renderPanel()
    const input4 = typeQuery('ab')
    fireEvent.keyDown(input4, { key: 'Enter' })
    fireEvent.keyDown(input4, { key: 'Enter' })
    expect(mocks.searchAll).toHaveBeenCalledTimes(1)
    expect(mocks.searchAll).toHaveBeenCalledWith({
      data: { query: 'ab', workspaceId: null, offset: 0, limit: 24 },
    })
    await act(async () => {
      pendingEnter.resolve({ hits: [], hasMore: false })
      await pendingEnter.promise
    })
    await flush()
    vEnterRemote.unmount()

    // Enter with empty results and loaded remote does nothing
    mocks.searchAll.mockClear()
    mocks.searchAll.mockResolvedValueOnce({ hits: [], hasMore: false })
    const vEnterLoaded = renderPanel()
    const input5 = typeQuery('cd')
    await flush()
    act(() => {
      vi.advanceTimersByTime(300)
    })
    await flush()
    expect(mocks.searchAll).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(input5, { key: 'Enter' })
    expect(mocks.searchAll).toHaveBeenCalledTimes(1)
    vEnterLoaded.unmount()

    // storage failure while recording search does not block opening
    mocks.openDetail.mockClear()
    mocks.searchLocal.mockReturnValue([makeHit({ id: 'storefail', kind: 'idea', title: 'Store fail' })])
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    const vStore = renderPanel()
    typeQuery('fail')
    fireEvent.click(screen.getByRole('button', { name: /Store fail/ }))
    expect(mocks.openDetail).toHaveBeenCalledWith('idea', 'storefail')
    setItem.mockRestore()
    vStore.unmount()
  })

  it('tracks on-page targets and scrolls to matching items', async () => {
    const { scrollIntoView } = stubBrowser()
    const target = document.createElement('div')
    target.dataset.searchHit = 'idea:i1'
    target.style.outline = '1px solid red'
    target.style.outlineOffset = '2px'
    document.body.appendChild(target)
    mocks.searchLocal.mockReturnValue([makeHit({ id: 'i1', kind: 'idea', title: 'On page item' })])
    const view = renderPanel()
    typeQuery('page')
    expect(screen.getByText('On page')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Scroll to item/ }))
    expect(mocks.onClose).toHaveBeenCalled()
    act(() => {
      vi.advanceTimersByTime(220)
    })
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center', inline: 'nearest' })
    expect(target.style.outline).toBe('2px solid rgb(99, 102, 241)')
    act(() => {
      vi.advanceTimersByTime(1600)
    })
    expect(target.style.outline).toBe('1px solid red')
    target.remove()
    view.unmount()
    scrollIntoView.mockClear()

    // target disappears before timeout, and animation throwing is swallowed
    const target2 = document.createElement('div')
    target2.dataset.searchHit = 'idea:i2'
    document.body.appendChild(target2)
    mocks.searchLocal.mockReturnValue([makeHit({ id: 'i2', kind: 'idea', title: 'Missing later' })])
    const view2 = renderPanel()
    typeQuery('later')
    fireEvent.click(screen.getByRole('button', { name: /Scroll to item/ }))
    target2.remove()
    act(() => {
      vi.advanceTimersByTime(220)
    })
    expect(scrollIntoView).not.toHaveBeenCalled()
    view2.unmount()

    const target3 = document.createElement('div')
    target3.dataset.searchHit = 'idea:i3'
    document.body.appendChild(target3)
    Object.defineProperty(HTMLElement.prototype, 'animate', {
      configurable: true,
      value: () => {
        throw new Error('no animation')
      },
    })
    mocks.searchLocal.mockReturnValue([makeHit({ id: 'i3', kind: 'idea', title: 'No animate' })])
    const view3 = renderPanel()
    typeQuery('animate')
    fireEvent.click(screen.getByRole('button', { name: /Scroll to item/ }))
    act(() => {
      vi.advanceTimersByTime(220)
    })
    expect(target3.scrollIntoView).toBeDefined()
    target3.remove()
    view3.unmount()
  })

  it('resets keyboard selection when visible results shrink', async () => {
    let hits = [
      makeHit({ id: 'h1', kind: 'idea', title: 'First hit' }),
      makeHit({ id: 'h2', kind: 'idea', title: 'Second hit' }),
    ]
    mocks.searchLocal.mockImplementation(() => hits)
    const view = renderPanel()
    const input = typeQuery('select')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    hits = [hits[0]]
    act(() => {
      window.dispatchEvent(new Event('kylrix-remote-change'))
    })
    await flush()
    expect(screen.queryByText('Second hit')).not.toBeInTheDocument()
    expect(screen.getByText('First hit')).toBeInTheDocument()
    view.unmount()
  })

  it('handles empty targets, repeated schedules, mismatched key sets, and clearing tracked pages', () => {
    let observerCb: ((records: MutationRecord[]) => void) | null = null
    vi.stubGlobal(
      'MutationObserver',
      class {
        observe() {}
        disconnect() {}
        constructor(cb: (records: MutationRecord[]) => void) {
          observerCb = cb
        }
      },
    )
    const empty = document.createElement('div')
    empty.dataset.searchHit = ''
    const first = document.createElement('div')
    first.dataset.searchHit = 'idea:i1'
    document.body.append(empty, first)
    mocks.searchLocal.mockReturnValue([makeHit({ id: 'i1', title: 'Tracked item' })])
    const view = renderPanel()
    typeQuery('track')
    expect(screen.getByText('On page')).toBeInTheDocument()

    act(() => {
      observerCb?.([])
      observerCb?.([])
    })
    flushRaf()

    first.remove()
    const second = document.createElement('div')
    second.dataset.searchHit = 'idea:i2'
    document.body.appendChild(second)
    act(() => {
      observerCb?.([])
    })
    flushRaf()

    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    empty.remove()
    second.remove()
    view.unmount()
  })

  it('reacts to DOM mutations and cleans up frame callbacks', async () => {
    mocks.searchLocal.mockReturnValue([makeHit({ id: 'i1', kind: 'idea', title: 'Watcher' })])
    const view = renderPanel()
    typeQuery('watch')
    const target = document.createElement('div')
    target.dataset.searchHit = 'idea:new'
    await act(async () => {
      document.body.appendChild(target)
      await Promise.resolve()
    })
    const target2 = document.createElement('div')
    target2.dataset.searchHit = 'idea:new2'
    await act(async () => {
      document.body.appendChild(target2)
      await Promise.resolve()
    })
    flushRaf()
    act(() => {
      vi.advanceTimersByTime(500)
    })
    target.remove()
    target2.remove()
    view.unmount()
  })
})

describe('SearchPanel remote search and pagination', () => {
  it('debounces remote search, appends pages, dedupes, and reaches end of results', async () => {
    mocks.searchLocal.mockReturnValue([])
    const page1 = deferred<{ hits: any[]; hasMore: boolean }>()
    const page2 = deferred<{ hits: any[]; hasMore: boolean }>()
    mocks.searchAll.mockReturnValueOnce(page1.promise).mockReturnValueOnce(page2.promise)
    const view = renderPanel()
    typeQuery('ab')
    expect(mocks.searchAll).not.toHaveBeenCalled()
    act(() => {
      vi.advanceTimersByTime(299)
    })
    expect(mocks.searchAll).not.toHaveBeenCalled()
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(mocks.searchAll).toHaveBeenCalledWith({
      data: { query: 'ab', workspaceId: null, offset: 0, limit: 24 },
    })
    expect(screen.getByText('Searching server…')).toBeInTheDocument()
    await act(async () => {
      page1.resolve({
        hits: [
          {
            id: 'r1',
            kind: 'idea',
            title: 'Remote one',
            snippet: 'remote snippet',
            updatedAt: 't1',
            username: '@@Bob',
            workspaceId: null,
            ownerId: null,
            image: null,
          },
          {
            id: 'r2',
            kind: 'goal',
            title: 'Remote goal',
            snippet: '',
            updatedAt: 't2',
            username: null,
            workspaceId: 'w2',
            ownerId: 'o2',
            image: '/img.png',
            isSelf: true,
          },
        ],
        hasMore: true,
      })
      await page1.promise
    })
    await flush()
    expect(screen.getByText('Remote one')).toBeInTheDocument()
    expect(screen.queryByText('Searching server…')).not.toBeInTheDocument()
    expect(screen.getByText('Goal')).toBeInTheDocument()
    expect(screen.getByText('You')).toBeInTheDocument()
    const loadMore = screen.getByRole('button', { name: 'Load more from server' })
    fireEvent.click(loadMore)
    expect(mocks.searchAll).toHaveBeenLastCalledWith({
      data: { query: 'ab', workspaceId: null, offset: 2, limit: 24 },
    })
    expect(screen.getByRole('button', { name: 'Searching server…' })).toBeDisabled()
    const paginationScroller = document.querySelector('.overflow-y-auto') as HTMLDivElement
    Object.defineProperty(paginationScroller, 'scrollHeight', { configurable: true, value: 1000 })
    Object.defineProperty(paginationScroller, 'clientHeight', { configurable: true, value: 400 })
    paginationScroller.scrollTop = 500
    fireEvent.scroll(paginationScroller)
    expect(mocks.searchAll).toHaveBeenCalledTimes(2)
    await act(async () => {
      page2.resolve({
        hits: [
          {
            id: 'r1',
            kind: 'idea',
            title: 'Remote one duplicate',
            snippet: 'dup',
            updatedAt: 't3',
          },
          {
            id: 'r3',
            kind: 'event',
            title: 'Remote event',
            snippet: 'event snippet',
            updatedAt: 't4',
          },
        ],
        hasMore: false,
      })
      await page2.promise
    })
    await flush()
    expect(screen.queryByText('Remote one duplicate')).not.toBeInTheDocument()
    expect(screen.getByText('Remote event')).toBeInTheDocument()
    expect(screen.getByText('End of results')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Load more from server' })).not.toBeInTheDocument()
    view.unmount()
  })

  it('shows remote errors, retries, handles stale sequences, and cancels timers', async () => {
    mocks.searchLocal.mockReturnValue([])
    mocks.searchAll.mockRejectedValueOnce(new Error('offline'))
    const view = renderPanel()
    typeQuery('ab')
    act(() => {
      vi.advanceTimersByTime(300)
    })
    await flush()
    expect(screen.getByText('Server search is unavailable right now.')).toBeInTheDocument()
    expect(screen.getByText('Server search failed')).toBeInTheDocument()
    expect(
      screen.getByText('Showing local matches only. Try again when the connection recovers.'),
    ).toBeInTheDocument()

    view.rerender(panelTree({ online: false }))
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(mocks.searchAll).toHaveBeenCalledTimes(1)
    view.rerender(panelTree({ online: true }))

    const retry = deferred<{ hits: any[]; hasMore: boolean }>()
    mocks.searchAll.mockReturnValueOnce(retry.promise)
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(mocks.searchAll).toHaveBeenCalledTimes(2)
    await act(async () => {
      retry.resolve({ hits: [makeHit({ id: 'ok', kind: 'idea', title: 'Recovered' })], hasMore: false })
      await retry.promise
    })
    await flush()
    expect(screen.getByText('Recovered')).toBeInTheDocument()
    expect(screen.queryByText('Server search is unavailable right now.')).not.toBeInTheDocument()
    view.unmount()

    // stale success after query changed
    mocks.searchAll.mockReset()
    const stale = deferred<{ hits: any[]; hasMore: boolean }>()
    const fresh = deferred<{ hits: any[]; hasMore: boolean }>()
    mocks.searchAll.mockReturnValueOnce(stale.promise).mockReturnValueOnce(fresh.promise)
    const view2 = renderPanel()
    const input = typeQuery('ab')
    act(() => {
      vi.advanceTimersByTime(300)
    })
    expect(mocks.searchAll).toHaveBeenCalledTimes(1)
    fireEvent.change(input, { target: { value: 'ac' } })
    await act(async () => {
      stale.resolve({ hits: [makeHit({ id: 'stale', title: 'Stale' })], hasMore: true })
      await stale.promise
    })
    await flush()
    expect(screen.queryByText('Stale')).not.toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(300)
    })
    expect(mocks.searchAll).toHaveBeenCalledTimes(2)
    await act(async () => {
      fresh.resolve({ hits: [makeHit({ id: 'fresh', title: 'Fresh' })], hasMore: false })
      await fresh.promise
    })
    await flush()
    expect(screen.getByText('Fresh')).toBeInTheDocument()
    view2.unmount()

    // stale error after query changed
    mocks.searchAll.mockReset()
    const staleError = deferred<{ hits: any[]; hasMore: boolean }>()
    mocks.searchAll.mockReturnValueOnce(staleError.promise)
    const view3 = renderPanel()
    const input3 = typeQuery('ab')
    act(() => {
      vi.advanceTimersByTime(300)
    })
    fireEvent.change(input3, { target: { value: 'a' } })
    await act(async () => {
      staleError.reject(new Error('late failure'))
      await staleError.promise.catch(() => undefined)
    })
    await flush()
    expect(screen.queryByText('Server search is unavailable right now.')).not.toBeInTheDocument()
    view3.unmount()

    // query shortened before debounce cancels timer
    mocks.searchAll.mockReset()
    const view4 = renderPanel()
    const input4 = typeQuery('ab')
    fireEvent.change(input4, { target: { value: 'a' } })
    act(() => {
      vi.advanceTimersByTime(300)
    })
    expect(mocks.searchAll).not.toHaveBeenCalled()
    view4.unmount()
  })

  it('retries failed pagination from the current remote offset', async () => {
    mocks.searchLocal.mockReturnValue([])
    const page1 = deferred<{ hits: any[]; hasMore: boolean }>()
    mocks.searchAll
      .mockReturnValueOnce(page1.promise)
      .mockRejectedValueOnce(new Error('page failed'))
      .mockResolvedValueOnce({
        hits: [makeHit({ id: 'r2', kind: 'idea', title: 'Recovered page' })],
        hasMore: false,
      })
    const view = renderPanel()
    typeQuery('ab')
    act(() => {
      vi.advanceTimersByTime(300)
    })
    await act(async () => {
      page1.resolve({ hits: [makeHit({ id: 'r1', title: 'First page' })], hasMore: true })
      await page1.promise
    })
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Load more from server' }))
    await flush()
    expect(mocks.searchAll).toHaveBeenLastCalledWith({
      data: { query: 'ab', workspaceId: null, offset: 1, limit: 24 },
    })
    expect(screen.getByText('Server search is unavailable right now.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(mocks.searchAll).toHaveBeenLastCalledWith({
      data: { query: 'ab', workspaceId: null, offset: 1, limit: 24 },
    })
    await flush()
    expect(screen.getByText('Recovered page')).toBeInTheDocument()
    view.unmount()
  })

  it('paginates local results up to the cap, loads server on request, and handles scroll', async () => {
    mocks.searchLocal.mockImplementation((_query: string, options: any) =>
      Array.from({ length: options.limit }, (_, index) =>
        makeHit({ id: `h${index}`, kind: 'idea', title: `Hit ${index}`, snippet: 's' }),
      ),
    )
    mocks.searchAll.mockResolvedValue({ hits: [], hasMore: false })
    const view = renderPanel()
    typeQuery('many')
    expect(mocks.searchAll).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Load more local results' })).toBeInTheDocument()

    const scroller = document.querySelector('.overflow-y-auto') as HTMLDivElement
    Object.defineProperty(scroller, 'scrollHeight', { configurable: true, value: 1000 })
    Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 400 })
    scroller.scrollTop = 0
    fireEvent.scroll(scroller)
    expect(mocks.searchLocal).toHaveBeenLastCalledWith('many', expect.objectContaining({ limit: 60 }))
    scroller.scrollTop = 500
    fireEvent.scroll(scroller)
    expect(mocks.searchLocal).toHaveBeenLastCalledWith('many', expect.objectContaining({ limit: 120 }))
    expect(mocks.searchLocal.mock.calls.at(-1)![1].limit).toBe(120)

    // click through remaining pages to reach the cap
    while (screen.queryByRole('button', { name: 'Load more local results' })) {
      fireEvent.click(screen.getByRole('button', { name: 'Load more local results' }))
    }
    expect(mocks.searchLocal.mock.calls.at(-1)![1].limit).toBe(200)
    expect(screen.getByRole('button', { name: 'Search server for more' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Search server for more' }))
    expect(mocks.searchAll).toHaveBeenCalledWith({
      data: { query: 'many', workspaceId: null, offset: 0, limit: 24 },
    })
    await flush()
    expect(screen.queryByRole('button', { name: 'Search server for more' })).not.toBeInTheDocument()
    view.unmount()
  }, 30000)
})

describe('SearchPanel live users and hit merging', () => {
  it('maps live user results and workspace scope options', () => {
    mocks.active = workspace
    mocks.searchLocal.mockReturnValue([])
    mocks.searchAll.mockResolvedValue({ hits: [], hasMore: false })
    mocks.live = {
      loading: false,
      results: [
        { id: 'u2', name: '', username: '@bob', isSelf: false, updatedAt: 't1', image: null },
        { id: 'u3', name: 'Carol', username: null, isSelf: true, updatedAt: 't2', image: '/c' },
        { id: 'u4', name: '', username: null, isSelf: false, updatedAt: 't3', image: '/d' },
        { id: 'u5', name: 'Dave', username: '@@@dave', isSelf: false, updatedAt: 't4', image: null },
      ],
    }
    const view = renderPanel()
    typeQuery('ab')
    expect(mocks.lastLive.options).toMatchObject({ limit: 12, enabled: true })
    expect(mocks.searchLocal).toHaveBeenLastCalledWith('ab', {
      limit: 60,
      workspace: null,
      currentUser: {
        id: 'u1',
        name: 'Alice',
        username: 'alice',
        email: 'alice@example.com',
        image: '/alice.png',
      },
    })
    expect(screen.getByText('People · 4')).toBeInTheDocument()
    expect(screen.getAllByText('@bob').length).toBeGreaterThan(0)
    expect(screen.getByText('Carol')).toBeInTheDocument()
    expect(screen.getAllByText('Kylrix user').length).toBeGreaterThan(0)
    expect(screen.getByText('Dave')).toBeInTheDocument()
    expect(screen.getAllByText('@dave').length).toBeGreaterThan(0)
    expect(screen.getAllByText('You').length).toBeGreaterThan(0)
    expect(screen.getAllByTestId('avatar').length).toBe(4)

    fireEvent.click(screen.getByRole('button', { name: 'This workspace · Work' }))
    expect(mocks.lastLive.options).toMatchObject({ enabled: false })
    expect(mocks.searchLocal).toHaveBeenLastCalledWith('ab', {
      limit: 60,
      workspace: { id: 'w1', isPersonal: false, role: 'owner' },
      currentUser: expect.objectContaining({ id: 'u1' }),
    })
    view.unmount()
  })

  it('merges cached local hits with remote and live user hits', async () => {
    mocks.searchLocal.mockReturnValue([
      {
        ...makeHit({
          id: 'r1',
          kind: 'idea',
          title: 'Local cached',
          cachedOnly: true,
          localOnly: false,
          workspaceId: 'wl',
          ownerId: 'ol',
          workspaceIds: ['wl'],
          username: 'loc',
          image: '/loc',
          isSelf: false,
        }),
      },
      makeHit({ id: 'r2', kind: 'idea', title: 'Local only', cachedOnly: true, localOnly: true }),
      makeHit({ id: 'dup', kind: 'goal', title: 'Dup A' }),
      makeHit({ id: 'dup', kind: 'goal', title: 'Dup B' }),
      {
        ...makeHit({
          id: 'r4',
          kind: 'idea',
          title: 'Cached null fields',
          cachedOnly: true,
          localOnly: false,
          workspaceId: null,
          ownerId: null,
          workspaceIds: undefined,
          username: null,
          image: null,
          isSelf: undefined,
        }),
      },
      {
        ...makeHit({
          id: 'u2',
          kind: 'user',
          title: 'Cached user',
          cachedOnly: true,
          localOnly: false,
        }),
      },
      {
        ...makeHit({
          id: 'r5',
          kind: 'idea',
          title: 'Cached null fallback',
          cachedOnly: true,
          localOnly: false,
          workspaceId: null,
          ownerId: null,
          workspaceIds: undefined,
          username: null,
          image: null,
          isSelf: undefined,
        }),
      },
    ])
    mocks.searchAll.mockResolvedValue({
      hits: [
        {
          id: 'r1',
          kind: 'idea',
          title: 'Remote wins',
          snippet: 'remote',
          updatedAt: 'tr1',
          username: null,
          workspaceId: null,
          ownerId: null,
          image: null,
          workspaceIds: undefined,
          isSelf: undefined,
        },
        {
          id: 'r2',
          kind: 'idea',
          title: 'Remote ignored',
          snippet: 'remote2',
          updatedAt: 'tr2',
          username: '@@@remote',
          workspaceId: 'wr2',
          ownerId: 'or2',
          image: '/r2',
        },
        {
          id: 'r4',
          kind: 'idea',
          title: 'Remote full',
          snippet: 'remote4',
          updatedAt: 'tr4',
          username: '@@rem4',
          workspaceId: 'wr4',
          ownerId: 'or4',
          image: '/r4',
          workspaceIds: ['wr4'],
          isSelf: true,
        },
        {
          id: 'r3',
          kind: 'event',
          title: 'Remote new',
          snippet: 'new',
          updatedAt: 'tr3',
        },
        {
          id: 'r5',
          kind: 'idea',
          title: 'Remote null fallback',
          snippet: 'remote5',
          updatedAt: 'tr5',
          username: null,
          workspaceId: null,
          ownerId: null,
          image: null,
          workspaceIds: undefined,
          isSelf: undefined,
        },
      ],
      hasMore: false,
    })
    mocks.live = {
      loading: false,
      results: [
        { id: 'u2', name: 'Live User', username: '@live', isSelf: true, updatedAt: 'tl', image: '/live' },
      ],
    }
    const view = renderPanel()
    typeQuery('ab')
    fireEvent.click(screen.getByRole('button', { name: 'Search server for more' }))
    await flush()
    expect(screen.getByText('Remote wins')).toBeInTheDocument()
    expect(screen.queryByText('Local cached')).not.toBeInTheDocument()
    expect(screen.getByText('Local only')).toBeInTheDocument()
    expect(screen.queryByText('Remote ignored')).not.toBeInTheDocument()
    expect(screen.getByText('Remote full')).toBeInTheDocument()
    expect(screen.getByText('Remote null fallback')).toBeInTheDocument()
    expect(screen.getByText('Dup A')).toBeInTheDocument()
    expect(screen.getByText('Dup B')).toBeInTheDocument()
    expect(screen.getByText('Live User')).toBeInTheDocument()
    expect(screen.queryByText('Cached user')).not.toBeInTheDocument()
    expect(screen.getByText('End of results')).toBeInTheDocument()
    view.unmount()
  })
})

describe('SearchPanel effects and data refresh', () => {
  it('refreshes on local changes, hydrates memory, and cleans up subscriptions', async () => {
    const unsubscribe = vi.fn()
    mocks.subscribeLocal.mockReturnValueOnce(unsubscribe)
    const hydrate = deferred<void>()
    mocks.hydrate.mockReturnValueOnce(hydrate.promise)
    mocks.searchLocal.mockReturnValue([makeHit({ title: 'Hydrated hit' })])
    const view = renderPanel()
    typeQuery('ab')
    const callsBefore = mocks.searchLocal.mock.calls.length
    const listener = mocks.subscribeLocal.mock.calls.at(-1)![0] as () => void
    act(() => {
      listener()
    })
    expect(mocks.searchLocal.mock.calls.length).toBeGreaterThan(callsBefore)
    const afterLocal = mocks.searchLocal.mock.calls.length
    act(() => {
      window.dispatchEvent(new Event('kylrix-remote-change'))
    })
    expect(mocks.searchLocal.mock.calls.length).toBeGreaterThan(afterLocal)
    const afterRemote = mocks.searchLocal.mock.calls.length
    act(() => {
      window.dispatchEvent(new Event('kylrix:vault-changed'))
    })
    expect(mocks.searchLocal.mock.calls.length).toBeGreaterThan(afterRemote)
    const afterVault = mocks.searchLocal.mock.calls.length
    act(() => {
      window.dispatchEvent(new Event('kylrix:totp-changed'))
    })
    expect(mocks.searchLocal.mock.calls.length).toBeGreaterThan(afterVault)

    await act(async () => {
      hydrate.resolve()
      await hydrate.promise
    })
    await flush()
    expect(mocks.invalidateSearch).toHaveBeenCalled()
    const afterHydrate = mocks.searchLocal.mock.calls.length
    view.unmount()
    expect(unsubscribe).toHaveBeenCalled()
    window.dispatchEvent(new Event('kylrix-remote-change'))
    expect(mocks.searchLocal.mock.calls.length).toBe(afterHydrate)
  })

  it('handles hydrate cancellation and rejection', async () => {
    const pending = deferred<void>()
    mocks.hydrate.mockReturnValueOnce(pending.promise)
    mocks.searchLocal.mockReturnValue([])
    const view = renderPanel({ user: null })
    typeQuery('x')
    view.unmount()
    await act(async () => {
      pending.resolve()
      await pending.promise
    })
    await flush()
    expect(mocks.invalidateSearch).not.toHaveBeenCalled()

    mocks.invalidateSearch.mockClear()
    mocks.hydrate.mockRejectedValueOnce(new Error('hydrate failed'))
    const view2 = renderPanel({ user: null })
    await flush()
    expect(mocks.invalidateSearch).not.toHaveBeenCalled()
    view2.unmount()
  })

  it('refreshes cached users on mount and on the interval', async () => {
    mocks.readCacheEntry.mockResolvedValue({ savedAt: new Date().toISOString() })
    const view = renderPanel()
    await flush()
    expect(mocks.listSearchUsers).not.toHaveBeenCalled()
    act(() => {
      vi.advanceTimersByTime(5 * 60 * 1000)
    })
    await flush()
    expect(mocks.listSearchUsers).toHaveBeenCalledTimes(1)
    expect(mocks.writeCache).toHaveBeenCalledWith('search_users', [])
    expect(mocks.invalidateSearch).toHaveBeenCalled()
    const calls = mocks.listSearchUsers.mock.calls.length
    view.unmount()
    act(() => {
      vi.advanceTimersByTime(10 * 60 * 1000)
    })
    expect(mocks.listSearchUsers).toHaveBeenCalledTimes(calls)
  })

  it('fetches stale or missing user caches and swallows failures', async () => {
    mocks.readCacheEntry.mockResolvedValueOnce({ savedAt: '2000-01-01T00:00:00.000Z' })
    mocks.listSearchUsers.mockResolvedValueOnce([{ id: 'u2' }])
    const view = renderPanel()
    await flush()
    expect(mocks.listSearchUsers).toHaveBeenCalledTimes(1)
    expect(mocks.writeCache).toHaveBeenCalledWith('search_users', [{ id: 'u2' }])
    view.unmount()

    mocks.listSearchUsers.mockClear()
    mocks.writeCache.mockClear()
    mocks.invalidateSearch.mockClear()
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    mocks.listSearchUsers.mockResolvedValueOnce([{ id: 'u3' }])
    const view2 = renderPanel()
    await flush()
    expect(mocks.listSearchUsers).toHaveBeenCalledTimes(1)
    view2.unmount()

    mocks.listSearchUsers.mockClear()
    mocks.writeCache.mockClear()
    mocks.readCacheEntry.mockRejectedValueOnce(new Error('cache read failed'))
    const view3 = renderPanel()
    await flush()
    expect(mocks.listSearchUsers).toHaveBeenCalledTimes(0)
    view3.unmount()

    mocks.writeCache.mockClear()
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    mocks.listSearchUsers.mockRejectedValueOnce(new Error('users failed'))
    const view4 = renderPanel()
    await flush()
    expect(mocks.writeCache).toHaveBeenCalledTimes(0)
    view4.unmount()
  })

  it('cancels user refresh before write and after write', async () => {
    const pendingList = deferred<any[]>()
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    mocks.listSearchUsers.mockReturnValueOnce(pendingList.promise)
    const view = renderPanel()
    await flush()
    expect(mocks.listSearchUsers).toHaveBeenCalledTimes(1)
    view.unmount()
    await act(async () => {
      pendingList.resolve([{ id: 'u2' }])
      await pendingList.promise
    })
    await flush()
    expect(mocks.writeCache).not.toHaveBeenCalled()

    mocks.writeCache.mockReset().mockResolvedValue(undefined)
    mocks.invalidateSearch.mockReset()
    mocks.hydrate.mockResolvedValue(undefined)
    const pendingWrite = deferred<void>()
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    mocks.listSearchUsers.mockResolvedValueOnce([{ id: 'u3' }])
    mocks.writeCache.mockReturnValueOnce(pendingWrite.promise)
    const view2 = renderPanel()
    await flush()
    expect(mocks.writeCache).toHaveBeenCalledWith('search_users', [{ id: 'u3' }])
    mocks.invalidateSearch.mockClear()
    view2.unmount()
    await act(async () => {
      pendingWrite.resolve()
      await pendingWrite.promise
    })
    await flush()
    expect(mocks.invalidateSearch).not.toHaveBeenCalled()
  })

  it('skips user refresh when signed out or offline', async () => {
    mocks.readCacheEntry.mockReset().mockResolvedValue(null)
    const view = renderPanel({ user: null })
    await flush()
    expect(mocks.readCacheEntry).not.toHaveBeenCalled()
    view.unmount()

    const view2 = renderPanel({ online: false })
    await flush()
    expect(mocks.readCacheEntry).not.toHaveBeenCalled()
    view2.unmount()
  })

  it('resets shortcuts on query and records deduped history entries', () => {
    localStorage.setItem(
      'kylrix_search_history',
      JSON.stringify(['apple', 'banana', 'cherry', 'date', 'elder', 'fig', 'grape', 'honey']),
    )
    mocks.searchLocal.mockReturnValue([makeHit({ id: 'i1', title: 'Apple hit' })])
    const view = renderPanel()
    fireEvent.click(screen.getByRole('button', { name: /View all shortcuts/ }))
    expect(screen.getByText('Quick keys')).toBeInTheDocument()
    typeQuery('Apple')
    expect(screen.queryByText('Quick keys')).not.toBeInTheDocument()
    expect(screen.getByText('Search results')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Apple hit/ }))
    expect(mocks.openDetail).toHaveBeenCalledWith('idea', 'i1')
    const stored = JSON.parse(localStorage.getItem('kylrix_search_history') || '[]')
    expect(stored[0]).toBe('Apple')
    expect(stored.filter((item: string) => item.toLowerCase() === 'apple')).toHaveLength(1)
    expect(stored).toHaveLength(8)
    view.unmount()

    // empty query history recording via live user hit
    mocks.live = {
      loading: false,
      results: [{ id: 'u9', name: 'Empty Query User', username: 'empty', isSelf: false, updatedAt: 't', image: null }],
    }
    mocks.openDetail.mockClear()
    const view2 = renderPanel()
    const input = screen.getByLabelText('Search your workspace')
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/u/$username', params: { username: 'empty' } })
    view2.unmount()
  })

  it('closes cleanly without an agent callback and handles no matches with no remote support', () => {
    mocks.searchLocal.mockReturnValue([])
    const view = renderPanel({ onOpenAgent: undefined, user: null })
    expect(screen.queryByRole('button', { name: 'Sidekick' })).not.toBeInTheDocument()
    typeQuery('zz')
    const scroller = document.querySelector('.overflow-y-auto') as HTMLDivElement
    Object.defineProperty(scroller, 'scrollHeight', { configurable: true, value: 500 })
    Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 400 })
    scroller.scrollTop = 0
    fireEvent.scroll(scroller)
    expect(screen.getByText('No matches found')).toBeInTheDocument()
    view.unmount()
  })
})
