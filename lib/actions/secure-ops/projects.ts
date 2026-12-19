'use server';

import * as shared from './shared';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { eq, and, inArray } from 'drizzle-orm';
import {
  ProjectSchema
} from '@/lib/validations/schemas';
import { filterRootWorkspaceProjects } from '@/lib/projects/sub-projects';
import { ulid } from '@/lib/utils/ulid';
import { canAccessObject, type AccessAction, type ObjectKind } from '@/lib/access/object-access';
import { DEFAULT_FEEDBACK_FORM_ID, DEFAULT_FEEDBACK_FORM_ROW } from '@/constants/forms';

const {
  getActor,
} = shared;

async function assertRowOwner(
  table: typeof schema.forms | typeof schema.events | typeof schema.goals,
  id: string,
  userId: string,
  label: string,
) {
  const rows = await db
    .select({ userId: (table as any).userId })
    .from(table as any)
    .where(eq((table as any).id, id))
    .limit(1);
  if (rows.length > 0 && rows[0].userId !== userId) {
    throw new Error(`${label} not found`);
  }
}

/**
 * Collaboration-aware gate for existing rows. Returns the row owner so callers
 * persist under the owner's id instead of silently reassigning ownership.
 * Missing rows keep the historical create-or-update behavior.
 */
async function assertRowAccess(
  table: typeof schema.forms | typeof schema.events | typeof schema.goals,
  kind: ObjectKind,
  id: string,
  userId: string,
  action: AccessAction,
  label: string,
): Promise<string> {
  const rows = await db.select().from(table as any).where(eq((table as any).id, id)).limit(1);
  const row = rows[0] as any;
  if (!row) return userId;
  const allowed = await canAccessObject({ actorId: userId, kind, id, action, row });
  if (!allowed) throw new Error(`${label} not found`);
  return String(row.userId || userId);
}

async function assertWorkspaceOwner(workspaceId: string, userId: string) {
  const { getWorkspaceTurso } = await import('@/lib/actions/turso-ops');
  const res = await getWorkspaceTurso(workspaceId);
  const workspace = res.workspace as any;
  if (!res.success || !workspace) {
    throw new Error('Workspace not found');
  }
  const ownerId = workspace.ownerId || workspace.creatorId || '';
  if (ownerId !== userId) {
    throw new Error('Forbidden');
  }
}

async function assertWorkspaceAccess(
  workspaceId: string,
  userId: string,
  minLevel: 'viewer' | 'editor' | 'admin',
) {
  const allowed = await shared
    .verifyProjectPermission(workspaceId, userId, minLevel)
    .catch(() => false);
  if (!allowed) {
    throw new Error('Forbidden');
  }
}

export async function getPublicFormDataSecure(formId: string, jwt?: string) {
  let row: any = null;

  const isDefaultFeedbackForm = formId === DEFAULT_FEEDBACK_FORM_ID || (process.env.NEXT_PUBLIC_FEEDBACK_FORM_ID && formId === process.env.NEXT_PUBLIC_FEEDBACK_FORM_ID);
  if (isDefaultFeedbackForm) {
    row = { ...DEFAULT_FEEDBACK_FORM_ROW, $id: formId, id: formId };
    return JSON.parse(JSON.stringify(row));
  }

  try {
    const tursoRows = await db
      .select()
      .from(schema.forms)
      .where(eq(schema.forms.id, formId))
      .limit(1);

    if (tursoRows.length > 0) {
      const tr = tursoRows[0];
      const published = Boolean(tr.isPublic || tr.isPublished || tr.status === 'published');
      // Anonymous readers only ever see live forms; the owner may preview a draft.
      if (!published) {
        const actor = await getActor(jwt).catch(() => null);
        const isOwner = Boolean(actor?.$id && (actor.$id === tr.userId || actor.$id === tr.creatorId));
        if (!isOwner) return null;
      }
      row = {
        $id: tr.id,
        id: tr.id,
        userId: tr.userId,
        creatorId: tr.creatorId,
        status: tr.status || (published ? 'published' : 'draft'),
        title: tr.title,
        description: tr.description,
        schema: tr.schema,
        settings: tr.settings,
        isPublic: published,
        isPublished: published,
        isGuest: published,
        $createdAt: tr.createdAt,
        $updatedAt: tr.updatedAt,
      };
    }
  } catch {}

  if (!row) return null;

  return JSON.parse(JSON.stringify({
    $id: row.$id,
    id: row.$id,
    userId: row.userId,
    creatorId: row.creatorId,
    status: row.status,
    title: row.title,
    description: row.description,
    schema: row.schema,
    settings: typeof row.settings === 'string' ? row.settings : JSON.stringify(row.settings || {}),
    isPublic: row.isPublic,
    isPublished: row.isPublished,
    isGuest: row.isGuest,
    $createdAt: row.$createdAt,
    $updatedAt: row.$updatedAt,
  }));
}

export async function submitPublicFormDataSecure(input: {
  formId: string;
  payload: string | Record<string, any>;
  submitterId?: string | null;
  status?: string;
  metadata?: string | Record<string, any> | null;
}) {
  const formId = String(input?.formId || '').trim();
  if (!formId) throw new Error('formId is required');

  // Identity always comes from the session, never from the caller's body.
  const submitter = await getActor().catch(() => null);
  const { submitFormResponse } = await import('@/lib/services/form-responses');
  const result = await submitFormResponse({
    formId,
    payload: input.payload,
    submitterId: submitter?.$id || null,
    status: input.status,
    metadata: input.metadata,
  });

  return {
    $id: result.id,
    id: result.id,
    formId,
    submitterId: result.submitterId,
    payload: typeof input.payload === 'object' ? JSON.stringify(input.payload) : String(input.payload || '{}'),
    status: input.status || 'unread',
    metadata: input.metadata,
    $createdAt: new Date().toISOString(),
  };
}

async function assertFormSubmissionAccess(formId: string, actorId: string) {
  const rows = await db
    .select({
      userId: schema.forms.userId,
      creatorId: schema.forms.creatorId,
      workspaceId: schema.forms.workspaceId,
    })
    .from(schema.forms)
    .where(eq(schema.forms.id, formId))
    .limit(1);
  const form = rows[0];
  if (!form) throw new Error('Form not found');
  if (form.userId === actorId || form.creatorId === actorId) return;
  // Only an explicit accepted collaborator shares a workspace; the legacy
  // `workspace_members` table must not grant access across accounts.
  if (form.workspaceId) {
    await assertWorkspaceAccess(form.workspaceId, actorId, 'viewer');
    return;
  }
  throw new Error('Forbidden');
}

export async function listFormSubmissionsSecure(formId: string, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');
  await assertFormSubmissionAccess(formId, actor.$id);

  const { and, desc } = await import('drizzle-orm');
  const rows = await db
    .select()
    .from(schema.formSubmissions)
    .where(and(eq(schema.formSubmissions.formId, formId), eq(schema.formSubmissions.isTrash, false)))
    .orderBy(desc(schema.formSubmissions.createdAt))
    .limit(1000);

  return {
    success: true,
    rows: rows.map((row) => ({
      ...row,
      $id: row.id,
      submitterName: row.submitterId ? row.submitterId : 'Anonymous',
    })),
    total: rows.length,
  };
}

export async function updateFormSubmissionSecure(
  submissionId: string,
  data: Record<string, any>,
  jwt?: string,
) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');

  const rows = await db
    .select({ formId: schema.formSubmissions.formId })
    .from(schema.formSubmissions)
    .where(eq(schema.formSubmissions.id, submissionId))
    .limit(1);
  if (!rows[0]) throw new Error('Submission not found');
  await assertFormSubmissionAccess(rows[0].formId, actor.$id);

  const patch: Record<string, any> = {};
  for (const key of ['status', 'metadata', 'isTrash']) {
    if (data?.[key] !== undefined) patch[key] = data[key];
  }
  if (Object.keys(patch).length === 0) return { $id: submissionId, id: submissionId, ...data };

  await db.update(schema.formSubmissions).set(patch).where(eq(schema.formSubmissions.id, submissionId));
  return { $id: submissionId, id: submissionId, ...data };
}

