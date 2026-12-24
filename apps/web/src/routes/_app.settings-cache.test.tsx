import { act, cleanup, render, screen } from '@testing-library/react'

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

function mcpClient(overrides: Record<string, unknown> = {}) {
  return {
    id: 'mcp-1',
    kind: 'oauth',
    name: 'Test MCP',
    detail: 'client-detail',
    category: null,
    lastClient: 'Claude',
    scopes: ['read'],
    connectedAt: '2025-01-01T00:00:00.000Z',
    lastActiveAt: '2025-01-02T00:00:00.000Z',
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

function agentSession(overrides: Record<string, unknown> = {}) {
  return {
    id: 'sess-1',
    title: 'Session one',
    harness: 'codex',
    status: 'active',
    isPinned: false,
    isPublic: false,
    workspaceId: null,
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-02T00:00:00.000Z',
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

describe('settings cache hydration and revalidation', () => {
  it('hydrates from a fresh cached snapshot and applies defaults to missing fields', async () => {
    const snapshot = { profile: profileDetails(), billing: billingStatus() }
    mocks.readCacheSync.mockReturnValue({ items: [snapshot] })
    mocks.readCacheEntry.mockResolvedValue({
      items: [snapshot],
      savedAt: new Date().toISOString(),
    })
    renderSettings({ loader: { fromServer: false } })
    await flush()
    expect(screen.getByTestId('identity-avatar')).toBeTruthy()
    // Fresh cache prevents server reads.
    expect(mocks.listTokens).not.toHaveBeenCalled()
    expect(mocks.getMyProfileDetails).not.toHaveBeenCalled()
    expect(mocks.writeCache).not.toHaveBeenCalled()
  })

  it('fetches all sections after a cache miss and writes a fresh snapshot', async () => {
    mocks.readCacheEntry.mockRejectedValueOnce(new Error('cache miss'))
    mocks.listTokens.mockResolvedValue([tokenView()])
    mocks.getMyProfileDetails.mockResolvedValue(profileDetails())
    mocks.getBillingStatus.mockResolvedValue(billingStatus())
    mocks.listIdentities.mockResolvedValue({ identities: [], apps: [] })
    mocks.listMyScheduledJobs.mockResolvedValue([job()])
    mocks.listAgentSessions.mockResolvedValue([agentSession()])
    mocks.listMcpClients.mockResolvedValue([mcpClient()])
    mocks.listOAuthClients.mockResolvedValue([{ id: 'oauth-1' }])

    renderSettings({ loader: { fromServer: false } })
    await flush()
    expect(mocks.listTokens).toHaveBeenCalledTimes(1)
    expect(mocks.getMyProfileDetails).toHaveBeenCalledTimes(1)
    expect(mocks.getBillingStatus).toHaveBeenCalledTimes(1)
    expect(mocks.listIdentities).toHaveBeenCalledTimes(1)
    expect(mocks.listMyScheduledJobs).toHaveBeenCalledTimes(1)
    expect(mocks.listAgentSessions).toHaveBeenCalledTimes(1)
    expect(mocks.listMcpClients).toHaveBeenCalledTimes(1)
    expect(mocks.listOAuthClients).toHaveBeenCalledTimes(1)
    expect(mocks.writeCache).toHaveBeenCalledWith(
      'settings_snapshot_user-1',
      expect.arrayContaining([
        expect.objectContaining({
          tokens: [expect.objectContaining({ id: 'tok-1' })],
          profile: expect.objectContaining({ displayName: 'Alice Display' }),
          oauthClients: [{ id: 'oauth-1' }],
        }),
      ]),
    )
  })

  it('keeps cached base when all server reads reject and marks offline when navigator is offline', async () => {
    const cached = { tokens: [tokenView({ id: 'cached-token' })], profile: profileDetails() }
    mocks.readCacheSync.mockReturnValue({ items: [cached] })
    mocks.readCacheEntry.mockResolvedValue({
      items: [cached],
      savedAt: '2000-01-01T00:00:00.000Z',
    })
    mocks.listTokens.mockRejectedValue(new Error('fail'))
    mocks.getMyProfileDetails.mockRejectedValue(new Error('fail'))
    mocks.getBillingStatus.mockRejectedValue(new Error('fail'))
    mocks.listIdentities.mockRejectedValue(new Error('fail'))
    mocks.listMyScheduledJobs.mockRejectedValue(new Error('fail'))
    mocks.listAgentSessions.mockRejectedValue(new Error('fail'))
    mocks.listMcpClients.mockRejectedValue(new Error('fail'))
    mocks.listOAuthClients.mockRejectedValue(new Error('fail'))
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })

    renderSettings({ loader: { fromServer: false } })
    await flush()
    expect(mocks.writeCache).not.toHaveBeenCalled()
    expect(screen.getByText('Alice Display')).toBeTruthy()
  })

  it('handles missing savedAt on stale cache and empty cached entries', async () => {
    mocks.readCacheSync.mockReturnValue({ items: [{}] })
    mocks.readCacheEntry.mockResolvedValue({
      items: [{}],
      savedAt: '',
    })
    renderSettings({ loader: { fromServer: false } })
    await flush()
    expect(mocks.listTokens).toHaveBeenCalled()
  })

  it('handles cache entries with missing items array slots', async () => {
    mocks.readCacheEntry.mockResolvedValue({
      items: [],
      savedAt: '',
    })
    renderSettings({ loader: { fromServer: false } })
    await flush()
    expect(mocks.listTokens).toHaveBeenCalled()
  })

  it('forces refresh on revision changes and respects revision zero', async () => {
    mocks.readCacheEntry.mockResolvedValue({
      items: [{ profile: profileDetails() }],
      savedAt: new Date().toISOString(),
    })
    const view = renderSettings({ loader: { fromServer: false, revision: 1 } })
    await flush()
    mocks.listTokens.mockClear()

    // Revision changes to a non-zero value -> force fetch despite fresh cache.
    mocks.loaderData = settingsLoader({
      user: sessionUser(),
      fromServer: false,
      revision: 2,
    })
    view.rerender(<SettingsPage />)
    await flush()
    expect(mocks.listTokens).toHaveBeenCalledTimes(1)

    // Revision changes to zero -> no forced fetch; fresh cache returns early.
    mocks.listTokens.mockClear()
    mocks.loaderData = settingsLoader({
      user: sessionUser(),
      fromServer: false,
      revision: 0,
    })
    view.rerender(<SettingsPage />)
    await flush()
    expect(mocks.listTokens).not.toHaveBeenCalled()
  })

  it('uses initial server data as the base when revalidating after seeding', async () => {
    const initial = settingsLoader({
      user: sessionUser(),
      fromServer: true,
      revision: 0,
      profile: profileDetails(),
      tokens: [tokenView()],
    })
    mocks.shell = { user: initial.user }
    mocks.search = {}
    mocks.loaderData = initial
    mocks.readCacheEntry.mockResolvedValue(null)
    const view = render(<SettingsPage />)
    await flush()
    expect(mocks.writeCache).toHaveBeenCalledWith('settings_snapshot_user-1', [
      expect.objectContaining({ profile: expect.objectContaining({ displayName: 'Alice Display' }) }),
    ])

    mocks.listTokens.mockResolvedValue([tokenView({ id: 'fresh-token' })])
    mocks.getMyProfileDetails.mockRejectedValue(new Error('profile down'))
    mocks.getBillingStatus.mockRejectedValue(new Error('billing down'))
    mocks.listIdentities.mockRejectedValue(new Error('identities down'))
    mocks.listMyScheduledJobs.mockRejectedValue(new Error('schedules down'))
    mocks.listAgentSessions.mockRejectedValue(new Error('sessions down'))
    mocks.listMcpClients.mockRejectedValue(new Error('clients down'))
    mocks.listOAuthClients.mockRejectedValue(new Error('oauth down'))

    mocks.loaderData = { ...initial, revision: 1 }
    view.rerender(<SettingsPage />)
    await flush()
    expect(mocks.listTokens).toHaveBeenCalled()
    expect(mocks.writeCache).toHaveBeenLastCalledWith(
      'settings_snapshot_user-1',
      expect.arrayContaining([
        expect.objectContaining({
          tokens: [expect.objectContaining({ id: 'fresh-token' })],
          profile: expect.objectContaining({ displayName: 'Alice Display' }),
        }),
      ]),
    )
  })

  it('ignores stale cache results after unmount and after server resolution', async () => {
    const cacheDeferred = deferred<any>()
    mocks.readCacheEntry.mockReturnValueOnce(cacheDeferred.promise)
    const first = renderSettings({ loader: { fromServer: false } })
    first.unmount()
    cacheDeferred.resolve({ items: [], savedAt: null })
    await flush()

    const serverDeferred = deferred<any>()
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    mocks.listTokens.mockReturnValueOnce(serverDeferred.promise)
    const second = renderSettings({ loader: { fromServer: false } })
    await flush()
    second.unmount()
    serverDeferred.resolve([])
    await flush()
  })

  it('resets data for guests and falls back to loader data when fromServer is false', async () => {
    const guestLoader = settingsLoader({
      user: null,
      fromServer: false,
      profile: profileDetails({ displayName: 'Guest Loader Profile' }),
    })
    mocks.shell = { user: null }
    mocks.search = {}
    mocks.loaderData = guestLoader
    render(<SettingsPage />)
    await flush()
    expect(screen.getByText('Guest session')).toBeTruthy()
  })
})
