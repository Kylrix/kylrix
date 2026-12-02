'use client';

import { account } from '@/lib/data';
import {
  deleteNoteSecure,
  listTagsSecure,
  grantPermissionSecure,
  createProjectSecure,
  updateProjectSecure,
  deleteProjectSecure,
  rotateWorkspaceInviteCodeSecure,
  joinWorkspaceByInviteCodeSecure,
  addProjectCollaboratorSecure,
  removeProjectCollaboratorSecure,
  createFormSecure,
  listUserFormsSecure,
  updateFormSecure,
  deleteFormSecure,
  addFormCollaboratorSecure,
  removeFormCollaboratorSecure,
  createEventSecure,
  updateEventSecure,
  deleteEventSecure,
  addEventManagerSecure,
  removeEventManagerSecure,
  runTokenOperationSecure,
  addObjectToProjectSecure,
  removeObjectFromProjectSecure,
  createthreadNoteSecure,
  createSendthreadObjectSecure,
  createRowSecure,
  updateRowSecure,
  deleteRowSecure,
  createVaultCredentialSecure,
  updateVaultCredentialSecure,
  deleteVaultCredentialSecure,
  listVaultCredentialsSecure,
  createVaultTotpSecure,
  updateVaultTotpSecure,
  deleteVaultTotpSecure,
  listVaultTotpsSecure,
  convertResponseToGoalSecure,
  createthreadNoteForResourceSecure,
  promotethreadResourceThreadToStorySecure,
  getResourceCollaboratorsSecure,
  createthreadNoteChatSecure,
  getCrossSuggestionsSecure,
  initGoalDiscussionSecure,
  toggleResourcePublicGuestSecure,
  getGlobalProfileStatusSecure,
  attachObjectSecure,
  detachObjectByRelationSecure,
  getObjectsByParentSecure,
  approveProjectJoinRequestSecure,
  getOrCreateThreadSecure,
  findThreadSecure,
  listThreadMessagesSecure,
  postThreadMessageSecure,
  deleteThreadSecure,
} from './secure-ops';
import { PublicResourceType } from '@/lib/share/resource-types';

// A queued edit flushed after a delete would resurrect the row; drop the outbox entry first.
async function cancelPendingFlush(id: string) {
  try {
    const { autonomicSyncEngine } = await import('@/lib/services/sync-engine');
    autonomicSyncEngine.cancelPending(id);
  } catch {}
}

// Helper to fetch JWT securely from client-side SDK
async function getJwt(): Promise<string | undefined> {  if (typeof window !== 'undefined' && typeof navigator !== 'undefined' && !navigator.onLine) {
    return undefined;
  }
  try {
    const jwtPromise = account.createJWT().catch(() => null);
    const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500));
    const res = await Promise.race([jwtPromise, timeoutPromise]);
    return res?.jwt;
  } catch (_e) {
    return undefined;
  }
}

async function getBetterAuthUserId(): Promise<string | undefined> {
  if (typeof window === 'undefined') return undefined;
  try {
    const { authClient } = await import('@/lib/auth/better-auth-client');
    const session = await authClient.getSession();
    return session?.data?.user?.id || undefined;
  } catch {
    return undefined;
  }
}

// --- Vault CRUD ---
export async function createVaultCredential(data: any) {
  const jwt = await getJwt();
  return await createVaultCredentialSecure(data, jwt);
}

export async function updateVaultCredential(id: string, data: any) {
  const jwt = await getJwt();
  return await updateVaultCredentialSecure(id, data, jwt);
}

export async function deleteVaultCredential(id: string) {
  await cancelPendingFlush(id);
  const jwt = await getJwt();
  return await deleteVaultCredentialSecure(id, jwt);
}

export async function listVaultCredentials(userId: string, workspaceId?: string | null) {
  const jwt = await getJwt();
  return await listVaultCredentialsSecure(userId, workspaceId, jwt);
}

export async function createVaultTotp(data: any) {
  const jwt = await getJwt();
  return await createVaultTotpSecure(data, jwt);
}

export async function updateVaultTotp(id: string, data: any) {
  const jwt = await getJwt();
  return await updateVaultTotpSecure(id, data, jwt);
}

