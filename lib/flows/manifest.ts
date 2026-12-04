import type { WorkflowChain, WorkflowStep } from '@/lib/workflow-engine';

/**
 * Live flow manifests turn a stored WorkflowChain into an installable plugin:
 * triggers decide when it runs, surfaces decide where it is allowed to run,
 * steps are executed by the action registry, and ui entries let a flow extend
 * the shell (topbar, sidebar, agent panel, object toolbar) without a reload.
 */

export type FlowSurface = 'web' | 'mcp' | 'api';

export type FlowKind = 'automation' | 'ui' | 'agent' | 'integration';

export type FlowTriggerType =
  | 'object.created'
  | 'object.updated'
  | 'object.deleted'
  | 'note.created'
  | 'note.updated'
  | 'goal.created'
  | 'goal.updated'
  | 'form.created'
  | 'form.updated'
  | 'event.created'
  | 'event.updated'
  | 'vault.created'
  | 'vault.updated'
  | 'inbox.created'
  | 'workspace.updated'
  | 'schedule'
  | 'manual'
  | 'ui.action';

export type FlowEntityKind =
  | 'note'
  | 'goal'
  | 'form'
  | 'event'
  | 'vault'
  | 'totp'
  | 'workspace'
  | 'inbox'
  | 'flow';

export type FlowTrigger = {
  type: FlowTriggerType;
  /** Restrict to entity kinds; empty = every kind for object.* triggers. */
  entityKinds?: FlowEntityKind[];
  /** Only run when the object carries one of these tags. */
  tags?: string[];
  /** Small expression over `object`, `actor`, `workspace` (e.g. "object.isPinned === true"). */
  condition?: string;
  /** Interval for schedule triggers (e.g. "15m"). */
  every?: string;
};

export type FlowStep = WorkflowStep & {
  /** Action arguments; supports {{object.title}}, {{actor.id}}, {{workspace.id}}. */
  params?: Record<string, unknown>;
  /** Run only when this expression is truthy. */
  condition?: string;
  /** Invoke another flow as a building block. */
  flowId?: string;
  /** Keep going when a step throws. */
  continueOnError?: boolean;
};

export type FlowSlot =
  | 'topbar'
  | 'sidebar'
  | 'agent-header'
  | 'agent-footer'
  | 'object-toolbar'
  | 'note-card';

export type FlowUiContribution = {
  slot: FlowSlot;
  type: 'button' | 'widget' | 'mode';
  /** Preset renderer registered by the host shell. */
  preset: string;
  label: string;
  icon?: string;
  actionId?: string;
  params?: Record<string, unknown>;
  /** Ordering inside the slot (lower first). */
  order?: number;
};

export type FlowManifest = {
  manifestVersion: 1;
  kind: FlowKind;
  surfaces: FlowSurface[];
  triggers: FlowTrigger[];
  steps: FlowStep[];
  ui?: FlowUiContribution[];
  /** JSON-ish config schema: { field: { type, default, label } }. */
  config?: Record<string, { type: 'string' | 'number' | 'boolean'; default?: unknown; label?: string }>;
  /** Action ids the flow relies on (informational, used by review + marketplace filters). */
  capabilities?: string[];
  /** Minimum app version (semver-ish string comparison). */
  requires?: string;
  /** Flows this flow chains into (declarative graph edges). */
  composes?: string[];
};

export const DEFAULT_SURFACES: FlowSurface[] = ['web', 'mcp', 'api'];

export function isFlowSurface(value: unknown): value is FlowSurface {
  return value === 'web' || value === 'mcp' || value === 'api';
}

function coerceSurfaces(value: unknown): FlowSurface[] {
  if (!Array.isArray(value)) return [...DEFAULT_SURFACES];
  const out = value.filter(isFlowSurface);
  return out.length ? out : [...DEFAULT_SURFACES];
}

function coerceSteps(value: unknown): FlowStep[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((s) => s && typeof s === 'object' && (typeof (s as any).actionId === 'string' || typeof (s as any).flowId === 'string'))
    .map((s: any) => ({
      actionId: String(s.actionId || ''),
      timestamp: String(s.timestamp || ''),
      importance: s.importance === 'low' ? 'low' : 'high',
      metadata: s.metadata && typeof s.metadata === 'object' ? s.metadata : undefined,
      isDynamic: Boolean(s.isDynamic),
      negationActionId: s.negationActionId ?? null,
      params: s.params && typeof s.params === 'object' ? s.params : undefined,
      condition: typeof s.condition === 'string' ? s.condition : undefined,
      flowId: typeof s.flowId === 'string' ? s.flowId : undefined,
      continueOnError: Boolean(s.continueOnError),
    }));
}