export async function deleteFormSubmissionSecure(submissionId: string, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');

  const rows = await db
    .select({ formId: schema.formSubmissions.formId })
    .from(schema.formSubmissions)
    .where(eq(schema.formSubmissions.id, submissionId))
    .limit(1);
  if (!rows[0]) return { success: true };
  await assertFormSubmissionAccess(rows[0].formId, actor.$id);

  await db.delete(schema.formSubmissions).where(eq(schema.formSubmissions.id, submissionId));
  return { success: true };
}

export async function getPublicGoalDataSecure(goalId: string, jwt?: string) {
  const actor = await getActor(jwt).catch(() => null);
  if (!actor?.$id) return null;

  const rows = await db
    .select()
    .from(schema.goals)
    .where(eq(schema.goals.id, goalId))
    .limit(1);
  const tr: any = rows[0];
  if (!tr) return null;

  const isOwner = tr.userId === actor.$id;
  let meta: Record<string, any> = {};
  try {
    meta = typeof tr.metadata === 'string' ? JSON.parse(tr.metadata) : tr.metadata || {};
  } catch {}
  const isShared = Boolean(meta?.isPublic || meta?.isGuest);
  // Drafts and private goals are only visible to their owner.
  if (!isOwner && !isShared) return null;

  return JSON.parse(
    JSON.stringify({
      id: tr.id,
      title: tr.title || 'Untitled goal',
      description: tr.description || null,
      status: tr.status || 'todo',
      priority: tr.priority || 'medium',
      dueDate: tr.dueDate || null,
      userId: isOwner ? tr.userId : null,
      isPublic: isShared,
      isGuest: isShared,
      updatedAt: tr.updatedAt,
    })
  );
}

export async function createAccountEventSecure(params: any, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');
  return { success: true, count: 1, rows: [] };
}

export async function listProjectsWithCollaborationsSecure(jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor || !actor.$id) {
    throw new Error('Unauthorized');
  }

  const { listWorkspacesTurso } = await import('@/lib/actions/turso-ops');
  const res = await listWorkspacesTurso(actor.$id);

  const projects = (res.rows || []).map((p: any) => ({
    ...p,
    $id: p.id,
    collabStatus: 'owner',
    isPending: false,
  }));

  return filterRootWorkspaceProjects(projects);
}

export async function createProjectSecure(data: any, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor || !actor.$id) {
    throw new Error('Unauthorized: Session expired or invalid');
  }

  const payloadToValidate = {
    ...data,
    title: data?.title || data?.name || 'Workspace',
  };
  const validated = ProjectSchema.parse(payloadToValidate);
  const now = new Date().toISOString();
  const projectId = data?.$id || data?.id || ulid();

  const existingRows = await db
    .select({ creatorId: schema.workspaces.creatorId, ownerId: schema.workspaces.ownerId })
    .from(schema.workspaces)
    .where(eq(schema.workspaces.id, projectId))
    .limit(1);
  const existingOwner = existingRows[0]?.ownerId || existingRows[0]?.creatorId;
  if (existingOwner && existingOwner !== actor.$id) {
    throw new Error('Forbidden');
  }

  const { enforceWorkspaceCreationRail } = await import('@/lib/security/abuse-rails');
  await enforceWorkspaceCreationRail(actor.$id);

  const { upsertProjectTurso } = await import('@/lib/actions/turso-ops');
  await upsertProjectTurso({
    id: projectId,
    creatorId: actor.$id,
    name: validated.title,
    title: validated.title,
    description: validated.summary || validated.description || '',
    inviteCode: validated.inviteCode || ulid(),
    createdAt: now,
    updatedAt: now,
  });

  const { recordTeamAuditEvent } = await import('@/lib/services/internal/team-audit');
  void recordTeamAuditEvent({
    userId: actor.$id,
    action: 'workspace.created',
    workspaceId: projectId,
    resourceType: 'workspace',
    resourceId: projectId,
    metadata: { name: validated.title },
  });

  return JSON.parse(JSON.stringify({ $id: projectId, id: projectId, creatorId: actor.$id, name: validated.title, title: validated.title, createdAt: now, updatedAt: now }));
}

export async function ensurePersonalWorkspaceSecure(jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor?.$id) {
    throw new Error('Unauthorized: Session expired or invalid');
  }

  const { getWorkspaceTurso, upsertProjectTurso } = await import('@/lib/actions/turso-ops');
  const existing = await getWorkspaceTurso(actor.$id);
  if (existing.success && existing.workspace) {
    return JSON.parse(JSON.stringify({ ...existing.workspace, $id: existing.workspace.id }));
  }

  const rawName = String(actor.name || actor.email?.split('@')[0] || '').trim();
  const title = rawName ? `${rawName}'s Workspace` : 'My Workspace';
  const now = new Date().toISOString();
  const result = await upsertProjectTurso({
    id: actor.$id,
    creatorId: actor.$id,
    ownerId: actor.$id,
    name: title,
    title,
    description: '',
    status: 'active',
    visibility: 'private',
    inviteCode: ulid(),
    kind: 'workspace',
    isPublic: false,
    isAgentic: false,
    isLocked: false,
    privacyMode: false,
    createdAt: now,
    updatedAt: now,
  } as any);

  if (!result.success) {
    throw new Error(result.error || 'Failed to prepare personal workspace');
  }

  const created = await getWorkspaceTurso(actor.$id);
  if (!created.success || !created.workspace) {
    throw new Error('Failed to prepare personal workspace');
  }
  return JSON.parse(JSON.stringify({ ...created.workspace, $id: created.workspace.id }));
}

export async function updateProjectSecure(projectId: string, data: any, _permissions?: string[], jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor || !actor.$id) {
    throw new Error('Unauthorized: Session expired or invalid');
  }
  await assertWorkspaceOwner(projectId, actor.$id);

  const { upsertProjectTurso } = await import('@/lib/actions/turso-ops');
  const now = new Date().toISOString();

  // Forward only what was provided; defaulting the name here renamed workspaces on
  // privacy/metadata toggles.
  const patch: Record<string, any> = { id: projectId, creatorId: actor.$id, updatedAt: now };
  for (const key of [
    'title', 'name', 'description', 'summary', 'slug', 'status',
    'visibility', 'parentProjectId', 'kind', 'dek', 'isPublic', 'isAgentic',
    'isLocked', 'privacyMode', 'metadata',
  ]) {
    if (data?.[key] !== undefined) patch[key] = data[key];
  }

  await upsertProjectTurso(patch as any);

  return JSON.parse(JSON.stringify({ $id: projectId, id: projectId, creatorId: actor.$id, updatedAt: now, ...data }));
}

export async function deleteProjectSecure(
  projectId: string,
  _deleteMode: 'detach' | 'created_within' | 'all' = 'detach',
  jwt?: string
) {
  const actor = await getActor(jwt);
  if (!actor || !actor.$id) {
    throw new Error('Unauthorized: Session expired or invalid');
  }
  await assertWorkspaceOwner(projectId, actor.$id);

  const { deleteWorkspaceTurso } = await import('@/lib/actions/turso-ops');
  await deleteWorkspaceTurso(projectId);

  const { recordTeamAuditEvent } = await import('@/lib/services/internal/team-audit');
  void recordTeamAuditEvent({
    userId: actor.$id,
    action: 'workspace.deleted',
    workspaceId: projectId,
    resourceType: 'workspace',
    resourceId: projectId,
  });

  return { success: true, id: projectId, isTrash: true };
}

export async function requestProjectAccessSecure(projectId: string, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor || !actor.$id) {
    throw new Error('Unauthorized');
  }
  return { success: true, status: 'requested' };
}

export async function acceptProjectInviteSecure(projectId: string, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor || !actor.$id) {
    throw new Error('Unauthorized');
  }

  const now = new Date().toISOString();
  const existing = await db
    .select()
    .from(schema.collaborators)
    .where(
      and(
        eq(schema.collaborators.resourceId, projectId),
        eq(schema.collaborators.userId, actor.$id),
      ),
    )
    .limit(1);

  if (existing.length === 0) {
    throw new Error('No invitation found for this workspace');
  }

  await db
    .update(schema.collaborators)
    .set({ status: 'accepted', accepted: true })
    .where(eq(schema.collaborators.id, existing[0].id));

  const { invalidateResourceCache } = await import('@/lib/actions/turso-ops');
  await invalidateResourceCache('workspaces');

  return {
    success: true,
    projectId,
    permission: existing[0].permission || 'editor',
    acceptedAt: now,
  };
}

