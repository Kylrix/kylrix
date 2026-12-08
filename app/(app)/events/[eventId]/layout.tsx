import type { Metadata } from 'next';
import { buildShareOgMetadata } from '@/lib/og/resolve-card';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ eventId: string }>;
}): Promise<Metadata> {
  const { eventId } = await params;
  return buildShareOgMetadata('event', eventId);
}

export default function EventPreviewLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
