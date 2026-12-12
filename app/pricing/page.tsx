import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getPublicPricingPlansOrDefault } from '@/lib/config/pricing-plans-client';
import { PricingPlanCta } from '@/components/pricing/PricingPlanCta';
import { getProductName } from '@/lib/config/product';

export function generateMetadata(): Metadata {
  const name = getProductName();
  return {
    title: `Plans & Pricing · ${name}`,
    description: `${name} pricing: free core access, Pro for $10/month, and Teams for $50/month. Card payments are processed by Kelviq as merchant of record; crypto payments are processed by BlockBee.`,
    alternates: { canonical: 'https://kylrix.space/pricing' },
    openGraph: {
      title: `Plans & Pricing · ${name}`,
      description:
        'Free core access, Pro for $10/month, and Teams for $50/month. Instant digital access. Card payments via Kelviq; crypto via BlockBee.',
      url: 'https://kylrix.space/pricing',
      images: [{ url: 'https://kylrix.space/logo_social.png', width: 1200, height: 630 }],
    },
  };
}

function formatPrice(price: number) {
  return price === 0 ? '$0' : `$${price}`;
}

export default function PricingPage() {
  const plans = getPublicPricingPlansOrDefault();
  const productName = getProductName();

  return (
    <main className="min-h-screen bg-[#0A0908] text-white font-satoshi">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
        <header className="max-w-3xl">
          <p className="text-[10px] font-mono font-bold uppercase tracking-[0.2em] text-[#818CF8] mb-3">
            Plans &amp; Pricing
          </p>
          <h1 className="font-clash text-3xl sm:text-4xl font-semibold tracking-tight mb-3">
            Simple plans for private, local-first work
          </h1>
          <p className="text-sm sm:text-base leading-relaxed text-white/60">
            {productName} is free to start. Paid plans unlock higher API limits, team roles, shared vaults and audit
            logs. Teams is a flat $50/month for the whole team — unlimited seats and collaborators, never priced per
            user. Every paid plan is a recurring monthly subscription and access is delivered instantly after payment.
          </p>
        </header>

        <section className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-4" aria-label="Pricing plans">
          {plans.map((plan) => {
            const isPaid = plan.priceUsd > 0;
            return (
              <article
                key={plan.ledgerKey}
                className={`rounded-2xl border p-6 flex flex-col ${
                  plan.ledgerKey === 'PRO'
                    ? 'border-[#6366F1] bg-[#161412]'
                    : 'border-white/[0.08] bg-[#141312]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-clash text-lg font-semibold text-white">{plan.name}</h2>
                  {plan.ledgerKey === 'PRO' && (
                    <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#818CF8] border border-[#6366F1]/40 rounded-full px-2 py-0.5">
                      Popular
                    </span>
                  )}
                </div>
                <div className="mt-4 flex items-baseline gap-1">
                  <span className="font-clash text-3xl font-semibold text-white">{formatPrice(plan.priceUsd)}</span>
                  <span className="text-xs text-white/50">
                    {!isPaid
                      ? 'forever'
                      : plan.ledgerKey === 'TEAMS'
                        ? 'USD / month · flat, unlimited seats'
                        : 'USD / month'}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-white/55">{plan.description}</p>

                <ul className="mt-5 space-y-2 flex-1">
                  {plan.exclusiveFeatures.map((feature) => (
                    <li key={feature.id} className="flex items-start gap-2 text-xs text-white/70 leading-relaxed">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#6366F1]" />
                      <span>{feature.label}</span>
                    </li>
                  ))}
                </ul>

                <PricingPlanCta
                  ledgerKey={plan.ledgerKey}
                  name={plan.name}
                  isPaid={isPaid}
                  className={`mt-6 inline-flex h-10 items-center justify-center rounded-xl text-xs font-bold transition-colors ${
                    plan.ledgerKey === 'PRO'
                      ? 'bg-[#6366F1] text-white hover:bg-[#5254E8]'
                      : 'border border-white/15 text-white hover:bg-white/5'
                  }`}
                />
              </article>
            );
          })}
        </section>

        <section className="mt-10 grid grid-cols-1 md:grid-cols-2 gap-4" aria-label="Billing details">
          <div className="rounded-2xl border border-white/[0.08] bg-[#141312] p-6">
            <h2 className="font-clash text-base font-semibold text-white mb-2">What you pay for</h2>
            <p className="text-xs leading-relaxed text-white/60">
              Paid plans are monthly subscriptions for hosted software access: faster API limits, team roles, shared
              vaults, audit logs and AI features. Teams is a single flat $50/month for every member — add as many
              seats and collaborators as you need at no extra charge. Access is delivered digitally and immediately
              after a successful payment. Prices are shown in US dollars.
            </p>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-[#141312] p-6">
            <h2 className="font-clash text-base font-semibold text-white mb-2">Payment methods</h2>
            <ul className="space-y-2 text-xs leading-relaxed text-white/60">
              <li>
                <span className="text-white/80 font-semibold">Card:</span> Visa and Mastercard, processed by
                Kelviq, which acts as the merchant of record for card payments.
              </li>
              <li>
                <span className="text-white/80 font-semibold">Crypto:</span> BTC, ETH, USDT and other supported
                assets, processed by BlockBee.
              </li>
              <li>Subscriptions renew monthly until cancelled. You can cancel at any time from your account.</li>
            </ul>
          </div>
        </section>

        <section className="mt-10 rounded-2xl border border-white/[0.08] bg-[#141312] p-6">
          <h2 className="font-clash text-base font-semibold text-white mb-2">Sponsorships</h2>
          <p className="text-xs leading-relaxed text-white/60">
            {productName} is open source. Optional one-time sponsorships help fund ongoing development and are separate
            from paid plans. Sponsorships are crypto-only and are recognised with profile badges.
          </p>
        </section>

        <footer className="mt-10 border-t border-white/[0.08] pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-white/50">
          <p>Prices in USD. Taxes may apply where required by law.</p>
          <nav className="flex flex-wrap items-center gap-4" aria-label="Legal">
            <Link href="/terms-of-service" className="hover:text-white transition-colors">Terms of Service</Link>
            <Link href="/privacy-policy" className="hover:text-white transition-colors">Privacy Policy</Link>
            <Link href="/refund-policy" className="hover:text-white transition-colors">Refund Policy</Link>
            <Link href="/app" className="text-[#818CF8] hover:text-white transition-colors">Open {productName}</Link>
          </nav>
        </footer>
      </div>
    </main>
  );
}
