import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { eq, and, inArray, or } from 'drizzle-orm';
import { ensureVaultV2Columns } from '@/lib/db/vault-schema';

const KIND_ALIASES: Record<string, string[]> = {
  note: ['note', 'idea', 'notes', 'ideas'],
  task: ['task', 'goal', 'tasks', 'goals'],
  goal: ['goal', 'task', 'goals', 'tasks'],
  credential: ['credential', 'password', 'passwords', 'secret', 'secrets', 'vault', 'vault_item', 'credentials', 'vault_items'],
  password: ['password', 'credential', 'credentials', 'secret', 'vault', 'vault_item', 'vault_items'],
  secret: ['secret', 'credential', 'credentials', 'password', 'vault', 'vault_item', 'vault_items'],
  vault_item: ['vault_item', 'credential', 'credentials', 'password', 'secret', 'vault_items'],
  totp: ['totp', 'totps', 'totp_secret', 'totp_secrets'],
  event: ['event', 'events', 'calendar_event'],
  form: ['form', 'forms'],
  flow: ['flow', 'workflow', 'flows', 'workflows'],
  agent_session: ['agent_session', 'agentic_session', 'agentic_sessions', 'agentsession', 'agent-session', 'session', 'agent_sessions'],
};

export function getWorkspaceKindAliases(entityKind: string): string[] {
  const key = String(entityKind || '').trim().toLowerCase();
  return Array.from(new Set([key, ...(KIND_ALIASES[key] || [])])).filter(Boolean);
}

