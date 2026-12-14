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
    <section id="architecture" className="border-b border-white/[0.18]">
      <div className="mx-auto max-w-[1280px] px-4 py-14 sm:px-6 sm:py-20 lg:py-28">
        <div className="mb-10 max-w-3xl sm:mb-14">
          <p className="mb-3 text-sm font-medium text-[#D6D3D1]">01. Precision Architecture</p>
          <h2
            className="mb-4 font-display font-bold tracking-tight text-balance text-white sm:mb-5"
            style={{ fontSize: 'clamp(1.75rem, 3.2vw, 3rem)', lineHeight: 1.08 }}
          >
            Built like an engineering instrument, not another cloud silo.
          </h2>
          <p className="text-sm leading-relaxed text-[#D6D3D1] sm:text-lg">
            Most AI tools force an awkward trade-off: lock your project notes inside proprietary
            chat histories and paste plaintext `.env` keys where agents can leak them. Kylrix
            unifies notes, workflows, and vault secrets under one human-owned schema.
          </p>
        </div>

        <div
          id="vault"
          className="mb-8 grid grid-cols-1 items-stretch overflow-hidden rounded-2xl border border-white/[0.18] bg-[#000000] lg:grid-cols-12"
        >
          <div className="flex min-w-0 flex-col justify-between gap-6 border-b border-white/[0.18] p-5 sm:p-10 lg:col-span-7 lg:border-b-0 lg:border-r">
            <div>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <span className="font-mono text-xs font-semibold text-[#10B981]">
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
                      className="min-h-[36px] cursor-pointer whitespace-nowrap rounded-lg border border-white/[0.16] bg-[#161412] px-3 py-1.5 text-xs font-medium text-[#D6D3D1] transition-colors hover:bg-[#1C1917] hover:text-white"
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
                  className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-white/[0.20] bg-[#161412] px-4 py-3 font-mono text-xs text-white placeholder:text-[#A8A29E] focus:border-[#10B981] focus:outline-none"
                  placeholder="Enter any test key..."
                />
                <button
                  type="button"
                  onClick={() => void runBrowserEncryption(secretInput)}
                  disabled={encrypting}
                  className="min-h-[44px] w-full shrink-0 cursor-pointer whitespace-nowrap rounded-xl bg-[#10B981] px-5 py-3 text-xs font-bold text-black transition-colors hover:bg-[#059669] disabled:cursor-default disabled:opacity-70 sm:w-auto"
                >
                  {encrypting ? 'Encrypting...' : 'Encrypt in Browser'}
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="min-w-0 rounded-xl border border-white/[0.16] bg-[#161412] p-4">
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

                <div className="min-w-0 rounded-xl border border-white/[0.16] bg-[#161412] p-4">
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

            <div className="flex min-w-0 flex-col justify-between gap-2 rounded-xl border border-white/[0.14] bg-[#1C1917] p-4 text-xs sm:flex-row sm:items-center">
              <span className="text-[#D6D3D1]">
                Share links keep keys in the URL fragment (never sent to server):
              </span>
              <code className="break-all font-mono text-white sm:truncate">
                kylrix.space/s/9a4f#{cipherPreview.fragmentKey}
              </code>
            </div>
          </div>

          <div className="flex min-w-0 flex-col justify-between gap-8 p-5 sm:p-10 lg:col-span-5">
            <div>
              <p className="mb-3 font-mono text-xs font-semibold text-[#10B981]">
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
          <article className="flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-white/[0.18] bg-[#000000]">
            <div className="border-b border-white/[0.18] bg-[#161412] p-5 sm:p-6">
              <div className="divide-y divide-white/[0.14] rounded-xl border border-white/[0.16] bg-[#000000]">
                {SYNC_LAYERS.map((item) => (
                  <div
                    key={item.layer}
                    className="flex flex-col justify-between gap-1 px-4 py-3 text-xs sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <span className="mr-2 font-mono font-semibold text-[#6366F1]">
                        {item.layer}
                      </span>
                      <span className="text-[#D6D3D1]">{item.detail}</span>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-[#A8A29E]">
                      {item.tag}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-1 flex-col justify-between gap-6 p-5 sm:p-8">
              <div>
                <p className="mb-2.5 font-mono text-xs font-semibold text-[#6366F1]">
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

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-white/[0.14] pt-4 text-xs text-[#A8A29E]">
                <span>Local RxDB + SQLite</span>
                <span aria-hidden="true">·</span>
                <span>Realtime Cloudflare Relay</span>
                <span aria-hidden="true">·</span>
                <span>Tombstone Sync</span>
              </div>
            </div>
          </article>

          <article className="flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-white/[0.18] bg-[#000000]">
            <div className="border-b border-white/[0.18] bg-[#161412] p-5 sm:p-6">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {DEPLOY_MODES.map((mode) => (
                  <div
                    key={mode.title}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-white/[0.16] bg-[#000000] p-4"
                  >
                    <div>
                      <p className="mb-1 font-mono text-xs font-semibold text-[#F59E0B]">
                        {mode.title}
                      </p>
                      <p className="text-xs leading-relaxed text-white">{mode.stack}</p>
                    </div>
                    <p className="border-t border-white/[0.12] pt-2 font-mono text-[11px] text-[#A8A29E]">
                      {mode.note}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-1 flex-col justify-between gap-6 p-5 sm:p-8">
              <div>
                <p className="mb-2.5 font-mono text-xs font-semibold text-[#F59E0B]">
                  03. Full Data Sovereignty
                </p>
                <h3 className="mb-3 font-display text-xl font-bold tracking-tight text-balance text-white sm:text-2xl">
                  Run on kylrix.space or boot one container on your own metal.
                </h3>
                <p className="text-sm leading-relaxed text-[#D6D3D1] sm:text-base">
                  No sprawling microservice fleet—no Redis, MariaDB, or vendor lock-in. Deploy one
                  container with a single SQLite file or opt into{' '}
                  <code className="font-mono text-white">sqld</code> and automatic Caddy HTTPS.
                  Export everything anytime as JSON, Markdown, or encrypted HTML.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-white/[0.14] pt-4 text-xs text-[#A8A29E]">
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
