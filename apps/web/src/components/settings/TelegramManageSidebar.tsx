import { useEffect, useRef, useState } from 'react'
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  RefreshCw,
  Send,
  Unlink,
} from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SIDEBAR_TEXTAREA,
  SidebarCard,
  SidebarFrame,
  SidebarLabel,
} from '../sidebar/SidebarChrome'
import type { TelegramStatus } from '../../server/telegram'
import {
  disconnectTelegram,
  getTelegramNotificationPreferences,
  getTelegramStatus,
  initializeTelegramConnection,
  syncTelegramBotCommands,
  updateTelegramNotificationPreferences,
} from '../../server/telegram'
import {
  TELEGRAM_ACTION_LABELS,
  TELEGRAM_OBJECT_LABELS,
  defaultTelegramNotificationPreferences,
  parseTelegramNotificationPreferences,
} from '../../lib/telegram-preferences'
import {
  telegramPreferencesCacheKey,
  telegramStatusCacheKey,
} from '../../lib/local-first/connection-cache'
import { readCacheSync, writeCache } from '../../lib/offline/store'
import type {
  TelegramNotificationAction,
  TelegramNotificationObject,
  TelegramNotificationPreferences,
} from '../../lib/telegram-preferences'

const PAIR_TTL_MS = 3 * 60 * 1000
const ACCENT = '#0088cc'

