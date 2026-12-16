import { useEffect, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import {
  Check,
  Copy,
  ExternalLink,
  Loader2,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  Unlink,
} from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SidebarCard,
  SidebarFrame,
  SidebarLabel,
} from '../sidebar/SidebarChrome'
import type { DiscordConnection, DiscordStatus } from '../../server/discord-status'
import {
  disconnectDiscordConnection,
  getDiscordStatus,
} from '../../server/discord-status'
import { discordStatusCacheKey } from '../../lib/local-first/connection-cache'
import { readCacheSync, writeCache } from '../../lib/offline/store'
import { formatRelativeTime } from '../../lib/format'

const ACCENT = '#5865F2'
const DEFAULT_PERMISSIONS = '277025778752'

const DISCORD_COMMANDS = [
  { cmd: '/pair', desc: 'Link a Discord client to your account' },
  { cmd: '/ideas', desc: 'Browse your recent ideas' },
  { cmd: '/goal', desc: 'Create a new goal' },
  { cmd: '/save', desc: 'Save a message as an idea' },
  { cmd: '/share', desc: 'Share an item' },
  { cmd: '/menu', desc: 'Open the interactive dashboard' },
]

function installUrlFor(applicationId: string | null): string {
  if (!applicationId) return ''
  return `https://discord.com/oauth2/authorize?client_id=${encodeURIComponent(
    applicationId,
  )}&scope=bot+applications.commands&permissions=${DEFAULT_PERMISSIONS}&integration_type=0`
}

function connectionLabel(connection: DiscordConnection): string {
  if (connection.discordName) return connection.discordName
  return connection.source === 'legacy' ? 'Legacy Discord link' : 'Discord client'
}

export function DiscordManageSidebar({
  open,
  onClose,
  onStatusChange,
}: {
  open: boolean
  onClose: () => void
  onStatusChange?: (status: DiscordStatus) => void
}) {
  useSidebarPanel(open, {
    key: 'discord-manage',
    width: 460,
    presentation: 'bottom',
    mobileHeight: 60,
    onClose,
    render: (api) => (
      <DiscordManageContent api={api} onStatusChange={onStatusChange} />
    ),
  })
  return null
}

