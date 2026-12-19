'use client';

import { LocalEngine } from '@/lib/services/LocalEngine';
import { getRxDB } from '@/lib/webrtc/RxDBManager';
import { projectObjectsKindCacheKey } from '@/lib/projects/projects-cache';

export const MOVE_OBJECT_EVENT = 'kylrix:object-workspace-moved';

type MoveKind =
  | 'note'
  | 'goal'
  | 'event'
  | 'form'
  | 'credential'
  | 'totp'
  | 'flow'
  | 'agent_session';

export type WorkspaceMoveDetail = {
  entityKind: MoveKind;
  entityId: string;
  sourceWorkspaceId: string | null;
  targetWorkspaceId: string | null;
  isWorkspace: boolean;
  updatedAt: string;
  entity: any;
  row: any | null;
  previousWorkspaceId?: string | null;
};

export type MoveObjectToWorkspaceInput = {
  entityKind: string;
  entityId: string;
  targetWorkspaceId?: string | null;
  sourceWorkspaceId?: string | null;
  userId?: string | null;
  entity?: any;
};

const sessionMoves = new Map<string, WorkspaceMoveDetail>();

const PERSONAL_MARKERS = new Set(['personal', 'inbox', 'default', 'guest']);

export function normalizeMoveEntityKind(rawKind: string): MoveKind {
  const lower = String(rawKind || '').trim().toLowerCase();
  switch (lower) {
    case 'note':
    case 'notes':
    case 'idea':
    case 'ideas':
      return 'note';
    case 'task':
    case 'tasks':
    case 'goal':
    case 'goals':
      return 'goal';
    case 'event':
    case 'events':
    case 'calendar_event':
      return 'event';
    case 'form':
    case 'forms':
      return 'form';
    case 'credential':
    case 'credentials':
    case 'password':
    case 'passwords':
    case 'secret':
    case 'secrets':
    case 'vault':
    case 'vault_item':
    case 'vault_items':
      return 'credential';
    case 'totp':
    case 'totps':
    case 'totp_secret':
    case 'totp_secrets':
      return 'totp';
    case 'flow':
    case 'flows':
    case 'workflow':
    case 'workflows':
      return 'flow';
    case 'agent_session':
    case 'agentic_session':
    case 'agentic_sessions':
    case 'agentsession':
    case 'agent-session':
    case 'agent_sessions':
      return 'agent_session';
    default:
      return (lower || 'note') as MoveKind;
  }
}

export function workspaceMoveKindsMatch(a: string, b: string): boolean {
  return normalizeMoveEntityKind(a) === normalizeMoveEntityKind(b);
}

function normalizeWorkspaceId(
  value: string | null | undefined,
  userId?: string | null,
): string | null {
  const raw = String(value || '').trim();
  if (!raw) return null;
  if (PERSONAL_MARKERS.has(raw.toLowerCase())) return null;
  if (userId && raw === userId) return null;
  return raw;
}

function entityIdOf(item: any): string {
  return String(item?.$id || item?.id || '').trim();
}

function matchesEntity(item: any, entityId: string): boolean {
  return Boolean(item && typeof item === 'object' && entityIdOf(item) === entityId);
}

function parseMetadataObject(raw: any): Record<string, any> | null {
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch {}
    return null;
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return { ...raw };
  return null;
}

function mergeMetadata(raw: any, target: string | null, now: string, forceString: boolean): any {
  const base = parseMetadataObject(raw) || {};
  const merged = {
    ...base,
    isWorkspace: Boolean(target),
    workspaceId: target || null,
    projectId: target || null,
    updatedAt: now,
  };
  if (forceString || typeof raw === 'string' || raw == null) return JSON.stringify(merged);
  return merged;
}

