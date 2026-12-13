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
    id: 'scope',
    title: '1. Scope: Cloud vs Self-Hosted',
    body: (
      <>
        <p>
          {'This Privacy Policy describes practices for the '}
          <Em>{'Kylrix hosted cloud service'}</Em>
          {' we operate.'}
        </p>
        <p>
          {'If you '}
          <Em>{'self-host'}</Em>
          {' Kylrix, you (or your organization) are the data controller for that instance. We do not receive, access, or process your self-hosted data unless you choose to connect to our cloud or send us support information. Self-hosted privacy practices are your responsibility; the software is provided as is with no warranty about privacy outcomes on your deployment.'}
        </p>
      </>
    ),
  },
  {
    id: 'collection',
    title: '2. What We Collect (Hosted Cloud)',
    body: (
      <>
        <p>{'Depending on how you use the hosted service, we may process:'}</p>
        <ul className="flex list-disc flex-col gap-1.5 pl-5">
          <li>
            <Em>{'Account data:'}</Em>
            {' username, authentication identifiers, session tokens, and optional email if you provide it for login or notifications'}
          </li>
          <li>
            <Em>{'Content you store:'}</Em>
            {' ideas, vault entries, messages, tasks, and other workspace data you create — stored to provide the service'}
          </li>
          <li>
            <Em>{'Usage and stability signals:'}</Em>
            {' anonymized crash reports, performance metrics, and diagnostic events required on our hosted platform'}
          </li>
          <li>
            <Em>{'Billing data:'}</Em>
            {' if you purchase paid features, payment-related records handled through our payment processors (we do not need to store full card numbers)'}
          </li>
          <li>
            <Em>{'Support communications:'}</Em>
            {' information you send when contacting us'}
          </li>
        </ul>
        <p>
          {'Social sharing in Kylrix is built around usernames — we do not require exposing email or phone numbers to collaborate.'}
        </p>
      </>
    ),
  },
  {
    id: 'use',
    title: '3. How We Use Data',
    body: (
      <>
        <p>{'We use collected information to:'}</p>
        <ul className="flex list-disc flex-col gap-1.5 pl-5">
          <li>{'Provide, maintain, and improve the hosted service'}</li>
          <li>{'Authenticate you and protect accounts from abuse'}</li>
          <li>{'Sync your workspace across devices'}</li>
          <li>{'Detect crashes, errors, and stability issues'}</li>
          <li>{'Process subscriptions or payments where applicable'}</li>
          <li>{'Respond to support requests and legal obligations'}</li>
        </ul>
        <p>
          {'We do not sell your personal data. We do not use your private vault or idea content for advertising.'}
        </p>
      </>
    ),
  },
  {
    id: 'diagnostics',
    title: '4. Diagnostics & Stability Metrics',
    body: (
      <>
        <p>
          {'Our hosted cloud requires basic anonymized stability and diagnostic signals so we can fix crashes and keep the service reliable. These signals are functional — not for ad targeting.'}
        </p>
        <p>
          <Em>{'Context recording:'}</Em>
          {' You can toggle workspace context recording in Settings. Turning it off limits Smart Action Workflow recording and playback.'}
        </p>
        <p>
          <Em>{'Core analytics on hosted:'}</Em>
          {' Crash and stability signals cannot be fully disabled on our cloud. For zero external telemetry, self-host an isolated copy and configure it to your requirements.'}
        </p>
      </>
    ),
  },
  {
    id: 'security',
    title: '5. Security & Encryption',
    body: (
      <>
        <p>
          {'We apply industry-standard measures to protect data in transit and at rest, including encryption for sensitive vault material where the product design provides it. No system is perfectly secure.'}
        </p>
        <p>
          <Em>{'You are responsible'}</Em>
          {' for your master password, passkeys, recovery codes, and device security. If you lose unlock credentials, we may be unable to recover encrypted data. Security features are provided as is without guarantee of absolute protection.'}
        </p>
      </>
    ),
  },
  {
    id: 'third-party',
    title: '6. Third-Party Services & Infrastructure',
    body: (
      <>
        <p>
          {'The hosted service relies on infrastructure and service providers (for example: hosting, database, authentication, email delivery, payment processing, and push notification bridges). Those providers process data only as needed to operate the service, under their own terms and security practices.'}
        </p>
        <p>
          {'Self-hosted operators choose their own providers and are responsible for reviewing those vendors.'}
        </p>
      </>
    ),
  },
  {
    id: 'retention',
    title: '7. Retention, Export & Deletion',
    body: (
      <>
        <p>
          {'We retain account and content data while your hosted account is active and as needed for legal, security, or backup purposes. You may export workspace data through built-in export tools where available.'}
        </p>
        <p>
          {'You may request account deletion on our hosted service. Deletion is irreversible for encrypted content if keys are lost. Some logs or billing records may be retained where required by law.'}
        </p>
      </>
    ),
  },
  {
    id: 'choices',
    title: '8. Your Choices & Rights',
    body: (
      <>
        <p>
          {'Depending on your location, you may have rights to access, correct, delete, or restrict processing of personal data. Contact us to submit a request. We may need to verify your identity before acting.'}
        </p>
        <p>
          {'Self-hosted users should exercise rights directly through their instance administrator (often yourself).'}
        </p>
      </>
    ),
  },
  {
    id: 'warranty',
    title: '9. No Warranty; Limitation of Liability',
    body: (
      <>
        <p>
          {'Privacy and security practices on both our '}
          <Em>{'hosted cloud'}</Em>
          {' and '}
          <Em>{'self-hosted software'}</Em>
          {' are provided '}
          <Em>{'as is'}</Em>
          {' and '}
          <Em>{'as available'}</Em>
          {', without warranties of any kind. We do not guarantee that data will never be lost, accessed improperly, or exposed due to bugs, misconfiguration, user error, or third-party failure.'}
        </p>
        <p>
          {'To the fullest extent permitted by law, we are not liable for privacy or security incidents arising from your use of Kylrix, including self-hosted deployments you operate. See our Terms of Service for full liability limits.'}
        </p>
      </>
    ),
  },
  {
    id: 'updates',
    title: '10. Children & Policy Updates',
    body: (
      <>
        <p>
          {'Kylrix is not directed at children under 13 (or the minimum age required in your country). We do not knowingly collect data from children.'}
        </p>
        <p>
          {'We may update this policy and will revise the date below. Continued use of the hosted service after updates means you accept the revised policy.'}
        </p>
      </>
    ),
  },
]

