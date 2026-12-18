import { useEffect, useState } from 'react'
import { Check, Copy, Globe, Terminal, X } from 'lucide-react'
import type { LandingPlan } from './PricingSection'

const CLI_SNIPPET = `npm install -g @kylrix/cli\nkylrix login\nkylrix setup --agent`
const DOCKER_SNIPPET = `docker run -d --name kylrix -p 5003:3000 \\\n  -v kylrix-data:/app/data \\\n  -e BETTER_AUTH_SECRET=$(openssl rand -hex 32) \\\n  ghcr.io/kylrix/kylrix:latest`

const CLOUD_PLANS: { id: 'free' | 'pro' | 'teams'; label: string }[] = [
  { id: 'free', label: 'Free ($0)' },
  { id: 'pro', label: 'Pro ($12/mo)' },
  { id: 'teams', label: 'Teams ($60/mo · 5 seats incl. owner)' },
]

export function GetStartedModal({
  initialPlan,
  mcpUri,
  onClose,
  onContinue,
}: {
  initialPlan: LandingPlan
  mcpUri: string
  onClose: () => void
  onContinue: (plan: 'free' | 'pro' | 'teams') => void
}) {
  const [mode, setMode] = useState<'cloud' | 'selfhost'>(
    initialPlan === 'selfhost' ? 'selfhost' : 'cloud',
  )
  const [selectedPlan, setSelectedPlan] = useState<'free' | 'pro' | 'teams'>(
    initialPlan === 'selfhost' ? 'free' : initialPlan,
  )
  const [copiedId, setCopiedId] = useState<string | null>(null)

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [onClose])

  const copy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      // clipboard can be blocked; the snippet is still visible to copy manually
    }
    setCopiedId(id)
    window.setTimeout(() => setCopiedId(null), 1800)
  }

  const copiedLabel = (id: string) =>
    copiedId === id ? (
      <>
        <Check className="h-3.5 w-3.5 text-[#10B981]" />
        <span>Copied</span>
      </>
    ) : (
      <>
        <Copy className="h-3.5 w-3.5" />
        <span>Copy</span>
      </>
    )

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="kylrix-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/85 p-0 sm:items-center sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="landing-card max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-t-3xl border-t border-white/[0.18] bg-[#161412] shadow-[0_40px_120px_-30px_rgba(99,102,241,0.6)] sm:rounded-3xl sm:border">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-white/[0.12] bg-[#000000] px-5 py-4 sm:px-6">
          <h2
            id="kylrix-modal-title"
            className="font-display text-base font-bold text-white sm:text-lg"
          >
            Initialize Your Kylrix Workspace
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close setup dialog"
            className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/[0.16] bg-[#1C1917] text-white hover:bg-[#292524] sm:h-9 sm:w-9"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-6 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:space-y-6 sm:p-6">
          <div className="landing-card grid grid-cols-2 gap-1.5 rounded-xl border border-white/[0.12] bg-[#000000] p-1">
            <button
              type="button"
              onClick={() => setMode('cloud')}
              className={`min-h-[40px] cursor-pointer rounded-lg px-2 py-1.5 text-[11px] font-semibold leading-tight transition-colors sm:min-h-0 sm:px-3 sm:py-2 sm:text-xs ${
                mode === 'cloud' ? 'landing-cta text-white' : 'text-[#D6D3D1] hover:text-white'
              }`}
            >
              Cloud + MCP Quickstart
            </button>
            <button
              type="button"
              onClick={() => setMode('selfhost')}
              className={`min-h-[40px] cursor-pointer rounded-lg px-2 py-1.5 text-[11px] font-semibold leading-tight transition-colors sm:min-h-0 sm:px-3 sm:py-2 sm:text-xs ${
                mode === 'selfhost' ? 'bg-[#F59E0B] text-black' : 'text-[#D6D3D1] hover:text-white'
              }`}
            >
              Self-Host on Docker
            </button>
          </div>

          {mode === 'cloud' ? (
            <>
              <div className="landing-code-block min-w-0 rounded-xl border border-white/[0.12] p-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2 text-xs font-semibold text-white">
                    <Globe className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                    <span className="truncate">Connect with MCP</span>
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="rounded-md border border-[#10B981]/40 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.1em] text-[#A7F3D0]">
                      Recommended
                    </span>
                    <button
                      type="button"
                      onClick={() => void copy('modal-mcp', mcpUri)}
                      className="landing-secondary-btn inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-white"
                    >
                      {copiedLabel('modal-mcp')}
                    </button>
                  </div>
                </div>
                <pre className="overflow-x-auto whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-white sm:text-xs">
                  {mcpUri}
                </pre>
                <p className="mt-2 text-[11px] leading-relaxed text-[#A8A29E]">
                  Paste into Claude Code, Codex, Cursor, or any MCP client. OAuth opens in your
                  browser on first connect — no install or token needed.
                </p>
              </div>

              <div className="landing-code-block min-w-0 rounded-xl border border-white/[0.12] p-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2 text-xs font-semibold text-[#D6D3D1]">
                    <Terminal className="h-3.5 w-3.5 shrink-0 text-[#A5B4FC]" />
                    <span className="truncate">Optional: CLI setup</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void copy('modal-cli', CLI_SNIPPET)}
                    className="landing-secondary-btn inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-white"
                  >
                    {copiedLabel('modal-cli')}
                  </button>
                </div>
                <pre className="overflow-x-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-[#D6D3D1] sm:text-xs">
                  {CLI_SNIPPET}
                </pre>
              </div>

              <div className="space-y-4">
                <div>
                  <span className="mb-2 block text-xs font-medium text-[#D6D3D1]">
                    Workspace Plan
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {CLOUD_PLANS.map((tier) => (
                      <button
                        key={tier.id}
                        type="button"
                        onClick={() => setSelectedPlan(tier.id)}
                        className={`min-h-[40px] cursor-pointer rounded-lg border px-1.5 py-2 text-[10px] font-semibold leading-tight transition-colors sm:min-h-0 sm:px-3 sm:py-2 sm:text-xs ${
                          selectedPlan === tier.id
                            ? 'border-[#6366F1] bg-[#1C1917] text-white'
                            : 'border-white/[0.16] bg-[#000000] text-[#A8A29E] hover:text-white'
                        }`}
                      >
                        {tier.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onContinue(selectedPlan)}
                  className="landing-cta min-h-[44px] w-auto cursor-pointer self-start rounded-xl px-5 py-2.5 text-[13px] font-semibold text-white transition-all hover:-translate-y-0.5 sm:min-h-[48px] sm:py-3 sm:text-sm"
                >
                  Continue with {selectedPlan.charAt(0).toUpperCase() + selectedPlan.slice(1)}{' '}
                  Workspace
                </button>
                <p className="text-xs leading-relaxed text-[#A8A29E]">
                  Sign in with your email or a passkey to create the workspace. Your encryption key
                  is derived on this device and never leaves it.
                </p>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div className="landing-code-block min-w-0 rounded-xl border border-white/[0.12] p-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-[#FBBF24]">
                    Single-Container Docker Boot
                  </span>
                  <button
                    type="button"
                    onClick={() => void copy('modal-docker', DOCKER_SNIPPET)}
                    className="landing-secondary-btn inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-white"
                  >
                    {copiedLabel('modal-docker')}
                  </button>
                </div>
                <pre className="overflow-x-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-[#D6D3D1] sm:text-xs">
                  {DOCKER_SNIPPET}
                </pre>
              </div>

              <div className="landing-card space-y-2 rounded-xl border border-white/[0.12] bg-[#000000] p-4 text-xs leading-relaxed text-[#D6D3D1]">
                <p>
                  1. Open{' '}
                  <code className="break-all font-mono text-white">http://localhost:5003</code> to
                  create your owner account and Master Encryption Key.
                </p>
                <p>
                  2. Point the CLI at your node with{' '}
                  <code className="break-all font-mono text-white">
                    kylrix login --url http://localhost:5003
                  </code>
                  .
                </p>
                <p className="border-t border-white/[0.12] pt-2 text-[#A8A29E]">
                  Full walkthrough lives in the docs under Self-Hosting.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