export function applyWorkspaceMoveToItem<T>(
  item: T,
  move: { entityKind: string; targetWorkspaceId?: string | null; updatedAt?: string },
): T {
  if (!item || typeof item !== 'object') return item;
  const kind = normalizeMoveEntityKind(move.entityKind);
  const target = normalizeWorkspaceId(move.targetWorkspaceId ?? null);
  const now = String(move.updatedAt || new Date().toISOString());
  const isWorkspace = Boolean(target);
  const projectIdValue = kind === 'goal' ? target || 'inbox' : target || null;
  const next: any = {
    ...(item as any),
    isWorkspace,
    workspaceId: target || null,
    projectId: projectIdValue,
    is_workspace: isWorkspace,
    workspace_id: target || null,
    project_id: projectIdValue,
    updatedAt: now,
  };
  if ('$updatedAt' in (item as any)) next.$updatedAt = now;
  if (kind === 'totp' || (item as any).metadata !== undefined) {
    next.metadata = mergeMetadata((item as any).metadata, target, now, kind === 'totp');
  }
  if (kind === 'goal' || kind === 'note') {
    const rawTags = (item as any).tags;
    if (rawTags !== undefined && rawTags !== null) {
      let tags: string[] = [];
      if (Array.isArray(rawTags)) {
        tags = rawTags.map((t) => String(t));
      } else if (typeof rawTags === 'string' && rawTags.trim()) {
        try {
          const parsed = JSON.parse(rawTags);
          if (Array.isArray(parsed)) tags = parsed.map((t) => String(t));
          else tags = rawTags.split(',').map((t) => t.trim()).filter(Boolean);
        } catch {
          tags = rawTags.split(',').map((t) => t.trim()).filter(Boolean);
        }
      }
      const cleaned = tags.filter(
        (tag) =>
          !tag.startsWith('project:') &&
          !tag.startsWith('workspace:') &&
          !tag.startsWith('ws:'),
      );
      if (target) cleaned.push(`project:${target}`);
      if (typeof rawTags === 'string') next.tags = JSON.stringify(cleaned);
      else if (Array.isArray(rawTags)) next.tags = cleaned;
    }
  }
  return next as T;
}

function extractListItems(cached: any): any[] | null {
  if (Array.isArray(cached)) return cached;
  if (!cached || typeof cached !== 'object') return null;
  if (Array.isArray(cached.rows)) return cached.rows;
  if (Array.isArray(cached.notes)) return cached.notes;
  if (Array.isArray(cached.data)) return cached.data;
  return null;
}

function getKindAliases(kind: MoveKind): string[] {
  switch (kind) {
    case 'note':
      return ['note', 'notes', 'idea', 'ideas'];
    case 'goal':
      return ['goal', 'goals', 'task', 'tasks'];
    case 'event':
      return ['event', 'events', 'calendar_event'];
    case 'form':
      return ['form', 'forms'];
    case 'credential':
      return ['credential', 'credentials', 'password', 'passwords', 'secret', 'secrets', 'vault', 'vault_item', 'vault_items'];
    case 'totp':
      return ['totp', 'totps', 'totp_secret', 'totp_secrets'];
    case 'flow':
      return ['flow', 'flows', 'workflow', 'workflows'];
    case 'agent_session':
      return ['agent_session', 'agent_sessions', 'agentic_session', 'agentic_sessions', 'agentsession', 'session'];
  }
}

function detailCacheKeys(kind: MoveKind, entityId: string): string[] {
  switch (kind) {
    case 'note':
      return [`note_${entityId}`, `local:note:${entityId}`];
    case 'goal':
      return [`goal_${entityId}`, `local:goal:${entityId}`, `local:task:${entityId}`];
    case 'form':
      return [`form_${entityId}`, `local:form:${entityId}`];
    case 'event':
      return [`event_${entityId}`, `local:event:${entityId}`];
    case 'credential':
      return [`cred_${entityId}`, `local:credential:${entityId}`, `local:password:${entityId}`, `local:secret:${entityId}`];
    case 'totp':
      return [`totp_${entityId}`, `local:totp:${entityId}`];
    case 'flow':
      return [`flow_${entityId}`, `local:flow:${entityId}`];
    case 'agent_session':
      return [`agent_session_${entityId}`, `local:agent_session:${entityId}`];
  }
}

