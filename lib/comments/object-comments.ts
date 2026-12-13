import { client } from '@/lib/db';
import { normalizeCollaboratorPermission, objectOwnerId, type ObjectKind } from '@/lib/access/object-access';
import { ensureCommentsSchema } from '@/lib/comments/schema';

export const COMMENTABLE_KINDS = [
  'note',
  'goal',
  'event',
  'form',
  'vault',
  'totp',
  'flow',
  'agent_session',
  'workspace',
] as const satisfies readonly ObjectKind[];

const KIND_TABLE: Record<ObjectKind, string> = {
  note: 'ideas',
  goal: 'goals',
  event: 'events',
  form: 'forms',
  vault: 'vault_items',
  totp: 'totp_secrets',
  flow: 'workflows',
  agent_session: 'agentic_sessions',
  workspace: 'workspaces',
};

/** Legacy writers used several vocabularies; reads must accept all of them. */
const KIND_LEGACY_TYPES: Record<ObjectKind, string[]> = {
  note: ['note', 'idea'],
  goal: ['goal', 'task'],
  event: ['event'],
  form: ['form'],
  vault: ['vault', 'secret', 'credential'],
  totp: ['totp'],
  flow: ['flow', 'workflow'],
  agent_session: ['agent_session', 'agentsession', 'session'],
  workspace: ['workspace', 'project'],
};

const RESOURCE_TYPE_TO_KIND: Record<string, ObjectKind> = {
  idea: 'note',
  note: 'note',
  goal: 'goal',
  task: 'goal',
  event: 'event',
  form: 'form',
  secret: 'vault',
  credential: 'vault',
  vault: 'vault',
  totp: 'totp',
  workflow: 'flow',
  flow: 'flow',
  agentsession: 'agent_session',
  session: 'agent_session',
  agent_session: 'agent_session',
  project: 'workspace',
  workspace: 'workspace',
};

export function normalizeCommentKind(resourceType: unknown): ObjectKind | null {
  const key = String(resourceType || '').trim().toLowerCase();
  return RESOURCE_TYPE_TO_KIND[key] || null;
}

export function canonicalCommentResourceType(kind: ObjectKind): string {
  return kind;
}

export function legacyCommentResourceTypes(kind: ObjectKind): string[] {
  return KIND_LEGACY_TYPES[kind];
}

export type CommentTarget = {
  kind: ObjectKind;
  /** Canonical resource id the comments are stored under. */
  resourceId: string;
  /** Physical row id (workflows resolve a public workflowId to their row id). */
  rowId: string;
  ownerId: string | null;
  isPublic: boolean;
  /** Guest share flag: anonymous visitors may comment when public + guest. */
  isGuest: boolean;
  commentsEnabled: boolean;
  row: Record<string, any>;
};

function parseMetadata(value: unknown): Record<string, any> {
  if (!value) return {};
  if (typeof value === 'object') return value as Record<string, any>;
  try {
    const parsed = JSON.parse(String(value));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function flag(value: unknown): boolean {
  return Number(value) === 1 || value === true || value === '1';
}

function resolvePublic(kind: ObjectKind, row: Record<string, any>): boolean {
  const meta = parseMetadata(row.metadata);
  switch (kind) {
    case 'note':
      return flag(row.is_public) || flag(row.is_published);
    case 'goal':
      return meta.isPublic === true || meta.isGuest === true || meta.isShared === true;
    case 'vault':
    case 'totp':
      return meta.isPublic === true || meta.isShared === true || meta.isGuest === true;
    case 'event':
      return flag(row.is_public);
    case 'form':
      return flag(row.is_public) || flag(row.is_published);
    case 'flow':
      return flag(row.is_public) || flag(row.is_guest);
    case 'agent_session':
      return flag(row.is_public) || flag(row.is_guest);
    case 'workspace':
      return flag(row.is_public);
    default:
      return false;
  }
}

/**
 * Guest share mirrors `getResourcePublicGuestSecure`: notes/forms/events/
 * workspaces treat public as guest-readable, while goals, vault items, TOTP
 * secrets, flows and agent sessions need their own explicit guest flag.
 */
function resolveGuest(kind: ObjectKind, row: Record<string, any>, isPublic: boolean): boolean {
  const meta = parseMetadata(row.metadata);
  switch (kind) {
    case 'note':
      return isPublic;
    case 'goal':
      return meta.isGuest === true;
    case 'vault':
    case 'totp':
      return meta.isGuest === true || meta.isShared === true;
    case 'event':
    case 'form':
    case 'workspace':
      return isPublic;
    case 'flow':
    case 'agent_session':
      return flag(row.is_guest);
    default:
      return false;
  }
}

async function loadRow(kind: ObjectKind, id: string): Promise<Record<string, any> | null> {
  const table = KIND_TABLE[kind];
  if (!table || !id) return null;
  try {
    const result =
      kind === 'flow'
        ? await client.execute({
            sql: 'SELECT * FROM workflows WHERE id = ? OR workflow_id = ? LIMIT 1',
            args: [id, id],
          })
        : await client.execute({
            sql: `SELECT * FROM ${table} WHERE id = ? LIMIT 1`,
            args: [id],
          });
    return (result.rows[0] as Record<string, any>) || null;
  } catch {
    return null;
  }
}

/**
 * Resolve a shareable object into its comment target: owner, physical row id,
 * public share state and the default-on comments flag. Returns null when the
 * resource type is unknown or the row no longer exists.
 */
export async function loadCommentTarget(
  resourceType: unknown,
  resourceId: string | null | undefined,
): Promise<CommentTarget | null> {
  const kind = normalizeCommentKind(resourceType);
  if (!kind || !resourceId) return null;
  await ensureCommentsSchema();

  const row = await loadRow(kind, String(resourceId));
  if (!row) return null;

  const rawOwner = row.user_id || row.owner_id || row.creator_id || null;
  const isPublic = resolvePublic(kind, row);
  return {
    kind,
    resourceId: String(resourceId),
    rowId: String(row.id || resourceId),
    ownerId: rawOwner ? String(rawOwner) : null,
    isPublic,
    isGuest: resolveGuest(kind, row, isPublic),
    // Missing/NULL means "not specified" and must read as enabled.
    commentsEnabled: row.comments_enabled === null || row.comments_enabled === undefined
      ? true
      : Number(row.comments_enabled) !== 0,
    row,
  };
}

export async function writeCommentsEnabled(target: CommentTarget, enabled: boolean): Promise<void> {
  const table = KIND_TABLE[target.kind];
  if (target.kind === 'flow') {
    await client.execute({
      sql: 'UPDATE workflows SET comments_enabled = ? WHERE id = ?',
      args: [enabled ? 1 : 0, target.rowId],
    });
    return;
  }
  await client.execute({
    sql: `UPDATE ${table} SET comments_enabled = ? WHERE id = ?`,
    args: [enabled ? 1 : 0, target.rowId],
  });
}

export function commentOwnerFromRow(row: Record<string, any> | null | undefined): string | null {
  return objectOwnerId(row);
}

export function permissionAtLeastAdmin(permission: unknown): boolean {
  return normalizeCollaboratorPermission(permission) === 'admin';
}
