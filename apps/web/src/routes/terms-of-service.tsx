import { staticPageHead } from '../lib/site-meta'
import { createFileRoute, Link } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { Topbar } from '../components/shell/Topbar'
import { getCurrentSession } from '../server/session'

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
    id: 'acceptance',
    title: '1. Acceptance of Terms',
    body: (
      <>
        <p>
          {'By creating an account, signing in, downloading, forking, self-hosting, or otherwise using Kylrix software or services, you agree to these Terms of Service and our Privacy Policy. If you do not agree, do not use the software or services.'}
        </p>
        <p>
          {'If you use Kylrix on behalf of an organization, you confirm that you have authority to bind that organization to these terms.'}
        </p>
      </>
    ),
  },
  {
    id: 'provided-as-is',
    title: '2. Provided "As Is" — Cloud and Self-Hosted',
    body: (
      <>
        <p>
          <Em>{'Kylrix is provided strictly "AS IS" and "AS AVAILABLE."'}</Em>
          {' This applies equally to:'}
        </p>
        <ul className="flex list-disc flex-col gap-1.5 pl-5">
          <li>{'Our hosted cloud platform at kylrix.tech and related domains'}</li>
          <li>
            {'Any self-hosted, forked, modified, or repackaged copy of the software you run on your own hardware or cloud account'}
          </li>
          <li>{'All related documentation, updates, previews, and community builds'}</li>
        </ul>
        <p>
          {'We disclaim all warranties, whether express, implied, or statutory, including implied warranties of merchantability, fitness for a particular purpose, title, quiet enjoyment, accuracy, and non-infringement. We do not warrant that the software will be uninterrupted, error-free, secure, or free of data loss. We have no support SLA and are not obligated to answer support requests or emails.'}
        </p>
        <p>
          <Em>{'Self-hosted operators:'}</Em>
          {' If you deploy Kylrix yourself, you alone are responsible for installation, configuration, backups, security hardening, compliance, uptime, and every byte stored on your instance. We provide source code and optional cloud hosting — not a managed guarantee for your deployment.'}
        </p>
      </>
    ),
  },
  {
    id: 'liability',
    title: '3. Limitation of Liability',
    body: (
      <>
        <p>
          {'To the fullest extent permitted by applicable law, Kylrix, its creators, maintainers, contributors, and affiliates shall '}
          <Em>{'not be liable'}</Em>
          {' for any indirect, incidental, special, consequential, exemplary, or punitive damages, or for any loss of profits, revenue, data, goodwill, business interruption, or security breach — whether arising from:'}
        </p>
        <ul className="flex list-disc flex-col gap-1.5 pl-5">
          <li>{'Use or inability to use the cloud service or self-hosted software'}</li>
          <li>{'Unauthorized access, vault lockout, password loss, or encryption key loss'}</li>
          <li>{'Database sync failures, migration errors, or third-party infrastructure outages'}</li>
          <li>{'Actions of other users, collaborators, or integrations you enable'}</li>
          <li>{'Software bugs, downtime, maintenance, or service changes'}</li>
        </ul>
        <p>
          {'Where liability cannot be fully excluded, our total aggregate liability for any claim shall not exceed the greater of (a) the amount you paid us for the service in the twelve months before the claim, or (b) fifty US dollars (USD $50).'}
        </p>
      </>
    ),
  },
  {
    id: 'open-source',
    title: '4. Open Source & Free-First Design',
    body: (
      <>
        <p>
          {'Our codebase is open source. Most workspace features are free. You may use, audit, fork, and self-host the software subject to the applicable open-source license and these terms.'}
        </p>
        <p>
          {'Open-source licensing governs the code itself. These Terms of Service govern your use of our hosted service and set expectations for support, liability, and acceptable use regardless of how you obtain the software.'}
        </p>
      </>
    ),
  },
  {
    id: 'cloud-vs-selfhosted',
    title: '5. Cloud Service & Self-Hosting',
    body: (
      <>
        <p>
          <Em>{'Hosted cloud:'}</Em>
          {' We may offer accounts, sync, workspaces, and optional paid features. Anonymized stability and diagnostic signals are required on our hosted platform so we can detect crashes and keep the service running. See our Privacy Policy for details.'}
        </p>
        <p>
          <Em>{'Self-hosted:'}</Em>
          {' You may run an isolated copy, disable telemetry, and control your own data boundary. We do not operate, monitor, or guarantee self-hosted instances unless we have a separate written agreement with you.'}
        </p>
        <p>
          {'You are responsible for choosing the deployment model that fits your security and compliance needs.'}
        </p>
      </>
    ),
  },
  {
    id: 'billing',
    title: '6. Billing, Payments & Refunds',
    body: (
      <>
        <p>
          <Em>{'Subscriptions & Fees:'}</Em>
          {' We may offer optional paid subscriptions or features (such as Kylrix Pro). By subscribing, you agree to pay the specified fees.'}
        </p>
        <p>
          <Em>{'Card Payments:'}</Em>
          {' Card payments are processed by Bachs, which acts as the merchant of record for those transactions. Approved refunds are returned to the original payment method.'}
        </p>
        <p>
          <Em>{'Crypto Payments:'}</Em>
          {' Cryptocurrency payments are processed by BlockBee. Blockchain transactions are irreversible: once confirmed, crypto payments are final and non-refundable and cannot be reversed, refunded, or charged back, except where a refund is required by applicable law.'}
        </p>
        <p>
          <Em>{'Refunds & Cancellations:'}</Em>
          {' Refund eligibility is described in our '}
          <Link to="/refund-policy" className="text-white underline-offset-2 hover:underline">
            Refund Policy
          </Link>
          {'. Refunds are discretionary except where required by law; no refund is guaranteed for feature changes, and any notice, export, or credit offered under Section 8 is discretionary. You may cancel a subscription at any time; cancellation stops future renewals and access continues until the end of the current billing period.'}
        </p>
      </>
    ),
  },
  {
    id: 'responsibilities',
    title: '7. Your Responsibilities',
    body: (
      <>
        <p>{'You agree to:'}</p>
        <ul className="flex list-disc flex-col gap-1.5 pl-5">
          <li>{'Keep your account credentials, master password, and recovery methods secure'}</li>
          <li>{'Maintain your own backups of important data — we are not a backup service'}</li>
          <li>{'Use the software lawfully and not to harass, abuse, spam, or distribute malware'}</li>
          <li>
            {'Not attempt to disrupt, scrape, overload, or reverse-engineer our hosted infrastructure beyond what the open-source license allows'}
          </li>
          <li>{'Ensure collaborators you invite comply with these terms'}</li>
        </ul>
        <p>
          {'You are solely responsible for content you create, store, share, or export through Kylrix.'}
        </p>
      </>
    ),
  },
  {
    id: 'suspension',
    title: '8. Account Suspension & Service Changes',
    body: (
      <>
        <p>
          {'We may suspend or terminate access to our hosted service if you violate these terms, create security risk, or abuse the platform. We may modify, limit, or discontinue features at any time. If we materially discontinue or reduce a paid feature, we will make reasonable best-effort efforts to provide advance notice and/or data export options; at our discretion we may offer a prorated credit for prepaid unused time. Such notice, export, or credit is not guaranteed, and no refund or credit is owed except where required by applicable law.'}
        </p>
        <p>
          {'Self-hosted copies are under your control; we cannot suspend your private instance. We may still stop providing updates or hosted accounts independently of your self-hosted deployment.'}
        </p>
      </>
    ),
  },
  {
    id: 'disputes',
    title: '9. Disputes & Governing Law',
    body: (
      <>
        <p>
          {'These terms are governed by the laws applicable to the operator of the hosted Kylrix service, without regard to conflict-of-law rules. Any dispute shall be resolved in the courts of that jurisdiction unless local consumer protection law requires otherwise.'}
        </p>
        <p>
          {'If a court finds any part of these terms unenforceable, the remaining sections stay in effect.'}
        </p>
      </>
    ),
  },
  {
    id: 'changes',
    title: '10. Changes to These Terms',
    body: (
      <p>
        {'We may update these terms from time to time. We will post the revised version on this page and update the "Last modified" date. Continued use of the hosted service after changes take effect constitutes acceptance. For material changes, we may provide additional notice where reasonably practicable.'}
      </p>
    ),
  },
]