function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(remainingMs / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

export function TelegramManageSidebar({
  open,
  onClose,
  onStatusChange,
}: {
  open: boolean
  onClose: () => void
  onStatusChange?: (status: TelegramStatus) => void
}) {
  useSidebarPanel(open, {
    key: 'telegram-manage',
    width: 460,
    presentation: 'bottom',
    mobileHeight: 60,
    onClose,
    render: (api) => (
      <TelegramManageContent api={api} onStatusChange={onStatusChange} />
    ),
  })
  return null
}

function TelegramManageContent({
  api,
  onStatusChange,
}: {
  api: SidebarLayerApi
  onStatusChange?: (status: TelegramStatus) => void
}) {
  const initialStatus =
    readCacheSync<TelegramStatus>(telegramStatusCacheKey())?.items[0] ?? null
  const initialCachedPreferences =
    readCacheSync<TelegramNotificationPreferences>(telegramPreferencesCacheKey())?.items[0] ?? null
  const initialPreferences = initialCachedPreferences
    ? parseTelegramNotificationPreferences(initialCachedPreferences)
    : defaultTelegramNotificationPreferences()

  const [status, setStatus] = useState<TelegramStatus | null>(initialStatus)
  const statusRef = useRef<TelegramStatus | null>(initialStatus)
  const onStatusChangeRef = useRef(onStatusChange)
  onStatusChangeRef.current = onStatusChange

  const [loading, setLoading] = useState(!initialStatus)
  const [actionBusy, setActionBusy] = useState<string | null>(null)
  const [pairCode, setPairCode] = useState<string | null>(initialStatus?.pairCode ?? null)
  const [deepLink, setDeepLink] = useState<string | null>(initialStatus?.deepLink ?? null)
  const [createdAt, setCreatedAt] = useState<string | null>(initialStatus?.createdAt ?? null)
  const [timeLeft, setTimeLeft] = useState('03:00')
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [preferences, setPreferences] = useState<TelegramNotificationPreferences>(
    initialPreferences,
  )
  const preferencesRef = useRef(preferences)
  const [prefsLoading, setPrefsLoading] = useState(false)
  const [prefsSaving, setPrefsSaving] = useState(false)
  const [prefsSaved, setPrefsSaved] = useState(false)
  const [watchedIdsInput, setWatchedIdsInput] = useState(
    initialPreferences.watchedResourceIds.join(', '),
  )

  const applyStatus = (next: TelegramStatus) => {
    statusRef.current = next
    setStatus(next)
    onStatusChangeRef.current?.(next)
    void writeCache(telegramStatusCacheKey(), [next]).catch(() => undefined)
  }

  const patchStatus = (patch: Partial<TelegramStatus>) => {
    const current = statusRef.current
    if (!current) return
    applyStatus({ ...current, ...patch })
  }

  const loadPreferences = async () => {
    setPrefsLoading(!initialCachedPreferences)
    try {
      const result = await getTelegramNotificationPreferences()
      if (result.ok) {
        preferencesRef.current = result.preferences
        setPreferences(result.preferences)
        setWatchedIdsInput(result.preferences.watchedResourceIds.join(', '))
        void writeCache(telegramPreferencesCacheKey(), [result.preferences]).catch(
          () => undefined,
        )
      }
    } catch {
      // Preferences are optional; keep defaults on failure.
    } finally {
      setPrefsLoading(false)
    }
  }

  const persistPreferences = async (next: TelegramNotificationPreferences) => {
    setPrefsSaving(true)
    setPrefsSaved(false)
    try {
      const result = await updateTelegramNotificationPreferences({
        data: { preferences: next },
      })
      if (result.ok) {
        preferencesRef.current = result.preferences
        setPreferences(result.preferences)
        void writeCache(telegramPreferencesCacheKey(), [result.preferences]).catch(
          () => undefined,
        )
        setPrefsSaved(true)
        window.setTimeout(() => setPrefsSaved(false), 1800)
      } else {
        setError(result.error)
      }
    } catch {
      setError('Could not save notification rules. Try again.')
    } finally {
      setPrefsSaving(false)
    }
  }

  const changePreferences = (
    updater: (current: TelegramNotificationPreferences) => TelegramNotificationPreferences,
  ) => {
    const next = updater(preferencesRef.current)
    preferencesRef.current = next
    setPreferences(next)
    void writeCache(telegramPreferencesCacheKey(), [next]).catch(() => undefined)
    void persistPreferences(next)
  }

  const initialize = async (force = false) => {
    setActionBusy('initialize')
    setError(null)
    try {
      const result = await initializeTelegramConnection({ data: { force } })
      if (!result.ok) {
        setError(result.error)
        return
      }
      if (result.isVerified) {
        setPairCode(null)
        setDeepLink(null)
        setCreatedAt(null)
        patchStatus({
          isVerified: true,
          tgUsername: result.tgUsername,
          pairCode: null,
          deepLink: null,
          createdAt: result.createdAt,
        })
        void syncTelegramBotCommands().catch(() => undefined)
        return
      }
      const stampedAt = result.createdAt ?? new Date().toISOString()
      setPairCode(result.pairCode)
      setDeepLink(result.deepLink)
      setCreatedAt(stampedAt)
      patchStatus({
        isVerified: false,
        tgUsername: null,
        pairCode: result.pairCode,
        deepLink: result.deepLink,
        createdAt: stampedAt,
      })
    } catch {
      setError('Could not start Telegram pairing. Try again.')
    } finally {
      setActionBusy(null)
    }
  }

  const checkStatus = async (showNotReadyError = true) => {
    setActionBusy('check')
    setError(null)
    try {
      const next = await getTelegramStatus()
      applyStatus(next)
      if (next.isVerified) {
        setPairCode(null)
        setDeepLink(null)
        setCreatedAt(null)
        void syncTelegramBotCommands().catch(() => undefined)
      } else if (showNotReadyError) {
        setError('Not connected yet. Open the bot and press Start with the code above.')
      }
    } catch {
      if (showNotReadyError) setError('Could not check Telegram status. Try again.')
    } finally {
      setActionBusy(null)
    }
  }

  const disconnect = async () => {
    setActionBusy('disconnect')
    setError(null)
    try {
      const result = await disconnectTelegram()
      if (!result.ok) {
        setError(result.error)
        return
      }
      setPairCode(null)
      setDeepLink(null)
      setCreatedAt(null)
      const next = await getTelegramStatus()
      applyStatus(next)
    } catch {
      setError('Could not disconnect Telegram. Try again.')
    } finally {
      setActionBusy(null)
    }
  }

  useEffect(() => {
    let cancelled = false
    const hasCachedStatus = statusRef.current !== null
    if (!hasCachedStatus) setLoading(true)
    setError(null)
    const boot = async () => {
      try {
        const next = await getTelegramStatus()
        if (cancelled) return
        applyStatus(next)
        if (!next.signedIn) return
        void loadPreferences()
        if (!next.configured) return
        if (next.isVerified) {
          void syncTelegramBotCommands().catch(() => undefined)
          return
        }
        await initialize(false)
      } catch {
        if (!cancelled) setError('Could not load Telegram status. Try again.')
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

  useEffect(() => {
    if (!createdAt || !pairCode || status?.isVerified) {
      setTimeLeft('03:00')
      return
    }
    const tick = () => {
      const issued = new Date(createdAt).getTime()
      if (!Number.isFinite(issued)) {
        setTimeLeft('03:00')
        return
      }
      const remaining = PAIR_TTL_MS - (Date.now() - issued)
      setTimeLeft(remaining <= 0 ? 'Expired' : formatCountdown(remaining))
    }
    tick()
    const timer = window.setInterval(tick, 1000)
    return () => window.clearInterval(timer)
  }, [createdAt, pairCode, status?.isVerified])

  useEffect(() => {
    if (!pairCode || !status?.signedIn || status?.isVerified) return
    let cancelled = false
    let inFlight = false
    const poll = async () => {
      if (inFlight || cancelled) return
      inFlight = true
      try {
        const next = await getTelegramStatus()
        if (cancelled) return
        if (next.isVerified) {
          applyStatus(next)
          setPairCode(null)
          setDeepLink(null)
          setCreatedAt(null)
          void syncTelegramBotCommands().catch(() => undefined)
        }
      } catch {
        // Polling is best-effort; manual check stays available.
      } finally {
        inFlight = false
      }
    }
    const timer = window.setInterval(() => void poll(), 6000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pairCode, status?.signedIn, status?.isVerified])

  const copyPairCode = async () => {
    if (!pairCode) return
    try {
      await navigator.clipboard.writeText(pairCode)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // Clipboard may be unavailable.
    }
  }

  const updateWatchedIds = () => {
    const watchedResourceIds = watchedIdsInput
      .split(/[\n,]+/)
      .map((id) => id.trim())
      .filter(Boolean)
    changePreferences((current) => ({ ...current, watchedResourceIds }))
  }

  const renderNotificationRules = () => (
    <section className="mt-4 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <SidebarLabel>Notification rules</SidebarLabel>
          <p className="mt-1 text-[11px] leading-relaxed font-medium text-white/50">
            Choose which alerts reach Telegram and for which items.
          </p>
        </div>
        <span className="shrink-0 pt-0.5 text-[10px] font-bold tracking-wider uppercase">
          {prefsSaving ? (
            <span className="text-white/40">Saving…</span>
          ) : prefsSaved ? (
            <span className="text-emerald-400">Saved</span>
          ) : null}
        </span>
      </div>

      <label className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-3">
        <span className="text-xs font-bold text-white">Telegram alerts enabled</span>
        <input
          type="checkbox"
          checked={preferences.enabled}
          onChange={() =>
            changePreferences((current) => ({ ...current, enabled: !current.enabled }))
          }
          className="h-4 w-4 cursor-pointer accent-[#0088cc]"
        />
      </label>

      <div>
        <SidebarLabel>Actions</SidebarLabel>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {(Object.keys(TELEGRAM_ACTION_LABELS) as TelegramNotificationAction[]).map((action) => (
            <label
              key={action}
              className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.02] px-3 py-2.5"
            >
              <span className="text-[11px] font-semibold text-white/80">
                {TELEGRAM_ACTION_LABELS[action]}
              </span>
              <input
                type="checkbox"
                checked={preferences.actions[action]}
                disabled={!preferences.enabled || prefsLoading}
                onChange={() =>
                  changePreferences((current) => ({
                    ...current,
                    actions: { ...current.actions, [action]: !current.actions[action] },
                  }))
                }
                className="h-3.5 w-3.5 cursor-pointer accent-[#0088cc] disabled:opacity-40"
              />
            </label>
          ))}
        </div>
      </div>

      <div>
        <SidebarLabel>Object types</SidebarLabel>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {(Object.keys(TELEGRAM_OBJECT_LABELS) as TelegramNotificationObject[]).map((object) => (
            <label
              key={object}
              className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.02] px-3 py-2.5"
            >
              <span className="text-[11px] font-semibold text-white/80">
                {TELEGRAM_OBJECT_LABELS[object]}
              </span>
              <input
                type="checkbox"
                checked={preferences.objects[object]}
                disabled={!preferences.enabled || prefsLoading}
                onChange={() =>
                  changePreferences((current) => ({
                    ...current,
                    objects: { ...current.objects, [object]: !current.objects[object] },
                  }))
                }
                className="h-3.5 w-3.5 cursor-pointer accent-[#0088cc] disabled:opacity-40"
              />
            </label>
          ))}
        </div>
      </div>

      <div>
        <SidebarLabel>Specific items only (optional)</SidebarLabel>
        <textarea
          value={watchedIdsInput}
          onChange={(event) => setWatchedIdsInput(event.target.value)}
          onBlur={updateWatchedIds}
          disabled={!preferences.enabled || prefsLoading}
          placeholder="Paste item IDs separated by commas or new lines. Leave blank to allow all items from the types above."
          className={`${SIDEBAR_TEXTAREA} mt-2 min-h-[76px] font-mono text-xs`}
        />
        <p className="mt-1.5 text-[10px] leading-relaxed font-medium text-white/35">
          Example: only notify me for one project, one idea, or one task by pasting its ID here.
        </p>
      </div>
    </section>
  )

  const isVerified = Boolean(status?.isVerified)
  const subtitle = !status
    ? 'Loading…'
    : isVerified
      ? status.tgUsername
        ? `Connected as @${status.tgUsername}`
        : 'Connected'
      : 'Manage connection & alerts'

  return (
    <SidebarFrame
      icon={<Send size={15} />}
      accent={ACCENT}
      title="Telegram"
      subtitle={subtitle}
      onClose={() => api.close()}
      bodyClassName="p-4"
      footer={
        isVerified ? (
          <button
            type="button"
            onClick={() => void disconnect()}
            disabled={actionBusy !== null}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2.5 text-xs font-extrabold text-red-400 transition-colors hover:bg-red-500/15 disabled:opacity-50"
          >
            {actionBusy === 'disconnect' ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Unlink size={14} />
            )}
            {actionBusy === 'disconnect' ? 'Disconnecting…' : 'Disconnect Telegram'}
          </button>
        ) : undefined
      }
    >
      {!status && loading ? (
        <div className="flex flex-col items-center justify-center gap-3 py-12">
          <Loader2 size={22} className="animate-spin text-[#0088cc]" />
          <span className="text-xs font-semibold text-white/50">Loading Telegram…</span>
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
                Sign in to connect and manage Telegram.
              </p>
            </SidebarCard>
          )}

          {status?.signedIn && !status.configured && (
            <SidebarCard>
              <p className="text-sm font-bold text-white">Telegram is not enabled here</p>
              <p className="mt-1.5 text-xs leading-relaxed font-medium text-white/50">
                This deployment has not configured the Telegram bot yet. Ask your administrator
                to enable it before pairing.
              </p>
            </SidebarCard>
          )}

          {status?.signedIn && status.configured && isVerified && (
            <div className="flex flex-col">
              <SidebarCard className="flex flex-col items-center gap-3 py-6 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
                  <CheckCircle2 size={24} />
                </span>
                <div>
                  <p className="text-lg font-black tracking-tight text-white">Connected</p>
                  <p className="mt-1 text-xs font-semibold text-white/55">
                    Linked to Telegram
                    {status.tgUsername ? (
                      <>
                        {' '}
                        as <span className="font-bold text-[#38bdf8]">@{status.tgUsername}</span>.
                      </>
                    ) : (
                      '.'
                    )}
                  </p>
                </div>
              </SidebarCard>

              <SidebarCard className="mt-3">
                <p className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <span>⚡</span>
                  Two-way bot commands active
                </p>
                <p className="mt-1.5 text-[11px] leading-relaxed font-medium text-white/50">
                  Type <code className="font-mono font-bold text-[#38bdf8]">/</code> or tap the
                  menu button in Telegram to manage your workspace:{' '}
                  <code className="font-mono text-white/80">/ideas</code>,{' '}
                  <code className="font-mono text-white/80">/goals</code>,{' '}
                  <code className="font-mono text-white/80">/workspaces</code>,{' '}
                  <code className="font-mono text-white/80">/agent</code>, and{' '}
                  <code className="font-mono text-white/80">/search</code>.
                </p>
              </SidebarCard>

              {renderNotificationRules()}
            </div>
          )}

          {status?.signedIn && status.configured && !isVerified && (
            <div className="flex flex-col">
              {pairCode && deepLink ? (
                <>
                  <p className="mb-3 text-xs leading-relaxed font-medium text-white/50">
                    Open the Telegram bot and send the pairing command to finish connecting.
                  </p>
                  <SidebarCard className="flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-bold text-white">1. Open bot</span>
                      <a
                        href={deepLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1.5 rounded-lg bg-[#0088cc] px-3 py-1.5 text-xs font-extrabold text-white transition-colors hover:bg-[#0077b5]"
                      >
                        <span>Start bot</span>
                        <ExternalLink size={12} />
                      </a>
                    </div>
                    <div className="h-px bg-white/[0.08]" />
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-bold text-white">2. Verify code</span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-base font-bold tracking-wider text-[#38bdf8]">
                          {pairCode}
                        </span>
                        <button
                          type="button"
                          onClick={() => void copyPairCode()}
                          aria-label="Copy pairing code"
                          className="flex cursor-pointer items-center gap-1 rounded-lg border border-white/10 px-2 py-1 text-[10px] font-bold text-white/60 transition-colors hover:text-white"
                        >
                          {copied ? (
                            <span className="text-emerald-400">Copied</span>
                          ) : (
                            <Copy size={12} />
                          )}
                        </button>
                      </div>
                    </div>
                    <div className="h-px bg-white/[0.08]" />
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-white/45">Code expires in</span>
                      <span
                        className={`font-mono font-bold ${
                          timeLeft === 'Expired' ? 'text-red-400' : 'text-white/60'
                        }`}
                      >
                        {timeLeft}
                      </span>
                    </div>
                  </SidebarCard>

                  <div className="mt-3 flex items-center justify-center gap-2 py-0.5">
                    <Loader2 size={12} className="animate-spin text-white/35" />
                    <span className="text-[11px] font-semibold text-white/40">
                      Awaiting connection sync…
                    </span>
                  </div>

                  <div className="mt-3 flex gap-2.5">
                    <button
                      type="button"
                      onClick={() => void checkStatus(true)}
                      disabled={actionBusy !== null}
                      className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-xs font-extrabold text-white transition-colors hover:bg-white/[0.08] disabled:opacity-50"
                    >
                      {actionBusy === 'check' && (
                        <Loader2 size={13} className="animate-spin" />
                      )}
                      {actionBusy === 'check' ? 'Checking…' : 'Check status'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void initialize(true)}
                      disabled={actionBusy !== null}
                      className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-xs font-bold text-white/65 transition-colors hover:bg-white/[0.07] hover:text-white disabled:opacity-50"
                    >
                      <RefreshCw size={13} />
                      New code
                    </button>
                  </div>
                </>
              ) : loading || actionBusy === 'initialize' ? (
                <div className="flex flex-col items-center justify-center gap-3 py-12">
                  <Loader2 size={22} className="animate-spin text-[#0088cc]" />
                  <span className="text-xs font-semibold text-white/50">
                    Preparing your pairing link…
                  </span>
                </div>
              ) : (
                <SidebarCard className="flex flex-col gap-3">
                  <div>
                    <p className="text-sm font-bold text-white">Connect Telegram</p>
                    <p className="mt-1 text-xs leading-relaxed font-medium text-white/50">
                      Pair once, then capture ideas, track goals, and search your workspace from
                      Telegram.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void initialize(false)}
                    className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0088cc] px-3 py-2.5 text-xs font-extrabold text-white transition-colors hover:bg-[#0077b5]"
                  >
                    <Send size={13} />
                    Generate pairing link
                  </button>
                </SidebarCard>
              )}

              {renderNotificationRules()}
            </div>
          )}
        </div>
      )}
    </SidebarFrame>
  )
}
