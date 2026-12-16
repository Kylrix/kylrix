import { Link } from '@tanstack/react-router'
import { ArrowRight } from 'lucide-react'

export function LandingFooter({ onGetStarted }: { onGetStarted: () => void }) {
  return (
    <footer className="bg-[#161412]">
      <div className="mx-auto max-w-[1280px] border-b border-white/[0.18] px-4 py-12 sm:px-6 sm:py-16 lg:py-24">
        <div className="flex flex-col justify-between gap-8 rounded-2xl border border-white/[0.20] bg-[#000000] p-6 sm:p-12 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <h2
              className="mb-3 font-display font-bold tracking-tight text-balance text-white"
              style={{ fontSize: 'clamp(1.6rem, 3vw, 2.5rem)', lineHeight: 1.1 }}
            >
              Give your agents persistent memory without handing over your secrets.
            </h2>
            <p className="text-sm text-[#D6D3D1] sm:text-base">
              Connect Claude Code, Cursor, or VS Code in one command, or run Kylrix in a single
              self-hosted container.
            </p>
          </div>

          <button
            type="button"
            onClick={onGetStarted}
            className="inline-flex min-h-[48px] w-full shrink-0 cursor-pointer items-center justify-center gap-2.5 self-start whitespace-nowrap rounded-xl bg-[#6366F1] px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-[#4F46E5] sm:w-auto lg:self-center"
          >
            <span>Start Free Workspace</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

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
