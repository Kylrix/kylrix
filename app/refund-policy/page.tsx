import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { getProductName } from '@/lib/config/product';

export const metadata: Metadata = {
  title: `Refund Policy · ${getProductName()}`,
  description:
    `How refunds work for ${getProductName()} paid plans, card payments processed by Kelviq, crypto payments processed by BlockBee, and voluntary sponsorships.`,
  alternates: { canonical: 'https://kylrix.space/refund-policy' },
  openGraph: {
    title: `Refund Policy · ${getProductName()}`,
    description:
      `Refund terms for ${getProductName()} paid plans, card payments via Kelviq, crypto payments via BlockBee, and sponsorships.`,
    url: 'https://kylrix.space/refund-policy',
    images: [{ url: 'https://kylrix.space/logo_social.png', width: 1200, height: 630 }],
  },
};

export default function RefundPolicyPage() {
  return (
    <main className="min-h-screen bg-[#0A0908] text-white font-satoshi">
      <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
        <Link
          href="/pricing"
          className="inline-flex items-center gap-2 text-xs text-white/50 hover:text-white transition-colors mb-8"
        >
          <ArrowLeft size={14} />
          <span>Back to plans &amp; pricing</span>
        </Link>

        <p className="text-[10px] font-mono font-bold uppercase tracking-[0.2em] text-[#818CF8] mb-3">
          Legal
        </p>
        <h1 className="font-clash text-3xl sm:text-4xl font-semibold tracking-tight mb-3">
          Refund Policy
        </h1>
        <p className="text-sm text-white/55 mb-10">
          Last updated: December 2026. This policy applies to paid plans and sponsorships purchased through {getProductName()}.
        </p>

        <div className="space-y-4">
          <section className="rounded-2xl border border-white/[0.08] bg-[#141312] p-6">
            <h2 className="font-clash text-base font-semibold text-white mb-2">1. Card payments</h2>
            <p className="text-sm leading-relaxed text-white/60">
              Card payments are processed by <span className="text-white/80">Kelviq</span>, which acts as the
              merchant of record for those transactions. If you believe you were charged in error, or you are
              unsatisfied with a paid plan, contact us within 14 days of the charge at{' '}
              <a href="mailto:support@kylrix.space" className="text-[#818CF8] hover:underline">
                support@kylrix.space
              </a>{' '}
              with your receipt or order ID. Approved refunds are returned to the original card within 5–10
              business days.
            </p>
          </section>

          <section className="rounded-2xl border border-white/[0.08] bg-[#141312] p-6">
            <h2 className="font-clash text-base font-semibold text-white mb-2">2. Crypto payments</h2>
            <p className="text-sm leading-relaxed text-white/60">
              Cryptocurrency payments are processed by <span className="text-white/80">BlockBee</span>. Blockchain
              transactions are irreversible: once a crypto payment is confirmed, it cannot be reversed, recalled
              or charged back. Crypto payments are therefore final and non-refundable, except where a refund is
              required by applicable law.
            </p>
          </section>

          <section className="rounded-2xl border border-white/[0.08] bg-[#141312] p-6">
            <h2 className="font-clash text-base font-semibold text-white mb-2">3. Sponsorships</h2>
            <p className="text-sm leading-relaxed text-white/60">
              Sponsorships are voluntary one-time contributions that support open-source development. They are
              not purchases of a paid plan and are non-refundable, except in the case of a duplicate or erroneous
              charge.
            </p>
          </section>

          <section className="rounded-2xl border border-white/[0.08] bg-[#141312] p-6">
            <h2 className="font-clash text-base font-semibold text-white mb-2">4. Cancellations</h2>
            <p className="text-sm leading-relaxed text-white/60">
              You can cancel a subscription at any time from your account settings. Cancellation stops future
              renewals; access continues until the end of the current billing period. Partial periods are not
              refunded unless required by law.
            </p>
          </section>

          <section className="rounded-2xl border border-white/[0.08] bg-[#141312] p-6">
            <h2 className="font-clash text-base font-semibold text-white mb-2">5. Chargebacks</h2>
            <p className="text-sm leading-relaxed text-white/60">
              Please contact us before initiating a chargeback so we can resolve the issue directly. Accounts with
              unpaid chargebacks may be suspended while the dispute is reviewed.
            </p>
          </section>
        </div>

        <footer className="mt-10 border-t border-white/[0.08] pt-6 flex flex-wrap items-center gap-4 text-xs text-white/50">
          <Link href="/terms-of-service" className="hover:text-white transition-colors">Terms of Service</Link>
          <Link href="/privacy-policy" className="hover:text-white transition-colors">Privacy Policy</Link>
          <Link href="/pricing" className="hover:text-white transition-colors">Plans &amp; Pricing</Link>
          <a href="mailto:support@kylrix.space" className="hover:text-white transition-colors">Contact support</a>
        </footer>
      </div>
    </main>
  );
}
