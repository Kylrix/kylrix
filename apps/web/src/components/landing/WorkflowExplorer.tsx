import { useState } from 'react'
import { Check, Copy, Terminal } from 'lucide-react'

type PersonaKey = 'solo' | 'teams' | 'security'
type DeployMode = 'mcp' | 'cli' | 'docker' | 'selfhost' | 'proxy'

const PERSONAS: Record<
  PersonaKey,
  {
    label: string
    headline: string
    summary: string
    outcomes: { metric: string; detail: string }[]
  }
> = {
  solo: {
    label: 'For Solo Builders',
    headline: 'One shared memory across Claude Code, Codex, Cursor, and VS Code.',
    summary:
      'Your architecture decisions, active goals, and encrypted API tokens follow you from terminal to laptop. Connect the hosted MCP endpoint once and every local agent inherits the same context while personal-key secrets stay out of prompts.',
    outcomes: [
      {
        metric: '1 MCP Endpoint',
        detail:
          'Drop the hosted /mcp URL into Claude Code, Codex, Cursor, and VS Code — OAuth handles sign-in with no CLI install required.',
      },
      {
        metric: 'Offline First',
        detail:
          'Local SQLite and IndexedDB keep persistent memory and flows instantaneous on flights or flaky Wi-Fi.',
      },
      {
        metric: 'Zero .env Leaks',
        detail: 'Stop copying production keys into project roots, terminal history, or chat prompts.',
      },
    ],
  },
  teams: {
    label: 'For Engineering Teams',
    headline: 'Share persistent agent memory and rotated secrets without slack-pasting credentials.',
    summary:
      'Every workspace scopes memory, automated flows, chats, and vault metadata by human role. When someone leaves or rotates a token, every authorized agent sees the updated state on the next request.',
    outcomes: [
      {
        metric: 'Up to 3,000 req/min',
        detail:
          'High-throughput REST and MCP endpoints backed by Turso edge reads and cache coalescing.',
      },
      {
        metric: 'Infinite Tool Calls',
        detail:
          'Unlimited MCP/REST tool calls; background flows and managed AI agents on Pro & Teams.',
      },
      {
        metric: 'Full Audit Trail',
        detail: 'Every mutation stamps the accountable human userId and workspace join.',
      },
    ],
  },
  security: {
    label: 'For Security & Infra',
    headline: 'Auditable cryptography, RFC 8628 device flow, and single-container self-hosting.',
    summary:
      'Replace ad-hoc secret managers and opaque AI SaaS memories with a verifiable substrate: Better Auth + passkeys, SHA-256 hashed PATs, short-lived HKDF agent tokens, and strict CSP/HSTS edge headers.',
    outcomes: [
      {
        metric: '36 API Scopes',
        detail: 'Restrict PATs to read-only notes, vault metadata, or specific flow triggers.',
      },
      {
        metric: 'No Escrow with Personal Key',
        detail:
          'With a personal master password or passkey, MEKs never leave page memory and the server stores only opaque ciphertext. Default managed accounts stay server-unwrappable until personal setup.',
      },
      {
        metric: 'Read-Only Maintenance',
        detail:
          '503 gates protect migrations while queued local edits survive and flush automatically.',
      },
    ],
  },
}

const API_DOMAINS = [
  { domain: '/api/v1/vault', purpose: 'Opaque ciphertext & TOTP metadata CRUD' },
  { domain: '/mcp', purpose: 'Hosted Streamable HTTP MCP endpoint (alias /api/v1/mcp)' },
  { domain: '/api/v1/notes', purpose: 'Local-first markdown notes, threads & pins' },
  { domain: '/api/v1/flows', purpose: 'Installable workspace automation workflows' },
  { domain: '/api/v1/pats', purpose: 'SHA-256 hashed scoped Personal Access Tokens' },
  { domain: '/api/v1/pairing', purpose: 'RFC 8628 device flow without pasting secrets' },
]

const DEPLOY_MODES: { id: DeployMode; label: string }[] = [
  { id: 'mcp', label: 'Cloud MCP (Recommended)' },
  { id: 'cli', label: 'CLI (Optional)' },
  { id: 'docker', label: 'Docker (SQLite)' },
  { id: 'selfhost', label: 'One-Command Self-Host' },
  { id: 'proxy', label: 'HTTPS + Caddy' },
]