export async function deleteVaultTotp(id: string) {
  await cancelPendingFlush(id);
  const jwt = await getJwt();
  return await deleteVaultTotpSecure(id, jwt);
}

export async function listVaultTotps(userId: string, workspaceId?: string | null) {
  const jwt = await getJwt();
  return await listVaultTotpsSecure(userId, workspaceId, jwt);
}

// --- Notes CRUD ---
function resolveNoteWorkspaceId(data: any): string | null {
  const raw = data?.projectId ?? data?.project_id ?? data?.workspaceId ?? data?.workspace_id ?? null;
  if (!raw) return null;
  if (raw === 'inbox' || raw === 'personal' || raw === 'default') return null;
  return String(raw);
}

export async function createNote(data: any) {
  const noteId = data?.$id || data?.id || `note_${Date.now()}`;
  let userId = data?.userId || data?.creatorId;
  if (!userId && typeof window !== 'undefined') {
    try {
      userId = await getBetterAuthUserId();
    } catch {}
  }

  // A row can only belong to a workspace if it has a concrete workspace id.
  const workspaceId = resolveNoteWorkspaceId(data);

  // Primary write to Turso
  if (userId && userId !== 'guest') {
    const { upsertNoteTurso } = await import('@/lib/actions/turso-ops');
    await upsertNoteTurso({
     id: noteId,
     userId,
     title: data?.title || '',
     content: data?.content || '',
     summary: data?.summary || null,
     isLocked: Boolean(data?.isLocked),
     isPublished: Boolean(data?.isPublished),
     isPinned: Boolean(data?.isPinned),
     isTrashed: Boolean(data?.isTrash || data?.isTrashed),
     isPublic: Boolean(data?.isPublic ?? data?.is_public),
     isEncrypted: Boolean(data?.isEncrypted ?? data?.is_encrypted),
     isAgentic: Boolean(data?.isAgentic ?? data?.is_agentic),
     isWorkspace: Boolean(workspaceId),
     projectId: workspaceId,
     workspaceId,
     category: data?.category || null,
     tags: Array.isArray(data?.tags) ? JSON.stringify(data.tags) : (data?.tags || null),
     metadata: data?.metadata ?? null,
     format: data?.format ?? null,
     dek: data?.dek ?? null,
     article: data?.article ?? null,
     crdt: typeof data?.crdt === 'object' && data?.crdt !== null ? JSON.stringify(data.crdt) : (data?.crdt ?? null),
     attachments: typeof data?.attachments === 'object' && data?.attachments !== null ? JSON.stringify(data.attachments) : (data?.attachments ?? null),
     parentNoteId: data?.parentNoteId || data?.parent_note_id || null,
     status: data?.status ?? null,
     createdAt: data?.createdAt || new Date().toISOString(),
     updatedAt: new Date().toISOString(),
    });
  }

  return { $id: noteId, ...data, isWorkspace: Boolean(workspaceId), projectId: workspaceId ?? undefined };
}

