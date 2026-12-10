import { initiateAgentIdSignIn } from '@/lib/auth/agentid-signin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  return initiateAgentIdSignIn(request);
}