function coerceTriggers(value: unknown): FlowTrigger[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((t) => t && typeof t === 'object' && typeof (t as any).type === 'string')
    .map((t: any) => ({
      type: t.type as FlowTriggerType,
      entityKinds: Array.isArray(t.entityKinds) ? t.entityKinds : undefined,
      tags: Array.isArray(t.tags) ? t.tags.map(String) : undefined,
      condition: typeof t.condition === 'string' ? t.condition : undefined,
      every: typeof t.every === 'string' ? t.every : undefined,
    }));
}

function coerceUi(value: unknown): FlowUiContribution[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((u) => u && typeof u === 'object' && typeof (u as any).slot === 'string' && typeof (u as any).preset === 'string')
    .map((u: any) => ({
      slot: u.slot as FlowSlot,
      type: u.type === 'widget' || u.type === 'mode' ? u.type : 'button',
      preset: String(u.preset),
      label: String(u.label || u.preset),
      icon: typeof u.icon === 'string' ? u.icon : undefined,
      actionId: typeof u.actionId === 'string' ? u.actionId : undefined,
      params: u.params && typeof u.params === 'object' ? u.params : undefined,
      order: Number.isFinite(u.order) ? Number(u.order) : 500,
    }));
}

/** Defaults for legacy flows that predate manifests (still runnable as manual plugins). */
export function defaultManifest(flow: Pick<WorkflowChain, 'steps'>): FlowManifest {
  return {
    manifestVersion: 1,
    kind: 'automation',
    surfaces: [...DEFAULT_SURFACES],
    triggers: [{ type: 'manual' }],
    steps: coerceSteps(flow.steps),
  };
}

/**
 * Merge a raw manifest with the numeric WorkflowStep list stored in `workflows.steps`.
 * The manifest is authoritative when present; legacy rows fall back to manual execution.
 */
export function normalizeManifest(raw: unknown, fallbackSteps: unknown): FlowManifest {
  if (!raw || typeof raw !== 'object') {
    return defaultManifest({ steps: Array.isArray(fallbackSteps) ? fallbackSteps : [] } as WorkflowChain);
  }
  const m = raw as any;
  const steps = coerceSteps(m.steps).length ? coerceSteps(m.steps) : coerceSteps(fallbackSteps);
  const kind: FlowKind = ['automation', 'ui', 'agent', 'integration'].includes(m.kind) ? m.kind : 'automation';
  return {
    manifestVersion: 1,
    kind,
    surfaces: coerceSurfaces(m.surfaces),
    triggers: coerceTriggers(m.triggers),
    steps,
    ui: coerceUi(m.ui),
    config: m.config && typeof m.config === 'object' ? m.config : undefined,
    capabilities: Array.isArray(m.capabilities) ? m.capabilities.map(String) : undefined,
    requires: typeof m.requires === 'string' ? m.requires : undefined,
    composes: Array.isArray(m.composes) ? m.composes.map(String) : undefined,
  };
}

/** Read manifest/surfaces/triggers columns from a workflows row. */
export function manifestFromRow(row: any, stepsFallback?: unknown): FlowManifest {
  let raw = row?.manifest ?? row?.metadataManifest ?? null;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = null;
    }
  }
  if (!raw) {
    // Build a manifest from the dedicated columns for rows written by newer clients.
    let surfaces: unknown = row?.surfaces;
    let triggers: unknown = row?.triggers;
    if (typeof surfaces === 'string') {
      try { surfaces = JSON.parse(surfaces); } catch { surfaces = undefined; }
    }
    if (typeof triggers === 'string') {
      try { triggers = JSON.parse(triggers); } catch { triggers = undefined; }
    }
    if (surfaces || triggers) {
      raw = { surfaces, triggers };
    }
  }
  return normalizeManifest(raw, stepsFallback ?? row?.steps);
}

export function parseJsonArray(value: unknown): any[] {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string') return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function parseJsonObject(value: unknown): Record<string, any> {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, any>;
  if (typeof value !== 'string') return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}
