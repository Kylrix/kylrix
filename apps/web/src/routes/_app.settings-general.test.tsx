import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loaderData: null as any,
  search: {} as any,
  shell: { user: null } as any,
  theme: 'system' as any,
  setTheme: vi.fn(),
  openChoice: vi.fn(),
  router: {
    navigate: vi.fn(),
    invalidate: vi.fn(),
    history: { back: vi.fn() },
  },
  readCache: vi.fn(),
  readCacheEntry: vi.fn(),
  readCacheSync: vi.fn(),
  writeCache: vi.fn(),
  getShellState: vi.fn(),
  refreshShell: vi.fn(),
  listLocalIdeas: vi.fn(),
  listLocalGoals: vi.fn(),
  listLocalEvents: vi.fn(),
  listLocalForms: vi.fn(),
  listLocalFlows: vi.fn(),
  cancelMyScheduledJob: vi.fn(),
  listMyScheduledJobs: vi.fn(),
  listAgentSessions: vi.fn(),
  getCurrentSession: vi.fn(),
  exportAccountData: vi.fn(),
  importAccountData: vi.fn(),
  listTokens: vi.fn(),
  revokeToken: vi.fn(),
  listMcpClients: vi.fn(),
  revokeMcpClient: vi.fn(),
  getMyProfileDetails: vi.fn(),
  listIdentities: vi.fn(),
  listFirstPartyClients: vi.fn(),
  revokeAllAuthorizedApps: vi.fn(),
  revokeAuthorizedApp: vi.fn(),
  unlinkIdentity: vi.fn(),
  getBillingStatus: vi.fn(),
  getTelegramStatus: vi.fn(),
  getDiscordStatus: vi.fn(),
  listOAuthClients: vi.fn(),
  signOutAndReset: vi.fn(),
  linkSocial: vi.fn(),
  staticPageHead: vi.fn(),
  formatRelativeTime: vi.fn(),
  writeText: vi.fn(),
  createObjectURL: vi.fn(),
  revokeObjectURL: vi.fn(),
  downloadClicks: [] as { href: string; download: string }[],
  discordStatus: null as any,
  telegramStatus: null as any,
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (options: any) => ({
    path,
    ...options,
    useLoaderData: () => mocks.loaderData,
    useSearch: () => mocks.search,
  }),
  Link: ({ to, params, children, ...rest }: any) => {
    const href =
      typeof to === 'string'
        ? params?.username
          ? `/u/${params.username}`
          : to
        : '#'
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    )
  },
  redirect: vi.fn((options: any) => ({ __redirect: options })),
  useRouter: () => mocks.router,
}))

vi.mock('../lib/site-meta', () => ({
  staticPageHead: mocks.staticPageHead,
}))

vi.mock('../components/common/IdentityAvatar', () => ({
  IdentityAvatar: (props: any) => (
    <div
      data-testid="identity-avatar"
      data-display-name={props.displayName}
      data-username={props.username}
    />
  ),
}))

vi.mock('../components/auth/SignInButton', () => ({
  SignInButton: (props: any) => (
    <button type="button" className={props.className} data-testid="sign-in-button">
      Sign in
    </button>
  ),
}))

vi.mock('../components/shell/ShellSessionProvider', () => ({
  useShellSession: () => mocks.shell,
}))

vi.mock('../lib/auth-client', () => ({
  authClient: { linkSocial: mocks.linkSocial },
}))

vi.mock('../lib/format', () => ({
  formatRelativeTime: mocks.formatRelativeTime,
}))

vi.mock('../lib/offline/store', () => ({
  readCache: mocks.readCache,
  readCacheEntry: mocks.readCacheEntry,
  readCacheSync: mocks.readCacheSync,
  writeCache: mocks.writeCache,
}))

vi.mock('../lib/local-first/freshness', () => ({
  LOCAL_FIRST_TTL_MS: 60_000,
}))

vi.mock('../lib/local-first/shell-store', () => ({
  getShellState: mocks.getShellState,
  refreshShell: mocks.refreshShell,
}))

