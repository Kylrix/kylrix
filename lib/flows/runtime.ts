'use client';

import { getPublicProductName } from '@/lib/config/product-client';
/**
 * Live flow plugin runtime.
 *
 * Flows are not screens — they are plugins. This runtime keeps the installed
 * catalog + per-scope bindings in memory, reacts to `kylrix:flows-changed`
 * instantly (no reload), executes trigger → step → action chains, and exposes
 * UI contributions so the shell can grow new widgets/buttons while running.
 */

import toast from 'react-hot-toast';
import { LocalEngine } from '@/lib/services/LocalEngine';
import { BUILTIN_FLOWS } from '@/lib/flows/builtins';
import {
  manifestFromRow,
  normalizeManifest,
  type FlowEntityKind,
  type FlowSlot,
  type FlowSurface,
  type FlowTrigger,
  type FlowUiContribution,
} from '@/lib/flows/manifest';
import { evaluateCondition, interpolateParams } from '@/lib/flows/expression';
import { flowActions, type FlowRunScope } from '@/lib/flows/actions';
import { matchesFlowTriggers } from '@/lib/flows/trigger-match';
import {
  objectScopeKey,
  resolveFlowBinding,
  workspaceScopeKey,
  type FlowBindingTarget,
} from '@/lib/flows/binding-resolve';
import type { FlowBindingRow } from '@/lib/services/flow-bindings';
import { listFlowPluginsSecure, recordFlowRunsSecure, sendFlowInboxSecure, setFlowBindingSecure, uninstallFlowPluginSecure } from '@/lib/actions/flow-plugins';
import { installFlowSecure } from '@/lib/actions/secure-ops/flows';
import {
  installFlowLocal,
  listInstalledFlowIds,
  pullAndSyncUserFlowInstalls,
  syncInstalledFlowsFromRemote,
  uninstallFlowLocal,
} from '@/lib/flows/installed';
import { ulid } from '@/lib/utils/ulid';
import type { DiscoverFlow } from '@/lib/flows/types';

const CATALOG_KEY = 'f_flow_catalog';
const BINDINGS_KEY = 'f_flow_bindings';
const MAX_DEPTH = 3;
const MAX_FLOWS_PER_EVENT = 12;

export type FlowRuntimeEvent = {
  type: string;
  kind?: FlowEntityKind | string;
  id?: string;
  row?: Record<string, any>;
  workspaceId?: string | null;
  actor?: { id: string; kind?: 'user' | 'agent' | 'system' } | null;
  event?: Record<string, any> | null;
};

export type FlowRuntimeSnapshot = {
  version: number;
  userId: string | null;
  hydrated: boolean;
  flows: DiscoverFlow[];
  installedIds: string[];
  bindings: FlowBindingRow[];
};

export type FlowUiItem = FlowUiContribution & { flowId: string; flowName: string };

function asFlowSurfaceList(value: unknown): FlowSurface[] | null {
  if (!Array.isArray(value)) return null;
  const out = value.filter((v): v is FlowSurface => v === 'web' || v === 'mcp' || v === 'api');
  return out.length ? out : null;
}

function normalizeFlow(flow: DiscoverFlow): DiscoverFlow {
  const manifest = flow.manifest
    ? normalizeManifest(flow.manifest, flow.steps)
    : manifestFromRow(flow as any, flow.steps);
  return {
    ...flow,
    manifest,
    kind: manifest.kind,
    surfaces: manifest.surfaces,
    triggers: manifest.triggers,
  };
}

function preferencesKey(base: string, userId: string | null): string {
  return userId ? `${base}_${userId}` : base;
}

async function currentUserId(): Promise<string | null> {
  try {
    const { account } = await import('@/lib/data');
    const user = await account.get().catch(() => null);
    return user?.$id || null;
  } catch {
    return null;
  }
}

async function currentJwt(): Promise<string | undefined> {
  try {
    const { account } = await import('@/lib/data');
    const res = await account.createJWT().catch(() => null);
    return res?.jwt;
  } catch {
    return undefined;
  }
}

