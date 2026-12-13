import { createFileRoute, Link } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { Logo } from '../components/brand/Logo'

type LegalSection = {
  id: string
  title: string
  body: ReactNode
}

function Em({ children }: { children: ReactNode }) {
  return <strong className="font-semibold text-[var(--ob-text-strong)]">{children}</strong>
}

const SECTIONS: LegalSection[] = [
  {
    id: 'card-payments',
    title: '1. Card payments',
    body: (
      <p>
        {'Card payments are processed by '}
        <Em>Kelviq</Em>
        {', which acts as the merchant of record for those transactions. If you believe you were charged in error, or you are unsatisfied with a paid plan, contact us within 14 days of the charge at '}
        <a href="mailto:support@kylrix.space" className="text-[var(--ob-primary)] underline-offset-2 hover:underline">
          support@kylrix.space
        </a>
        {' with your receipt or order ID. Approved refunds are returned to the original card within 5–10 business days.'}
      </p>
    ),
  },
  {
    id: 'crypto-payments',
    title: '2. Crypto payments',
    body: (
      <p>
        {'Cryptocurrency payments are processed by '}
        <Em>BlockBee</Em>
        {'. Blockchain transactions are irreversible: once a crypto payment is confirmed, it cannot be reversed, recalled or charged back. Crypto payments are therefore final and non-refundable, except where a refund is required by applicable law.'}
      </p>
    ),
  },
  {
    id: 'sponsorships',
    title: '3. Sponsorships',
    body: (
      <p>
        {'Sponsorships are voluntary one-time contributions that support open-source development. They are not purchases of a paid plan and are non-refundable, except in the case of a duplicate or erroneous charge.'}
      </p>
    ),
  },
  {
    id: 'cancellations',
    title: '4. Cancellations',
    body: (
      <p>
        {'You can cancel a subscription at any time from your account settings. Cancellation stops future renewals; access continues until the end of the current billing period. Partial periods are not refunded unless required by law.'}
      </p>
    ),
  },
  {
    id: 'chargebacks',
    title: '5. Chargebacks',
    body: (
      <p>
        {'Please contact us before initiating a chargeback so we can resolve the issue directly. Accounts with unpaid chargebacks may be suspended while the dispute is reviewed.'}
      </p>
    ),
  },
]

export const Route = createFileRoute('/refund-policy')({
  head: () => ({ meta: [{ title: 'Refunds · Kylrix' }] }),
  component: RefundPolicyPage,
})

function LegalFooter({ current }: { current: 'privacy' | 'terms' | 'refund' }) {
  return (
    <nav
      className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[var(--ob-text-subtle)]"
      aria-label="Legal"
    >
      {current !== 'terms' && (
        <Link to="/terms-of-service" className="transition-colors hover:text-[var(--ob-text)]">
          Terms of Service
        </Link>
      )}
      {current !== 'privacy' && (
        <Link to="/privacy-policy" className="transition-colors hover:text-[var(--ob-text)]">
          Privacy Policy
        </Link>
      )}
      {current !== 'refund' && (
        <Link to="/refund-policy" className="transition-colors hover:text-[var(--ob-text)]">
          Refund Policy
        </Link>
      )}
      <Link to="/pricing" className="transition-colors hover:text-[var(--ob-text)]">
        Plans &amp; Pricing
      </Link>
      <a href="mailto:support@kylrix.space" className="transition-colors hover:text-[var(--ob-text)]">
        Contact support
      </a>
    </nav>
  )
}

function RefundPolicyPage() {
  return (
    <div className="min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]">
      <header className="border-b border-[var(--ob-border)] bg-[var(--ob-panel)]">
        <div className="mx-auto flex h-16 w-full max-w-3xl items-center justify-between px-4 sm:px-6">
          <Logo size={28} to="/" />
          <div className="flex items-center gap-2">
            <Link
              to="/docs"
              className="rounded-xl px-3 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
            >
              Docs
            </Link>
            <Link
              to="/pricing"
              className="rounded-xl px-3 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
            >
              Pricing
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
        <Link
          to="/pricing"
          className="mb-8 inline-flex items-center gap-2 text-xs text-[var(--ob-text-subtle)] transition-colors hover:text-[var(--ob-text)]"
        >
          <ArrowLeft size={14} />
          Back to plans &amp; pricing
        </Link>

        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--ob-primary)]">
          Legal
        </p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-[var(--ob-text-strong)] sm:text-4xl">
          Refund Policy
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-[var(--ob-text-muted)] sm:text-base sm:leading-7">
          Last updated: December 2026. This policy applies to paid plans and sponsorships purchased
          through Kylrix.
        </p>

        <div className="mt-8 flex flex-col gap-4">
          {SECTIONS.map((section) => (
            <section
              key={section.id}
              id={section.id}
              className="scroll-mt-24 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6"
            >
              <h2 className="text-base font-semibold text-[var(--ob-text-strong)]">{section.title}</h2>
              <div className="mt-3 flex flex-col gap-3 text-sm leading-6 text-[var(--ob-text-muted)]">
                {section.body}
              </div>
            </section>
          ))}
        </div>

        <footer className="mt-10 border-t border-[var(--ob-border)] pt-6">
          <LegalFooter current="refund" />
        </footer>
      </main>
    </div>
  )
}
