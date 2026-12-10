import type { Metadata } from 'next';
import { buildOgMetadata } from '@/lib/og/share-card';
import { getProductName } from '@/lib/config/product';

export const metadata: Metadata = {
  ...buildOgMetadata({
    title: `Sponsor ${getProductName()} · Open Source Support`,
    description:
      'Support open source development and tools. Back with tips, crypto checkout, and earn sponsor badges.',
    imageUrl: 'https://kylrix.space/sponsor/opengraph-image',
  }),
  alternates: {
    canonical: 'https://kylrix.space/sponsor',
  },
};

export default function SponsorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
