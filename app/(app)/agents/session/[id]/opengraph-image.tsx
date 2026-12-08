import { ogImageResponse } from '@/lib/og/render-card';

export const runtime = 'nodejs';
export const revalidate = 60;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return ogImageResponse('agent-session', id, { cache: 'short' });
}