function globalListKeys(kind: MoveKind, userId: string): string[] {
  switch (kind) {
    case 'note':
      return [
        `f_notes_list_${userId}`,
        `f_ideas_${userId}`,
        `f_ideas_all`,
        `f_ideas_guest`,
        `f_notes_list`,
        `f_notes_list_guest`,
        `initial_notes_${userId}`,
      ];
    case 'goal':
      return [
        `f_goals_list_${userId}`,
        `f_goals_list`,
        `f_tasks_${userId}`,
        `f_tasks_list`,
      ];
    case 'form':
      return [
        `f_forms_list_${userId}`,
        `f_forms_${userId}`,
        `f_forms_list`,
      ];
    case 'event':
      return [
        `f_events_list_${userId}`,
        `f_events_list`,
        `f_events_${userId}`,
        `f_events_all`,
      ];
    case 'credential':
      return [
        `vault_credentials_${userId}`,
        `f_vault_creds_${userId}`,
        `f_vault_creds`,
      ];
    case 'totp':
      return [
        `vault_totp_${userId}`,
        `f_vault_totp_${userId}`,
        `f_vault_totp`,
      ];
    case 'flow':
      return [`f_flows_list_${userId}`, `f_flows_list`];
    case 'agent_session':
      return [`f_agent_sessions_${userId}`, `f_agent_sessions`];
  }
}

function workspaceListKeys(
  kind: MoveKind,
  userId: string,
  sourceWs: string | null,
  targetWs: string | null,
): Array<{ key: string; append: boolean }> {
  const out: Array<{ key: string; append: boolean }> = [];
  const push = (key: string, append: boolean) => {
    if (!key) return;
    if (!out.some((entry) => entry.key === key)) out.push({ key, append });
    else if (append) {
      const existing = out.find((entry) => entry.key === key);
      if (existing) existing.append = true;
    }
  };

  if (kind === 'credential') {
    const personalKeys = [
      `vault_credentials_${userId}_personal`,
      `vault_credentials_guest_personal`,
    ];
    for (const key of personalKeys) push(key, targetWs === null);
    if (sourceWs) {
      push(`vault_credentials_${userId}_${sourceWs}`, targetWs === sourceWs);
      push(`vault_credentials_guest_${sourceWs}`, targetWs === sourceWs);
    }
    if (targetWs) {
      push(`vault_credentials_${userId}_${targetWs}`, true);
      push(`vault_credentials_guest_${targetWs}`, true);
    }
  } else if (kind === 'totp') {
    const personalKeys = [
      `vault_totp_${userId}_personal`,
      `vault_totp_guest_personal`,
    ];
    for (const key of personalKeys) push(key, targetWs === null);
    if (sourceWs) {
      push(`vault_totp_${userId}_${sourceWs}`, targetWs === sourceWs);
      push(`vault_totp_guest_${sourceWs}`, targetWs === sourceWs);
    }
    if (targetWs) {
      push(`vault_totp_${userId}_${targetWs}`, true);
      push(`vault_totp_guest_${targetWs}`, true);
    }
  } else if (kind === 'form') {
    push(`f_forms_list_${userId}_personal`, targetWs === null);
    if (sourceWs) push(`f_forms_list_${userId}_${sourceWs}`, targetWs === sourceWs);
    if (targetWs) push(`f_forms_list_${userId}_${targetWs}`, true);
  }

  return out;
}

