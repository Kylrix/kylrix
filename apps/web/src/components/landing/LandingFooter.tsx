import { Link } from '@tanstack/react-router'
import { ArrowRight } from 'lucide-react'

export function LandingFooter({ onGetStarted }: { onGetStarted: () => void }) {
  return (
    <footer className="relative overflow-hidden bg-[#161412]">
      <div className="mx-auto max-w-[1280px] px-4 py-12 sm:px-6 sm:py-16 lg:py-24">
        <div className="landing-footer-cta flex flex-col justify-between gap-8 rounded-3xl border border-white/[0.14] bg-[#000000] p-6 shadow-[0_40px_120px_-60px_rgba(99,102,241,0.5)] sm:p-12 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <p className="mb-3 inline-flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[#A8A29E]">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#10B981] shadow-[0_0_14px_rgba(16,185,129,0.9)]" />
              Your workspace, your keys
            </p>
            <h2
              className="mb-3 font-display font-bold tracking-tight text-balance text-white"
              style={{ fontSize: 'clamp(1.65rem, 3.2vw, 2.65rem)', lineHeight: 1.08 }}
            >
              Give your agents persistent memory without{' '}
              <span className="landing-gradient-text">handing over your secrets.</span>
            </h2>
            <p className="text-sm leading-relaxed text-[#D6D3D1] sm:text-base">
              Connect Claude Code, Cursor, or VS Code in one command, or run Kylrix in a single
              self-hosted container.
            </p>
          </div>

          <button
            type="button"
            onClick={onGetStarted}
            className="landing-cta inline-flex min-h-[48px] w-full shrink-0 cursor-pointer items-center justify-center gap-2.5 self-start whitespace-nowrap rounded-xl px-6 py-3.5 text-sm font-semibold text-white transition-all hover:-translate-y-0.5 sm:w-auto lg:self-center"
          >
            <span>Start Free Workspace</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="landing-section-line mx-auto max-w-[1280px] opacity-60" aria-hidden="true" />

      <div className="mx-auto flex max-w-[1280px] flex-col items-start justify-between gap-6 px-4 py-8 text-xs text-[#A8A29E] sm:flex-row sm:items-center sm:px-6 sm:py-10">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="font-display text-sm font-bold text-white">Kylrix</span>
          <span aria-hidden="true">·</span>
          <span>Zero-knowledge secrets and persistent memory for agents</span>
          <span aria-hidden="true">·</span>
          <span>AGPL-3.0</span>
        </div>

        <nav
          aria-label="Footer navigation"
          className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[#D6D3D1]"
        >
          <a href="#architecture" className="py-1.5 transition-colors hover:text-white">
            Architecture
          </a>
          <a href="#vault" className="py-1.5 transition-colors hover:text-white">
            Vault
          </a>
          <a href="#agents" className="py-1.5 transition-colors hover:text-white">
            Agents &amp; MCP
          </a>
          <a href="#self-host" className="py-1.5 transition-colors hover:text-white">
            Self-Host
          </a>
          <a href="#pricing" className="py-1.5 transition-colors hover:text-white">
            Pricing
          </a>
          <Link to="/privacy-policy" className="py-1.5 transition-colors hover:text-white">
            Privacy Policy
          </Link>
          <Link to="/terms-of-service" className="py-1.5 transition-colors hover:text-white">
            Terms of Service
          </Link>
        </nav>
      </div>
    </footer>
  )
}
