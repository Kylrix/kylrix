import { Link } from '@tanstack/react-router'
import { ArrowRight } from 'lucide-react'

export function LandingFooter({ onGetStarted }: { onGetStarted: () => void }) {
  return (
    <footer className="relative overflow-hidden bg-[#161412]">
      <div className="mx-auto max-w-[1280px] px-4 py-14 sm:px-6 sm:py-16 lg:py-24">
        <div className="landing-footer-cta flex flex-col justify-between gap-6 rounded-3xl border border-[var(--ob-border)] bg-[#000000] p-5 shadow-[0_40px_120px_-60px_rgba(99,102,241,0.5)] sm:gap-8 sm:p-12 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <p className="mb-3 inline-flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--landing-ink-muted)]">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#10B981] shadow-[0_0_14px_rgba(16,185,129,0.9)]" />
              Agent-isolated secrets · Persistent memory
            </p>
            <h2
              className="mb-3 font-display font-bold tracking-tight text-balance text-white"
              style={{ fontSize: 'clamp(1.65rem, 3.2vw, 2.65rem)', lineHeight: 1.08 }}
            >
              Give your agents persistent memory without{' '}
              <span className="landing-gradient-text">handing over your secrets.</span>
            </h2>
            <p className="text-sm leading-relaxed text-[var(--landing-ink-body)] sm:text-base">
              Connect Claude Code, Codex, Cursor, or VS Code to one hosted MCP endpoint for shared
              memory and personal-key secrets—or run Kylrix in a single self-hosted container.
            </p>
          </div>

          <button
            type="button"
            onClick={onGetStarted}
            className="landing-cta inline-flex min-h-[44px] w-auto shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap self-start rounded-xl px-5 py-2.5 text-[13px] font-semibold text-white transition-all hover:-translate-y-0.5 sm:min-h-[48px] sm:gap-2.5 sm:px-6 sm:py-3.5 sm:text-sm lg:self-center"
          >
            <span>Start Free Workspace</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="landing-section-line mx-auto max-w-[1280px] opacity-60" aria-hidden="true" />

      <div className="mx-auto flex max-w-[1280px] flex-col items-start justify-between gap-5 px-4 py-8 text-xs text-[var(--landing-ink-muted)] sm:flex-row sm:items-center sm:gap-6 sm:px-6 sm:py-10">
        <div className="flex flex-col gap-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4 sm:gap-y-2">
          <span className="font-display text-sm font-bold text-white">Kylrix</span>
          <span aria-hidden="true" className="hidden sm:inline">
            ·
          </span>
          <span>Agent-isolated secrets and persistent memory for agents</span>
          <span aria-hidden="true" className="hidden sm:inline">
            ·
          </span>
          <span>AGPL-3.0</span>
        </div>

        <nav
          aria-label="Footer navigation"
          className="flex flex-wrap items-center gap-x-4 gap-y-0 text-[var(--landing-ink-body)] sm:gap-x-6"
        >
          <a href="#architecture" className="inline-flex min-h-[40px] items-center transition-colors hover:text-white">
            Architecture
          </a>
          <a href="#vault" className="inline-flex min-h-[40px] items-center transition-colors hover:text-white">
            Vault
          </a>
          <a href="#agents" className="inline-flex min-h-[40px] items-center transition-colors hover:text-white">
            Agents &amp; MCP
          </a>
          <a href="#self-host" className="inline-flex min-h-[40px] items-center transition-colors hover:text-white">
            Self-Host
          </a>
          <a href="#pricing" className="inline-flex min-h-[40px] items-center transition-colors hover:text-white">
            Pricing
          </a>
          <Link to="/privacy-policy" className="inline-flex min-h-[40px] items-center transition-colors hover:text-white">
            Privacy Policy
          </Link>
          <Link to="/terms-of-service" className="inline-flex min-h-[40px] items-center transition-colors hover:text-white">
            Terms of Service
          </Link>
          <a
            href="https://snyk.io/"
            className="inline-flex min-h-[40px] items-center transition-colors hover:text-white"
          >
            Security by Snyk
          </a>
        </nav>
      </div>
    </footer>
  )
}