export function WorkflowExplorer({ mcpUri }: { mcpUri: string }) {
  const [persona, setPersona] = useState<PersonaKey>('solo')
  const [deployMode, setDeployMode] = useState<DeployMode>('mcp')
  const [customDomain, setCustomDomain] = useState('vault.acme.dev')
  const [copiedCmd, setCopiedCmd] = useState(false)

  const getCommand = (): string => {
    switch (deployMode) {
      case 'mcp':
        return mcpUri
      case 'cli':
        return `npm install -g @kylrix/cli\nkylrix login\nkylrix setup --agent`
      case 'docker':
        return `docker run -d --name kylrix \\\n  -p 5003:3000 \\\n  -v kylrix-data:/app/data \\\n  -e BETTER_AUTH_SECRET=$(openssl rand -hex 32) \\\n  ghcr.io/kylrix/kylrix:latest`
      case 'selfhost':
        return `./selfhost.sh`
      case 'proxy':
        return `./selfhost.sh --proxy --domain ${customDomain || 'vault.acme.dev'}`
    }
  }

  const activeCommand = getCommand()

  const copyCommand = async () => {
    try {
      await navigator.clipboard.writeText(activeCommand)
    } catch {
      // clipboard can be blocked; the command is still visible to copy manually
    }
    setCopiedCmd(true)
    window.setTimeout(() => setCopiedCmd(false), 1800)
  }

  const currentPersona = PERSONAS[persona]

  return (
    <section id="agents" className="relative isolate overflow-hidden border-b border-[var(--ob-border)]">
      <div aria-hidden="true" className="landing-section-aura" />
      <div className="mx-auto max-w-[1280px] px-4 py-16 sm:px-6 sm:py-20 lg:py-24">
        <div className="mb-10 flex flex-col justify-between gap-6 sm:mb-12 sm:gap-8 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <p className="mb-3 inline-flex items-center gap-2.5 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--landing-ink-muted)]">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#A855F7] shadow-[0_0_14px_rgba(168,85,247,0.9)]" />
              02. Agents, Teams &amp; Self-Hosting
            </p>
            <h2
              className="font-display font-bold tracking-tight text-balance text-white"
              style={{ fontSize: 'clamp(1.8rem, 3.4vw, 3.15rem)', lineHeight: 1.06 }}
            >
              Designed for people who{' '}
              <span className="landing-gradient-text">ship with agents every day.</span>
            </h2>
          </div>

          <div
            role="tablist"
            aria-label="Target team workflows"
            className="landing-card flex w-full flex-wrap items-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[#000000] p-1.5 sm:inline-flex sm:w-auto"
          >
            {(Object.keys(PERSONAS) as PersonaKey[]).map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={persona === key}
                onClick={() => setPersona(key)}
                className={`min-h-[40px] w-auto shrink-0 cursor-pointer whitespace-nowrap rounded-lg px-3 py-1.5 text-[11px] font-semibold transition-all sm:min-h-0 sm:px-3.5 sm:py-2 sm:text-xs ${
                  persona === key
                    ? 'landing-cta text-white'
                    : 'text-[var(--landing-ink-body)] hover:bg-white/[0.04] hover:text-white'
                }`}
              >
                {PERSONAS[key].label}
              </button>
            ))}
          </div>
        </div>

        <div className="landing-card-purple mb-8 rounded-3xl border border-[var(--ob-border)] bg-[#000000] p-5 shadow-[0_40px_120px_-70px_rgba(168,85,247,0.55)] sm:mb-12 sm:p-10">
          <div className="mb-6 max-w-3xl sm:mb-8">
            <h3 className="mb-3 font-display text-lg font-bold tracking-tight text-balance text-white sm:text-3xl">
              {currentPersona.headline}
            </h3>
            <p className="text-sm leading-relaxed text-[var(--landing-ink-body)] sm:text-base">
              {currentPersona.summary}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-5 border-t border-[var(--ob-border)] pt-6 md:grid-cols-3">
            {currentPersona.outcomes.map((item) => (
              <div
                key={item.metric}
                className="landing-card-emerald rounded-2xl border border-[var(--ob-border)] bg-white/[0.015] p-4 transition-transform hover:-translate-y-0.5"
              >
                <p className="mb-1.5 font-mono text-sm font-semibold tabular-nums text-white">
                  {item.metric}
                </p>
                <p className="text-sm leading-relaxed text-[var(--landing-ink-body)]">{item.detail}</p>
              </div>
            ))}
          </div>
        </div>

        <div
          id="self-host"
          className="grid grid-cols-1 items-stretch gap-7 sm:gap-8 lg:grid-cols-12"
        >
          <div className="landing-card-purple flex min-w-0 flex-col justify-between gap-6 rounded-3xl border border-[var(--ob-border)] bg-[#000000] p-5 sm:p-8 lg:col-span-7">
            <div>
              <div className="mb-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <p className="landing-chip-purple mb-2 inline-flex rounded-full px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--landing-chip-purple)]">
                    Deployment Generator
                  </p>
                  <h3 className="font-display text-xl font-bold text-white sm:text-2xl">
                    Wire it into your terminal or self-host on Docker.
                  </h3>
                </div>

                <button
                  type="button"
                  onClick={copyCommand}
                  className="landing-secondary-btn inline-flex min-h-[40px] w-auto shrink-0 cursor-pointer items-center justify-center gap-1.5 self-start whitespace-nowrap rounded-lg px-3 py-2 text-[11px] font-semibold text-white transition-all hover:-translate-y-0.5 sm:min-h-0 sm:self-auto sm:px-3.5 sm:text-xs"
                >
                  {copiedCmd ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[var(--ob-tone-emerald)]" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>{deployMode === 'mcp' ? 'Copy Endpoint' : 'Copy Command'}</span>
                    </>
                  )}
                </button>
              </div>

              <div className="landing-card mb-5 flex flex-wrap gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[#161412] p-1.5">
                {DEPLOY_MODES.map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setDeployMode(mode.id)}
                    className={`min-h-[40px] w-auto cursor-pointer rounded-lg px-2.5 py-1.5 text-[11px] font-semibold leading-tight transition-all sm:min-h-0 sm:whitespace-nowrap sm:px-3 sm:py-1.5 sm:text-xs ${
                      deployMode === mode.id
                        ? 'landing-cta-purple text-white'
                        : 'text-[var(--landing-ink-body)] hover:bg-white/[0.04] hover:text-white'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>

              {deployMode === 'proxy' && (
                <div className="mb-4">
                  <label
                    htmlFor="selfhost-domain"
                    className="mb-1.5 block text-xs font-medium text-[var(--landing-ink-body)]"
                  >
                    Target Domain for Automatic Caddy TLS
                  </label>
                  <input
                    id="selfhost-domain"
                    type="text"
                    autoComplete="off"
                    data-protonpass-ignore="true"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    value={customDomain}
                    onChange={(event) => setCustomDomain(event.target.value)}
                    placeholder="vault.yourdomain.com"
                    className="min-h-[44px] w-full rounded-lg border border-[var(--ob-border)] bg-[#161412] px-3.5 py-2 font-mono text-xs text-white focus:border-[#A855F7] focus:outline-none"
                  />
                </div>
              )}

              <div className="landing-code-block min-w-0 rounded-xl border border-[var(--ob-border)] p-4 sm:p-5">
                <div className="mb-3 flex items-center gap-2 text-xs text-[var(--landing-ink-muted)]">
                  <Terminal className="h-3.5 w-3.5 text-[var(--landing-accent-purple-bright)]" />
                  <span className="font-mono">{deployMode === 'mcp' ? 'http · streamable' : 'bash'}</span>
                </div>
                <pre className="overflow-x-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-white sm:text-sm">
                  {activeCommand}
                </pre>
              </div>
            </div>

            <p className="text-xs text-[var(--landing-ink-muted)]">
              Self-hosted instances bootstrap the full schema automatically on first boot and
              unlock all Pro and Teams capabilities locally.
            </p>
          </div>

          <div className="landing-card flex min-w-0 flex-col justify-between gap-6 rounded-3xl border border-[var(--ob-border)] bg-[#000000] p-5 sm:p-8 lg:col-span-5">
            <div>
              <p className="landing-chip mb-2 inline-flex rounded-full px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--landing-ink-body)]">
                One Unified Surface
              </p>
              <h3 className="mb-4 font-display text-xl font-bold text-white sm:text-2xl">
                Every client shares the same routes and scopes.
              </h3>

              <div className="divide-y divide-white/[0.1] border-y border-[var(--ob-border)]">
                {API_DOMAINS.map((item) => (
                  <div
                    key={item.domain}
                    className="flex flex-col justify-between gap-1 py-3 transition-colors hover:bg-white/[0.025] sm:flex-row sm:items-center"
                  >
                    <code className="font-mono text-xs font-semibold text-white">
                      {item.domain}
                    </code>
                    <span className="text-xs text-[var(--landing-ink-muted)]">{item.purpose}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="text-xs leading-relaxed text-[var(--landing-ink-body)]">
              Authenticated via Better Auth sessions, SHA-256 Personal Access Tokens (
              <code className="font-mono text-white">kyl_pat_</code>), or short-lived Agent
              Execution Tokens (<code className="font-mono text-white">kyl_aet_</code>).
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
