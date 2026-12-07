/**
 * Shared AI + agentic gate.
 * Ecosystem AI runs on compute credits, so every signed-in plan gets access.
 * Plans gate scale (workspaces, agent keys), not whether the personal workspace
 * can do the core job.
 */

export const AI_UPGRADE_LABEL = 'AI features';
export const MILESTONES_UPGRADE_LABEL = 'Milestones';
export const AI_REQUIRES_PRO_CODE = 'AI_REQUIRES_PRO';
export const AI_REQUIRES_PRO_MESSAGE =
  'AI features require credits or a Pro plan. Upgrade to continue.';

/** Client-side: true when user may use ecosystem AI / agentic features. */
export function userMayUsePaidAi(user: unknown): boolean {
  return Boolean(user);
}

export function assertClientPaidAiAccess(user: unknown): void {
  if (!userMayUsePaidAi(user)) {
    const err = new Error(AI_REQUIRES_PRO_MESSAGE);
    (err as Error & { code?: string }).code = AI_REQUIRES_PRO_CODE;
    throw err;
  }
}
