import { useState } from 'react'
import {
  ArrowRight,
  Bot,
  Check,
  Copy,
  Globe,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'

const PREVIEW_ROWS = [
  {
    table: 'vault_items',
    title: 'STRIPE_LIVE_KEY',
    state: 'Encrypted locally',
    color: 'var(--ob-tone-emerald)',
  },
  {
    table: 'notes',
    title: 'Auth gateway rate limits',
    state: 'Synced',
    color: 'var(--ob-tone-indigo)',
  },
  {
    table: 'flows',
    title: 'Nightly dependency audit',
    state: 'Active',
    color: 'var(--ob-tone-purple)',
  },
  {
    table: 'goals',
    title: 'WAL-backed local SQLite snapshots',
    state: 'Synced',
    color: 'var(--ob-tone-indigo)',
  },
]

type CopyTarget = 'mcp' | 'cli'

const CLI_SETUP_SNIPPET = 'npm install -g @kylrix/cli\nkylrix setup --agent'

export function HeroSection({ onGetStarted, mcpUri }: { onGetStarted: () => void; mcpUri: string }) {
  const [copied, setCopied] = useState<CopyTarget | null>(null)

  const copy = async (target: CopyTarget, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      // clipboard can be blocked; the command is still visible to copy manually
    }
    setCopied(target)
    window.setTimeout(() => {
      setCopied((current) => (current === target ? null : current))
    }, 1800)
  }

  return (
    <section className="relative isolate overflow-hidden border-b border-[var(--ob-border)]">
      <div aria-hidden="true" className="landing-hero-glow" />
      <div aria-hidden="true" className="landing-grid-overlay" />

      <div className="mx-auto max-w-[1280px] px-4 pb-16 pt-12 sm:px-6 sm:pb-20 sm:pt-20 lg:pb-24 lg:pt-24">
        <div className="landing-rise mx-auto max-w-4xl text-center">
          <p className="landing-pill mb-6 inline-flex max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-full px-3.5 py-1.5 text-[10px] font-medium tracking-[0.01em] text-[var(--landing-ink-pill)] sm:mb-7 sm:gap-x-2.5 sm:px-4 sm:text-xs">
            <span className="landing-pulse-dot" aria-hidden="true" />
            <span>Zero-exposure to agents</span>
            <span aria-hidden="true" className="hidden text-[var(--landing-ink-separator)] sm:inline">
              /
            </span>
            <span>Persistent memory</span>
            <span aria-hidden="true" className="hidden text-[var(--landing-ink-separator)] sm:inline">
              /
            </span>
            <span>Native MCP</span>
          </p>

          <h1
            className="mb-5 font-display font-bold tracking-tight text-balance text-white sm:mb-6"
            style={{ fontSize: 'clamp(1.95rem, 8.6vw, 4.9rem)', lineHeight: 1.04 }}
          >
            Zero-exposure secrets and{' '}
            <span className="landing-gradient-text">persistent memory</span> for agents.
          </h1>

          <p className="mx-auto mb-8 max-w-2xl text-sm leading-relaxed text-[var(--landing-ink-body)] sm:mb-9 sm:text-lg">
            One local-first workspace for Claude Code, Codex, Cursor, and VS Code.
          </p>

          <div className="mb-6 flex flex-wrap items-center justify-center gap-2.5 sm:mb-7 sm:gap-3">
            <button
              type="button"
              onClick={onGetStarted}
              className="landing-cta inline-flex min-h-[44px] w-auto cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl px-5 py-2.5 text-[13px] font-semibold text-white transition-all duration-150 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:min-h-[50px] sm:gap-2.5 sm:px-7 sm:py-3.5 sm:text-sm"
            >
              <span>Start Free Workspace</span>
              <ArrowRight className="h-4 w-4" />
            </button>

            <a
              href="#architecture"
              className="landing-secondary-btn inline-flex min-h-[44px] w-auto cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-[13px] font-semibold text-white transition-all duration-150 hover:-translate-y-0.5 sm:min-h-[50px] sm:gap-2.5 sm:px-6 sm:py-3.5 sm:text-sm"
            >
              <Sparkles className="h-3.5 w-3.5 text-[var(--landing-accent-indigo-bright)] sm:h-4 sm:w-4" />
              <span>See how it works</span>
            </a>
          </div>

          <p className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 px-1 text-[11px] leading-5 text-[var(--landing-ink-muted)] sm:text-xs">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--ob-tone-emerald)]" />
              Works with Claude Code
            </span>
            <span aria-hidden="true">·</span>
            <span>Cursor</span>
            <span aria-hidden="true">·</span>
            <span>Codex</span>
            <span aria-hidden="true">·</span>
            <span>VS Code</span>
            <span aria-hidden="true">·</span>
            <span>Self-Hostable AGPL-3.0</span>
          </p>
        </div>

        <div className="landing-rise landing-rise-late mx-auto mt-11 max-w-4xl sm:mt-14">
          <div className="mb-4 flex items-center justify-center gap-3">
            <span aria-hidden="true" className="landing-section-line hidden w-16 sm:block" />
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--landing-ink-muted)]">
              Wire it into your terminal
            </span>
            <span aria-hidden="true" className="landing-section-line hidden w-16 sm:block" />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="landing-card-emerald group relative flex min-w-0 flex-col justify-between gap-4 rounded-2xl border border-[var(--ob-border)] bg-[#000000] p-4 text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.07),0_24px_60px_-40px_rgba(16,185,129,0.7)] sm:p-5">
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-white sm:text-sm">
                    <span className="landing-icon-well inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg">
                      <Globe className="h-4 w-4 text-[var(--landing-accent-emerald-bright)]" />
                    </span>
                    Hosted MCP
                  </span>
                  <span className="landing-chip rounded-full px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--landing-chip-emerald)]">
                    Recommended
                  </span>
                </div>
                <p className="mb-3 text-[13px] leading-relaxed text-[var(--landing-ink-muted)]">
                  Drop this endpoint into Claude Code, Codex, Cursor, or VS Code. OAuth opens in
                  your browser on first connect—no raw tokens in project files or terminal history.
                </p>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => void copy('mcp', mcpUri)}
                  aria-label="Copy instant MCP URI"
                  className="landing-code-block flex min-h-[52px] w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-[var(--ob-border)] px-3 py-2.5 text-left transition-colors hover:border-[#10B981]/50"
                >
                  <span className="min-w-0">
                    <span className="mb-0.5 block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--landing-ink-muted)]">
                      MCP URI
                    </span>
                    <code className="block break-all font-mono text-[11px] leading-5 text-white sm:text-[13px]">
                      {mcpUri}
                    </code>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--ob-border)] bg-white/[0.04] px-2 py-1.5 text-[10px] font-medium text-[var(--landing-ink-body)] sm:px-2.5 sm:text-[11px]">
                    {copied === 'mcp' ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[var(--ob-tone-emerald)]" />
                        <span className="text-[var(--ob-tone-emerald)]">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </span>
                </button>
              </div>
            </div>

            <div className="landing-card group relative flex min-w-0 flex-col justify-between gap-4 rounded-2xl border border-[var(--ob-border)] bg-[#000000] p-4 text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.07),0_24px_60px_-40px_rgba(99,102,241,0.65)] sm:p-5">
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-white sm:text-sm">
                    <span className="landing-icon-well inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg">
                      <Bot className="h-4 w-4 text-[var(--landing-accent-indigo-bright)]" />
                    </span>
                    CLI + agent setup
                  </span>
                  <span className="landing-chip-purple rounded-full px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--landing-chip-purple)]">
                    Optional
                  </span>
                </div>
                <p className="mb-3 text-[13px] leading-relaxed text-[var(--landing-ink-muted)]">
                  Terminal-first? Install the CLI to wire up local agents or run the stdio bridge
                  with{' '}
                  <code className="rounded bg-white/[0.06] px-1 py-0.5 font-mono text-[11px] text-white">
                    kylrix setup --agent
                  </code>
                  .
                </p>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => void copy('cli', CLI_SETUP_SNIPPET)}
                  aria-label="Copy CLI setup commands"
                  className="landing-code-block block min-h-[52px] w-full cursor-pointer rounded-xl border border-[var(--ob-border)] px-3 py-2.5 text-left transition-colors hover:border-[#6366F1]/50"
                >
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                    <pre className="min-w-0 overflow-x-auto whitespace-pre-wrap break-all font-mono text-[11px] leading-6 text-white sm:text-xs">
                      <span className="text-[var(--landing-ink-muted)]">$ </span>
                      <span>npm install -g @kylrix/cli</span>
                      {'\n'}
                      <span className="text-[var(--landing-ink-muted)]">$ </span>
                      <span>kylrix setup --agent</span>
                    </pre>
                    <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg border border-[var(--ob-border)] bg-white/[0.04] px-2 py-1.5 text-[10px] font-medium text-[var(--landing-ink-body)] sm:px-2.5 sm:text-[11px]">
                      {copied === 'cli' ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[var(--ob-tone-emerald)]" />
                          <span className="text-[var(--ob-tone-emerald)]">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </span>
                  </div>
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="landing-rise landing-rise-late landing-card mx-auto mt-10 max-w-5xl overflow-hidden rounded-3xl border border-[var(--ob-border)] bg-[#000000] shadow-[0_40px_120px_-60px_rgba(99,102,241,0.55)] sm:mt-14 lg:mt-16">
          <div className="flex items-center justify-between gap-3 border-b border-[var(--ob-border)] bg-white/[0.02] px-4 py-3 text-[11px] sm:px-5 sm:text-xs">
            <span className="inline-flex shrink-0 items-center gap-2.5 font-mono font-semibold text-white">
              <span className="flex items-center gap-1.5" aria-hidden="true">
                <span className="h-2 w-2 rounded-full bg-[#EF4444]/80" />
                <span className="h-2 w-2 rounded-full bg-[#F59E0B]/80" />
                <span className="h-2 w-2 rounded-full bg-[#10B981]/80" />
              </span>
              kylrix · workspace
            </span>
            <span className="hidden truncate font-mono text-[var(--landing-ink-muted)] sm:inline">
              One schema across MCP, Web, CLI &amp; VS Code
            </span>
            <span className="truncate font-mono text-[10px] text-[var(--landing-ink-muted)] sm:hidden">
              Web · CLI · MCP
            </span>
          </div>

          <div className="grid grid-cols-1 divide-y divide-white/[0.12] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
            <div className="hidden min-w-0 flex-col justify-between gap-5 p-5 sm:flex sm:p-7 lg:col-span-5">
              <div>
                <p className="mb-3 flex items-center gap-2 text-xs font-medium text-[var(--landing-ink-muted)]">
                  <Globe className="h-3.5 w-3.5 text-[var(--ob-tone-emerald)]" />
                  Connect with hosted MCP
                </p>
                <div className="landing-code-block rounded-xl border border-[var(--ob-border)] p-4">
                  <pre className="overflow-x-auto whitespace-pre-wrap break-all font-mono text-[11px] leading-7 text-[var(--landing-ink-body)] sm:text-[13px]">
                    <span className="text-[var(--landing-ink-muted)]">endpoint </span>
                    <span className="text-white">{mcpUri}</span>
                    {'\n'}
                    <span className="text-[var(--landing-ink-muted)]">auth </span>
                    <span className="text-white">OAuth in browser · PAT fallback</span>
                    {'\n'}
                    <span className="text-[var(--ob-tone-emerald)]">Connected Claude Code, Codex, Cursor &amp; VS Code</span>
                  </pre>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ob-border)] pt-4 text-xs">
                <span className="text-[var(--landing-ink-muted)]">No install required</span>
                <span className="landing-chip rounded-full px-2.5 py-1 font-mono font-semibold text-white">
                  0 raw tokens
                </span>
              </div>
            </div>

            <div className="min-w-0 p-5 sm:p-7 lg:col-span-7">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] sm:text-xs">
                <span className="font-medium text-[var(--landing-ink-muted)]">Human-owned workspace rows</span>
                <span className="font-mono text-[var(--landing-ink-body)]">Local SQLite + Sync</span>
              </div>

              <div className="divide-y divide-white/[0.1] border-y border-[var(--ob-border)]">
                {PREVIEW_ROWS.map((row) => (
                  <div
                    key={row.title}
                    className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 py-4 text-xs transition-colors hover:bg-white/[0.025] sm:grid-cols-12 sm:gap-2 sm:py-3"
                  >
                    <span className="order-1 truncate font-mono text-[11px] text-[var(--landing-ink-muted)] sm:order-1 sm:col-span-3 sm:text-xs">
                      {row.table}
                    </span>
                    <span
                      className="order-2 flex items-center gap-1.5 justify-self-end whitespace-nowrap text-right font-mono text-[11px] font-semibold sm:order-3 sm:col-span-3 sm:text-xs"
                      style={{ color: row.color }}
                    >
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 shrink-0 rounded-full bg-current"
                      />
                      {row.state}
                    </span>
                    <span className="order-3 col-span-2 truncate font-medium text-white sm:order-2 sm:col-span-6 sm:text-xs">
                      {row.title}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="landing-section-line" aria-hidden="true" />

          <div className="hidden grid-cols-1 divide-y divide-white/[0.1] bg-white/[0.015] text-xs sm:grid sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-start sm:gap-2.5 sm:px-6 sm:py-4">
              <span className="font-mono font-semibold text-[var(--ob-tone-emerald)]">
                Argon2id + AES-256-GCM
              </span>
              <span className="text-[var(--landing-ink-muted)]">Personal key · zero-knowledge</span>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-center sm:gap-2.5 sm:px-6 sm:py-4">
              <span className="font-mono font-semibold text-[var(--ob-tone-indigo-soft)]">0 Raw Keys on Disk</span>
              <span className="text-[var(--landing-ink-muted)]">Tokenless MCP bridge</span>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-end sm:gap-2.5 sm:px-6 sm:py-4">
              <span className="font-mono font-semibold text-[var(--ob-tone-amber)]">
                1 Container Self-Host
              </span>
              <span className="text-[var(--landing-ink-muted)]">Local SQLite + WAL</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
