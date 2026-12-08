import type { Metadata } from 'next';
import { buildShareOgMetadata } from '@/lib/og/resolve-card';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  return buildShareOgMetadata('goal', id);
}

export default function GoalPreviewLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