function sourceWorkspaceFromSnapshot(kind: MoveKind, snapshot: any): string | null {
  if (!snapshot || typeof snapshot !== 'object') return null;
  const meta = parseMetadataObject(snapshot.metadata);
  if (kind === 'totp' || kind === 'flow') {
    const raw = meta?.workspaceId || meta?.projectId;
    return normalizeWorkspaceId(raw);
  }
  const raw = snapshot.workspaceId || snapshot.projectId || snapshot.workspace_id || snapshot.project_id || meta?.workspaceId || meta?.projectId;
  return normalizeWorkspaceId(raw);
}

async function readEntitySnapshot(
  kind: MoveKind,
  entityId: string,
  userId: string,
  preferredSource?: string | null,
): Promise<any | null> {
  for (const key of detailCacheKeys(kind, entityId)) {
    try {
      const cached = await LocalEngine.cacheGet<any>(key);
      if (cached && typeof cached === 'object') {
        if (matchesEntity(cached, entityId)) return cached;
        if (cached.data && matchesEntity(cached.data, entityId)) return cached.data;
      }
    } catch {}
  }

  for (const key of globalListKeys(kind, userId)) {
    try {
      const cached = await LocalEngine.cacheGet<any>(key);
      const list = extractListItems(cached);
      const found = list?.find((item) => matchesEntity(item, entityId));
      if (found) return found;
    } catch {}
  }

  if (preferredSource) {
    const extraKeys = new Set<string>([
      `f_shared_ws_${preferredSource}_${kind}`,
      ...getKindAliases(kind).map((alias) => `f_shared_ws_${preferredSource}_${alias}`),
    ]);
    if (kind === 'credential') {
      extraKeys.add(`vault_credentials_${userId}_${preferredSource}`);
      extraKeys.add(`vault_credentials_guest_${preferredSource}`);
    } else if (kind === 'totp') {
      extraKeys.add(`vault_totp_${userId}_${preferredSource}`);
      extraKeys.add(`vault_totp_guest_${preferredSource}`);
    } else if (kind === 'form') {
      extraKeys.add(`f_forms_list_${userId}_${preferredSource}`);
    }
    for (const key of extraKeys) {
      try {
        const cached = await LocalEngine.cacheGet<any>(key);
        const list = extractListItems(cached);
        const found = list?.find((item) => matchesEntity(item, entityId));
        if (found) return found;
      } catch {}
    }
  }

  try {
    const db: any = await getRxDB().catch(() => null);
    if (db) {
      const collection =
        kind === 'note' ? db.notes :
        kind === 'goal' ? db.tasks :
        kind === 'form' ? db.forms :
        kind === 'event' ? db.events :
        null;
      if (collection) {
        const doc = await collection.findOne(entityId).exec().catch(() => null);
        if (doc) {
          const data = typeof doc.toJSON === 'function' ? doc.toJSON() : doc;
          return { ...data, $id: entityId, id: entityId };
        }
      }
    }
  } catch {}

  return null;
}

async function patchListCacheKey(
  key: string,
  entityId: string,
  kind: MoveKind,
  targetWs: string | null,
  now: string,
  snapshot: any | null,
  append: boolean,
) {
  try {
    const cached = await LocalEngine.cacheGet<any>(key);
    if (cached == null) return;

    const mappedSnapshot = snapshot
      ? applyWorkspaceMoveToItem(snapshot, { entityKind: kind, targetWorkspaceId: targetWs, updatedAt: now })
      : null;
    let changed = false;

    const updateArray = (items: any[]): any[] => {
      let found = false;
      const next = items.map((item) => {
        if (!matchesEntity(item, entityId)) return item;
        found = true;
        changed = true;
        return applyWorkspaceMoveToItem(item, {
          entityKind: kind,
          targetWorkspaceId: targetWs,
          updatedAt: now,
        });
      });
      if (!found && append && mappedSnapshot) {
        changed = true;
        return [mappedSnapshot, ...next];
      }
      return next;
    };

    if (Array.isArray(cached)) {
      const next = updateArray(cached);
      if (changed) await LocalEngine.cacheSet(key, next);
      return;
    }

    if (typeof cached === 'object') {
      const next: Record<string, any> = { ...cached };
      if (Array.isArray(cached.rows)) {
        const prevRows = cached.rows;
        next.rows = updateArray(prevRows);
        if (typeof cached.total === 'number') next.total = next.rows.length;
      }
      if (Array.isArray(cached.notes)) {
        next.notes = updateArray(cached.notes);
        if (typeof cached.totalNotes === 'number') next.totalNotes = next.notes.length;
      }
      if (Array.isArray(cached.data)) {
        next.data = updateArray(cached.data);
      }
      if (changed) await LocalEngine.cacheSet(key, next);
    }
  } catch {}
}

