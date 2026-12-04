import type { FlowSurface } from './manifest';

export type FlowBindingScopeType = 'user' | 'workspace' | 'object';

export type FlowBindingLike = {
  flowId: string;
  scopeType: FlowBindingScopeType;
  scopeKey: string;
  enabled: boolean;
  surfaces: FlowSurface[] | null;
  config: Record<string, unknown> | null;
};

export type FlowBindingTarget = {
  workspaceId?: string | null;
  entityKind?: string | null;
  entityId?: string | null;
};

export function objectScopeKey(kind: string, id: string): string {
  return `object:${String(kind || '').trim().toLowerCase()}:${String(id || '').trim()}`;
}

export function workspaceScopeKey(workspaceId: string): string {
  return `workspace:${String(workspaceId || '').trim()}`;
}

/**
 * Scope precedence: object > workspace > user. The most specific row decides
 * `enabled`; surfaces/config fall back through the chain when unset.
 */
export function resolveFlowBinding(
  bindings: FlowBindingLike[],
  flowId: string,
  target?: FlowBindingTarget,
): {
  enabled: boolean;
  surfaces: FlowSurface[] | null;
  config: Record<string, unknown>;
  matchedScope: string | null;
} {
  const byScope = new Map<string, FlowBindingLike>();
  for (const b of bindings) {
    if (b.flowId === flowId) byScope.set(`${b.scopeType}:${b.scopeKey}`, b);
  }

  const chain: Array<[FlowBindingScopeType, string]> = [['user', 'user']];
  if (target?.workspaceId) chain.push(['workspace', workspaceScopeKey(target.workspaceId)]);
  if (target?.entityKind && target?.entityId) {
    chain.push(['object', objectScopeKey(target.entityKind, target.entityId)]);
  }

  let enabled = true;
  let surfaces: FlowSurface[] | null = null;
  let config: Record<string, unknown> = {};
  let matchedScope: string | null = null;

  for (const [type, key] of chain) {
    const row = byScope.get(`${type}:${key}`);
    if (!row) continue;
    enabled = row.enabled;
    matchedScope = key;
    if (row.surfaces && !surfaces) surfaces = row.surfaces;
    if (row.config) config = { ...config, ...row.config };
  }

  return { enabled, surfaces, config, matchedScope };
}
