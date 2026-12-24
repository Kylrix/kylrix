// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OPEN_SEARCH_EVENT } from '../../lib/search/open-search'

const mocks = vi.hoisted(() => ({
  pathname: '/ideas',
  matchMediaMatches: false,
  online: true,
  visibilityState: 'visible',
  railWidth: 321,
  router: {
    navigate: vi.fn(),
    invalidate: vi.fn(),
  },
  useRouterState: vi.fn(),
  openLogin: vi.fn(),
  dismissNonSticky: vi.fn(),
  initSyncEngine: vi.fn(),
  setSyncEnabled: vi.fn(),
  connectRealtime: vi.fn(),
  flushPendingTrashRestores: vi.fn(),
  flushPendingNow: vi.fn(),
  refreshShell: vi.fn(),
  applyRemotePreferences: vi.fn(),
  subscribeToLocalPreferenceChanges: vi.fn(),
  syncPreferencesFromServer: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children, onClick, activeOptions, activeProps, ...rest }: any) => (
    <a href={to} onClick={onClick} {...rest}>
      {children}
    </a>
  ),
  Outlet: () => <div data-testid="outlet" />,
  useRouter: () => mocks.router,
  useRouterState: (options: any) => mocks.useRouterState(options),
}))

vi.mock('../common/IdentityAvatar', () => ({
  IdentityAvatar: (props: any) => (
    <div
      data-testid="avatar"
      data-fallback={props.fallback}
      data-src={props.src ?? ''}
      data-user-id={props.userId}
    >
      {props.displayName}
    </div>
  ),
}))

vi.mock('../agents/WorkspaceCopilotPanel', () => ({
  WorkspaceCopilotPanel: (props: any) => (
    <div data-testid="agent-panel" data-open={String(props.open)}>
      <button onClick={props.onClose}>close-agent</button>
    </div>
  ),
}))

vi.mock('./Topbar', () => ({
  Topbar: (props: any) => (
    <div
      data-testid="topbar"
      data-mode={props.mode}
      data-signed={String(props.signedIn)}
      data-unread={String(props.unreadCount)}
    >
      {props.avatar}
      <button onClick={props.onLogoClick}>logo</button>
      <button onClick={props.onOpenSearch}>open-search</button>
      <button onClick={props.onOpenNotifications}>open-notifications</button>
      <button onClick={props.onOpenProfile}>open-profile</button>
      <button onClick={props.onOpenAgent}>open-agent</button>
    </div>
  ),
}))

vi.mock('./NotificationsPanel', () => ({
  NotificationsPanel: (props: any) => (
    <div data-testid="notifications-panel" data-open={String(props.open)}>
      <span data-testid="notifications-online">{String(props.online)}</span>
      <span data-testid="notifications-user">{props.user?.id ?? ''}</span>
      <button onClick={props.onClose}>close-notifications</button>
    </div>
  ),
}))

vi.mock('./ProfilePanel', () => ({
  ProfilePanel: (props: any) => (
    <div data-testid="profile-panel" data-open={String(props.open)}>
      <button onClick={props.onClose}>close-profile</button>
      <button onClick={props.onOpenWorkspaces}>workspaces-from-profile</button>
    </div>
  ),
}))

vi.mock('./SearchPanel', () => ({
  SearchPanel: (props: any) => (
    <div
      data-testid="search-panel"
      data-open={String(props.open)}
      data-preset={JSON.stringify(props.preset)}
      data-online={String(props.online)}
      data-user={props.user?.id ?? ''}
    >
      <button onClick={props.onClose}>close-search</button>
      <button onClick={props.onOpenAgent}>agent-from-search</button>
    </div>
  ),
}))

vi.mock('./SponsorPanel', () => ({
  SponsorPanel: (props: any) => (
    <div data-testid="sponsor-panel" data-open={String(props.open)}>
      <button onClick={props.onClose}>close-sponsor</button>
    </div>
  ),
}))