export async function updateNote(noteId: string, data: any) {
  let userId = data?.userId || data?.creatorId;
  if (!userId && typeof window !== 'undefined') {
    try {
      userId = await getBetterAuthUserId();
    } catch {}
  }

  // Only touch workspace columns when the caller actually expresses workspace intent.
  // Otherwise a title-only patch would silently move the note out of its workspace.
  const hasWorkspaceField =
    !!data && ('projectId' in data || 'project_id' in data || 'workspaceId' in data || 'workspace_id' in data);
  const hasWorkspaceIntent = hasWorkspaceField || typeof data?.isWorkspace === 'boolean';
  const workspaceId = hasWorkspaceField ? resolveNoteWorkspaceId(data) : undefined;
  const personalIntent = data?.isWorkspace === false || (hasWorkspaceField && workspaceId === null);

  // 1. Primary write to Turso (MUST happen unconditionally so Turso stays in sync)
  if (userId && userId !== 'guest') {
    const { upsertNoteTurso } = await import('@/lib/actions/turso-ops');
    await upsertNoteTurso({
     id: noteId,
     userId,
     title: data?.title,
     content: data?.content,
     summary: data?.summary,
     isLocked: typeof data?.isLocked === 'boolean' ? data.isLocked : undefined,
     isPublished: typeof data?.isPublished === 'boolean' ? data.isPublished : undefined,
     isPinned: typeof data?.isPinned === 'boolean' ? data.isPinned : undefined,
     isTrashed: typeof (data?.isTrash ?? data?.isTrashed) === 'boolean' ? Boolean(data?.isTrash ?? data?.isTrashed) : undefined,
     isPublic: typeof (data?.isPublic ?? data?.is_public) === 'boolean' ? Boolean(data?.isPublic ?? data?.is_public) : undefined,
     isEncrypted: typeof (data?.isEncrypted ?? data?.is_encrypted) === 'boolean' ? Boolean(data?.isEncrypted ?? data?.is_encrypted) : undefined,
     isAgentic: typeof (data?.isAgentic ?? data?.is_agentic) === 'boolean' ? Boolean(data?.isAgentic ?? data?.is_agentic) : undefined,
     isWorkspace: hasWorkspaceIntent ? (personalIntent ? false : Boolean(workspaceId)) : undefined,
     projectId: hasWorkspaceIntent ? (workspaceId ?? null) : undefined,
     workspaceId: hasWorkspaceIntent ? (workspaceId ?? null) : undefined,
     category: data?.category,
     tags: Array.isArray(data?.tags) ? JSON.stringify(data.tags) : (data?.tags ?? undefined),
     metadata: data?.metadata,
     format: data?.format,
     dek: data?.dek,
     article: data?.article,
     crdt: data?.crdt,
     attachments: data?.attachments,
     parentNoteId: data?.parentNoteId ?? data?.parent_note_id,
     status: data?.status,
     updatedAt: new Date().toISOString(),
    } as any);
  }

  return { $id: noteId, ...data };
}

export async function deleteNote(noteId: string) {
  await cancelPendingFlush(noteId);
  try {
    const { deleteNoteTurso } = await import('@/lib/actions/turso-ops');
    void deleteNoteTurso(noteId).catch(() => {});
  } catch {}

  const jwt = await getJwt();
  if (jwt) {
    return deleteNoteSecure(noteId, jwt).catch(() => ({ success: true }));
  }
  return { success: true };
}

// --- Goals CRUD ---
const GOAL_META_KEYS = [
  'parentTaskId', 'startDate', 'estimatedTime', 'actualTime', 'recurrence',
  'isArchived', 'isPinned', 'isPublic', 'isGuest', 'discussionId', 'isLocked',
  'linkedNotes', 'linkedEvents', 'linkedMeetings', 'linkedCalendarEvents',
  'scheduled', 'isAgentic', 'dek', 'subtasks', 'comments', 'attachments',
  'reminders', 'timeEntries', 'assigneeIds', 'position', 'labels',
] as const;