class FlowRuntime {
  private flows = new Map<string, DiscoverFlow>();
  private bindings = new Map<string, FlowBindingRow>();
  private installed = new Set<string>();
  private userId: string | null = null;
  private version = 0;
  private initialized = false;
  private hydrating: Promise<void> | null = null;
  private hydratedFor: string | null | undefined = undefined;
  private initializedAt = 0;
  private listeners = new Set<() => void>();
  private actionsReady = false;

  constructor() {
    this.seedBuiltins();
    if (typeof window !== 'undefined') {
      window.addEventListener('kylrix:auth:logout', () => this.reset());
    }
  }

  private seedBuiltins(): void {
    for (const builtin of BUILTIN_FLOWS) {
      const normalized = normalizeFlow(builtin);
      this.flows.set(builtin.id, normalized);
      if (builtin.preInstalled) this.installed.add(builtin.id);
    }
  }

  /** Default surfaces: UI flows stay web-only unless explicitly widened. */
  private flowSurfaces(flow: DiscoverFlow, override: FlowSurface[] | null): FlowSurface[] {
    if (override?.length) return override;
    if (flow.manifest?.surfaces?.length) return flow.manifest.surfaces;
    const fallback = asFlowSurfaceList(flow.surfaces);
    if (fallback?.length) return fallback;
    return flow.manifest?.kind === 'ui' ? ['web'] : ['web', 'mcp', 'api'];
  }