vi.mock('./WorkspacesPanel', () => ({
  WorkspacesPanel: (props: any) => (
    <div data-testid="workspaces-panel" data-open={String(props.open)} data-signed={String(props.signedIn)}>
      <button onClick={props.onClose}>close-workspaces</button>
    </div>
  ),
}))

vi.mock('./EcosystemPanel', () => ({
  EcosystemPanel: (props: any) => (
    <div data-testid="ecosystem-panel" data-open={String(props.open)} data-signed={String(props.signedIn)}>
      <button onClick={props.onClose}>close-ecosystem</button>
      <button onClick={props.onOpenLogin}>login-from-ecosystem</button>
    </div>
  ),
}))

vi.mock('../auth/LoginDrawerProvider', () => ({
  useLoginDrawer: () => ({ open: mocks.openLogin }),
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useNativeSidebar: () => ({ width: mocks.railWidth, dismissNonSticky: mocks.dismissNonSticky }),
}))

vi.mock('../workspace/WorkspaceSwitcher', () => ({
  WorkspaceSwitcher: (props: any) => (
    <button
      data-testid="workspace-switcher"
      data-open={String(props.open)}
      data-collapsed={String(props.collapsed)}
      onClick={props.onOpen}
    >
      switcher
    </button>
  ),
}))

vi.mock('../../lib/offline/trash-restore-queue', () => ({
  flushPendingTrashRestores: mocks.flushPendingTrashRestores,
}))

vi.mock('../../lib/local-first/sync', () => ({
  initSyncEngine: mocks.initSyncEngine,
  setSyncEnabled: mocks.setSyncEnabled,
  flushPendingNow: mocks.flushPendingNow,
}))

vi.mock('../../lib/realtime', () => ({
  connectRealtime: mocks.connectRealtime,
}))

vi.mock('../../lib/local-first/shell-store', () => ({
  refreshShell: mocks.refreshShell,
}))

vi.mock('../../lib/preference-sync', () => ({
  applyRemotePreferences: mocks.applyRemotePreferences,
  subscribeToLocalPreferenceChanges: mocks.subscribeToLocalPreferenceChanges,
  syncPreferencesFromServer: mocks.syncPreferencesFromServer,
}))

import { AppShell } from './AppShell'

const makeUser = (overrides: Record<string, unknown> = {}) =>
  ({
    id: 'u1',
    name: 'Ada',
    email: 'ada@example.com',
    username: 'ada',
    image: 'https://example.com/ada.png',
    ...overrides,
  }) as any

