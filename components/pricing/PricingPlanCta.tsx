'use client';

import Link from 'next/link';
import { useAuth } from '@/context/auth/AuthContext';
import { useUnifiedDrawer } from '@/context/UnifiedDrawerContext';

export function PricingPlanCta({
  ledgerKey,
  name,
  isPaid,
  className,
}: {
  ledgerKey: string;
  name: string;
  isPaid: boolean;
  className: string;
}) {
  const { open } = useUnifiedDrawer();
  const { isAuthenticated } = useAuth();

  if (!isPaid) {
    return (
      <Link href="/app" className={className}>
        Start free
      </Link>
    );
  }

  // Guests go straight through the authenticated checkout funnel; signed-in
  // users get the pricing drawer so they can pick card or crypto.
  if (!isAuthenticated) {
    return (
      <Link
        href={`/billing/checkout?planId=${ledgerKey}_MONTH&months=1&method=CARD`}
        className={className}
      >
        Choose {name}
      </Link>
    );
  }

  return (
    <button
      type="button"
      onClick={() => open('pricing', { tier: ledgerKey })}
      className={className}
    >
      Choose {name}
    </button>
  );
}
