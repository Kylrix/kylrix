import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import {
  Check,
  Copy,
  ExternalLink,
  Globe,
  Link2,
  Loader2,
  Mail,
  MessageSquare,
  QrCode,
  Rss,
  Share2,
  ShieldOff,
} from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { SidebarFrame } from '../sidebar/SidebarChrome'
import {
  getObjectFeedPublication,
  publishObject,
  unpublishObject,
} from '../../server/feed'

export type SharePanelOptions = {
  resourceType: string
  resourceId: string
  title: string
  isPublic: boolean
  accentColor?: string
  description?: string
  getShareUrl?: () => Promise<string | null> | string | null
  enableShare: () => Promise<string | null>
  disableShare: () => Promise<void>
  onStateChange?: (isPublic: boolean) => void
}

type Phase = 'loading' | 'publishing' | 'ready' | 'error' | 'stopped'

function feedSourceKind(raw: string): string | null {
  const value = raw.trim().toLowerCase()
  if (value === 'idea' || value === 'note' || value === 'notes') return 'idea'
  if (value === 'goal' || value === 'goals') return 'goal'
  if (value === 'event') return 'event'
  if (value === 'form') return 'form'
  if (value === 'flow') return 'flow'
  if (value === 'agent' || value === 'agent session' || value === 'agent_session' || value === 'agentic_session') {
    return value === 'agent' ? 'agent' : 'agent_session'
  }
  return null
}

const LINK_TIMEOUT_MS = 20_000

async function withTimeout<T>(promise: Promise<T>, message: string): Promise<T> {
  let timer: number | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error(message)), LINK_TIMEOUT_MS)
      }),
    ])
  } finally {
    if (timer !== undefined) window.clearTimeout(timer)
  }
}

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = value
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    try {
      return document.execCommand('copy')
    } catch {
      return false
    } finally {
      document.body.removeChild(area)
    }
  }
}

function WhatsAppIcon({ size = 19 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  )
}

function TelegramIcon({ size = 19 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor">
      <path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.894 8.221l-1.97 9.28c-.145.658-.537.818-1.084.508l-3-2.21-1.446 1.394c-.16.16-.295.295-.605.295l.213-3.053 5.56-5.023c.242-.213-.054-.333-.373-.121l-6.871 4.326-2.962-.924c-.643-.204-.657-.643.136-.953l11.57-4.461c.537-.194 1.006.131.832.942z" />
    </svg>
  )
}

function XIcon({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  )
}