vi.mock('../lib/local-first/connection-cache', () => ({
  discordStatusCacheKey: () => 'discord-status-cache',
  telegramStatusCacheKey: () => 'telegram-status-cache',
}))

vi.mock('../lib/offline/idea-store', () => ({ listLocalIdeas: mocks.listLocalIdeas }))

vi.mock('../lib/offline/goal-store', () => ({ listLocalGoals: mocks.listLocalGoals }))

vi.mock('../lib/offline/event-store', () => ({ listLocalEvents: mocks.listLocalEvents }))

vi.mock('../lib/offline/form-store', () => ({ listLocalForms: mocks.listLocalForms }))

vi.mock('../lib/offline/flow-store', () => ({ listLocalFlows: mocks.listLocalFlows }))

vi.mock('../server/scheduled-jobs', () => ({
  cancelMyScheduledJob: mocks.cancelMyScheduledJob,
  listMyScheduledJobs: mocks.listMyScheduledJobs,
}))

vi.mock('../server/agents', () => ({ listAgentSessions: mocks.listAgentSessions }))

vi.mock('../server/session', () => ({ getCurrentSession: mocks.getCurrentSession }))

vi.mock('../server/data-transfer', () => ({
  exportAccountData: mocks.exportAccountData,
  importAccountData: mocks.importAccountData,
}))

vi.mock('../server/pats', () => ({
  listTokens: mocks.listTokens,
  revokeToken: mocks.revokeToken,
}))

vi.mock('../server/mcp-clients', () => ({
  listMcpClients: mocks.listMcpClients,
  revokeMcpClient: mocks.revokeMcpClient,
}))

vi.mock('../server/profiles', () => ({
  getMyProfileDetails: mocks.getMyProfileDetails,
}))

vi.mock('../server/identities', () => ({
  listIdentities: mocks.listIdentities,
  listFirstPartyClients: mocks.listFirstPartyClients,
  revokeAllAuthorizedApps: mocks.revokeAllAuthorizedApps,
  revokeAuthorizedApp: mocks.revokeAuthorizedApp,
  unlinkIdentity: mocks.unlinkIdentity,
}))

vi.mock('../server/billing', () => ({ getBillingStatus: mocks.getBillingStatus }))

vi.mock('../server/telegram', () => ({ getTelegramStatus: mocks.getTelegramStatus }))

vi.mock('../server/discord-status', () => ({ getDiscordStatus: mocks.getDiscordStatus }))

vi.mock('../server/oauth-clients', () => ({ listOAuthClients: mocks.listOAuthClients }))

vi.mock('../components/settings/ProfileSidebar', () => ({
  ProfileSidebar: (props: any) => (
    <div data-testid="profile-sidebar" data-open={String(props.open)}>
      <button type="button" onClick={props.onClose}>
        profile-close
      </button>
      <button
        type="button"
        onClick={() =>
          props.onProfileUpdated({
            displayName: 'New Display',
            bio: 'New bio',
            website: 'https://new.example.com',
          })
        }
      >
        profile-save
      </button>
    </div>
  ),
}))

vi.mock('../components/settings/WorkspaceSettings', () => ({
  WorkspaceSettings: () => <div data-testid="workspace-settings" />,
}))

vi.mock('../components/settings/SecurityManagerPanel', () => ({
  SecurityManagerPanel: (props: any) => (
    <div data-testid="security-manager-panel" data-teams={String(props.hasTeams)} />
  ),
}))

vi.mock('../components/settings/AuditLogPanel', () => ({
  AuditLogPanel: (props: any) => <div data-testid="audit-log-panel" data-mode={props.mode} />,
}))

vi.mock('../components/settings/AccountSwitcher', () => ({
  AccountSwitcher: () => <div data-testid="account-switcher" />,
}))

vi.mock('../components/settings/SidebarChoiceField', () => ({
  useSidebarChoice: () => mocks.openChoice,
}))

