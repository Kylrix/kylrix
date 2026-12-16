import { useState } from 'react'
import { Database, Lock } from 'lucide-react'

const SAMPLE_SECRETS = [
  { label: 'Stripe Key', value: 'sk_live_placeholder.example' },
  { label: 'Turso Token', value: 'eyJhbGciOiJFZERTQSIsInR5cCI6IkpXVCJ9' },
  { label: 'OpenAI Key', value: 'sk-proj-kylrix-local-enclave-7721' },
]

const SYNC_LAYERS = [
  {
    layer: '01. Clients',
    detail: 'Web App · @kylrix/cli · MCP Server · VS Code',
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
    stack: './selfhost.sh -> SQLite or sqld + Caddy TLS',
    note: 'Single bare-metal node',
  },
]

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

export function ArchitectureShowcase() {
  const [secretInput, setSecretInput] = useState(SAMPLE_SECRETS[0].value)
  const [cipherPreview, setCipherPreview] = useState({
    ivHex: '9f4a82c10e7d',
    cipherHex: '7a2e91f04c83d209b1e56a4f3802c7d9114b8e20f6a3c194',
    fragmentKey: 'k9X2mP8qR4vT7wZ1',
  })
  const [encrypting, setEncrypting] = useState(false)

  const runBrowserEncryption = async (plaintext: string) => {
    setEncrypting(true)
    try {
      const enc = new TextEncoder()
      const key = await window.crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
        'encrypt',
      ])
      const iv = window.crypto.getRandomValues(new Uint8Array(12))
      const encryptedBuffer = await window.crypto.subtle.encrypt(
        { name: 'AES-GCM', iv },
        key,
        enc.encode(plaintext || 'empty-secret'),
      )
      const rawKey = new Uint8Array(await window.crypto.subtle.exportKey('raw', key))
      setCipherPreview({
        ivHex: bytesToHex(iv).slice(0, 12),
        cipherHex: bytesToHex(new Uint8Array(encryptedBuffer)).slice(0, 48),
        fragmentKey: bytesToHex(rawKey).slice(0, 16),
      })
    } finally {
      setEncrypting(false)
    }
  }

  return (
    <section id="architecture" className="relative isolate overflow-hidden border-b border-white/[0.12]">
      <div aria-hidden="true" className="landing-section-aura" />
      <div className="mx-auto max-w-[1280px] px-4 py-14 sm:px-6 sm:py-20 lg:py-24">
        <div className="mb-10 max-w-3xl sm:mb-14">
          <p className="mb-3 inline-flex items-center gap-2.5 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#A8A29E]">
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
          <p className="text-sm leading-relaxed text-[#D6D3D1] sm:text-lg">
            Most AI tools force an awkward trade-off: lock your project notes inside proprietary
            chat histories and paste plaintext `.env` keys where agents can leak them. Kylrix
            unifies notes, workflows, and vault secrets under one human-owned schema.
          </p>
        </div>

        <div
          id="vault"
          className="landing-card mb-8 grid grid-cols-1 items-stretch overflow-hidden rounded-3xl border border-white/[0.14] bg-[#000000] shadow-[0_40px_120px_-70px_rgba(16,185,129,0.5)] lg:grid-cols-12"
        >
          <div className="flex min-w-0 flex-col justify-between gap-6 border-b border-white/[0.12] p-5 sm:p-10 lg:col-span-7 lg:border-b-0 lg:border-r">
            <div>
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <span className="landing-chip rounded-full px-3 py-1 font-mono text-[11px] font-semibold text-[#A7F3D0]">
                  Live Browser Vault Demonstration
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {SAMPLE_SECRETS.map((sample) => (
                    <button
                      key={sample.label}
                      type="button"
                      onClick={() => {
                        setSecretInput(sample.value)
                        void runBrowserEncryption(sample.value)
                      }}
                      className="landing-secondary-btn min-h-[36px] cursor-pointer whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium text-[#D6D3D1] transition-all hover:-translate-y-0.5 hover:text-white"
                    >
                      {sample.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mb-6 flex flex-col gap-2.5 sm:flex-row">
                <input
                  type="text"
                  autoComplete="off"
                  data-protonpass-ignore="true"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  data-bwignore="true"
                  suppressHydrationWarning
                  aria-label="Test secret string for local browser encryption"
                  value={secretInput}
                  onChange={(event) => setSecretInput(event.target.value)}
                  className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-white/[0.16] bg-[#161412] px-4 py-3 font-mono text-xs text-white placeholder:text-[#A8A29E] focus:border-[#10B981] focus:outline-none"
                  placeholder="Enter any test key..."
                />
                <button
                  type="button"
                  onClick={() => void runBrowserEncryption(secretInput)}
                  disabled={encrypting}
                  className="landing-cta-emerald min-h-[44px] w-full shrink-0 cursor-pointer whitespace-nowrap rounded-xl px-5 py-3 text-xs font-bold text-black transition-all hover:-translate-y-0.5 disabled:cursor-default disabled:opacity-70 disabled:hover:translate-y-0 sm:w-auto"
                >
                  {encrypting ? 'Encrypting...' : 'Encrypt in Browser'}
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="landing-card-emerald min-w-0 rounded-xl border border-white/[0.12] bg-[#161412] p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#10B981]">
                      In Your Browser Memory
                    </span>
                    <Lock className="h-3.5 w-3.5 text-[#10B981]" />
                  </div>
                  <p className="break-all font-mono text-xs text-white">
                    {secretInput || '(empty)'}
                  </p>
                </div>

                <div className="landing-card min-w-0 rounded-xl border border-white/[0.12] bg-[#161412] p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold text-white">Stored on Server</span>
                    <Database className="h-3.5 w-3.5 text-[#A8A29E]" />
                  </div>
                  <p className="break-all font-mono text-xs tabular-nums text-[#10B981]">
                    iv:{cipherPreview.ivHex} · {cipherPreview.cipherHex}...
                  </p>
                </div>
              </div>
            </div>

            <div className="landing-code-block flex min-w-0 flex-col justify-between gap-2 rounded-xl border border-white/[0.1] p-4 text-xs sm:flex-row sm:items-center">
              <span className="text-[#D6D3D1]">
                Share links keep keys in the URL fragment (never sent to server):
              </span>
              <code className="break-all font-mono text-white sm:truncate">
                kylrix.tech/s/9a4f#{cipherPreview.fragmentKey}
              </code>
            </div>
          </div>

          <div className="flex min-w-0 flex-col justify-between gap-8 p-5 sm:p-10 lg:col-span-5">
            <div>
              <p className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-[#10B981]">
                01. Zero-Knowledge Vault
              </p>
              <h3 className="mb-4 font-display text-2xl font-bold tracking-tight text-balance text-white sm:text-3xl">
                Your server never sees a single plaintext secret.
              </h3>
              <p className="text-sm leading-relaxed text-[#D6D3D1] sm:text-base">
                Passwords, API keys, and TOTP 2FA seeds are encrypted inside your browser with
                Argon2id (64 MiB) and AES-256-GCM before sync. Agents read metadata by
                scope—plaintext requires a short-lived execution token or user unlock.
              </p>
            </div>

            <dl className="divide-y divide-white/[0.14] border-t border-white/[0.14]">
              <div className="flex flex-wrap items-baseline justify-between gap-2 py-3">
                <dt className="text-xs font-medium text-[#A8A29E]">Key Derivation</dt>
                <dd className="text-right font-mono text-xs tabular-nums text-white">
                  Argon2id (64 MiB) / Passkey
                </dd>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-2 py-3">
                <dt className="text-xs font-medium text-[#A8A29E]">Agent Execution Tokens</dt>
                <dd className="text-right font-mono text-xs text-white">
                  HKDF-SHA256 · Zeroized per request
                </dd>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-2 pt-3">
                <dt className="text-xs font-medium text-[#A8A29E]">Sensitive Actions</dt>
                <dd className="text-right font-mono text-xs text-white">
                  Sudo mode re-verification
                </dd>
              </div>
            </dl>
          </div>
        </div>

        <div className="grid grid-cols-1 items-stretch gap-6 sm:gap-8 lg:grid-cols-2">
          <article className="landing-card flex min-w-0 flex-col justify-between overflow-hidden rounded-3xl border border-white/[0.14] bg-[#000000]">
            <div className="border-b border-white/[0.12] bg-white/[0.02] p-5 sm:p-6">
              <div className="divide-y divide-white/[0.1] overflow-hidden rounded-xl border border-white/[0.12] bg-[#000000]">
                {SYNC_LAYERS.map((item) => (
                  <div
                    key={item.layer}
                    className="flex flex-col justify-between gap-1 px-4 py-3 text-xs transition-colors hover:bg-white/[0.025] sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <span className="mr-2 font-mono font-semibold text-[#818CF8]">
                        {item.layer}
                      </span>
                      <span className="text-[#D6D3D1]">{item.detail}</span>
                    </div>
                    <span className="landing-chip shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] text-[#D6D3D1]">
                      {item.tag}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-1 flex-col justify-between gap-6 p-5 sm:p-8">
              <div>
                <p className="mb-2.5 font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-[#818CF8]">
                  02. Persistent Agent Memory
                </p>
                <h3 className="mb-3 font-display text-xl font-bold tracking-tight text-balance text-white sm:text-2xl">
                  One schema across Web, CLI, MCP, and VS Code.
                </h3>
                <p className="text-sm leading-relaxed text-[#D6D3D1] sm:text-base">
                  Notes, goals, forms, events, chats, and automated flows live in the same
                  local-first SQLite and IndexedDB store. Every entity belongs to your human
                  account—agents join workspaces with scoped permissions rather than ghost
                  accounts.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-white/[0.1] pt-4 text-xs text-[#A8A29E]">
                <span>Local RxDB + SQLite</span>
                <span aria-hidden="true">·</span>
                <span>Realtime Cloudflare Relay</span>
                <span aria-hidden="true">·</span>
                <span>Tombstone Sync</span>
              </div>
            </div>
          </article>

          <article className="landing-card-warm flex min-w-0 flex-col justify-between overflow-hidden rounded-3xl border border-white/[0.14] bg-[#000000]">
            <div className="border-b border-white/[0.12] bg-white/[0.02] p-5 sm:p-6">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {DEPLOY_MODES.map((mode) => (
                  <div
                    key={mode.title}
                    className="landing-card-warm flex flex-col justify-between gap-3 rounded-xl border border-white/[0.12] bg-[#000000] p-4 transition-transform hover:-translate-y-0.5"
                  >
                    <div>
                      <p className="mb-1 font-mono text-xs font-semibold text-[#FBBF24]">
                        {mode.title}
                      </p>
                      <p className="text-xs leading-relaxed text-white">{mode.stack}</p>
                    </div>
                    <p className="border-t border-white/[0.1] pt-2 font-mono text-[10px] text-[#A8A29E]">
                      {mode.note}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-1 flex-col justify-between gap-6 p-5 sm:p-8">
              <div>
                <p className="mb-2.5 font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-[#FBBF24]">
                  03. Full Data Sovereignty
                </p>
                <h3 className="mb-3 font-display text-xl font-bold tracking-tight text-balance text-white sm:text-2xl">
                  Run on kylrix.tech or boot one container on your own metal.
                </h3>
                <p className="text-sm leading-relaxed text-[#D6D3D1] sm:text-base">
                  No sprawling microservice fleet—no Redis, MariaDB, or vendor lock-in. Deploy one
                  container with a single SQLite file or opt into{' '}
                  <code className="font-mono text-white">sqld</code> and automatic Caddy HTTPS.
                  Export everything anytime as JSON, Markdown, or encrypted HTML.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-white/[0.1] pt-4 text-xs text-[#A8A29E]">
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