export function ShareSidebar({
  api,
  options,
}: {
  api: SidebarLayerApi
  options: SharePanelOptions
}) {
  const accent = options.accentColor ?? '#6366F1'
  const [phase, setPhase] = useState<Phase>(options.isPublic ? 'loading' : 'publishing')
  const [live, setLive] = useState(options.isPublic)
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [showQr, setShowQr] = useState(false)
  const [qrData, setQrData] = useState<string | null>(null)
  const [confirmStop, setConfirmStop] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [resharing, setResharing] = useState(false)
  const feedKind = feedSourceKind(options.resourceType)
  const [feedPublished, setFeedPublished] = useState(false)
  const [feedLoading, setFeedLoading] = useState(Boolean(feedKind))
  const [feedBusy, setFeedBusy] = useState(false)
  const [feedError, setFeedError] = useState<string | null>(null)
  const [confirmFeedAction, setConfirmFeedAction] = useState<'publish' | 'unpublish' | null>(null)

  const resolvePublicUrl = async (): Promise<string> => {
    if (options.getShareUrl) {
      const existing = await withTimeout(
        Promise.resolve(options.getShareUrl()),
        'Timed out loading this share link. Try again.',
      )
      if (existing) return existing
    }
    const next = await withTimeout(
      Promise.resolve(options.enableShare()),
      'Timed out creating this share link. Try again.',
    )
    if (!next) throw new Error('Could not create a share link. Try again.')
    return next
  }

  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(() => {
      if (cancelled) return
      const run = async () => {
        setError(null)
        try {
          if (options.isPublic) {
            setPhase('loading')
            const next = await resolvePublicUrl()
            if (cancelled) return
            setUrl(next)
            setLive(true)
            setPhase('ready')
          } else {
            setPhase('publishing')
            const next = await withTimeout(
              Promise.resolve(options.enableShare()),
              'Timed out creating this share link. Try again.',
            )
            if (cancelled) return
            if (!next) {
              setPhase('error')
              setError('Could not create a share link. Try again.')
              return
            }
            setUrl(next)
            setLive(true)
            setPhase('ready')
            options.onStateChange?.(true)
          }
        } catch (err) {
          if (cancelled) return
          setPhase('error')
          setError(
            err instanceof Error && err.message
              ? err.message
              : 'Could not prepare this share link. Try again.',
          )
        }
      }
      void run()
    }, 0)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
    // The panel is mounted per share request and owns its own lifecycle.
  }, [])

  const retry = async () => {
    setPhase(options.isPublic || live ? 'loading' : 'publishing')
    setError(null)
    try {
      const next = await resolvePublicUrl()
      setUrl(next)
      setLive(true)
      setPhase('ready')
    } catch (err) {
      setPhase('error')
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Could not prepare this share link. Try again.',
      )
    }
  }

  const shareAgain = async () => {
    setResharing(true)
    setError(null)
    try {
      const next = await withTimeout(
        Promise.resolve(options.enableShare()),
        'Timed out creating this share link. Try again.',
      )
      if (!next) throw new Error('Could not create a share link. Try again.')
      setUrl(next)
      setLive(true)
      setPhase('ready')
      setConfirmStop(false)
      options.onStateChange?.(true)
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Could not create a share link. Try again.',
      )
    } finally {
      setResharing(false)
    }
  }

  useEffect(() => {
    if (!feedKind || !options.resourceId) {
      setFeedLoading(false)
      return
    }
    let cancelled = false
    setFeedLoading(true)
    setFeedError(null)
    void getObjectFeedPublication({
      data: { sourceKind: feedKind, sourceId: options.resourceId },
    })
      .then((result) => {
        if (cancelled) return
        setFeedPublished(Boolean(result.published))
      })
      .catch(() => {
        if (cancelled) return
        setFeedError('Could not load Feed status. Try again.')
      })
      .finally(() => {
        if (!cancelled) setFeedLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [feedKind, options.resourceId])

  const updateFeedPublication = async (nextPublished: boolean) => {
    if (!feedKind) return
    setFeedBusy(true)
    setFeedError(null)
    try {
      await withTimeout(
        Promise.resolve(
          nextPublished
            ? publishObject({ data: { sourceKind: feedKind, sourceId: options.resourceId } })
            : unpublishObject({ data: { sourceKind: feedKind, sourceId: options.resourceId } }),
        ),
        nextPublished
          ? 'Timed out publishing to Feed. Try again.'
          : 'Timed out unpublishing from Feed. Try again.',
      )
      setFeedPublished(nextPublished)
      setConfirmFeedAction(null)
    } catch (err) {
      setFeedError(
        err instanceof Error && err.message
          ? err.message
          : nextPublished
            ? 'Could not publish to Feed. Try again.'
            : 'Could not unpublish from Feed. Try again.',
      )
    } finally {
      setFeedBusy(false)
    }
  }

  const stopSharing = async () => {
    setStopping(true)
    setError(null)
    try {
      await withTimeout(
        Promise.resolve(options.disableShare()),
        'Timed out stopping sharing. Try again.',
      )
      setLive(false)
      setUrl(null)
      setQrData(null)
      setShowQr(false)
      setConfirmStop(false)
      setCopied(false)
      setPhase('stopped')
      options.onStateChange?.(false)
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Could not stop sharing. Try again.',
      )
    } finally {
      setStopping(false)
    }
  }

  const copyLink = async () => {
    const ok = await copyText(url ?? '')
    if (!ok) return
    setCopied(true)
    api.close()
  }

  const toggleQr = async () => {
    if (showQr) {
      setShowQr(false)
      return
    }
    setShowQr(true)
    if (qrData) return
    try {
      const mod = await import('qrcode')
      const QRCode = (mod as unknown as { default?: typeof mod }).default ?? mod
      setQrData(await QRCode.toDataURL(url ?? '', { width: 320, margin: 1 }))
    } catch {
      setQrData(null)
    }
  }

  const shareText = `${options.title} · Kylrix`
  const currentUrl = url ?? ''
  const encoded = currentUrl ? encodeURIComponent(currentUrl) : ''
  const encodedText = encodeURIComponent(shareText)
  const shareNative = async () => {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: options.title, text: shareText, url: currentUrl })
        return
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return
      }
    }
    await copyLink()
  }

  const busy = phase === 'loading' || phase === 'publishing'
  const canStop = live && phase === 'ready'
  const statusLine =
    phase === 'publishing'
      ? 'Creating a public link…'
      : phase === 'loading'
        ? 'Loading public link…'
        : live
          ? 'Anyone with the link can view this'
          : phase === 'stopped'
            ? 'Sharing is turned off'
            : 'Share link unavailable'

  return (
    <SidebarFrame
      icon={<Share2 size={15} />}
      accent={accent}
      title="Share"
      subtitle={options.title}
      onClose={() => api.close()}
      bodyClassName="p-4"
      footer={
        canStop ? (
          confirmStop ? (
            <div className="rounded-2xl border border-red-500/25 bg-red-500/[0.06] p-3">
              <p className="text-xs font-bold text-white">Stop sharing this link?</p>
              <p className="mt-1 text-[11px] leading-4 font-medium text-white">
                Anyone with the link will lose access right away. You can share it again later.
              </p>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmStop(false)}
                  disabled={stopping}
                  className="h-9 flex-1 cursor-pointer rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-xs font-bold text-white transition-colors hover:border-[var(--ob-border-strong)] disabled:opacity-50"
                >
                  Keep sharing
                </button>
                <button
                  type="button"
                  onClick={() => void stopSharing()}
                  disabled={stopping}
                  className="inline-flex h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/15 text-xs font-extrabold text-white transition-colors hover:bg-red-500/25 disabled:opacity-50"
                >
                  {stopping ? <Loader2 size={13} className="animate-spin" /> : <ShieldOff size={13} />}
                  {stopping ? 'Stopping…' : 'Stop sharing'}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmStop(true)}
              className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-red-500/25 bg-[var(--ob-surface)] text-xs font-bold text-white transition-colors hover:border-red-500/50"
            >
              <ShieldOff size={14} />
              Stop sharing
            </button>
          )
        ) : undefined
      }
    >
      <div className="flex flex-col gap-4">
        <section className="rounded-[24px] border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
          <div className="flex items-center gap-3">
            <span
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[15px] border"
              style={{
                backgroundColor: `color-mix(in srgb, ${accent} 16%, transparent)`,
                borderColor: `color-mix(in srgb, ${accent} 32%, transparent)`,
                color: accent,
              }}
            >
              <Globe size={19} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-2">
                <p className="m-0 min-w-0 flex-1 truncate text-sm font-black text-white [font-family:var(--font-display)]">
                  {options.title}
                </p>
                {live && phase === 'ready' && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-white">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    Live
                  </span>
                )}
              </div>
              <p className="m-0 mt-1 text-[11px] leading-4 font-medium text-white">
                {statusLine}
              </p>
            </div>
          </div>

          {busy && (
            <div className="mt-4 flex items-center gap-2.5 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3.5 py-3 text-xs font-semibold text-white">
              <Loader2 size={15} className="animate-spin" />
              {phase === 'publishing' ? 'Creating public link…' : 'Preparing public link…'}
            </div>
          )}

          {error && (
            <div className="mt-4 rounded-2xl border border-red-500/25 bg-red-500/[0.07] px-3.5 py-3">
              <p className="text-xs leading-5 font-medium text-white">{error}</p>
              <button
                type="button"
                onClick={() => void retry()}
                className="mt-2 cursor-pointer text-[11px] font-extrabold text-white underline underline-offset-2"
              >
                Try again
              </button>
            </div>
          )}

          {phase === 'stopped' && (
            <div className="mt-4 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-3.5">
              <p className="text-xs font-bold text-white">Sharing is off</p>
              <p className="mt-1 text-[11px] leading-4 font-medium text-white">
                The old link no longer works. Share again to create a fresh link.
              </p>
              <button
                type="button"
                onClick={() => void shareAgain()}
                disabled={resharing}
                className="mt-3 inline-flex h-9 items-center justify-center gap-2 rounded-xl px-4 text-xs font-extrabold text-[var(--ob-on-tone-fill)] transition-colors disabled:opacity-50"
                style={{ backgroundColor: accent }}
              >
                {resharing ? <Loader2 size={13} className="animate-spin" /> : <Share2 size={13} />}
                {resharing ? 'Sharing…' : 'Share again'}
              </button>
            </div>
          )}

          {url && live && phase === 'ready' && (
            <div className="mt-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-bold tracking-[0.16em] text-white uppercase">
                  Public link
                </span>
                <span className="text-[10px] font-semibold text-white">Anyone with the link</span>
              </div>
              <div className="flex items-center gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-1.5 pl-3">
                <Link2 size={14} className="shrink-0 text-white" />
                <input
                  type="text"
                  readOnly
                  value={url}
                  aria-label="Public link"
                  onFocus={(event) => event.currentTarget.select()}
                  className="min-w-0 flex-1 truncate border-none bg-transparent font-mono text-[11px] text-white outline-none select-all"
                />
                <button
                  type="button"
                  onClick={() => void copyLink()}
                  className="inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3.5 text-[11px] font-extrabold text-[var(--ob-on-tone-fill)] transition-all hover:brightness-110 active:scale-95"
                  style={{ backgroundColor: accent }}
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
          )}
        </section>

        {feedKind && (
          <section className="rounded-[24px] border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] border border-[var(--ob-border-strong)] bg-[var(--ob-surface)] text-white">
                <Rss size={17} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-2">
                  <p className="m-0 min-w-0 flex-1 truncate text-sm font-black text-white [font-family:var(--font-display)]">
                    Feed
                  </p>
                  {!feedLoading && (
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold text-white ${
                        feedPublished
                          ? 'border-emerald-500/25 bg-emerald-500/10'
                          : 'border-[var(--ob-border-strong)] bg-[var(--ob-surface)]'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          feedPublished ? 'bg-emerald-400' : 'bg-white/40'
                        }`}
                      />
                      {feedPublished ? 'Published' : 'Not published'}
                    </span>
                  )}
                </div>
                <p className="m-0 mt-1 text-[11px] leading-4 font-medium text-white">
                  Feed publication is a separate public listing. Sharing a link does not publish this to Feed.
                </p>
              </div>
            </div>

            {feedLoading && (
              <div className="mt-4 flex items-center gap-2.5 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3.5 py-3 text-xs font-semibold text-white">
                <Loader2 size={15} className="animate-spin" />
                Checking Feed status…
              </div>
            )}

            {feedError && (
              <div className="mt-4 rounded-2xl border border-red-500/25 bg-red-500/[0.07] px-3.5 py-3">
                <p className="text-xs leading-5 font-medium text-white">{feedError}</p>
              </div>
            )}

            {!feedLoading && !feedError && confirmFeedAction && (
              <div
                className={`mt-4 rounded-2xl border p-3 ${
                  confirmFeedAction === 'publish'
                    ? 'border-amber-500/30 bg-amber-500/[0.07]'
                    : 'border-red-500/25 bg-red-500/[0.06]'
                }`}
              >
                <p className="text-xs font-bold text-white">
                  {confirmFeedAction === 'publish'
                    ? 'Publish to the public Feed?'
                    : 'Remove from the public Feed?'}
                </p>
                <p className="mt-1 text-[11px] leading-4 font-medium text-white">
                  {confirmFeedAction === 'publish'
                    ? 'This will be listed on the public Kylrix Feed for anyone to see. It will not change your link sharing settings.'
                    : 'This will remove it from the public Kylrix Feed. Existing share links will keep working.'}
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmFeedAction(null)}
                    disabled={feedBusy}
                    className="h-9 flex-1 cursor-pointer rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-xs font-bold text-white transition-colors hover:border-[var(--ob-border-strong)] disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void updateFeedPublication(confirmFeedAction === 'publish')}
                    disabled={feedBusy}
                    className={`inline-flex h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border text-xs font-extrabold text-white transition-colors disabled:opacity-50 ${
                      confirmFeedAction === 'publish'
                        ? 'border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25'
                        : 'border-red-500/40 bg-red-500/15 hover:bg-red-500/25'
                    }`}
                  >
                    {feedBusy ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : confirmFeedAction === 'publish' ? (
                      <Rss size={13} />
                    ) : (
                      <ShieldOff size={13} />
                    )}
                    {feedBusy
                      ? confirmFeedAction === 'publish'
                        ? 'Publishing…'
                        : 'Removing…'
                      : confirmFeedAction === 'publish'
                        ? 'Publish'
                        : 'Unpublish'}
                  </button>
                </div>
              </div>
            )}

            {!feedLoading && !feedError && !confirmFeedAction && (
              <button
                type="button"
                onClick={() => setConfirmFeedAction(feedPublished ? 'unpublish' : 'publish')}
                className={`mt-4 inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border text-xs font-bold text-white transition-colors ${
                  feedPublished
                    ? 'border-red-500/25 bg-[var(--ob-surface)] hover:border-red-500/50'
                    : 'border-[var(--ob-border-strong)] bg-[var(--ob-surface)] hover:border-[var(--ob-border-strong)]'
                }`}
              >
                {feedPublished ? <ShieldOff size={14} /> : <Rss size={14} />}
                {feedPublished ? 'Unpublish from Feed' : 'Publish to Feed'}
              </button>
            )}
          </section>
        )}

        {url && live && phase === 'ready' && (
          <>
            <section>
              <p className="m-0 mb-2.5 font-mono text-[10px] font-bold tracking-[0.16em] text-white uppercase">
                Send it to
              </p>
              <div className="grid grid-cols-4 gap-x-2 gap-y-4">
                <ShareAction
                  label={copied ? 'Copied' : 'Copy link'}
                  icon={copied ? <Check size={19} /> : <Copy size={19} />}
                  tone={{ backgroundColor: accent, borderColor: accent, color: '#fff' }}
                  onClick={() => void copyLink()}
                />
                <ShareAction
                  label="X"
                  icon={<XIcon />}
                  tone={{ backgroundColor: '#111214', borderColor: 'rgba(255,255,255,0.2)', color: '#fff' }}
                  onClick={() =>
                    window.open(
                      `https://x.com/intent/tweet?text=${encodedText}&url=${encoded}`,
                      '_blank',
                      'noopener,noreferrer',
                    )
                  }
                />
                <ShareAction
                  label="WhatsApp"
                  icon={<WhatsAppIcon />}
                  tone={{ backgroundColor: '#25D366', borderColor: '#25D366', color: '#fff' }}
                  onClick={() =>
                    window.open(
                      `https://wa.me/?text=${encodeURIComponent(`${shareText} ${url}`)}`,
                      '_blank',
                      'noopener,noreferrer',
                    )
                  }
                />
                <ShareAction
                  label="Telegram"
                  icon={<TelegramIcon />}
                  tone={{ backgroundColor: '#229ED9', borderColor: '#229ED9', color: '#fff' }}
                  onClick={() =>
                    window.open(
                      `https://t.me/share/url?url=${encoded}&text=${encodedText}`,
                      '_blank',
                      'noopener,noreferrer',
                    )
                  }
                />
                <ShareAction
                  label="Email"
                  icon={<Mail size={19} />}
                  tone={{ backgroundColor: '#EA4335', borderColor: '#EA4335', color: '#fff' }}
                  onClick={() => {
                    window.location.href = `mailto:?subject=${encodedText}&body=${encodeURIComponent(`${shareText}\n${url}`)}`
                  }}
                />
                <ShareAction
                  label="SMS"
                  icon={<MessageSquare size={19} />}
                  tone={{ backgroundColor: '#22C55E', borderColor: '#22C55E', color: '#fff' }}
                  onClick={() => {
                    window.location.href = `sms:?body=${encodeURIComponent(`${shareText} ${url}`)}`
                  }}
                />
                <ShareAction
                  label="Device"
                  icon={<ExternalLink size={19} />}
                  tone={{
                    backgroundColor: 'var(--ob-surface)',
                    borderColor: 'var(--ob-border-strong)',
                    color: '#fff',
                  }}
                  onClick={() => void shareNative()}
                />
                <ShareAction
                  label={showQr ? 'Hide QR' : 'QR code'}
                  icon={<QrCode size={19} />}
                  tone={{
                    backgroundColor: showQr
                      ? 'color-mix(in srgb, #6366F1 22%, var(--ob-surface))'
                      : 'var(--ob-surface)',
                    borderColor: showQr ? '#6366F1' : 'var(--ob-border-strong)',
                    color: '#fff',
                  }}
                  active={showQr}
                  onClick={() => void toggleQr()}
                />
              </div>
            </section>

            {showQr && (
              <section className="flex flex-col items-center gap-2.5 rounded-[24px] border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
                {qrData ? (
                  <img
                    src={qrData}
                    alt="Share link QR code"
                    className="h-44 w-44 rounded-2xl p-2"
                    style={{ backgroundColor: '#ffffff' }}
                  />
                ) : (
                  <div className="flex h-44 w-44 items-center justify-center rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)]">
                    <Loader2 size={18} className="animate-spin text-white" />
                  </div>
                )}
                <p className="m-0 text-[11px] font-medium text-white">
                  Scan to open the link on another device
                </p>
              </section>
            )}

            <section className="rounded-[24px] border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-3.5">
              <p className="m-0 text-xs font-bold text-white">Who has access</p>
              <p className="m-0 mt-1 text-[11px] leading-5 font-medium text-white">
                {options.description ||
                  'Anyone with this link can open it. It is not listed anywhere publicly. You can stop sharing at any time from this panel.'}
              </p>
            </section>
          </>
        )}
      </div>
    </SidebarFrame>
  )
}

function ShareAction({
  label,
  icon,
  onClick,
  active = false,
  tone,
}: {
  label: string
  icon: ReactNode
  onClick: () => void
  active?: boolean
  tone: { backgroundColor: string; borderColor: string; color: string }
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group flex cursor-pointer flex-col items-center gap-2 rounded-2xl px-1 py-1.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ob-primary)] ${
        active ? 'bg-[var(--ob-canvas)]' : 'hover:bg-white/[0.04]'
      }`}
    >
      <span
        className="flex h-12 w-12 items-center justify-center rounded-full border shadow-sm transition-transform duration-150 group-hover:scale-105 group-active:scale-95"
        style={{
          backgroundColor: tone.backgroundColor,
          borderColor: tone.borderColor,
          color: tone.color,
        }}
      >
        {icon}
      </span>
      <span className="max-w-full truncate text-[10px] leading-none font-bold text-white">
        {label}
      </span>
    </button>
  )
}
