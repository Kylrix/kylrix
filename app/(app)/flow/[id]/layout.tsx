import type { Metadata } from 'next';
import { buildShareOgMetadata } from '@/lib/og/resolve-card';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  return buildShareOgMetadata('flow', id);
}

export default function FlowShareLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
