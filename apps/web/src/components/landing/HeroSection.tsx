import { useState } from 'react'
import { ArrowRight, Check, Copy, Terminal } from 'lucide-react'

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
    title: 'Zero-downtime sqld backups',
    state: 'Synced',
    color: 'var(--ob-tone-indigo)',
  },
]

export function HeroSection({ onGetStarted }: { onGetStarted: () => void }) {
  const [copiedCli, setCopiedCli] = useState(false)

  const copyCli = async () => {
    try {
      await navigator.clipboard.writeText('npm install -g @kylrix/cli')
    } catch {
      // clipboard can be blocked; the command is still visible to copy manually
    }
    setCopiedCli(true)
    window.setTimeout(() => setCopiedCli(false), 1800)
  }

  return (
    <section className="border-b border-white/[0.18]">
      <div className="mx-auto max-w-[1280px] px-4 pb-14 pt-12 sm:px-6 sm:pb-20 sm:pt-20 lg:pb-24 lg:pt-28">
        <div className="landing-rise mx-auto max-w-4xl text-center">
          <p className="mb-5 inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs font-medium text-[#A8A29E] sm:mb-6 sm:text-sm">
            <span>Local-First Workspace</span>
            <span aria-hidden="true" className="text-white/30">
              ·
            </span>
            <span>Zero-Knowledge Vault</span>
            <span aria-hidden="true" className="text-white/30">
              ·
            </span>
            <span>Native MCP Bridge</span>
          </p>

          <h1
            className="mb-5 font-display font-bold tracking-tight text-balance text-white sm:mb-6"
            style={{ fontSize: 'clamp(2.15rem, 5.2vw, 4.75rem)', lineHeight: 1.03 }}
          >
            Zero-knowledge secrets and persistent memory for agents.
          </h1>

          <p className="mx-auto mb-8 max-w-2xl text-sm leading-relaxed text-[#D6D3D1] sm:mb-10 sm:text-lg">
            One local-first workspace for your notes, workflows, and encrypted
            credentials—ready for Claude Code, Cursor, and VS Code without ever exposing plaintext
            keys.
          </p>

          <div className="mb-6 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={onGetStarted}
              className="inline-flex min-h-[48px] w-full shrink-0 cursor-pointer items-center justify-center gap-2.5 whitespace-nowrap rounded-xl bg-[#6366F1] px-7 py-3.5 text-sm font-semibold text-white transition-all duration-150 hover:bg-[#4F46E5] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:w-auto"
            >
              <span>Start Free Workspace</span>
              <ArrowRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={copyCli}
              aria-label="Copy CLI install command"
              className="inline-flex min-h-[48px] w-full min-w-0 cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/[0.20] bg-[#000000] px-4 py-3.5 text-sm text-white transition-colors duration-150 hover:bg-[#1C1917] sm:w-auto sm:justify-center sm:px-5"
            >
              <span className="inline-flex min-w-0 items-center gap-2.5">
                <Terminal className="h-4 w-4 shrink-0 text-[#10B981]" />
                <code className="truncate font-mono text-xs text-white sm:text-sm">
                  npm install -g @kylrix/cli
                </code>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 border-l border-white/[0.16] pl-2.5 text-xs font-medium text-[#D6D3D1]">
                {copiedCli ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#10B981]" />
                    <span className="text-[#10B981]">Copied</span>
                  </>
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </span>
            </button>
          </div>

          <p className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xs text-[#A8A29E]">
            <span>Works with Claude Code</span>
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

        <div className="landing-rise landing-rise-late mx-auto mt-10 max-w-5xl overflow-hidden rounded-2xl border border-white/[0.18] bg-[#000000] sm:mt-14 lg:mt-16">
          <div className="flex items-center justify-between gap-4 border-b border-white/[0.16] bg-[#1C1917] px-5 py-3 text-xs">
            <span className="font-mono font-semibold text-white">kylrix · workspace</span>
            <span className="truncate font-mono text-[#A8A29E]">
              One schema across CLI, MCP, Web &amp; VS Code
            </span>
          </div>

          <div className="grid grid-cols-1 divide-y divide-white/[0.16] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
            <div className="flex min-w-0 flex-col justify-between gap-5 p-5 sm:p-7 lg:col-span-5">
              <div>
                <p className="mb-3 text-xs font-medium text-[#A8A29E]">
                  Credential-free agent setup
                </p>
                <pre className="overflow-x-auto font-mono text-xs leading-7 text-[#D6D3D1] sm:text-[13px]">
                  <span className="text-[#A8A29E]">$ </span>
                  <span className="text-white">npm install -g @kylrix/cli</span>
                  {'\n'}
                  <span className="text-[#A8A29E]">$ </span>
                  <span className="text-white">kylrix login</span>
                  {'\n'}
                  <span className="text-[#A8A29E]">$ </span>
                  <span className="text-white">kylrix setup agent</span>
                  {'\n'}
                  <span className="text-[#10B981]">Linked Claude Code, Cursor &amp; VS Code</span>
                </pre>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-white/[0.12] pt-4 text-xs">
                <span className="text-[#A8A29E]">Config written to disk</span>
                <span className="font-mono text-white">0 raw tokens</span>
              </div>
            </div>

            <div className="min-w-0 p-5 sm:p-7 lg:col-span-7">
              <div className="mb-3 flex items-center justify-between gap-4 text-xs">
                <span className="font-medium text-[#A8A29E]">Human-owned workspace rows</span>
                <span className="font-mono text-[#D6D3D1]">Local SQLite + Sync</span>
              </div>

              <div className="divide-y divide-white/[0.12] border-y border-white/[0.14]">
                {PREVIEW_ROWS.map((row) => (
                  <div
                    key={row.title}
                    className="grid grid-cols-12 items-center gap-2 py-3 text-xs"
                  >
                    <span className="col-span-4 truncate font-mono text-[#A8A29E] sm:col-span-3">
                      {row.table}
                    </span>
                    <span className="col-span-5 truncate font-medium text-white sm:col-span-6">
                      {row.title}
                    </span>
                    <span
                      className="col-span-3 truncate text-right font-mono font-semibold"
                      style={{ color: row.color }}
                    >
                      {row.state}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 divide-y divide-white/[0.14] border-t border-white/[0.16] bg-[#000000] text-xs sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <div className="flex items-center justify-between px-5 py-3.5 sm:justify-start sm:gap-2.5 sm:px-6 sm:py-4">
              <span className="font-mono font-semibold text-[#10B981]">
                Argon2id + AES-256-GCM
              </span>
              <span className="text-[#A8A29E]">Client-side vault</span>
            </div>
            <div className="flex items-center justify-between px-5 py-3.5 sm:justify-center sm:gap-2.5 sm:px-6 sm:py-4">
              <span className="font-mono font-semibold text-[#6366F1]">0 Raw Keys on Disk</span>
              <span className="text-[#A8A29E]">Tokenless MCP bridge</span>
            </div>
            <div className="flex items-center justify-between px-5 py-3.5 sm:justify-end sm:gap-2.5 sm:px-6 sm:py-4">
              <span className="font-mono font-semibold text-[#F59E0B]">
                1 Container Self-Host
              </span>
              <span className="text-[#A8A29E]">SQLite or sqld</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
