import { useEffect, useState } from 'react'
import { Bot, Cpu, Monitor, ShieldCheck, UserPlus } from 'lucide-react'
import type { AgentIdentity } from '../../lib/inbox'
import type {
  AgentInstructorRecord,
  HarnessDriverClaim,
  HarnessOverview,
  HarnessRecord,
  HarnessTargetType,
} from '../../lib/harnesses'
import type { AgentSession } from '../../server/agents'
import { formatRelativeTime } from '../../lib/format'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SidebarCard,
  SidebarFrame,
  SidebarGhostButton,
  SidebarLabel,
  SidebarPrimaryButton,
  SIDEBAR_INPUT,
} from '../sidebar/SidebarChrome'
import {
  grantInstructorFn,
  listHarnessOverviewFn,
  revokeInstructorFn,
} from '../../server/harnesses'

const CARD_CLASS =
  'rounded-[22px] border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5 md:p-6'
const INSET_CLASS =
  'rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3'
const CHIP_CLASS =
  'rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-0.5 text-[10px] font-semibold text-white'

function PanelHeading({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: typeof Bot
  title: string
  description: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white">
          <Icon size={18} />
        </span>
        <div className="min-w-0">
          <h3 className="text-base font-black tracking-tight text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
            {title}
          </h3>
          <p className="mt-1 text-xs leading-5 text-white">{description}</p>
        </div>
      </div>
      {action}
    </div>
  )
}

function claimMatchesTarget(claim: HarnessDriverClaim, targetType: string, targetId: string) {
  return claim.targetType === targetType && claim.targetId === targetId && claim.status === 'active'
}

function ClaimLine({ claim }: { claim: HarnessDriverClaim }) {
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1.5">
      <span className={CHIP_CLASS}>{claim.mode}</span>
      <span className="font-mono text-[10px] break-all text-white">{claim.harnessId}</span>
      <span className="text-[10px] text-white">
        lease expires {formatRelativeTime(claim.leaseExpiresAt) || claim.leaseExpiresAt}
      </span>
    </div>
  )
}

function HarnessCard({
  harness,
  claims,
}: {
  harness: HarnessRecord
  claims: HarnessDriverClaim[]
}) {
  const driven = claims.filter((claim) => claim.harnessId === harness.id && claim.status === 'active')
  return (
    <li className={INSET_CLASS}>
      <div className="flex flex-wrap items-center gap-2">
        <Monitor size={15} className="shrink-0 text-white" />
        <p className="text-sm font-semibold text-[var(--ob-text-strong)]">{harness.name}</p>
        {harness.version ? <span className={CHIP_CLASS}>v{harness.version}</span> : null}
        <span className={CHIP_CLASS}>{harness.status}</span>
      </div>
      <p className="mt-1 font-mono text-[10px] break-all text-white">{harness.id}</p>
      <p className="mt-1 text-[11px] leading-5 text-white">
        {harness.machineLabel || harness.machineId || 'Unknown machine'}
        {harness.machineId ? ` · machine ${harness.machineId}` : ''}
        {` · instance ${harness.instanceId}`}
        {harness.platform ? ` · ${harness.platform}` : ''}
      </p>
      <p className="mt-1 text-[11px] text-white">
        Last seen {formatRelativeTime(harness.lastSeenAt) || harness.lastSeenAt}
        {driven.length > 0
          ? ` · driving ${driven.length} target${driven.length === 1 ? '' : 's'}`
          : ' · not driving anything'}
      </p>
      {driven.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {driven.map((claim) => (
            <span key={claim.id} className={CHIP_CLASS}>
              {claim.targetType}:{claim.targetId}
            </span>
          ))}
        </div>
      )}
    </li>
  )
}