vi.mock('../components/settings/SecuritySettings', () => ({
  SecuritySettings: (props: any) => (
    <div data-testid="security-settings" data-teams={String(props.hasTeamsAccess)}>
      <button type="button" onClick={props.onOpenSecurityManager}>
        open security manager
      </button>
    </div>
  ),
}))

vi.mock('../components/settings/BillingPanel', () => ({
  BillingPanel: (props: any) => (
    <div
      data-testid="billing-panel"
      data-signed-in={String(props.signedIn)}
      data-tier={props.billing?.tier ?? 'none'}
    />
  ),
}))

vi.mock('../components/settings/CreateTokenSidebar', () => ({
  CreateTokenSidebar: (props: any) => (
    <div data-testid="create-token-sidebar" data-open={String(props.open)}>
      <button type="button" onClick={props.onClose}>
        token-close
      </button>
      <button type="button" onClick={() => void props.onCreated({})}>
        token-created
      </button>
    </div>
  ),
}))

vi.mock('../components/settings/OAuthClientsSettings', () => ({
  OAuthClientsSettings: (props: any) => (
    <div data-testid="oauth-clients-settings">
      <button
        type="button"
        onClick={() => props.onClientsChange([{ id: 'new-oauth-client' }])}
      >
        oauth-change
      </button>
    </div>
  ),
}))

vi.mock('../components/settings/DiscordManageSidebar', () => ({
  DiscordManageSidebar: (props: any) => (
    <div data-testid="discord-manage-sidebar" data-open={String(props.open)}>
      <button type="button" onClick={props.onClose}>
        discord-close
      </button>
      <button type="button" onClick={() => props.onStatusChange(mocks.discordStatus)}>
        discord-apply
      </button>
    </div>
  ),
}))

vi.mock('../components/settings/TelegramManageSidebar', () => ({
  TelegramManageSidebar: (props: any) => (
    <div data-testid="telegram-manage-sidebar" data-open={String(props.open)}>
      <button type="button" onClick={props.onClose}>
        telegram-close
      </button>
      <button type="button" onClick={() => props.onStatusChange(mocks.telegramStatus)}>
        telegram-apply
      </button>
    </div>
  ),
}))

vi.mock('../lib/multi-account', () => ({
  signOutAndReset: mocks.signOutAndReset,
}))

vi.mock('../lib/use-theme', () => ({
  useThemeChoice: () => [mocks.theme, mocks.setTheme],
}))

import { Route } from './_app.settings'

const SettingsPage = (Route as any).component as React.ComponentType

function sessionUser(overrides: Record<string, unknown> = {}) {
  return {
    id: 'user-1',
    name: 'Alice Example',
    username: 'alice',
    email: 'alice@example.com',
    image: null,
    ...overrides,
  } as any
}

function profileDetails(overrides: Record<string, unknown> = {}) {
  return {
    displayName: 'Alice Display',
    bio: 'Short bio',
    website: 'https://example.com/profile',
    ...overrides,
  } as any
}

function billingStatus(overrides: Record<string, unknown> = {}) {
  return {
    tier: 'PRO',
    isPro: true,
    features: { teams: false },
    ...overrides,
  } as any
}

function tokenView(overrides: Record<string, unknown> = {}) {
  return {
    id: 'tok-1',
    name: 'Key One',
    prefix: 'kx_abc',
    category: 'pat',
    agentId: null,
    workspaceId: null,
    scopes: ['ideas:read'],
    status: 'active',
    expiresAt: null,
    lastUsedAt: '2025-01-02T00:00:00.000Z',
    createdAt: '2025-01-01T00:00:00.000Z',
    grant: null,
    firstPartyClient: null,
    ...overrides,
  } as any
}

function job(overrides: Record<string, unknown> = {}) {
  return {
    id: 'job-1',
    toolId: 'notify.user',
    title: 'Reminder one',
    status: 'running',
    nextRunAt: 1_700_000_000_000,
    repeats: true,
    ...overrides,
  } as any
}