function normalizeMoveEntityKind(rawKind: string): string {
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
      return 'agent_session';
    default:
      return lower;
  }
}

function isPersonalMoveTarget(target: string | null | undefined, actorId: string): boolean {
  const raw = String(target || '').trim();
  if (!raw) return true;
  const lower = raw.toLowerCase();
  if (lower === 'personal' || lower === 'inbox' || lower === 'default' || lower === 'guest') return true;
  return raw === actorId;
}

function mergeTotpWorkspaceMetadata(raw: any, isPersonal: boolean, workspaceId: string | null, now: string): string {
  let meta: Record<string, any> = {};
  try {
    if (typeof raw === 'string' && raw.trim()) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) meta = parsed;
    } else if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      meta = { ...raw };
    }
  } catch {}
  meta = {
    ...meta,
    isWorkspace: !isPersonal,
    workspaceId: isPersonal ? null : workspaceId,
    projectId: isPersonal ? null : workspaceId,
    updatedAt: now,
  };
  return JSON.stringify(meta);
}


function parseMoveTags(raw: any): string[] | null {
  if (raw == null) return null;
  if (Array.isArray(raw)) return raw.map((t) => String(t));
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed.map((t) => String(t));
    } catch {}
    return trimmed.split(',').map((t) => t.trim()).filter(Boolean);
  }
  return null;
}

function mergeWorkspaceTagsForMove(rawTags: any, targetWorkspaceId: string | null): string | null {
  const parsed = parseMoveTags(rawTags);
  if (parsed === null) {
    return targetWorkspaceId ? JSON.stringify([`project:${targetWorkspaceId}`]) : (rawTags ?? null);
  }
  const cleaned = parsed.filter(
    (tag) =>
      !tag.startsWith('project:') &&
      !tag.startsWith('workspace:') &&
      !tag.startsWith('ws:'),
  );
  if (targetWorkspaceId) cleaned.push(`project:${targetWorkspaceId}`);
  return JSON.stringify(cleaned);
}

function mergeEntityWorkspaceMetadata(
  rawMeta: any,
  isPersonal: boolean,
  targetWorkspaceId: string | null,
  now: string,
): any {
  let parsed: Record<string, any> = {};
  if (typeof rawMeta === 'string' && rawMeta.trim()) {
    try {
      const candidate = JSON.parse(rawMeta);
      if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return rawMeta;
      parsed = candidate;
    } catch {
      return rawMeta;
    }
  } else if (rawMeta && typeof rawMeta === 'object' && !Array.isArray(rawMeta)) {
    parsed = { ...rawMeta };
  } else if (rawMeta != null) {
    return rawMeta;
  }
  const merged = {
    ...parsed,
    isWorkspace: !isPersonal,
    workspaceId: targetWorkspaceId || null,
    projectId: targetWorkspaceId || null,
    updatedAt: now,
  };
  return JSON.stringify(merged);
}

/**
 * Atomically moves one entity into a target workspace (or the personal workspace
 * when targetWorkspaceId is null/personal). Updates the entity's workspace columns,
 * replaces every prior workspace_objects join with a single target join, and
 * broadcasts both join and entity row changes so every client updates immediately.
 */
