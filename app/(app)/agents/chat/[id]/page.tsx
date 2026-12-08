import type { Metadata } from 'next';
import { getPublicAgentConversationSecure } from '@/lib/actions/agentic';
import {
  PublicAgentMessageView,
  PublicAgentUnavailable} from '@/components/agentic/PublicAgentShareViews';
import { buildShareOgMetadata } from '@/lib/og/resolve-card';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  return buildShareOgMetadata('agent-chat', id);
}

export default async function PublicAgentConversationPage({
  params}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const payload = await getPublicAgentConversationSecure(id);

  if (!payload) {
    return <PublicAgentUnavailable kind="message" />;
  }

  return (
    <PublicAgentMessageView message={payload.message} sessionId={payload.sessionId} />
  );
}
