import type { FlowSurface } from './manifest';

export type FlowRunEntity = {
  kind: string;
  id: string;
  row?: Record<string, any>;
};

export type FlowRunScope = {
  userId: string;
  workspaceId?: string | null;
  surface: FlowSurface;
  /** The object / inbox item / event the trigger fired for. */
  object?: FlowRunEntity | null;
  actor?: { id: string; kind?: 'user' | 'agent' | 'system' } | null;
  event?: Record<string, any> | null;
  config?: Record<string, any>;
  /** Chain depth guards flow-to-flow composition. */
  depth: number;
  runId: string;
  flowId: string;
};

export type FlowActionHandler = (
  params: Record<string, any>,
  scope: FlowRunScope,
) => unknown | Promise<unknown>;

export type FlowActionDefinition = {
  id: string;
  label: string;
  /** Surfaces where the action is meaningful (UI actions are web-only). */
  surfaces: FlowSurface[];
  handler: FlowActionHandler;
};

export class FlowActionRegistry {
  private actions = new Map<string, FlowActionDefinition>();

  register(definition: FlowActionDefinition): void {
    this.actions.set(definition.id, definition);
  }

  registerMany(definitions: FlowActionDefinition[]): void {
    for (const d of definitions) this.register(d);
  }

  has(id: string): boolean {
    return this.actions.has(id);
  }

  get(id: string): FlowActionDefinition | undefined {
    return this.actions.get(id);
  }

  list(surface?: FlowSurface): FlowActionDefinition[] {
    const all = Array.from(this.actions.values());
    return surface ? all.filter((a) => a.surfaces.includes(surface)) : all;
  }

  async run(id: string, params: Record<string, any>, scope: FlowRunScope): Promise<unknown> {
    const action = this.actions.get(id);
    if (!action) {
      throw new Error(`Unknown flow action: ${id}`);
    }
    if (!action.surfaces.includes(scope.surface)) {
      throw new Error(`Action ${id} is not available on the ${scope.surface} surface`);
    }
    return action.handler(params, scope);
  }
}

export const flowActions = new FlowActionRegistry();

/** Standard action ids used by built-ins and the marketplace filter UI. */
export const FLOW_ACTION_GROUPS: Record<string, string[]> = {
  objects: [
    'objects.idea.create',
    'objects.idea.update',
    'objects.goal.create',
    'objects.goal.update',
    'objects.form.create',
    'objects.event.create',
    'objects.vault.secret.create',
  ],
  collaboration: ['inbox.send', 'inbox.notify', 'notify.user', 'threads.comment', 'workspace.notify'],
  intelligence: ['ai.summarize', 'ai.classify', 'ai.extract_tasks', 'search.ecosystem', 'data.latest_digest'],
  ui: ['ui.notify', 'ui.toast', 'ui.widget', 'ui.mode', 'ui.navigate', 'ui.open_sidekick'],
  composition: ['flow.run', 'flow.emit'],
};