export async function moveObjectToWorkspaceSecure(
  entityKindInput: string,
  entityIdInput: string,
  targetWorkspaceIdInput: string | null,
  jwt?: string,
) {
  const actor = await getActor(jwt);
  if (!actor || !actor.$id) {
    throw new Error('Unauthorized: Session expired or invalid');
  }
  const actorId = String(actor.$id);
  const entityKind = normalizeMoveEntityKind(entityKindInput);
  const entityId = String(entityIdInput || '').trim();
  if (!entityId) throw new Error('entityId is required');

  const personal = isPersonalMoveTarget(targetWorkspaceIdInput, actorId);
  const targetWorkspaceId = personal ? null : String(targetWorkspaceIdInput).trim();
  if (targetWorkspaceId) {
    await assertWorkspaceAccess(targetWorkspaceId, actorId, 'editor');
  }

  const now = new Date().toISOString();
  const isWorkspace = !personal;
  const workspaceId = targetWorkspaceId;
  const projectId = targetWorkspaceId;
  const workspaceFields = {
    isWorkspace,
    workspaceId,
    projectId,
  };

  let ownerId = actorId;
  let oldWorkspaceId: string | null = null;
  let existingRow: any = null;

  if (entityKind === 'note') {
    const rows = await db.select().from(schema.ideas).where(eq(schema.ideas.id, entityId)).limit(1);
    existingRow = rows[0] as any;
    if (!existingRow) throw new Error('Note not found');
    const allowed = await canAccessObject({
      actorId,
      kind: 'note',
      id: entityId,
      action: 'update',
      row: { ...existingRow, id: entityId },
    });
    if (!allowed) throw new Error('Note not found');
    ownerId = String(existingRow.userId || actorId);
    oldWorkspaceId = existingRow.workspaceId || existingRow.projectId || null;
  } else if (entityKind === 'goal') {
    const rows = await db.select().from(schema.goals).where(eq(schema.goals.id, entityId)).limit(1);
    existingRow = rows[0] as any;
    if (!existingRow) throw new Error('Goal not found');
    const allowed = await canAccessObject({
      actorId,
      kind: 'goal',
      id: entityId,
      action: 'update',
      row: { ...existingRow, id: entityId },
    });
    if (!allowed) throw new Error('Goal not found');
    ownerId = String(existingRow.userId || actorId);
    oldWorkspaceId = existingRow.workspaceId || existingRow.projectId || null;
  } else if (entityKind === 'event') {
    const rows = await db.select().from(schema.events).where(eq(schema.events.id, entityId)).limit(1);
    existingRow = rows[0] as any;
    if (!existingRow) throw new Error('Event not found');
    const allowed = await canAccessObject({
      actorId,
      kind: 'event',
      id: entityId,
      action: 'update',
      row: { ...existingRow, id: entityId },
    });
    if (!allowed) throw new Error('Event not found');
    ownerId = String(existingRow.userId || actorId);
    oldWorkspaceId = existingRow.workspaceId || null;
  } else if (entityKind === 'form') {
    const rows = await db.select().from(schema.forms).where(eq(schema.forms.id, entityId)).limit(1);
    existingRow = rows[0] as any;
    if (!existingRow) throw new Error('Form not found');
    const allowed = await canAccessObject({
      actorId,
      kind: 'form',
      id: entityId,
      action: 'update',
      row: { ...existingRow, id: entityId },
    });
    if (!allowed) throw new Error('Form not found');
    ownerId = String(existingRow.userId || actorId);
    oldWorkspaceId = existingRow.workspaceId || null;
  } else if (entityKind === 'credential') {
    const rows = await db.select().from(schema.vaultItems).where(eq(schema.vaultItems.id, entityId)).limit(1);
    existingRow = rows[0] as any;
    if (!existingRow) throw new Error('Credential not found');
    if (String(existingRow.userId) !== actorId) throw new Error('Credential not found');
    ownerId = actorId;
    oldWorkspaceId = existingRow.workspaceId || null;
  } else if (entityKind === 'totp') {
    const rows = await db.select().from(schema.totpSecrets).where(eq(schema.totpSecrets.id, entityId)).limit(1);
    existingRow = rows[0] as any;
    if (!existingRow) throw new Error('TOTP not found');
    if (String(existingRow.userId) !== actorId) throw new Error('TOTP not found');
    ownerId = actorId;
    oldWorkspaceId = null;
    try {
      const meta = existingRow.metadata ? JSON.parse(existingRow.metadata) : null;
      oldWorkspaceId = meta?.workspaceId || meta?.projectId || null;
    } catch {}
  } else if (entityKind === 'flow') {
    const rows = await db.select().from(schema.workflows).where(eq(schema.workflows.id, entityId)).limit(1);
    existingRow = rows[0] as any;
    if (!existingRow) throw new Error('Flow not found');
    ownerId = String(existingRow.ownerId || actorId);
    if (existingRow.ownerId && String(existingRow.ownerId) !== actorId) throw new Error('Flow not found');
    oldWorkspaceId = null;
    try {
      const meta = existingRow.metadata ? JSON.parse(existingRow.metadata) : null;
      oldWorkspaceId = meta?.workspaceId || meta?.projectId || null;
    } catch {}
  } else if (entityKind === 'agent_session') {
    const rows = await db.select().from(schema.agenticSessions).where(eq(schema.agenticSessions.id, entityId)).limit(1);
    existingRow = rows[0] as any;
    if (!existingRow) throw new Error('Session not found');
    if (String(existingRow.userId) !== actorId) throw new Error('Session not found');
    ownerId = actorId;
    oldWorkspaceId = existingRow.workspaceId || existingRow.projectId || null;
  } else {
    throw new Error(`Unsupported entity kind: ${entityKindInput}`);
  }

  const normalizedOldWorkspace = oldWorkspaceId && oldWorkspaceId !== actorId && oldWorkspaceId !== 'personal' && oldWorkspaceId !== 'default' && oldWorkspaceId !== 'inbox'
    ? String(oldWorkspaceId)
    : null;

  const { getWorkspaceKindAliases } = await import('@/lib/workspaces/workspace-payloads');
  const kindAliases = Array.from(new Set([
    entityKind,
    ...getWorkspaceKindAliases(entityKind),
    ...getWorkspaceKindAliases(entityKindInput),
  ]));

  const oldJoins = await db
    .select()
    .from(schema.workspaceObjects)
    .where(
      and(
        eq(schema.workspaceObjects.entityId, entityId),
        inArray(schema.workspaceObjects.entityKind, kindAliases),
      ),
    );

  const deletedJoinIds = oldJoins.map((row) => row.id);
  if (deletedJoinIds.length > 0) {
    await db.delete(schema.workspaceObjects).where(inArray(schema.workspaceObjects.id, deletedJoinIds));
  }

  let newJoin: { id: string; workspaceId: string; entityKind: string; entityId: string; userId: string; createdAt: string } | null = null;
  if (targetWorkspaceId) {
    const joinId = ulid();
    newJoin = {
      id: joinId,
      workspaceId: targetWorkspaceId,
      entityKind,
      entityId,
      userId: actorId,
      createdAt: now,
    };
    await db.insert(schema.workspaceObjects).values(newJoin);
  }

  const updatedAt = now;
  let updatedPayload: Record<string, any> = {};
  let broadcastTables: string[] = [];

  if (entityKind === 'note') {
    const tags = mergeWorkspaceTagsForMove(existingRow.tags, projectId);
    const metadata = mergeEntityWorkspaceMetadata(existingRow.metadata, personal, projectId, updatedAt);
    await db
      .update(schema.ideas)
      .set({ isWorkspace, workspaceId, projectId, tags, metadata, updatedAt })
      .where(eq(schema.ideas.id, entityId));
    updatedPayload = {
      ...existingRow,
      id: entityId,
      $id: entityId,
      userId: ownerId,
      isWorkspace,
      workspaceId,
      projectId,
      tags,
      metadata,
      updatedAt,
    };
    broadcastTables = ['ideas'];
    const { invalidateResourceCache } = await import('@/lib/actions/turso-ops');
    invalidateResourceCache('notes', ownerId, entityId);
  } else if (entityKind === 'goal') {
    const tags = mergeWorkspaceTagsForMove(existingRow.tags, projectId);
    const metadata = mergeEntityWorkspaceMetadata(existingRow.metadata, personal, projectId, updatedAt);
    await db
      .update(schema.goals)
      .set({ isWorkspace, workspaceId, projectId, tags, metadata, updatedAt })
      .where(eq(schema.goals.id, entityId));
    updatedPayload = {
      ...existingRow,
      id: entityId,
      $id: entityId,
      userId: ownerId,
      isWorkspace,
      workspaceId,
      projectId,
      tags,
      metadata,
      updatedAt,
    };
    broadcastTables = ['tasks', 'goals'];
    const { invalidateResourceCache } = await import('@/lib/actions/turso-ops');
    invalidateResourceCache('goals', ownerId, entityId);
  } else if (entityKind === 'form') {
    const metadata = mergeEntityWorkspaceMetadata(existingRow.metadata, personal, projectId, updatedAt);
    await db
      .update(schema.forms)
      .set({ isWorkspace, workspaceId, metadata, updatedAt })
      .where(eq(schema.forms.id, entityId));
    updatedPayload = {
      ...existingRow,
      id: entityId,
      $id: entityId,
      userId: ownerId,
      isWorkspace,
      workspaceId,
      projectId,
      metadata,
      updatedAt,
    };
    broadcastTables = ['forms'];
    const { invalidateResourceCache } = await import('@/lib/actions/turso-ops');
    invalidateResourceCache('forms', ownerId, entityId);
  } else if (entityKind === 'event') {
    const metadata = mergeEntityWorkspaceMetadata(existingRow.metadata, personal, projectId, updatedAt);
    await db
      .update(schema.events)
      .set({ isWorkspace, workspaceId, metadata, updatedAt })
      .where(eq(schema.events.id, entityId));
    updatedPayload = {
      ...existingRow,
      id: entityId,
      $id: entityId,
      userId: ownerId,
      isWorkspace,
      workspaceId,
      projectId,
      metadata,
      updatedAt,
    };
    broadcastTables = ['events'];
    const { invalidateResourceCache } = await import('@/lib/actions/turso-ops');
    invalidateResourceCache('events', ownerId, entityId);
  } else if (entityKind === 'credential') {
    const metadata = mergeEntityWorkspaceMetadata(existingRow.metadata, personal, projectId, updatedAt);
    let meta: Record<string, any> = {};
    try {
      const parsed = JSON.parse(metadata);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) meta = parsed;
    } catch {}
    await db
      .update(schema.vaultItems)
      .set({ isWorkspace, workspaceId, metadata, updatedAt })
      .where(eq(schema.vaultItems.id, entityId));
    const isV2 = Number(existingRow.storageVersion ?? 1) >= 2;
    updatedPayload = {
      ...existingRow,
      id: entityId,
      $id: entityId,
      workspaceId,
      projectId,
      isWorkspace,
      metadata,
      updatedAt,
      name: (isV2 ? existingRow.title : meta.name || existingRow.title) || '',
      username: (isV2 ? existingRow.username : meta.username) || '',
      url: (isV2 ? existingRow.url : meta.url) || '',
      password: (isV2 ? existingRow.password : meta.password || existingRow.encryptedData) || '',
      notes: (isV2 ? existingRow.notes : meta.notes) || '',
      customFields: (isV2 ? existingRow.customFields : meta.customFields) || '',
      type: meta.itemType || existingRow.type,
      dek: meta.dek || existingRow.dek || null,
      isPinned: meta.isPinned ?? false,
      isPublic: meta.isPublic ?? false,
      isGuest: meta.isGuest ?? false,
      isShared: meta.isShared ?? false,
      tags: meta.tags || [],
      folderId: meta.folderId || null,
      totpId: meta.totpId || null,
      storageVersion: isV2 ? 2 : 1,
    };
    broadcastTables = ['credentials'];
    const { invalidateResourceCache } = await import('@/lib/actions/turso-ops');
    invalidateResourceCache('vault', ownerId, entityId);
  } else if (entityKind === 'totp') {
    const metadata = mergeTotpWorkspaceMetadata(existingRow.metadata, personal, workspaceId, updatedAt);
    let meta: Record<string, any> = {};
    try {
      const parsed = JSON.parse(metadata);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) meta = parsed;
    } catch {}
    await db
      .update(schema.totpSecrets)
      .set({ metadata })
      .where(eq(schema.totpSecrets.id, entityId));
    updatedPayload = {
      ...existingRow,
      id: entityId,
      $id: entityId,
      metadata,
      isWorkspace,
      workspaceId,
      projectId,
      updatedAt,
      secretKey: existingRow.encryptedSecret || meta.secretKey || '',
      accountName: meta.accountName || existingRow.account,
      issuer: meta.issuer || '',
      algorithm: meta.algorithm || 'SHA1',
      digits: meta.digits || 6,
      period: meta.period || 30,
      url: meta.url || '',
      folderId: meta.folderId || '',
      tags: meta.tags || [],
      dek: meta.dek || null,
      isPinned: Boolean(meta.isPinned),
      isFavorite: Boolean(meta.isFavorite),
      isPublic: Boolean(meta.isPublic),
      isGuest: Boolean(meta.isGuest),
      isShared: Boolean(meta.isShared),
    };
    broadcastTables = ['totp_secrets', 'totpSecrets'];
    const { invalidateResourceCache } = await import('@/lib/actions/turso-ops');
    invalidateResourceCache('totp', ownerId, entityId);
  } else if (entityKind === 'flow') {
    let meta: Record<string, any> = {};
    try {
      meta = existingRow.metadata ? JSON.parse(existingRow.metadata) : {};
    } catch {}
    meta = { ...meta, isWorkspace, workspaceId, projectId, updatedAt };
    await db
      .update(schema.workflows)
      .set({ metadata: JSON.stringify(meta), updatedAt })
      .where(eq(schema.workflows.id, entityId));
    updatedPayload = {
      ...existingRow,
      id: entityId,
      $id: entityId,
      metadata: JSON.stringify(meta),
      isWorkspace,
      workspaceId,
      projectId,
      updatedAt,
    };
    broadcastTables = ['workflows', 'flows'];
  } else if (entityKind === 'agent_session') {
    const metadata = mergeEntityWorkspaceMetadata(existingRow.metadata, personal, projectId, updatedAt);
    await db
      .update(schema.agenticSessions)
      .set({ isWorkspace, workspaceId, projectId, metadata, updatedAt })
      .where(eq(schema.agenticSessions.id, entityId));
    updatedPayload = {
      ...existingRow,
      id: entityId,
      $id: entityId,
      isWorkspace,
      workspaceId,
      projectId,
      metadata,
      updatedAt,
    };
    broadcastTables = ['agentic_sessions', 'agent_sessions'];
  }

  const payload = {
    ...updatedPayload,
    workspaceMoved: true,
    previousWorkspaceId: normalizedOldWorkspace ?? oldWorkspaceId ?? null,
    targetWorkspaceId,
  };

  try {
    const { broadcastRealtimeEvent } = await import('@/lib/realtime/partykit');
    const broadcasts: Promise<any>[] = [];
    for (const old of oldJoins) {
      broadcasts.push(
        broadcastRealtimeEvent({
          tableId: 'project_objects',
          rowId: old.id,
          action: 'delete',
          payload: {
            $id: old.id,
            id: old.id,
            workspaceId: old.workspaceId,
            projectId: old.workspaceId,
            entityKind: old.entityKind,
            entityId: old.entityId,
            isDeleted: true,
            isTrash: true,
            workspaceMoved: true,
          },
          userId: actorId,
        }).catch(() => {}),
      );
    }
    if (newJoin) {
      broadcasts.push(
        broadcastRealtimeEvent({
          tableId: 'project_objects',
          rowId: newJoin.id,
          action: 'create',
          payload: {
            $id: newJoin.id,
            id: newJoin.id,
            workspaceId: newJoin.workspaceId,
            projectId: newJoin.workspaceId,
            entityKind: newJoin.entityKind,
            entityId: newJoin.entityId,
            userId: newJoin.userId,
            createdAt: newJoin.createdAt,
            workspaceMoved: true,
          },
          userId: actorId,
        }).catch(() => {}),
      );
    }
    for (const tableId of broadcastTables) {
      broadcasts.push(
        broadcastRealtimeEvent({
          tableId,
          rowId: entityId,
          action: 'update',
          payload,
          userId: ownerId,
        }).catch(() => {}),
      );
    }
    await Promise.allSettled(broadcasts);
  } catch {}

  return JSON.parse(JSON.stringify({
    success: true,
    entityKind,
    entityId,
    workspaceId: targetWorkspaceId,
    isWorkspace,
    updatedAt,
    previousWorkspaceId: normalizedOldWorkspace ?? oldWorkspaceId ?? null,
    entity: payload,
    row: newJoin
      ? {
          $id: newJoin.id,
          id: newJoin.id,
          workspaceId: newJoin.workspaceId,
          projectId: newJoin.workspaceId,
          entityKind: newJoin.entityKind,
          entityId: newJoin.entityId,
          userId: newJoin.userId,
          createdAt: newJoin.createdAt,
        }
      : null,
  }));
}