const setOnline = (value: boolean) => {
  mocks.online = value
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  mocks.pathname = '/ideas'
  mocks.matchMediaMatches = false
  mocks.online = true
  mocks.visibilityState = 'visible'
  mocks.railWidth = 321
  mocks.router.navigate.mockReset().mockResolvedValue(undefined)
  mocks.router.invalidate.mockReset().mockResolvedValue(undefined)
  mocks.useRouterState
    .mockReset()
    .mockImplementation((options: { select: (state: any) => any }) =>
      options.select({ location: { pathname: mocks.pathname } }),
    )
  mocks.openLogin.mockReset()
  mocks.dismissNonSticky.mockReset()
  mocks.initSyncEngine.mockReset().mockReturnValue(vi.fn())
  mocks.setSyncEnabled.mockReset()
  mocks.connectRealtime.mockReset().mockReturnValue(vi.fn())
  mocks.flushPendingTrashRestores.mockReset().mockResolvedValue(0)
  mocks.flushPendingNow.mockReset().mockResolvedValue(undefined)
  mocks.refreshShell.mockReset().mockResolvedValue(undefined)
  mocks.applyRemotePreferences.mockReset()
  mocks.subscribeToLocalPreferenceChanges.mockReset().mockReturnValue(vi.fn())
  mocks.syncPreferencesFromServer.mockReset().mockResolvedValue(undefined)
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn(() => ({
      matches: mocks.matchMediaMatches,
      media: '',
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  })
  Object.defineProperty(navigator, 'onLine', {
    configurable: true,
    get: () => mocks.online,
  })
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => mocks.visibilityState,
  })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('AppShell layout and panels', () => {
  it('renders navigation, support links, logo behavior, and every panel', () => {
    const view = render(
      <AppShell
        user={makeUser()}
        notifications={[{ isRead: false }, { isRead: true }, { isRead: false }] as any}
      />,
    )
    expect(screen.getByTestId('topbar')).toHaveAttribute('data-mode', 'app')
    expect(screen.getByTestId('topbar')).toHaveAttribute('data-signed', 'true')
    expect(screen.getByTestId('topbar')).toHaveAttribute('data-unread', '2')
    expect(screen.getByTestId('avatar')).toHaveAttribute('data-fallback', 'A')
    expect(screen.getByTestId('avatar')).toHaveAttribute('data-src', 'https://example.com/ada.png')
    expect(screen.getByTestId('outlet')).toBeInTheDocument()

    const sidebar = screen.getByTestId('sidebar')
    expect(sidebar.className).toContain('w-[232px]')
    for (const label of ['Ideas', 'Forms', 'Goals', 'Events', 'Vault', 'Auth codes', 'Settings']) {
      expect(within(sidebar).getByText(label)).toBeInTheDocument()
    }
    expect(within(sidebar).getByText('Sponsor')).toBeInTheDocument()
    expect(within(sidebar).getByText('GitHub')).toBeInTheDocument()
    expect(within(sidebar).getByText('Discord')).toBeInTheDocument()

    const sponsor = within(sidebar).getByRole('button', { name: 'Sponsor Kylrix' })
    fireEvent.mouseEnter(sponsor)
    expect(sponsor.style.color).not.toBe('')
    fireEvent.mouseLeave(sponsor)
    expect(sponsor.style.backgroundColor).toBe('var(--ob-canvas)')

    const github = within(sidebar).getByRole('link', { name: 'View Source on GitHub' })
    expect(github).toHaveAttribute('href', 'https://github.com/Kylrix/kylrix')
    fireEvent.mouseEnter(github)
    fireEvent.mouseLeave(github)
    expect(github.style.backgroundColor).toBe('var(--ob-surface)')

    const discord = within(sidebar).getByRole('link', { name: 'Join our Discord Community' })
    fireEvent.mouseEnter(discord)
    fireEvent.mouseLeave(discord)
    expect(discord.style.backgroundColor).toBe('var(--ob-surface)')

    fireEvent.click(sponsor)
    expect(screen.getByTestId('sponsor-panel')).toHaveAttribute('data-open', 'true')
    fireEvent.click(screen.getByText('close-sponsor'))
    expect(screen.getByTestId('sponsor-panel')).toHaveAttribute('data-open', 'false')

    const switcher = screen.getByTestId('workspace-switcher')
    expect(switcher).toHaveAttribute('data-open', 'false')
    expect(switcher).toHaveAttribute('data-collapsed', 'false')
    fireEvent.click(switcher)
    expect(screen.getByTestId('workspaces-panel')).toHaveAttribute('data-open', 'true')
    expect(switcher).toHaveAttribute('data-open', 'true')
    fireEvent.click(screen.getByText('close-workspaces'))
    expect(screen.getByTestId('workspaces-panel')).toHaveAttribute('data-open', 'false')

    fireEvent.click(screen.getByText('open-notifications'))
    expect(screen.getByTestId('notifications-panel')).toHaveAttribute('data-open', 'true')
    fireEvent.click(screen.getByText('close-notifications'))
    expect(screen.getByTestId('notifications-panel')).toHaveAttribute('data-open', 'false')

    fireEvent.click(screen.getByText('open-profile'))
    expect(screen.getByTestId('profile-panel')).toHaveAttribute('data-open', 'true')
    fireEvent.click(screen.getByText('close-profile'))
    expect(screen.getByTestId('profile-panel')).toHaveAttribute('data-open', 'false')
    fireEvent.click(screen.getByText('open-profile'))
    fireEvent.click(screen.getByText('workspaces-from-profile'))
    expect(screen.getByTestId('workspaces-panel')).toHaveAttribute('data-open', 'true')
    fireEvent.click(screen.getByText('close-workspaces'))

    fireEvent.click(screen.getByText('open-agent'))
    expect(screen.getByTestId('agent-panel')).toHaveAttribute('data-open', 'true')
    fireEvent.click(screen.getByText('close-agent'))
    expect(screen.getByTestId('agent-panel')).toHaveAttribute('data-open', 'false')

    fireEvent.click(screen.getByText('open-search'))
    expect(screen.getByTestId('search-panel')).toHaveAttribute('data-open', 'true')
    fireEvent.click(screen.getByText('close-search'))
    expect(screen.getByTestId('search-panel')).toHaveAttribute('data-open', 'false')
    fireEvent.click(screen.getByText('open-search'))
    fireEvent.click(screen.getByText('agent-from-search'))
    expect(screen.getByTestId('agent-panel')).toHaveAttribute('data-open', 'true')
    expect(screen.getByTestId('search-panel')).toHaveAttribute('data-open', 'false')
    fireEvent.click(screen.getByText('close-agent'))

    // Mobile logo toggles the ecosystem panel.
    fireEvent.click(screen.getByText('logo'))
    expect(screen.getByTestId('ecosystem-panel')).toHaveAttribute('data-open', 'true')
    fireEvent.click(screen.getByText('logo'))
    expect(screen.getByTestId('ecosystem-panel')).toHaveAttribute('data-open', 'false')
    fireEvent.click(screen.getByText('logo'))
    fireEvent.click(screen.getByText('login-from-ecosystem'))
    expect(mocks.openLogin).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByText('close-ecosystem'))
    expect(screen.getByTestId('ecosystem-panel')).toHaveAttribute('data-open', 'false')

    // Desktop logo collapses the sidebar.
    mocks.matchMediaMatches = true
    fireEvent.click(screen.getByText('logo'))
    expect(sidebar.className).toContain('w-[72px]')
    expect(localStorage.getItem('kylrix_sidebar_collapsed')).toBe('1')
    expect(switcher).toHaveAttribute('data-collapsed', 'true')
    expect(within(sidebar).queryByText('Ideas')).not.toBeInTheDocument()
    expect(within(sidebar).queryByText('Sponsor')).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('logo'))
    expect(sidebar.className).toContain('w-[232px]')
    expect(localStorage.getItem('kylrix_sidebar_collapsed')).toBe('0')
    expect(within(sidebar).getByText('Ideas')).toBeInTheDocument()

    expect(document.querySelector('[style*="--rail-w"]')).toBeTruthy()
    view.unmount()
  })

  it('restores collapsed state and handles signed-out users and avatar fallbacks', () => {
    localStorage.setItem('kylrix_sidebar_collapsed', '1')
    const view = render(<AppShell user={null} notifications={[]} />)
    expect(screen.getByTestId('topbar')).toHaveAttribute('data-signed', 'false')
    expect(screen.queryByTestId('avatar')).not.toBeInTheDocument()
    expect(screen.getByTestId('sidebar').className).toContain('w-[72px]')
    fireEvent.click(screen.getByText('logo'))
    expect(mocks.openLogin).toHaveBeenCalledTimes(1)

    view.rerender(<AppShell user={makeUser({ name: '', email: 'bob@example.com' })} notifications={[]} />)
    expect(screen.getByTestId('avatar')).toHaveAttribute('data-fallback', 'B')
    view.rerender(<AppShell user={makeUser({ name: '', email: '' })} notifications={[]} />)
    expect(screen.getByTestId('avatar')).toHaveAttribute('data-fallback', 'U')
    view.rerender(<AppShell user={makeUser({ name: 'ada', email: 'x' })} notifications={[]} />)
    expect(screen.getByTestId('avatar')).toHaveAttribute('data-fallback', 'A')
    view.unmount()
  })

  it('dismisses non-sticky sidebars when the pathname changes', () => {
    const view = render(<AppShell user={null} notifications={[]} />)
    expect(mocks.dismissNonSticky).not.toHaveBeenCalled()
    mocks.pathname = '/goals'
    view.rerender(<AppShell user={null} notifications={[]} />)
    expect(mocks.dismissNonSticky).toHaveBeenCalledWith('/goals')
    mocks.dismissNonSticky.mockClear()
    view.rerender(<AppShell user={null} notifications={[]} />)
    expect(mocks.dismissNonSticky).not.toHaveBeenCalled()
    view.unmount()
  })
})