  private ensureActions(): void {
    if (this.actionsReady) return;
    this.actionsReady = true;

    flowActions.registerMany([
      {
        id: 'ui.toast',
        label: 'Show toast',
        surfaces: ['web'],
        handler: (params) => {
          const message = String(params.message || params.text || params.title || 'Flow ran');
          const level = String(params.level || params.variant || 'success');
          if (level === 'error') toast.error(message);
          else if (level === 'info' || level === 'message') toast(message);
          else toast.success(message);
          return { ok: true };
        },
      },
      {
        id: 'ui.notify',
        label: 'Notify in app',
        surfaces: ['web'],
        handler: (params) => {
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('kylrix:flow-notify', { detail: params }));
          }
          return { ok: true };
        },
      },
      {
        id: 'ui.navigate',
        label: 'Navigate',
        surfaces: ['web'],
        handler: (params) => {
          const url = String(params.url || params.href || params.path || '');
          if (url && typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('kylrix:flow-navigate', { detail: { url } }));
          }
          return { ok: true };
        },
      },
      {
        id: 'ui.mode',
        label: 'Toggle mode',
        surfaces: ['web'],
        handler: (params) => {
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('kylrix:flow-mode', { detail: params }));
          }
          return { ok: true };
        },
      },
      {
        id: 'ui.widget',
        label: 'Refresh widget',
        surfaces: ['web'],
        handler: (params) => {
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('kylrix:flow-widget', { detail: params }));
          }
          return { ok: true };
        },
      },
      {
        id: 'ui.open_sidekick',
        label: 'Open sidekick',
        surfaces: ['web'],
        handler: (params, scope) => {
          if (typeof window !== 'undefined') {
            window.dispatchEvent(
              new CustomEvent('kylrix:open-sidekick', {
                detail: {
                  type: params.type || scope.object?.kind || 'note',
                  id: params.id || scope.object?.id,
                  title: params.title || scope.object?.row?.title,
                  content: params.content || scope.object?.row?.content,
                  tags: scope.object?.row?.tags,
                  metadata: scope.object?.row?.metadata,
                },
              })
            );
          }
          return { ok: true };
        },
      },
      {
        id: 'inbox.send',
        label: 'Inbox message',
        surfaces: ['web', 'mcp', 'api'],
        handler: async (params) => {
          const jwt = await currentJwt();
          return sendFlowInboxSecure({
            recipientId: params.recipientId ?? params.to ?? params.userId,
            recipientIds: Array.isArray(params.recipientIds) ? params.recipientIds : undefined,
            conversationId: params.conversationId,
            content: String(params.content ?? params.message ?? ''),
            type: params.type ? String(params.type) : 'flow',
            jwt,
          });
        },
      },
      {
        id: 'inbox.notify',
        label: 'Inbox notification',
        surfaces: ['web', 'mcp', 'api'],
        handler: async (params) => {
          const jwt = await currentJwt();
          return sendFlowInboxSecure({
            recipientId: params.recipientId ?? params.to ?? params.userId,
            content: String(params.content ?? params.message ?? ''),
            type: 'notification',
            jwt,
          });
        },
      },
      {
        id: 'workspace.notify',
        label: 'Workspace notification',
        surfaces: ['web'],
        handler: (params) => {
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('kylrix:flow-notify', { detail: { ...params, workspace: true } }));
          }
          return { ok: true };
        },
      },
      {
        id: 'notify.user',
        label: 'Notify me',
        surfaces: ['web', 'mcp', 'api'],
        handler: async (params) => {
          const jwt = await currentJwt();
          const { notifyUserSecure } = await import('@/lib/actions/flow-plugins');
          return notifyUserSecure(
            {
              title: String(params.title || `${getPublicProductName()} update`),
              body: String(params.body || params.message || ''),
              type: params.type ? String(params.type) : 'flow',
              ctaUrl: params.ctaUrl ? String(params.ctaUrl) : null,
            },
            jwt
          );
        },
      },
      {
        id: 'data.latest_digest',
        label: 'Latest idea and goal',
        surfaces: ['web', 'mcp', 'api'],
        handler: async () => {
          const { unifiedRead } = await import('@/lib/services/unified-object-service');
          const [ideas, goals] = await Promise.all([
            unifiedRead<any>('idea', ['limit(5)', 'orderDesc("createdAt")']),
            unifiedRead<any>('goal', ['limit(5)', 'orderDesc("createdAt")']),
          ]);
          const idea = ideas.rows.find((row) => !row.isTrashed && !row.is_trashed) || null;
          const goal = goals.rows.find((row) => !row.isTrashed && !row.is_trashed) || null;
          const base = typeof window !== 'undefined' ? window.location.origin : '';
          const lines = [
            idea?.title ? `Latest idea: ${idea.title}` : 'No ideas saved yet.',
            goal?.title
              ? `Latest goal: ${goal.title}${goal.status ? ` (${goal.status})` : ''}`
              : 'No goals saved yet.',
          ];
          return {
            title: 'Your latest idea and goal',
            body: lines.join('\n'),
            ctaUrl: idea?.id ? `${base}/idea/${idea.id}` : goal?.id ? `${base}/goal/${goal.id}` : `${base}/app`,
            idea,
            goal,
          };
        },
      },
      {
        id: 'search.ecosystem',
        label: 'Search',
        surfaces: ['web'],
        handler: (params) => {
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('kylrix:flow-search', { detail: params }));
          }
          return { ok: true };
        },
      },
    ]);

    const objectCreates: Array<[string, string]> = [
      ['objects.idea.create', 'idea'],
      ['objects.goal.create', 'goal'],
      ['objects.form.create', 'form'],
      ['objects.event.create', 'event'],
      ['objects.vault.secret.create', 'secret'],
    ];

    for (const [actionId, kind] of objectCreates) {
      flowActions.register({
        id: actionId,
        label: `Create ${kind}`,
        surfaces: ['web', 'mcp', 'api'],
        handler: async (params, scope) => {
          const { unifiedCreate } = await import('@/lib/services/unified-object-service');
          const payload: Record<string, any> = { ...params };
          if (scope.workspaceId) {
            payload.projectId = scope.workspaceId;
            payload.isWorkspace = true;
          }
          return unifiedCreate(kind, payload);
        },
      });
    }

    const objectUpdates: Array<[string, string]> = [
      ['objects.idea.update', 'idea'],
      ['objects.goal.update', 'goal'],
    ];
    for (const [actionId, kind] of objectUpdates) {
      flowActions.register({
        id: actionId,
        label: `Update ${kind}`,
        surfaces: ['web', 'mcp', 'api'],
        handler: async (params, scope) => {
          const { unifiedUpdate } = await import('@/lib/services/unified-object-service');
          const id = String(params.id || scope.object?.id || '');
          if (!id) throw new Error(`${actionId}: id required`);
          const { id: _id, ...data } = params;
          return unifiedUpdate(kind, id, data);
        },
      });
    }
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private snapshotCache: FlowRuntimeSnapshot | null = null;

  getVersion = (): number => this.version;

  getSnapshot = (): FlowRuntimeSnapshot => {
    if (this.snapshotCache && this.snapshotCache.version === this.version) return this.snapshotCache;
    this.snapshotCache = {
      version: this.version,
      userId: this.userId,
      hydrated: this.hydratedFor === this.userId,
      flows: Array.from(this.flows.values()),
      installedIds: Array.from(this.installed),
      bindings: Array.from(this.bindings.values()),
    };
    return this.snapshotCache;
  };

  isInitialized(): boolean {
    return this.initialized;
  }

  isHydrating(): boolean {
    return this.hydrating !== null;
  }

  getInitializedAt(): number {
    return this.initializedAt;
  }

  private emit(reason?: string): void {
    this.version += 1;
    this.initialized = true;
    this.initializedAt = Date.now();
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {}
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('kylrix:flow-plugins-updated', { detail: { reason } }));
    }
  }

  private reset(): void {
    this.flows.clear();
    this.bindings.clear();
    this.installed.clear();
    this.userId = null;
    this.hydratedFor = undefined;
    this.hydrating = null;
    this.seedBuiltins();
    this.emit('logout');
  }

  async hydrate(userId?: string | null, opts?: { force?: boolean }): Promise<void> {
    const uid = userId === undefined ? await currentUserId() : userId;
    if (!opts?.force && this.hydratedFor === uid) return;
    if (this.hydrating) return this.hydrating;

    this.hydrating = (async () => {
      try {
        this.userId = uid;
        this.seedBuiltins();

        // 1) Instant local cache (same tick as navigation — no flicker).
        const [cachedCatalog, cachedBindings] = await Promise.all([
          LocalEngine.cacheGet<DiscoverFlow[]>(preferencesKey(CATALOG_KEY, uid)).catch(() => null),
          LocalEngine.cacheGet<FlowBindingRow[]>(preferencesKey(BINDINGS_KEY, uid)).catch(() => null),
        ]);
        if (!this.hydratedFor || opts?.force) {
          for (const flow of cachedCatalog || []) {
            if (!flow?.id) continue;
            this.flows.set(flow.id, normalizeFlow(flow));
          }
          for (const binding of cachedBindings || []) {
            this.bindings.set(`${binding.flowId}:${binding.scopeType}:${binding.scopeKey}`, binding);
          }
          const localIds = listInstalledFlowIds(uid);
          for (const id of localIds) this.installed.add(id);
        }
        this.emit('cache');

        // 2) Remote truth for this account.
        if (uid) {
          const jwt = await currentJwt();
          const res = await listFlowPluginsSecure(jwt);
          if (res.success) {
            for (const flow of res.data.flows) {
              if (!flow?.id) continue;
              this.flows.set(flow.id, normalizeFlow(flow));
            }
            this.bindings.clear();
            for (const binding of res.data.bindings) {
              this.bindings.set(`${binding.flowId}:${binding.scopeType}:${binding.scopeKey}`, binding);
            }
            this.installed = new Set(res.data.installedIds);
            for (const builtin of BUILTIN_FLOWS) {
              if (builtin.preInstalled) this.installed.add(builtin.id);
            }
            syncInstalledFlowsFromRemote(res.data.installedIds, uid);

            void LocalEngine.cacheSet(
              preferencesKey(CATALOG_KEY, uid),
              res.data.flows.map((flow) => this.flows.get(flow.id) as DiscoverFlow).filter(Boolean)
            ).catch(() => {});
            void LocalEngine.cacheSet(preferencesKey(BINDINGS_KEY, uid), res.data.bindings).catch(() => {});
          } else {
            await pullAndSyncUserFlowInstalls(uid).catch(() => null);
          }
        }

        this.hydratedFor = uid;
        this.emit('hydrated');
      } catch {
        this.hydratedFor = uid;
        this.emit('hydrate-error');
      } finally {
        this.hydrating = null;
      }
    })();

    return this.hydrating;
  }

  getFlow(flowId: string): DiscoverFlow | null {
    return this.flows.get(flowId) || null;
  }

  listFlows(): DiscoverFlow[] {
    return Array.from(this.flows.values());
  }

  listInstalledFlows(): DiscoverFlow[] {
    return Array.from(this.flows.values()).filter((flow) => this.installed.has(flow.id));
  }

  isInstalled(flowId: string): boolean {
    return this.installed.has(flowId);
  }

  resolve(flowId: string, target?: FlowBindingTarget) {
    return resolveFlowBinding(Array.from(this.bindings.values()), flowId, target);
  }

  isEnabled(flowId: string, target?: FlowBindingTarget): boolean {
    return this.resolve(flowId, target).enabled;
  }

  isSurfaceAllowed(flowId: string, surface: FlowSurface, target?: FlowBindingTarget): boolean {
    const flow = this.flows.get(flowId);
    if (!flow) return false;
    const resolved = this.resolve(flowId, target);
    if (!resolved.enabled) return false;
    return this.flowSurfaces(flow, resolved.surfaces).includes(surface);
  }

  getEffectiveSurfaces(flowId: string, target?: FlowBindingTarget): FlowSurface[] {
    const flow = this.flows.get(flowId);
    if (!flow) return [];
    return this.flowSurfaces(flow, this.resolve(flowId, target).surfaces);
  }

  getEffectiveConfig(flowId: string, target?: FlowBindingTarget): Record<string, unknown> {
    return this.resolve(flowId, target).config;
  }

  /** Installed + enabled + allowed on the given surface, resolved step config included. */
  getActiveFlows(surface: FlowSurface, target?: FlowBindingTarget): Array<{
    flow: DiscoverFlow;
    config: Record<string, unknown>;
  }> {
    const out: Array<{ flow: DiscoverFlow; config: Record<string, unknown> }> = [];
    for (const flow of this.flows.values()) {
      if (!this.installed.has(flow.id)) continue;
      const resolved = this.resolve(flow.id, target);
      if (!resolved.enabled) continue;
      if (!this.flowSurfaces(flow, resolved.surfaces).includes(surface)) continue;
      out.push({ flow, config: resolved.config });
    }
    return out;
  }

  getUiContributions(slot: FlowSlot, surface: FlowSurface = 'web'): FlowUiItem[] {
    const items: FlowUiItem[] = [];
    for (const { flow } of this.getActiveFlows(surface)) {
      for (const contribution of flow.manifest?.ui || []) {
        if (contribution.slot !== slot) continue;
        items.push({ ...contribution, flowId: flow.id, flowName: flow.name });
      }
    }
    return items.sort((a, b) => (a.order ?? 500) - (b.order ?? 500));
  }

  private matchesTriggers(triggers: FlowTrigger[], event: FlowRuntimeEvent): boolean {
    return matchesFlowTriggers(triggers, event);
  }

  /** Fire every installed flow that matches — fire-and-forget so UI never blocks. */
  dispatch(event: FlowRuntimeEvent): void {
    if (typeof window === 'undefined') return;
    const target: FlowBindingTarget = {
      workspaceId: event.workspaceId ?? null,
      entityKind: event.kind ?? null,
      entityId: event.id ?? null,
    };
    const candidates = this.getActiveFlows('web', target).slice(0, MAX_FLOWS_PER_EVENT);
    for (const { flow, config } of candidates) {
      if (!this.matchesTriggers(flow.manifest?.triggers || [], event)) continue;
      void this.execute(flow, event, config, 0).catch(() => null);
    }
  }

  async runFlow(flowId: string, event?: Partial<FlowRuntimeEvent>): Promise<void> {
    const flow = this.flows.get(flowId);
    if (!flow) return;
    const resolved = this.resolve(flowId, {
      workspaceId: event?.workspaceId ?? null,
      entityKind: event?.kind ?? null,
      entityId: event?.id ?? null,
    });
    if (!resolved.enabled) return;
    const fullEvent: FlowRuntimeEvent = {
      type: event?.type || 'manual',
      kind: event?.kind,
      id: event?.id,
      row: event?.row,
      workspaceId: event?.workspaceId ?? null,
      actor: event?.actor ?? null,
      event: event?.event ?? null,
    };
    await this.execute(flow, fullEvent, resolved.config, 0);
  }

  private scopeFor(
    flow: DiscoverFlow,
    event: FlowRuntimeEvent,
    config: Record<string, unknown>,
    _depth: number,
    _runId: string
  ): Record<string, any> {
    return {
      object: event.row ?? (event.kind && event.id ? { id: event.id, kind: event.kind } : null),
      actor: event.actor ?? null,
      workspace: event.workspaceId ? { id: event.workspaceId } : null,
      config,
      event: event.event ?? null,
      flow: { id: flow.id, name: flow.name },
      inbox: null,
      steps: [] as unknown[],
    };
  }

  private async execute(
    flow: DiscoverFlow,
    event: FlowRuntimeEvent,
    config: Record<string, unknown>,
    depth: number
  ): Promise<void> {
    if (depth > MAX_DEPTH) return;
    this.ensureActions();

    const runId = ulid();
    const started = Date.now();
    const scopeData = this.scopeFor(flow, event, config, depth, runId);
    const scope: FlowRunScope = {
      userId: this.userId || 'guest',
      workspaceId: event.workspaceId ?? null,
      surface: 'web',
      object: event.kind && event.id ? { kind: event.kind, id: event.id, row: event.row } : null,
      actor: event.actor ?? null,
      event: event.event ?? null,
      config,
      depth,
      runId,
      flowId: flow.id,
    };

    let status: 'ok' | 'error' | 'skipped' = 'ok';
    let error: string | null = null;

    for (const step of flow.manifest?.steps || []) {
      if (step.condition && !evaluateCondition(step.condition, scopeData)) continue;
      try {
        const targetFlowId = step.flowId || (step.actionId === 'flow.run' ? String((step.params as any)?.flowId || '') : '');
        if (targetFlowId) {
          const target = this.flows.get(targetFlowId);
          if (target && this.installed.has(target.id)) {
            const resolved = this.resolve(target.id, {
              workspaceId: event.workspaceId ?? null,
              entityKind: event.kind ?? null,
              entityId: event.id ?? null,
            });
            if (resolved.enabled && this.flowSurfaces(target, resolved.surfaces).includes('web')) {
              await this.execute(target, event, resolved.config, depth + 1);
            }
          }
          continue;
        }

        const actionId = String(step.actionId || '');
        if (!actionId) continue;
        if (!flowActions.has(actionId)) {
          status = status === 'error' ? status : 'skipped';
          error = `Action not available: ${actionId}`;
          continue;
        }
        const params = interpolateParams((step.params || {}) as Record<string, any>, scopeData);
        const result = await flowActions.run(actionId, params, scope);
        (scopeData.steps as unknown[]).push(result);
        if (status === 'skipped') status = 'ok';
      } catch (err: any) {
        status = 'error';
        error = err?.message || String(err);
        if (!step.continueOnError) break;
      }
    }

    if (this.userId) {
      void recordFlowRunsSecure(
        [
          {
            flowId: flow.id,
            trigger: event.type,
            surface: 'web',
            status,
            entityKind: event.kind ?? null,
            entityId: event.id ?? null,
            workspaceId: event.workspaceId ?? null,
            output: status === 'ok' ? { runId } : null,
            error,
            durationMs: Date.now() - started,
          },
        ],
        undefined
      ).catch(() => null);
    }
  }

  async installFlow(flow: DiscoverFlow | string): Promise<boolean> {
    let definition = typeof flow === 'string' ? this.flows.get(flow) || null : normalizeFlow(flow);
    if (!definition) {
      const { getFlowPluginSecure } = await import('@/lib/actions/flow-plugins');
      const res = await getFlowPluginSecure(flow as string).catch(() => null);
      if (!res?.success || !res.data) return false;
      definition = normalizeFlow(res.data);
    }
    this.flows.set(definition.id, definition);
    this.installed.add(definition.id);
    installFlowLocal(definition.id, this.userId);
    this.emit('install');

    if (this.userId) {
      const jwt = await currentJwt();
      const res = await installFlowSecure({ flowId: definition.id, jwt }).catch(() => null);
      if (!res?.success) {
        toast.error('Could not save the install. It will sync on next sign-in.');
      }
    }
    return true;
  }

  async uninstallFlow(flowId: string): Promise<void> {
    this.installed.delete(flowId);
    uninstallFlowLocal(flowId, this.userId);
    this.emit('uninstall');
    if (this.userId) {
      const jwt = await currentJwt();
      await uninstallFlowPluginSecure(flowId, jwt).catch(() => null);
    }
  }

  async setEnabled(flowId: string, enabled: boolean, target?: FlowBindingTarget): Promise<void> {
    const scope = this.scopeFromTarget(target);
    await this.applyBinding(flowId, scope.scopeType, scope.scopeKey, { enabled });
  }

  async setSurfaces(flowId: string, surfaces: FlowSurface[] | null, target?: FlowBindingTarget): Promise<void> {
    const scope = this.scopeFromTarget(target);
    await this.applyBinding(flowId, scope.scopeType, scope.scopeKey, { surfaces });
  }

  async setConfig(
    flowId: string,
    config: Record<string, unknown> | null,
    target?: FlowBindingTarget
  ): Promise<void> {
    const scope = this.scopeFromTarget(target);
    await this.applyBinding(flowId, scope.scopeType, scope.scopeKey, { config });
  }

  private scopeFromTarget(target?: FlowBindingTarget): {
    scopeType: FlowBindingRow['scopeType'];
    scopeKey: string;
  } {
    if (target?.entityKind && target?.entityId) {
      return {
        scopeType: 'object',
        scopeKey: objectScopeKey(target.entityKind, target.entityId),
      };
    }
    if (target?.workspaceId) {
      return { scopeType: 'workspace', scopeKey: workspaceScopeKey(target.workspaceId) };
    }
    return { scopeType: 'user', scopeKey: 'user' };
  }

  private async applyBinding(
    flowId: string,
    scopeType: FlowBindingRow['scopeType'],
    scopeKey: string,
    patch: { enabled?: boolean; surfaces?: FlowSurface[] | null; config?: Record<string, unknown> | null }
  ): Promise<void> {
    const key = `${flowId}:${scopeType}:${scopeKey}`;
    const existing = this.bindings.get(key);
    const next: FlowBindingRow = {
      id: existing?.id || ulid(),
      userId: this.userId || 'guest',
      flowId,
      scopeType,
      scopeKey,
      enabled: patch.enabled ?? existing?.enabled ?? true,
      surfaces: patch.surfaces !== undefined ? (patch.surfaces ?? null) : existing?.surfaces ?? null,
      config: patch.config !== undefined ? (patch.config ?? null) : existing?.config ?? null,
    };
    this.bindings.set(key, next);
    this.emit('binding');

    if (this.userId) {
      void LocalEngine.cacheSet(preferencesKey(BINDINGS_KEY, this.userId), Array.from(this.bindings.values())).catch(
        () => {}
      );
      const jwt = await currentJwt();
      await setFlowBindingSecure({
        flowId,
        scopeType,
        scopeKey,
        enabled: patch.enabled,
        surfaces: patch.surfaces,
        config: patch.config,
        jwt,
      }).catch(() => null);
    }
  }
}

const globalKey = '__kylrixFlowRuntime__';
const existing = (globalThis as any)[globalKey] as FlowRuntime | undefined;

export const flowRuntime: FlowRuntime = existing || new FlowRuntime();
if (typeof globalThis !== 'undefined') {
  (globalThis as any)[globalKey] = flowRuntime;
}