function buildGoalMetadata(data: any): Record<string, any> | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const out: Record<string, any> = {};
  for (const key of GOAL_META_KEYS) {
    if (data[key] !== undefined) out[key] = data[key];
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export async function createGoal(data: any) {
  const goalId = data?.$id || data?.id || `goal_${Date.now()}`;
  let userId = data?.userId || data?.creatorId;
  if (!userId && typeof window !== 'undefined') {
    try {
      const { getKylrixPulse, getCurrentUser } = await import('@/lib/data');
      const pulse = getKylrixPulse();
      if (pulse?.$id) {
        userId = pulse.$id;
      } else {
        const u = await getCurrentUser().catch(() => null);
        if (u?.$id) userId = u.$id;
      }
      if (!userId) userId = await getBetterAuthUserId();
    } catch {}
  }

  // Primary write to Turso
  if (userId && userId !== 'guest') {
    try {
      const { upsertGoalTurso } = await import('@/lib/actions/turso-ops');
      // The link alone defines workspace membership; a client that only sends workspaceId
      // must still get isWorkspace stamped or the row hides from every workspace view.
      const workspaceId = resolveNoteWorkspaceId(data);
      void upsertGoalTurso({
        id: goalId,
        userId,
        title: data?.title || 'Untitled Goal',
        description: data?.description || '',
        status: data?.status || 'todo',
        priority: data?.priority || 'medium',
        dueDate: data?.dueDate || null,
        completedAt: data?.completedAt || null,
        isWorkspace: Boolean(workspaceId),
        projectId: workspaceId,
        workspaceId,
        tags: Array.isArray(data?.tags || data?.labels) ? JSON.stringify(data.tags || data.labels) : (data?.tags || null),
        metadata: buildGoalMetadata(data),
        createdAt: data?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }).catch((e) => console.warn('[client-ops] Turso createGoal mirror failed:', e));
    } catch {}
  }

  const jwt = await getJwt();
  if (jwt) {
    try {
      const { createGoalSecure } = await import('./secure-ops');
      // Pin the client-mirrored id so the secure write upserts the same row instead of minting a twin.
      return await createGoalSecure({ ...data, $id: goalId, id: goalId }, jwt);
    } catch (err: any) {
      console.warn('[client-ops] Appwrite createGoalSecure bypassed (saved to Turso):', err?.message);
      return { $id: goalId, ...data };
    }
  }
  return { $id: goalId, ...data };
}

export async function updateGoal(goalId: string, data: any) {
  let userId = data?.userId || data?.creatorId;
  if (!userId && typeof window !== 'undefined') {
    try {
      const { getKylrixPulse, getCurrentUser } = await import('@/lib/data');
      const pulse = getKylrixPulse();
      if (pulse?.$id) {
        userId = pulse.$id;
      } else {
        const u = await getCurrentUser().catch(() => null);
        if (u?.$id) userId = u.$id;
      }
      if (!userId) userId = await getBetterAuthUserId();
    } catch {}
  }

  // 1. Primary write to Turso
  if (userId && userId !== 'guest') {
    try {
      const { upsertGoalTurso } = await import('@/lib/actions/turso-ops');
      const hasProjectField = 'projectId' in data || 'project_id' in data;
      const hasWorkspaceField = 'workspaceId' in data || 'workspace_id' in data;
      const projectId = hasProjectField ? (data.projectId ?? data.project_id ?? null) : undefined;
      const workspaceId = hasWorkspaceField
        ? (data.workspaceId ?? data.workspace_id ?? null)
        : projectId;
      // Explicit personal intent must clear BOTH columns, or the goal stays hidden in personal.
      const personalIntent = data?.isWorkspace === false || (hasProjectField && projectId === null);

      const result = await upsertGoalTurso({
        id: goalId,
        userId,
        title: data?.title,
        description: data?.description,
        status: data?.status,
        priority: data?.priority,
        dueDate: data?.dueDate,
        completedAt: data?.completedAt,
        isWorkspace: personalIntent
          ? false
          : (typeof data?.isWorkspace === 'boolean' ? data.isWorkspace : undefined),
        projectId: personalIntent ? null : projectId,
        workspaceId: personalIntent ? null : workspaceId,
        tags: Array.isArray(data?.tags || data?.labels) ? JSON.stringify(data.tags || data.labels) : (data?.tags ?? undefined),
        metadata: buildGoalMetadata(data),
        updatedAt: new Date().toISOString(),
      } as any);
      if (!result.success) {
        throw new Error(result.error || 'Turso goal update failed');
      }
      return { $id: goalId, id: goalId, ...data, userId };
    } catch (err) {
      console.error('[client-ops] Turso updateGoal failed:', err);
      throw err;
    }
  }
  return { $id: goalId, ...data };
}

export async function deleteGoal(goalId: string) {
  await cancelPendingFlush(goalId);
  try {
    const { deleteGoalTurso } = await import('@/lib/actions/turso-ops');
    void deleteGoalTurso(goalId).catch(() => {});
  } catch {}

  const jwt = await getJwt();
  if (jwt) {
    try {
      const { deleteGoalSecure } = await import('./secure-ops');
      return await deleteGoalSecure(goalId, jwt);
    } catch {}
  }
  return { success: true };
}

export async function listTags(userId?: string) {
  const jwt = await getJwt();
  return listTagsSecure(userId, jwt);
}

export async function getSharedNoteData(noteId: string) {
  const jwt = await getJwt();
  const { getSharedNoteDataSecure } = await import('./secure-ops');
  return getSharedNoteDataSecure(noteId, jwt);
}

export async function getSharedGoalData(goalId: string) {
  const jwt = await getJwt();
  const { getPublicGoalDataSecure } = await import('./secure-ops');
  return getPublicGoalDataSecure(goalId, jwt);
}

export async function getPublicFormData(formId: string) {
  const { getPublicFormDataSecure } = await import('./secure-ops');
  return getPublicFormDataSecure(formId);
}

export async function submitPublicFormData(input: {
  formId: string;
  payload: string;
  submitterId?: string | null;
  status?: string;
  metadata?: string | null;
}) {
  const { submitPublicFormDataSecure } = await import('./secure-ops');
  return submitPublicFormDataSecure(input);
}

export async function listFormSubmissions(formId: string) {
  const jwt = await getJwt();
  const { listFormSubmissionsSecure } = await import('./secure-ops');
  return listFormSubmissionsSecure(formId, jwt);
}

export async function updateFormSubmission(submissionId: string, data: Record<string, any>) {
  const jwt = await getJwt();
  const { updateFormSubmissionSecure } = await import('./secure-ops');
  return updateFormSubmissionSecure(submissionId, data, jwt);
}

export async function deleteFormSubmission(submissionId: string) {
  const jwt = await getJwt();
  const { deleteFormSubmissionSecure } = await import('./secure-ops');
  return deleteFormSubmissionSecure(submissionId, jwt);
}

export async function grantPermission(input: any) {
  const jwt = await getJwt();
  return grantPermissionSecure({ ...input, jwt });
}


// --- Projects CRUD ---
export async function createProject(data: any) {
  const jwt = await getJwt();
  return createProjectSecure(data, jwt);
}

export async function updateProject(projectId: string, data: any, permissions?: string[]) {
  if (!permissions) {
    const { tryOwnerDirectUpdateProject } = await import('@/lib/data');
    const direct = await tryOwnerDirectUpdateProject(projectId, data).catch(() => null);
    if (direct) return direct;
  }
  const jwt = await getJwt();
  return updateProjectSecure(projectId, data, permissions, jwt);
}

export async function deleteProject(projectId: string, deleteMode: 'detach' | 'created_within' | 'all' = 'detach') {
  const jwt = await getJwt();
  return deleteProjectSecure(projectId, deleteMode, jwt);
}

export async function addProjectCollaborator(projectId: string, userId: string, roleLevel: string = 'viewer') {
  const jwt = await getJwt();
  return addProjectCollaboratorSecure(projectId, userId, roleLevel, jwt);
}

export async function removeProjectCollaborator(projectId: string, userId: string) {
  const jwt = await getJwt();
  return removeProjectCollaboratorSecure(projectId, userId, jwt);
}

export async function rotateWorkspaceInviteCode(projectId: string, explicitCode?: string) {
  const jwt = await getJwt();
  return rotateWorkspaceInviteCodeSecure(projectId, jwt, explicitCode);
}

export async function joinWorkspaceByInviteCode(projectId: string, inviteCode: string) {
  const jwt = await getJwt();
  return joinWorkspaceByInviteCodeSecure(projectId, inviteCode, jwt);
}

export async function approveProjectJoinRequest(
  projectId: string,
  userId: string,
  roleLevel: 'admin' | 'editor' | 'viewer' = 'viewer'
) {
  const jwt = await getJwt();
  return approveProjectJoinRequestSecure(projectId, userId, roleLevel, jwt);
}

export async function addObjectToProject(projectId: string, entityKind: string, entityId: string, role?: string, metadata?: any) {
  const jwt = await getJwt();
  return addObjectToProjectSecure(projectId, entityKind, entityId, role, metadata, jwt);
}

export async function removeObjectFromProject(objectId: string) {
  const jwt = await getJwt();
  return removeObjectFromProjectSecure(objectId, jwt);
}

// --- Forms CRUD ---
export async function createForm(data: any, opts?: { skipPending?: boolean }) {
  const formId = data?.$id || data?.id || `form_${Date.now()}`;
  const payload = { ...data, $id: formId, id: formId };
  if (!opts?.skipPending) {
    try {
      const { autonomicSyncEngine } = await import('@/lib/services/sync-engine');
      autonomicSyncEngine.markPending(`form:${formId}`, new Date().toISOString(), payload);
    } catch {}
  }
  const jwt = await getJwt();
  return createFormSecure(payload, jwt);
}

export async function listUserForms(userId: string) {
  const jwt = await getJwt();
  return listUserFormsSecure(userId, jwt);
}

export async function updateForm(formId: string, data: any, opts?: { skipPending?: boolean }) {
  const payload = { ...data, $id: formId, id: formId };
  if (!opts?.skipPending) {
    try {
      const { autonomicSyncEngine } = await import('@/lib/services/sync-engine');
      autonomicSyncEngine.markPending(`form:${formId}`, new Date().toISOString(), payload);
    } catch {}
  }
  const { tryOwnerDirectUpdateForm } = await import('@/lib/data');
  const direct = await tryOwnerDirectUpdateForm(formId, payload).catch(() => null);
  if (direct) return direct;
  const jwt = await getJwt();
  return updateFormSecure(formId, payload, jwt);
}

export async function deleteForm(formId: string) {
  await cancelPendingFlush(formId);
  const jwt = await getJwt();
  return deleteFormSecure(formId, jwt);
}

export async function addFormCollaborator(formId: string, userId: string, roleLevel: string = 'viewer') {
  const jwt = await getJwt();
  return addFormCollaboratorSecure(formId, userId, roleLevel, jwt);
}

export async function removeFormCollaborator(formId: string, userId: string) {
  const jwt = await getJwt();
  return removeFormCollaboratorSecure(formId, userId, jwt);
}

export async function batchTrashFormSubmissions(formId: string, submissionIds: string[]) {
  const jwt = await getJwt();
  const { batchTrashFormSubmissionsSecure } = await import('./secure-ops/misc');
  return batchTrashFormSubmissionsSecure(formId, submissionIds, jwt);
}

// --- Events CRUD ---
export async function createEvent(data: any, opts?: { skipPending?: boolean }) {
  const eventId = data?.$id || data?.id || `event_${Date.now()}`;
  const payload = { ...data, $id: eventId, id: eventId };
  if (!opts?.skipPending) {
    try {
      const { autonomicSyncEngine } = await import('@/lib/services/sync-engine');
      autonomicSyncEngine.markPending(`event:${eventId}`, new Date().toISOString(), payload);
    } catch {}
  }
  const jwt = await getJwt();
  return createEventSecure(payload, jwt);
}

export async function updateEvent(eventId: string, data: any, opts?: { skipPending?: boolean }) {
  const payload = { ...data, $id: eventId, id: eventId };
  if (!opts?.skipPending) {
    try {
      const { autonomicSyncEngine } = await import('@/lib/services/sync-engine');
      autonomicSyncEngine.markPending(`event:${eventId}`, new Date().toISOString(), payload);
    } catch {}
  }
  const { tryOwnerDirectUpdateEvent } = await import('@/lib/data');
  const direct = await tryOwnerDirectUpdateEvent(eventId, payload).catch(() => null);
  if (direct) return direct;
  const jwt = await getJwt();
  return updateEventSecure(eventId, payload, jwt);
}

export async function deleteEvent(eventId: string) {
  await cancelPendingFlush(eventId);
  const jwt = await getJwt();
  return deleteEventSecure(eventId, jwt);
}

export async function addEventManager(eventId: string, userId: string, roleLevel: string = 'viewer') {
  const jwt = await getJwt();
  return addEventManagerSecure(eventId, userId, roleLevel, jwt);
}

export async function removeEventManager(eventId: string, userId: string) {
  const jwt = await getJwt();
  return removeEventManagerSecure(eventId, userId, jwt);
}

// --- Operations & Engagement ---
export async function runTokenOperation(body: any) {
  // If JWT is needed inside body or operation, secure action can use getActor(jwt)
  return runTokenOperationSecure(body);
}


export async function secureUploadFile(_formData: FormData): Promise<{ $id: string }> {
  throw new Error('File storage has been removed. secureUploadFile is not supported.');
}

export async function createthreadNote(data: any) {
  return createthreadNoteSecure(data);
}

export async function createSendthreadObject(data: any) {
  const jwt = await getJwt();
  return createSendthreadObjectSecure({ ...data, jwt });
}

export async function createRow(databaseId: string, tableId: string, data: any, permissions?: string[]) {
  const jwt = await getJwt();
  return createRowSecure(databaseId, tableId, data, permissions, jwt);
}

export async function updateRow(databaseId: string, tableId: string, rowId: string, data: any, permissions?: string[]) {
  const jwt = await getJwt();
  return updateRowSecure(databaseId, tableId, rowId, data, permissions, jwt);
}

export async function deleteRow(databaseId: string, tableId: string, rowId: string) {
  const jwt = await getJwt();
  return deleteRowSecure(databaseId, tableId, rowId, jwt);
}

export async function convertResponseToGoal(submissionId: string) {
  const jwt = await getJwt();
  return convertResponseToGoalSecure(submissionId, jwt);
}

export async function createthreadNoteForResource(
  resourceId: string,
  resourceType: 'task' | 'project' | 'tag' | 'event' | 'form',
  title?: string
) {
  const jwt = await getJwt();
  return createthreadNoteForResourceSecure(resourceId, resourceType, title, jwt);
}

export async function initGoalDiscussion(taskId: string) {
  const jwt = await getJwt();
  return initGoalDiscussionSecure(taskId, jwt);
}

export async function getOrCreateThread(data: {
  parentKind: string;
  parentId: string;
  channel?: string;
  title?: string;
  isPublic?: boolean;
  legacyNoteId?: string | null;
}) {
  const jwt = await getJwt();
  return getOrCreateThreadSecure({ ...data, jwt });
}

export async function findThread(data: {
  parentKind: string;
  parentId: string;
  channel?: string;
}) {
  const jwt = await getJwt();
  return findThreadSecure({ ...data, jwt });
}

export async function listThreadMessages(
  threadId: string,
  opts?: { limit?: number; rootMessageId?: string; topLevelOnly?: boolean },
) {
  const jwt = await getJwt();
  return listThreadMessagesSecure(threadId, opts, jwt);
}

export async function postThreadMessage(data: {
  threadId: string;
  content: string;
  parentMessageId?: string | null;
}) {
  const jwt = await getJwt();
  return postThreadMessageSecure({ ...data, jwt });
}

export async function deleteThread(threadId: string) {
  const jwt = await getJwt();
  return deleteThreadSecure(threadId, jwt);
}

export async function promotethreadResourceThreadToStory(resourceId: string, resourceType: string) {
  const jwt = await getJwt();
  return promotethreadResourceThreadToStorySecure(resourceId, resourceType, jwt);
}




export async function createthreadNoteChat(title: string, participants: string[], customRowId?: string) {
  const jwt = await getJwt();
  return createthreadNoteChatSecure({ title, participants, customRowId, jwt });
}

export async function getResourceCollaborators(params: { resourceId: string; resourceType: string }) {
  const jwt = await getJwt();
  const normalizedType = (await import('@/lib/utils/resource-ids')).normalizeCollaboratorResourceType(params.resourceType);
  if (!normalizedType) {
    return { collaborators: [] };
  }
  return getResourceCollaboratorsSecure({
    resourceId: params.resourceId,
    resourceType: normalizedType,
    jwt});
}

export async function getCrossSuggestions(params: { sourceApp: string; sourceType: string; sourceId: string | null }) {
  const jwt = await getJwt();
  return getCrossSuggestionsSecure(params, jwt);
}

// --- Ruthless Sharing ---
export async function toggleResourcePublicGuest(params: {
  resourceType: PublicResourceType;
  resourceId: string;
  mode: 'publish' | 'copy_only' | 'make_private' | 'guest_off' | 'guest_on';
  projectId?: string;
}) {
  const jwt = await getJwt();
  const res = await toggleResourcePublicGuestSecure({ ...params, jwt });

  try {
    if (typeof window !== 'undefined') {
      const { getCurrentUser } = await import('@/lib/data');
      const currentUser = await getCurrentUser().catch(() => null);
      
      if (params.resourceType === 'note') {
        const { invalidateNoteRowClientCache } = await import('@/lib/data');
        invalidateNoteRowClientCache(params.resourceId);
      } else if (params.resourceType === 'credential' || params.resourceType === 'totp') {
        const { VaultService } = await import('@/lib/data/vault');
        if (currentUser?.$id) {
          (VaultService as any).clearCredentialCache(currentUser.$id);
        }
        const { invalidateCache } = await import('@/lib/ecosystem/nexus-fetcher');
        if (currentUser?.$id) {
          invalidateCache(`v_creds_total_${currentUser.$id}`);
          invalidateCache(`v_recent_creds_window_${currentUser.$id}`);
          invalidateCache(`v_totp_total_${currentUser.$id}`);
        }
      }
    }
  } catch (err) {
    console.warn('Failed to invalidate sharing toggle cache:', err);
  }

  return res;
}



export async function getGlobalProfileStatus(userId: string) {
  return getGlobalProfileStatusSecure(userId);
}

export async function attachObject(params: {
  parentId: string;
  parentKind: string;
  childId: string;
  childKind: string;
  metadata?: any;
}) {
  const jwt = await getJwt();
  return attachObjectSecure({ ...params, jwt });
}


export async function detachObjectByRelation(params: {
  parentId: string;
  childId: string;
  childKind?: string;
  isSecondary?: boolean;
  bucketId?: string;
}) {
  const jwt = await getJwt();
  return detachObjectByRelationSecure({ ...params, jwt });
}

export async function getObjectsByParent(parentId: string, parentKind: string) {
  const jwt = await getJwt();
  return getObjectsByParentSecure(parentId, parentKind, jwt);
}

export async function syncMasterpassToAccountPassword(userId: string, masterpass: string) {
  const jwt = await getJwt();
  const { syncMasterpassToAccountPasswordAction } = await import('./secure-ops');
  return syncMasterpassToAccountPasswordAction({ userId, masterpass, jwt });
}

export async function upgradeKeychainToArgon(params: {
  userId: string;
  wrappedKey: string;
  salt: string;
  params: string;
}) {
  const jwt = await getJwt();
  const { upgradeKeychainToArgonAction } = await import('./secure-ops');
  return upgradeKeychainToArgonAction({ ...params, jwt });
}


export async function createStandaloneTag(tagName: string) {
  const jwt = await getJwt();
  const { createStandaloneTagSecure } = await import('./secure-ops');
  return createStandaloneTagSecure(tagName, jwt);
}

export async function toggleTaskReminder(taskId: string, enabled: boolean) {
  const jwt = await getJwt();
  const { toggleTaskReminderSecure } = await import('./secure-ops');
  return toggleTaskReminderSecure(taskId, enabled, jwt);
}

export async function installFlow(params: {
  flowId: string;
  scope?: import('@/lib/flows/bindings').FlowScopeInput;
  grants?: Record<string, unknown> | null;
  bindObject?: boolean;
}) {
  const jwt = await getJwt();
  const { installFlowSecure } = await import('./secure-ops');
  return installFlowSecure({ ...params, jwt });
}

export async function createPat(params: {
  name: string;
  scopes: string[];
  expiresAt?: string | null;
  isWorkspace?: boolean;
  workspaceId?: string | null;
  keyCategory?: import('@/lib/services/pats').PatCategory;
  agentId?: string | null;
  aetEnvelope?: unknown;
}) {
  const jwt = await getJwt();
  const { createPatSecure } = await import('./secure-ops');
  return createPatSecure({ ...params, jwt });
}

export async function listPats(opts?: { 
  isWorkspace?: boolean; 
  workspaceId?: string;
  category?: import('@/lib/services/pats').PatCategory;
  agentId?: string;
}) {
  const jwt = await getJwt();
  const { listPatsSecure } = await import('./secure-ops');
  return listPatsSecure({ ...opts, jwt });
}

export async function revokePat(patId: string) {
  const jwt = await getJwt();
  const { revokePatSecure } = await import('./secure-ops');
  return revokePatSecure({ patId, jwt });
}

export async function purgeExpiredTrash(retentionDays: number = 90) {
  const jwt = await getJwt();
  const { purgeExpiredTrashSecure } = await import('./secure-ops');
  return purgeExpiredTrashSecure({ retentionDays, jwt });
}
