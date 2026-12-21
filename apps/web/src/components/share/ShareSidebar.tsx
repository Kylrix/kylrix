import { useEffect, useRef, useState } from 'react'
import {
  Check,
  Copy,
  ExternalLink,
  Globe,
  Link2,
  Loader2,
  Mail,
  QrCode,
  Share2,
  ShieldOff,
} from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { SidebarFrame } from '../sidebar/SidebarChrome'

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

function WhatsAppIcon({ size = 17 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  )
}

function TelegramIcon({ size = 17 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor">
      <path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.894 8.221l-1.97 9.28c-.145.658-.537.818-1.084.508l-3-2.21-1.446 1.394c-.16.16-.295.295-.605.295l.213-3.053 5.56-5.023c.242-.213-.054-.333-.373-.121l-6.871 4.326-2.962-.924c-.643-.204-.657-.643.136-.953l11.57-4.461c.537-.194 1.006.131.832.942z" />
    </svg>
  )
}

function XIcon({ size = 16 }: { size?: number }) {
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
  const started = useRef(false)

  const resolvePublicUrl = async (): Promise<string> => {
    if (options.getShareUrl) {
      const existing = await options.getShareUrl()
      if (existing) return existing
    }
    const next = await options.enableShare()
    if (!next) throw new Error('Could not create a share link. Try again.')
    return next
  }

  useEffect(() => {
    if (started.current) return
    started.current = true
    let cancelled = false
    const run = async () => {
      setError(null)
      try {
        if (options.isPublic) {
          setPhase('loading')
          const next = options.getShareUrl
            ? await options.getShareUrl()
            : await options.enableShare()
          if (cancelled) return
          if (!next) {
            setPhase('error')
            setError('This item is shared, but the link could not be loaded. Try again.')
            return
          }
          setUrl(next)
          setLive(true)
          setPhase('ready')
        } else {
          setPhase('publishing')
          const next = await options.enableShare()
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
    return () => {
      cancelled = true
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
    if (resharing) return
    setResharing(true)
    setError(null)
    try {
      const next = await options.enableShare()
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

  const stopSharing = async () => {
    if (stopping) return
    setStopping(true)
    setError(null)
    try {
      await options.disableShare()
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
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
    }
  }

  const toggleQr = async () => {
    if (!url) return
    if (showQr) {
      setShowQr(false)
      return
    }
    setShowQr(true)
    if (qrData) return
    try {
      const mod = await import('qrcode')
      const QRCode = (mod as unknown as { default?: typeof mod }).default ?? mod
      setQrData(await QRCode.toDataURL(url, { width: 320, margin: 1 }))
    } catch {
      setQrData(null)
    }
  }

  const shareText = `${options.title} · Kylrix`
  const encoded = url ? encodeURIComponent(url) : ''
  const encodedText = encodeURIComponent(shareText)
  const shareNative = async () => {
    if (!url) return
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: options.title, text: shareText, url })
        return
      } catch {
        return
      }
    }
    await copyLink()
  }

  const busy = phase === 'loading' || phase === 'publishing'
  const canStop = live && phase === 'ready'

  return (
    <SidebarFrame
      icon={<Share2 size={15} />}
      accent={accent}
      title="Share"
      subtitle={options.title}
      onClose={() => api.close()}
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
        <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
          <div className="flex items-center gap-2.5">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border"
              style={{
                backgroundColor: `color-mix(in srgb, ${accent} 12%, transparent)`,
                borderColor: `color-mix(in srgb, ${accent} 25%, transparent)`,
                color: accent,
              }}
            >
              <Globe size={16} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-white">{options.title}</p>
              <p className="mt-0.5 text-[11px] font-medium text-white">
                {phase === 'publishing'
                  ? 'Creating a public link…'
                  : phase === 'loading'
                    ? 'Loading share link…'
                    : live
                      ? 'Anyone with the link can view this'
                      : phase === 'stopped'
                        ? 'Sharing is turned off'
                        : 'Share link unavailable'}
              </p>
            </div>
            {live && phase === 'ready' && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-white">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Live
              </span>
            )}
          </div>

          {options.description && (
            <p className="mt-3 text-xs leading-5 font-medium text-white">{options.description}</p>
          )}

          {busy && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2.5 text-xs font-medium text-white">
              <Loader2 size={14} className="animate-spin" />
              {phase === 'publishing' ? 'Publishing this item…' : 'Preparing your link…'}
            </div>
          )}

          {error && (
            <div className="mt-3 rounded-xl border border-red-500/25 bg-red-500/[0.07] px-3 py-2.5">
              <p className="text-xs leading-5 font-medium text-white">{error}</p>
              <button
                type="button"
                onClick={() => void retry()}
                className="mt-2 cursor-pointer text-[11px] font-extrabold text-white underline underline-offset-2 hover:text-white"
              >
                Try again
              </button>
            </div>
          )}

          {phase === 'stopped' && (
            <div className="mt-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-3">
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
            <>
              <div className="mt-3 flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-1.5 pl-3">
                <Link2 size={13} className="shrink-0 text-white" />
                <input
                  type="text"
                  readOnly
                  value={url}
                  aria-label="Share link"
                  onFocus={(event) => event.currentTarget.select()}
                  className="min-w-0 flex-1 truncate border-none bg-transparent font-mono text-[11px] text-white outline-none"
                />
                <button
                  type="button"
                  onClick={() => void copyLink()}
                  className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-[11px] font-extrabold text-[var(--ob-on-tone-fill)] transition-colors"
                  style={{ backgroundColor: accent }}
                >
                  {copied ? <Check size={13} /> : <Copy size={13} />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </>
          )}
        </div>

        {url && live && phase === 'ready' && (
          <>
            <div>
              <p className="mb-2 font-mono text-[10px] font-bold tracking-widest text-white uppercase">
                Send it to
              </p>
              <div className="grid grid-cols-4 gap-2">
                <ShareAction
                  label="Copy link"
                  icon={copied ? <Check size={17} /> : <Copy size={17} />}
                  onClick={() => void copyLink()}
                />
                <ShareAction
                  label="Device"
                  icon={<ExternalLink size={17} />}
                  onClick={() => void shareNative()}
                />
                <ShareAction
                  label="WhatsApp"
                  icon={<WhatsAppIcon />}
                  onClick={() =>
                    window.open(
                      `https://api.whatsapp.com/send?text=${encodeURIComponent(`${shareText} ${url}`)}`,
                      '_blank',
                      'noopener,noreferrer',
                    )
                  }
                />
                <ShareAction
                  label="Telegram"
                  icon={<TelegramIcon />}
                  onClick={() =>
                    window.open(
                      `https://t.me/share/url?url=${encoded}&text=${encodedText}`,
                      '_blank',
                      'noopener,noreferrer',
                    )
                  }
                />
                <ShareAction
                  label="X"
                  icon={<XIcon />}
                  onClick={() =>
                    window.open(
                      `https://x.com/intent/tweet?text=${encodedText}&url=${encoded}`,
                      '_blank',
                      'noopener,noreferrer',
                    )
                  }
                />
                <ShareAction
                  label="Email"
                  icon={<Mail size={17} />}
                  onClick={() => {
                    window.location.href = `mailto:?subject=${encodedText}&body=${encodeURIComponent(`${shareText}\n${url}`)}`
                  }}
                />
                <ShareAction
                  label={showQr ? 'Hide QR' : 'QR code'}
                  icon={<QrCode size={17} />}
                  active={showQr}
                  onClick={() => void toggleQr()}
                />
              </div>
            </div>

            {showQr && (
              <div className="flex flex-col items-center gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
                {qrData ? (
                  <img
                    src={qrData}
                    alt="Share link QR code"
                    className="h-40 w-40 rounded-xl p-2" style={{ backgroundColor: '#ffffff' }}
                  />
                ) : (
                  <div className="flex h-40 w-40 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)]">
                    <Loader2 size={18} className="animate-spin text-white" />
                  </div>
                )}
                <p className="text-[11px] font-medium text-white">
                  Scan to open the link on another device
                </p>
              </div>
            )}

            <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-4">
              <p className="text-xs font-bold text-white">Who has access</p>
              <p className="mt-1 text-[11px] leading-4 font-medium text-white">
                Anyone with this link can open it. It is not listed anywhere publicly. You can stop
                sharing at any time from this panel.
              </p>
            </div>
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
}: {
  label: string
  icon: React.ReactNode
  onClick: () => void
  active?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-2xl border px-1.5 py-3 text-[10px] font-bold transition-colors ${
        active
          ? 'border-[var(--ob-border-strong)] bg-[var(--ob-canvas)] text-white'
          : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white hover:border-[var(--ob-border-strong)] hover:text-white'
      }`}
    >
      <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)]">
        {icon}
      </span>
      <span className="w-full truncate text-center">{label}</span>
    </button>
  )
}
