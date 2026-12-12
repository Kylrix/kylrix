import type { Metadata } from 'next';
import { getPublicAgentSessionSecure } from '@/lib/actions/agentic';
import {
  PublicAgentSessionView,
  PublicAgentUnavailable} from '@/components/agentic/PublicAgentShareViews';
import { buildShareOgMetadata } from '@/lib/og/resolve-card';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  return buildShareOgMetadata('agent-session', id);
}

export default async function PublicAgentSessionPage({
  params}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await getPublicAgentSessionSecure(id);

  if (!session) {
    return <PublicAgentUnavailable kind="session" />;
  }

  return (
    <PublicAgentSessionView
      title={session.title}
      messages={session.messages}
      updatedAt={session.updatedAt}
      sessionId={id}
    />
  );
}
