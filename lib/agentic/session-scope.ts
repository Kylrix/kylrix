/**
 * Workspace scoping for agentic sessions.
 *
 * Invariants:
 * - Every workspace owns exactly one "default" session (deterministic id below).
 * - Any number of regular sessions may live in a workspace.
 * - Object sidekick sessions are general-session exclusions (always carry targetType/targetId).
 *
 * Shared by the client LocalEngine store and server actions so ids match offline-first.
 */

export type SessionScopeWorkspace =
  | { id?: string | null; isPersonal?: boolean | null }
  | string
  | null
  | undefined;

export function agentSessionScope(workspace: SessionScopeWorkspace): string {
  if (typeof workspace === 'string') return workspace || 'personal';
  if (workspace && workspace.id && !workspace.isPersonal) return String(workspace.id);
  return 'personal';
}

/** Stable per-user, per-workspace default session id (mirrored locally and remotely). */
export function workspaceDefaultSessionId(userId: string, scope: string): string {
  const input = `${userId}:${scope}`;
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `wsdef_${(hash >>> 0).toString(36)}`;
}

export function isGeneralAgentSession(session: any): boolean {
  return !session?.targetType && !session?.targetId;
}

export function sessionMatchesScope(session: any, workspace: SessionScopeWorkspace): boolean {
  const scope = agentSessionScope(workspace);
  const projectId = session?.projectId ?? session?.workspaceId ?? null;
  if (scope === 'personal') return !projectId;
  return projectId === scope;
}
