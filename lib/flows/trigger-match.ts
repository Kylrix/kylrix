import type { FlowEntityKind, FlowTrigger } from '@/lib/flows/manifest';

export type FlowEventLike = {
  type: string;
  kind?: FlowEntityKind | string;
  row?: Record<string, any> | null;
};

/** Shared trigger matcher used by the web runtime and the server surfaces. */
export function matchesFlowTriggers(triggers: FlowTrigger[], event: FlowEventLike): boolean {
  const action = event.type.split('.').pop();
  return triggers.some((trigger) => {
    const typeMatch =
      trigger.type === 'manual'
        ? false
        : trigger.type === event.type ||
          (trigger.type.startsWith('object.') && trigger.type.endsWith(`.${action}`)) ||
          (trigger.type === 'object.updated' && event.type.endsWith('.updated')) ||
          (trigger.type === 'object.created' && event.type.endsWith('.created')) ||
          (trigger.type === 'object.deleted' && event.type.endsWith('.deleted'));
    if (!typeMatch) return false;
    if (trigger.entityKinds?.length && event.kind && !trigger.entityKinds.includes(event.kind as FlowEntityKind)) {
      return false;
    }
    if (trigger.tags?.length) {
      const tags = event.row?.tags;
      const list: string[] = Array.isArray(tags)
        ? tags.map(String)
        : typeof tags === 'string'
          ? tags.split(',').map((tag) => tag.trim()).filter(Boolean)
          : [];
      if (!trigger.tags.some((tag) => list.includes(tag))) return false;
    }
    return true;
  });
}
