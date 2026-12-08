import type { Metadata } from 'next';
import { buildShareOgMetadata } from '@/lib/og/resolve-card';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  return buildShareOgMetadata('workspace', id);
}

export default function WorkspaceShareLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
