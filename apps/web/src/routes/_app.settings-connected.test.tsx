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