export async function addObjectToProjectSecure(
  projectId: string,
  entityKind: string,
  entityId: string,
  role?: string,
  _metadata?: any,
  jwt?: string
) {
  const actor = await getActor(jwt);
  if (!actor || !actor.$id) {
    throw new Error('Unauthorized: Session expired or invalid');
  }

  await assertWorkspaceAccess(projectId, actor.$id, 'editor');

  const { upsertWorkspaceObjectTurso } = await import('@/lib/actions/turso-ops');

  // Autosave calls this on every write. Reuse the existing join row instead of
  // inserting a fresh ulid each time, which duplicated workspace_objects endlessly.
  const existing = await db
    .select({ id: schema.projectObjects.id })
    .from(schema.projectObjects)
    .where(
      and(
        eq(schema.projectObjects.workspaceId, projectId),
        eq(schema.projectObjects.entityKind, entityKind),
        eq(schema.projectObjects.entityId, entityId),
      )
    )
    .limit(1);

  if (existing.length > 0) {
    const id = existing[0].id;
    return JSON.parse(JSON.stringify({ $id: id, id, workspaceId: projectId, entityKind, entityId }));
  }

  // Only the row's own user may introduce it into a workspace, so an editor
  // cannot pull another user's entity into a tenant by guessing its id.
  const entityTable = (() => {
    switch (String(entityKind || '').trim().toLowerCase()) {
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
      default:
        return null;
    }
  })();
  if (entityTable) {
    const entityRows = await db
      .select({ userId: (entityTable as any).userId })
      .from(entityTable as any)
      .where(eq((entityTable as any).id, entityId))
      .limit(1);
    if (!entityRows[0] || entityRows[0].userId !== actor.$id) {
      throw new Error('Forbidden');
    }
  }

  const id = ulid();
  const now = new Date().toISOString();

  await upsertWorkspaceObjectTurso({
    id,
    workspaceId: projectId,
    entityKind,
    entityId,
    userId: actor.$id,
    createdAt: now,
  });

  try {
    const { broadcastRealtimeEvent } = await import('@/lib/realtime/partykit');
    await broadcastRealtimeEvent({
      tableId: 'project_objects',
      rowId: id,
      action: 'create',
      payload: { $id: id, id, workspaceId: projectId, projectId, entityKind, entityId, userId: actor.$id },
      userId: actor.$id,
    }).catch(() => {});
  } catch {}

  return JSON.parse(JSON.stringify({ $id: id, id, workspaceId: projectId, entityKind, entityId }));
}

export async function listProjectTaggedResourcesSecure(
  projectId: string,
  _tagIds: string[],
  jwt?: string
) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');
  await assertWorkspaceAccess(projectId, actor.$id, 'viewer');
  const { listWorkspaceTaggedResources } = await import('@/lib/workspaces/workspace-payloads');
  return await listWorkspaceTaggedResources(projectId);
}

export async function listProjectObjectsByKindSecure(
  workspaceId: string,
  entityKind: string,
  jwt?: string
) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');
  await assertWorkspaceAccess(workspaceId, actor.$id, 'viewer');
  const { listWorkspaceObjectsByKind } = await import('@/lib/workspaces/workspace-payloads');
  return await listWorkspaceObjectsByKind(workspaceId, entityKind);
}

export async function getSweptConfigSecure(projectId: string, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');
  const { getUserSettingsTurso } = await import('@/lib/actions/turso-ops');
  const res = await getUserSettingsTurso(actor.$id).catch(() => null);
  let prefs: Record<string, any> = {};
  try {
    prefs = res?.settings?.preferences ? JSON.parse(res.settings.preferences) : {};
  } catch {}
  const cfg = prefs?.sweptConfigs?.[projectId] || {};
  return {
    userId: actor.$id,
    projectId,
    scopeType: cfg.scopeType || 'project',
    anchorKind: cfg.anchorKind || 'tag',
    enabled: Boolean(cfg.enabled),
    ...cfg,
  };
}

