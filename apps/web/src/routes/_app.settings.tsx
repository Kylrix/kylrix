import { useEffect, useRef, useState } from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import {
  Activity,
  AppWindow,
  ArrowLeft,
  BellRing,
  Bot,
  Check,
  ChevronRight,
  Copy,
  CreditCard,
  Download,
  Fingerprint,
  KeyRound,
  LogOut,
  MessageCircle,
  Monitor,
  Moon,
  Plug,
  Send,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Terminal,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { IdentityAvatar } from '../components/common/IdentityAvatar'
import { SignInButton } from '../components/auth/SignInButton'
import { useShellSession } from '../components/shell/ShellSessionProvider'
import { authClient } from '../lib/auth-client'
import { formatRelativeTime } from '../lib/format'
import { readCache, readCacheEntry, readCacheSync, writeCache } from '../lib/offline/store'
import { LOCAL_FIRST_TTL_MS } from '../lib/local-first/freshness'
import { getShellState } from '../lib/local-first/shell-store'
import { listLocalEvents } from '../lib/offline/event-store'
import { listLocalFlows } from '../lib/offline/flow-store'
import { listLocalForms } from '../lib/offline/form-store'
import { listLocalGoals } from '../lib/offline/goal-store'
import { listLocalIdeas } from '../lib/offline/idea-store'
import type { EventItem } from '../server/events'
import type { Flow } from '../server/flows'
import type { UpcomingJob } from '../server/scheduled-jobs'
import { cancelMyScheduledJob, listMyScheduledJobs } from '../server/scheduled-jobs'
import type { Form } from '../server/forms'
import type { Goal } from '../server/goals'
import type { Idea } from '../server/ideas'
import type { AgentSession } from '../server/agents'
import { listAgentSessions } from '../server/agents'
import { getCurrentSession } from '../server/session'
import type { SessionUser } from '../server/session'
import type { ThemeChoice } from '../lib/theme'
import { useThemeChoice } from '../lib/use-theme'
import type { ImportSummary } from '../server/data-transfer'
import { exportAccountData, importAccountData } from '../server/data-transfer'
import type { TokenView } from '../server/pats'
import { createToken, listTokens, revokeToken } from '../server/pats'
import type { McpClient } from '../server/mcp-clients'
import { listMcpClients, revokeMcpClient } from '../server/mcp-clients'
import { SecuritySettings } from '../components/settings/SecuritySettings'
import { WorkspaceSettings } from '../components/settings/WorkspaceSettings'
import { SecurityManagerPanel } from '../components/settings/SecurityManagerPanel'
import { AuditLogPanel } from '../components/settings/AuditLogPanel'
import { AccountSwitcher } from '../components/settings/AccountSwitcher'
import {
  SidebarChoiceButton,
  useSidebarChoice,
} from '../components/settings/SidebarChoiceField'
import type { ChoiceOption } from '../components/settings/SidebarChoiceField'
import { signOutAndReset } from '../lib/multi-account'
import type { ProfileDetails } from '../server/profiles'
import { getMyProfileDetails, updateProfileDetails } from '../server/profiles'
import type { AuthorizedApp, FirstPartyCliSession, LinkedIdentity } from '../server/identities'
import {
  listFirstPartyClients,
  listIdentities,
  revokeAllAuthorizedApps,
  revokeAuthorizedApp,
  unlinkIdentity,
} from '../server/identities'
import { getBillingStatus } from '../server/billing'
import { getTelegramStatus } from '../server/telegram'
import type { TelegramStatus } from '../server/telegram'
import { getDiscordStatus } from '../server/discord-status'
import type { DiscordStatus } from '../server/discord-status'
import { DiscordManageSidebar } from '../components/settings/DiscordManageSidebar'
import {
  discordStatusCacheKey,
  telegramStatusCacheKey,
} from '../lib/local-first/connection-cache'
import { TelegramManageSidebar } from '../components/settings/TelegramManageSidebar'
import { BillingPanel } from '../components/settings/BillingPanel'
import { AdminSettingsPanel } from '../components/admin/AdminSettingsPanel'
import { isCurrentUserAdmin } from '../server/admin'

function downloadJson(payload: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

const SETTINGS_TABS = [
  {
    key: 'general',
    label: 'General',
    icon: Settings2,
    section: 'Account',
    description: 'Profile, appearance, and data tools.',
  },
  {
    key: 'security',
    label: 'Security & 2FA',
    icon: ShieldCheck,
    section: 'Account',
    description: 'Password, passkeys, and signed-in devices.',
  },
  {
    key: 'identities',
    label: 'Connected Apps',
    icon: Fingerprint,
    section: 'Account',
    description: 'Linked sign-in providers, Telegram, Discord, and authorized apps.',
  },
  {
    key: 'workspace',
    label: 'Workspace',
    icon: Users,
    section: 'Workspace',
    description: 'Workspace details, members, and invite links.',
  },
  {
    key: 'agents',
    label: 'Agents & Keys',
    icon: Bot,
    section: 'Workspace',
    description: 'MCP clients, agent sessions, and API keys.',
  },
  {
    key: 'audit',
    label: 'Audit Logs',
    icon: Activity,
    section: 'Trust & Safety',
    description: 'Trace account and workspace activity.',
  },
  {
    key: 'security-manager',
    label: 'Security Manager',
    icon: ShieldAlert,
    section: 'Trust & Safety',
    description: 'Leak detection, scope limits, and key revocation.',
  },
  {
    key: 'billing',
    label: 'Billing & Plans',
    icon: CreditCard,
    section: 'Subscription',
    description: 'Current plan, upgrades, and recent transactions.',
  },
  {
    key: 'admin',
    label: 'Admin',
    icon: ShieldAlert,
    section: 'Operator',
    description: 'Deployment-wide metrics, users, email, and coupons.',
  },
] as const

const NAV_SECTION_ORDER = ['Account', 'Workspace', 'Trust & Safety', 'Subscription', 'Operator'] as const

type SettingsTab = (typeof SETTINGS_TABS)[number]['key']

const TAB_ALIASES: Record<string, SettingsTab> = {
  account: 'general',
  appearance: 'general',
  data: 'general',
  preferences: 'general',
  profile: 'general',
  privacy: 'security',
  '2fa': 'security',
  devices: 'security',
  apps: 'identities',
  connections: 'identities',
  agent: 'agents',
  assistants: 'agents',
  sessions: 'agents',
  mcp: 'agents',
  'mcp-clients': 'agents',
  api: 'agents',
  developer: 'agents',
  developers: 'agents',
  keys: 'agents',
  tokens: 'agents',
  plan: 'billing',
  plans: 'billing',
  subscription: 'billing',
  workspaces: 'workspace',
  securitymanager: 'security-manager',
  leaks: 'security-manager',
  abuse: 'security-manager',
}

function isSettingsTab(value: string): value is SettingsTab {
  return SETTINGS_TABS.some((tab) => tab.key === value)
}

function resolveSettingsTab(value: string): SettingsTab | undefined {
  if (isSettingsTab(value)) return value
  return TAB_ALIASES[value]
}

type SettingsData = {
  tokens: TokenView[]
  mcpClients: McpClient[]
  profile: ProfileDetails | null
  billing: Awaited<ReturnType<typeof getBillingStatus>>
  identities: { identities: LinkedIdentity[]; apps: AuthorizedApp[] }
  schedules: UpcomingJob[]
  agentSessions: AgentSession[]
  isAdmin: boolean
}

type SettingsLoaderData = SettingsData & {
  user: SessionUser | null
  offline: boolean
  fromServer: boolean
  revision: number
}

const EMPTY_SETTINGS: SettingsData = {
  tokens: [],
  mcpClients: [],
  profile: null,
  billing: null,
  identities: { identities: [], apps: [] },
  schedules: [],
  agentSessions: [],
  isAdmin: false,
}

let settingsLoaderRevision = 0

function settingsCacheKey(userId: string): string {
  return `settings_snapshot_${userId}`
}

function settingsDataFrom(loader: SettingsLoaderData): SettingsData {
  return {
    tokens: loader.tokens,
    mcpClients: loader.mcpClients,
    profile: loader.profile,
    billing: loader.billing,
    identities: loader.identities,
    schedules: loader.schedules,
    agentSessions: loader.agentSessions,
    isAdmin: loader.isAdmin,
  }
}

export const Route = createFileRoute('/_app/settings')({
  head: () => ({ meta: [{ title: 'Settings · Kylrix' }] }),
  validateSearch: (search: Record<string, unknown>): { tab?: SettingsTab } => ({
    tab: typeof search.tab === 'string' ? resolveSettingsTab(search.tab) : undefined,
  }),
  loader: async (): Promise<SettingsLoaderData> => {
    if (typeof window !== 'undefined') {
      settingsLoaderRevision += 1
      const snapshot = getShellState()
      return {
        user: snapshot?.user ?? null,
        ...EMPTY_SETTINGS,
        offline: false,
        fromServer: false,
        revision: settingsLoaderRevision,
      }
    }
    const offlineFallback = async (): Promise<SettingsLoaderData> => {
      const cached = await readCache<{ user: SessionUser | null }>('shell')
      return {
        user: cached[0]?.user ?? null,
        ...EMPTY_SETTINGS,
        offline: true,
        fromServer: false,
        revision: 0,
      }
    }

    let user: SessionUser | null
    try {
      user = await getCurrentSession()
    } catch {
      return offlineFallback()
    }

    const [tokens, profile, billing, identities, schedules, agentSessions, mcpClients, isAdmin] =
      await Promise.all([
        listTokens().catch((): TokenView[] => []),
        getMyProfileDetails().catch((): ProfileDetails | null => null),
        getBillingStatus().catch(() => null),
        listIdentities().catch((): { identities: LinkedIdentity[]; apps: AuthorizedApp[] } => ({
          identities: [],
          apps: [],
        })),
        listMyScheduledJobs().catch((): UpcomingJob[] => []),
        listAgentSessions().catch((): AgentSession[] => []),
        listMcpClients().catch((): McpClient[] => []),
        isCurrentUserAdmin().catch(() => false),
      ])
    return {
      user,
      tokens,
      mcpClients,
      profile,
      billing,
      identities,
      schedules,
      agentSessions,
      isAdmin,
      offline: false,
      fromServer: true,
      revision: 0,
    }
  },
  component: SettingsPage,
})

const THEME_OPTIONS: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
]

function SettingsCard({
  children,
  className = '',
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <section
      className={`rounded-[24px] border-2 border-[var(--ob-border)] bg-[var(--ob-surface)] p-5 shadow-[0_18px_48px_-28px_rgba(0,0,0,0.85)] md:p-6 ${className}`}
    >
      {children}
    </section>
  )
}

function SettingsHeading({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon
  title: string
  description?: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--ob-primary)]/25 bg-[var(--ob-primary)]/10 text-[var(--ob-tone-indigo-soft)]">
          <Icon size={18} />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-black tracking-tight text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
            {title}
          </h2>
          {description && (
            <p className="mt-1 text-xs leading-5 text-[var(--ob-text-muted)]">{description}</p>
          )}
        </div>
      </div>
      {action}
    </div>
  )
}

