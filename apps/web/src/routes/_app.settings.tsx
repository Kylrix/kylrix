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
  Send,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { IdentityAvatar } from '../components/common/IdentityAvatar'
import { SignInButton } from '../components/auth/SignInButton'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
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
import type { ActiveSession } from '../server/security'
import {
  changeAccountPassword,
  listActiveSessions,
  revokeActiveSession,
  revokeOtherSessions,
} from '../server/security'
import type { TokenView } from '../server/pats'
import { createToken, listTokens, revokeToken } from '../server/pats'
import {
  createCollaboratorToken,
  listCollaboratorObjects,
  listCollaboratorTokens,
  revokeCollaboratorToken,
} from '../server/access'
import type { CollaboratorObjectOption } from '../server/access'
import { SecurityManagerPanel } from '../components/settings/SecurityManagerPanel'
import { AuditLogPanel } from '../components/settings/AuditLogPanel'
import { AccountSwitcher } from '../components/settings/AccountSwitcher'
import {
  SettingsSwitch,
  SidebarChoiceButton,
  useSidebarChoice,
} from '../components/settings/SidebarChoiceField'
import type { ChoiceOption } from '../components/settings/SidebarChoiceField'
import { signOutAndReset } from '../lib/multi-account'
import type { WorkspaceMemberView } from '../server/workspaces'
import {
  addWorkspaceMember,
  deleteWorkspace,
  getWorkspaceInvite,
  leaveWorkspace,
  listWorkspaceMembers,
  removeWorkspaceMember,
  updateWorkspace,
} from '../server/workspaces'
import type { ProfileDetails } from '../server/profiles'
import { getMyProfileDetails, updateProfileDetails } from '../server/profiles'
import type { AuthorizedApp, LinkedIdentity } from '../server/identities'
import { listIdentities, revokeAuthorizedApp, unlinkIdentity } from '../server/identities'
import { getBillingStatus } from '../server/billing'
import {
  disconnectTelegram,
  getTelegramStatus,
  initializeTelegramConnection,
} from '../server/telegram'
import type { TelegramStatus } from '../server/telegram'
import { useVaultSession } from '../components/vault/VaultSession'
import {
  passkeyDeviceKind,
  passkeyUseLabels
  
} from '../lib/passkey-webauthn-options'
import type {PasskeySummary} from '../lib/passkey-webauthn-options';
import {
  performPasskeyRegistration,
  removeCachedPasskeySeed,
} from '../lib/passkey-client'
import { isWebAuthnSupported } from '../lib/webauthn-utils'
import {
  deletePasskey,
  getPasskeyRegisterFallbackSeed,
  listPasskeys,
  registerPasskey,
  updatePasskey,
} from '../server/passkeys'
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
    description: 'Profile, appearance, connections, and data tools.',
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
    description: 'Linked sign-in providers and authorized apps.',
  },
  {
    key: 'workspace',
    label: 'Agent Workspace',
    icon: Users,
    section: 'Workspace',
    description: 'Workspace details, members, and invite links.',
  },
  {
    key: 'agents',
    label: 'Smart Agents',
    icon: Bot,
    section: 'Workspace',
    description: 'Shared agent sessions and autonomous assistants.',
  },
  {
    key: 'developers',
    label: 'Agent Keys',
    icon: KeyRound,
    section: 'Workspace',
    description: 'Personal tokens and object-level collaborator keys.',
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
  api: 'developers',
  developer: 'developers',
  keys: 'developers',
  tokens: 'developers',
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

    const [tokens, profile, billing, identities, schedules, agentSessions, isAdmin] = await Promise.all([
      listTokens().catch((): TokenView[] => []),
      getMyProfileDetails().catch((): ProfileDetails | null => null),
      getBillingStatus().catch(() => null),
      listIdentities().catch((): { identities: LinkedIdentity[]; apps: AuthorizedApp[] } => ({
        identities: [],
        apps: [],
      })),
      listMyScheduledJobs().catch((): UpcomingJob[] => []),
      listAgentSessions().catch((): AgentSession[] => []),
      isCurrentUserAdmin().catch(() => false),
    ])
    return {
      user,
      tokens,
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

function planSummary(tier: string): string {
  switch (tier) {
    case 'CONTRIBUTOR':
      return 'Contributor thanks: everything is unlocked.'
    case 'PRO':
      return 'Everything unlocked for one person.'
    case 'TEAMS':
      return 'Shared workspaces for a small team.'
    case 'ORG':
      return 'Organization-wide access and controls.'
    case 'LIFETIME':
      return 'Lifetime access, no renewal.'
    default:
      return 'Free plan. Your data stays yours.'
  }
}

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
  const { workspaces, active, defaultWorkspaceName } = useWorkspace()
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
  const { tokens, profile, billing, identities, schedules, agentSessions, isAdmin } = settingsData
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
        isAdmin:
          results[6].status === 'fulfilled' ? Boolean(results[6].value) : base.isAdmin,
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
                  description="Follow your device, or pin a theme for this browser."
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
                    icon={MessageCircle}
                    title="Connections"
                    description="Capture ideas, track goals, and search your workspace from Telegram or Discord."
                  />
                  <TelegramConnectionCard />
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link
                      to="/connect/discord"
                      className="inline-flex items-center gap-2 rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ob-text-strong)] hover:bg-[var(--ob-hover)]"
                    >
                      <MessageCircle size={14} />
                      Discord
                    </Link>
                  </div>
                </SettingsCard>
              )}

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
            <div className="flex flex-col gap-5 pb-12">
              {!user ? (
                guestCard('to manage your password, passkeys, and signed-in devices.')
              ) : (
                <>
                  <SettingsCard>
                    <SettingsHeading
                      icon={ShieldCheck}
                      title="Security & 2FA"
                      description="Control your password, passkeys, and the devices signed in to your account."
                    />
                    <AccountSecurity userId={user.id} />
                  </SettingsCard>
                  <SettingsCard>
                    <SettingsHeading
                      icon={KeyRound}
                      title="Vault and one-time codes"
                      description="Secrets and codes are encrypted on this device before syncing. Open the vault or authenticator to unlock and manage them."
                    />
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Link
                        to="/vault"
                        className="inline-flex items-center gap-2 rounded-xl border-2 border-[var(--ob-border)] px-3.5 py-2 text-xs font-semibold text-[var(--ob-text-strong)] hover:bg-[var(--ob-hover)]"
                      >
                        Open vault
                      </Link>
                      <Link
                        to="/codes"
                        className="inline-flex items-center gap-2 rounded-xl border-2 border-[var(--ob-border)] px-3.5 py-2 text-xs font-semibold text-[var(--ob-text-strong)] hover:bg-[var(--ob-hover)]"
                      >
                        Open auth codes
                      </Link>
                    </div>
                  </SettingsCard>
                </>
              )}
            </div>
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
                    description="Link Google or GitHub to sign in with one tap, and review apps you allowed to use Sign in with Kylrix."
                  />
                  <ConnectedAccounts identities={identities.identities} apps={identities.apps} />
                </SettingsCard>
              )}
            </div>
          )}

          {activeTab === 'workspace' && (
            <div className="flex flex-col gap-5 pb-12">
              {!user ? (
                guestCard('to manage workspaces, members, and invite links.')
              ) : (
                <SettingsCard>
                  <SettingsHeading
                    icon={Users}
                    title="Agent Workspace"
                    description={
                      active
                        ? `You are in ${active.name}. Switch workspaces from the sidebar.`
                        : `You are in ${defaultWorkspaceName}. Switch workspaces from the sidebar.`
                    }
                  />
                  {workspaces.length > 0 && (
                    <ul className="mt-3 flex flex-wrap gap-1.5">
                      {workspaces.map((workspace) => (
                        <li
                          key={workspace.id}
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                            workspace.id === active?.id
                              ? 'border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                              : 'border-[var(--ob-border)] text-[var(--ob-text-muted)]'
                          }`}
                        >
                          {workspace.name}
                          {workspace.role === 'member' ? ' · shared' : ''}
                        </li>
                      ))}
                    </ul>
                  )}
                  {active && (
                    <WorkspaceManagement
                      id={active.id}
                      name={active.name}
                      description={active.description}
                      role={active.role}
                    />
                  )}
                  {active && (
                    <WorkspaceMembers workspaceId={active.id} canManage={active.role === 'owner'} />
                  )}
                </SettingsCard>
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
                  Smart Agents
                </h2>
                <p className="mt-1 text-xs font-semibold text-[var(--ob-text-muted)]">
                  Continue shared agent sessions and manage the keys autonomous agents use.
                </p>
              </div>
              {!user ? (
                guestCard('to view and manage your agent sessions.')
              ) : (
                <SettingsCard>
                  <SettingsHeading
                    icon={Bot}
                    title="Agent sessions"
                    description="Sessions shared across Claude Code, Codex, and your phone."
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
                      No agent sessions yet. Start one from the workspace copilot in the top bar or
                      from the Agents page.
                    </p>
                  ) : (
                    <ul className="mt-4 flex flex-col gap-2">
                      {agentSessions.slice(0, 8).map((session) => (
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
                              {session.updatedAt
                                ? ` · ${formatRelativeTime(session.updatedAt)}`
                                : ''}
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
              )}
              <SettingsCard>
                <SettingsHeading
                  icon={KeyRound}
                  title="Agent keys"
                  description="For autonomous agents that run in their own workspace. Mint scoped keys and review access under Agent Keys."
                />
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => pick('developers')}
                    className="inline-flex items-center gap-2 rounded-xl border-2 border-[var(--ob-border)] px-3.5 py-2 text-xs font-semibold text-[var(--ob-text-strong)] hover:bg-[var(--ob-hover)]"
                  >
                    Manage agent keys
                  </button>
                  <Link
                    to="/docs"
                    className="inline-flex items-center gap-2 px-1.5 py-2 text-xs font-semibold text-[var(--ob-primary)] hover:underline"
                  >
                    Agent docs
                  </Link>
                </div>
              </SettingsCard>
            </div>
          )}

          {activeTab === 'developers' && (
            <div className="flex flex-col gap-5 pb-12">
              <SettingsCard>
                <SettingsHeading
                  icon={KeyRound}
                  title="Agent Keys"
                  description="Personal tokens let scripts, MCP clients, and agents talk to your workspace through the API. Each token is shown once, so copy it before you close this page."
                />
                {user ? (
                  <DeveloperTokens initialTokens={tokens} />
                ) : (
                  <p className="mt-4 text-sm text-[var(--ob-text-muted)]">
                    <SignInButton className="font-medium text-[var(--ob-primary)] hover:underline" />{' '}
                    to manage agent keys and API tokens.
                  </p>
                )}
                <div className="mt-4 border-t border-[var(--ob-border)] pt-4">
                  <Link
                    to="/docs"
                    className="text-xs font-semibold text-[var(--ob-primary)] hover:underline"
                  >
                    Read the API guide
                  </Link>
                </div>
              </SettingsCard>

              <SettingsCard>
                <SettingsHeading
                  icon={KeyRound}
                  title="Granular Collaborator Keys"
                  description="Pick the exact object a key can access — no broad workspace access. Each key is shown once and is available on every plan."
                />
                {user ? (
                  <CollaboratorTokens
                    initialTokens={tokens.filter((token) => token.category === 'collaborator_token')}
                  />
                ) : (
                  <p className="mt-4 text-sm text-[var(--ob-text-muted)]">
                    <SignInButton className="font-medium text-[var(--ob-primary)] hover:underline" />{' '}
                    to manage granular collaborator keys.
                  </p>
                )}
              </SettingsCard>
            </div>
          )}

          {activeTab === 'billing' && (
            <div className="flex flex-col gap-5 pb-12">
              <SettingsCard>
                <SettingsHeading
                  icon={CreditCard}
                  title="Billing & Plans"
                  description="Manage your subscription, review your current plan, and see recent transactions."
                />
                {billing ? (
                  <>
                    <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
                      <span className="rounded-full border border-[var(--ob-primary)] bg-[var(--ob-chip)] px-2.5 py-0.5 text-xs font-semibold text-[var(--ob-text-strong)]">
                        {billing.tier}
                      </span>
                      <span className="text-[var(--ob-text-muted)]">
                        {planSummary(billing.tier)}
                      </span>
                    </div>
                    {billing.expiresAt && (
                      <p className="mt-1 text-xs text-[var(--ob-text-subtle)]">
                        Active until {new Date(billing.expiresAt).toLocaleDateString()}
                      </p>
                    )}
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {billing.tier === 'FREE' ? (
                        <Link
                          to="/billing/checkout"
                          search={{ planId: 'PRO_MONTH', months: '1', method: 'CRYPTO' }}
                          className="inline-flex items-center rounded-xl bg-[var(--ob-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
                        >
                          Upgrade your plan
                        </Link>
                      ) : (
                        <Link
                          to="/pricing"
                          className="inline-flex items-center rounded-xl bg-[var(--ob-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
                        >
                          View plans
                        </Link>
                      )}
                      <Link
                        to="/billing/checkout"
                        search={{ planId: 'PRO_MONTH', months: '12', method: 'CRYPTO' }}
                        className="inline-flex items-center rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ob-text-strong)] hover:bg-[var(--ob-hover)]"
                      >
                        Yearly option
                      </Link>
                    </div>
                    {billing.transactions.length > 0 && (
                      <ul className="mt-4 divide-y divide-[var(--ob-border)] border-t border-[var(--ob-border)]">
                        {billing.transactions.slice(0, 5).map((tx) => (
                          <li
                            key={tx.id}
                            className="flex items-center justify-between gap-3 py-2 text-xs"
                          >
                            <span className="min-w-0 truncate text-[var(--ob-text-muted)]">
                              {tx.plan}
                              {tx.createdAt
                                ? ` · ${new Date(tx.createdAt).toLocaleDateString(undefined, {
                                    dateStyle: 'medium',
                                  })}`
                                : ''}
                            </span>
                            <span className="flex shrink-0 items-center gap-2">
                              <span
                                className={
                                  tx.status === 'completed'
                                    ? 'text-[var(--ob-success)]'
                                    : 'text-[var(--ob-text-subtle)]'
                                }
                              >
                                {tx.status}
                              </span>
                              <span className="font-mono text-[var(--ob-text-strong)]">
                                {tx.amountUsd}
                              </span>
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                ) : (
                  <p className="mt-3 text-sm text-[var(--ob-text-muted)]">
                    Billing is unavailable offline. Reconnect to check your plan.
                  </p>
                )}
              </SettingsCard>
            </div>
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

const KEY_ACCESS_OPTIONS: ChoiceOption[] = [
  {
    value: 'read',
    label: 'View only',
    description: 'Read the object without changing it.',
    meta: 'read',
  },
  {
    value: 'write',
    label: 'View and edit',
    description: 'Read and update the object.',
    meta: 'write',
  },
  {
    value: 'admin',
    label: 'Full control',
    description: 'Read, update, and manage sharing for the object.',
    meta: 'admin',
  },
]

function keyAccessOptionLabel(value: string): string {
  return KEY_ACCESS_OPTIONS.find((option) => option.value === value)?.label ?? 'View only'
}

function DeveloperTokens({ initialTokens }: { initialTokens: TokenView[] }) {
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
                  {token.lastUsedAt ? ' · used recently' : ' · never used'}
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

const ITEM_KEY_TYPES = [
  { value: 'note', label: 'Idea or note' },
  { value: 'goal', label: 'Goal' },
  { value: 'event', label: 'Event' },
  { value: 'form', label: 'Form' },
  { value: 'flow', label: 'Flow' },
  { value: 'vault', label: 'Vault item' },
  { value: 'totp', label: 'Auth code' },
  { value: 'workspace', label: 'Workspace' },
  { value: 'agent_session', label: 'Agent session' },
]

function itemTypeLabel(value: string): string {
  return ITEM_KEY_TYPES.find((entry) => entry.value === value)?.label ?? value.replace(/_/g, ' ')
}

function keyAccessLabel(permission: string): string {
  if (permission === 'admin' || permission === 'manage' || permission === 'owner') {
    return 'full control'
  }
  if (permission === 'editor' || permission === 'write') return 'view and edit'
  return 'view only'
}

function CollaboratorTokens({ initialTokens }: { initialTokens: TokenView[] }) {
  const router = useRouter()
  const openChoice = useSidebarChoice()
  const [tokens, setTokens] = useState(initialTokens)
  useEffect(() => {
    setTokens(initialTokens)
  }, [initialTokens])
  const [objects, setObjects] = useState<CollaboratorObjectOption[]>([])
  const [loadingObjects, setLoadingObjects] = useState(false)
  const [name, setName] = useState('')
  const [resourceType, setResourceType] = useState('note')
  const [resourceId, setResourceId] = useState('')
  const [permission, setPermission] = useState('read')
  const [expiry, setExpiry] = useState('0')
  const [created, setCreated] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoadingObjects(true)
    void listCollaboratorObjects()
      .then((list) => {
        if (!cancelled) setObjects(list)
      })
      .catch(() => {
        if (!cancelled) setObjects([])
      })
      .finally(() => {
        if (!cancelled) setLoadingObjects(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const filteredObjects = objects.filter((entry) => entry.resourceType === resourceType)
  useEffect(() => {
    const options = objects.filter((entry) => entry.resourceType === resourceType)
    if (!resourceId || !options.some((entry) => entry.resourceId === resourceId)) {
      setResourceId(options[0]?.resourceId ?? '')
    }
  }, [objects, resourceType, resourceId])

  const refresh = async () => {
    setTokens(await listCollaboratorTokens())
    await router.invalidate()
  }

  const create = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy || !resourceId.trim()) return
    setBusy(true)
    setError(null)
    setCopied(false)
    try {
      const result = await createCollaboratorToken({
        data: {
          name,
          resourceType,
          resourceId: resourceId.trim(),
          permission,
          expiresInDays: Number(expiry),
        },
      })
      setCreated(result.token)
      setName('')
      setResourceId('')
      setPermission('read')
      setExpiry('0')
      await refresh()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not create the granular key')
    } finally {
      setBusy(false)
    }
  }

  const revoke = async (id: string) => {
    setBusy(true)
    setError(null)
    try {
      await revokeCollaboratorToken({ data: { id } })
      await refresh()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not revoke the granular key')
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

  const selectedObject =
    filteredObjects.find((entry) => entry.resourceId === resourceId) ?? null
  const selectedObjectLabel = selectedObject
    ? `${selectedObject.title}${selectedObject.subtitle ? ` · ${selectedObject.subtitle}` : ''}`
    : resourceId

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
                <p className="truncate text-[11px] text-[var(--ob-text-subtle)]">
                  {token.grant
                    ? `${itemTypeLabel(token.grant.resourceType)} · ${keyAccessLabel(token.grant.permission)} · ${token.grant.resourceId}`
                    : `${token.scopes.length} permissions`}
                  {token.lastUsedAt ? ' · used recently' : ' · never used'}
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
            Copy this key now. It will not be shown again.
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
          <label className="flex min-w-40 flex-1 flex-col gap-1">
            <span className="text-xs font-medium text-[var(--ob-text-muted)]">Key name</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Reviewer for launch note"
              maxLength={128}
              className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
            />
          </label>
          <div className="flex min-w-40 flex-col gap-1">
            <span className="text-xs font-medium text-[var(--ob-text-muted)]">Object type</span>
            <SidebarChoiceButton
              value={itemTypeLabel(resourceType)}
              onClick={() =>
                openChoice({
                  title: 'Object type',
                  subtitle: 'Choose the kind of item this key can access',
                  options: ITEM_KEY_TYPES.map((entry) => ({
                    value: entry.value,
                    label: entry.label,
                  })),
                  value: resourceType,
                  accent: '#6366F1',
                  onSelect: (next) => {
                    setResourceType(next)
                    setResourceId('')
                  },
                })
              }
            />
          </div>
          <div className="flex min-w-36 flex-col gap-1">
            <span className="text-xs font-medium text-[var(--ob-text-muted)]">Access</span>
            <SidebarChoiceButton
              value={keyAccessOptionLabel(permission)}
              onClick={() =>
                openChoice({
                  title: 'Key access',
                  subtitle: 'Decide what this key can do with the object',
                  options: KEY_ACCESS_OPTIONS.map((option) => ({
                    ...option,
                    label: `${option.label} (${option.meta})`,
                    meta: undefined,
                  })),
                  value: permission,
                  accent: '#6366F1',
                  onSelect: setPermission,
                })
              }
            />
          </div>
          <div className="flex min-w-32 flex-col gap-1">
            <span className="text-xs font-medium text-[var(--ob-text-muted)]">Expires</span>
            <SidebarChoiceButton
              value={expiryLabel(expiry)}
              onClick={() =>
                openChoice({
                  title: 'Key expiry',
                  subtitle: 'Choose how long this collaborator key stays valid',
                  options: EXPIRY_OPTIONS,
                  value: expiry,
                  accent: '#6366F1',
                  onSelect: setExpiry,
                })
              }
            />
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-[var(--ob-text-muted)]">
            Object this key can access
            <span className="ml-1 font-normal text-[var(--ob-text-subtle)]">
              (only this one object is reachable)
            </span>
          </span>
          {loadingObjects ? (
            <div className="flex h-9 items-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 text-sm text-[var(--ob-text-muted)]">
              Loading your objects…
            </div>
          ) : filteredObjects.length > 0 ? (
            <SidebarChoiceButton
              value={selectedObjectLabel}
              placeholder="Select an object"
              onClick={() =>
                openChoice({
                  title: `Choose ${itemTypeLabel(resourceType).toLowerCase()}`,
                  subtitle: 'Only the selected object will be reachable by this key',
                  searchable: true,
                  searchPlaceholder: 'Search your objects',
                  options: filteredObjects.map((entry) => ({
                    value: entry.resourceId,
                    label: entry.title,
                    description: entry.subtitle || undefined,
                    meta: entry.resourceId.slice(0, 8),
                  })),
                  value: resourceId,
                  accent: '#6366F1',
                  onSelect: setResourceId,
                })
              }
            />
          ) : (
            <input
              value={resourceId}
              onChange={(event) => setResourceId(event.target.value)}
              placeholder="Paste the object id"
              maxLength={200}
              className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
            />
          )}
        </div>
        {error && <p className="text-xs text-[var(--ob-danger)]">{error}</p>}
        <div>
          <button
            type="submit"
            disabled={busy || !resourceId.trim()}
            className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {busy ? 'Working…' : 'Create granular key'}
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


function WorkspaceManagement({
  id,
  name,
  description,
  role,
}: {
  id: string
  name: string
  description: string
  role: 'owner' | 'member'
}) {
  const router = useRouter()
  const { setActive } = useWorkspace()
  const [nameInput, setNameInput] = useState(name)
  const [descriptionInput, setDescriptionInput] = useState(description)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState<'delete' | 'leave' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    setNameInput(name)
    setDescriptionInput(description)
  }, [id, name, description])

  const dirty = nameInput.trim() !== name || descriptionInput.trim() !== description

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy || !dirty) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await updateWorkspace({ data: { id, name: nameInput, description: descriptionInput } })
      setNotice('Workspace updated.')
      await router.invalidate()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update the workspace')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await deleteWorkspace({ data: { id } })
      setActive(null)
      await router.invalidate()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not delete the workspace')
      setBusy(false)
    } finally {
      setConfirming(null)
    }
  }

  const leave = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await leaveWorkspace({ data: { id } })
      setActive(null)
      await router.invalidate()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not leave the workspace')
      setBusy(false)
    } finally {
      setConfirming(null)
    }
  }

  return (
    <div className="mt-4 border-t border-[var(--ob-border)] pt-4">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]">
        Workspace details
      </h3>
      {role === 'owner' ? (
        <form onSubmit={save} className="mt-2 flex flex-col gap-2">
          <input
            value={nameInput}
            onChange={(event) => setNameInput(event.target.value)}
            placeholder="Workspace name"
            maxLength={120}
            className="h-9 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
          />
          <input
            value={descriptionInput}
            onChange={(event) => setDescriptionInput(event.target.value)}
            placeholder="What is this workspace for?"
            maxLength={500}
            className="h-9 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={busy || !dirty}
              className="rounded-xl bg-[var(--ob-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              {busy ? 'Saving…' : 'Save changes'}
            </button>
            {confirming === 'delete' ? (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void remove()}
                  className="rounded-xl border border-[var(--ob-danger)] bg-[var(--ob-danger-soft,var(--ob-chip))] px-3.5 py-2 text-xs font-semibold text-[var(--ob-danger)] disabled:opacity-40"
                >
                  Yes, delete permanently
                </button>
                <button
                  type="button"
                  onClick={() => setConfirming(null)}
                  className="rounded-xl border border-[var(--ob-border)] px-3.5 py-2 text-xs font-medium text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)]"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirming('delete')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3.5 py-2 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-danger)] hover:text-[var(--ob-danger)]"
              >
                <Trash2 size={13} />
                Delete workspace
              </button>
            )}
          </div>
          {confirming === 'delete' && (
            <p className="text-xs text-[var(--ob-danger)]">
              This removes the workspace, its members, and its links to shared items. Items themselves
              are not deleted.
            </p>
          )}
        </form>
      ) : confirming === 'leave' ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void leave()}
            className="rounded-xl border border-[var(--ob-danger)] bg-[var(--ob-danger-soft,var(--ob-chip))] px-3.5 py-2 text-xs font-semibold text-[var(--ob-danger)] disabled:opacity-40"
          >
            Yes, leave this workspace
          </button>
          <button
            type="button"
            onClick={() => setConfirming(null)}
            className="rounded-xl border border-[var(--ob-border)] px-3.5 py-2 text-xs font-medium text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)]"
          >
            Cancel
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming('leave')}
          className="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3.5 py-2 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:border-[var(--ob-danger)] hover:text-[var(--ob-danger)]"
        >
          <LogOut size={13} />
          Leave workspace
        </button>
      )}
      {notice && <p className="mt-2 text-xs text-[var(--ob-text-muted)]">{notice}</p>}
      {error && <p className="mt-2 text-xs text-[var(--ob-danger)]">{error}</p>}
    </div>
  )
}

function WorkspaceMembers({
  workspaceId,
  canManage,
}: {
  workspaceId: string
  canManage: boolean
}) {
  const [members, setMembers] = useState<WorkspaceMemberView[]>([])
  const [identifier, setIdentifier] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [inviteCode, setInviteCode] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!canManage) return
    let cancelled = false
    getWorkspaceInvite({ data: { workspaceId } })
      .then((invite) => {
        if (!cancelled) setInviteCode(invite.code)
      })
      .catch(() => {
        if (!cancelled) setInviteCode(null)
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, canManage])

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const rows = await listWorkspaceMembers({ data: { workspaceId } })
        if (!cancelled) setMembers(rows)
      } catch {
        if (!cancelled) setMembers([])
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [workspaceId, refresh])

  const invite = async (event: React.FormEvent) => {
    event.preventDefault()
    const value = identifier.trim()
    if (!value || busy) return
    setBusy(true)
    setError(null)
    try {
      await addWorkspaceMember({ data: { workspaceId, identifier: value } })
      setIdentifier('')
      setRefresh((count) => count + 1)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not add that member')
    } finally {
      setBusy(false)
    }
  }

  const remove = async (userId: string) => {
    setError(null)
    try {
      await removeWorkspaceMember({ data: { workspaceId, userId } })
      setRefresh((count) => count + 1)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not remove that member')
    }
  }

  const copyInvite = async () => {
    if (!inviteCode) return
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/join/${inviteCode}`)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  const inputClass =
    'h-9 flex-1 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]'

  return (
    <div className="mt-4 border-t border-[var(--ob-border)] pt-4">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]">
        Members
      </h3>
      <ul className="mt-2 flex flex-col gap-1.5">
        {members.map((member) => (
          <li
            key={member.userId}
            className="flex items-center gap-2 rounded-xl border border-[var(--ob-border)] px-3 py-2"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-[var(--ob-text-strong)]">
                {member.name}
                {member.isYou ? ' (you)' : ''}
              </p>
              <p className="truncate text-xs text-[var(--ob-text-muted)]">
                {member.username ? `@${member.username} · ` : ''}
                {member.email}
              </p>
            </div>
            <span className="shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium uppercase text-[var(--ob-text-subtle)]">
              {member.role}
            </span>
            {canManage && member.role !== 'owner' && !member.isYou && (
              <button
                type="button"
                onClick={() => void remove(member.userId)}
                aria-label={`Remove ${member.name}`}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)]"
              >
                <X size={14} />
              </button>
            )}
          </li>
        ))}
        {members.length === 0 && (
          <li className="text-xs text-[var(--ob-text-subtle)]">No members yet.</li>
        )}
      </ul>

      {canManage && (
        <form onSubmit={(event) => void invite(event)} className="mt-3 flex items-center gap-2">
          <input
            value={identifier}
            onChange={(event) => {
              setIdentifier(event.target.value)
              setError(null)
            }}
            placeholder="Email or username"
            className={inputClass}
          />
          <button
            type="submit"
            disabled={busy || !identifier.trim()}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--ob-primary)] px-3 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <UserPlus size={14} />
            Add
          </button>
        </form>
      )}

      {canManage && inviteCode && (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]">
              Invite link
            </p>
            <p className="truncate text-xs text-[var(--ob-text-muted)]">/join/{inviteCode}</p>
          </div>
          <button
            type="button"
            onClick={() => void copyInvite()}
            className="shrink-0 rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      )}

      {error && <p className="mt-2 text-xs text-[var(--ob-danger)]">{error}</p>}
    </div>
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
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setIdentities(initialIdentities)
    setApps(initialApps)
  }, [initialIdentities, initialApps])

  useEffect(() => {
    let cancelled = false
    const refresh = async () => {
      try {
        const next = await listIdentities()
        if (cancelled) return
        setIdentities(next.identities)
        setApps(next.apps)
      } catch {
        // Keep the loader-provided identities when a background refresh fails.
      }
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

  return (
    <div className="mt-4 space-y-5">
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
          External apps
        </h3>
        <p className="mt-0.5 text-xs text-[var(--ob-text-subtle)]">
          Apps using Sign in with Kylrix
        </p>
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

function isPasskeyPromptCancelled(error: unknown): boolean {
  if (
    error instanceof DOMException &&
    (error.name === 'AbortError' || error.name === 'NotAllowedError')
  ) {
    return true
  }
  const record = error as { name?: unknown; message?: unknown } | null
  const text = [record?.name, record?.message]
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .join(' ')
    .toLowerCase()
  return /cancel|not allowed|notallowed|dismiss|abort|not completed/.test(text)
}

function AccountSecurity({ userId }: { userId: string }) {
  const {
    ensureVaultReadyForUse,
    requestSudo,
    refreshKeychain,
    usePasskeysByDefault,
    setUsePasskeysByDefault,
  } = useVaultSession()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const sessionsCacheKey = `settings_sessions_${userId}`
  const [sessions, setSessions] = useState<ActiveSession[] | null>(
    () => readCacheSync<ActiveSession>(sessionsCacheKey)?.items ?? null,
  )
  const [sessionsRefresh, setSessionsRefresh] = useState(0)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const rows = await listActiveSessions()
        if (!cancelled) {
          setSessions(rows)
          void writeCache(sessionsCacheKey, rows).catch(() => undefined)
        }
      } catch {
        if (!cancelled) setSessions((previous) => previous ?? [])
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [sessionsRefresh, sessionsCacheKey])

  const changePassword = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy) return
    setError(null)
    setNotice(null)
    if (next.length < 8) {
      setError('New password must be at least 8 characters')
      return
    }
    if (next !== confirm) {
      setError('New passwords do not match')
      return
    }
    setBusy(true)
    try {
      await changeAccountPassword({ data: { currentPassword: current, newPassword: next } })
      setCurrent('')
      setNext('')
      setConfirm('')
      setNotice('Password updated. Other devices were signed out.')
      setSessionsRefresh((count) => count + 1)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not change your password')
    } finally {
      setBusy(false)
    }
  }

  const revoke = async (sessionId: string) => {
    setError(null)
    try {
      await revokeActiveSession({ data: { sessionId } })
      setSessionsRefresh((count) => count + 1)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not sign out that device')
    }
  }

  const revokeAll = async () => {
    setError(null)
    try {
      await revokeOtherSessions()
      setSessionsRefresh((count) => count + 1)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not sign out other devices')
    }
  }

  const inputClass =
    'h-9 w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]'

  const otherCount = sessions?.filter((session) => !session.isCurrent).length ?? 0

  const passkeysCacheKey = `settings_passkeys_${userId}`
  const [passkeys, setPasskeys] = useState<PasskeySummary[] | null>(
    () => readCacheSync<PasskeySummary>(passkeysCacheKey)?.items ?? null,
  )
  const [passkeysRefresh, setPasskeysRefresh] = useState(0)
  const [passkeyFormOpen, setPasskeyFormOpen] = useState(false)
  const [passkeyName, setPasskeyName] = useState('')
  const [passkeyUseForLogin, setPasskeyUseForLogin] = useState(true)
  const [passkeyBusy, setPasskeyBusy] = useState<string | null>(null)
  const [passkeyNotice, setPasskeyNotice] = useState<string | null>(null)
  const [passkeyError, setPasskeyError] = useState<string | null>(null)
  const [editingPasskeyId, setEditingPasskeyId] = useState<string | null>(null)
  const [editingPasskeyName, setEditingPasskeyName] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [confirmDisableLoginId, setConfirmDisableLoginId] = useState<string | null>(null)
  const [webAuthnSupported, setWebAuthnSupported] = useState(true)

  useEffect(() => {
    setWebAuthnSupported(isWebAuthnSupported())
  }, [])

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const rows = await listPasskeys()
        if (!cancelled) {
          setPasskeys(rows)
          void writeCache(passkeysCacheKey, rows).catch(() => undefined)
        }
      } catch {
        if (!cancelled) {
          setPasskeys((previous) => previous ?? [])
          setPasskeyError('Could not load your passkeys.')
        }
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [passkeysRefresh, passkeysCacheKey])

  const ensureVaultUnlocked = async (
    reason: string,
    run: (mekBytes: Uint8Array<ArrayBuffer>) => Promise<void> | void,
  ) => {
    let activeMek: Uint8Array<ArrayBuffer> | null = null
    try {
      activeMek = await ensureVaultReadyForUse()
    } catch {
      activeMek = null
    }
    if (activeMek) {
      await run(activeMek)
      return
    }
    requestSudo({
      reason,
      onSuccess: () => {
        void (async () => {
          let latestMek: Uint8Array<ArrayBuffer> | null = null
          try {
            latestMek = await ensureVaultReadyForUse()
          } catch {
            latestMek = null
          }
          if (!latestMek) {
            setPasskeyBusy(null)
            setPasskeyError('Unlock your vault to continue.')
            return
          }
          await run(latestMek)
        })()
      },
      onCancel: () => {
        setPasskeyBusy(null)
      },
    })
  }

  const togglePasskeyForm = () => {
    setPasskeyError(null)
    setPasskeyNotice(null)
    if (!passkeyFormOpen && !passkeyName.trim()) setPasskeyName('This device')
    setPasskeyFormOpen((open) => !open)
  }

  const submitAddPasskey = async () => {
    if (passkeyBusy) return
    const name = passkeyName.trim()
    if (!name) {
      setPasskeyError('Give your passkey a name.')
      return
    }
    if (!webAuthnSupported) {
      setPasskeyError('Passkeys are not supported in this browser.')
      return
    }
    setPasskeyError(null)
    setPasskeyNotice(null)
    setPasskeyBusy('add')

    const complete = async (mekBytes: Uint8Array<ArrayBuffer>) => {
      try {
        const registration = await performPasskeyRegistration({
          userId,
          name,
          useForLogin: passkeyUseForLogin,
          mek: mekBytes,
          fetchFallbackSeed: async (credentialId) => {
            const response = await getPasskeyRegisterFallbackSeed({
              data: { credentialId },
            }).catch(() => null)
            return response && response.success && typeof response.seed === 'string'
              ? response.seed
              : null
          },
        })
        await registerPasskey({
          data: {
            registrationResponse: registration.registrationResponse,
            expectedChallenge: registration.expectedChallenge,
            hostname: window.location.hostname,
            hostHeader: window.location.host,
            name,
            useForLogin: passkeyUseForLogin,
            wrappedKey: registration.wrappedKey,
            prf: registration.prfEnabled,
          },
        })
        await refreshKeychain().catch(() => [])
        setPasskeyFormOpen(false)
        setPasskeyName('')
        setPasskeyUseForLogin(true)
        setPasskeyNotice('Passkey added.')
        setPasskeysRefresh((count) => count + 1)
      } catch (caught) {
        if (isPasskeyPromptCancelled(caught)) return
        setPasskeyError(caught instanceof Error ? caught.message : 'Could not add your passkey.')
      } finally {
        setPasskeyBusy(null)
      }
    }

    await ensureVaultUnlocked('Unlock your vault to add a passkey', complete)
  }

  const startRenamePasskey = (row: PasskeySummary) => {
    setPasskeyError(null)
    setPasskeyNotice(null)
    setConfirmDeleteId(null)
    setConfirmDisableLoginId(null)
    setEditingPasskeyId(row.credentialId)
    setEditingPasskeyName(row.name ?? '')
  }

  const cancelRenamePasskey = () => {
    setEditingPasskeyId(null)
    setEditingPasskeyName('')
  }

  const submitRenamePasskey = async (row: PasskeySummary) => {
    if (passkeyBusy) return
    const name = editingPasskeyName.trim()
    if (!name) {
      setPasskeyError('Passkey name cannot be empty.')
      return
    }
    setPasskeyError(null)
    setPasskeyNotice(null)
    setPasskeyBusy(`rename:${row.credentialId}`)
    try {
      await updatePasskey({ data: { credentialId: row.credentialId, name } })
      setEditingPasskeyId(null)
      setEditingPasskeyName('')
      setPasskeyNotice('Passkey renamed.')
      setPasskeysRefresh((count) => count + 1)
      void refreshKeychain().catch(() => [])
    } catch (caught) {
      setPasskeyError(caught instanceof Error ? caught.message : 'Could not rename the passkey.')
    } finally {
      setPasskeyBusy(null)
    }
  }

  const submitLoginChange = async (row: PasskeySummary, enabled: boolean) => {
    if (passkeyBusy) return
    setPasskeyError(null)
    setPasskeyNotice(null)
    setPasskeyBusy(`login:${row.credentialId}`)
    try {
      await updatePasskey({
        data: { credentialId: row.credentialId, authPasskey: enabled },
      })
      setConfirmDisableLoginId(null)
      setPasskeyNotice(
        enabled
          ? 'Sign in enabled for this passkey.'
          : 'Sign in disabled. This passkey can still unlock your vault.',
      )
      setPasskeysRefresh((count) => count + 1)
      if (row.hasVaultKey) void refreshKeychain().catch(() => [])
    } catch (caught) {
      setPasskeyError(
        caught instanceof Error ? caught.message : 'Could not update sign in for this passkey.',
      )
    } finally {
      setPasskeyBusy(null)
    }
  }

  const requestDeletePasskey = (row: PasskeySummary) => {
    setPasskeyError(null)
    setPasskeyNotice(null)
    setEditingPasskeyId(null)
    setEditingPasskeyName('')
    setConfirmDisableLoginId(null)
    setConfirmDeleteId(row.credentialId)
  }

  const submitDeletePasskey = async (row: PasskeySummary) => {
    if (passkeyBusy) return
    setPasskeyError(null)
    setPasskeyNotice(null)
    setPasskeyBusy(`delete:${row.credentialId}`)

    const complete = async () => {
      try {
        await deletePasskey({
          data: {
            credentialId: row.credentialId,
            ...(row.keychainId ? { keychainId: row.keychainId } : {}),
          },
        })
        await removeCachedPasskeySeed(userId, row.credentialId).catch(() => {})
        await refreshKeychain().catch(() => [])
        setConfirmDeleteId(null)
        setPasskeyNotice('Passkey removed.')
        setPasskeysRefresh((count) => count + 1)
      } catch (caught) {
        setPasskeyError(
          caught instanceof Error ? caught.message : 'Could not remove the passkey.',
        )
      } finally {
        setPasskeyBusy(null)
      }
    }

    if (row.hasVaultKey) {
      await ensureVaultUnlocked('Unlock your vault to remove this passkey', complete)
      return
    }
    await complete()
  }

  return (
    <div className="mt-4 flex flex-col gap-4">
      <form onSubmit={(event) => void changePassword(event)} className="flex flex-col gap-2">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]">
          <KeyRound size={12} />
          Password
        </h3>
        <div className="grid gap-2 sm:grid-cols-3">
          <input
            type="password"
            value={current}
            onChange={(event) => {
              setCurrent(event.target.value)
              setNotice(null)
            }}
            placeholder="Current password"
            autoComplete="current-password"
            className={inputClass}
          />
          <input
            type="password"
            value={next}
            onChange={(event) => {
              setNext(event.target.value)
              setNotice(null)
            }}
            placeholder="New password"
            autoComplete="new-password"
            className={inputClass}
          />
          <input
            type="password"
            value={confirm}
            onChange={(event) => {
              setConfirm(event.target.value)
              setNotice(null)
            }}
            placeholder="Confirm new password"
            autoComplete="new-password"
            className={inputClass}
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={busy || !current || !next || !confirm}
            className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {busy ? 'Updating…' : 'Update password'}
          </button>
          {notice && <span className="text-xs text-[var(--ob-success)]">{notice}</span>}
        </div>
      </form>

      <div className="flex flex-col gap-3 border-t border-[var(--ob-border)] pt-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]">
              <Fingerprint size={12} />
              Passkeys
            </h3>
            <p className="mt-1 text-xs leading-5 text-[var(--ob-text-muted)]">
              Use your face, fingerprint, device PIN, or a security key to sign in and unlock your
              vault.
            </p>
          </div>
          {webAuthnSupported && (
            <button
              type="button"
              onClick={togglePasskeyForm}
              disabled={passkeyBusy !== null}
              className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] px-4 py-2 text-sm font-semibold text-[var(--ob-text-strong)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50"
            >
              {passkeyFormOpen ? 'Close' : 'Add a passkey'}
            </button>
          )}
        </div>

        {!webAuthnSupported && (
          <p className="text-xs text-[var(--ob-text-muted)]">
            Passkeys are not supported in this browser.
          </p>
        )}

        {passkeyFormOpen && webAuthnSupported && (
          <div className="flex flex-col gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-[var(--ob-text-muted)]">Passkey name</span>
              <input
                value={passkeyName}
                onChange={(event) => setPasskeyName(event.target.value)}
                placeholder="e.g. This laptop"
                maxLength={80}
                disabled={passkeyBusy === 'add'}
                autoFocus
                className={inputClass}
              />
            </label>
            <div className="flex items-start gap-2.5 text-xs leading-5 text-[var(--ob-text-muted)]">
              <SettingsSwitch
                checked={passkeyUseForLogin}
                label="Also use this passkey to sign in"
                onChange={setPasskeyUseForLogin}
                disabled={passkeyBusy === 'add'}
              />
              <span>
                Also use this passkey to sign in. Turn this off to use it only for unlocking your
                vault.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void submitAddPasskey()}
                disabled={passkeyBusy !== null || !passkeyName.trim()}
                className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {passkeyBusy === 'add' ? 'Waiting for your device…' : 'Create passkey'}
              </button>
              <button
                type="button"
                onClick={togglePasskeyForm}
                disabled={passkeyBusy === 'add'}
                className="rounded-xl border border-[var(--ob-border)] px-4 py-2 text-sm font-semibold text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {passkeyNotice && (
          <span className="text-xs text-[var(--ob-success)]">{passkeyNotice}</span>
        )}
        {passkeyError && <p className="text-xs text-[var(--ob-danger)]">{passkeyError}</p>}

        <div className="flex items-start justify-between gap-3 rounded-xl border border-[var(--ob-border)] px-3 py-2.5">
          <div>
            <p className="text-sm font-semibold text-[var(--ob-text-strong)]">
              Ask for a passkey first
            </p>
            <p className="text-xs leading-5 text-[var(--ob-text-muted)]">
              When unlocking your vault, try a passkey before asking for your master password.
            </p>
          </div>
          <SettingsSwitch
            checked={usePasskeysByDefault}
            label="Ask for a passkey first when unlocking your vault"
            onChange={setUsePasskeysByDefault}
          />
        </div>

        {passkeys === null ? null : passkeys.length === 0 ? (
          <p className="text-xs text-[var(--ob-text-muted)]">
            No passkeys yet. Add one to sign in or unlock your vault with this device.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {passkeys.map((row) => {
              const isEditing = editingPasskeyId === row.credentialId
              const labels = passkeyUseLabels(row)
              const rowBusy = passkeyBusy !== null
              const rowRenameBusy = passkeyBusy === `rename:${row.credentialId}`
              return (
                <li
                  key={row.credentialId}
                  className="flex flex-col gap-2 rounded-xl border border-[var(--ob-border)] px-3 py-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <form
                          onSubmit={(event) => {
                            event.preventDefault()
                            void submitRenamePasskey(row)
                          }}
                          className="flex flex-wrap items-center gap-1.5"
                        >
                          <input
                            value={editingPasskeyName}
                            onChange={(event) => setEditingPasskeyName(event.target.value)}
                            placeholder="Passkey name"
                            maxLength={80}
                            disabled={rowRenameBusy}
                            autoFocus
                            className={`${inputClass} min-w-[180px] flex-1`}
                          />
                          <button
                            type="submit"
                            disabled={rowBusy || !editingPasskeyName.trim()}
                            className="rounded-lg bg-[var(--ob-primary)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ob-on-primary)] disabled:opacity-50"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={cancelRenamePasskey}
                            disabled={rowBusy}
                            className="rounded-lg border border-[var(--ob-border)] px-2.5 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50"
                          >
                            Cancel
                          </button>
                        </form>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate text-sm font-semibold text-[var(--ob-text-strong)]">
                            {row.name?.trim() || 'Passkey'}
                          </p>
                          {labels.map((label) => (
                            <span
                              key={label}
                              className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-semibold tracking-wide text-[var(--ob-text-subtle)] uppercase"
                            >
                              {label}
                            </span>
                          ))}
                        </div>
                      )}
                      <p className="mt-0.5 text-xs text-[var(--ob-text-muted)]">
                        {passkeyDeviceKind(row.transports)}
                        {row.createdAt ? ` · Added ${row.createdAt.slice(0, 10)}` : ''}
                      </p>
                    </div>
                    {!isEditing && (
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => startRenamePasskey(row)}
                          disabled={rowBusy}
                          className="rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] disabled:opacity-50"
                        >
                          Rename
                        </button>
                        <button
                          type="button"
                          onClick={() => requestDeletePasskey(row)}
                          disabled={rowBusy}
                          className="rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] disabled:opacity-50"
                        >
                          Remove
                        </button>
                      </div>
                    )}
                  </div>

                  {row.hasVaultKey ? (
                    <div className="flex items-center gap-2 text-xs text-[var(--ob-text-muted)]">
                      <SettingsSwitch
                        checked={row.authPasskey}
                        disabled={rowBusy}
                        label="Use this passkey to sign in"
                        onChange={(next) => {
                          if (next) {
                            void submitLoginChange(row, true)
                          } else {
                            setConfirmDisableLoginId(row.credentialId)
                          }
                        }}
                      />
                      <span>Use this passkey to sign in</span>
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--ob-text-muted)]">
                      Sign in only. This passkey cannot unlock your vault.
                    </p>
                  )}

                  {confirmDisableLoginId === row.credentialId && row.hasVaultKey && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2">
                      <p className="text-xs leading-5 text-[var(--ob-text-muted)]">
                        You will not be able to sign in with this passkey anymore. It can still
                        unlock your vault.
                      </p>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmDisableLoginId(null)}
                          disabled={rowBusy}
                          className="rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50"
                        >
                          Keep sign in
                        </button>
                        <button
                          type="button"
                          onClick={() => void submitLoginChange(row, false)}
                          disabled={rowBusy}
                          className="rounded-lg border border-[var(--ob-danger)]/40 px-2.5 py-1 text-xs font-semibold text-[var(--ob-danger)] transition-colors hover:bg-[var(--ob-danger)]/10 disabled:opacity-50"
                        >
                          {passkeyBusy === `login:${row.credentialId}` ? 'Disabling…' : 'Disable sign in'}
                        </button>
                      </div>
                    </div>
                  )}

                  {confirmDeleteId === row.credentialId && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ob-danger)]/30 bg-[var(--ob-canvas)] px-3 py-2">
                      <p className="text-xs leading-5 text-[var(--ob-text-muted)]">
                        Remove this passkey?{' '}
                        {row.hasVaultKey ? 'It will no longer unlock your vault. ' : ''}
                        {row.authPasskey ? 'It will no longer sign you in.' : ''}
                      </p>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          disabled={rowBusy}
                          className="rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => void submitDeletePasskey(row)}
                          disabled={rowBusy}
                          className="rounded-lg border border-[var(--ob-danger)]/40 px-2.5 py-1 text-xs font-semibold text-[var(--ob-danger)] transition-colors hover:bg-[var(--ob-danger)]/10 disabled:opacity-50"
                        >
                          {passkeyBusy === `delete:${row.credentialId}`
                            ? 'Removing…'
                            : 'Remove passkey'}
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <div className="flex flex-col gap-2 border-t border-[var(--ob-border)] pt-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--ob-text-subtle)]">
            Signed-in devices
          </h3>
          {otherCount > 0 && (
            <button
              type="button"
              onClick={() => void revokeAll()}
              className="text-xs font-medium text-[var(--ob-danger)] transition-opacity hover:opacity-80"
            >
              Sign out other devices
            </button>
          )}
        </div>
        {sessions === null ? null : (
          <ul className="flex flex-col gap-1.5">
            {sessions.map((session) => (
              <li
                key={session.id}
                className="flex items-center gap-2 rounded-xl border border-[var(--ob-border)] px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-[var(--ob-text-strong)]">
                    {session.userAgent?.split(' ').slice(0, 3).join(' ') || 'Unknown device'}
                    {session.isCurrent ? ' · this device' : ''}
                  </p>
                  <p className="truncate text-xs text-[var(--ob-text-muted)]">
                    Started {session.createdAt.slice(0, 10)}
                    {session.ipAddress ? ` · ${session.ipAddress}` : ''}
                  </p>
                </div>
                {!session.isCurrent && (
                  <button
                    type="button"
                    onClick={() => void revoke(session.token)}
                    className="shrink-0 rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)]"
                  >
                    Sign out
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {error && <p className="text-xs text-[var(--ob-danger)]">{error}</p>}
      </div>
    </div>
  )
}

function TelegramConnectionCard() {
  const [status, setStatus] = useState<TelegramStatus | null>(null)
  const [deepLink, setDeepLink] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void getTelegramStatus()
      .then((next) => {
        if (!cancelled) setStatus(next)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  const start = async () => {
    setBusy(true)
    setError(null)
    try {
      const result = await initializeTelegramConnection()
      if (!result.ok) {
        setError(result.error)
        return
      }
      setDeepLink(result.deepLink)
      setStatus((current) =>
        current
          ? { ...current, isVerified: result.isVerified, tgUsername: result.tgUsername }
          : current,
      )
    } catch {
      setError('Could not start Telegram pairing. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const disconnect = async () => {
    setBusy(true)
    setError(null)
    try {
      const result = await disconnectTelegram()
      if (!result.ok) {
        setError(result.error)
        return
      }
      setDeepLink(null)
      setStatus((current) =>
        current
          ? { ...current, isVerified: false, tgUsername: null, pairCode: null }
          : current,
      )
    } catch {
      setError('Could not disconnect Telegram. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3">
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0088cc]/10 text-[#0088cc]">
          <Send size={15} />
        </span>
        <div>
          <p className="text-sm font-medium text-[var(--ob-text-strong)]">Telegram</p>
          <p className="text-xs text-[var(--ob-text-muted)]">
            {status?.isVerified
              ? `Connected${status.tgUsername ? ` as @${status.tgUsername}` : ''}.`
              : status && !status.configured
                ? 'This deployment has not enabled the Telegram bot yet.'
                : 'Pair once, then chat with your workspace.'}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        {status?.isVerified ? (
          <button
            type="button"
            onClick={() => void disconnect()}
            disabled={busy}
            className="rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] disabled:opacity-60"
          >
            Disconnect
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void start()}
            disabled={busy || !status?.configured}
            className="rounded-lg bg-[#0088cc] px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-[#0077b5] disabled:opacity-60"
          >
            {busy ? 'Starting…' : 'Connect'}
          </button>
        )}
      </div>
      {deepLink && !status?.isVerified && (
        <a
          href={deepLink}
          target="_blank"
          rel="noreferrer"
          className="w-full text-xs font-medium text-[#0088cc] hover:underline"
        >
          Open the bot and send the pairing command — this link expires in 3 minutes.
        </a>
      )}
      {error && <p className="w-full text-xs text-[var(--ob-danger)]">{error}</p>}
    </div>
  )
}