export async function upsertSweptConfigSecure(
  projectId: string,
  patch: any,
  jwt?: string
) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');
  const { getUserSettingsTurso, upsertUserSettingsTurso } = await import('@/lib/actions/turso-ops');
  const existing = await getUserSettingsTurso(actor.$id).catch(() => null);
  let prefs: Record<string, any> = {};
  try {
    prefs = existing?.settings?.preferences ? JSON.parse(existing.settings.preferences) : {};
  } catch {}
  const current = prefs?.sweptConfigs?.[projectId] || {};
  const merged = { ...current, ...patch, enabled: Boolean(patch?.enabled ?? current.enabled) };
  prefs.sweptConfigs = { ...(prefs.sweptConfigs || {}), [projectId]: merged };
  const createdAt = existing?.settings?.createdAt || new Date().toISOString();
  await upsertUserSettingsTurso({
    id: existing?.settings?.id || `settings-${actor.$id}`,
    userId: actor.$id,
    preferences: JSON.stringify(prefs),
    securityFlags: existing?.settings?.securityFlags || '{}',
    createdAt,
    updatedAt: new Date().toISOString(),
  });
  return { userId: actor.$id, projectId, ...merged };
}

export async function removeObjectFromProjectSecure(objectId: string, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor || !actor.$id) throw new Error('Unauthorized');

  const rows = await db
    .select({ workspaceId: schema.projectObjects.workspaceId })
    .from(schema.projectObjects)
    .where(eq(schema.projectObjects.id, objectId))
    .limit(1);
  if (!rows[0]) return { success: true };
  await assertWorkspaceAccess(rows[0].workspaceId, actor.$id, 'editor');

  await db.delete(schema.projectObjects).where(eq(schema.projectObjects.id, objectId));
  try {
    const { broadcastRealtimeEvent } = await import('@/lib/realtime/partykit');
    await broadcastRealtimeEvent({
      tableId: 'project_objects',
      rowId: objectId,
      action: 'delete',
      payload: { $id: objectId, id: objectId },
      userId: actor.$id,
    }).catch(() => {});
  } catch {}
  return { success: true };
}

export async function createFormSecure(data: any, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor || !actor.$id) throw new Error('Unauthorized');

  const { upsertFormTurso } = await import('@/lib/actions/turso-ops');
  const { assertContentLimit, CONTENT_LIMITS } = await import('@/lib/limits/content-limits');
  assertContentLimit(data?.description, CONTENT_LIMITS.formDescription, 'Form description');
  const id = data?.$id || data?.id || ulid();
  const now = new Date().toISOString();
  await assertRowOwner(schema.forms, id, actor.$id, 'Form');

  const payload: Record<string, any> = {
    id,
    userId: actor.$id,
    title: data.title || 'Untitled Form',
    description: data.description || '',
    schema: typeof data.schema === 'string' ? data.schema : JSON.stringify(data.schema || []),
    settings: typeof data.settings === 'string' ? data.settings : JSON.stringify(data.settings || {}),
    createdAt: now,
    updatedAt: now,
  };
  for (const key of [
    'creatorId', 'visibility', 'isPublic', 'isClosed', 'isPublished', 'fields',
    'metadata', 'isPinned', 'isTrash', 'isWorkspace', 'workspaceId', 'projectId',
    'isMultiple', 'source', 'dek', 'status',
  ]) {
    if (data?.[key] !== undefined) payload[key] = data[key];
  }
  if (payload.fields !== undefined && typeof payload.fields !== 'string') {
    payload.fields = JSON.stringify(payload.fields || []);
  }
  if (payload.metadata !== undefined && typeof payload.metadata !== 'string') {
    payload.metadata = JSON.stringify(payload.metadata || {});
  }
  {
    const { assertContentLimit, CONTENT_LIMITS } = await import('@/lib/limits/content-limits');
    assertContentLimit(payload.schema, CONTENT_LIMITS.formSchema, 'Form fields');
  }
  const createWorkspaceId = payload.workspaceId ?? payload.projectId ?? null;
  if (createWorkspaceId) {
    await assertWorkspaceAccess(createWorkspaceId, actor.$id, 'editor');
    payload.isWorkspace = true;
    payload.workspaceId = createWorkspaceId;
  } else if (payload.isWorkspace === false) {
    payload.workspaceId = null;
  }

  await upsertFormTurso(payload as any);

  return JSON.parse(JSON.stringify({ ...data, $id: id, id, userId: actor.$id }));
}

export async function listUserFormsSecure(userId?: string, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');
  const targetId = userId || actor.$id;
  if (targetId !== actor.$id) throw new Error('Forbidden');

  const { listFormsTurso } = await import('@/lib/actions/turso-ops');
  const res = await listFormsTurso(targetId);
  return { rows: res.rows || [], total: (res.rows || []).length };
}

export async function updateFormSecure(formId: string, data: any, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor || !actor.$id) throw new Error('Unauthorized');
  const ownerId = await assertRowAccess(schema.forms, 'form', formId, actor.$id, 'update', 'Form');

  const { upsertFormTurso } = await import('@/lib/actions/turso-ops');
  if (data?.description !== undefined) {
    const { assertContentLimit, CONTENT_LIMITS } = await import('@/lib/limits/content-limits');
    assertContentLimit(data.description, CONTENT_LIMITS.formDescription, 'Form description');
  }
  const now = new Date().toISOString();

  // Partial patches (close form, toggle visibility...) must not reset title or schema.
  const patch: Record<string, any> = { id: formId, userId: ownerId, updatedAt: now };
  for (const key of [
    'title', 'description', 'schema', 'settings', 'status', 'visibility',
    'isPublic', 'isClosed', 'isPublished', 'fields', 'isPinned', 'isTrash',
    'isWorkspace', 'workspaceId', 'projectId', 'isMultiple', 'source',
    'metadata', 'dek',
  ]) {
    if (data?.[key] !== undefined) patch[key] = data[key];
  }
  if (patch.schema !== undefined && typeof patch.schema !== 'string') {
    patch.schema = JSON.stringify(patch.schema || []);
  }
  if (patch.settings !== undefined && typeof patch.settings !== 'string') {
    patch.settings = JSON.stringify(patch.settings || {});
  }
  if (patch.schema !== undefined) {
    const { assertContentLimit, CONTENT_LIMITS } = await import('@/lib/limits/content-limits');
    assertContentLimit(patch.schema, CONTENT_LIMITS.formSchema, 'Form fields');
  }
  const personalIntent = patch.isWorkspace === false || patch.workspaceId === null;
  if (personalIntent) {
    patch.isWorkspace = false;
    patch.workspaceId = null;
  } else {
    const targetWorkspace = patch.workspaceId ?? patch.projectId;
    if (typeof targetWorkspace === 'string' && targetWorkspace) {
      await assertWorkspaceAccess(targetWorkspace, actor.$id, 'editor');
    }
  }

  await upsertFormTurso(patch as any);

  return JSON.parse(JSON.stringify({ ...data, $id: formId, id: formId }));
}

export async function deleteFormSecure(formId: string, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor || !actor.$id) throw new Error('Unauthorized');
  const ownerId = await assertRowAccess(schema.forms, 'form', formId, actor.$id, 'delete', 'Form');

  const { invalidateResourceCache } = await import('@/lib/actions/turso-ops');
  await invalidateResourceCache('forms', undefined, formId);

  const updatedAt = new Date().toISOString();
  await db
    .update(schema.forms)
    .set({ isTrash: true, updatedAt })
    .where(eq(schema.forms.id, formId));

  try {
    const { broadcastRealtimeEvent } = await import('@/lib/realtime/partykit');
    await broadcastRealtimeEvent({
      tableId: 'forms',
      rowId: formId,
      action: 'delete',
      payload: { $id: formId, id: formId, isTrash: true, isDeleted: true, userId: ownerId, updatedAt },
      userId: ownerId,
    }).catch(() => {});
  } catch {}

  return { $id: formId, success: true, trashed: true };
}

