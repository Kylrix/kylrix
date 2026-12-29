const SYNC_LAYERS = [
  {
    layer: '01. Clients',
    detail: 'Web App · MCP Server · @kylrix/cli · VS Code',
    tag: 'One schema',
  },
  {
    layer: '02. Local Engine',
    detail: 'RxDB over IndexedDB & SQLite (< 1 ms reads)',
    tag: 'Offline first',
  },
  {
    layer: '03. Durable Sync',
    detail: 'Turso / libSQL replica + Cloudflare Realtime',
    tag: 'Reconciled',
  },
]

const DEPLOY_MODES = [
  {
    title: 'Cloud Edge',
    stack: 'Turso Cloud + Cloudflare Durable Objects',
    note: 'Instant global sync',
  },
  {
    title: 'Self-Host Container',
    stack: './selfhost.sh -> SQLite (WAL) + Caddy TLS',
    note: 'Single bare-metal node',
  },
]

export function ArchitectureShowcase() {
  return (
    <section id="architecture" className="relative isolate overflow-hidden border-b border-[var(--ob-border)]">
      <div aria-hidden="true" className="landing-section-aura" />
      <div className="mx-auto max-w-[1280px] px-4 py-16 sm:px-6 sm:py-20 lg:py-24">
        <div className="mb-10 max-w-3xl sm:mb-14">
          <p className="mb-3 inline-flex items-center gap-2.5 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--landing-ink-muted)]">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#6366F1] shadow-[0_0_14px_rgba(99,102,241,0.9)]" />
            01. Precision Architecture
          </p>
          <h2
            className="mb-4 font-display font-bold tracking-tight text-balance text-white sm:mb-5"
            style={{ fontSize: 'clamp(1.8rem, 3.4vw, 3.15rem)', lineHeight: 1.06 }}
          >
            Built like an engineering instrument,{' '}
            <span className="landing-gradient-text">not another cloud silo.</span>
          </h2>
          <p className="text-sm leading-relaxed text-[var(--landing-ink-body)] sm:text-lg">
            Most agent setups leak credentials through `.env` copies, terminal scrollback, and
            pasted prompts—then forget every decision between sessions. Kylrix gives terminal and
            agentic developers one local-first substrate: zero-exposure secrets to agents and
            prompts, zero-knowledge with a personal key, plus persistent memory shared by Claude
            Code, Codex, Cursor, VS Code, and MCP.
          </p>
        </div>

        <div
          id="vault"
          className="landing-card mb-8 grid grid-cols-1 gap-8 rounded-3xl border border-[var(--ob-border)] bg-[#000000] p-5 shadow-[0_40px_120px_-70px_rgba(16,185,129,0.5)] sm:p-10 lg:grid-cols-12 lg:items-end"
        >
          <div className="min-w-0 lg:col-span-7">
            <p className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--ob-tone-emerald)]">
              01. Client-Encrypted Vault
            </p>
            <h3 className="mb-4 font-display text-2xl font-bold tracking-tight text-balance text-white sm:text-3xl">
              Personal keys make the vault zero-knowledge.
            </h3>
            <p className="text-sm leading-relaxed text-[var(--landing-ink-body)] sm:text-base">
              Passwords, API keys, and TOTP 2FA seeds are encrypted inside your browser with
              Argon2id (64 MiB) and AES-256-GCM before sync. A personal master password or passkey
              keeps the server blind (zero-knowledge); default managed accounts can be unwrapped by
              the server until you set one. Agents read metadata by scope—plaintext requires a
              short-lived execution token or user unlock, so raw secrets stay out of prompts.
            </p>
          </div>

          <dl className="divide-y divide-white/[0.12] border-y border-[var(--ob-border)] lg:col-span-5">
            <div className="flex flex-col gap-1 py-3.5 sm:flex-row sm:flex-wrap sm:items-baseline sm:justify-between sm:gap-2 sm:py-3">
              <dt className="text-xs font-medium text-[var(--landing-ink-muted)]">Key Derivation</dt>
              <dd className="font-mono text-xs tabular-nums text-white sm:text-right">
                Argon2id (64 MiB) / Passkey
              </dd>
            </div>
            <div className="flex flex-col gap-1 py-3.5 sm:flex-row sm:flex-wrap sm:items-baseline sm:justify-between sm:gap-2 sm:py-3">
              <dt className="text-xs font-medium text-[var(--landing-ink-muted)]">Agent Execution Tokens</dt>
              <dd className="font-mono text-xs text-white sm:text-right">
                HKDF-SHA256 · Zeroized per request
              </dd>
            </div>
            <div className="flex flex-col gap-1 py-3.5 sm:flex-row sm:flex-wrap sm:items-baseline sm:justify-between sm:gap-2 sm:py-3">
              <dt className="text-xs font-medium text-[var(--landing-ink-muted)]">Sensitive Actions</dt>
              <dd className="font-mono text-xs text-white sm:text-right">Sudo mode re-verification</dd>
            </div>
          </dl>
        </div>

        <div className="grid grid-cols-1 items-stretch gap-7 sm:gap-8 lg:grid-cols-2">
          <article className="landing-card flex min-w-0 flex-col justify-between overflow-hidden rounded-3xl border border-[var(--ob-border)] bg-[#000000]">
            <div className="border-b border-[var(--ob-border)] bg-white/[0.02] p-5 sm:p-6">
              <div className="divide-y divide-white/[0.1] overflow-hidden rounded-xl border border-[var(--ob-border)] bg-[#000000]">
                {SYNC_LAYERS.map((item) => (
                  <div
                    key={item.layer}
                    className="flex flex-col justify-between gap-1 px-4 py-3 text-xs transition-colors hover:bg-white/[0.025] sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <span className="mr-2 font-mono font-semibold text-[var(--ob-tone-indigo-soft)]">
                        {item.layer}
                      </span>
                      <span className="text-[var(--landing-ink-body)]">{item.detail}</span>
                    </div>
                    <span className="landing-chip shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] text-[var(--landing-ink-body)]">
                      {item.tag}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-1 flex-col justify-between gap-6 p-5 sm:p-8">
              <div>
                <p className="mb-2.5 font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--ob-tone-indigo-soft)]">
                  02. Persistent Agent Memory
                </p>
                <h3 className="mb-3 font-display text-xl font-bold tracking-tight text-balance text-white sm:text-2xl">
                  Persistent memory your agents can share.
                </h3>
                <p className="text-sm leading-relaxed text-[var(--landing-ink-body)] sm:text-base">
                  Ideas, goals, forms, events, chats, and automated flows live in the same
                  local-first SQLite and IndexedDB store, so memory follows you across terminals
                  and editors. Every entity belongs to your human account—agents join workspaces
                  with scoped permissions rather than ghost accounts.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--ob-border)] pt-4 text-xs text-[var(--landing-ink-muted)]">
                <span>Local RxDB + SQLite</span>
                <span aria-hidden="true">·</span>
                <span>Realtime Cloudflare Relay</span>
                <span aria-hidden="true">·</span>
                <span>Tombstone Sync</span>
              </div>
            </div>
          </article>

          <article className="landing-card-warm flex min-w-0 flex-col justify-between overflow-hidden rounded-3xl border border-[var(--ob-border)] bg-[#000000]">
            <div className="border-b border-[var(--ob-border)] bg-white/[0.02] p-5 sm:p-6">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {DEPLOY_MODES.map((mode) => (
                  <div
                    key={mode.title}
                    className="landing-card-warm flex flex-col justify-between gap-3 rounded-xl border border-[var(--ob-border)] bg-[#000000] p-4 transition-transform hover:-translate-y-0.5"
                  >
                    <div>
                      <p className="mb-1 font-mono text-xs font-semibold text-[var(--landing-accent-amber-bright)]">
                        {mode.title}
                      </p>
                      <p className="text-xs leading-relaxed text-white">{mode.stack}</p>
                    </div>
                    <p className="border-t border-[var(--ob-border)] pt-2 font-mono text-[10px] text-[var(--landing-ink-muted)]">
                      {mode.note}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-1 flex-col justify-between gap-6 p-5 sm:p-8">
              <div>
                <p className="mb-2.5 font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--landing-accent-amber-bright)]">
                  03. Full Data Sovereignty
                </p>
                <h3 className="mb-3 font-display text-xl font-bold tracking-tight text-balance text-white sm:text-2xl">
                  Run on kylrix.tech or boot one container on your own metal.
                </h3>
                <p className="text-sm leading-relaxed text-[var(--landing-ink-body)] sm:text-base">
                  No sprawling microservice fleet—no Redis, MariaDB, or vendor lock-in. Deploy one
                  container with a single SQLite file (WAL) and automatic Caddy HTTPS. Export
                  everything anytime as JSON, Markdown, or encrypted HTML.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--ob-border)] pt-4 text-xs text-[var(--landing-ink-muted)]">
                <span>JSON / Markdown / Encrypted HTML Export</span>
                <span aria-hidden="true">·</span>
                <span>AGPL-3.0 Core</span>
              </div>
            </div>
          </article>
        </div>
      </div>
    </section>
  )
}