function settingsLoader(overrides: Record<string, unknown> = {}) {
  return {
    tokens: [],
    mcpClients: [],
    oauthClients: [],
    profile: null,
    billing: null,
    identities: { identities: [], apps: [] },
    schedules: [],
    agentSessions: [],
    user: null,
    offline: false,
    fromServer: true,
    revision: 0,
    ...overrides,
  } as any
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function flush() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  })
}

function renderSettings(options: {
  user?: any
  shellUser?: any
  loader?: Record<string, unknown>
  search?: Record<string, unknown>
} = {}) {
  const user = options.user === undefined ? sessionUser() : options.user
  mocks.shell = {
    user: options.shellUser === undefined ? user : options.shellUser,
  }
  mocks.search = options.search ?? {}
  mocks.loaderData = settingsLoader({ user, ...options.loader })
  return render(<SettingsPage />)
}

function setDocumentReferrer(value: string) {
  Object.defineProperty(document, 'referrer', {
    configurable: true,
    value,
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.loaderData = null
  mocks.search = {}
  mocks.shell = { user: null }
  mocks.theme = 'system'
  mocks.openChoice.mockReset()
  mocks.setTheme.mockReset()
  mocks.router.navigate.mockReset().mockResolvedValue(undefined)
  mocks.router.invalidate.mockReset().mockResolvedValue(undefined)
  mocks.router.history.back.mockReset()
  mocks.readCache.mockReset().mockResolvedValue([])
  mocks.readCacheEntry.mockReset().mockResolvedValue(null)
  mocks.readCacheSync.mockReset().mockReturnValue(undefined)
  mocks.writeCache.mockReset().mockResolvedValue(undefined)
  mocks.getShellState.mockReset().mockReturnValue(null)
  mocks.refreshShell.mockReset().mockResolvedValue(undefined)
  mocks.listLocalIdeas.mockReset().mockResolvedValue([])
  mocks.listLocalGoals.mockReset().mockResolvedValue([])
  mocks.listLocalEvents.mockReset().mockResolvedValue([])
  mocks.listLocalForms.mockReset().mockResolvedValue([])
  mocks.listLocalFlows.mockReset().mockResolvedValue([])
  mocks.cancelMyScheduledJob.mockReset().mockResolvedValue(undefined)
  mocks.listMyScheduledJobs.mockReset().mockResolvedValue([])
  mocks.listAgentSessions.mockReset().mockResolvedValue([])
  mocks.getCurrentSession.mockReset().mockResolvedValue(null)
  mocks.exportAccountData.mockReset().mockResolvedValue({
    exportedAt: '2025-06-15T10:00:00.000Z',
    data: {},
  })
  mocks.importAccountData.mockReset().mockResolvedValue({})
  mocks.listTokens.mockReset().mockResolvedValue([])
  mocks.revokeToken.mockReset().mockResolvedValue(undefined)
  mocks.listMcpClients.mockReset().mockResolvedValue([])
  mocks.revokeMcpClient.mockReset().mockResolvedValue({ ok: true })
  mocks.getMyProfileDetails.mockReset().mockResolvedValue(null)
  mocks.listIdentities.mockReset().mockResolvedValue({ identities: [], apps: [] })
  mocks.listFirstPartyClients.mockReset().mockResolvedValue([])
  mocks.revokeAllAuthorizedApps.mockReset().mockResolvedValue(undefined)
  mocks.revokeAuthorizedApp.mockReset().mockResolvedValue(undefined)
  mocks.unlinkIdentity.mockReset().mockResolvedValue(undefined)
  mocks.getBillingStatus.mockReset().mockResolvedValue(null)
  mocks.getTelegramStatus.mockReset().mockResolvedValue({
    signedIn: true,
    configured: false,
    isVerified: false,
    tgUsername: null,
    pairCode: null,
    deepLink: null,
    createdAt: null,
  })
  mocks.getDiscordStatus.mockReset().mockResolvedValue({
    signedIn: true,
    configured: false,
    applicationId: null,
    connected: false,
    discordName: null,
    activeWorkspaceName: null,
    connectedAt: null,
    connectionCount: 0,
    connections: [],
  })
  mocks.listOAuthClients.mockReset().mockResolvedValue([])
  mocks.signOutAndReset.mockReset().mockResolvedValue(undefined)
  mocks.linkSocial.mockReset().mockResolvedValue({})
  mocks.staticPageHead.mockReset().mockImplementation((name: string) => ({ title: name }))
  mocks.formatRelativeTime.mockReset().mockReturnValue('2 hours ago')
  mocks.writeText.mockReset().mockResolvedValue(undefined)
  mocks.createObjectURL.mockReset().mockReturnValue('blob:mock-url')
  mocks.revokeObjectURL.mockReset()
  mocks.downloadClicks = []
  mocks.discordStatus = {
    signedIn: true,
    configured: true,
    applicationId: 'app-1',
    connected: true,
    discordName: 'DiscordUser',
    activeWorkspaceName: null,
    connectedAt: null,
    connectionCount: 1,
    connections: [],
  }
  mocks.telegramStatus = {
    signedIn: true,
    configured: true,
    isVerified: true,
    tgUsername: 'tguser',
    pairCode: null,
    deepLink: null,
    createdAt: null,
  }
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: mocks.writeText },
  })
  Object.defineProperty(navigator, 'onLine', {
    configurable: true,
    value: true,
  })
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    value: mocks.createObjectURL,
  })
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    value: mocks.revokeObjectURL,
  })
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    mocks.downloadClicks.push({ href: this.href, download: this.download })
  })
  setDocumentReferrer('')
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('SettingsPage general and navigation', () => {
  it('renders guest general settings, exports local data, and handles back navigation', async () => {
    renderSettings({ user: null, loader: { billing: null } })

    expect(screen.getByText('Guest session')).toBeTruthy()
    expect(screen.queryByTestId('account-switcher')).toBeNull()
    expect(screen.queryByRole('button', { name: /Sign out/ })).toBeNull()

    const themeButtons = screen.getAllByRole('button', { name: /System|Light|Dark/ })
    expect(themeButtons).toHaveLength(3)
    fireEvent.click(themeButtons[2]!)
    expect(mocks.setTheme).toHaveBeenCalledWith('dark')

    // Back falls back to ideas when there is no same-origin referrer/history.
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(mocks.router.navigate).toHaveBeenCalledWith({ to: '/ideas' })

    // Desktop nav and mobile chooser both navigate.
    fireEvent.click(screen.getByRole('button', { name: /Developers/ }))
    expect(mocks.router.navigate).toHaveBeenCalledWith({
      to: '/settings',
      search: { tab: 'developer' },
      replace: true,
    })

    fireEvent.click(screen.getByText('Settings section'))
    expect(mocks.openChoice).toHaveBeenCalled()
    const choiceConfig = mocks.openChoice.mock.calls[0]![0]
    expect(choiceConfig.options).toHaveLength(9)
    choiceConfig.onSelect('billing')
    expect(mocks.router.navigate).toHaveBeenLastCalledWith({
      to: '/settings',
      search: { tab: 'billing' },
      replace: true,
    })

    // Guest device export uses local stores and caches.
    const downloads = mocks.downloadClicks
    mocks.listLocalIdeas.mockResolvedValue([{ id: 'idea-1' }])
    mocks.listLocalGoals.mockResolvedValue([{ id: 'goal-1' }])
    mocks.listLocalEvents.mockResolvedValue([{ id: 'event-1' }])
    mocks.listLocalForms.mockResolvedValue([{ id: 'form-1' }])
    mocks.listLocalFlows.mockResolvedValue([{ id: 'flow-1' }])
    mocks.readCache.mockImplementation(async (key: string) => [{ cached: key }])
    fireEvent.click(screen.getByRole('button', { name: /Export this device/ }))
    await waitFor(() => expect(downloads.length).toBe(1))
    expect(downloads[0]!.download).toMatch(/^kylrix-device-export-\d{4}-\d{2}-\d{2}\.json$/)
    expect(mocks.listLocalIdeas).toHaveBeenCalled()
    expect(mocks.readCache).toHaveBeenCalledWith('ideas')
    expect(mocks.readCache).toHaveBeenCalledWith('flows')
  })

  it('renders signed-in profile details, schedules, referral copy, profile editing, and sign out', async () => {
    const user = sessionUser()
    const profile = profileDetails()
    const loader = {
      profile,
      billing: billingStatus(),
      schedules: [
        job({ id: 'job-1', title: 'Running job', status: 'running', repeats: true }),
        job({ id: 'job-2', title: 'Pending job', status: 'pending', repeats: false }),
      ],
    }
    renderSettings({ user, loader, search: { tab: 'general' } })

    expect(screen.getByText('Alice Display')).toBeTruthy()
    expect(screen.getByText('PRO')).toBeTruthy()
    expect(screen.getAllByText('Short bio').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('@alice')).toBeTruthy()
    expect(screen.getByText('example.com/profile')).toBeTruthy()
    expect(screen.getByTestId('account-switcher')).toBeTruthy()
    expect(screen.getByText('Running job')).toBeTruthy()
    expect(screen.getByText(/Running now/)).toBeTruthy()
    expect(screen.getByText('Pending job')).toBeTruthy()

    // Profile sidebar close and update.
    expect(screen.getByTestId('profile-sidebar').getAttribute('data-open')).toBe('false')
    fireEvent.click(screen.getByRole('button', { name: /Edit profile/ }))
    expect(screen.getByTestId('profile-sidebar').getAttribute('data-open')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'profile-close' }))
    expect(screen.getByTestId('profile-sidebar').getAttribute('data-open')).toBe('false')
    fireEvent.click(screen.getByRole('button', { name: /Edit profile/ }))
    fireEvent.click(screen.getByRole('button', { name: 'profile-save' }))
    await waitFor(() =>
      expect(mocks.writeCache).toHaveBeenCalledWith(
        'settings_snapshot_user-1',
        expect.arrayContaining([
          expect.objectContaining({
            profile: expect.objectContaining({ displayName: 'New Display' }),
          }),
        ]),
      ),
    )

    // Running job cancels with busy state and invalidates the router.
    const cancelDeferred = deferred<void>()
    mocks.cancelMyScheduledJob.mockReturnValueOnce(cancelDeferred.promise)
    const cancelButton = screen.getByRole('button', { name: 'Cancel Running job' })
    fireEvent.click(cancelButton)
    await flush()
    expect(cancelButton).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel Pending job' })).not.toBeDisabled()
    cancelDeferred.resolve()
    await flush()
    await waitFor(() => expect(mocks.router.invalidate).toHaveBeenCalled())
    expect(cancelButton).not.toBeDisabled()

    // Referral copy success and timeout reset.
    const referralCopy = screen.getByRole('button', { name: /Copy link/ })
    mocks.writeText.mockResolvedValue(undefined)
    vi.useFakeTimers()
    await act(async () => {
      fireEvent.click(referralCopy)
      await Promise.resolve()
    })
    expect(mocks.writeText).toHaveBeenCalledWith(
      `${window.location.origin}/?ref=u_alice`,
    )
    expect(screen.getByRole('button', { name: /Copied/ })).toBeTruthy()
    act(() => {
      vi.advanceTimersByTime(1500)
    })
    expect(screen.getByRole('button', { name: /Copy link/ })).toBeTruthy()
    vi.useRealTimers()

    // Clipboard failure is swallowed.
    mocks.writeText.mockRejectedValueOnce(new Error('nope'))
    await act(async () => {
      fireEvent.click(referralCopy)
      await Promise.resolve()
    })
    expect(screen.getByRole('button', { name: /Copy link/ })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /^Sign out$/ }))
    await waitFor(() => expect(mocks.signOutAndReset).toHaveBeenCalled())
  })

  it('handles signed-in profile fallbacks, missing fields, and non-pro billing', () => {
    // profile displayName falsy, user name truthy
    const first = renderSettings({
      user: sessionUser({ username: '', name: 'Fallback Name', id: 'id-fallback' }),
      loader: { profile: null, billing: null },
    })
    expect(screen.getByText('Fallback Name')).toBeTruthy()
    expect(screen.getByText('Not set')).toBeTruthy()
    expect(screen.getAllByText('Not added yet').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByRole('button', { name: /Copy link/ })).toBeTruthy()
    // No username means no public profile link and an id-based referral link.
    expect(screen.queryByText('View public profile')).toBeNull()
    expect(screen.getByTitle(`${window.location.origin}/?ref=id_id-fallback`)).toBeTruthy()
    first.unmount()

    const second = renderSettings({
      user: sessionUser({ username: 'alice', name: '', email: 'a@b.com' }),
      loader: { profile: { displayName: '', bio: '', website: '' }, billing: { tier: 'FREE', isPro: true, features: { teams: false } } },
    })
    expect(screen.getByRole('heading', { name: 'alice' })).toBeTruthy()
    expect(screen.queryByText('FREE')).toBeNull()
    second.unmount()

    renderSettings({
      user: sessionUser({ username: '', name: '', email: 'x@y.com', id: 'id-3' }),
      loader: { profile: { displayName: '', bio: '', website: '' }, billing: { tier: 'FREE', isPro: false, features: { teams: false } } },
    })
    expect(screen.getByRole('heading', { name: 'User Profile' })).toBeTruthy()
  })

  it('handles back navigation with history and same-origin or cross-origin referrers', () => {
    const originalHistoryLength = Object.getOwnPropertyDescriptor(window.history, 'length')
    const setHistoryLength = (value: number) => {
      Object.defineProperty(window.history, 'length', {
        configurable: true,
        value,
      })
    }

    try {
      setHistoryLength(2)
      setDocumentReferrer(`${window.location.origin}/somewhere`)
      const first = renderSettings({ user: null })
      fireEvent.click(screen.getByRole('button', { name: 'Back' }))
      expect(mocks.router.history.back).toHaveBeenCalledTimes(1)
      first.unmount()

      setDocumentReferrer('https://other.example.com/path')
      const second = renderSettings({ user: null })
      fireEvent.click(screen.getByRole('button', { name: 'Back' }))
      expect(mocks.router.navigate).toHaveBeenLastCalledWith({ to: '/ideas' })
      second.unmount()

      setHistoryLength(1)
      setDocumentReferrer(`${window.location.origin}/somewhere`)
      renderSettings({ user: null })
      fireEvent.click(screen.getByRole('button', { name: 'Back' }))
      expect(mocks.router.navigate).toHaveBeenLastCalledWith({ to: '/ideas' })
    } finally {
      if (originalHistoryLength) {
        Object.defineProperty(window.history, 'length', originalHistoryLength)
      } else {
        delete (window.history as any).length
      }
    }
  })

  it('renders guest cards for protected settings tabs', () => {
    const tabs = ['security', 'security-manager', 'identities', 'workspace', 'audit', 'agents', 'developer']
    for (const tab of tabs) {
      const view = renderSettings({ user: null, search: { tab } })
      expect(screen.getByTestId('sign-in-button')).toBeTruthy()
      expect(screen.queryByTestId('security-settings')).toBeNull()
      expect(screen.queryByTestId('workspace-settings')).toBeNull()
      expect(screen.queryByTestId('security-manager-panel')).toBeNull()
      expect(screen.queryByTestId('audit-log-panel')).toBeNull()
      expect(screen.queryByTestId('oauth-clients-settings')).toBeNull()
      view.unmount()
    }
  })

  it('renders billing for guests and users', () => {
    const guest = renderSettings({ user: null, search: { tab: 'billing' } })
    expect(screen.getByTestId('billing-panel').getAttribute('data-signed-in')).toBe('false')
    guest.unmount()

    renderSettings({
      user: sessionUser(),
      loader: { billing: billingStatus({ tier: 'PRO' }) },
      search: { tab: 'billing' },
    })
    expect(screen.getByTestId('billing-panel').getAttribute('data-signed-in')).toBe('true')
    expect(screen.getByTestId('billing-panel').getAttribute('data-tier')).toBe('PRO')
  })

  it('renders user tabs and toggles team access and audit access', () => {
    const security = renderSettings({
      user: sessionUser(),
      loader: { billing: billingStatus({ tier: 'PRO', features: { teams: false } }) },
      search: { tab: 'security' },
    })
    expect(screen.getByTestId('security-settings').getAttribute('data-teams')).toBe('false')
    fireEvent.click(screen.getByRole('button', { name: 'open security manager' }))
    expect(mocks.router.navigate).toHaveBeenLastCalledWith({
      to: '/settings',
      search: { tab: 'security-manager' },
      replace: true,
    })
    security.unmount()

    const manager = renderSettings({
      user: sessionUser(),
      loader: { billing: billingStatus({ tier: 'teams', isPro: true, features: { teams: false } }) },
      search: { tab: 'security-manager' },
    })
    expect(screen.getByTestId('security-manager-panel').getAttribute('data-teams')).toBe('true')
    manager.unmount()

    const workspace = renderSettings({ user: sessionUser(), search: { tab: 'workspace' } })
    expect(screen.getByTestId('workspace-settings')).toBeTruthy()
    workspace.unmount()

    const auditLocked = renderSettings({
      user: sessionUser(),
      loader: { billing: billingStatus({ tier: 'PRO', isPro: true, features: { teams: false } }) },
      search: { tab: 'audit' },
    })
    expect(screen.queryByTestId('audit-log-panel')).toBeNull()
    expect(screen.getByText(/Current plan: PRO/)).toBeTruthy()
    auditLocked.unmount()

    const auditFree = renderSettings({
      user: sessionUser(),
      loader: { billing: null },
      search: { tab: 'audit' },
    })
    expect(screen.getByText(/Current plan: FREE/)).toBeTruthy()
    auditFree.unmount()

    const auditTeams = renderSettings({
      user: sessionUser(),
      loader: { billing: billingStatus({ tier: 'ORG', isPro: true, features: { teams: false } }) },
      search: { tab: 'audit' },
    })
    expect(screen.getByTestId('audit-log-panel').getAttribute('data-mode')).toBe('account')
    auditTeams.unmount()

    const auditFeature = renderSettings({
      user: sessionUser(),
      loader: { billing: billingStatus({ tier: 'PRO', isPro: true, features: { teams: true } }) },
      search: { tab: 'audit' },
    })
    expect(screen.getByTestId('audit-log-panel')).toBeTruthy()
    auditFeature.unmount()

    const identities = renderSettings({
      user: sessionUser(),
      loader: {
        identities: {
          identities: [
            { id: 'id-google', provider: 'Google', accountId: 'google-1', connected: true, createdAt: null },
            { id: 'id-github', provider: 'github', accountId: '', connected: true, createdAt: null },
          ],
          apps: [],
        },
      },
      search: { tab: 'identities' },
    })
    expect(screen.getByText('ID: google-1')).toBeTruthy()
    expect(screen.getByText('Connected')).toBeTruthy()
    identities.unmount()
  })

  it('updates OAuth clients from the developer tab', async () => {
    renderSettings({
      user: sessionUser(),
      loader: { oauthClients: [], tokens: [tokenView()] },
      search: { tab: 'developer' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'oauth-change' }))
    expect(
      mocks.writeCache,
    ).toHaveBeenCalledWith(
      'settings_snapshot_user-1',
      expect.arrayContaining([
        expect.objectContaining({ oauthClients: [{ id: 'new-oauth-client' }] }),
      ]),
    )
  })
})
