import { useState } from 'react'
import { Check, Copy, Sparkles } from 'lucide-react'
import type { LandingPlan } from './PricingSection'
import {
  SidebarCard,
  SidebarFrame,
  SidebarGhostButton,
  SidebarLabel,
  SidebarPrimaryButton,
} from '../sidebar/SidebarChrome'

const CLI_SNIPPET = `npm install -g @kylrix/cli\nkylrix login\nkylrix setup --agent`
const DOCKER_SNIPPET = `docker run -d --name kylrix -p 5003:3000 \\\n  -v kylrix-data:/app/data \\\n  -e BETTER_AUTH_SECRET=$(openssl rand -hex 32) \\\n  ghcr.io/kylrix/kylrix:latest`

const CLOUD_PLANS: { id: 'free' | 'pro' | 'teams'; label: string; meta: string }[] = [
  { id: 'free', label: 'Free', meta: '$0' },
  { id: 'pro', label: 'Pro', meta: '$12/mo' },
  { id: 'teams', label: 'Teams', meta: '$60/mo' },
]

export function GetStartedSidebar({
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
        <Check className="h-3.5 w-3.5 text-white" />
        <span>Copied</span>
      </>
    ) : (
      <>
        <Copy className="h-3.5 w-3.5" />
        <span>Copy</span>
      </>
    )

  return (
    <SidebarFrame
      icon={<Sparkles size={15} />}
      title="Initialize Workspace"
      subtitle="Secrets + memory for terminal agents"
      onClose={onClose}
      footer={
        mode === 'cloud' ? (
          <>
            <SidebarPrimaryButton
              onClick={() => onContinue(selectedPlan)}
              className="min-h-[44px] w-full"
            >
              Continue with {selectedPlan.charAt(0).toUpperCase() + selectedPlan.slice(1)} Workspace
            </SidebarPrimaryButton>
            <p className="text-[11px] leading-relaxed text-white">
              Sign in with your email or a passkey to create the workspace. Set a master password
              or passkey to make your vault self-custodial and zero-knowledge; until then, managed
              unlock keeps it usable and can be unwrapped by the server.
            </p>
          </>
        ) : undefined
      }
      bodyClassName="space-y-4 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      <div className="grid grid-cols-2 gap-1.5 rounded-[18px] border border-white/[0.14] bg-[var(--ob-canvas)] p-1">
        <button
          type="button"
          onClick={() => setMode('cloud')}
          className={`min-h-[44px] cursor-pointer rounded-xl border px-2 py-2 text-[11px] font-semibold leading-tight transition-colors ${
            mode === 'cloud'
              ? 'border-transparent bg-[#6366F1] text-[var(--ob-on-primary)]'
              : 'border-white/[0.12] bg-[var(--ob-surface)] text-white hover:border-white/30'
          }`}
        >
          Cloud + MCP Quickstart
        </button>
        <button
          type="button"
          onClick={() => setMode('selfhost')}
          className={`min-h-[44px] cursor-pointer rounded-xl border px-2 py-2 text-[11px] font-semibold leading-tight transition-colors ${
            mode === 'selfhost'
              ? 'border-transparent bg-[#F59E0B] text-[var(--ob-on-tone-fill)]'
              : 'border-white/[0.12] bg-[var(--ob-surface)] text-white hover:border-white/30'
          }`}
        >
          Self-Host on Docker
        </button>
      </div>

      {mode === 'cloud' ? (
        <>
          <SidebarCard className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <SidebarLabel>Connect with MCP</SidebarLabel>
              <div className="flex shrink-0 items-center gap-1.5">
                <span className="rounded-md border border-[#10B981]/40 bg-[var(--ob-surface)] px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.1em] text-white">
                  Recommended
                </span>
                <SidebarGhostButton
                  onClick={() => void copy('sidebar-mcp', mcpUri)}
                  className="min-h-[36px]"
                >
                  {copiedLabel('sidebar-mcp')}
                </SidebarGhostButton>
              </div>
            </div>
            <pre className="select-text overflow-x-auto whitespace-pre-wrap break-all rounded-lg border border-white/[0.08] bg-[var(--ob-surface)] p-2.5 font-mono text-[11px] leading-relaxed text-white">
              {mcpUri}
            </pre>
            <p className="text-[11px] leading-relaxed text-white">
              Paste into Claude Code, Codex, Cursor, or any MCP client. OAuth opens in your browser
              on first connect — no install or token needed.
            </p>
          </SidebarCard>

          <SidebarCard className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <SidebarLabel>Optional: CLI setup</SidebarLabel>
              <SidebarGhostButton
                onClick={() => void copy('sidebar-cli', CLI_SNIPPET)}
                className="min-h-[36px]"
              >
                {copiedLabel('sidebar-cli')}
              </SidebarGhostButton>
            </div>
            <pre className="select-text overflow-x-auto whitespace-pre-wrap break-words rounded-lg border border-white/[0.08] bg-[var(--ob-surface)] p-2.5 font-mono text-[11px] leading-relaxed text-white">
              {CLI_SNIPPET}
            </pre>
          </SidebarCard>

          <SidebarCard className="space-y-2.5">
            <SidebarLabel>Workspace Plan</SidebarLabel>
            <div className="grid grid-cols-3 gap-1.5">
              {CLOUD_PLANS.map((tier) => (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() => setSelectedPlan(tier.id)}
                  className={`flex min-h-[48px] cursor-pointer flex-col items-center justify-center rounded-xl border px-2 py-2 text-center transition-colors ${
                    selectedPlan === tier.id
                      ? 'border-[#6366F1] bg-[var(--ob-surface)] text-white'
                      : 'border-white/[0.14] bg-[var(--ob-surface)] text-white hover:border-white/[0.24]'
                  }`}
                >
                  <span className="text-xs font-bold">{tier.label}</span>
                  <span className="font-mono text-[9px] text-white">{tier.meta}</span>
                </button>
              ))}
            </div>
          </SidebarCard>
        </>
      ) : (
        <>
          <SidebarCard className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <SidebarLabel>Single-Container Docker Boot</SidebarLabel>
              <SidebarGhostButton
                onClick={() => void copy('sidebar-docker', DOCKER_SNIPPET)}
                className="min-h-[36px]"
              >
                {copiedLabel('sidebar-docker')}
              </SidebarGhostButton>
            </div>
            <pre className="select-text overflow-x-auto whitespace-pre-wrap break-words rounded-lg border border-white/[0.08] bg-[var(--ob-surface)] p-2.5 font-mono text-[11px] leading-relaxed text-white">
              {DOCKER_SNIPPET}
            </pre>
          </SidebarCard>

          <SidebarCard className="space-y-2 text-xs leading-relaxed text-white">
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
            <p className="border-t border-white/[0.12] pt-2 text-white">
              Full walkthrough lives in the docs under Self-Hosting.
            </p>
          </SidebarCard>
        </>
      )}
    </SidebarFrame>
  )
}
