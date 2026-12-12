'use server';

import { getActor } from '@/lib/actions/secure-ops';
import { listTeamAuditEvents } from '@/lib/services/internal/team-audit';
import { isEmailInAdminList } from '@/lib/services/internal/admin';

/**
 * Team audit log read path. Admins see the full trail; everyone else needs an
 * active Teams/Org plan (LIFETIME is Pro-equivalent) and only sees their own
 * workspaces.
 */
export async function getTeamAuditLogsAction(
  params: {
    workspaceId?: string | null;
    action?: string | null;
    limit?: number;
    before?: string | null;
  } = {},
  jwt?: string,
) {
  const user = await getActor(jwt);
  if (!user?.$id) {
    throw new Error('Unauthorized');
  }
  const isAdmin =
    Boolean(user.isAdmin) ||
    (Array.isArray(user.labels) && user.labels.includes('admin')) ||
    isEmailInAdminList(user.email);

  return listTeamAuditEvents({
    userId: user.$id,
    isAdmin,
    workspaceId: params.workspaceId || null,
    action: params.action || null,
    limit: params.limit || 50,
    before: params.before || null,
  });
}