async function patchDetailCacheKeys(
  kind: MoveKind,
  entityId: string,
  targetWs: string | null,
  now: string,
  snapshot: any | null,
) {
  const keys = detailCacheKeys(kind, entityId);
  const mappedSnapshot = snapshot
    ? applyWorkspaceMoveToItem(snapshot, { entityKind: kind, targetWorkspaceId: targetWs, updatedAt: now })
    : null;

  await Promise.allSettled(
    keys.map(async (key) => {
      try {
        const cached = await LocalEngine.cacheGet<any>(key);
        let found: any = null;
        if (cached && typeof cached === 'object') {
          if (matchesEntity(cached, entityId)) found = cached;
          else if (cached.data && matchesEntity(cached.data, entityId)) found = cached.data;
        }
        if (found) {
          const updated = applyWorkspaceMoveToItem(found, {
            entityKind: kind,
            targetWorkspaceId: targetWs,
            updatedAt: now,
          });
          if (cached?.data && found === cached.data) {
            await LocalEngine.cacheSet(key, { ...cached, data: updated });
          } else {
            await LocalEngine.cacheSet(key, updated);
          }
        } else if (mappedSnapshot) {
          await LocalEngine.cacheSet(key, mappedSnapshot);
        }
      } catch {}
    }),
  );
}

async function patchRxDbEntity(
  kind: MoveKind,
  entityId: string,
  targetWs: string | null,
  now: string,
  snapshot: any | null,
) {
  try {
    const db: any = await getRxDB().catch(() => null);
    if (!db) return;
    if (kind === 'note' && db.notes) {
      const doc = await db.notes.findOne(entityId).exec().catch(() => null);
      if (doc) {
        const meta = mergeMetadata(
          snapshot?.metadata ?? doc.metadata,
          targetWs,
          now,
          true,
        );
        await doc.patch({ metadata: meta, updatedAt: now }).catch(() => {});
      }
    } else if (kind === 'goal' && db.tasks) {
      const doc = await db.tasks.findOne(entityId).exec().catch(() => null);
      if (doc) {
        await doc.patch({ projectId: targetWs || 'inbox', updatedAt: now }).catch(() => {});
      }
    } else if (kind === 'form' && db.forms) {
      const doc = await db.forms.findOne(entityId).exec().catch(() => null);
      if (doc) {
        await doc.patch({
          projectId: targetWs || null,
          isWorkspace: Boolean(targetWs),
          updatedAt: now,
        }).catch(() => {});
      }
    } else if (kind === 'event' && db.events) {
      const doc = await db.events.findOne(entityId).exec().catch(() => null);
      if (doc) {
        await doc.patch({
          projectId: targetWs || null,
          workspaceId: targetWs || null,
          isWorkspace: Boolean(targetWs),
          updatedAt: now,
        }).catch(() => {});
      }
    }
  } catch {}
}

function joinCacheKeys(workspaceId: string, kind: MoveKind): string[] {
  const keys = new Set<string>();
  keys.add(`project_objects_${workspaceId}`);
  const aliasSet = new Set([kind, ...getKindAliases(kind)]);
  for (const alias of aliasSet) {
    keys.add(projectObjectsKindCacheKey(workspaceId, alias));
    keys.add(`project_objects_${workspaceId}_${alias}`);
  }
  return Array.from(keys);
}

