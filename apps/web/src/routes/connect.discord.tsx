import { staticPageHead } from '../lib/site-meta'
import { useEffect, useMemo, useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import {
  ArrowRight,
  Bookmark,
  Bot,
  Check,
  CheckCircle2,
  CheckSquare,
  Compass,
  Copy,
  ExternalLink,
  FileText,
  KeyRound,
  Share2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { getDiscordConfig } from '../server/connect'

const DEFAULT_PERMISSIONS = '277025778752'

export const Route = createFileRoute('/connect/discord')({
  head: () => staticPageHead('connectDiscord'),
  validateSearch: (
    search: Record<string, unknown>,
  ): { client_id?: string; app_id?: string; auto?: string; redirect?: string } => ({
    client_id: typeof search.client_id === 'string' ? search.client_id : undefined,
    app_id: typeof search.app_id === 'string' ? search.app_id : undefined,
    auto: typeof search.auto === 'string' ? search.auto : undefined,
    redirect: typeof search.redirect === 'string' ? search.redirect : undefined,
  }),
  loader: async () => getDiscordConfig(),
  component: DiscordConnectPage,
})

function installUrlFor(applicationId: string): string {
  if (!applicationId) return ''
  return `https://discord.com/oauth2/authorize?client_id=${encodeURIComponent(
    applicationId,
  )}&scope=bot+applications.commands&permissions=${DEFAULT_PERMISSIONS}&integration_type=0`
}

const SLASH_COMMANDS = [
  { cmd: '/pair', desc: 'Link Discord user to your workspace', icon: KeyRound },
  { cmd: '/ideas', desc: 'Browse your recent ideas', icon: FileText },
  { cmd: '/idea', desc: 'Quick capture idea directly into Kylrix', icon: FileText },
  { cmd: '/save', desc: 'Save message with auto-generated title', icon: Bookmark },
  { cmd: '/share', desc: 'Share an item with smart title search', icon: Share2 },
  { cmd: '/goals', desc: 'List active priorities and milestones', icon: CheckSquare },
  { cmd: '/goal_done', desc: 'Complete a goal by title or ID', icon: CheckCircle2 },
  { cmd: '/menu', desc: 'Open interactive bot control card', icon: Compass },
]

function DiscordConnectPage() {
  const config = Route.useLoaderData()
  const search = Route.useSearch()
  const autoRedirect = search.auto === 'true' || search.redirect === 'true'
  const [applicationId, setApplicationId] = useState(
    search.client_id || search.app_id || config.applicationId,
  )
  const [generatedUrl, setGeneratedUrl] = useState('')
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null)

  const effectiveInstallUrl = useMemo(
    () => generatedUrl || installUrlFor(applicationId),
    [generatedUrl, applicationId],
  )

  useEffect(() => {
    if (autoRedirect && effectiveInstallUrl) window.location.href = effectiveInstallUrl
  }, [autoRedirect, effectiveInstallUrl])

  const copyToClipboard = (text: string) => {
    void navigator.clipboard.writeText(text)
    setCopiedCmd(text)
    setTimeout(() => setCopiedCmd(null), 2000)
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--ob-canvas)] px-4 py-10 text-[var(--ob-text)]">
      <div className="w-full max-w-xl space-y-5 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 md:p-8">
        <div className="space-y-3 text-center">
          <div className="relative mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-[#5865F2]">
            <Bot size={28} />
            <span className="absolute -bottom-1 -right-1 h-4 w-4 rounded-full border-2 border-[var(--ob-surface)] bg-[var(--ob-success)]" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
              Connect Kylrix to Discord
            </h1>
            <p className="mt-1 text-sm text-[var(--ob-text-muted)]">
              Add the official Kylrix bot to your Discord servers or user account to manage ideas,
              goals, and agent workflows.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-1 text-[11px] text-[var(--ob-success)]">
            <span className="h-2 w-2 rounded-full bg-[var(--ob-success)]" />
            Slash commands and interactions ready
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--ob-text-strong)]">
                <Sparkles size={15} className="text-[#5865F2]" />
                Step 1: Install the Discord app
              </h2>
              <p className="mt-1 text-xs text-[var(--ob-text-muted)]">
                Install to your Discord account as a user app, or invite it to servers you manage.
              </p>
            </div>
            <span className="shrink-0 rounded border border-[#5865F2]/40 bg-[#5865F2]/15 px-2 py-0.5 text-[10px] font-semibold text-[#5865F2]">
              OAuth 2.0
            </span>
          </div>

          {effectiveInstallUrl ? (
            <a
              href={effectiveInstallUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#5865F2] px-4 py-3 text-xs font-semibold text-white transition-colors hover:bg-[#4752C4]"
            >
              Add to Discord
              <ExternalLink size={14} />
            </a>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-[var(--ob-text-subtle)]">
                Set DISCORD_APPLICATION_ID in your environment, or pass ?client_id=YOUR_APP_ID in
                the URL.
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Paste Discord Application ID"
                  value={applicationId}
                  onChange={(event) => setApplicationId(event.target.value.trim())}
                  className="flex-1 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2 font-mono text-xs text-[var(--ob-text)] placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setGeneratedUrl(installUrlFor(applicationId))}
                  className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-2 text-xs font-medium text-[var(--ob-text)] transition-colors hover:bg-[var(--ob-hover)]"
                >
                  Generate link
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="space-y-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--ob-text-strong)]">
            <KeyRound size={15} className="text-[var(--ob-success)]" />
            Step 2: Link your workspace
          </h2>
          <p className="text-xs text-[var(--ob-text-muted)]">
            After adding the bot, type{' '}
            <code className="rounded bg-[var(--ob-chip)] px-1 py-0.5 font-mono">/pair</code> in
            Discord to receive your 8-character verification code, then enter it on the pairing
            screen.
          </p>
          <Link
            to="/pair"
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-2.5 text-xs font-semibold text-[var(--ob-text)] transition-colors hover:bg-[var(--ob-hover)]"
          >
            Open pairing screen
            <ArrowRight size={14} />
          </Link>
        </div>

        <div className="space-y-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ob-text-subtle)]">
            Available slash commands
          </h3>
          <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
            {SLASH_COMMANDS.map(({ cmd, desc, icon: Icon }) => (
              <button
                key={cmd}
                type="button"
                onClick={() => copyToClipboard(cmd)}
                className="flex items-center justify-between gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-2.5 text-left transition-colors hover:bg-[var(--ob-hover)]"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <Icon size={14} className="shrink-0 text-[#5865F2]" />
                  <div className="min-w-0">
                    <span className="block font-mono font-semibold text-[var(--ob-text-strong)]">
                      {cmd}
                    </span>
                    <span className="block truncate text-[10px] text-[var(--ob-text-subtle)]">
                      {desc}
                    </span>
                  </div>
                </div>
                {copiedCmd === cmd ? (
                  <Check size={12} className="shrink-0 text-[var(--ob-success)]" />
                ) : (
                  <Copy size={12} className="shrink-0 text-[var(--ob-text-subtle)]" />
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-start gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3.5 text-xs text-[var(--ob-text-muted)]">
          <ShieldCheck size={18} className="mt-0.5 shrink-0 text-[var(--ob-success)]" />
          <p className="leading-relaxed">
            Interactions are verified with Ed25519 signatures. Access is scoped to your account and
            never exposed in Discord channels.
          </p>
        </div>
      </div>
    </main>
  )
}
