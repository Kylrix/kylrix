// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  historyPush: vi.fn(),
  routeInvalidate: vi.fn(),
  formatRelativeTime: vi.fn(),
  getPendingNotificationReads: vi.fn(),
  applyPendingReads: vi.fn(),
  queueNotificationRead: vi.fn(),
  settleNotificationRead: vi.fn(),
  markNotificationRead: vi.fn(),
  queueAllNotificationsRead: vi.fn(),
  clearAllNotificationReads: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  capturedOptions: null as {
    render: (api: Record<string, unknown>) => React.ReactNode
  } | null,
}))

vi.mock('@tanstack/react-router', () => ({
  useRouter: () => ({
    history: { push: mocks.historyPush },
    invalidate: mocks.routeInvalidate,
  }),
}))

vi.mock('../../lib/format', () => ({
  formatRelativeTime: mocks.formatRelativeTime,
}))

vi.mock('../../lib/offline/notification-reads', () => ({
  applyPendingReads: mocks.applyPendingReads,
  clearAllNotificationReads: mocks.clearAllNotificationReads,
  getPendingNotificationReads: mocks.getPendingNotificationReads,
  queueAllNotificationsRead: mocks.queueAllNotificationsRead,
  queueNotificationRead: mocks.queueNotificationRead,
  settleNotificationRead: mocks.settleNotificationRead,
}))

vi.mock('../../server/notifications', () => ({
  markAllNotificationsRead: mocks.markAllNotificationsRead,
  markNotificationRead: mocks.markNotificationRead,
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useSidebarPanel: (_open: boolean, options: { render: (api: Record<string, unknown>) => React.ReactNode }) => {
    mocks.capturedOptions = options
    return null
  },
}))

import { NotificationsPanel } from './NotificationsPanel'

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const notification = (overrides: Record<string, unknown>) => ({
  id: 'n1',
  title: 'Title',
  body: 'Body',
  type: 'system',
  pointer: null,
  isRead: false,
  createdAt: '2026-01-01T00:00:00Z',
  ...overrides,
})

const defaultNotifications = [
  notification({
    id: 'n1',
    title: 'Reply',
    body: 'reply body',
    type: 'new_REPLY',
    pointer: 'workspace:ws1',
    isRead: false,
    createdAt: '2026-01-02T00:00:00Z',
  }),
  notification({
    id: 'n2',
    title: 'Like',
    body: '',
    type: 'reaction',
    pointer: '/other',
    isRead: false,
    createdAt: '2026-01-03T00:00:00Z',
  }),
  notification({
    id: 'n3',
    title: 'Followed',
    body: 'follow body',
    type: 'followed',
    pointer: null,
    isRead: true,
    createdAt: 'bad-date',
  }),
  notification({
    id: 'n4',
    title: 'Comment',
    body: 'comment body',
    type: 'comment_added',
    pointer: 'https://example.com/x',
    isRead: false,
    createdAt: '2026-01-01T00:00:00Z',
  }),
  notification({
    id: 'n5',
    title: 'Mention',
    body: 'mention body',
    type: 'mention',
    pointer: null,
    isRead: true,
    createdAt: '',
  }),
  notification({
    id: 'n6',
    title: 'System alert',
    body: 'system body',
    type: 'system',
    pointer: null,
    isRead: false,
    createdAt: '2026-01-04T00:00:00Z',
  }),
]

const makeApi = () => ({
  key: 'notifications',
  close: vi.fn(),
  back: vi.fn(),
  send: vi.fn(),
  subscribe: vi.fn(() => () => {}),
})

const renderContent = (
  options: {
    notifications?: ReturnType<typeof notification>[]
    online?: boolean
    user?: { id: string } | null
    onClose?: () => void
    api?: ReturnType<typeof makeApi>
  } = {},
) => {
  const onClose = options.onClose ?? vi.fn()
  const api = options.api ?? makeApi()
  mocks.capturedOptions = null
  const panel = render(
    <NotificationsPanel
      open
      onClose={onClose}
      notifications={options.notifications ?? defaultNotifications}
      online={options.online ?? true}
      user={options.user === undefined ? ({ id: 'u1' } as never) : (options.user as never)}
    />,
  )
  const captured = mocks.capturedOptions!
  const content = render(captured.render(api as unknown as Record<string, unknown>) as React.ReactElement)
  return { panel, content, onClose, api }
}