export function HarnessSettings({
  initialOverview,
  agents,
  agentSessions,
  onOverviewChange,
}: {
  initialOverview: HarnessOverview
  agents: AgentIdentity[]
  agentSessions: AgentSession[]
  onOverviewChange?: (overview: HarnessOverview) => void
}) {
  const [overview, setOverview] = useState(initialOverview)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [grantOpen, setGrantOpen] = useState(false)

  useEffect(() => {
    setOverview(initialOverview)
  }, [initialOverview])

  const commitOverview = (next: HarnessOverview) => {
    setOverview(next)
    onOverviewChange?.(next)
  }

  const refreshOverview = async () => {
    const next = await listHarnessOverviewFn()
    commitOverview(next)
    return next
  }

  const revokeInstructor = async (grant: AgentInstructorRecord) => {
    if (busyId) return
    setBusyId(grant.id)
    setError(null)
    try {
      await revokeInstructorFn({ data: { id: grant.id } })
      await refreshOverview()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not revoke instructor')
    } finally {
      setBusyId(null)
    }
  }

  const activeClaims = overview.claims.filter((claim) => claim.status === 'active')

  return (
    <>
      <section className={CARD_CLASS}>
        <PanelHeading
          icon={Cpu}
          title="Harnesses"
          description="Harnesses and machines registered to your account. Each harness/machine pair gets a stable deterministic id; heartbeats update with minimal database overhead."
          action={<span className={CHIP_CLASS}>{overview.harnesses.length} registered</span>}
        />
        {overview.harnesses.length === 0 ? (
          <p className="mt-4 text-xs leading-5 text-white">
            No harnesses registered yet. Harnesses identify themselves with the{' '}
            <code className="font-mono">X-Kylrix-Harness</code> header or by calling{' '}
            <code className="font-mono">register_harness</code> over MCP.
          </p>
        ) : (
          <ul className="mt-4 flex flex-col gap-2">
            {overview.harnesses.map((harness) => (
              <HarnessCard key={harness.id} harness={harness} claims={activeClaims} />
            ))}
          </ul>
        )}
      </section>

      <section className={CARD_CLASS}>
        <PanelHeading
          icon={Bot}
          title="Agents"
          description="Your agents and the harnesses currently driving them. Driver claims are advisory leases; coordinate through harness inboxes before sharing an agent."
          action={<span className={CHIP_CLASS}>{agents.length} agents</span>}
        />
        {agents.length === 0 ? (
          <p className="mt-4 text-xs leading-5 text-white">
            No agents yet. Create an agent from the Agent Inbox or over MCP, then let your harnesses
            discover and drive it.
          </p>
        ) : (
          <ul className="mt-4 flex flex-col gap-2">
            {agents.map((agent) => {
              const agentClaims = activeClaims.filter((claim) =>
                claimMatchesTarget(claim, 'agent', agent.id),
              )
              return (
                <li key={agent.id} className={INSET_CLASS}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Bot size={15} className="shrink-0 text-white" />
                    <p className="text-sm font-semibold text-[var(--ob-text-strong)]">
                      {agent.name}
                    </p>
                    {agent.username ? (
                      <span className={CHIP_CLASS}>@{agent.username}</span>
                    ) : null}
                    <span className={CHIP_CLASS}>{agent.status || 'active'}</span>
                  </div>
                  <p className="mt-1 font-mono text-[10px] break-all text-white">
                    {agent.id}
                  </p>
                  {agentClaims.length === 0 ? (
                    <p className="mt-1 text-[11px] text-white">
                      No active harness claim · owner-only instructions
                    </p>
                  ) : (
                    agentClaims.map((claim) => (
                      <div key={claim.id} className="mt-2">
                        <p className="text-[11px] font-semibold text-white">
                          Driven by {claim.harnessName ?? claim.harnessId}
                          {claim.machineLabel ? ` on ${claim.machineLabel}` : ''}
                        </p>
                        <ClaimLine claim={claim} />
                      </div>
                    ))
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className={CARD_CLASS}>
        <PanelHeading
          icon={ShieldCheck}
          title="Driving instructors"
          description="Strict isolation: by default only your signed-in account may instruct its agents and sessions. Register other users, agents, or harnesses here to authorize them explicitly. Workspace membership alone never grants instruction or inbox access."
          action={
            <button
              type="button"
              onClick={() => setGrantOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--ob-primary)] px-3.5 py-1.5 text-xs font-bold text-[var(--ob-on-primary)] transition-colors hover:bg-[var(--ob-primary-dark)]"
            >
              <UserPlus size={13} />
              Register instructor
            </button>
          }
        />
        {error && (
          <p className="mt-3 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-3 py-2 text-xs font-medium text-white">
            {error}
          </p>
        )}
        {overview.instructors.length === 0 ? (
          <p className="mt-4 text-xs leading-5 text-white">
            No additional instructors. Only your account can instruct your agents and sessions.
          </p>
        ) : (
          <ul className="mt-4 flex flex-col gap-2">
            {overview.instructors.map((grant) => (
              <li
                key={grant.id}
                className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={CHIP_CLASS}>{grant.permission}</span>
                    <span className={CHIP_CLASS}>{grant.principalKind}</span>
                    <span className="text-sm font-semibold text-[var(--ob-text-strong)]">
                      {grant.label || grant.principalId}
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-[10px] break-all text-white">
                    {grant.principalId}
                  </p>
                  <p className="mt-1 text-[11px] text-white">
                    target {grant.targetType}:{grant.targetId}
                    {grant.expiresAt
                      ? ` · expires ${formatRelativeTime(grant.expiresAt) || grant.expiresAt}`
                      : ' · no expiry'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={Boolean(busyId)}
                  onClick={() => void revokeInstructor(grant)}
                  className="shrink-0 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:border-[var(--ob-danger)]/40 disabled:opacity-50"
                >
                  {busyId === grant.id ? 'Revoking…' : 'Revoke'}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <RegisterInstructorSidebar
        open={grantOpen}
        onClose={() => setGrantOpen(false)}
        agents={agents}
        agentSessions={agentSessions}
        onGranted={async () => {
          try {
            await refreshOverview()
          } catch (caught) {
            setError(caught instanceof Error ? caught.message : 'Could not refresh instructors')
          }
        }}
      />
    </>
  )
}

function RegisterInstructorSidebar({
  open,
  onClose,
  agents,
  agentSessions,
  onGranted,
}: {
  open: boolean
  onClose: () => void
  agents: AgentIdentity[]
  agentSessions: AgentSession[]
  onGranted: () => void | Promise<void>
}) {
  useSidebarPanel(open, {
    key: 'register-instructor',
    width: 500,
    presentation: 'fullscreen',
    onClose,
    render: (api) => (
      <RegisterInstructorForm
        api={api}
        agents={agents}
        agentSessions={agentSessions}
        onGranted={onGranted}
      />
    ),
  })
  return null
}

function RegisterInstructorForm({
  api,
  agents,
  agentSessions,
  onGranted,
}: {
  api: SidebarLayerApi
  agents: AgentIdentity[]
  agentSessions: AgentSession[]
  onGranted: () => void | Promise<void>
}) {
  const [targetType, setTargetType] = useState<HarnessTargetType>('agent')
  const [targetId, setTargetId] = useState(agents[0]?.id ?? '')
  const [principalKind, setPrincipalKind] = useState<'user' | 'agent' | 'harness'>('user')
  const [principalId, setPrincipalId] = useState('')
  const [label, setLabel] = useState('')
  const [permission, setPermission] = useState<'read' | 'write'>('write')
  const [expiryDays, setExpiryDays] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (targetType === 'agent') {
      setTargetId(agents[0]?.id ?? '')
    } else if (targetType === 'session') {
      setTargetId(agentSessions[0]?.id ?? '')
    } else {
      setTargetId('')
    }
  }, [targetType, agents, agentSessions])

  const submit = async () => {
    if (busy) return
    if (targetType !== 'account' && !targetId.trim()) {
      setError(
        targetType === 'agent'
          ? 'Choose an agent first'
          : 'Choose a session first',
      )
      return
    }
    const principal = principalId.trim()
    if (!principal) {
      setError('Enter the user, agent, or harness id to authorize')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await grantInstructorFn({
        data: {
          targetType,
          targetId: targetType === 'account' ? undefined : targetId,
          principalKind,
          principalId: principal,
          label: label.trim() || undefined,
          permission,
          expiresAt:
            expiryDays > 0
              ? new Date(Date.now() + expiryDays * 86_400_000).toISOString()
              : undefined,
        },
      })
      api.close()
      await onGranted()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not register instructor')
    } finally {
      setBusy(false)
    }
  }

  return (
    <SidebarFrame
      icon={<ShieldCheck size={15} />}
      accent="#10B981"
      title="Register driving instructor"
      subtitle="Explicitly authorize another principal to instruct your agent or session"
      onClose={() => api.close()}
      footer={
        <div className="flex items-center gap-2">
          <SidebarGhostButton onClick={() => api.close()} disabled={busy} className="flex-1">
            Cancel
          </SidebarGhostButton>
          <SidebarPrimaryButton
            onClick={() => void submit()}
            disabled={busy}
            accent="#10B981"
            className="flex-[1.4]"
          >
            {busy ? 'Registering…' : 'Register instructor'}
          </SidebarPrimaryButton>
        </div>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
        className="flex flex-col gap-4"
      >
        <SidebarCard>
          <p className="text-xs leading-5 font-medium text-white">
            Granting an instructor lets that principal read or instruct the chosen target through
            HTTP/MCP. It does not expose shared workspace inboxes or let random workspace members
            instruct your agents.
          </p>
        </SidebarCard>

        <label className="flex flex-col gap-1.5">
          <SidebarLabel>Target</SidebarLabel>
          <select
            value={targetType}
            onChange={(event) => setTargetType(event.target.value as HarnessTargetType)}
            className={SIDEBAR_INPUT}
          >
            <option value="agent">One agent</option>
            <option value="session">One agent session</option>
            <option value="account">Whole account</option>
          </select>
        </label>

        {targetType === 'agent' && (
          <label className="flex flex-col gap-1.5">
            <SidebarLabel>Agent</SidebarLabel>
            {agents.length > 0 ? (
              <select
                value={targetId}
                onChange={(event) => setTargetId(event.target.value)}
                className={SIDEBAR_INPUT}
              >
                {agents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name} · {agent.id}
                  </option>
                ))}
              </select>
            ) : (
              <input
                value={targetId}
                onChange={(event) => setTargetId(event.target.value)}
                placeholder="Agent id"
                className={SIDEBAR_INPUT}
              />
            )}
          </label>
        )}

        {targetType === 'session' && (
          <label className="flex flex-col gap-1.5">
            <SidebarLabel>Session</SidebarLabel>
            {agentSessions.length > 0 ? (
              <select
                value={targetId}
                onChange={(event) => setTargetId(event.target.value)}
                className={SIDEBAR_INPUT}
              >
                {agentSessions.map((session) => (
                  <option key={session.id} value={session.id}>
                    {session.title || 'Untitled session'} · {session.id}
                  </option>
                ))}
              </select>
            ) : (
              <input
                value={targetId}
                onChange={(event) => setTargetId(event.target.value)}
                placeholder="Session id"
                className={SIDEBAR_INPUT}
              />
            )}
          </label>
        )}

        <label className="flex flex-col gap-1.5">
          <SidebarLabel>Principal type</SidebarLabel>
          <select
            value={principalKind}
            onChange={(event) =>
              setPrincipalKind(event.target.value as 'user' | 'agent' | 'harness')
            }
            className={SIDEBAR_INPUT}
          >
            <option value="user">User account</option>
            <option value="agent">Agent</option>
            <option value="harness">Harness</option>
          </select>
        </label>

        <label className="flex flex-col gap-1.5">
          <SidebarLabel>Principal id</SidebarLabel>
          <input
            value={principalId}
            onChange={(event) => setPrincipalId(event.target.value)}
            placeholder={
              principalKind === 'user'
                ? 'User id'
                : principalKind === 'agent'
                  ? 'Agent id'
                  : 'Harness id (hrn_...)'
            }
            autoFocus
            className={SIDEBAR_INPUT}
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <SidebarLabel>Label (optional)</SidebarLabel>
          <input
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            placeholder="e.g. Qoder on MacBook"
            className={SIDEBAR_INPUT}
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5">
            <SidebarLabel>Permission</SidebarLabel>
            <select
              value={permission}
              onChange={(event) => setPermission(event.target.value as 'read' | 'write')}
              className={SIDEBAR_INPUT}
            >
              <option value="write">Write (instruct)</option>
              <option value="read">Read only</option>
            </select>
          </label>
          <label className="flex flex-col gap-1.5">
            <SidebarLabel>Expiry</SidebarLabel>
            <select
              value={expiryDays}
              onChange={(event) => setExpiryDays(Number(event.target.value))}
              className={SIDEBAR_INPUT}
            >
              <option value={0}>Never</option>
              <option value={7}>7 days</option>
              <option value={30}>30 days</option>
              <option value={90}>90 days</option>
            </select>
          </label>
        </div>

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs leading-5 font-medium text-white">
            {error}
          </p>
        )}
      </form>
    </SidebarFrame>
  )
}