export async function createEventSecure(data: any, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor || !actor.$id) throw new Error('Unauthorized');

  const { upsertEventTurso } = await import('@/lib/actions/turso-ops');
  const { assertContentLimit, CONTENT_LIMITS } = await import('@/lib/limits/content-limits');
  assertContentLimit(data?.description, CONTENT_LIMITS.eventDescription, 'Event description');
  // Honor the client/draft id so the UI never keeps an id that was not persisted.
  const id = data?.$id || data?.id || ulid();
  const now = new Date().toISOString();
  await assertRowOwner(schema.events, id, actor.$id, 'Event');

  // Forward every persisted event field; dropping workspace/calendar/all-day here silently
  // wrote events into the personal workspace with wrong metadata.
  const payload: Record<string, any> = {
    id,
    userId: actor.$id,
    title: data.title || 'Event',
    description: data.description || '',
    startTime: data.startTime || now,
    endTime: data.endTime || now,
    createdAt: now,
    updatedAt: now,
  };
  for (const key of [
    'calendarId', 'location', 'isAllDay', 'meetingUrl', 'visibility', 'status',
    'coverImageId', 'recurrenceRule', 'isPublic', 'isPinned', 'isDeleted',
    'isTrash', 'isWorkspace', 'workspaceId', 'projectId', 'attendeeCount',
    'source', 'dek', 'metadata',
  ]) {
    if (data?.[key] !== undefined) payload[key] = data[key];
  }
  const createWorkspaceId = payload.workspaceId ?? payload.projectId ?? null;
  if (createWorkspaceId) {
    await assertWorkspaceAccess(createWorkspaceId, actor.$id, 'editor');
    payload.isWorkspace = true;
    payload.workspaceId = createWorkspaceId;
  } else if (payload.isWorkspace === false) {
    payload.workspaceId = null;
  }

  await upsertEventTurso(payload as any);

  return JSON.parse(JSON.stringify({ ...data, $id: id, id, userId: actor.$id }));
}

export async function updateEventSecure(eventId: string, data: any, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor || !actor.$id) throw new Error('Unauthorized');
  const ownerId = await assertRowAccess(schema.events, 'event', eventId, actor.$id, 'update', 'Event');

  const { upsertEventTurso } = await import('@/lib/actions/turso-ops');
  if (data?.description !== undefined) {
    const { assertContentLimit, CONTENT_LIMITS } = await import('@/lib/limits/content-limits');
    assertContentLimit(data.description, CONTENT_LIMITS.eventDescription, 'Event description');
  }
  const now = new Date().toISOString();

  // Partial patches (RSVP, description, color...) must not reset title or times to defaults.
  const patch: Record<string, any> = { id: eventId, userId: ownerId, updatedAt: now };
  for (const key of [
    'title', 'description', 'startTime', 'endTime', 'location', 'isAllDay',
    'isPublic', 'isWorkspace', 'workspaceId', 'calendarId', 'meetingUrl',
    'visibility', 'status', 'coverImageId', 'recurrenceRule', 'metadata',
    'isPinned', 'source',
  ]) {
    if (data?.[key] !== undefined) patch[key] = data[key];
  }

  for (const targetWorkspace of [patch.workspaceId, patch.projectId]) {
    if (typeof targetWorkspace === 'string' && targetWorkspace) {
      await assertWorkspaceAccess(targetWorkspace, actor.$id, 'editor');
    }
  }

  await upsertEventTurso(patch as any);

  return JSON.parse(JSON.stringify({ $id: eventId, id: eventId, ...data }));
}

export async function deleteEventSecure(eventId: string, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor || !actor.$id) throw new Error('Unauthorized');
  const ownerId = await assertRowAccess(schema.events, 'event', eventId, actor.$id, 'delete', 'Event');

  const { invalidateResourceCache } = await import('@/lib/actions/turso-ops');
  await invalidateResourceCache('events', undefined, eventId);

  const updatedAt = new Date().toISOString();
  await db
    .update(schema.events)
    .set({ isTrash: true, updatedAt })
    .where(eq(schema.events.id, eventId));

  try {
    const { broadcastRealtimeEvent } = await import('@/lib/realtime/partykit');
    await broadcastRealtimeEvent({
      tableId: 'events',
      rowId: eventId,
      action: 'delete',
      payload: { $id: eventId, id: eventId, isTrash: true, isDeleted: true, userId: ownerId, updatedAt },
      userId: ownerId,
    }).catch(() => {});
  } catch {}

  return { success: true, trashed: true };
}

export async function addEventManagerSecure(_eventId: string, _targetUserId: string, _permissionLevel: string = 'viewer', _jwt?: string) {
  return { success: true };
}

export async function removeEventManagerSecure(_eventId: string, _targetUserId: string, _jwt?: string) {
  return { success: true };
}

export async function convertResponseToGoalSecure(submissionId: string, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor || !actor.$id) throw new Error('Unauthorized');

  const submissionRows = await db
    .select({ formId: schema.formSubmissions.formId })
    .from(schema.formSubmissions)
    .where(eq(schema.formSubmissions.id, submissionId))
    .limit(1);
  if (!submissionRows[0]) throw new Error('Submission not found');
  await assertFormSubmissionAccess(submissionRows[0].formId, actor.$id);

  const { upsertGoalTurso } = await import('@/lib/actions/turso-ops');
  const id = ulid();
  await upsertGoalTurso({
    id,
    userId: actor.$id,
    title: `Action: Form Response ${submissionId.slice(-8)}`,
    description: '',
  });

  return { $id: id, id, title: `Action: Form Response ${submissionId.slice(-8)}` };
}

export async function initGoalDiscussionSecure(taskId: string, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor || !actor.$id) throw new Error('Unauthorized');

  const goalRows = await db
    .select({ userId: schema.goals.userId })
    .from(schema.goals)
    .where(eq(schema.goals.id, taskId))
    .limit(1);
  if (!goalRows[0]) throw new Error('Goal not found');
  if (goalRows[0].userId !== actor.$id) {
    let meta: Record<string, any> = {};
    const metaRows = await db
      .select({ metadata: schema.goals.metadata })
      .from(schema.goals)
      .where(eq(schema.goals.id, taskId))
      .limit(1);
    try {
      const raw = metaRows[0]?.metadata;
      meta = typeof raw === 'string' ? JSON.parse(raw) : raw || {};
    } catch {}
    if (!meta?.isPublic && !meta?.isGuest) throw new Error('Forbidden');
  }

  const { ThreadService } = await import('@/lib/services/threads');
  const { thread, created } = await ThreadService.getOrCreate({
    parentKind: 'goal',
    parentId: taskId,
    channel: ThreadService.CHANNEL_DISCUSS,
    ownerId: actor.$id,
    title: `Goal discussion: ${taskId}`,
  });

  return { discussionId: thread.id, threadId: thread.id, created };
}

export async function approveProjectJoinRequestSecure(_projectId: string, _targetUserId: string, _permissionLevel: 'admin' | 'editor' | 'viewer' = 'viewer', _jwt?: string) {
  return { success: true };
}

export async function createGoalSecure(data: any, jwt?: string): Promise<any> {
  const actor = await getActor(jwt);
  if (!actor || !actor.$id) throw new Error('Unauthorized');

  const { upsertGoalTurso } = await import('@/lib/actions/turso-ops');
  const { assertContentLimit, CONTENT_LIMITS } = await import('@/lib/limits/content-limits');
  assertContentLimit(data?.description, CONTENT_LIMITS.goalDescription, 'Goal description');
  const id = data?.$id || data?.id || ulid();
  const workspaceId = data?.projectId || data?.workspaceId || null;
  await assertRowOwner(schema.goals, id, actor.$id, 'Goal');
  if (workspaceId) {
    await assertWorkspaceAccess(String(workspaceId), actor.$id, 'editor');
  }

  const { buildGoalMetadata } = await import('@/lib/goals/metadata');
  await upsertGoalTurso({
    id,
    userId: actor.$id,
    title: data.title || 'Untitled Goal',
    description: data.description || '',
    status: data.status || 'todo',
    priority: data.priority || 'medium',
    dueDate: data.dueDate ?? null,
    completedAt: data.completedAt ?? null,
    isWorkspace: Boolean(workspaceId),
    projectId: workspaceId,
    workspaceId,
    tags: Array.isArray(data.tags || data.labels)
      ? JSON.stringify(data.tags || data.labels)
      : (data.tags ?? null),
    metadata: buildGoalMetadata(data),
  } as any);

  return { $id: id, id, userId: actor.$id, ...data };
}