export async function listWorkspaceObjectsByKind(workspaceId: string, entityKind: string) {
  if (!workspaceId) return [];
  const aliases = getWorkspaceKindAliases(entityKind);
  const rows = await db
    .select()
    .from(schema.projectObjects)
    .where(
      and(
        eq(schema.projectObjects.workspaceId, workspaceId),
        inArray(schema.projectObjects.entityKind, aliases),
      ),
    )
    .limit(2_000);
  const seen = new Set<string>();
  const deduped = rows.filter((r) => {
    const key = `${r.entityKind}:${r.entityId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return deduped.map((r) => ({ ...r, $id: r.id }));
}

export async function listSharedWorkspaceEntities(workspaceId: string, entityKind: string) {
  if (!workspaceId) return [];
  await ensureVaultV2Columns();
  try {
    const aliases = getWorkspaceKindAliases(entityKind);
    const objects = await db
      .select()
      .from(schema.workspaceObjects)
      .where(
        and(
          eq(schema.workspaceObjects.workspaceId, workspaceId),
          inArray(schema.workspaceObjects.entityKind, aliases),
        ),
      )
      .limit(2_000);
    const idsByKind = new Map<string, string[]>();
    const seenEntities = new Set<string>();
    for (const o of objects) {
      const dedupeKey = `${o.entityKind}:${o.entityId}`;
      if (seenEntities.has(dedupeKey)) continue;
      seenEntities.add(dedupeKey);
      const key = o.entityKind;
      if (!idsByKind.has(key)) idsByKind.set(key, []);
      idsByKind.get(key)!.push(o.entityId);
    }

    const tableForKind = (kind: string) => {
      switch (kind) {
        case 'note':
        case 'idea':
        case 'notes':
        case 'ideas':
          return schema.ideas;
        case 'task':
        case 'goal':
        case 'tasks':
        case 'goals':
          return schema.goals;
        case 'event':
        case 'events':
        case 'calendar_event':
          return schema.events;
        case 'form':
        case 'forms':
          return schema.forms;
        case 'credential':
        case 'password':
        case 'passwords':
        case 'secret':
        case 'secrets':
        case 'vault':
        case 'vault_item':
        case 'credentials':
        case 'vault_items':
          return schema.vaultItems;
        case 'totp':
        case 'totps':
        case 'totp_secret':
        case 'totp_secrets':
          return schema.totpSecrets;
        case 'agent_session':
        case 'agentsession':
        case 'agentic_session':
        case 'agentic_sessions':
        case 'agent_sessions':
          return schema.agenticSessions;
        case 'flow':
        case 'workflow':
        case 'flows':
        case 'workflows':
          return schema.workflows;
        default:
          return null;
      }
    };

    const collected: any[] = [];
    for (const [kind, ids] of idsByKind.entries()) {
      const table = tableForKind(kind);
      if (!table || ids.length === 0) continue;
      const rows = await db.select().from(table).where(inArray((table as any).id, ids)).limit(1_000);
      for (const row of rows as any[]) {
        collected.push({ ...row, $id: row.id, projectId: workspaceId, workspaceId, isWorkspace: true });
      }
    }
    return collected;
  } catch (err) {
    console.warn('[workspace-payloads] listSharedWorkspaceEntities failed:', err);
    return [];
  }
}

export async function listWorkspaceTaggedResources(wsId: string) {
  const empty = { totps: [], notes: [], tasks: [], events: [], forms: [], credentials: [] };
  if (!wsId) return empty;
  await ensureVaultV2Columns();

  try {
    const rawObjects = await db
      .select()
      .from(schema.workspaceObjects)
      .where(eq(schema.workspaceObjects.workspaceId, wsId))
      .limit(2_000);
    const seenObjects = new Set<string>();
    const objects = rawObjects.filter((o) => {
      const key = `${o.entityKind}:${o.entityId}`;
      if (seenObjects.has(key)) return false;
      seenObjects.add(key);
      return true;
    });

    const totpIds = objects.filter((o) => o.entityKind === 'totp').map((o) => o.entityId);
    const noteIds = objects.filter((o) => o.entityKind === 'note' || o.entityKind === 'idea').map((o) => o.entityId);
    const taskIds = objects.filter((o) => o.entityKind === 'task' || o.entityKind === 'goal').map((o) => o.entityId);
    const eventIds = objects.filter((o) => o.entityKind === 'event').map((o) => o.entityId);
    const formIds = objects.filter((o) => o.entityKind === 'form').map((o) => o.entityId);
    const credIds = objects.filter((o) => o.entityKind === 'credential' || o.entityKind === 'vault_item').map((o) => o.entityId);

    const [totpRows, noteRows, goalRows, eventRows, formRows, credRows] = await Promise.all([
      totpIds.length > 0
        ? db.select().from(schema.totpSecrets).where(inArray(schema.totpSecrets.id, totpIds)).limit(1_000)
        : Promise.resolve([]),
      noteIds.length > 0
        ? db.select().from(schema.ideas).where(or(inArray(schema.ideas.id, noteIds), eq(schema.ideas.workspaceId, wsId))).limit(1_000)
        : db.select().from(schema.ideas).where(eq(schema.ideas.workspaceId, wsId)).limit(1_000),
      taskIds.length > 0
        ? db.select().from(schema.goals).where(or(inArray(schema.goals.id, taskIds), eq(schema.goals.workspaceId, wsId))).limit(1_000)
        : db.select().from(schema.goals).where(eq(schema.goals.workspaceId, wsId)).limit(1_000),
      eventIds.length > 0
        ? db.select().from(schema.events).where(or(inArray(schema.events.id, eventIds), eq(schema.events.workspaceId, wsId))).limit(1_000)
        : db.select().from(schema.events).where(eq(schema.events.workspaceId, wsId)).limit(1_000),
      formIds.length > 0
        ? db.select().from(schema.forms).where(or(inArray(schema.forms.id, formIds), eq(schema.forms.workspaceId, wsId))).limit(1_000)
        : db.select().from(schema.forms).where(eq(schema.forms.workspaceId, wsId)).limit(1_000),
      credIds.length > 0
        ? db.select().from(schema.vaultItems).where(or(inArray(schema.vaultItems.id, credIds), eq(schema.vaultItems.workspaceId, wsId))).limit(1_000)
        : db.select().from(schema.vaultItems).where(eq(schema.vaultItems.workspaceId, wsId)).limit(1_000),
    ]);

    const parsedCreds = credRows.map((r: any) => {
      let meta: any = {};
      try { meta = typeof r.metadata === 'string' ? JSON.parse(r.metadata) : (r.metadata || {}); } catch {}
      const isV2 = Number(r.storageVersion ?? 1) >= 2;
      return {
        ...r,
        $id: r.id,
        storageVersion: isV2 ? 2 : 1,
        name: meta.name || r.title,
        username: (isV2 ? r.username : meta.username) || '',
        url: (isV2 ? r.url : meta.url) || '',
        password: (isV2 ? r.password : meta.password) || r.encryptedData || '',
        notes: (isV2 ? r.notes : meta.notes) || '',
        customFields: (isV2 ? r.customFields : meta.customFields) || '',
        type: meta.itemType || r.type,
        dek: r.dek || meta.dek || null,
        projectId: wsId,
        isWorkspace: true,
      };
    });

    const parsedTotps = totpRows.map((r: any) => {
      let meta: any = {};
      try { meta = typeof r.metadata === 'string' ? JSON.parse(r.metadata) : (r.metadata || {}); } catch {}
      return {
        ...r,
        $id: r.id,
        secretKey: r.encryptedSecret || meta.secretKey || '',
        accountName: meta.accountName || r.account,
        issuer: meta.issuer || '',
        projectId: wsId,
        isWorkspace: true,
      };
    });

    return {
      totps: parsedTotps,
      notes: noteRows.map((r: any) => ({ ...r, $id: r.id, projectId: wsId, isWorkspace: true })),
      tasks: goalRows.map((r: any) => ({ ...r, $id: r.id, projectId: wsId, isWorkspace: true })),
      events: eventRows.map((r: any) => ({ ...r, $id: r.id, projectId: wsId, isWorkspace: true })),
      forms: formRows.map((r: any) => ({ ...r, $id: r.id, projectId: wsId, isWorkspace: true })),
      credentials: parsedCreds,
    };
  } catch (err) {
    console.warn('[workspace-payloads] listWorkspaceTaggedResources failed:', err);
    return empty;
  }
}
