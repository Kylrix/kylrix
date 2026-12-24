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