describe('AppShell side effects', () => {
  it('wires sync, realtime, preferences, visibility listeners, and cleanup', () => {
    const stopSync = vi.fn()
    const stopRealtime = vi.fn()
    const unsubscribe = vi.fn()
    mocks.initSyncEngine.mockReturnValue(stopSync)
    mocks.connectRealtime.mockReturnValue(stopRealtime)
    mocks.subscribeToLocalPreferenceChanges.mockReturnValue(unsubscribe)
    const onlineHandlers: EventListener[] = []
    const originalAdd = window.addEventListener.bind(window)
    const addSpy = vi.spyOn(window, 'addEventListener').mockImplementation(((
      type: string,
      listener: EventListenerOrEventListenerObject,
      options?: boolean | AddEventListenerOptions,
    ) => {
      if (type === 'online') onlineHandlers.push(listener as EventListener)
      return originalAdd(type as any, listener as any, options)
    }) as any)

    const view = render(<AppShell user={makeUser()} notifications={[]} />)
    expect(mocks.initSyncEngine).toHaveBeenCalledTimes(1)
    expect(mocks.setSyncEnabled).toHaveBeenCalledWith(true)
    expect(mocks.connectRealtime).toHaveBeenCalledWith('u1')
    expect(mocks.subscribeToLocalPreferenceChanges).toHaveBeenCalledWith('u1')
    expect(mocks.syncPreferencesFromServer).toHaveBeenCalledWith('u1')

    mocks.syncPreferencesFromServer.mockClear()
    act(() => {
      window.dispatchEvent(new Event('online'))
      window.dispatchEvent(new Event('focus'))
      window.dispatchEvent(new Event('kylrix:realtime:connected'))
    })
    expect(mocks.syncPreferencesFromServer).toHaveBeenCalledTimes(3)

    mocks.visibilityState = 'hidden'
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(mocks.syncPreferencesFromServer).toHaveBeenCalledTimes(3)
    mocks.visibilityState = 'visible'
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(mocks.syncPreferencesFromServer).toHaveBeenCalledTimes(4)

    expect(onlineHandlers.length).toBeGreaterThanOrEqual(2)
    view.unmount()
    expect(stopSync).toHaveBeenCalledTimes(1)
    expect(stopRealtime).toHaveBeenCalledTimes(1)
    expect(unsubscribe).toHaveBeenCalledTimes(1)
    expect(mocks.setSyncEnabled).toHaveBeenLastCalledWith(false)

    mocks.syncPreferencesFromServer.mockClear()
    onlineHandlers[0](new Event('online'))
    expect(mocks.syncPreferencesFromServer).not.toHaveBeenCalled()
    addSpy.mockRestore()

    mocks.connectRealtime.mockClear()
    mocks.subscribeToLocalPreferenceChanges.mockClear()
    mocks.syncPreferencesFromServer.mockClear()
    const signedOut = render(<AppShell user={null} notifications={[]} />)
    expect(mocks.connectRealtime).not.toHaveBeenCalled()
    expect(mocks.subscribeToLocalPreferenceChanges).not.toHaveBeenCalled()
    expect(mocks.syncPreferencesFromServer).not.toHaveBeenCalled()
    expect(mocks.setSyncEnabled).toHaveBeenLastCalledWith(false)
    signedOut.unmount()
  })

  it('tracks online state and invalidates the router on reconnect', () => {
    setOnline(false)
    const view = render(<AppShell user={null} notifications={[]} />)
    expect(screen.getByTestId('search-panel')).toHaveAttribute('data-online', 'false')
    expect(screen.getByTestId('notifications-online')).toHaveTextContent('false')
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    expect(screen.getByTestId('search-panel')).toHaveAttribute('data-online', 'true')
    expect(mocks.router.invalidate).toHaveBeenCalledTimes(1)
    act(() => {
      window.dispatchEvent(new Event('offline'))
    })
    expect(screen.getByTestId('search-panel')).toHaveAttribute('data-online', 'false')
    view.unmount()
  })

  it('skips trash restore flush when nothing is pending', async () => {
    mocks.flushPendingTrashRestores.mockResolvedValue(0)
    const view = render(<AppShell user={makeUser()} notifications={[]} />)
    await waitFor(() => expect(mocks.flushPendingTrashRestores).toHaveBeenCalledTimes(1))
    await act(async () => {
      await Promise.resolve()
    })
    expect(mocks.flushPendingNow).not.toHaveBeenCalled()
    expect(mocks.router.invalidate).not.toHaveBeenCalled()
    view.unmount()
  })

  it('flushes pending trash restores and invalidates the router', async () => {
    mocks.flushPendingTrashRestores.mockResolvedValue(2)
    const view = render(<AppShell user={makeUser()} notifications={[]} />)
    await waitFor(() => expect(mocks.flushPendingNow).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(mocks.router.invalidate).toHaveBeenCalledTimes(1))
    view.unmount()
  })

  it('stops trash restore work when unmounted before each awaited step', async () => {
    let resolveTrash: (value: number) => void = () => {}
    mocks.flushPendingTrashRestores.mockReturnValue(
      new Promise<number>((resolve) => {
        resolveTrash = resolve
      }),
    )
    const first = render(<AppShell user={makeUser()} notifications={[]} />)
    expect(mocks.flushPendingTrashRestores).toHaveBeenCalledTimes(1)
    first.unmount()
    await act(async () => {
      resolveTrash(1)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.flushPendingNow).not.toHaveBeenCalled()
    expect(mocks.router.invalidate).not.toHaveBeenCalled()

    let resolveFlush: () => void = () => {}
    mocks.flushPendingTrashRestores.mockResolvedValueOnce(1)
    mocks.flushPendingNow.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        resolveFlush = resolve
      }),
    )
    const second = render(<AppShell user={makeUser()} notifications={[]} />)
    await waitFor(() => expect(mocks.flushPendingNow).toHaveBeenCalledTimes(1))
    second.unmount()
    await act(async () => {
      resolveFlush()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.router.invalidate).not.toHaveBeenCalled()
  })

  it('applies remote changes and debounces workspace refreshes', async () => {
    vi.useFakeTimers()
    const vaultChanged = vi.fn()
    const totpChanged = vi.fn()
    window.addEventListener('kylrix:vault-changed', vaultChanged)
    window.addEventListener('kylrix:totp-changed', totpChanged)
    const view = render(<AppShell user={makeUser()} notifications={[]} />)
    const dispatch = (detail: unknown) =>
      act(() => {
        window.dispatchEvent(new CustomEvent('kylrix-remote-change', { detail }))
      })

    dispatch(null)
    dispatch({})
    dispatch({ kind: '' })
    dispatch({ kind: 'unknown' })
    expect(mocks.applyRemotePreferences).not.toHaveBeenCalled()

    dispatch({ kind: 'preferences', payload: { theme: 'dark' } })
    expect(mocks.applyRemotePreferences).toHaveBeenCalledWith('u1', { theme: 'dark' })
    dispatch({ kind: 'preferences' })
    expect(mocks.applyRemotePreferences).toHaveBeenCalledTimes(1)

    dispatch({ kind: 'vault' })
    expect(vaultChanged).toHaveBeenCalledTimes(1)
    dispatch({ kind: 'totp' })
    expect(totpChanged).toHaveBeenCalledTimes(1)

    dispatch({ kind: 'workspace' })
    dispatch({ kind: 'workspace' })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(199)
    })
    expect(mocks.refreshShell).not.toHaveBeenCalled()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1)
    })
    expect(mocks.refreshShell).toHaveBeenCalledWith({ force: true })
    expect(mocks.router.invalidate).toHaveBeenCalledTimes(1)

    mocks.refreshShell.mockRejectedValueOnce(new Error('refresh failed'))
    dispatch({ kind: 'workspace' })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200)
    })
    expect(mocks.refreshShell).toHaveBeenCalledTimes(2)

    mocks.refreshShell.mockClear()
    dispatch({ kind: 'workspace' })
    view.unmount()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200)
    })
    expect(mocks.refreshShell).not.toHaveBeenCalled()

    mocks.applyRemotePreferences.mockClear()
    const signedOut = render(<AppShell user={null} notifications={[]} />)
    dispatch({ kind: 'preferences', payload: { theme: 'light' } })
    expect(mocks.applyRemotePreferences).not.toHaveBeenCalled()
    signedOut.unmount()
    window.removeEventListener('kylrix:vault-changed', vaultChanged)
    window.removeEventListener('kylrix:totp-changed', totpChanged)
  })

  it('handles keyboard shortcuts and open-search events', () => {
    const view = render(<AppShell user={null} notifications={[]} />)
    const search = () => screen.getByTestId('search-panel')
    const dispatchKey = (init: KeyboardEventInit) => {
      const event = new KeyboardEvent('keydown', { cancelable: true, bubbles: true, ...init })
      act(() => {
        window.dispatchEvent(event)
      })
      return event
    }

    let event = dispatchKey({ key: 'k', ctrlKey: true })
    expect(event.defaultPrevented).toBe(true)
    expect(search()).toHaveAttribute('data-open', 'true')
    fireEvent.click(screen.getByText('close-search'))
    expect(search()).toHaveAttribute('data-open', 'false')

    event = dispatchKey({ key: 'F', metaKey: true })
    expect(event.defaultPrevented).toBe(true)
    expect(search()).toHaveAttribute('data-open', 'true')
    fireEvent.click(screen.getByText('close-search'))

    event = dispatchKey({ key: 'x', ctrlKey: true })
    expect(event.defaultPrevented).toBe(false)
    expect(search()).toHaveAttribute('data-open', 'false')
    event = dispatchKey({ key: 'k' })
    expect(event.defaultPrevented).toBe(false)

    act(() => {
      window.dispatchEvent(
        new CustomEvent(OPEN_SEARCH_EVENT, { detail: { query: 'hello', nonce: 7 } }),
      )
    })
    expect(search()).toHaveAttribute('data-open', 'true')
    expect(search()).toHaveAttribute('data-preset', JSON.stringify({ query: 'hello', nonce: 7 }))

    fireEvent.click(screen.getByText('open-search'))
    expect(search()).toHaveAttribute('data-preset', 'null')

    act(() => {
      window.dispatchEvent(new CustomEvent(OPEN_SEARCH_EVENT, { detail: {} }))
    })
    const fallbackPreset = JSON.parse(search().getAttribute('data-preset') ?? 'null')
    expect(fallbackPreset.query).toBe('')
    expect(typeof fallbackPreset.nonce).toBe('number')

    fireEvent.click(screen.getByText('open-notifications'))
    expect(search()).toHaveAttribute('data-open', 'false')
    fireEvent.click(screen.getByText('close-notifications'))

    act(() => {
      window.dispatchEvent(
        new CustomEvent(OPEN_SEARCH_EVENT, { detail: { query: 'second', nonce: 9 } }),
      )
    })
    fireEvent.click(screen.getByText('close-search'))
    expect(search()).toHaveAttribute('data-open', 'false')
    expect(search()).toHaveAttribute('data-preset', 'null')
    view.unmount()
  })
})