export const Route = createFileRoute('/terms-of-service')({
  head: () => staticPageHead('terms'),
  loader: async () => {
    try {
      return { signedIn: Boolean(await getCurrentSession()) }
    } catch {
      return { signedIn: false }
    }
  },
  component: TermsOfServicePage,
})

export function LegalFooter({ current }: { current: 'privacy' | 'terms' | 'refund' }) {
  return (
    <nav
      className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-white"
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
      <a
        href="https://kylrix.space/form/6aae3dab003a7247b90a"
        target="_blank"
        rel="noopener noreferrer"
        className="transition-colors hover:text-[var(--ob-text)]"
      >
        Send feedback
      </a>
    </nav>
  )
}

function TermsOfServicePage() {
  const { signedIn } = Route.useLoaderData()

  return (
    <div className="min-h-dvh bg-[var(--ob-canvas)] pt-[88px] text-[var(--ob-text)]">
      <Topbar signedIn={signedIn} />

      <main className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
        <Link
          to="/"
          className="mb-8 inline-flex items-center gap-2 text-xs text-white transition-colors hover:text-[var(--ob-text)]"
        >
          <ArrowLeft size={14} />
          Back home
        </Link>

        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white">
          System integrity &amp; legal
        </p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-[var(--ob-text-strong)] sm:text-4xl">
          Terms of Service
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-white sm:text-base sm:leading-7">
          These terms apply to our cloud service, the open-source software, and any self-hosted copy you
          run yourself. Kylrix is provided strictly as-is and as-available, with no support SLA and no
          obligation to answer support requests or feedback submissions.
        </p>

        <div className="mt-8 rounded-2xl border border-[var(--ob-primary)]/30 bg-[var(--ob-primary)]/10 p-4 text-center text-xs font-semibold leading-6 text-white sm:text-sm">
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
              <div className="mt-3 flex flex-col gap-3 text-sm leading-6 text-white">
                {section.body}
              </div>
            </section>
          ))}
        </div>

        <section className="mt-8 rounded-2xl border border-dashed border-[var(--ob-primary)]/30 bg-[var(--ob-surface)] p-6 text-center">
          <p className="text-sm font-semibold text-[var(--ob-text-strong)]">Layered Design Principles</p>
          <p className="mx-auto mt-2 max-w-md text-xs leading-5 text-white">
            {'By using Kylrix — cloud or self-hosted — you accept these terms. The software is provided as is; we bear no liability beyond what the law absolutely requires.'}
          </p>
        </section>

        <div className="mt-8 rounded-2xl border border-[var(--ob-primary)]/30 bg-[var(--ob-primary)]/10 p-4 text-center text-xs font-semibold leading-6 text-white sm:text-sm">
          {'RE-AFFIRMATION: By continuing to use Kylrix Cloud or self-hosted services, you unconditionally reaffirm your agreement to these Terms of Service.'}
        </div>

        <footer className="mt-10 flex flex-col gap-4 border-t border-[var(--ob-border)] pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-white">
            {'Last modified: December 2026. Applies to hosted services, open-source distribution, and self-hosted deployments.'}
          </p>
          <LegalFooter current="terms" />
        </footer>
      </main>
    </div>
  )
}
