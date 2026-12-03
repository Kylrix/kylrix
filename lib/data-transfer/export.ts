import * as schema from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import {
  KYLRIX_EXPORT_FORMAT,
  KYLRIX_EXPORT_VERSION,
  bundleHasEncryptedContent,
  emptyExportCounts,
  type ExportCategory,
  type ExportRow,
  type KylrixExportBundle,
} from '@/lib/data-transfer/format';

function pick(row: Record<string, any>, fields: readonly string[]): ExportRow {
  const out: ExportRow = {};
  for (const field of fields) {
    if (row[field] !== undefined) out[field] = row[field];
  }
  return out;
}

function stripInternal(row: Record<string, any>, extra: readonly string[] = []): ExportRow {
  const omit = new Set([
    'id',
    '$id',
    '$createdAt',
    '$updatedAt',
    'userId',
    'creatorId',
    'workspaceId',
    'projectId',
    'isWorkspace',
    ...extra,
  ]);
  const out: ExportRow = {};
  for (const [key, value] of Object.entries(row)) {
    if (omit.has(key)) continue;
    out[key] = value;
  }
  return out;
}

function normalizeTags(tags: unknown): unknown {
  if (typeof tags === 'string') {
    try {
      return JSON.parse(tags);
    } catch {
      return tags ? tags.split(',').map((tag) => tag.trim()).filter(Boolean) : [];
    }
  }
  return tags ?? [];
}

const NOTE_FIELDS = [
  'title',
  'content',
  'summary',
  'category',
  'status',
  'isPinned',
  'isPublished',
  'isPublic',
  'isEncrypted',
  'isLocked',
  'isAgentic',
  'format',
  'parentNoteId',
  'createdAt',
  'updatedAt',
] as const;

const GOAL_FIELDS = [
  'title',
  'description',
  'status',
  'priority',
  'dueDate',
  'completedAt',
  'createdAt',
  'updatedAt',
] as const;

const CREDENTIAL_FIELDS = [
  'name',
  'username',
  'url',
  'password',
  'notes',
  'customFields',
  'type',
  'dek',
  'tags',
  'folderId',
  'totpId',
  'cardNumber',
  'cardholderName',
  'cardExpiry',
  'cardCVV',
  'cardPIN',
  'cardType',
  'isFavorite',
  'isPinned',
] as const;

const TOTP_FIELDS = [
  'secretKey',
  'issuer',
  'accountName',
  'algorithm',
  'digits',
  'period',
  'url',
  'dek',
  'tags',
  'folderId',
  'isPinned',
  'isFavorite',
] as const;

export async function buildUserExport(options: {
  userId: string;
  categories: ExportCategory[];
  workspaceId?: string | null;
}): Promise<KylrixExportBundle> {
  const { userId, categories } = options;
  const wanted = new Set<ExportCategory>(categories);
  const counts = emptyExportCounts();
  const data: KylrixExportBundle['data'] = {
    notes: [],
    goals: [],
    forms: [],
    events: [],
    vault: { workspaces: [], credentials: [], totpSecrets: [] },
    profile: null,
  };

  const turso = await import('@/lib/actions/turso-ops');
  const inWorkspace = (row: Record<string, any>) =>
    !options.workspaceId || row.workspaceId === options.workspaceId || row.projectId === options.workspaceId;

  if (wanted.has('notes')) {
    const res = await turso.listNotesTurso(userId, { fresh: true }).catch(() => ({ rows: [] as any[] }));
    data.notes = (res.rows || []).filter(inWorkspace).map((row: any) => {
      const picked = pick(row, NOTE_FIELDS);
      return { ...picked, tags: normalizeTags(row.tags), content: row.content || '' };
    });
    counts.notes = data.notes.length;
  }

  if (wanted.has('goals')) {
    const res = await turso.listGoalsTurso(userId).catch(() => ({ rows: [] as any[] }));
    data.goals = (res.rows || []).filter(inWorkspace).map((row: any) => {
      const picked = pick(row, GOAL_FIELDS);
      return { ...picked, tags: normalizeTags(row.tags) };
    });
    counts.goals = data.goals.length;
  }

  if (wanted.has('forms')) {
    const res = await turso.listFormsTurso(userId).catch(() => ({ rows: [] as any[] }));
    data.forms = (res.rows || [])
      .filter(inWorkspace)
      .map((row: any) => stripInternal(row, ['isTrash']));
    counts.forms = data.forms.length;
  }

  if (wanted.has('events')) {
    const res = await turso.listEventsTurso(userId).catch(() => ({ rows: [] as any[] }));
    data.events = (res.rows || [])
      .filter(inWorkspace)
      .map((row: any) => stripInternal(row, ['isTrash', 'isDeleted']));
    counts.events = data.events.length;
  }

  if (wanted.has('secrets')) {
    const res = await turso.listVaultItemsTurso(userId).catch(() => ({ rows: [] as any[] }));
    data.vault.credentials = (res.rows || [])
      .filter(inWorkspace)
      .map((row: any) => ({ ...pick(row, CREDENTIAL_FIELDS), tags: normalizeTags(row.tags) }));
    counts.secrets = data.vault.credentials.length;
  }

  if (wanted.has('codes')) {
    const res = await turso.listTotpSecretsTurso(userId).catch(() => ({ rows: [] as any[] }));
    data.vault.totpSecrets = (res.rows || [])
      .filter(inWorkspace)
      .map((row: any) => ({ ...pick(row, TOTP_FIELDS), tags: normalizeTags(row.tags) }));
    counts.codes = data.vault.totpSecrets.length;
  }

  if (wanted.has('workspaces')) {
    const res = await turso.listWorkspacesTurso(userId).catch(() => ({ rows: [] as any[] }));
    data.vault.workspaces = (res.rows || []).map((row: any) =>
      pick(row, ['name', 'description', 'isAgentic', 'createdAt']),
    );
    counts.workspaces = data.vault.workspaces.length;
  }

  if (wanted.has('profile')) {
    const rows = await db
      .select({
        name: schema.user.name,
        email: schema.user.email,
        username: schema.user.username,
        createdAt: schema.user.createdAt,
      })
      .from(schema.user)
      .where(eq(schema.user.id, userId))
      .limit(1);
    if (rows.length > 0) {
      data.profile = { ...rows[0] } as ExportRow;
      counts.profile = 1;
    }
  }

  const bundle: KylrixExportBundle = {
    format: KYLRIX_EXPORT_FORMAT,
    version: KYLRIX_EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    userId,
    plaintext: false,
    encrypted: false,
    categories: [...wanted],
    counts,
    data,
  };
  bundle.encrypted = bundleHasEncryptedContent(bundle);
  return bundle;
}
