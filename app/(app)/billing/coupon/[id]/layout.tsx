import type { Metadata } from 'next';
import { buildShareOgMetadata } from '@/lib/og/resolve-card';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  return buildShareOgMetadata('coupon', id);
}

export default function CouponShareLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