async function removeJoinFromCaches(
  workspaceId: string,
  entityId: string,
  kind: MoveKind,
) {
  const aliases = new Set(getKindAliases(kind));
  await Promise.allSettled(
    joinCacheKeys(workspaceId, kind).map(async (key) => {
      try {
        const cached = await LocalEngine.cacheGet<any>(key);
        if (cached == null) return;
        const removeRows = (rows: any[]) =>
          rows.filter((row) => {
            if (!row || String(row.entityId || '') !== entityId) return true;
            const rowKind = String(row.entityKind || '').trim().toLowerCase();
            return rowKind ? !aliases.has(rowKind) : false;
          });
        if (Array.isArray(cached)) {
          const next = removeRows(cached);
          if (next.length !== cached.length) await LocalEngine.cacheSet(key, next);
        } else if (cached && typeof cached === 'object') {
          if (Array.isArray(cached.rows)) {
            const nextRows = removeRows(cached.rows);
            if (nextRows.length !== cached.rows.length) {
              await LocalEngine.cacheSet(key, {
                ...cached,
                rows: nextRows,
                total: nextRows.length,
              });
            }
          }
          if (Array.isArray(cached.projectObjects)) {
            const nextRows = removeRows(cached.projectObjects);
            if (nextRows.length !== cached.projectObjects.length) {
              await LocalEngine.cacheSet(key, { ...cached, projectObjects: nextRows });
            }
          }
        }
      } catch {}
    }),
  );
}

async function addJoinToCaches(
  workspaceId: string,
  entityId: string,
  kind: MoveKind,
  userId: string,
  now: string,
  snapshot: any | null,
) {
  const aliases = new Set(getKindAliases(kind));
  const tempId = `local-move:${workspaceId}:${kind}:${entityId}`;
  const row = {
    $id: tempId,
    id: tempId,
    workspaceId,
    projectId: workspaceId,
    entityKind: kind,
    entityId,
    userId,
    createdAt: now,
    _optimistic: true,
  };
  await Promise.allSettled(
    joinCacheKeys(workspaceId, kind).map(async (key) => {
      try {
        const cached = await LocalEngine.cacheGet<any>(key);
        if (cached == null) return;
        const upsertRows = (rows: any[]) => {
          const filtered = rows.filter((existing) => {
            if (!existing || String(existing.entityId || '') !== entityId) return true;
            const existingKind = String(existing.entityKind || '').trim().toLowerCase();
            return existingKind ? !aliases.has(existingKind) : false;
          });
          return [row, ...filtered];
        };
        if (Array.isArray(cached)) {
          await LocalEngine.cacheSet(key, upsertRows(cached));
        } else if (cached && typeof cached === 'object') {
          if (Array.isArray(cached.rows)) {
            const nextRows = upsertRows(cached.rows);
            await LocalEngine.cacheSet(key, { ...cached, rows: nextRows, total: nextRows.length });
          }
          if (Array.isArray(cached.projectObjects)) {
            await LocalEngine.cacheSet(key, {
              ...cached,
              projectObjects: upsertRows(cached.projectObjects),
            });
          }
        }
      } catch {}
    }),
  );
  return row;
}

async function setPersonalMembershipCache(
  kind: MoveKind,
  entityId: string,
  userId: string,
  inPersonal: boolean,
) {
  if (!userId || userId === 'guest') return;
  try {
    const keys = new Set<string>([
      `personal_ws_${kind}_${userId}`,
      ...getKindAliases(kind).map((alias) => `personal_ws_${alias}_${userId}`),
    ]);
    await Promise.allSettled(
      Array.from(keys).map(async (key) => {
        const existing = (await LocalEngine.cacheGet<string[]>(key)) || [];
        const set = new Set(Array.isArray(existing) ? existing : []);
        if (inPersonal) set.add(entityId);
        else set.delete(entityId);
        await LocalEngine.cacheSet(key, Array.from(set));
      }),
    );
  } catch {}
}

