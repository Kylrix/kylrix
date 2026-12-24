// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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

function invokeDisabledClick(element: HTMLElement) {
  const key = Object.keys(element).find((candidate) => candidate.startsWith('__reactProps$'))
  const props = key ? (element as any)[key] : null
  props?.onClick?.({ preventDefault() {}, stopPropagation() {} })
}

function setDocumentReferrer(value: string) {
  Object.defineProperty(document, 'referrer', {
    configurable: true,
    value,
  })
}

function rowForText(text: string) {
  const node = screen.getByText(text)
  return node.closest('div.rounded-xl, li') as HTMLElement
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

describe('settings route config and loader', () => {
  it('configures head and validates search params including aliases and admin redirects', () => {
    expect((Route as any).head()).toEqual({ title: 'settings' })

    const validate = (Route as any).validateSearch as (search: Record<string, unknown>) => any
    expect(validate({ tab: ' ADMIN ' })).toEqual({ legacyAdmin: true })
    expect(validate({ tab: 'developer' })).toEqual({ tab: 'developer' })
    expect(validate({ tab: 'account' })).toEqual({ tab: 'general' })
    expect(validate({ tab: 'not-a-tab' })).toEqual({ tab: undefined })
    expect(validate({ tab: 123 })).toEqual({ tab: undefined })
    expect(validate({})).toEqual({ tab: undefined })

    const beforeLoad = (Route as any).beforeLoad as (input: any) => void
    let thrown: unknown
    try {
      beforeLoad({ search: { legacyAdmin: true } })
    } catch (error) {
      thrown = error
    }
    expect(thrown).toEqual({ __redirect: { to: '/admin' } })
    expect(beforeLoad({ search: {} })).toBeUndefined()
  })

  it('loads client snapshots from the shell state and bumps the revision', async () => {
    const user = sessionUser()
    const first = await (Route as any).loader()
    expect(first.user).toBeNull()
    expect(first.offline).toBe(false)
    expect(first.fromServer).toBe(false)
    expect(first.revision).toBeGreaterThan(0)

    mocks.getShellState.mockReturnValue({ user })
    const second = await (Route as any).loader()
    expect(second.user).toEqual(user)
    expect(second.revision).toBe(first.revision + 1)
  })

  it('loads server settings and falls back to empty collections per failing request', async () => {
    vi.stubGlobal('window', undefined)
    const user = sessionUser()
    const detailedProfile = profileDetails()
    const billing = billingStatus()
    const identities = {
      identities: [{ id: 'id-1', provider: 'google', accountId: 'a1', connected: true, createdAt: null }],
      apps: [],
    }
    const schedules = [job()]
    const sessions = [agentSession()]
    const clients = [mcpClient()]
    const oauthClients = [{ id: 'oauth-1' }]
    const tokens = [tokenView()]

    mocks.getCurrentSession.mockResolvedValue(user)
    mocks.listTokens.mockResolvedValue(tokens)
    mocks.getMyProfileDetails.mockResolvedValue(detailedProfile)
    mocks.getBillingStatus.mockResolvedValue(billing)
    mocks.listIdentities.mockResolvedValue(identities)
    mocks.listMyScheduledJobs.mockResolvedValue(schedules)
    mocks.listAgentSessions.mockResolvedValue(sessions)
    mocks.listMcpClients.mockResolvedValue(clients)
    mocks.listOAuthClients.mockResolvedValue(oauthClients)

    const loaded = await (Route as any).loader()
    expect(loaded).toEqual({
      user,
      tokens,
      profile: detailedProfile,
      billing,
      identities,
      schedules,
      agentSessions: sessions,
      mcpClients: clients,
      oauthClients,
      offline: false,
      fromServer: true,
      revision: 0,
    })

    mocks.listTokens.mockRejectedValue(new Error('tokens down'))
    mocks.getMyProfileDetails.mockRejectedValue(new Error('profile down'))
    mocks.getBillingStatus.mockRejectedValue(new Error('billing down'))
    mocks.listIdentities.mockRejectedValue(new Error('identities down'))
    mocks.listMyScheduledJobs.mockRejectedValue(new Error('schedules down'))
    mocks.listAgentSessions.mockRejectedValue(new Error('sessions down'))
    mocks.listMcpClients.mockRejectedValue(new Error('clients down'))
    mocks.listOAuthClients.mockRejectedValue(new Error('oauth down'))

    const fallback = await (Route as any).loader()
    expect(fallback).toMatchObject({
      user,
      tokens: [],
      profile: null,
      billing: null,
      identities: { identities: [], apps: [] },
      schedules: [],
      agentSessions: [],
      mcpClients: [],
      oauthClients: [],
      offline: false,
      fromServer: true,
      revision: 0,
    })
  })

  it('uses the cached shell user when session lookup fails or offline fallback is empty', async () => {
    vi.stubGlobal('window', undefined)
    const cachedUser = sessionUser({ id: 'cached-user' })
    mocks.getCurrentSession.mockRejectedValue(new Error('offline'))
    mocks.readCache.mockResolvedValueOnce([{ user: cachedUser }])
    const cached = await (Route as any).loader()
    expect(cached.user).toEqual(cachedUser)
    expect(cached.offline).toBe(true)
    expect(cached.fromServer).toBe(false)
    expect(cached.revision).toBe(0)
    expect(mocks.readCache).toHaveBeenCalledWith('shell')

    mocks.readCache.mockResolvedValueOnce([])
    const empty = await (Route as any).loader()
    expect(empty.user).toBeNull()
    expect(empty.offline).toBe(true)
  })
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

describe('ScheduledReminders and AgentsSettingsTab', () => {
  it('shows empty scheduled reminders for signed-in users', () => {
    renderSettings({ user: sessionUser(), loader: { schedules: [] } })
    expect(
      screen.getByText(/Nothing scheduled/),
    ).toBeTruthy()
  })

  it('renders MCP clients metadata variants, disconnect success, failure, and busy guards', async () => {
    const clients = [
      mcpClient({
        id: 'oauth-1',
        kind: 'oauth',
        name: 'OAuth Client',
        detail: 'detail-one',
        lastClient: 'Claude',
        scopes: ['read'],
        lastActiveAt: '2025-01-02T00:00:00.000Z',
        connectedAt: '2025-01-01T00:00:00.000Z',
      }),
      mcpClient({
        id: 'key-1',
        kind: 'token',
        name: 'Token Client',
        detail: null,
        lastClient: null,
        scopes: ['read', 'write'],
        lastActiveAt: null,
        connectedAt: '2025-01-01T00:00:00.000Z',
      }),
      mcpClient({
        id: 'key-2',
        kind: 'token',
        name: 'Empty Meta Client',
        detail: null,
        lastClient: null,
        scopes: [],
        lastActiveAt: null,
        connectedAt: null,
      }),
      mcpClient({
        id: 'key-3',
        kind: 'token',
        name: 'Detail Only Client',
        detail: 'only-detail',
        lastClient: null,
        scopes: [],
        lastActiveAt: null,
        connectedAt: null,
      }),
    ]
    renderSettings({
      user: sessionUser(),
      loader: { mcpClients: clients },
      search: { tab: 'agents' },
    })

    expect(screen.getByText('4 connected')).toBeTruthy()
    expect(screen.getByText('OAuth app')).toBeTruthy()
    expect(screen.getAllByText('Agent key').length).toBeGreaterThanOrEqual(3)
    expect(screen.getByText(/via Claude/)).toBeTruthy()
    expect(screen.getByText(/1 permission/)).toBeTruthy()
    expect(screen.getByText(/Last active 2 hours ago/)).toBeTruthy()
    expect(screen.getByText(/Added 2 hours ago/)).toBeTruthy()
    expect(screen.getAllByText(/Connected to MCP/).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText(/detail-one/)).toBeTruthy()
    expect(screen.getAllByText(/only-detail/).length).toBeGreaterThanOrEqual(1)

    // Successful disconnect removes the client.
    const pending = deferred<{ ok: boolean }>()
    mocks.revokeMcpClient.mockReturnValueOnce(pending.promise)
    const oauthRow = rowForText('OAuth Client')
    const disconnectButton = within(oauthRow).getByRole('button', { name: 'Disconnect' })
    fireEvent.click(disconnectButton)
    await flush()
    expect(mocks.revokeMcpClient).toHaveBeenCalledWith({
      data: { kind: 'oauth', id: 'oauth-1' },
    })
    expect(within(oauthRow).getByRole('button', { name: 'Disconnecting…' })).toBeDisabled()
    // Busy guard: invoking another disconnect while busy returns early.
    const otherButton = within(rowForText('Token Client')).getByRole('button', {
      name: 'Disconnect',
    })
    invokeDisabledClick(otherButton)
    expect(mocks.revokeMcpClient).toHaveBeenCalledTimes(1)
    pending.resolve({ ok: true })
    await flush()
    expect(screen.queryByText('OAuth Client')).toBeNull()
    expect(screen.getByText('3 connected')).toBeTruthy()

    // Failure result surfaces the API error.
    mocks.revokeMcpClient.mockResolvedValueOnce({ ok: false, error: 'Cannot revoke client' })
    fireEvent.click(
      within(rowForText('Token Client')).getByRole('button', { name: 'Disconnect' }),
    )
    await flush()
    expect(screen.getByText('Cannot revoke client')).toBeTruthy()

    // Thrown failure surfaces the fallback error.
    mocks.revokeMcpClient.mockRejectedValueOnce(new Error('network'))
    fireEvent.click(
      within(rowForText('Token Client')).getByRole('button', { name: 'Disconnect' }),
    )
    await flush()
    expect(
      screen.getByText('Could not disconnect this MCP client. Try again.'),
    ).toBeTruthy()
  })

  it('renders empty MCP clients and agent sessions with all optional fields', () => {
    const empty = renderSettings({
      user: sessionUser(),
      loader: { mcpClients: [], agentSessions: [] },
      search: { tab: 'agents' },
    })
    expect(screen.getByText('0 connected')).toBeTruthy()
    expect(screen.getByText('No MCP clients connected')).toBeTruthy()
    expect(screen.getByText(/No agent sessions yet/)).toBeTruthy()
    empty.unmount()

    renderSettings({
      user: sessionUser(),
      loader: {
        mcpClients: [],
        agentSessions: [
          agentSession({
            id: 'sess-1',
            title: '',
            harness: null,
            updatedAt: null,
            status: null,
          }),
          agentSession({
            id: 'sess-2',
            title: 'Second session',
            harness: 'codex',
            updatedAt: '2025-01-02T00:00:00.000Z',
            status: 'active',
          }),
        ],
      },
      search: { tab: 'agents' },
    })
    expect(screen.getByText('Untitled session')).toBeTruthy()
    expect(screen.getByText('kylrix')).toBeTruthy()
    expect(screen.getByText(/codex · 2 hours ago/)).toBeTruthy()
    expect(screen.getByText('active')).toBeTruthy()
  })
})

describe('DeveloperTokens', () => {
  it('filters collaborator tokens, revokes keys, reloads, and handles errors and create sidebar', async () => {
    const tokens = [
      tokenView({ id: 'tok-1', name: 'Active Key', scopes: ['a', 'b'], lastUsedAt: '2025-01-02T00:00:00.000Z' }),
      tokenView({ id: 'tok-2', name: 'Never Used Key', status: 'revoked', lastUsedAt: null }),
      tokenView({ id: 'tok-collab', name: 'Collab token', category: 'collaborator_token' }),
    ]
    mocks.listTokens.mockResolvedValue([
      tokenView({ id: 'tok-1', name: 'Active Key' }),
    ])

    renderSettings({
      user: sessionUser(),
      loader: { tokens },
      search: { tab: 'developer' },
    })

    expect(screen.getByText('2 keys')).toBeTruthy()
    expect(screen.getByText(/never used/)).toBeTruthy()
    expect(screen.queryByText('Collab token')).toBeNull()
    expect(screen.getByText(/2 permissions/)).toBeTruthy()
    expect(screen.getAllByText(/· revoked/)).toHaveLength(1)

    // Revoke success reloads tokens and invalidates.
    const pendingRevoke = deferred<void>()
    mocks.revokeToken.mockReturnValueOnce(pendingRevoke.promise)
    fireEvent.click(screen.getByRole('button', { name: 'Revoke' }))
    await flush()
    expect(screen.getByRole('button', { name: 'Revoke' })).toBeDisabled()
    pendingRevoke.resolve()
    await flush()
    await waitFor(() => expect(mocks.router.invalidate).toHaveBeenCalled())
    expect(screen.getByText('1 key')).toBeTruthy()

    // Revoke error with Error message and busy reset.
    mocks.revokeToken.mockRejectedValueOnce(new Error('Revoke failed'))
    fireEvent.click(screen.getByRole('button', { name: 'Revoke' }))
    await flush()
    expect(screen.getByText('Revoke failed')).toBeTruthy()

    // Revoke error with non-Error value.
    mocks.revokeToken.mockRejectedValueOnce('string failure')
    fireEvent.click(screen.getByRole('button', { name: 'Revoke' }))
    await flush()
    expect(screen.getByText('Could not revoke the token')).toBeTruthy()

    // Create sidebar close and created flow.
    fireEvent.click(screen.getByRole('button', { name: 'Create key' }))
    expect(screen.getByTestId('create-token-sidebar').getAttribute('data-open')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'token-close' }))
    expect(screen.getByTestId('create-token-sidebar').getAttribute('data-open')).toBe('false')
    fireEvent.click(screen.getByRole('button', { name: 'Create key' }))
    fireEvent.click(screen.getByRole('button', { name: 'token-created' }))
    await flush()
    await waitFor(() => expect(mocks.listTokens).toHaveBeenCalled())
  })

  it('renders the empty key state and single key label', async () => {
    const empty = renderSettings({
      user: sessionUser(),
      loader: { tokens: [] },
      search: { tab: 'developer' },
    })
    expect(screen.getByText('No agent keys yet')).toBeTruthy()
    empty.unmount()

    renderSettings({
      user: sessionUser(),
      loader: { tokens: [tokenView({ id: 'tok-1', name: 'Single', scopes: [] })] },
      search: { tab: 'developer' },
    })
    expect(screen.getByText('1 key')).toBeTruthy()
    expect(screen.getByText(/0 permissions/)).toBeTruthy()
  })
})

describe('DataTransfer', () => {
  it('exports device data for guests and blocks guest imports while handling busy guards', async () => {
    const exportDeferred = deferred<void>()
    mocks.listLocalIdeas.mockReturnValueOnce(exportDeferred.promise)
    renderSettings({ user: null })

    const exportButton = screen.getByRole('button', { name: /Export this device/ })
    fireEvent.click(exportButton)
    await flush()
    expect(exportButton).toBeDisabled()
    expect(exportButton).toHaveTextContent('Exporting…')
    // Busy guard on export.
    invokeDisabledClick(exportButton)
    expect(mocks.listLocalIdeas).toHaveBeenCalledTimes(1)
    // Busy guard on import while export is in flight.
    const input = screen.getByLabelText(/Import/) as HTMLInputElement
    const file = new File(['{}'], 'data.json', { type: 'application/json' })
    fireEvent.change(input, { target: { files: [file] } })
    exportDeferred.resolve()
    await flush()
    await waitFor(() => expect(mocks.downloadClicks).toHaveLength(1))
    expect(mocks.downloadClicks[0]!.download).toMatch(/^kylrix-device-export-/)

    // Guest import is ignored because the label is pointer-events-none and guard returns.
    expect(input.value).toBe('')
    fireEvent.change(input, { target: { files: [file] } })
    await flush()
    expect(mocks.importAccountData).not.toHaveBeenCalled()

    // Change with no file is ignored.
    fireEvent.change(input, { target: { files: [] } })
    await flush()
  })

  it('exports account data for signed-in users and reports export errors', async () => {
    renderSettings({ user: sessionUser() })
    const exportButton = screen.getByRole('button', { name: /^Export$/ })
    fireEvent.click(exportButton)
    await waitFor(() => expect(mocks.downloadClicks).toHaveLength(1))
    expect(mocks.exportAccountData).toHaveBeenCalled()
    expect(mocks.downloadClicks[0]!.download).toBe('kylrix-export-2025-06-15.json')

    mocks.exportAccountData.mockRejectedValueOnce(new Error('Export denied'))
    fireEvent.click(exportButton)
    await flush()
    expect(screen.getByText('Export denied')).toBeTruthy()

    mocks.exportAccountData.mockRejectedValueOnce('not an error')
    fireEvent.click(exportButton)
    await flush()
    expect(screen.getByText('Could not export your data')).toBeTruthy()
  })

  it('imports account data, reports summary counts, and handles import errors', async () => {
    renderSettings({ user: sessionUser() })
    const input = screen.getByLabelText(/Import/) as HTMLInputElement

    const fileWithText = (text: string) =>
      ({
        text: async () => text,
      }) as unknown as File

    mocks.importAccountData.mockResolvedValueOnce({
      ideas: { imported: 2, skipped: 0 },
      goals: { imported: 0, skipped: 1 },
      events: { imported: 1, skipped: 0 },
    })
    fireEvent.change(input, { target: { files: [fileWithText('{"ideas":[]}')] } })
    await flush()
    expect(mocks.importAccountData).toHaveBeenCalledWith({ data: { payload: { ideas: [] } } })
    expect(screen.getByText(/Imported.*2 ideas/)).toBeTruthy()
    expect(screen.getByText(/1 events/)).toBeTruthy()

    // Imported entries with no positive counts render "nothing new".
    mocks.importAccountData.mockResolvedValueOnce({
      ideas: { imported: 0, skipped: 2 },
    })
    fireEvent.change(input, { target: { files: [fileWithText('{}')] } })
    await flush()
    expect(screen.getByText(/Imported.*nothing new/)).toBeTruthy()

    // Invalid JSON gives Error message.
    fireEvent.change(input, { target: { files: [fileWithText('not-json')] } })
    await flush()
    expect(screen.getByText(/not valid JSON|Unexpected token|JSON\.parse/i)).toBeTruthy()

    // Non-Error rejection uses fallback message.
    mocks.importAccountData.mockRejectedValueOnce('bad')
    fireEvent.change(input, { target: { files: [fileWithText('{}')] } })
    await flush()
    expect(screen.getByText('Could not import that file')).toBeTruthy()
  })

  it('covers import busy label and disabled state during a pending import', async () => {
    renderSettings({ user: sessionUser() })
    const input = screen.getByLabelText(/Import/) as HTMLInputElement
    const importDeferred = deferred<any>()
    mocks.importAccountData.mockReturnValueOnce(importDeferred.promise)
    const file = { text: async () => '{}' } as unknown as File
    fireEvent.change(input, { target: { files: [file] } })
    await flush()
    expect(screen.getByText('Importing…')).toBeTruthy()
    // Busy guard when another change arrives.
    fireEvent.change(input, { target: { files: [file] } })
    expect(mocks.importAccountData).toHaveBeenCalledTimes(1)
    importDeferred.resolve({})
    await flush()
    expect(screen.getByText(/Imported/)).toBeTruthy()
  })
})

describe('ConnectedAccounts', () => {
  function renderConnected(options: {
    identities?: any[]
    apps?: any[]
    clos?: any[]
  } = {}) {
    const identities = options.identities ?? []
    const apps = options.apps ?? []
    mocks.listIdentities.mockResolvedValue({ identities, apps })
    mocks.listFirstPartyClients.mockResolvedValue(options.clos ?? [])
    return renderSettings({
      user: sessionUser(),
      loader: { identities: { identities, apps } },
      search: { tab: 'identities' },
    })
  }

  it('renders linked providers, CLI sessions, apps, and the empty states', async () => {
    const view = renderConnected({
      identities: [
        { id: 'id-google', provider: 'Google', accountId: 'google-42', connected: true, createdAt: null },
        { id: 'id-github', provider: 'GitHub', accountId: '', connected: true, createdAt: null },
      ],
      apps: [],
      clos: [
        { id: 'cli-0', name: 'CLI Zero', lastUsedAt: null, createdAt: null },
      ],
    })
    await flush()
    expect(screen.getByText('ID: google-42')).toBeTruthy()
    expect(screen.getByText('Connected')).toBeTruthy()
    expect(screen.getByText('1 active CLI session')).toBeTruthy()
    expect(screen.getByText('None yet')).toBeTruthy()
    view.unmount()

    // Unlinked providers and CLI list variants.
    const view2 = renderConnected({
      identities: [],
      apps: [
        {
          consentId: 'consent-1',
          clientId: 'client-1',
          name: 'App One',
          uri: null,
          icon: 'https://icon.test/one.png',
          createdAt: null,
        },
        {
          consentId: 'consent-2',
          clientId: 'client-2',
          name: '',
          uri: null,
          icon: null,
          createdAt: null,
        },
      ],
      clos: [
        { id: 'cli-1', name: 'CLI One', lastUsedAt: '2025-01-02T00:00:00.000Z', createdAt: null },
        { id: 'cli-2', name: 'CLI Two', lastUsedAt: null, createdAt: '2025-01-01T00:00:00.000Z' },
        { id: 'cli-3', name: 'CLI Three', lastUsedAt: null, createdAt: null },
      ],
    })
    await flush()
    expect(screen.getAllByText('Not connected')).toHaveLength(2)
    expect(screen.getByText('3 active CLI sessions')).toBeTruthy()
    expect(screen.getByText(/Last used 2 hours ago/)).toBeTruthy()
    expect(screen.getByText(/Signed in 2 hours ago/)).toBeTruthy()
    expect(screen.getByText('CLI Three')).toBeTruthy()
    expect(screen.getByText('CLI session')).toBeTruthy()
    expect(screen.getByText('App One')).toBeTruthy()
    expect(screen.getByText('Unknown app')).toBeTruthy()
    expect(screen.getByText('client-1')).toBeTruthy()
    view2.unmount()

    // Loading state while CLI request is pending.
    const pendingCli = deferred<any[]>()
    mocks.listFirstPartyClients.mockReturnValueOnce(pendingCli.promise)
    mocks.listIdentities.mockResolvedValueOnce({ identities: [], apps: [] })
    const view3 = renderSettings({
      user: sessionUser(),
      loader: { identities: { identities: [], apps: [] } },
      search: { tab: 'identities' },
    })
    await flush()
    expect(screen.getByText('Checking CLI sessions…')).toBeTruthy()
    pendingCli.resolve([])
    await flush()
    expect(screen.getByText('No CLI sessions are logged in.')).toBeTruthy()
    view3.unmount()

    // Fulfilled identities refresh shell, rejected clients keep loading false; rejected identities also handled.
    mocks.listIdentities.mockRejectedValueOnce(new Error('identities fail'))
    mocks.listFirstPartyClients.mockRejectedValueOnce(new Error('clients fail'))
    const view4 = renderSettings({
      user: sessionUser(),
      loader: { identities: { identities: [], apps: [] } },
      search: { tab: 'identities' },
    })
    await flush()
    expect(mocks.refreshShell).toHaveBeenCalledWith({ force: true })
    view4.unmount()
  })

  it('connects providers, toggles busy guards, handles errors, and refreshes shell', async () => {
    renderConnected({
      identities: [],
      apps: [],
      clos: [],
    })
    await flush()
    const googleRow = rowForText('Google')
    const connectButton = within(googleRow).getByRole('button', { name: 'Connect' })

    const linkDeferred = deferred<any>()
    mocks.linkSocial.mockReturnValueOnce(linkDeferred.promise)
    fireEvent.click(connectButton)
    await flush()
    expect(mocks.linkSocial).toHaveBeenCalledWith({
      provider: 'google',
      callbackURL: `${window.location.origin}/settings?tab=identities`,
      errorCallbackURL: `${window.location.origin}/settings?tab=identities`,
    })
    expect(within(googleRow).getByRole('button', { name: '…' })).toBeDisabled()
    // Busy guard on connect.
    invokeDisabledClick(within(googleRow).getByRole('button', { name: '…' }))
    expect(mocks.linkSocial).toHaveBeenCalledTimes(1)
    linkDeferred.resolve({})
    await flush()
    await waitFor(() => expect(mocks.refreshShell).toHaveBeenCalledWith({ force: true }))

    // linkSocial error object with message.
    mocks.linkSocial.mockResolvedValueOnce({ error: { message: 'OAuth failed' } })
    fireEvent.click(within(googleRow).getByRole('button', { name: 'Connect' }))
    await flush()
    expect(screen.getByText('OAuth failed')).toBeTruthy()

    // linkSocial error object without message uses fallback.
    mocks.linkSocial.mockResolvedValueOnce({ error: {} })
    fireEvent.click(within(googleRow).getByRole('button', { name: 'Connect' }))
    await flush()
    expect(screen.getByText('Could not connect this account')).toBeTruthy()

    // Thrown Error uses its message.
    mocks.linkSocial.mockRejectedValueOnce(new Error('Network down'))
    fireEvent.click(within(googleRow).getByRole('button', { name: 'Connect' }))
    await flush()
    expect(screen.getByText('Network down')).toBeTruthy()

    // Thrown non-Error uses fallback.
    mocks.linkSocial.mockRejectedValueOnce('non-error failure')
    fireEvent.click(within(googleRow).getByRole('button', { name: 'Connect' }))
    await flush()
    expect(screen.getByText('Could not connect this account')).toBeTruthy()

    // refreshShell rejection is swallowed.
    mocks.linkSocial.mockResolvedValueOnce({})
    mocks.refreshShell.mockRejectedValueOnce(new Error('refresh failed'))
    fireEvent.click(within(googleRow).getByRole('button', { name: 'Connect' }))
    await flush()
    expect(mocks.refreshShell).toHaveBeenCalled()
  })

  it('disconnects providers and handles errors and busy guards', async () => {
    const initialView = renderConnected({
      identities: [
        { id: 'id-google', provider: 'Google', accountId: 'acct', connected: true, createdAt: null },
      ],
      apps: [],
      clos: [],
    })
    await flush()
    const googleRow = rowForText('Google')
    const disconnectButton = within(googleRow).getByRole('button', { name: 'Disconnect' })

    const unlinkDeferred = deferred<void>()
    mocks.unlinkIdentity.mockReturnValueOnce(unlinkDeferred.promise)
    mocks.refreshShell.mockRejectedValueOnce(new Error('refresh'))
    mocks.router.invalidate.mockRejectedValueOnce(new Error('invalidate'))
    fireEvent.click(disconnectButton)
    await flush()
    expect(mocks.unlinkIdentity).toHaveBeenCalledWith({ data: { id: 'id-google' } })
    expect(within(googleRow).getByRole('button', { name: '…' })).toBeDisabled()
    invokeDisabledClick(within(googleRow).getByRole('button', { name: '…' }))
    expect(mocks.unlinkIdentity).toHaveBeenCalledTimes(1)
    unlinkDeferred.resolve()
    await flush()
    expect(screen.getAllByText('Not connected')).toHaveLength(2)
    initialView.unmount()

    // Direct Error path via disconnect with fresh mount.
    mocks.listIdentities.mockResolvedValue({
      identities: [
        { id: 'id-google', provider: 'Google', accountId: 'acct', connected: true, createdAt: null },
      ],
      apps: [],
    })
    mocks.listFirstPartyClients.mockResolvedValue([])
    mocks.unlinkIdentity.mockRejectedValueOnce(new Error('Unlink failed'))
    const view3 = renderSettings({
      user: sessionUser(),
      loader: {
        identities: {
          identities: [
            { id: 'id-google', provider: 'Google', accountId: 'acct', connected: true, createdAt: null },
          ],
          apps: [],
        },
      },
      search: { tab: 'identities' },
    })
    await flush()
    fireEvent.click(
      within(rowForText('Google')).getByRole('button', { name: 'Disconnect' }),
    )
    await flush()
    expect(screen.getByText('Unlink failed')).toBeTruthy()
    view3.unmount()

    // Non-Error rejection fallback.
    mocks.unlinkIdentity.mockRejectedValueOnce('bad')
    const view4 = renderSettings({
      user: sessionUser(),
      loader: {
        identities: {
          identities: [
            { id: 'id-google', provider: 'Google', accountId: 'acct', connected: true, createdAt: null },
          ],
          apps: [],
        },
      },
      search: { tab: 'identities' },
    })
    await flush()
    fireEvent.click(
      within(rowForText('Google')).getByRole('button', { name: 'Disconnect' }),
    )
    await flush()
    expect(screen.getByText('Could not disconnect this account')).toBeTruthy()
    view4.unmount()
  })

  it('revokes individual apps and all apps with errors and busy guards', async () => {
    const apps = [
      { consentId: 'consent-1', clientId: 'client-1', name: 'App One', uri: null, icon: null, createdAt: null },
      { consentId: 'consent-2', clientId: 'client-2', name: 'App Two', uri: null, icon: 'https://icon', createdAt: null },
    ]
    const initialView = renderConnected({ identities: [], apps, clos: [] })
    await flush()

    const appRow = rowForText('App One')
    const revokeButton = within(appRow).getByRole('button', { name: 'Revoke' })
    const revokeDeferred = deferred<void>()
    mocks.revokeAuthorizedApp.mockReturnValueOnce(revokeDeferred.promise)
    mocks.router.invalidate.mockRejectedValueOnce(new Error('invalidate'))
    fireEvent.click(revokeButton)
    await flush()
    expect(mocks.revokeAuthorizedApp).toHaveBeenCalledWith({ data: { consentId: 'consent-1' } })
    expect(within(appRow).getByRole('button', { name: '…' })).toBeDisabled()
    // Guard while busy: Revoke all is disabled; another app's revoke button click hits busy guard.
    const revokeAllButton = screen.getByRole('button', { name: 'Revoke all' })
    expect(revokeAllButton).toBeDisabled()
    const otherRevoke = within(rowForText('App Two')).getByRole('button', { name: 'Revoke' })
    fireEvent.click(otherRevoke)
    expect(mocks.revokeAuthorizedApp).toHaveBeenCalledTimes(1)
    revokeDeferred.resolve()
    await flush()
    expect(screen.queryByText('App One')).toBeNull()

    // Confirm revoke all flow, cancel, and success.
    fireEvent.click(screen.getByRole('button', { name: 'Revoke all' }))
    expect(screen.getByRole('button', { name: 'Confirm revoke all' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('button', { name: 'Confirm revoke all' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Revoke all' }))
    const allDeferred = deferred<void>()
    mocks.revokeAllAuthorizedApps.mockReturnValueOnce(allDeferred.promise)
    mocks.router.invalidate.mockRejectedValueOnce(new Error('invalidate all'))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm revoke all' }))
    await flush()
    expect(screen.getByRole('button', { name: 'Revoking…' })).toBeDisabled()
    invokeDisabledClick(screen.getByRole('button', { name: 'Revoking…' }))
    expect(mocks.revokeAllAuthorizedApps).toHaveBeenCalledTimes(1)
    allDeferred.resolve()
    await flush()
    expect(screen.getByText('None yet')).toBeTruthy()
    initialView.unmount()

    // Individual revoke Error and non-Error paths.
    const errorApp = { consentId: 'c-err', clientId: 'cl-err', name: 'Err App', uri: null, icon: null, createdAt: null }
    mocks.listIdentities.mockResolvedValue({ identities: [], apps: [errorApp] })
    mocks.listFirstPartyClients.mockResolvedValue([])
    mocks.revokeAuthorizedApp.mockRejectedValueOnce(new Error('Cannot revoke'))
    const errorView = renderSettings({
      user: sessionUser(),
      loader: {
        identities: {
          identities: [],
          apps: [errorApp],
        },
      },
      search: { tab: 'identities' },
    })
    await flush()
    fireEvent.click(within(rowForText('Err App')).getByRole('button', { name: 'Revoke' }))
    await flush()
    expect(screen.getByText('Cannot revoke')).toBeTruthy()
    mocks.revokeAuthorizedApp.mockRejectedValueOnce('bad')
    fireEvent.click(within(rowForText('Err App')).getByRole('button', { name: 'Revoke' }))
    await flush()
    expect(screen.getByText('Could not revoke this app')).toBeTruthy()
    errorView.unmount()

    // Revoke all error paths.
    mocks.listIdentities.mockResolvedValue({ identities: [], apps: [errorApp] })
    mocks.revokeAllAuthorizedApps.mockRejectedValueOnce(new Error('All failed'))
    const allErrView = renderSettings({
      user: sessionUser(),
      loader: {
        identities: {
          identities: [],
          apps: [errorApp],
        },
      },
      search: { tab: 'identities' },
    })
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Revoke all' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm revoke all' }))
    await flush()
    expect(screen.getByText('All failed')).toBeTruthy()
    mocks.revokeAllAuthorizedApps.mockRejectedValueOnce('bad')
    fireEvent.click(screen.getByRole('button', { name: 'Confirm revoke all' }))
    await flush()
    expect(screen.getByText('Could not revoke the connected apps')).toBeTruthy()
    allErrView.unmount()
  })

  it('signs out CLI sessions with busy states and error handling', async () => {
    mocks.listTokens.mockResolvedValue([])
    renderConnected({
      identities: [],
      apps: [],
      clos: [
        { id: 'cli-1', name: 'CLI One', lastUsedAt: null, createdAt: null },
        { id: 'cli-2', name: 'CLI Two', lastUsedAt: null, createdAt: null },
      ],
    })
    await flush()

    const cliRow = screen.getByText('CLI One').closest('li') as HTMLElement
    const button = within(cliRow).getByRole('button', { name: 'Sign out' })
    const pending = deferred<void>()
    mocks.revokeToken.mockReturnValueOnce(pending.promise)
    mocks.router.invalidate.mockRejectedValueOnce(new Error('invalidate'))
    fireEvent.click(button)
    await flush()
    expect(mocks.revokeToken).toHaveBeenCalledWith({ data: { id: 'cli-1' } })
    expect(within(cliRow).getByRole('button', { name: '…' })).toBeDisabled()
    // Another CLI button remains enabled, clicking it hits the busy guard.
    const otherCliRow = screen.getByText('CLI Two').closest('li') as HTMLElement
    fireEvent.click(within(otherCliRow).getByRole('button', { name: 'Sign out' }))
    expect(mocks.revokeToken).toHaveBeenCalledTimes(1)
    pending.resolve()
    await flush()
    expect(screen.queryByText('CLI One')).toBeNull()
    expect(screen.getByText('1 active CLI session')).toBeTruthy()

    mocks.revokeToken.mockRejectedValueOnce(new Error('CLI failed'))
    fireEvent.click(
      within(screen.getByText('CLI Two').closest('li') as HTMLElement).getByRole('button', {
        name: 'Sign out',
      }),
    )
    await flush()
    expect(screen.getByText('CLI failed')).toBeTruthy()

    mocks.revokeToken.mockRejectedValueOnce('bad')
    fireEvent.click(
      within(screen.getByText('CLI Two').closest('li') as HTMLElement).getByRole('button', {
        name: 'Sign out',
      }),
    )
    await flush()
    expect(screen.getByText('Could not sign out this CLI session')).toBeTruthy()
  })

  it('ignores stale connection-card responses after unmount', async () => {
    const discord = deferred<any>()
    const telegram = deferred<any>()
    mocks.listIdentities.mockResolvedValue({ identities: [], apps: [] })
    mocks.listFirstPartyClients.mockResolvedValue([])
    mocks.getDiscordStatus.mockReturnValueOnce(discord.promise)
    mocks.getTelegramStatus.mockReturnValueOnce(telegram.promise)
    const view = renderSettings({
      user: sessionUser(),
      loader: { identities: { identities: [], apps: [] } },
      search: { tab: 'identities' },
    })
    view.unmount()
    discord.resolve(mocks.discordStatus)
    telegram.resolve(mocks.telegramStatus)
    await flush()
  })

  it('ignores connected-account refresh results after unmount', async () => {
    const identities = deferred<any>()
    const clients = deferred<any>()
    mocks.listIdentities.mockReturnValueOnce(identities.promise)
    mocks.listFirstPartyClients.mockReturnValueOnce(clients.promise)
    const view = renderSettings({
      user: sessionUser(),
      loader: { identities: { identities: [], apps: [] } },
      search: { tab: 'identities' },
    })
    view.unmount()
    identities.resolve({ identities: [], apps: [] })
    clients.resolve([])
    await flush()
    expect(mocks.refreshShell).not.toHaveBeenCalled()
  })
})

describe('Discord and Telegram connection cards', () => {
  it('renders Discord status variants, manage sidebar, and handles apply/error paths', async () => {
    const discordDeferred = deferred<any>()
    mocks.listIdentities.mockResolvedValue({ identities: [], apps: [] })
    mocks.listFirstPartyClients.mockResolvedValue([])
    mocks.readCacheSync.mockImplementation((key: string) =>
      key === 'discord-status-cache'
        ? { items: [{ ...mocks.discordStatus, connected: false, connectionCount: 0, configured: false }] }
        : key === 'telegram-status-cache'
          ? { items: [{ ...mocks.telegramStatus, isVerified: false, configured: false }] }
          : undefined,
    )
    mocks.getDiscordStatus.mockReturnValueOnce(discordDeferred.promise)
    mocks.getTelegramStatus.mockReturnValueOnce(deferred<any>().promise)
    mocks.writeCache.mockImplementation(async (key: string) => {
      if (key === 'discord-status-cache' || key === 'telegram-status-cache') {
        throw new Error('cache write fail')
      }
    })

    const view = renderSettings({
      user: sessionUser(),
      loader: { identities: { identities: [], apps: [] } },
      search: { tab: 'identities' },
    })
    await flush()
    expect(
      screen.getByText('This deployment has not enabled the Discord app yet.'),
    ).toBeTruthy()
    expect(
      screen.getByText('This deployment has not enabled the Telegram bot yet.'),
    ).toBeTruthy()

    // Apply status via manage sidebar and close it.
    fireEvent.click(screen.getAllByRole('button', { name: 'Manage' })[0]!)
    expect(screen.getByTestId('discord-manage-sidebar').getAttribute('data-open')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'discord-apply' }))
    await flush()
    expect(screen.getByText('Connected as DiscordUser.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'discord-close' }))
    expect(screen.getByTestId('discord-manage-sidebar').getAttribute('data-open')).toBe('false')

    // Connected with multiple clients.
    mocks.discordStatus = { ...mocks.discordStatus, discordName: null, connectionCount: 2 }
    fireEvent.click(screen.getByRole('button', { name: 'discord-apply' }))
    await flush()
    expect(screen.getByText('Connected · 2 clients.')).toBeTruthy()

    // Resolve the pending getDiscordStatus response, covering success write path.
    discordDeferred.resolve({
      ...mocks.discordStatus,
      connectionCount: undefined,
      connections: [{}, {}],
      connected: false,
    })
    await flush()

    // Telegram apply status and close.
    fireEvent.click(screen.getAllByRole('button', { name: 'Manage' })[1]!)
    expect(screen.getByTestId('telegram-manage-sidebar').getAttribute('data-open')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'telegram-apply' }))
    await flush()
    expect(screen.getByText('Connected as @tguser.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'telegram-close' }))
    expect(screen.getByTestId('telegram-manage-sidebar').getAttribute('data-open')).toBe('false')

    mocks.telegramStatus = { ...mocks.telegramStatus, tgUsername: null }
    fireEvent.click(screen.getByRole('button', { name: 'telegram-apply' }))
    await flush()
    expect(screen.getByText('Connected.')).toBeTruthy()

    mocks.telegramStatus = {
      ...mocks.telegramStatus,
      isVerified: false,
      configured: true,
    }
    fireEvent.click(screen.getByRole('button', { name: 'telegram-apply' }))
    await flush()
    expect(screen.getByText('Pair once, then chat with your workspace.')).toBeTruthy()
    view.unmount()
  })

  it('renders Discord not-connected, pending, and Telegram configured variants', async () => {
    mocks.listIdentities.mockResolvedValue({ identities: [], apps: [] })
    mocks.listFirstPartyClients.mockResolvedValue([])
    const discordPending = deferred<any>()
    const telegramPending = deferred<any>()
    mocks.getDiscordStatus.mockReturnValueOnce(discordPending.promise)
    mocks.getTelegramStatus.mockReturnValueOnce(telegramPending.promise)
    const view = renderSettings({
      user: sessionUser(),
      loader: { identities: { identities: [], apps: [] } },
      search: { tab: 'identities' },
    })
    await flush()
    // Both cards show checking initially.
    expect(screen.getAllByText('Checking connection…')).toHaveLength(2)

    discordPending.resolve({
      signedIn: true,
      configured: true,
      applicationId: 'app',
      connected: false,
      discordName: null,
      activeWorkspaceName: null,
      connectedAt: null,
      connectionCount: 0,
      connections: [],
    })
    mocks.writeCache.mockImplementation(async (key: string) => {
      if (key === 'telegram-status-cache') throw new Error('cache fail')
    })
    telegramPending.resolve({
      signedIn: true,
      configured: true,
      isVerified: false,
      tgUsername: null,
      pairCode: 'PAIR',
      deepLink: null,
      createdAt: null,
    })
    await flush()
    expect(
      screen.getByText('Not connected. Add the bot, then run /pair in Discord.'),
    ).toBeTruthy()
    expect(screen.getByText('Pair once, then chat with your workspace.')).toBeTruthy()
    view.unmount()
  })

  it('swallows Discord and Telegram status fetch rejections', async () => {
    mocks.listIdentities.mockResolvedValue({ identities: [], apps: [] })
    mocks.listFirstPartyClients.mockResolvedValue([])
    mocks.getDiscordStatus.mockRejectedValueOnce(new Error('discord down'))
    mocks.getTelegramStatus.mockRejectedValueOnce(new Error('telegram down'))
    const view = renderSettings({
      user: sessionUser(),
      loader: { identities: { identities: [], apps: [] } },
      search: { tab: 'identities' },
    })
    await flush()
    expect(screen.getAllByText('Checking connection…')).toHaveLength(2)
    view.unmount()
  })
})