export const Route = createFileRoute('/privacy-policy')({
  head: () => ({ meta: [{ title: 'Privacy · Kylrix' }] }),
  component: PrivacyPolicyPage,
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

function PrivacyPolicyPage() {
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
          to="/"
          className="mb-8 inline-flex items-center gap-2 text-xs text-[var(--ob-text-subtle)] transition-colors hover:text-[var(--ob-text)]"
        >
          <ArrowLeft size={14} />
          Back home
        </Link>

        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--ob-primary)]">
          System integrity &amp; legal
        </p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-[var(--ob-text-strong)] sm:text-4xl">
          Privacy Policy
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-[var(--ob-text-muted)] sm:text-base sm:leading-7">
          How we handle data on our cloud service — and what changes when you self-host.
        </p>

        <div className="mt-8 rounded-2xl border border-[var(--ob-primary)]/30 bg-[var(--ob-primary)]/10 p-4 text-center text-xs font-semibold leading-6 text-[var(--ob-primary)] sm:text-sm">
          {'IMPORTANT NOTICE: By using Kylrix Cloud or any self-hosted instance of the software, whether directly or indirectly or by whatever means, you agree to these Terms of Service and Privacy Policy.'}
        </div>

        <div className="mt-6 flex flex-col gap-4">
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

        <section className="mt-8 rounded-2xl border border-dashed border-[var(--ob-primary)]/30 bg-[var(--ob-surface)] p-6 text-center">
          <p className="text-sm font-semibold text-[var(--ob-text-strong)]">
            Hosted Environment Mandate
          </p>
          <p className="mx-auto mt-2 max-w-md text-xs leading-5 text-[var(--ob-text-subtle)]">
            {'On our cloud, anonymized stability signals are required. Self-host for full control. Privacy practices are provided as is — see Terms of Service for liability limits.'}
          </p>
        </section>

        <div className="mt-8 rounded-2xl border border-[var(--ob-primary)]/30 bg-[var(--ob-primary)]/10 p-4 text-center text-xs font-semibold leading-6 text-[var(--ob-primary)] sm:text-sm">
          {'RE-AFFIRMATION: By continuing to use Kylrix Cloud or self-hosted services, you unconditionally reaffirm your agreement to these Terms of Service and Privacy Policy.'}
        </div>

        <footer className="mt-10 flex flex-col gap-4 border-t border-[var(--ob-border)] pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-[var(--ob-text-subtle)]">
            {'Last modified: June 2026. Applies to the Kylrix hosted cloud service; self-hosted deployments are operated by you.'}
          </p>
          <LegalFooter current="privacy" />
        </footer>
      </main>
    </div>
  )
}