async function invalidateWorkspaceMoveCaches(
  kind: MoveKind,
  sourceWs: string | null,
  targetWs: string | null,
) {
  const aliases = getKindAliases(kind);
  const keys = new Set<string>();
  for (const ws of [sourceWs, targetWs]) {
    if (!ws) continue;
    keys.add(`ws_items_${ws}`);
    keys.add(`project_detail_${ws}`);
    for (const alias of aliases) {
      keys.add(`f_shared_ws_${ws}_${alias}`);
    }
  }
  await Promise.allSettled(Array.from(keys).map((key) => LocalEngine.cacheDelete(key)));
}

export async function moveObjectToWorkspaceLocalFirst(
  input: MoveObjectToWorkspaceInput,
): Promise<WorkspaceMoveDetail> {
  const kind = normalizeMoveEntityKind(input.entityKind);
  const entityId = String(input.entityId || '').trim();
  if (!entityId) throw new Error('Missing object id');
  const userId = String(input.userId || 'guest');
  const targetWs = normalizeWorkspaceId(input.targetWorkspaceId ?? null, userId);
  const now = new Date().toISOString();

  const sourceProvided = input.sourceWorkspaceId !== undefined;
  let sourceWs = sourceProvided
    ? normalizeWorkspaceId(input.sourceWorkspaceId ?? null, userId)
    : null;

  const snapshot =
    (input.entity && typeof input.entity === 'object' ? input.entity : null) ||
    (await readEntitySnapshot(kind, entityId, userId, sourceWs));

  if (sourceWs === null) {
    const derived = sourceWorkspaceFromSnapshot(kind, snapshot);
    if (derived) sourceWs = derived;
  }

  const mappedSnapshot = snapshot
    ? applyWorkspaceMoveToItem(snapshot, {
        entityKind: kind,
        targetWorkspaceId: targetWs,
        updatedAt: now,
      })
    : null;

  const workspaceKeys = workspaceListKeys(kind, userId, sourceWs, targetWs);
  const workspaceKeySet = new Set(workspaceKeys.map((entry) => entry.key));

  const cacheTasks: Promise<any>[] = [];
  cacheTasks.push(patchDetailCacheKeys(kind, entityId, targetWs, now, snapshot));
  cacheTasks.push(patchRxDbEntity(kind, entityId, targetWs, now, snapshot));

  for (const key of globalListKeys(kind, userId)) {
    if (workspaceKeySet.has(key)) continue;
    cacheTasks.push(patchListCacheKey(key, entityId, kind, targetWs, now, snapshot, true));
  }
  for (const entry of workspaceKeys) {
    cacheTasks.push(
      patchListCacheKey(entry.key, entityId, kind, targetWs, now, snapshot, entry.append),
    );
  }

  if (sourceWs && sourceWs !== targetWs) {
    cacheTasks.push(removeJoinFromCaches(sourceWs, entityId, kind));
  } else if (sourceWs && sourceWs === targetWs) {
    cacheTasks.push(removeJoinFromCaches(sourceWs, entityId, kind));
  }

  let targetRow: any | null = null;
  if (targetWs) {
    targetRow = await addJoinToCaches(targetWs, entityId, kind, userId, now, snapshot);
  }

  cacheTasks.push(setPersonalMembershipCache(kind, entityId, userId, targetWs === null));
  cacheTasks.push(invalidateWorkspaceMoveCaches(kind, sourceWs, targetWs));

  await Promise.allSettled(cacheTasks);

  const workspaceFields = {
    isWorkspace: Boolean(targetWs),
    workspaceId: targetWs || null,
    projectId: kind === 'goal' ? targetWs || 'inbox' : targetWs || null,
    updatedAt: now,
  };
  const entity =
    mappedSnapshot ||
    ({ $id: entityId, id: entityId, ...workspaceFields } as any);

  const detail: WorkspaceMoveDetail = {
    entityKind: kind,
    entityId,
    sourceWorkspaceId: sourceWs,
    targetWorkspaceId: targetWs,
    isWorkspace: Boolean(targetWs),
    updatedAt: now,
    entity,
    row: targetRow,
    previousWorkspaceId: sourceWs,
  };
  sessionMoves.set(`${kind}:${entityId}`, detail);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(MOVE_OBJECT_EVENT, { detail }));
    window.dispatchEvent(
      new CustomEvent('kylrix:workspace-changed', {
        detail: { workspaceId: targetWs || 'personal', entityKind: kind, entityId },
      }),
    );
    window.dispatchEvent(
      new CustomEvent('kylrix:nexus:update', {
        detail: {
          key: `local:${kind}:${entityId}`,
          data: { id: entityId, ...workspaceFields },
        },
      }),
    );
  }

  try {
    const { autonomicSyncEngine } = await import('@/lib/services/sync-engine');
    const revision = `${now}-${Math.random().toString(36).slice(2, 8)}`;
    autonomicSyncEngine.markPending(
      `move:${kind}:${entityId}`,
      revision,
      {
        entityKind: kind,
        entityId,
        targetWorkspaceId: targetWs,
        sourceWorkspaceId: sourceWs,
        updatedAt: now,
      },
      { force: true },
    );
  } catch {}

  return detail;
}