const rowFor = (title: string) => {
  const button = screen.getByText(title).closest('button')!
  return button.parentElement!
}

beforeEach(() => {
  vi.resetAllMocks()
  window.localStorage.clear()
  mocks.routeInvalidate.mockResolvedValue(undefined)
  mocks.formatRelativeTime.mockImplementation((value: string) => `rel:${value}`)
  mocks.getPendingNotificationReads.mockResolvedValue({ all: false, ids: [] })
  mocks.applyPendingReads.mockImplementation((items: unknown) => items)
  mocks.queueNotificationRead.mockResolvedValue(undefined)
  mocks.settleNotificationRead.mockResolvedValue(undefined)
  mocks.markNotificationRead.mockResolvedValue(undefined)
  mocks.queueAllNotificationsRead.mockResolvedValue(undefined)
  mocks.clearAllNotificationReads.mockResolvedValue(undefined)
  mocks.markAllNotificationsRead.mockResolvedValue(undefined)
})

describe('NotificationsPanel', () => {
  it('renders rows, tabs, counts, closes, filters, dismisses, and clears all', async () => {
    renderContent()
    expect(await screen.findByText('Notifications')).toBeInTheDocument()
    expect(await screen.findByText('4 unread')).toBeInTheDocument()
    expect(screen.getByText('Reply')).toBeInTheDocument()
    expect(screen.getByText('reply body')).toBeInTheDocument()
    expect(await screen.findByText('Followed')).toBeInTheDocument()
    expect(screen.getByText('mention body')).toBeInTheDocument()
    expect(mocks.formatRelativeTime).toHaveBeenCalledWith('bad-date')

    fireEvent.click(screen.getByRole('button', { name: /^Replies/ }))
    expect(screen.getByText('Reply')).toBeInTheDocument()
    expect(screen.getByText('Comment')).toBeInTheDocument()
    expect(screen.queryByText('System alert')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Likes/ }))
    expect(screen.getByText('Like')).toBeInTheDocument()
    expect(screen.queryByText('Reply')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Follows/ }))
    expect(screen.getByText('Followed')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^System/ }))
    expect(screen.getByText('System alert')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^All/ }))
    expect(screen.getByText('Reply')).toBeInTheDocument()

    const likeRow = rowFor('Like')
    fireEvent.click(within(likeRow).getByLabelText('Dismiss notification'))
    expect(screen.queryByText('Like')).not.toBeInTheDocument()
    expect(window.localStorage.getItem('kylrix_notif_dismissed_u1_default')).toBe(
      JSON.stringify(['n2']),
    )
    expect(await screen.findByText('3 unread')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }))
    expect(screen.getByText('No Notifications')).toBeInTheDocument()
    expect(screen.getByText('All caught up')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mark all read' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Clear all' })).toBeDisabled()
    const stored = JSON.parse(
      window.localStorage.getItem('kylrix_notif_dismissed_u1_default') ?? '[]',
    ) as string[]
    expect(stored.sort()).toEqual(['n1', 'n2', 'n3', 'n4', 'n5', 'n6'])

    fireEvent.click(screen.getByLabelText('Close notifications'))
  })

  it('hydrates dismissed ids from storage, handles invalid storage, and falls back to guest key', async () => {
    window.localStorage.setItem('kylrix_notif_dismissed_u1_default', JSON.stringify(['n1']))
    const first = renderContent()
    await waitFor(() => expect(screen.queryByText('Reply')).not.toBeInTheDocument())
    expect(screen.getByText('Like')).toBeInTheDocument()
    first.content.unmount()
    first.panel.unmount()

    window.localStorage.setItem('kylrix_notif_dismissed_u1_default', '{invalid')
    const second = renderContent()
    expect(await screen.findByText('Reply')).toBeInTheDocument()
    second.content.unmount()
    second.panel.unmount()

    window.localStorage.clear()
    const third = renderContent({ user: null })
    fireEvent.click(within(rowFor('System alert')).getByLabelText('Dismiss notification'))
    expect(window.localStorage.getItem('kylrix_notif_dismissed_guest_default')).toBe(
      JSON.stringify(['n6']),
    )
    third.content.unmount()
    third.panel.unmount()
  })

  it('survives storage write failures when dismissing and clearing', async () => {
    renderContent()
    await screen.findByText('Reply')
    const setItemSpy = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('quota')
      })
    fireEvent.click(within(rowFor('Like')).getByLabelText('Dismiss notification'))
    expect(screen.queryByText('Like')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }))
    expect(screen.getByText('No Notifications')).toBeInTheDocument()
    expect(window.localStorage.getItem('kylrix_notif_dismissed_u1_default')).toBeNull()
    setItemSpy.mockRestore()
  })

  it('applies pending reads and ignores resolved reads after unmount', async () => {
    const pending = deferred<{ all: false; ids: string[] }>()
    mocks.getPendingNotificationReads.mockReturnValueOnce(pending.promise)
    mocks.applyPendingReads.mockImplementation(
      (items: Array<{ id: string; isRead: boolean }>, reads: { ids: string[] }) =>
        items.map((item) =>
          reads.ids.includes(item.id) ? { ...item, isRead: true } : item,
        ),
    )
    renderContent()
    await act(async () => pending.resolve({ all: false, ids: ['n2'] }))
    expect(screen.getByText('3 unread')).toBeInTheDocument()
    expect(mocks.applyPendingReads).toHaveBeenCalled()

    const unmountedPending = deferred<{ all: false; ids: string[] }>()
    mocks.getPendingNotificationReads.mockReturnValueOnce(unmountedPending.promise)
    const second = renderContent()
    second.content.unmount()
    await act(async () => unmountedPending.resolve({ all: false, ids: ['n1'] }))
  })

  it('opens unread and read items with pointers and online sync behavior', async () => {
    const { api, onClose } = renderContent()
    await screen.findByText('Reply')

    fireEvent.click(screen.getByText('Reply'))
    expect(api.close).toHaveBeenCalled()
    expect(onClose).toHaveBeenCalled()
    expect(mocks.historyPush).toHaveBeenLastCalledWith('/workspace/ws1')

    await waitFor(() => expect(mocks.queueNotificationRead).toHaveBeenCalledWith('n1'))
    await waitFor(() =>
      expect(mocks.markNotificationRead).toHaveBeenCalledWith({ data: { id: 'n1' } }),
    )
    await waitFor(() => expect(mocks.settleNotificationRead).toHaveBeenCalledWith('n1'))
    await waitFor(() => expect(mocks.routeInvalidate).toHaveBeenCalled())
    expect(screen.getByText('3 unread')).toBeInTheDocument()

    fireEvent.click(screen.getByText('Reply'))
    expect(mocks.queueNotificationRead).toHaveBeenCalledTimes(1)
    expect(mocks.historyPush).toHaveBeenCalledTimes(2)

    fireEvent.click(screen.getByText('Followed'))
    expect(mocks.queueNotificationRead).toHaveBeenCalledTimes(1)
    expect(mocks.historyPush).toHaveBeenCalledTimes(2)

    fireEvent.click(screen.getByText('Comment'))
    expect(mocks.historyPush).toHaveBeenLastCalledWith('https://example.com/x')
    expect(screen.getByText('2 unread')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Like'))
    expect(mocks.historyPush).toHaveBeenLastCalledWith('/other')
    fireEvent.click(screen.getByText('System alert'))
    expect(await screen.findByText('All caught up')).toBeInTheDocument()
  })

  it('keeps read queues when offline and on server errors', async () => {
    mocks.markNotificationRead.mockRejectedValueOnce(new Error('offline'))
    const offline = renderContent({ online: false })
    await screen.findByText('Reply')
    fireEvent.click(screen.getByText('Reply'))
    await waitFor(() => expect(mocks.queueNotificationRead).toHaveBeenCalledWith('n1'))
    expect(mocks.markNotificationRead).not.toHaveBeenCalled()
    expect(mocks.settleNotificationRead).not.toHaveBeenCalled()
    expect(screen.getByText('3 unread')).toBeInTheDocument()
    offline.content.unmount()
    offline.panel.unmount()

    vi.resetAllMocks()
    mocks.routeInvalidate.mockResolvedValue(undefined)
    mocks.formatRelativeTime.mockImplementation((value: string) => `rel:${value}`)
    mocks.getPendingNotificationReads.mockResolvedValue({ all: false, ids: [] })
    mocks.applyPendingReads.mockImplementation((items: unknown) => items)
    mocks.queueNotificationRead.mockResolvedValue(undefined)
    mocks.markNotificationRead.mockRejectedValueOnce(new Error('server'))
    renderContent()
    await screen.findByText('Reply')
    fireEvent.click(screen.getByText('Reply'))
    await waitFor(() =>
      expect(mocks.markNotificationRead).toHaveBeenCalledWith({ data: { id: 'n1' } }),
    )
    await waitFor(() => expect(mocks.settleNotificationRead).not.toHaveBeenCalled())
    expect(mocks.routeInvalidate).not.toHaveBeenCalled()
  })

  it('marks all read online, offline, and handles server errors', async () => {
    const first = renderContent()
    await screen.findByText('Reply')
    fireEvent.click(screen.getByRole('button', { name: 'Mark all read' }))
    expect(await screen.findByText('All caught up')).toBeInTheDocument()
    await waitFor(() => expect(mocks.queueAllNotificationsRead).toHaveBeenCalled())
    await waitFor(() => expect(mocks.markAllNotificationsRead).toHaveBeenCalled())
    await waitFor(() => expect(mocks.clearAllNotificationReads).toHaveBeenCalled())
    await waitFor(() => expect(mocks.routeInvalidate).toHaveBeenCalled())
    first.content.unmount()
    first.panel.unmount()

    vi.resetAllMocks()
    mocks.routeInvalidate.mockResolvedValue(undefined)
    mocks.formatRelativeTime.mockImplementation((value: string) => `rel:${value}`)
    mocks.getPendingNotificationReads.mockResolvedValue({ all: false, ids: [] })
    mocks.applyPendingReads.mockImplementation((items: unknown) => items)
    mocks.queueAllNotificationsRead.mockResolvedValue(undefined)
    const second = renderContent({ online: false })
    await screen.findByText('Reply')
    fireEvent.click(screen.getByRole('button', { name: 'Mark all read' }))
    await waitFor(() => expect(mocks.queueAllNotificationsRead).toHaveBeenCalled())
    expect(mocks.markAllNotificationsRead).not.toHaveBeenCalled()
    second.content.unmount()
    second.panel.unmount()

    vi.resetAllMocks()
    mocks.routeInvalidate.mockResolvedValue(undefined)
    mocks.formatRelativeTime.mockImplementation((value: string) => `rel:${value}`)
    mocks.getPendingNotificationReads.mockResolvedValue({ all: false, ids: [] })
    mocks.applyPendingReads.mockImplementation((items: unknown) => items)
    mocks.queueAllNotificationsRead.mockResolvedValue(undefined)
    mocks.markAllNotificationsRead.mockRejectedValueOnce(new Error('server'))
    renderContent()
    await screen.findByText('Reply')
    fireEvent.click(screen.getByRole('button', { name: 'Mark all read' }))
    await waitFor(() => expect(mocks.markAllNotificationsRead).toHaveBeenCalled())
    await waitFor(() => expect(mocks.clearAllNotificationReads).not.toHaveBeenCalled())
    expect(mocks.routeInvalidate).not.toHaveBeenCalled()
  })

  it('syncs activity and disables the sync button while in flight', async () => {
    const pending = deferred<void>()
    mocks.routeInvalidate.mockReturnValueOnce(pending.promise)
    renderContent()
    await screen.findByText('Reply')
    const sync = screen.getByLabelText('Sync activity')
    fireEvent.click(sync)
    expect(sync).toBeDisabled()
    expect(sync.querySelector('.animate-spin')).not.toBeNull()
    await act(async () => pending.resolve())
    expect(sync).not.toBeDisabled()
    expect(sync.querySelector('.animate-spin')).toBeNull()
  })

  it('renders an empty panel with no rows', async () => {
    renderContent({ notifications: [] })
    expect(await screen.findByText('No Notifications')).toBeInTheDocument()
    expect(screen.getByText('All caught up')).toBeInTheDocument()
  })
})