describe('AppShell mobile bottom navigation', () => {
  it('renders active tabs only on core surfaces and routes create actions', () => {
    const view = render(<AppShell user={null} notifications={[]} />)
    const setPath = (pathname: string) => {
      mocks.pathname = pathname
      view.rerender(<AppShell user={null} notifications={[]} />)
    }

    for (const path of ['/vault/reset', '/settings', '/other']) {
      setPath(path)
      expect(screen.queryByRole('navigation', { name: 'Bottom Navigation' })).not.toBeInTheDocument()
    }

    const activeCases: Array<[string, string | null]> = [
      ['/ideas', 'Ideas'],
      ['/idea', 'Ideas'],
      ['/notes', 'Ideas'],
      ['/app', 'Ideas'],
      ['/app/one', 'Ideas'],
      ['/goals', 'Goals'],
      ['/goal', 'Goals'],
      ['/events', 'Goals'],
      ['/event', 'Goals'],
      ['/forms', 'Goals'],
      ['/form', 'Goals'],
      ['/vault', 'Vault'],
      ['/vault/totp/one', 'Vault'],
      ['/totp', 'Vault'],
      ['/codes', 'Vault'],
      ['/credentials', null],
    ]
    for (const [path, label] of activeCases) {
      setPath(path)
      const nav = screen.getByRole('navigation', { name: 'Bottom Navigation' })
      const selected = within(nav)
        .getAllByRole('link')
        .filter((link) => link.getAttribute('aria-current') === 'page')
      if (label) {
        expect(selected).toHaveLength(1)
        expect(selected[0]).toHaveTextContent(label)
      } else {
        expect(selected).toHaveLength(0)
      }
    }

    const events: string[] = []
    const record = (event: Event) => events.push(event.type)
    const eventTypes = [
      'kylrix:open-create-goal',
      'kylrix:open-create-event',
      'kylrix:totp-add',
      'kylrix:vault-add',
    ]
    eventTypes.forEach((type) => window.addEventListener(type, record))

    const createCases: Array<[string, string | null, { to: string; search: { new: true } } | null]> = [
      ['/goals', 'kylrix:open-create-goal', { to: '/goals', search: { new: true } }],
      ['/goal', 'kylrix:open-create-goal', { to: '/goals', search: { new: true } }],
      ['/events', 'kylrix:open-create-event', { to: '/events', search: { new: true } }],
      ['/event', 'kylrix:open-create-event', { to: '/events', search: { new: true } }],
      ['/forms', null, { to: '/forms', search: { new: true } }],
      ['/form', null, { to: '/forms', search: { new: true } }],
      ['/totp', 'kylrix:totp-add', null],
      ['/codes', 'kylrix:totp-add', null],
      ['/vault', 'kylrix:vault-add', null],
      ['/ideas', null, { to: '/ideas', search: { new: true } }],
    ]
    for (const [path, expectedEvent, expectedNav] of createCases) {
      setPath(path)
      events.length = 0
      mocks.router.navigate.mockClear()
      fireEvent.click(screen.getByRole('button', { name: 'Create new item' }))
      expect(events).toEqual(expectedEvent ? [expectedEvent] : [])
      if (expectedNav) {
        expect(mocks.router.navigate).toHaveBeenCalledWith(expectedNav)
      } else {
        expect(mocks.router.navigate).not.toHaveBeenCalled()
      }
    }

    eventTypes.forEach((type) => window.removeEventListener(type, record))
    view.unmount()
  })
})