function DiscordManageContent({
  api,
  onStatusChange,
}: {
  api: SidebarLayerApi
  onStatusChange?: (status: DiscordStatus) => void
}) {
  const initialStatus =
    readCacheSync<DiscordStatus>(discordStatusCacheKey())?.items[0] ?? null
  const [status, setStatus] = useState<DiscordStatus | null>(initialStatus)
  const statusRef = useRef<DiscordStatus | null>(initialStatus)
  const onStatusChangeRef = useRef(onStatusChange)
  onStatusChangeRef.current = onStatusChange

  const [loading, setLoading] = useState(!initialStatus)
  const [refreshing, setRefreshing] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)

  const applyStatus = (next: DiscordStatus) => {
    statusRef.current = next
    setStatus(next)
    onStatusChangeRef.current?.(next)
    void writeCache(discordStatusCacheKey(), [next]).catch(() => undefined)
  }

  const refresh = async (manual = false) => {
    if (manual) setRefreshing(true)
    try {
      const next = await getDiscordStatus()
      applyStatus(next)
      if (manual) setError(null)
    } catch {
      if (!statusRef.current || manual) {
        setError('Could not refresh Discord connections. Try again.')
      }
    } finally {
      if (manual) setRefreshing(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    const hasCachedStatus = statusRef.current !== null
    if (!hasCachedStatus) setLoading(true)
    const boot = async () => {
      try {
        const next = await getDiscordStatus()
        if (cancelled) return
        applyStatus(next)
      } catch {
        if (!cancelled && !hasCachedStatus) {
          setError('Could not load Discord connections. Try again.')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void boot()
    return () => {
      cancelled = true
    }
    // Render local cache first, then refresh in the background once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const disconnect = async (connection: DiscordConnection) => {
    if (busyId) return
    setBusyId(connection.id)
    setError(null)
    try {
      const result = await disconnectDiscordConnection({ data: { id: connection.id } })
      if (!result.ok) {
        setError(result.error)
        return
      }
      const current = statusRef.current
      if (current) {
        const remaining = (current.connections ?? []).filter(
          (item) => item.id !== connection.id,
        )
        const latest = remaining.at(0) ?? null
        applyStatus({
          ...current,
          connections: remaining,
          connectionCount: remaining.length,
          connected: remaining.length > 0,
          discordName: latest?.discordName ?? null,
          activeWorkspaceName: latest?.activeWorkspaceName ?? null,
          connectedAt: latest?.createdAt ?? latest?.updatedAt ?? null,
        })
      }
      void refresh(false)
    } catch {
      setError('Could not disconnect this Discord client. Try again.')
    } finally {
      setBusyId(null)
    }
  }

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(value)
      window.setTimeout(() => setCopied((current) => (current === value ? null : current)), 1800)
    } catch {
      // Clipboard may be unavailable.
    }
  }

  const connections = status?.connections ?? []
  const connected = connections.length > 0
  const subtitle = !status
    ? 'Loading…'
    : !status.signedIn
      ? 'Manage Discord'
      : connected
        ? `${connections.length} connected client${connections.length === 1 ? '' : 's'}`
        : 'Manage connections & clients'

  return (
    <SidebarFrame
      icon={<MessageCircle size={15} />}
      accent={ACCENT}
      title="Manage Discord"
      subtitle={subtitle}
      onClose={() => api.close()}
      headerActions={
        status ? (
          <button
            type="button"
            onClick={() => void refresh(true)}
            disabled={refreshing || busyId !== null}
            aria-label="Refresh Discord connections"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-[#0A0908] text-white/60 transition-all hover:border-white/20 hover:text-white disabled:opacity-50"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
          </button>
        ) : undefined
      }
      bodyClassName="p-4"
    >
      {!status && loading ? (
        <div className="flex flex-col items-center justify-center gap-3 py-12">
          <Loader2 size={22} className="animate-spin text-[#5865F2]" />
          <span className="text-xs font-semibold text-white/50">Loading Discord…</span>
        </div>
      ) : (
        <div className="flex flex-col">
          {error && (
            <div className="mb-3 rounded-xl border border-red-500/20 bg-red-500/5 px-3.5 py-3">
              <p className="text-xs font-semibold text-red-400">{error}</p>
            </div>
          )}

          {status && !status.signedIn && (
            <SidebarCard>
              <p className="text-xs font-medium leading-relaxed text-white/60">
                Sign in to connect and manage Discord.
              </p>
            </SidebarCard>
          )}

          {status?.signedIn && !status.configured && (
            <SidebarCard>
              <p className="text-sm font-bold text-white">Discord is not enabled here</p>
              <p className="mt-1.5 text-xs leading-relaxed font-medium text-white/50">
                This deployment has not configured the Discord app yet. Ask your administrator
                to enable it before connecting clients.
              </p>
            </SidebarCard>
          )}

          {status?.signedIn && status.configured && (
            <>
              <div className="flex items-center justify-between gap-2">
                <SidebarLabel>Connected clients</SidebarLabel>
                <span className="text-[10px] font-bold text-white/35">
                  {connections.length}
                </span>
              </div>

              {connections.length > 0 ? (
                <div className="mt-2 flex flex-col gap-2">
                  {connections.map((connection) => {
                    const name = connectionLabel(connection)
                    const initial = name.trim()[0]?.toUpperCase() ?? 'D'
                    const connectedLabel = formatRelativeTime(
                      connection.createdAt ?? connection.updatedAt,
                    )
                    return (
                      <SidebarCard key={connection.id} className="flex flex-col gap-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 items-start gap-2.5">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#5865F2]/25 bg-[#5865F2]/10 text-xs font-black text-[#8b95ff]">
                              {initial}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold text-white">{name}</p>
                              <p className="mt-0.5 truncate font-mono text-[10px] text-white/40">
                                {connection.source === 'legacy'
                                  ? 'Legacy account link'
                                  : `ID ${connection.id}`}
                              </p>
                            </div>
                          </div>
                          {connection.source === 'legacy' && (
                            <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[9px] font-bold tracking-wide text-white/45 uppercase">
                              Legacy
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-medium text-white/50">
                          {connection.activeWorkspaceName && (
                            <span>
                              Workspace:{' '}
                              <span className="font-semibold text-white/75">
                                {connection.activeWorkspaceName}
                              </span>
                            </span>
                          )}
                          {connectedLabel && <span>Connected {connectedLabel}</span>}
                        </div>

                        <button
                          type="button"
                          onClick={() => void disconnect(connection)}
                          disabled={busyId !== null}
                          className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs font-extrabold text-red-400 transition-colors hover:bg-red-500/15 disabled:opacity-50"
                        >
                          {busyId === connection.id ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <Unlink size={13} />
                          )}
                          {busyId === connection.id ? 'Disconnecting…' : 'Disconnect client'}
                        </button>
                      </SidebarCard>
                    )
                  })}
                </div>
              ) : (
                <SidebarCard className="mt-2 flex flex-col items-center gap-2 py-6 text-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#5865F2]/25 bg-[#5865F2]/10 text-[#8b95ff]">
                    <MessageCircle size={24} />
                  </span>
                  <div>
                    <p className="text-sm font-black tracking-tight text-white">
                      No Discord clients connected
                    </p>
                    <p className="mx-auto mt-1 max-w-[260px] text-[11px] leading-relaxed font-medium text-white/45">
                      Add the Kylrix app to Discord, then run{' '}
                      <code className="font-mono text-white/70">/pair</code> to link a client.
                    </p>
                  </div>
                </SidebarCard>
              )}

              <SidebarCard className="mt-3 flex flex-col gap-3">
                <div>
                  <p className="text-sm font-bold text-white">
                    {connected ? 'Add another Discord client' : 'Connect Discord'}
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed font-medium text-white/50">
                    Install the Kylrix app in Discord, then run{' '}
                    <code className="font-mono text-white/75">/pair</code> and finish on the
                    pairing screen.
                  </p>
                </div>

                {installUrlFor(status.applicationId) ? (
                  <a
                    href={installUrlFor(status.applicationId)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#5865F2] px-3 py-2.5 text-xs font-extrabold text-white transition-colors hover:bg-[#4752C4]"
                  >
                    Add to Discord
                    <ExternalLink size={13} />
                  </a>
                ) : (
                  <p className="text-[11px] leading-relaxed font-medium text-white/40">
                    The Discord application ID is not configured on this deployment yet.
                  </p>
                )}

                <Link
                  to="/pair"
                  onClick={() => api.close()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-xs font-bold text-white transition-colors hover:bg-white/[0.08]"
                >
                  Open pairing screen
                </Link>
              </SidebarCard>

              <section className="mt-4">
                <SidebarLabel>Available commands</SidebarLabel>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {DISCORD_COMMANDS.map(({ cmd, desc }) => (
                    <button
                      key={cmd}
                      type="button"
                      onClick={() => void copy(cmd)}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.02] px-3 py-2.5 text-left transition-colors hover:bg-white/[0.05]"
                    >
                      <span className="min-w-0">
                        <span className="block font-mono text-[11px] font-bold text-white/85">
                          {cmd}
                        </span>
                        <span className="block truncate text-[10px] font-medium text-white/40">
                          {desc}
                        </span>
                      </span>
                      {copied === cmd ? (
                        <Check size={12} className="shrink-0 text-emerald-400" />
                      ) : (
                        <Copy size={12} className="shrink-0 text-white/35" />
                      )}
                    </button>
                  ))}
                </div>
              </section>

              <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-white/[0.08] bg-white/[0.02] p-3">
                <ShieldCheck size={15} className="mt-0.5 shrink-0 text-emerald-400" />
                <p className="text-[10px] leading-relaxed font-medium text-white/40">
                  Discord interactions are verified and scoped to your account. Manage or
                  disconnect any linked client here at any time.
                </p>
              </div>
            </>
          )}
        </div>
      )}
    </SidebarFrame>
  )
}