function SettingsPage() {
  const loaderData = Route.useLoaderData()
  const shell = useShellSession()
  const user = shell.user
  const { tab } = Route.useSearch()
  const router = useRouter()
  const openChoice = useSidebarChoice()
  const [theme, setTheme] = useThemeChoice()
  const activeTab: SettingsTab = tab ?? 'general'
  const [origin, setOrigin] = useState('')
  const [copiedReferral, setCopiedReferral] = useState(false)
  const [offline, setOffline] = useState(loaderData.offline)
  const initialFromServer = loaderData.fromServer ? settingsDataFrom(loaderData) : null
  const [settingsData, setSettingsData] = useState<SettingsData>(() => {
    if (initialFromServer) return initialFromServer
    if (user) {
      const cached = readCacheSync<SettingsData>(settingsCacheKey(user.id))
      if (cached?.items[0]) return cached.items[0]
    }
    return settingsDataFrom(loaderData)
  })
  const seededServerRef = useRef(false)
  const lastRevisionRef = useRef(loaderData.revision)
  const {
    tokens,
    mcpClients,
    profile,
    billing,
    identities,
    schedules,
    agentSessions,
    isAdmin,
  } = settingsData
  const visibleTabs = SETTINGS_TABS.filter((entry) => entry.key !== 'admin' || isAdmin)

  useEffect(() => {
    setOrigin(window.location.origin)
  }, [])

  useEffect(() => {
    if (!user?.id) {
      seededServerRef.current = false
      setSettingsData(EMPTY_SETTINGS)
      setOffline(false)
      return
    }
    const cacheKey = settingsCacheKey(user.id)
    const revisionChanged = lastRevisionRef.current !== loaderData.revision
    lastRevisionRef.current = loaderData.revision
    const force = revisionChanged && loaderData.revision !== 0
    let cancelled = false
    const isCancelled = () => cancelled
    const load = async () => {
      if (initialFromServer && !seededServerRef.current) {
        seededServerRef.current = true
        setSettingsData(initialFromServer)
        setOffline(false)
        await writeCache(cacheKey, [initialFromServer])
        return
      }
      const entry = await readCacheEntry<SettingsData>(cacheKey).catch(() => null)
      if (isCancelled()) return
      const cached = entry?.items[0] ?? null
      const fresh = Boolean(entry?.savedAt) && Date.now() - Date.parse(entry.savedAt) < LOCAL_FIRST_TTL_MS
      if (cached) {
        setSettingsData(cached)
        setOffline(false)
      }
      if (!force && fresh) return
      const results = await Promise.allSettled([
        listTokens(),
        getMyProfileDetails(),
        getBillingStatus(),
        listIdentities(),
        listMyScheduledJobs(),
        listAgentSessions(),
        listMcpClients(),
        isCurrentUserAdmin(),
      ])
      if (isCancelled()) return
      const base = cached ?? initialFromServer ?? EMPTY_SETTINGS
      const next: SettingsData = {
        tokens:
          results[0].status === 'fulfilled' ? (results[0].value) : base.tokens,
        profile:
          results[1].status === 'fulfilled'
            ? (results[1].value)
            : base.profile,
        billing:
          results[2].status === 'fulfilled'
            ? (results[2].value)
            : base.billing,
        identities:
          results[3].status === 'fulfilled'
            ? (results[3].value)
            : base.identities,
        schedules:
          results[4].status === 'fulfilled' ? (results[4].value) : base.schedules,
        agentSessions:
          results[5].status === 'fulfilled'
            ? (results[5].value)
            : base.agentSessions,
        mcpClients:
          results[6].status === 'fulfilled'
            ? (results[6].value)
            : base.mcpClients,
        isAdmin:
          results[7].status === 'fulfilled' ? Boolean(results[7].value) : base.isAdmin,
      }
      const allRejected = results.every((result) => result.status === 'rejected')
      const online = typeof navigator === 'undefined' || navigator.onLine !== false
      setSettingsData(next)
      setOffline(!online || allRejected)
      if (results.some((result) => result.status === 'fulfilled')) {
        await writeCache(cacheKey, [next])
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [user?.id, loaderData.revision])

  const pick = (key: SettingsTab) => {
    void router.navigate({ to: '/settings', search: { tab: key }, replace: true })
  }

  const handleBack = () => {
    const hasHistory = typeof window !== 'undefined' && window.history.length > 1
    const referrer = typeof document !== 'undefined' ? document.referrer : ''
    const sameOriginReferrer =
      typeof window !== 'undefined' && !!referrer && referrer.startsWith(window.location.origin)
    if (hasHistory && sameOriginReferrer) {
      router.history.back()
      return
    }
    void router.navigate({ to: '/ideas' })
  }

  const signOut = async () => {
    await signOutAndReset()
  }

  const referralLink =
    user && origin
      ? `${origin}/?ref=${user.username ? `u_${user.username}` : `id_${user.id}`}`
      : ''

  const copyReferral = async () => {
    if (!referralLink) return
    try {
      await navigator.clipboard.writeText(referralLink)
      setCopiedReferral(true)
      window.setTimeout(() => setCopiedReferral(false), 1500)
    } catch {
      // clipboard may be unavailable
    }
  }

  const teamsFeatureFlag = billing?.features.teams === true
  const hasTeamsAccess =
    teamsFeatureFlag ||
    ['TEAMS', 'ORG', 'LIFETIME'].includes(String(billing?.tier ?? '').toUpperCase())
  const hasAuditAccess = hasTeamsAccess

  const guestCard = (message: string) => (
    <SettingsCard>
      <p className="text-sm text-[var(--ob-text-muted)]">
        <SignInButton className="font-medium text-[var(--ob-primary)] hover:underline" /> {message}
      </p>
    </SettingsCard>
  )

  return (
    <>
      <div className="mb-6">
        <button
          type="button"
          onClick={handleBack}
          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border-2 border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 text-xs font-bold text-[var(--ob-text)] transition-colors hover:border-[var(--ob-border-strong)] hover:bg-[var(--ob-hover)]"
        >
          <ArrowLeft size={15} />
          Back
        </button>
      </div>

      <header className="mb-6 flex flex-col gap-1.5">
        <h1 className="text-2xl font-black tracking-tight text-[var(--ob-text-strong)] [font-family:var(--font-display)] md:text-3xl">
          Settings
        </h1>
        <p className="text-xs font-medium text-[var(--ob-text-muted)] md:text-sm">
          Manage your account preferences, subscription, security, and workspaces.
        </p>
      </header>

      <div className="grid w-full min-w-0 grid-cols-1 items-start gap-6 md:gap-8 lg:grid-cols-[248px_minmax(0,1fr)]">
        <aside className="sticky top-[104px] z-10 hidden self-start lg:block">
          <div className="flex w-full min-w-0 flex-col gap-3 rounded-2xl border-2 border-[var(--ob-border)] bg-[var(--ob-panel)] p-3 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--ob-border)] px-2 pt-1 pb-2">
              <span className="font-mono text-[10px] font-bold tracking-widest text-[var(--ob-text-subtle)] uppercase">
                Settings
              </span>
              <span className="rounded border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2 py-0.5 font-mono text-[9px] font-bold text-[var(--ob-text-subtle)]">
                {visibleTabs.length} sections
              </span>
            </div>
            <nav aria-label="Settings" className="flex max-h-[calc(100dvh-220px)] flex-col gap-4 overflow-y-auto pr-0.5">
              {NAV_SECTION_ORDER.map((section) => {
                const tabs = visibleTabs.filter((entry) => entry.section === section)
                if (tabs.length === 0) return null
                return (
                  <div key={section} className="flex flex-col gap-1">
                    <span className="px-2.5 pb-1 font-mono text-[9px] font-bold tracking-widest text-[var(--ob-text-subtle)] uppercase">
                      {section}
                    </span>
                    {tabs.map(({ key, label, icon: Icon, description }) => {
                      const isActive = key === activeTab
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => pick(key)}
                          aria-current={isActive ? 'page' : undefined}
                          title={description}
                          className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border-2 px-3 py-2 text-left text-xs font-bold transition-colors ${
                            isActive
                              ? 'border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                              : 'border-transparent text-[var(--ob-text-muted)] hover:border-[var(--ob-border)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <Icon
                              size={15}
                              className={`shrink-0 ${isActive ? 'text-[var(--ob-primary)]' : 'text-[var(--ob-text-subtle)]'}`}
                            />
                            <span className="truncate">{label}</span>
                          </span>
                          {isActive && (
                            <ChevronRight size={13} className="shrink-0 text-[var(--ob-primary)]" />
                          )}
                        </button>
                      )
                    })}
                  </div>
                )
              })}
            </nav>
          </div>
        </aside>

        <div className="min-w-0 lg:hidden">
          <button
            type="button"
            onClick={() =>
              openChoice({
                title: 'Settings sections',
                subtitle: 'Jump to a settings area',
                options: visibleTabs.map((entry) => {
                  const Icon = entry.icon
                  return {
                    value: entry.key,
                    label: entry.label,
                    description: entry.description,
                    meta: entry.section,
                    icon: <Icon size={15} />,
                  }
                }),
                value: activeTab,
                accent: '#6366F1',
                onSelect: (value) => pick(value as SettingsTab),
              })
            }
            className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border-2 border-[var(--ob-border)] bg-[var(--ob-panel)] px-4 py-3 text-left transition-colors hover:border-[var(--ob-border-strong)]"
          >
            <span className="flex min-w-0 items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--ob-primary)]/25 bg-[var(--ob-primary)]/10 text-[var(--ob-tone-indigo-soft)]">
                {(() => {
                  const ActiveIcon =
                    visibleTabs.find((entry) => entry.key === activeTab)?.icon ?? Settings2
                  return <ActiveIcon size={15} />
                })()}
              </span>
              <span className="min-w-0">
                <span className="block font-mono text-[9px] font-bold tracking-widest text-[var(--ob-text-subtle)] uppercase">
                  Settings section
                </span>
                <span className="block truncate text-sm font-black text-[var(--ob-text-strong)]">
                  {visibleTabs.find((entry) => entry.key === activeTab)?.label ?? 'General'}
                </span>
              </span>
            </span>
            <ChevronRight size={16} className="shrink-0 text-[var(--ob-text-subtle)]" />
          </button>
        </div>

        <div className="relative min-h-[400px] w-full min-w-0 overflow-x-hidden">
          {activeTab === 'general' && (
            <div className="flex flex-col gap-5 pb-12">
              <SettingsCard>
                {user ? (
                  <div className="flex flex-col items-start justify-between gap-5 sm:flex-row sm:items-center">
                    <div className="flex min-w-0 flex-1 items-center gap-4">
                      <IdentityAvatar
                        src={user.image}
                        userId={user.id}
                        displayName={profile?.displayName ?? user.name}
                        username={user.username}
                        email={user.email}
                        size={64}
                        borderRadius={20}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="m-0 truncate text-lg font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
                            {profile?.displayName || user.name || user.username || 'User Profile'}
                          </h2>
                          {user.username && (
                            <span className="rounded-md border border-[var(--ob-primary)]/30 bg-[var(--ob-primary)]/15 px-2 py-0.5 font-mono text-xs text-[var(--ob-tone-indigo-soft)]">
                              @{user.username}
                            </span>
                          )}
                          {billing?.isPro && billing.tier !== 'FREE' && (
                            <span className="rounded-full border border-[var(--ob-success)]/30 bg-[var(--ob-success)]/10 px-2 py-0.5 font-mono text-[9px] font-black tracking-wider text-[var(--ob-success)] uppercase">
                              {billing.tier}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 mb-0 line-clamp-2 truncate text-xs font-medium text-[var(--ob-text-muted)]">
                          {profile?.bio || user.email || 'Manage your public persona, avatar, and bio'}
                        </p>
                      </div>
                    </div>
                    {user.username && (
                      <Link
                        to="/u/$username"
                        params={{ username: user.username }}
                        className="flex h-10 w-full shrink-0 items-center justify-center gap-2 rounded-xl border-2 border-[var(--ob-primary)] bg-[var(--ob-primary)] px-4 text-xs font-extrabold text-white transition-opacity hover:opacity-90 sm:w-auto"
                      >
                        View public profile
                      </Link>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                    <div>
                      <h2 className="text-lg font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
                        Guest session
                      </h2>
                      <p className="mt-1 text-xs leading-5 text-[var(--ob-text-muted)]">
                        Sign in to keep your ideas, goals, and vault items tied to your account
                        across devices.
                      </p>
                    </div>
                    <SignInButton className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl border-2 border-[var(--ob-primary)] bg-[var(--ob-primary)] px-5 text-xs font-extrabold text-white transition-opacity hover:opacity-90" />
                  </div>
                )}
              </SettingsCard>

              <SettingsCard>
                <SettingsHeading
                  icon={Settings2}
                  title="Profile details"
                  description="Update the name, handle, bio, and website shown on your public profile."
                />
                {user ? (
                  <ProfileForm user={user} profile={profile} />
                ) : (
                  <p className="mt-3 text-sm text-[var(--ob-text-muted)]">
                    Sign in to edit your profile details.
                  </p>
                )}
              </SettingsCard>

              {user && (
                <SettingsCard>
                  <SettingsHeading
                    icon={UserPlus}
                    title="Accounts on this device"
                    description="Switch between saved accounts without signing out, or add another account to this device."
                  />
                  <div className="mt-4">
                    <AccountSwitcher />
                  </div>
                </SettingsCard>
              )}

              <SettingsCard>
                <SettingsHeading
                  icon={Monitor}
                  title="Appearance"
                  description="Follow your device, or pin a theme. Changes sync automatically to your other signed-in devices."
                />
                <div className="mt-4 flex flex-wrap gap-2">
                  {THEME_OPTIONS.map(({ value, label, icon: Icon }) => {
                    const isActive = theme === value
                    return (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => setTheme(value)}
                        className={`flex items-center gap-2 rounded-xl border-2 px-3.5 py-2 text-sm font-medium transition-colors ${
                          isActive
                            ? 'border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                            : 'border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]'
                        }`}
                      >
                        <Icon size={15} />
                        {label}
                        {isActive && <Check size={14} className="text-[var(--ob-primary)]" />}
                      </button>
                    )
                  })}
                </div>
              </SettingsCard>

              {user && (
                <SettingsCard>
                  <SettingsHeading
                    icon={BellRing}
                    title="Scheduled reminders"
                    description="Goal deadlines and event start times schedule a reminder automatically. Cancel one here to stop it."
                  />
                  <ScheduledReminders jobs={schedules} />
                </SettingsCard>
              )}

              <SettingsCard>
                <SettingsHeading
                  icon={Download}
                  title="Export or import your data"
                  description="Export everything as JSON, or bring a previous export back in. Vault and TOTP entries stay encrypted; unlock them with your master password after importing."
                />
                <DataTransfer signedIn={Boolean(user)} />
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t-2 border-[var(--ob-border)] pt-4">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[var(--ob-text-strong)]">Trash bin</p>
                    <p className="mt-0.5 text-xs text-[var(--ob-text-muted)]">
                      Review and manage recently deleted ideas, goals, events, forms, vault items, and
                      codes.
                    </p>
                  </div>
                  <Link
                    to="/trash"
                    className="inline-flex h-9 shrink-0 items-center gap-2 rounded-xl border-2 border-[var(--ob-border)] px-3.5 text-xs font-bold text-[var(--ob-text)] transition-colors hover:border-[var(--ob-border-strong)] hover:bg-[var(--ob-hover)]"
                  >
                    <Trash2 size={14} />
                    Open trash
                  </Link>
                </div>
              </SettingsCard>

              {user && (
                <SettingsCard>
                  <SettingsHeading
                    icon={Users}
                    title="Referral & growth"
                    description="Share Kylrix with others and grow your trusted network."
                  />
                  <div className="mt-4 flex min-w-0 items-center gap-2 rounded-xl border-2 border-[var(--ob-border)] bg-[var(--ob-canvas)] p-1.5 pl-3">
                    <input
                      type="text"
                      readOnly
                      value={referralLink}
                      aria-label="Referral link"
                      className="min-w-0 flex-1 truncate border-none bg-transparent font-mono text-xs text-[var(--ob-link)] outline-none select-all"
                    />
                    <button
                      type="button"
                      onClick={() => void copyReferral()}
                      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--ob-primary)] bg-[var(--ob-primary)] px-3.5 text-xs font-bold text-white shadow-md transition-opacity hover:opacity-90"
                    >
                      {copiedReferral ? <Check size={13} /> : <Copy size={13} />}
                      <span>{copiedReferral ? 'Copied' : 'Copy link'}</span>
                    </button>
                  </div>
                </SettingsCard>
              )}

              {user && (
                <SettingsCard className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                  <div>
                    <h2 className="text-base font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
                      Sign out
                    </h2>
                    <p className="mt-1 text-xs leading-5 text-[var(--ob-text-muted)]">
                      End your active session on this device cleanly.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    className="inline-flex h-10 w-full shrink-0 items-center justify-center gap-2 rounded-xl border-2 border-[var(--ob-danger)]/40 bg-[var(--ob-panel)] px-5 text-xs font-extrabold text-[var(--ob-danger)] transition-colors hover:bg-[var(--ob-danger)]/10 sm:w-auto"
                  >
                    <LogOut size={14} />
                    Sign out
                  </button>
                </SettingsCard>
              )}
            </div>
          )}

          {activeTab === 'security' && (
            !user ? (
              <div className="pb-12">
                {guestCard('to manage your password, passkeys, and signed-in devices.')}
              </div>
            ) : (
              <SecuritySettings
                userId={user.id}
                hasTeamsAccess={hasTeamsAccess}
                onOpenSecurityManager={() => pick('security-manager')}
              />
            )
          )}

          {activeTab === 'security-manager' && (
            <div className="flex flex-col gap-5 pb-12">
              <div>
                <h2 className="flex items-center gap-2 text-xl font-black tracking-tight text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
                  <ShieldAlert size={22} className="text-[var(--ob-primary)]" />
                  Security Manager
                </h2>
                <p className="mt-1 text-xs font-semibold text-[var(--ob-text-muted)]">
                  Automatic leak detection, scope restriction, abuse alerts, and instant remote
                  revocation for team keys.
                </p>
              </div>
              {!user ? guestCard('to protect keys with Security Manager.') : <SecurityManagerPanel hasTeams={hasTeamsAccess} />}
            </div>
          )}

          {activeTab === 'identities' && (
            <div className="flex flex-col gap-5 pb-12">
              {!user ? (
                guestCard('to connect sign-in providers and review authorized apps.')
              ) : (
                <SettingsCard>
                  <SettingsHeading
                    icon={Fingerprint}
                    title="Connected Apps"
                    description="Sign-in methods, first-party Kylrix clients, and third-party apps you allowed to use Sign in with Kylrix."
                  />
                  <ConnectedAccounts identities={identities.identities} apps={identities.apps} />
                </SettingsCard>
              )}
            </div>
          )}

          {activeTab === 'workspace' && (
            <div className="flex flex-col gap-5 pb-12">
              <div>
                <h2 className="flex items-center gap-2 text-xl font-black tracking-tight text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
                  <Users size={22} className="text-[var(--ob-primary)]" />
                  Workspace
                </h2>
                <p className="mt-1 text-xs font-semibold text-[var(--ob-text-muted)]">
                  Details, members, and invite links for the workspace you are currently using.
                </p>
              </div>
              {!user ? (
                guestCard('to manage workspaces, members, and invite links.')
              ) : (
                <WorkspaceSettings />
              )}
            </div>
          )}

          {activeTab === 'audit' && (
            <div className="flex flex-col gap-5 pb-12">
              <div>
                <h2 className="flex items-center gap-2 text-xl font-black tracking-tight text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
                  <Activity size={22} className="text-[var(--ob-primary)]" />
                  Audit Logs
                </h2>
                <p className="mt-1 text-xs font-semibold text-[var(--ob-text-muted)]">
                  Trace collaboration, workspace, security, and plan activity across your account.
                </p>
              </div>
              {!user ? (
                guestCard('to view audit logs for your account.')
              ) : hasAuditAccess ? (
                <AuditLogPanel mode="account" />
              ) : (
                <SettingsCard>
                  <span className="inline-flex items-center gap-2 rounded-full border border-[var(--ob-primary)]/30 bg-[var(--ob-primary)]/10 px-3 py-1 font-mono text-[10px] font-bold tracking-wider text-[var(--ob-tone-indigo-soft)] uppercase">
                    <ShieldCheck size={12} />
                    Teams plan exclusive
                  </span>
                  <h3 className="mt-3 text-lg font-black tracking-tight text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
                    Audit Logs are unlocked with Teams
                  </h3>
                  <p className="mt-2 max-w-xl text-xs leading-relaxed font-medium text-[var(--ob-text-muted)]">
                    See collaborator invites, workspace changes, API key activity, and plan events in
                    one trail. Organization audit history is included with the Teams and Organization
                    plans. Team creation and collaborator sharing remain free on every plan.
                  </p>
                  <div className="mt-4 flex flex-col items-start gap-2 sm:flex-row sm:items-center">
                    <Link
                      to="/pricing"
                      className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border-2 border-[var(--ob-primary)] bg-[var(--ob-primary)] px-5 text-xs font-extrabold text-white shadow-[0_0_20px_rgba(99,102,241,0.35)] transition-opacity hover:opacity-90"
                    >
                      Upgrade to Teams plan
                    </Link>
                    <span className="font-mono text-[10px] text-[var(--ob-text-subtle)]">
                      Current plan: {billing?.tier ?? 'FREE'}
                    </span>
                  </div>
                </SettingsCard>
              )}
            </div>
          )}

          {activeTab === 'agents' && (
            <div className="flex flex-col gap-5 pb-12">
              <div>
                <h2 className="flex items-center gap-2 text-xl font-black tracking-tight text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
                  <Bot size={22} className="text-[var(--ob-primary)]" />
                  Agents & Keys
                </h2>
                <p className="mt-1 text-xs font-semibold text-[var(--ob-text-muted)]">
                  Connected MCP clients, shared agent sessions, and keys for scripts and autonomous
                  agents.
                </p>
              </div>
              {!user ? (
                guestCard('to manage MCP clients, agent sessions, and agent keys.')
              ) : (
                <AgentsSettingsTab
                  initialTokens={tokens}
                  initialMcpClients={mcpClients}
                  agentSessions={agentSessions}
                />
              )}
            </div>
          )}

          {activeTab === 'billing' && (
            <BillingPanel billing={billing} signedIn={Boolean(user)} />
          )}

          {activeTab === 'admin' && (
            <>
              {isAdmin ? (
                <AdminSettingsPanel />
              ) : (
                <SettingsCard>
                  <SettingsHeading
                    icon={ShieldAlert}
                    title="Admin"
                    description="This section is only available to deployment administrators."
                  />
                  <p className="mt-4 text-sm text-[var(--ob-text-muted)]">
                    Your account does not have admin access on this deployment.
                  </p>
                </SettingsCard>
              )}
            </>
          )}
        </div>
      </div>
    </>
  )
}

function formatRunAt(epochMs: number): string {
  return new Date(epochMs).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

function ScheduledReminders({ jobs }: { jobs: UpcomingJob[] }) {
  const router = useRouter()
  const [busyId, setBusyId] = useState<string | null>(null)

  async function cancel(jobId: string) {
    setBusyId(jobId)
    try {
      await cancelMyScheduledJob({ data: { id: jobId } })
      await router.invalidate()
    } finally {
      setBusyId(null)
    }
  }

  if (jobs.length === 0) {
    return (
      <p className="mt-3 text-xs text-[var(--ob-text-subtle)]">
        Nothing scheduled. Add a deadline or a start time and a reminder appears here.
      </p>
    )
  }

  return (
    <ul className="mt-3 divide-y divide-[var(--ob-border)] border-t border-[var(--ob-border)]">
      {jobs.map((job) => (
        <li key={job.id} className="flex items-center justify-between gap-3 py-2.5">
          <div className="min-w-0">
            <p className="truncate text-sm text-[var(--ob-text-strong)]">{job.title}</p>
            <p className="text-xs text-[var(--ob-text-subtle)]">
              {formatRunAt(job.nextRunAt)}
              {job.status === 'running' ? ' · Running now' : ''}
              {job.repeats ? ' · Repeats' : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => cancel(job.id)}
            disabled={busyId === job.id}
            className="shrink-0 rounded-lg border border-[var(--ob-border)] p-1.5 text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] disabled:opacity-50"
            aria-label={`Cancel ${job.title}`}
          >
            <Trash2 size={14} />
          </button>
        </li>
      ))}
    </ul>
  )
}

const TOKEN_SCOPE_OPTIONS: { value: string; label: string }[] = [
  { value: 'notes:read', label: 'Read ideas' },
  { value: 'notes:write', label: 'Write ideas' },
  { value: 'goals:read', label: 'Read goals' },
  { value: 'goals:write', label: 'Write goals' },
  { value: 'events:read', label: 'Read events' },
  { value: 'events:write', label: 'Write events' },
  { value: 'forms:read', label: 'Read forms' },
  { value: 'workspaces:read', label: 'Read workspaces' },
  { value: 'tags:read', label: 'Read tags' },
  { value: 'objects:read', label: 'Search everything' },
  { value: 'agents:read', label: 'Read agent sessions' },
  { value: 'agents:write', label: 'Write agent sessions' },
  { value: 'profile:read', label: 'Read profile' },
]

const DEFAULT_SCOPES = [
  'profile:read',
  'notes:read',
  'notes:write',
  'goals:read',
  'goals:write',
  'events:read',
  'events:write',
  'workspaces:read',
  'tags:read',
  'objects:read',
]

const EXPIRY_OPTIONS: ChoiceOption[] = [
  { value: '0', label: 'Never', description: 'The key stays active until you revoke it.' },
  { value: '30', label: '30 days', description: 'Expires after 30 days.' },
  { value: '90', label: '90 days', description: 'Expires after 90 days.' },
  { value: '365', label: '1 year', description: 'Expires after one year.' },
]

function expiryLabel(value: string): string {
  return EXPIRY_OPTIONS.find((option) => option.value === value)?.label ?? 'Never'
}

function AgentsSettingsTab({
  initialTokens,
  initialMcpClients,
  agentSessions,
}: {
  initialTokens: TokenView[]
  initialMcpClients: McpClient[]
  agentSessions: AgentSession[]
}) {
  const [mcpClients, setMcpClients] = useState(initialMcpClients)
  useEffect(() => {
    setMcpClients(initialMcpClients)
  }, [initialMcpClients])
  const [busyClient, setBusyClient] = useState<string | null>(null)
  const [clientError, setClientError] = useState<string | null>(null)

  const disconnectClient = async (client: McpClient) => {
    if (busyClient) return
    const key = `${client.kind}:${client.id}`
    setBusyClient(key)
    setClientError(null)
    try {
      const result = await revokeMcpClient({
        data: { kind: client.kind, id: client.id },
      })
      if (!result.ok) {
        setClientError(result.error)
        return
      }
      setMcpClients((current) =>
        current.filter(
          (item) => !(item.kind === client.kind && item.id === client.id),
        ),
      )
    } catch {
      setClientError('Could not disconnect this MCP client. Try again.')
    } finally {
      setBusyClient(null)
    }
  }

  return (
    <>
      <SettingsCard>
        <SettingsHeading
          icon={Plug}
          title="MCP clients"
          description="Agents and apps currently connected to your account over MCP. Disconnect anything you no longer use."
          action={
            <span className="rounded-full border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-1 text-[10px] font-semibold text-[var(--ob-text-muted)]">
              {mcpClients.length} connected
            </span>
          }
        />
        {clientError && (
          <p className="mt-3 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-3 py-2 text-xs font-medium text-[var(--ob-danger)]">
            {clientError}
          </p>
        )}
        {mcpClients.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-5">
            <p className="text-sm font-semibold text-[var(--ob-text-strong)]">
              No MCP clients connected
            </p>
            <p className="mt-1 text-xs leading-5 text-[var(--ob-text-muted)]">
              Connect an agent from your MCP client with OAuth or an agent key. New clients appear
              here with the client name and latest activity.
            </p>
          </div>
        ) : (
          <ul className="mt-4 flex flex-col gap-2">
            {mcpClients.map((client) => {
              const isOauth = client.kind === 'oauth'
              const busy = busyClient === `${client.kind}:${client.id}`
              const metaParts = [
                client.lastClient ? `via ${client.lastClient}` : null,
                client.scopes.length > 0
                  ? `${client.scopes.length} permission${client.scopes.length === 1 ? '' : 's'}`
                  : null,
                client.lastActiveAt
                  ? `Last active ${formatRelativeTime(client.lastActiveAt)}`
                  : client.connectedAt
                    ? `Added ${formatRelativeTime(client.connectedAt)}`
                    : null,
              ].filter(Boolean)
              return (
                <li
                  key={`${client.kind}:${client.id}`}
                  className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-text-muted)]">
                    {isOauth ? <AppWindow size={15} /> : <KeyRound size={15} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold text-[var(--ob-text-strong)]">
                        {client.name}
                      </p>
                      <span className="rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ob-text-subtle)]">
                        {isOauth ? 'OAuth app' : 'Agent key'}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-[var(--ob-text-subtle)]">
                      {client.detail ? <span className="font-mono">{client.detail}</span> : null}
                      {client.detail && metaParts.length > 0 ? ' · ' : ''}
                      {metaParts.join(' · ') || 'Connected to MCP'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={Boolean(busyClient)}
                    onClick={() => void disconnectClient(client)}
                    className="shrink-0 rounded-lg border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-danger)]/40 hover:text-[var(--ob-danger)] disabled:opacity-50"
                  >
                    {busy ? 'Disconnecting…' : 'Disconnect'}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </SettingsCard>

      <SettingsCard>
        <SettingsHeading
          icon={Bot}
          title="Agent sessions"
          description="Shared sessions for continuing work across Claude Code, Codex, and your phone."
          action={
            <Link
              to="/agents"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ob-primary)] hover:underline"
            >
              Open sessions
              <ChevronRight size={13} />
            </Link>
          }
        />
        {agentSessions.length === 0 ? (
          <p className="mt-4 text-xs text-[var(--ob-text-subtle)]">
            No agent sessions yet. Start one from the workspace copilot in the top bar or from the
            Agents page.
          </p>
        ) : (
          <ul className="mt-4 flex flex-col gap-2">
            {agentSessions.slice(0, 6).map((session) => (
              <li
                key={session.id}
                className="flex items-center gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-text-subtle)]">
                  <Bot size={14} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-[var(--ob-text-strong)]">
                    {session.title || 'Untitled session'}
                  </p>
                  <p className="text-[11px] text-[var(--ob-text-subtle)]">
                    {session.harness ?? 'kylrix'}
                    {session.updatedAt ? ` · ${formatRelativeTime(session.updatedAt)}` : ''}
                  </p>
                </div>
                {session.status && (
                  <span className="shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)] uppercase">
                    {session.status}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </SettingsCard>

      <SettingsCard>
        <SettingsHeading
          icon={KeyRound}
          title="Agent keys"
          description="Scoped tokens for scripts, MCP clients, and autonomous agents. Each key is shown once, so copy it before you leave."
        />
        <DeveloperTokens
          initialTokens={initialTokens}
          onRevoked={(id) => {
            setMcpClients((current) =>
              current.filter((item) => !(item.kind === 'token' && item.id === id)),
            )
          }}
        />
        <div className="mt-4 border-t border-[var(--ob-border)] pt-4">
          <Link
            to="/docs"
            className="text-xs font-semibold text-[var(--ob-primary)] hover:underline"
          >
            Read the API guide
          </Link>
        </div>
      </SettingsCard>
    </>
  )
}

function DeveloperTokens({
  initialTokens,
  onRevoked,
}: {
  initialTokens: TokenView[]
  onRevoked?: (id: string) => void
}) {
  const router = useRouter()
  const openChoice = useSidebarChoice()
  const regularTokens = (list: TokenView[]) =>
    list.filter((token) => token.category !== 'collaborator_token')
  const [tokens, setTokens] = useState(() => regularTokens(initialTokens))
  useEffect(() => {
    setTokens(regularTokens(initialTokens))
  }, [initialTokens])
  const [name, setName] = useState('')
  const [scopes, setScopes] = useState<string[]>(DEFAULT_SCOPES)
  const [expiry, setExpiry] = useState('0')
  const [created, setCreated] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const toggleScope = (scope: string) => {
    setScopes((current) =>
      current.includes(scope) ? current.filter((value) => value !== scope) : [...current, scope],
    )
  }

  const create = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    setCopied(false)
    try {
      const result = await createToken({
        data: { name, scopes, expiresInDays: Number(expiry) },
      })
      setCreated(result.token)
      setName('')
      setScopes(DEFAULT_SCOPES)
      setExpiry('0')
      setTokens(regularTokens(await listTokens()))
      await router.invalidate()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not create the token')
    } finally {
      setBusy(false)
    }
  }

  const revoke = async (id: string) => {
    setBusy(true)
    setError(null)
    try {
      await revokeToken({ data: { id } })
      setTokens(regularTokens(await listTokens()))
      onRevoked?.(id)
      await router.invalidate()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not revoke the token')
    } finally {
      setBusy(false)
    }
  }

  const copy = async () => {
    if (!created) return
    try {
      await navigator.clipboard.writeText(created)
      setCopied(true)
    } catch {
      // clipboard may be unavailable
    }
  }

  return (
    <div className="mt-4 flex flex-col gap-4">
      {tokens.length > 0 && (
        <ul className="flex flex-col divide-y divide-[var(--ob-border)] rounded-xl border border-[var(--ob-border)]">
          {tokens.map((token) => (
            <li key={token.id} className="flex items-center gap-3 px-3.5 py-2.5">
              <KeyRound size={15} className="shrink-0 text-[var(--ob-text-subtle)]" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-[var(--ob-text-strong)]">
                  {token.name}
                  <span className="ml-2 font-mono text-[11px] text-[var(--ob-text-subtle)]">
                    {token.prefix}…
                  </span>
                </p>
                <p className="text-[11px] text-[var(--ob-text-subtle)]">
                  {token.scopes.length} permissions
                  {token.lastUsedAt
                    ? ` · used ${formatRelativeTime(token.lastUsedAt)}`
                    : ' · never used'}
                  {token.status === 'revoked' ? ' · revoked' : ''}
                </p>
              </div>
              {token.status === 'active' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void revoke(token.id)}
                  className="shrink-0 rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-[11px] font-medium text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-danger)]/40 hover:text-[var(--ob-danger)] disabled:opacity-50"
                >
                  Revoke
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {created && (
        <div className="rounded-xl border border-[var(--ob-primary)]/40 bg-[var(--ob-chip)] p-3">
          <p className="text-xs font-medium text-[var(--ob-text-strong)]">
            Copy this token now. It will not be shown again.
          </p>
          <div className="mt-2 flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-lg bg-[var(--ob-surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--ob-text)]">
              {created}
            </code>
            <button
              type="button"
              onClick={() => void copy()}
              className="shrink-0 rounded-lg bg-[var(--ob-primary)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ob-on-primary)]"
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <button
            type="button"
            onClick={() => setCreated(null)}
            className="mt-2 text-[11px] font-medium text-[var(--ob-text-muted)] hover:underline"
          >
            I saved it
          </button>
        </div>
      )}

      <form onSubmit={(event) => void create(event)} className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex min-w-48 flex-1 flex-col gap-1">
            <span className="text-xs font-medium text-[var(--ob-text-muted)]">Token name</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Claude Code on my laptop"
              maxLength={128}
              className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
            />
          </label>
          <div className="flex min-w-40 flex-col gap-1">
            <span className="text-xs font-medium text-[var(--ob-text-muted)]">Expires</span>
            <SidebarChoiceButton
              value={expiryLabel(expiry)}
              onClick={() =>
                openChoice({
                  title: 'Token expiry',
                  subtitle: 'Choose how long this token stays valid',
                  options: EXPIRY_OPTIONS,
                  value: expiry,
                  accent: '#6366F1',
                  onSelect: setExpiry,
                })
              }
            />
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-[var(--ob-text-muted)]">Permissions</span>
          <div className="flex flex-wrap gap-1.5">
          {TOKEN_SCOPE_OPTIONS.map((option) => {
            const active = scopes.includes(option.value)
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => toggleScope(option.value)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? 'border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                    : 'border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)]'
                }`}
              >
                {option.label}
              </button>
            )
          })}
          </div>
        </div>
        {error && <p className="text-xs text-[var(--ob-danger)]">{error}</p>}
        <div>
          <button
            type="submit"
            disabled={busy || !name.trim() || scopes.length === 0}
            className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {busy ? 'Working…' : 'Create token'}
          </button>
        </div>
      </form>
    </div>
  )
}

function ProfileForm({ user, profile }: { user: SessionUser; profile: ProfileDetails | null }) {
  const router = useRouter()
  const [name, setName] = useState(user.name)
  const [username, setUsername] = useState(user.username ?? '')
  const [bio, setBio] = useState(profile?.bio ?? '')
  const [website, setWebsite] = useState(profile?.website ?? '')
  const [dirtyTouched, setDirtyTouched] = useState(false)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (dirtyTouched) return
    setName(user.name)
    setUsername(user.username ?? '')
    setBio(profile?.bio ?? '')
    setWebsite(profile?.website ?? '')
  }, [user.name, user.username, profile?.bio, profile?.website, dirtyTouched])

  const accountChanged = name.trim() !== user.name || username.trim() !== (user.username ?? '')
  const detailsChanged =
    bio.trim() !== (profile?.bio ?? '') || website.trim() !== (profile?.website ?? '')
  const dirty = accountChanged || detailsChanged

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy || !dirty) return
    setBusy(true)
    setError(null)
    setSaved(false)
    try {
      if (accountChanged) {
        const payload: { name?: string; username?: string } = {}
        if (name.trim() && name.trim() !== user.name) payload.name = name.trim()
        const nextUsername = username.trim()
        if (nextUsername && nextUsername !== (user.username ?? '')) payload.username = nextUsername
        const result = await authClient.updateUser(payload)
        if (result.error) {
          setError(result.error.message || 'Could not update your profile')
          return
        }
      }
      if (detailsChanged) {
        await updateProfileDetails({ data: { bio: bio.trim(), website: website.trim() } })
      }
      await router.invalidate()
      setSaved(true)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update your profile')
    } finally {
      setBusy(false)
    }
  }

  const inputClass =
    'h-9 w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]'

  return (
    <form onSubmit={(event) => void save(event)} className="mt-3 flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]">
          Display name
          <input
            value={name}
            onChange={(event) => {
              setName(event.target.value)
              setDirtyTouched(true)
              setSaved(false)
            }}
            placeholder="Your name"
            maxLength={120}
            className={inputClass}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]">
          Username
          <input
            value={username}
            onChange={(event) => {
              setUsername(event.target.value)
              setDirtyTouched(true)
              setSaved(false)
            }}
            placeholder="lowercase, 3-32 characters"
            maxLength={32}
            autoComplete="username"
            className={inputClass}
          />
        </label>
      </div>

      <label className="flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]">
        Bio
        <textarea
          value={bio}
          onChange={(event) => {
            setBio(event.target.value)
            setDirtyTouched(true)
            setSaved(false)
          }}
          placeholder="A short line shown on your public profile"
          maxLength={500}
          rows={3}
          className="w-full resize-y rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]">
        Website
        <input
          value={website}
          onChange={(event) => {
            setWebsite(event.target.value)
            setDirtyTouched(true)
            setSaved(false)
          }}
          placeholder="https://example.com"
          maxLength={300}
          inputMode="url"
          className={inputClass}
        />
      </label>

      <div className="flex items-center gap-2 text-xs text-[var(--ob-text-muted)]">
        Email
        <span className="truncate font-medium text-[var(--ob-text-strong)]">{user.email}</span>
      </div>

      {error && (
        <p className="rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-3 py-2 text-sm text-[var(--ob-danger)]">
          {error}
        </p>
      )}

      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={busy || !dirty || !name.trim()}
          className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {busy ? 'Saving…' : 'Save profile'}
        </button>
        {saved && <span className="text-xs text-[var(--ob-success)]">Saved</span>}
        {user.username && (
          <a
            href={`/u/${encodeURIComponent(user.username)}`}
            className="ml-auto text-xs font-medium text-[var(--ob-primary)] hover:underline"
          >
            View public profile
          </a>
        )}
      </div>
    </form>
  )
}


function DataTransfer({ signedIn }: { signedIn: boolean }) {
  const [busy, setBusy] = useState<'export' | 'import' | null>(null)
  const [summary, setSummary] = useState<ImportSummary | null>(null)
  const [imported, setImported] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const doExport = async () => {
    if (busy) return
    setBusy('export')
    setError(null)
    try {
      if (!signedIn) {
        const [ideas, goals, events, forms, flows, cachedIdeas, cachedGoals, cachedEvents, cachedForms, cachedFlows] =
          await Promise.all([
            listLocalIdeas(),
            listLocalGoals(),
            listLocalEvents(),
            listLocalForms(),
            listLocalFlows(),
            readCache<Idea>('ideas'),
            readCache<Goal>('goals'),
            readCache<EventItem>('events'),
            readCache<Form>('forms'),
            readCache<Flow>('flows'),
          ])
        const payload = {
          format: 'kylrix-device-export',
          exportedAt: new Date().toISOString(),
          deviceOnly: true,
          pendingChanges: { ideas, goals, events, forms, flows },
          savedCopies: {
            ideas: cachedIdeas,
            goals: cachedGoals,
            events: cachedEvents,
            forms: cachedForms,
            flows: cachedFlows,
          },
        }
        downloadJson(payload, `kylrix-device-export-${payload.exportedAt.slice(0, 10)}.json`)
        return
      }
      const payload = await exportAccountData()
      downloadJson(payload, `kylrix-export-${payload.exportedAt.slice(0, 10)}.json`)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not export your data')
    } finally {
      setBusy(null)
    }
  }

  const doImport = async (file: File) => {
    if (busy || !signedIn) return
    setBusy('import')
    setError(null)
    setSummary(null)
    setImported(false)
    try {
      const text = await file.text()
      const parsed: unknown = JSON.parse(text)
      const result = await importAccountData({ data: { payload: parsed } })
      setSummary(result)
      setImported(true)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not import that file')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="mt-3 flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void doExport()}
          disabled={busy !== null}
          className="inline-flex items-center gap-2 rounded-xl border border-[var(--ob-border)] px-3.5 py-2 text-sm font-medium text-[var(--ob-text)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50"
        >
          <Download size={15} />
          {busy === 'export' ? 'Exporting…' : signedIn ? 'Export' : 'Export this device'}
        </button>
        <label
          className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--ob-border)] px-3.5 py-2 text-sm font-medium text-[var(--ob-text)] transition-colors hover:bg-[var(--ob-hover)] ${
            busy !== null || !signedIn ? 'pointer-events-none opacity-50' : ''
          }`}
        >
          <Upload size={15} />
          {busy === 'import' ? 'Importing…' : 'Import'}
          <input
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void doImport(file)
            }}
          />
        </label>
        {!signedIn && (
          <span className="text-xs text-[var(--ob-text-subtle)]">
            Export downloads your data. Sign in to import or sync across
            devices.
          </span>
        )}
      </div>

      {imported && summary && (
        <p className="text-xs text-[var(--ob-success)]">
          Imported{' '}
          {Object.entries(summary)
            .filter(([, value]) => value.imported > 0)
            .map(([key, value]) => `${value.imported} ${key}`)
            .join(', ') || 'nothing new'}
          .
        </p>
      )}

      {error && <p className="text-xs text-[var(--ob-danger)]">{error}</p>}
    </div>
  )
}

const SIGN_IN_PROVIDERS: { key: 'google' | 'github'; name: string }[] = [
  { key: 'google', name: 'Google' },
  { key: 'github', name: 'GitHub' },
]

function ProviderMark({ name }: { name: string }) {
  if (name === 'Google') {
    return (
      <svg width={16} height={16} viewBox="0 0 24 24" aria-hidden>
        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
      </svg>
    )
  }
  if (name === 'GitHub') {
    return (
      <svg width={16} height={16} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path
          fillRule="evenodd"
          d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
          clipRule="evenodd"
        />
      </svg>
    )
  }
  return <AppWindow size={16} />
}

function ConnectedAccounts({
  identities: initialIdentities,
  apps: initialApps,
}: {
  identities: LinkedIdentity[]
  apps: AuthorizedApp[]
}) {
  const router = useRouter()
  const [identities, setIdentities] = useState(initialIdentities)
  const [apps, setApps] = useState(initialApps)
  const [clients, setClients] = useState<FirstPartyCliSession[]>([])
  const [clientsLoading, setClientsLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirmRevokeAll, setConfirmRevokeAll] = useState(false)

  useEffect(() => {
    setIdentities(initialIdentities)
    setApps(initialApps)
  }, [initialIdentities, initialApps])

  useEffect(() => {
    let cancelled = false
    const refresh = async () => {
      const [identityResult, clientResult] = await Promise.allSettled([
        listIdentities(),
        listFirstPartyClients(),
      ])
      if (cancelled) return
      if (identityResult.status === 'fulfilled') {
        setIdentities(identityResult.value.identities)
        setApps(identityResult.value.apps)
      }
      if (clientResult.status === 'fulfilled') {
        setClients(clientResult.value)
      }
      setClientsLoading(false)
    }
    void refresh()
    return () => {
      cancelled = true
    }
  }, [])

  const identityFor = (provider: string) =>
    identities.find((identity) => identity.provider.toLowerCase() === provider)

  const connect = async (provider: 'google' | 'github') => {
    if (busy) return
    setBusy(provider)
    setError(null)
    try {
      const callbackURL = `${window.location.origin}/settings?tab=identities`
      const result = await authClient.linkSocial({
        provider,
        callbackURL,
        errorCallbackURL: callbackURL,
      })
      if (result.error) throw new Error(result.error.message || 'Could not connect this account')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not connect this account')
    } finally {
      setBusy(null)
    }
  }

  const disconnect = async (id: string) => {
    if (busy) return
    setBusy(id)
    setError(null)
    try {
      await unlinkIdentity({ data: { id } })
      setIdentities((prev) => prev.filter((identity) => identity.id !== id))
      await router.invalidate().catch(() => {})
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not disconnect this account')
    } finally {
      setBusy(null)
    }
  }

  const revoke = async (consentId: string) => {
    if (busy) return
    setBusy(consentId)
    setError(null)
    try {
      await revokeAuthorizedApp({ data: { consentId } })
      setApps((prev) => prev.filter((app) => app.consentId !== consentId))
      await router.invalidate().catch(() => {})
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not revoke this app')
    } finally {
      setBusy(null)
    }
  }

  const revokeAllApps = async () => {
    if (busy) return
    setBusy('all-apps')
    setError(null)
    try {
      await revokeAllAuthorizedApps()
      setApps([])
      setConfirmRevokeAll(false)
      await router.invalidate().catch(() => {})
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not revoke the connected apps')
    } finally {
      setBusy(null)
    }
  }

  const revokeCli = async (id: string) => {
    if (busy) return
    setBusy(`cli:${id}`)
    setError(null)
    try {
      await revokeToken({ data: { id } })
      setClients((prev) => prev.filter((client) => client.id !== id))
      await router.invalidate().catch(() => {})
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not sign out this CLI session')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="mt-4 space-y-6">
      {error && (
        <p className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm text-[var(--ob-danger)]">
          {error}
        </p>
      )}

      <div>
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]">
          Sign-in methods
        </h3>
        <p className="mt-0.5 text-xs text-[var(--ob-text-subtle)]">Ways to sign into Kylrix</p>
        <div className="mt-2 space-y-2">
          {SIGN_IN_PROVIDERS.map((provider) => {
            const linked = identityFor(provider.key)
            const isBusy = busy === provider.key || busy === linked?.id
            return (
              <div
                key={provider.key}
                className="flex items-center gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-3"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)]">
                  <ProviderMark name={provider.name} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 text-sm font-medium text-[var(--ob-text-strong)]">
                    {provider.name}
                    {linked && <span className="h-2 w-2 rounded-full bg-[var(--ob-success)]" />}
                  </p>
                  <p className="truncate text-xs text-[var(--ob-text-subtle)]">
                    {linked
                      ? linked.accountId
                        ? `ID: ${linked.accountId}`
                        : 'Connected'
                      : 'Not connected'}
                  </p>
                </div>
                {linked ? (
                  <button
                    type="button"
                    disabled={Boolean(isBusy)}
                    onClick={() => void disconnect(linked.id)}
                    className="rounded-lg border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] disabled:opacity-50"
                  >
                    {isBusy ? '…' : 'Disconnect'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={Boolean(isBusy)}
                    onClick={() => void connect(provider.key)}
                    className="rounded-lg bg-[var(--ob-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    {isBusy ? '…' : 'Connect'}
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </div>

      <div>
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]">
          First-party clients
        </h3>
        <p className="mt-0.5 text-xs text-[var(--ob-text-subtle)]">
          Official Kylrix clients connected to your account
        </p>
        <div className="mt-2 space-y-2">
          <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-3">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-text-muted)]">
                <Terminal size={16} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-[var(--ob-text-strong)]">Logged-in CLIs</p>
                <p className="text-xs text-[var(--ob-text-muted)]">
                  {clientsLoading
                    ? 'Checking CLI sessions…'
                    : clients.length > 0
                      ? `${clients.length} active CLI session${clients.length === 1 ? '' : 's'}`
                      : 'No CLI sessions are logged in.'}
                </p>
              </div>
            </div>
            {clients.length > 0 && (
              <ul className="mt-3 flex flex-col divide-y divide-[var(--ob-border)] rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)]">
                {clients.map((client) => {
                  const liveLabel = client.lastUsedAt
                    ? `Last used ${formatRelativeTime(client.lastUsedAt)}`
                    : client.createdAt
                      ? `Signed in ${formatRelativeTime(client.createdAt)}`
                      : null
                  return (
                    <li
                      key={client.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-[var(--ob-text-strong)]">
                          {client.name}
                        </p>
                        <p className="truncate text-[11px] text-[var(--ob-text-subtle)]">
                          CLI session{liveLabel ? ` · ${liveLabel}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busy === `cli:${client.id}`}
                        onClick={() => void revokeCli(client.id)}
                        className="rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] disabled:opacity-50"
                      >
                        {busy === `cli:${client.id}` ? '…' : 'Sign out'}
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
          <DiscordConnectionCard />
          <TelegramConnectionCard />
        </div>
      </div>

      <div>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]">
              Third-party clients
            </h3>
            <p className="mt-0.5 text-xs text-[var(--ob-text-subtle)]">
              Apps using Sign in with Kylrix
            </p>
          </div>
          {apps.length > 0 &&
            (confirmRevokeAll ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy === 'all-apps'}
                  onClick={() => void revokeAllApps()}
                  className="rounded-lg border border-[var(--ob-danger)]/40 bg-[var(--ob-danger)]/10 px-2.5 py-1 text-xs font-medium text-[var(--ob-danger)] transition-colors hover:bg-[var(--ob-danger)]/15 disabled:opacity-50"
                >
                  {busy === 'all-apps' ? 'Revoking…' : 'Confirm revoke all'}
                </button>
                <button
                  type="button"
                  disabled={busy === 'all-apps'}
                  onClick={() => setConfirmRevokeAll(false)}
                  className="rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] disabled:opacity-50"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={() => setConfirmRevokeAll(true)}
                className="rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] disabled:opacity-50"
              >
                Revoke all
              </button>
            ))}
        </div>
        {apps.length === 0 ? (
          <p className="mt-2 text-xs text-[var(--ob-text-subtle)]">None yet</p>
        ) : (
          <div className="mt-2 space-y-2">
            {apps.map((app) => (
              <div
                key={app.consentId}
                className="flex items-center gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-3"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-text-muted)]">
                  {app.icon ? (
                    <img src={app.icon} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <AppWindow size={16} />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-[var(--ob-text-strong)]">
                    {app.name || 'Unknown app'}
                  </p>
                  <p className="truncate font-mono text-[11px] text-[var(--ob-text-subtle)]">
                    {app.clientId}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy === app.consentId}
                  onClick={() => void revoke(app.consentId)}
                  className="rounded-lg border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] disabled:opacity-50"
                >
                  {busy === app.consentId ? '…' : 'Revoke'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function DiscordConnectionCard() {
  const [status, setStatus] = useState<DiscordStatus | null>(
    () => readCacheSync<DiscordStatus>(discordStatusCacheKey())?.items[0] ?? null,
  )
  const [manageOpen, setManageOpen] = useState(false)

  const applyStatus = (next: DiscordStatus) => {
    setStatus(next)
    void writeCache(discordStatusCacheKey(), [next]).catch(() => undefined)
  }

  useEffect(() => {
    let cancelled = false
    void getDiscordStatus()
      .then((next) => {
        if (cancelled) return
        setStatus(next)
        void writeCache(discordStatusCacheKey(), [next]).catch(() => undefined)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  const connectionCount = status?.connectionCount ?? status?.connections?.length ?? 0
  const connected = Boolean(status?.connected || connectionCount > 0)

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#5865F2]/10 text-[#5865F2]">
            <MessageCircle size={15} />
          </span>
          <div>
            <p className="text-sm font-medium text-[var(--ob-text-strong)]">Discord</p>
            <p className="text-xs text-[var(--ob-text-muted)]">
              {!status
                ? 'Checking connection…'
                : connected
                  ? `Connected${status.discordName ? ` as ${status.discordName}` : ''}${
                      connectionCount > 1 ? ` · ${connectionCount} clients` : ''
                    }.`
                  : !status.configured
                    ? 'This deployment has not enabled the Discord app yet.'
                    : 'Not connected. Add the bot, then run /pair in Discord.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setManageOpen(true)}
          className="rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text-strong)]"
        >
          Manage
        </button>
      </div>
      <DiscordManageSidebar
        open={manageOpen}
        onClose={() => setManageOpen(false)}
        onStatusChange={applyStatus}
      />
    </>
  )
}

function TelegramConnectionCard() {
  const [status, setStatus] = useState<TelegramStatus | null>(
    () => readCacheSync<TelegramStatus>(telegramStatusCacheKey())?.items[0] ?? null,
  )
  const [manageOpen, setManageOpen] = useState(false)

  const applyStatus = (next: TelegramStatus) => {
    setStatus(next)
    void writeCache(telegramStatusCacheKey(), [next]).catch(() => undefined)
  }

  useEffect(() => {
    let cancelled = false
    void getTelegramStatus()
      .then((next) => {
        if (cancelled) return
        setStatus(next)
        void writeCache(telegramStatusCacheKey(), [next]).catch(() => undefined)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0088cc]/10 text-[#0088cc]">
            <Send size={15} />
          </span>
          <div>
            <p className="text-sm font-medium text-[var(--ob-text-strong)]">Telegram</p>
            <p className="text-xs text-[var(--ob-text-muted)]">
              {!status
                ? 'Checking connection…'
                : status.isVerified
                  ? `Connected${status.tgUsername ? ` as @${status.tgUsername}` : ''}.`
                  : !status.configured
                    ? 'This deployment has not enabled the Telegram bot yet.'
                    : 'Pair once, then chat with your workspace.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setManageOpen(true)}
          className="rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text-strong)]"
        >
          Manage
        </button>
      </div>
      <TelegramManageSidebar
        open={manageOpen}
        onClose={() => setManageOpen(false)}
        onStatusChange={applyStatus}
      />
    </>
  )
}