function hasEntityContent(entity: any): boolean {
  if (!entity || typeof entity !== 'object') return false;
  return Boolean(
    entity.title ||
      entity.name ||
      entity.accountName ||
      entity.issuer ||
      entity.account ||
      entity.secretKey ||
      entity.encryptedData ||
      entity.encryptedSecret ||
      entity.content ||
      entity.startTime ||
      entity.start_time,
  );
}

/**
 * Merge the caller's in-session optimistic moves into a freshly fetched list.
 * Prevents workspace-scoped refreshes from briefly dropping an object that was
 * just moved locally before the server write has landed.
 */
export function applyPendingWorkspaceMoveOverlay<T extends Record<string, any>>(
  items: T[],
  entityKind: string,
  viewWorkspaceId: string | null,
): T[] {
  const list = Array.isArray(items) ? items : [];
  const kind = normalizeMoveEntityKind(entityKind);
  const viewTarget = normalizeWorkspaceId(viewWorkspaceId ?? null);
  const moves = Array.from(sessionMoves.values()).filter((move) => move.entityKind === kind);
  if (moves.length === 0) return list;

  const moveById = new Map<string, WorkspaceMoveDetail>();
  for (const move of moves) moveById.set(move.entityId, move);

  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of list) {
    const id = entityIdOf(item);
    const move = id ? moveById.get(id) : undefined;
    if (!move) {
      result.push(item);
      continue;
    }
    seen.add(id);
    result.push(
      applyWorkspaceMoveToItem(item, {
        entityKind: kind,
        targetWorkspaceId: move.targetWorkspaceId,
        updatedAt: move.updatedAt,
      }) as T,
    );
  }

  for (const move of moves) {
    if (move.targetWorkspaceId !== viewTarget) continue;
    if (seen.has(move.entityId)) continue;
    if (!hasEntityContent(move.entity)) continue;
    const entity: any = applyWorkspaceMoveToItem(move.entity, {
      entityKind: kind,
      targetWorkspaceId: move.targetWorkspaceId,
      updatedAt: move.updatedAt,
    });
    entity.$id = entity.$id || move.entityId;
    entity.id = entity.id || move.entityId;
    entity.projectId = kind === 'goal' ? move.targetWorkspaceId || 'inbox' : move.targetWorkspaceId || null;
    entity.workspaceId = move.targetWorkspaceId || null;
    entity.isWorkspace = Boolean(move.targetWorkspaceId);
    result.unshift(entity as T);
    seen.add(move.entityId);
  }

  return result;
}