export async function updateGoalSecure(goalId: string, data: any, jwt?: string): Promise<any> {
  const actor = await getActor(jwt);
  if (!actor || !actor.$id) throw new Error('Unauthorized');
  const ownerId = await assertRowAccess(schema.goals, 'goal', goalId, actor.$id, 'update', 'Goal');

  const { upsertGoalTurso } = await import('@/lib/actions/turso-ops');
  if (data?.description !== undefined) {
    const { assertContentLimit, CONTENT_LIMITS } = await import('@/lib/limits/content-limits');
    assertContentLimit(data.description, CONTENT_LIMITS.goalDescription, 'Goal description');
  }
  // Partial patches (status toggle, priority change...) must not reset title/description.
  const patch: Record<string, any> = { id: goalId, userId: ownerId };
  for (const key of [
    'title', 'description', 'status', 'priority', 'dueDate', 'completedAt',
    'projectId', 'workspaceId', 'isWorkspace', 'tags', 'labels', 'order',
  ]) {
    if (data?.[key] !== undefined) patch[key] = data[key];
  }
  if (Array.isArray(patch.tags || patch.labels)) {
    patch.tags = JSON.stringify(patch.tags || patch.labels);
  }
  delete patch.labels;
  const { buildGoalMetadata } = await import('@/lib/goals/metadata');
  const metaPatch = buildGoalMetadata(data);
  if (metaPatch) patch.metadata = metaPatch;
  const personalIntent = patch.isWorkspace === false || patch.projectId === null;
  if (personalIntent) {
    patch.isWorkspace = false;
    patch.projectId = null;
    patch.workspaceId = null;
  } else if (patch.projectId !== undefined && patch.workspaceId === undefined) {
    patch.workspaceId = patch.projectId;
  }
  if (!personalIntent) {
    for (const targetWorkspace of [patch.workspaceId, patch.projectId]) {
      if (typeof targetWorkspace === 'string' && targetWorkspace) {
        await assertWorkspaceAccess(targetWorkspace, actor.$id, 'editor');
      }
    }
  }

  await upsertGoalTurso(patch as any);

  return { $id: goalId, id: goalId, userId: ownerId, ...data };
}

export async function deleteGoalSecure(goalId: string, jwt?: string): Promise<void> {
  const actor = await getActor(jwt);
  if (!actor || !actor.$id) throw new Error('Unauthorized');
  await assertRowAccess(schema.goals, 'goal', goalId, actor.$id, 'delete', 'Goal');

  const { deleteGoalTurso } = await import('@/lib/actions/turso-ops');
  await deleteGoalTurso(goalId);
}

export async function resolveWorkspaceShareAccessSecure(workspaceId: string, jwt?: string) {
  const actor = await getActor(jwt).catch(() => null);
  const { getWorkspaceTurso } = await import('@/lib/actions/turso-ops');
  const res = await getWorkspaceTurso(workspaceId);

  if (!res.success || !res.workspace) {
    return { success: false, reason: 'not_found' as const, message: 'Workspace does not exist.' };
  }

  const row = res.workspace;
  return {
    success: true,
    workspace: {
      id: row.id,
      title: row.name,
      ownerId: row.creatorId,
      isPublic: Boolean(row.isPublic),
      isAgentic: Boolean(row.isAgentic),
      isOwner: actor?.$id === row.creatorId,
    },
  };
}

export async function rotateWorkspaceInviteCodeSecure(workspaceId: string, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor || !actor.$id) throw new Error('Unauthorized');

  if (workspaceId === actor.$id) {
    await ensurePersonalWorkspaceSecure(jwt);
  }

  // The invite code is a bearer capability: only the owner may rotate it, and
  // the new code must always be server-generated.
  await assertWorkspaceOwner(workspaceId, actor.$id);

  const newCode = ulid();
  await db
    .update(schema.projects)
    .set({ inviteCode: newCode, updatedAt: new Date().toISOString() })
    .where(eq(schema.projects.id, workspaceId));

  return { success: true, inviteCode: newCode, projectId: workspaceId };
}

/** Returns the workspace's join code, minting one on first share. Owners/admins only. */
export async function ensureWorkspaceInviteCodeSecure(workspaceId: string, jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor || !actor.$id) throw new Error('Unauthorized');

  const { verifyProjectPermission } = await import('@/lib/actions/secure-ops/shared');
  const canShare = await verifyProjectPermission(workspaceId, actor.$id, 'admin').catch(() => false);
  if (!canShare) throw new Error('Only workspace owners and admins can share invite links');

  const rows = await db
    .select({
      inviteCode: schema.projects.inviteCode,
      name: schema.projects.name,
      title: schema.projects.title,
    })
    .from(schema.projects)
    .where(eq(schema.projects.id, workspaceId))
    .limit(1);
  const workspace = rows[0];
  if (!workspace) throw new Error('Workspace not found');

  let inviteCode = String(workspace.inviteCode || '').trim();
  if (!inviteCode) {
    inviteCode = ulid();
    await db
      .update(schema.projects)
      .set({ inviteCode, updatedAt: new Date().toISOString() })
      .where(eq(schema.projects.id, workspaceId));
  }

  return {
    success: true as const,
    inviteCode,
    projectId: workspaceId,
    title: workspace.name || workspace.title || 'Workspace',
  };
}

export async function joinWorkspaceByInviteCodeSecure(
  workspaceId: string,
  inviteCode: string,
  jwt?: string,
): Promise<
  | { success: true; workspace: { id: string; title: string; ownerId: string; isPublic: boolean; isAgentic: boolean; role: string } }
  | { success: false; error: string; requiresAuth?: boolean }
> {
  const actor = await getActor(jwt);
  if (!actor || !actor.$id) {
    return { success: false, error: 'AUTH_REQUIRED', requiresAuth: true };
  }

  // Read directly: the invite-code lookup intentionally precedes membership.
  const { invalidateResourceCache } = await import('@/lib/actions/turso-ops');
  const rows = await db
    .select()
    .from(schema.projects)
    .where(eq(schema.projects.id, workspaceId))
    .limit(1);
  const workspace: any = rows[0] || null;
  if (!workspace) {
    return { success: false, error: 'Workspace not found' };
  }

  const expectedCode = String(workspace.inviteCode || '').trim();
  const providedCode = String(inviteCode || '').trim();
  if (!expectedCode || expectedCode !== providedCode) {
    return { success: false, error: 'Invalid or expired invite link' };
  }

  const ownerId = workspace.ownerId || workspace.creatorId || '';
  if (ownerId !== actor.$id) {
    const existing = await db
      .select()
      .from(schema.collaborators)
      .where(
        and(
          eq(schema.collaborators.resourceId, workspaceId),
          eq(schema.collaborators.userId, actor.$id),
        ),
      )
      .limit(1);

    const now = new Date().toISOString();
    if (existing.length > 0) {
      // Rejoining by link must never downgrade an existing role.
      await db
        .update(schema.collaborators)
        .set({ status: 'accepted', accepted: true })
        .where(eq(schema.collaborators.id, existing[0].id));
    } else {
      await db.insert(schema.collaborators).values({
        id: ulid(),
        resourceId: workspaceId,
        resourceType: 'workspace',
        userId: actor.$id,
        permission: 'editor',
        inviterId: ownerId || null,
        status: 'accepted',
        accepted: true,
        invitedAt: now,
      });
    }
    await invalidateResourceCache('workspaces');
  }

  return {
    success: true,
    workspace: {
      id: workspaceId,
      title: workspace.name || workspace.title || 'Workspace',
      ownerId,
      isPublic: Boolean(workspace.isPublic),
      isAgentic: Boolean(workspace.isAgentic),
      role: ownerId === actor.$id ? 'owner' : 'editor',
    },
  };
}

export async function getSharedWorkspaceEntitiesSecure(
  workspaceId: string,
  entityKind: string,
  jwt?: string,
) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');

  await assertWorkspaceAccess(workspaceId, actor.$id, 'viewer');

  const { listSharedWorkspaceEntities } = await import('@/lib/workspaces/workspace-payloads');
  const rows = await listSharedWorkspaceEntities(workspaceId, entityKind);
  return JSON.parse(JSON.stringify({ success: true, rows }));
}

export async function resolveAgentKeyBlobSecure(
  agentOrWorkspaceId: string,
  _jwt?: string
) {
  return { success: true, agentId: agentOrWorkspaceId, encryptedKeyBlob: null, mekHex: null };
}
