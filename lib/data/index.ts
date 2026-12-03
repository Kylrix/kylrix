export { resolveDataBackendProvider, type DataBackendProvider } from './backend';
export { getDatabase, Registry } from './db';
export { q, type QueryExpression } from './queries';
export { systemTables, overrideSystemTables, createRegistrySystemTables } from './system-tables';
export type { SystemTablesPort } from './system-tables.port';
export {
  tagsCacheKey,
  readLocalTagRows,
  writeLocalTagRows,
  upsertLocalTag,
  findLocalTagByName,
  mergeTagIntoRows,
  normalizeTagCachePayload,
  type TagCachePayload,
} from './local/tags';

export type Notes = {
  $id: string;
  id?: string;
  title?: string | null;
  content?: string | null;
  userId?: string;
  isPublic?: boolean;
  dek?: string | null;
  createdAt?: string;
  updatedAt?: string;
  $createdAt?: string;
  $updatedAt?: string;
  [key: string]: any;
};

export type Forms = {
  $id: string;
  id?: string;
  title?: string;
  description?: string | null;
  schema?: string | null;
  settings?: string | null;
  status?: string;
  userId?: string;
  isPublic?: boolean;
  createdAt?: string;
  updatedAt?: string;
  [key: string]: any;
};

export type Calendars = any;
export type Tasks = any;
export type Events = any;
export type EventGuests = any;

export type Credentials = any;
export type CredentialsCreate = any;
export type TotpSecrets = any;
export type Folders = any;
export type Users = any;
export type Projects = any;
export type ProjectObjects = any;
export type Tags = any;
export type ActivityLog = any;

export const APPWRITE_TABLE_ID_ACTIVITYLOG = 'activity_logs';
export const APPWRITE_DATABASE_ID = 'passwordManagerDb';
export const KYLRIX_AUTH_URI = process.env.NEXT_PUBLIC_APP_URL || 'https://kylrix.space';

export const APPWRITE_CONFIG = {
  PROJECT_ID: 'kylrix',
  ENDPOINT: process.env.NEXT_PUBLIC_APP_URL || 'https://kylrix.space',
  SYSTEM: { DOMAIN: 'kylrix.space' },
  DATABASE_ID: 'passwordManagerDb',
  DATABASES: {
    NOTE: 'passwordManagerDb',
    CHAT: 'passwordManagerDb',
    VAULT: 'passwordManagerDb',
    FLOW: 'passwordManagerDb',
    PASSWORD_MANAGER: 'passwordManagerDb',
    CONNECT: 'passwordManagerDb',
    KYLRIXFLOW: 'passwordManagerDb',
  },
  TABLES: {
    NOTES: 'notes',
    TASKS: 'tasks',
    EVENTS: 'events',
    TAGS: 'tags',
    CALENDARS: 'calendars',
    CONTEXTS: 'contexts',
    KNOWLEDGE_GRAPH: 'knowledge_graph',
    PATTERNS: 'patterns',
    NOTE: { NOTES: 'notes', COMMENTS: 'comments', REACTIONS: 'reactions', COLLABORATORS: 'collaborators', NOTE_TAGS: 'note_tags', TAGS: 'tags', SUBSCRIPTIONS: 'subscriptions', COUPONS: 'coupons', THREADS: 'threads' },
    CHAT: { CONVERSATIONS: 'conversations', MESSAGES: 'messages', CALL_LINKS: 'call_links', ACCOUNT_EVENTS: 'account_events', PROFILES: 'profiles', EPOCHS: 'epochs', APP_ACTIVITY: 'app_activity_logs', MESSAGE_REACTIONS: 'message_reactions' },
    VAULT: { CREDENTIALS: 'credentials', USER: 'users', KEYCHAIN: 'keychain', TOTP_SECRETS: 'totp_secrets' },
    FLOW: { TASKS: 'tasks', FORMS: 'forms', EVENTS: 'events', GUESTS: 'guests', OBJECTS: 'objects', COLLABORATORS: 'collaborators',     AGENTS: 'agents', OAUTH_CONSENT_REQUESTS: 'oauth_consent_requests' },
    PASSWORD_MANAGER: { WALLETS: 'wallets', IDENTITIES: 'identities', KEY_MAPPING: 'key_mapping' },
    CONNECT: { TELEGRAM_CONNECTIONS: 'telegram_connections', CONVERSATIONS: 'conversations', MESSAGES: 'messages' },
  },
  BUCKETS: {
    GENERAL_STORAGE: 'chat_uploads',
    VOICE: 'voice',
    NOTES_ATTACHMENTS: 'notes_attachments',
    CHAT_UPLOADS: 'chat_uploads',
    FORM_ATTACHMENTS: 'form_attachments',
    EVENT_COVERS: 'event_covers',
    SEND_EPHEMERAL: 'send_ephemeral',
    APP_LOGOS: 'app_logos',
  },
  FUNCTIONS: {
    DATA_PORTER: 'data-porter',
  },
};

import { ulid } from '@/lib/utils/ulid';

export const ID = {
  unique: () => ulid().toLowerCase(),
  custom: (id: string) => id,
};

export const Query = {
  equal: (attribute: string, value: any): any => ({ type: 'equal', attribute, value }),
  equalOrNull: (attribute: string, value: any): any => ({ type: 'equal', attribute, value }),
  notEqual: (attribute: string, value: any): any => ({ type: 'notEqual', attribute, value }),
  greaterThan: (attribute: string, value: any): any => ({ type: 'greaterThan', attribute, value }),
  greaterThanEqual: (attribute: string, value: any): any => ({ type: 'greaterThanEqual', attribute, value }),
  lessThan: (attribute: string, value: any): any => ({ type: 'lessThan', attribute, value }),
  lessThanEqual: (attribute: string, value: any): any => ({ type: 'lessThanEqual', attribute, value }),
  search: (attribute: string, value: any): any => ({ type: 'search', attribute, value }),
  orderDesc: (attribute: string): any => ({ type: 'orderDesc', attribute }),
  orderAsc: (attribute: string): any => ({ type: 'orderAsc', attribute }),
  limit: (value: number): any => ({ type: 'limit', value }),
  offset: (value: number): any => ({ type: 'offset', value }),
  select: (value: string[]): any => ({ type: 'select', value }),
  isNull: (attribute: string): any => ({ type: 'isNull', attribute }),
  isNotNull: (attribute: string): any => ({ type: 'isNotNull', attribute }),
  or: (queries: any[]): any => ({ type: 'or', queries }),
  startsWith: (attribute: string, value: any): any => ({ type: 'startsWith', attribute, value }),
  contains: (attribute: string, value: any): any => ({ type: 'contains', attribute, value }),
  cursorAfter: (value: string): any => ({ type: 'cursorAfter', value }),
};

export const Permission = {
  read: (role: any) => `read(${role})`,
  write: (role: any) => `write(${role})`,
  update: (role: any) => `update(${role})`,
  delete: (role: any) => `delete(${role})`,
};

export const Role = {
  any: () => 'any',
  user: (id?: string) => (id ? `user:${id}` : 'user'),
  users: () => 'users',
  guests: () => 'guests',
  team: (id: string, role?: string) => (role ? `team:${id}/${role}` : `team:${id}`),
};

export const Models = {
  Document: class {},
  Row: class {},
};

export namespace Models {
  export type Document = any;
  export type Row = any;
  export type DefaultRow = any;
  export type RowList<T = any> = { total: number; rows: T[] };
  export type Log = any;
  export type Session = any;
}

export type FormSubmissions = any;

export const OAuthProvider = {
  Google: 'google',
  Github: 'github',
  Discord: 'discord',
};

export const ExecutionMethod = {
  GET: 'GET',
  POST: 'POST',
  PUT: 'PUT',
  DELETE: 'DELETE',
};

export class Functions {
  constructor(_client?: any) {}
  async createExecution(..._args: any[]): Promise<any> {
    return { status: 'completed', responseBody: JSON.stringify({ success: true }) };
  }
}

export class Databases {
  constructor(_client?: any) {}
  async listRows(..._args: any[]): Promise<any> { return { rows: [], total: 0 }; }
  async getRow(..._args: any[]): Promise<any> { return null; }
  async createRow(..._args: any[]): Promise<any> { return {}; }
  async updateRow(..._args: any[]): Promise<any> { return {}; }
  async deleteRow(..._args: any[]): Promise<any> { return {}; }
}

export class Client {
  setEndpoint(_endpoint: string): this { return this; }
  setProject(_project: string): this { return this; }
}

export class TablesDB extends Databases {}

export class Storage {
  constructor(_client?: any) {}
  getFilePreview(..._args: any[]): string { return ''; }
  getFileView(..._args: any[]): string { return ''; }
  getFileDownload(..._args: any[]): string { return ''; }
  async getFile(..._args: any[]): Promise<any> { return {}; }
  async updateFile(..._args: any[]): Promise<any> { return {}; }
  async createFile(..._args: any[]): Promise<any> { return {}; }
  async deleteFile(..._args: any[]): Promise<any> { return {}; }
}

export const client = {};

type RowOpArgs = {
  databaseId?: string;
  tableId?: string;
  rowId?: string | null;
  data?: any;
  permissions?: string[];
};

function normalizeRowArgs(...params: any[]): {
  databaseId: string; tableId: string; rowId?: string | null; data?: any; permissions?: string[];
} {
  const [first, second, third, fourth, fifth] = params;
  if (first && typeof first === 'object') {
    const a = first as RowOpArgs;
    return {
      databaseId: String(a.databaseId || ''),
      tableId: String(a.tableId || ''),
      rowId: a.rowId ?? null,
      data: a.data,
      permissions: a.permissions,
    };
  }
  return {
    databaseId: String(first || ''),
    tableId: String(second || ''),
    rowId: typeof third === 'string' ? third : null,
    data: typeof third === 'string' ? fourth : third,
    permissions: typeof third === 'string' ? fifth : fourth,
  };
}

export const tablesDB = {
  async getRow<T = any>(...args: any[]): Promise<T | null> {
    const { databaseId, tableId, rowId } = normalizeRowArgs(...args);
    if (!databaseId || !tableId || !rowId) return null;
    if (typeof window === 'undefined') {
      const { systemTables } = await import('./system-tables');
      return systemTables().getRow({ databaseId, tableId, rowId }) as Promise<T | null>;
    }
    const { getRowSecure } = await import('@/lib/actions/secure-ops');
    return getRowSecure(databaseId, tableId, rowId) as Promise<T | null>;
  },
  async listRows<T = any>(...args: any[]): Promise<{ rows: T[]; total: number }> {
    const first = args[0];
    const databaseId = String(first && typeof first === 'object' ? first.databaseId || '' : first || '');
    const tableId = String(first && typeof first === 'object' ? first.tableId || '' : args[1] || '');
    const queries = (first && typeof first === 'object' ? first.queries : args[2]) || [];
    if (!databaseId || !tableId) return { rows: [], total: 0 };
    if (typeof window === 'undefined') {
      const { systemTables } = await import('./system-tables');
      return systemTables().listRows({ databaseId, tableId, queries }) as Promise<{ rows: T[]; total: number }>;
    }
    const { listRowsSecure } = await import('@/lib/actions/secure-ops');
    const res = await listRowsSecure(databaseId, tableId, queries);
    return { rows: (res.rows || []) as T[], total: res.total ?? res.rows?.length ?? 0 };
  },
  async createRow<T = any>(...args: any[]): Promise<T> {
    const { databaseId, tableId, rowId, data, permissions } = normalizeRowArgs(...args);
    if (typeof window === 'undefined') {
      const { systemTables } = await import('./system-tables');
      return systemTables().createRow({ databaseId, tableId, rowId: String(rowId || ''), data, permissions }) as Promise<T>;
    }
    const { createRowSecure } = await import('@/lib/actions/secure-ops');
    return createRowSecure(databaseId, tableId, data, permissions, undefined) as Promise<T>;
  },
  async updateRow<T = any>(...args: any[]): Promise<T> {
    const { databaseId, tableId, rowId, data, permissions } = normalizeRowArgs(...args);
    if (typeof window === 'undefined') {
      const { systemTables } = await import('./system-tables');
      return systemTables().updateRow({ databaseId, tableId, rowId: String(rowId || ''), data, permissions }) as Promise<T>;
    }
    const { updateRowSecure } = await import('@/lib/actions/secure-ops');
    return updateRowSecure(databaseId, tableId, String(rowId || ''), data, permissions, undefined) as Promise<T>;
  },
  async deleteRow(...args: any[]): Promise<any> {
    const { databaseId, tableId, rowId } = normalizeRowArgs(...args);
    if (typeof window === 'undefined') {
      const { systemTables } = await import('./system-tables');
      return systemTables().deleteRow({ databaseId, tableId, rowId: String(rowId || '') });
    }
    const { deleteRowSecure } = await import('@/lib/actions/secure-ops');
    return deleteRowSecure(databaseId, tableId, String(rowId || ''));
  },
};

export const databases = tablesDB;

export const account = {
  async get(): Promise<any> {
    if (typeof window === 'undefined') return null;
    const cached = getCurrentUserSnapshot();
    if (cached && Date.now() - userSnapshotFetchedAt < USER_SNAPSHOT_TTL_MS) return cached;
    try {
      const res = await fetch('/api/auth/get-session', { credentials: 'include', cache: 'no-store' });
      if (!res.ok) return cached;
      const data = await res.json();
      const u = data?.user || data?.session?.user;
      if (!u?.id) return cached;
      const snapshot = {
        $id: u.id,
        id: u.id,
        name: u.name || null,
        email: u.email || null,
        prefs: {},
      };
      setCurrentUserSnapshot(snapshot);
      return snapshot;
    } catch {
      return cached;
    }
  },
  async createSession(..._args: any[]): Promise<any> { return {}; },
  async createEmailPasswordSession(..._args: any[]): Promise<any> { return {}; },
  async deleteSession(..._args: any[]): Promise<any> { return {}; },
  async getPrefs(): Promise<any> {
    const userId = await resolveCurrentUserId();
    if (!userId) return {};
    return readUserPreferences(userId);
  },
  async updatePrefs(prefs: any): Promise<any> {
    const userId = await resolveCurrentUserId();
    if (!userId || !prefs) return {};
    return writeUserPreferences(userId, prefs);
  },
  async updateName(_name: string): Promise<any> { return { success: true }; },
  async hasMasterpass(): Promise<boolean> { return false; },
  async searchGlobalProfiles(..._args: any[]): Promise<any[]> { return []; },
  async getGlobalProfileStatus(..._args: any[]): Promise<any> { return { status: 'offline' }; },
  async listLogs(): Promise<any> { return { logs: [] }; },
  async createOAuth2Session(provider: string, success?: string, _failure?: string) {
    if (typeof window !== 'undefined') {
      const callbackURL = success || `${window.location.origin}/app?auth=success`;
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(
        `/api/auth/oauth/${encodeURIComponent(provider)}?callbackURL=${encodeURIComponent(callbackURL)}`,
      );
    }
    return { success: true };
  },
  async createJWT(): Promise<any> { return { jwt: '' }; },
  async listSessions(): Promise<any[]> { return []; },
  async deleteSessions(): Promise<any> { return { success: true }; },
};

export const storage = {
  getFilePreview(..._args: any[]): string { return ''; },
  getFileView(..._args: any[]): string { return ''; },
  getFileDownload(..._args: any[]): string { return ''; },
  async getFile(..._args: any[]): Promise<any> { return {}; },
  async updateFile(..._args: any[]): Promise<any> { return {}; },
  async createFile(..._args: any[]): Promise<any> { return {}; },
  async deleteFile(..._args: any[]): Promise<any> { return {}; },
};

async function readUserPreferences(userId: string): Promise<Record<string, any>> {
  if (!userId) return {};
  try {
    const { getUserSettingsTurso } = await import('@/lib/actions/turso-ops');
    const res = await getUserSettingsTurso(userId);
    if (res?.success && res.settings?.preferences) {
      const parsed = JSON.parse(res.settings.preferences);
      return parsed && typeof parsed === 'object' ? parsed : {};
    }
  } catch {}
  return {};
}

async function writeUserPreferences(userId: string, patch: Record<string, any>): Promise<Record<string, any>> {
  if (!userId || !patch) return {};
  const { getUserSettingsTurso, upsertUserSettingsTurso } = await import('@/lib/actions/turso-ops');
  const existing = await getUserSettingsTurso(userId).catch(() => null);
  const current = await readUserPreferences(userId);
  const merged = { ...current, ...patch };
  await upsertUserSettingsTurso({
    id: existing?.settings?.id || `settings-${userId}`,
    userId,
    preferences: JSON.stringify(merged),
    securityFlags: existing?.settings?.securityFlags || '{}',
    createdAt: existing?.settings?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  return merged;
}

async function resolveCurrentUserId(): Promise<string | null> {
  if (typeof window !== 'undefined') {
    const snapshot = getCurrentUserSnapshot();
    if (snapshot?.$id) return snapshot.$id;
    try {
      const { authClient } = await import('@/lib/auth/better-auth-client');
      const session = await authClient.getSession();
      return session?.data?.user?.id || null;
    } catch {
      return null;
    }
  }
  try {
    const { auth } = await import('@/lib/auth/better-auth');
    const { headers } = await import('next/headers');
    const session = await auth.api.getSession({ headers: await headers() });
    return session?.user?.id || getCurrentUserSnapshot()?.$id || null;
  } catch {
    return getCurrentUserSnapshot()?.$id || null;
  }
}

export const users = {
  async get(id: string): Promise<any> {
    if (!id) return null;
    try {
      const { db } = await import('@/lib/db');
      const schema = await import('@/lib/db/schema');
      const { eq } = await import('drizzle-orm');
      const rows = await db.select().from(schema.user).where(eq(schema.user.id, id)).limit(1);
      if (rows.length === 0) return null;
      const u = rows[0] as any;
      return { $id: u.id, id: u.id, name: u.name, email: u.email, prefs: {} };
    } catch {
      return null;
    }
  },
  async getPrefs(id?: string): Promise<any> {
    const userId = id || (await resolveCurrentUserId());
    if (!userId) return {};
    return readUserPreferences(userId);
  },
  async list(_queries?: any[]): Promise<{ total: number; users: any[] }> {
    return { total: 0, users: [] };
  },
  async create(_id: string, _email: string, _phone?: string, _password?: string, _name?: string): Promise<any> { return { $id: _id }; },
  async updatePrefs(id: string, prefs: any): Promise<any> {
    const userId = id || (await resolveCurrentUserId());
    if (!userId || !prefs) return {};
    return writeUserPreferences(userId, prefs);
  },
};

export const teams = {
  async get(_id: string): Promise<any> { return null; },
  async list(_queries?: any[]): Promise<{ total: number; teams: any[] }> { return { total: 0, teams: [] }; },
  async create(_id: string, _name: string, _roles?: any[]): Promise<any> { return { $id: _id }; },
  async delete(_id: string): Promise<any> { return { success: true }; },
  async createMembership(..._args: any[]): Promise<any> { return {}; },
  async deleteMembership(..._args: any[]): Promise<any> { return {}; },
  async listMemberships(..._args: any[]): Promise<any> { return { total: 0, memberships: [] }; },
};

export const functions = {
  async createExecution(..._args: any[]): Promise<any> {
    return { status: 'completed', responseBody: JSON.stringify({ success: true }) };
  },
};

export const messaging = {
  async createSms(..._args: any[]): Promise<any> { return {}; },
  async createEmail(..._args: any[]): Promise<any> { return {}; },
};

export const AppwriteService = {
  account,
  databases,
  client,
  storage,
  teams,
  messaging,
  functions,
  async searchGlobalProfiles(...args: any[]): Promise<any[]> { return account.searchGlobalProfiles(...args); },
  async getGlobalProfileStatus(...args: any[]): Promise<any> { return account.getGlobalProfileStatus(...args); },
  async getUserDoc(_userId: string): Promise<any> { return null; },
  async setMasterpassFlag(_userId: string, _email?: string): Promise<any> { return { success: true }; },
  async listKeychainEntries(userId: string): Promise<any[]> { return KeychainService.listKeychainEntries(userId); },
  async deleteKeychainEntry(id: string): Promise<any> { return KeychainService.deleteKeychainEntry(id); },
  async createKeychainEntry(data: any): Promise<any> {
    const { upsertKeychainTurso } = await import('@/lib/actions/turso-ops');
    const now = new Date().toISOString();
    const result = await upsertKeychainTurso({
      id: data.id || data.$id || `keychain_${Date.now()}`,
      userId: data.userId,
      account: data.account || 'masterpass',
      type: data.type || 'password',
      encryptedPayload: data.encryptedPayload || data.wrappedKey || '',
      nonce: data.nonce || data.salt || null,
      metadata: JSON.stringify({
        credentialId: data.credentialId || null,
        params: data.params || null,
        isArgon: data.isArgon ?? null,
        isPending: data.isPending ?? false,
      }),
      createdAt: data.createdAt || now,
      updatedAt: now,
    });
    return result.success ? { ...data, $id: data.id || data.$id } : null;
  },
  async createSecurityLog(_data: any): Promise<any> { return { success: true }; },
  async hasMasterpass(userId?: string): Promise<boolean> { return KeychainService.hasMasterpass(userId); },
  async createSendthreadObject(data: any): Promise<any> {
    const { createSendthreadObject } = await import('@/lib/actions/client-ops');
    return createSendthreadObject(data);
  },
};

import { partyRealtime } from '@/lib/realtime/partykit';

export const realtime = {
  subscribe(channels: any, callback: any) {
    return partyRealtime.subscribe(channels, callback);
  },
};

export function createSystemClient() {
  return { tablesDB, account, storage, client, users, teams, messaging, functions, databases: tablesDB };
}

export function createServerClient(_jwt?: string) {
  return { tablesDB, account, storage, client, users, teams, messaging, functions, databases: tablesDB };
}

export function createAdminClient() {
  return { tablesDB, account, storage, client, users, teams, messaging, functions, databases: tablesDB };
}

export async function tryOwnerDirectUpdateNote(id: string, data: any): Promise<any> {
  return updateNote(id, data);
}

export async function tryOwnerDirectUpdateGoal(id: string, data: any): Promise<any> {
  const { systemTables } = await import('./system-tables');
  return systemTables().updateRow({
    databaseId: APPWRITE_CONFIG.DATABASES.FLOW,
    tableId: APPWRITE_CONFIG.TABLES.FLOW.TASKS,
    rowId: id,
    data,
  });
}

export async function tryOwnerDirectUpdateProject(id: string, data: any): Promise<any> {
  const { systemTables } = await import('./system-tables');
  return systemTables().updateRow({
    databaseId: APPWRITE_CONFIG.DATABASES.FLOW,
    tableId: APPWRITE_CONFIG.TABLES.FLOW.OBJECTS,
    rowId: id,
    data,
  });
}

export async function tryOwnerDirectUpdateForm(id: string, data: any): Promise<any> {
  const { systemTables } = await import('./system-tables');
  return systemTables().updateRow({
    databaseId: APPWRITE_CONFIG.DATABASES.FLOW,
    tableId: APPWRITE_CONFIG.TABLES.FLOW.FORMS,
    rowId: id,
    data,
  });
}

export async function tryOwnerDirectUpdateEvent(id: string, data: any): Promise<any> {
  const { systemTables } = await import('./system-tables');
  return systemTables().updateRow({
    databaseId: APPWRITE_CONFIG.DATABASES.FLOW,
    tableId: APPWRITE_CONFIG.TABLES.FLOW.EVENTS,
    rowId: id,
    data,
  });
}

export async function getSettings(id?: string): Promise<any> {
  if (!id) return null;
  try {
    const { getUserSettingsTurso } = await import('@/lib/actions/turso-ops');
    const res = await getUserSettingsTurso(id);
    if (res?.success && res.settings) {
      let prefs: Record<string, any> = {};
      try {
        prefs = res.settings.preferences ? JSON.parse(res.settings.preferences) : {};
      } catch {}
      const webSettings = prefs?.webSettings;
      if (!webSettings) return null;
      return {
        id: res.settings.id,
        userId: res.settings.userId,
        settings: JSON.stringify(webSettings),
        createdAt: res.settings.createdAt,
        updatedAt: res.settings.updatedAt,
      };
    }
  } catch {}
  return null;
}

export async function updateSettings(id: string, data: any): Promise<any> {
  if (!id || !data) return { success: false };
  try {
    const { getUserSettingsTurso, upsertUserSettingsTurso } = await import('@/lib/actions/turso-ops');
    const existing = await getUserSettingsTurso(id).catch(() => null);
    let prefs: Record<string, any> = {};
    let securityFlags = '{}';
    let createdAt = new Date().toISOString();
    if (existing?.success && existing.settings) {
      try {
        prefs = existing.settings.preferences ? JSON.parse(existing.settings.preferences) : {};
      } catch {}
      securityFlags = existing.settings.securityFlags || '{}';
      createdAt = existing.settings.createdAt || createdAt;
    }
    if (data.settings !== undefined) {
      let webSettings: any = data.settings;
      if (typeof webSettings === 'string') {
        try { webSettings = JSON.parse(webSettings); } catch {}
      }
      prefs.webSettings = webSettings;
    }
    await upsertUserSettingsTurso({
      id: existing?.settings?.id || `settings-${id}`,
      userId: id,
      preferences: JSON.stringify(prefs),
      securityFlags,
      createdAt,
      updatedAt: new Date().toISOString(),
    });
    return { success: true };
  } catch {
    return { success: false };
  }
}

export async function createSettings(data: any): Promise<any> {
  const userId = data?.userId || data?.$id || data?.id;
  if (!userId) return { success: false };
  return updateSettings(userId, { settings: data?.settings ?? {} });
}

export async function updateRow(..._args: any[]): Promise<any> {
  return { success: true };
}

export async function listActivityLogs(): Promise<any[]> {
  try {
    const { listAccountLogsSecure } = await import('@/lib/actions/auth-actions');
    const res = await listAccountLogsSecure();
    return res.logs || [];
  } catch {
    return [];
  }
}

export async function createTag(arg1: any, arg2?: any): Promise<any> {
  const name = typeof arg1 === 'string' ? arg1 : arg1?.name || 'Tag';
  const color = typeof arg1 === 'string' ? arg2 : arg1?.color;
  const userId = typeof arg1 === 'object' ? arg1?.userId || 'system' : 'system';
  const { upsertLocalTag } = await import('./local/tags');
  return upsertLocalTag(userId, { id: `tag_${ulid()}`, name, color: color || '#6366f1' });
}

export async function updateTag(tagId: string, data: any): Promise<any> {
  const { upsertLocalTag } = await import('./local/tags');
  return upsertLocalTag('system', { id: tagId, ...data });
}

export async function deleteTag(id: string): Promise<any> {
  if (typeof window !== 'undefined') {
    const { deleteRowSecure } = await import('@/lib/actions/secure-ops');
    return deleteRowSecure(APPWRITE_CONFIG.DATABASES.NOTE, APPWRITE_CONFIG.TABLES.NOTE.TAGS, id);
  }
  const { systemTables } = await import('./system-tables');
  const db = systemTables();
  return (db.deleteRow as any)({
    databaseId: APPWRITE_CONFIG.DATABASES.NOTE,
    tableId: APPWRITE_CONFIG.TABLES.NOTE.TAGS,
    rowId: id,
  });
}

export async function getAllTags(): Promise<any[]> {
  if (typeof window !== 'undefined') {
    try {
      const { listTagsSecure } = await import('@/lib/actions/secure-ops');
      const res = await listTagsSecure();
      return res?.rows || [];
    } catch {
      return [];
    }
  }
  try {
    const { systemTables } = await import('./system-tables');
    const db = systemTables();
    const res = await (db.listRows as any)({
      databaseId: APPWRITE_CONFIG.DATABASES.NOTE,
      tableId: APPWRITE_CONFIG.TABLES.NOTE.TAGS,
    });
    return res.rows;
  } catch {
    return [];
  }
}

export async function listTagsByUser(): Promise<any[]> {
  return getAllTags();
}

export async function listTags(): Promise<any[]> {
  return getAllTags();
}

export async function createTotpSecret(data: any, opts?: { skipPending?: boolean }): Promise<any> {
  const id = data?.id || data?.$id || `totp_${ulid()}`;
  const payload = { ...data, id, $id: id };
  if (!opts?.skipPending) {
    try {
      const { autonomicSyncEngine } = await import('@/lib/services/sync-engine');
      autonomicSyncEngine.markPending(`totp:${id}`, new Date().toISOString(), payload);
    } catch {}
  }
  const { createVaultTotp } = await import('@/lib/actions/client-ops');
  return createVaultTotp(payload);
}

export async function updateTotpSecret(id: string, data: any, opts?: { skipPending?: boolean }): Promise<any> {
  const payload = { ...data, id, $id: id };
  if (!opts?.skipPending) {
    try {
      const { autonomicSyncEngine } = await import('@/lib/services/sync-engine');
      autonomicSyncEngine.markPending(`totp:${id}`, new Date().toISOString(), payload);
    } catch {}
  }
  const { updateVaultTotp } = await import('@/lib/actions/client-ops');
  return updateVaultTotp(id, payload);
}

export async function deleteTotpSecret(id: string): Promise<any> {
  const { deleteVaultTotp } = await import('@/lib/actions/client-ops');
  return deleteVaultTotp(id);
}

export async function listTotpSecrets(userId?: string): Promise<any> {
  if (!userId) return [];
  const { listVaultTotps } = await import('@/lib/actions/client-ops');
  const res = await listVaultTotps(userId);
  return res?.rows || [];
}

export async function createCredential(data: any, opts?: { skipPending?: boolean }): Promise<any> {
  const id = data?.id || data?.$id || `cred_${ulid()}`;
  const payload = { ...data, id, $id: id };
  if (!opts?.skipPending) {
    try {
      const { autonomicSyncEngine } = await import('@/lib/services/sync-engine');
      autonomicSyncEngine.markPending(`cred:${id}`, new Date().toISOString(), payload);
    } catch {}
  }
  const { createVaultCredential } = await import('@/lib/actions/client-ops');
  const created = await createVaultCredential(payload);
  try {
    const { LocalEngine } = await import('@/lib/services/LocalEngine');
    const shaped = { ...(created as any), $id: id, id };
    const userId = shaped.userId || payload.userId;
    if (userId) {
      const workspaceId = shaped.workspaceId || shaped.projectId || payload.workspaceId || payload.projectId;
      for (const key of [
        `vault_credentials_${userId}`,
        `vault_credentials_${userId}_personal`,
        ...(workspaceId ? [`vault_credentials_${userId}_${workspaceId}`] : []),
        `f_vault_creds_${userId}`,
      ]) {
        const cached = await LocalEngine.cacheGet<any[]>(key).catch(() => null);
        const rows = Array.isArray(cached) ? cached : [];
        const next = [shaped, ...rows.filter((row) => (row?.$id || row?.id) !== id)];
        await LocalEngine.cacheSet(key, next);
      }
      await LocalEngine.cacheSet('f_vault_creds', [shaped, ...((await LocalEngine.cacheGet<any[]>('f_vault_creds').catch(() => null)) || []).filter((row) => (row?.$id || row?.id) !== id)]);
    }
  } catch {}
  return created;
}

export async function updateCredential(id: string, data: any, opts?: { skipPending?: boolean }): Promise<any> {
  const payload = { ...data, id, $id: id };
  if (!opts?.skipPending) {
    try {
      const { autonomicSyncEngine } = await import('@/lib/services/sync-engine');
      autonomicSyncEngine.markPending(`cred:${id}`, new Date().toISOString(), payload);
    } catch {}
  }
  const { updateVaultCredential } = await import('@/lib/actions/client-ops');
  return updateVaultCredential(id, payload);
}

export async function deleteCredential(id: string): Promise<any> {
  const { deleteVaultCredential } = await import('@/lib/actions/client-ops');
  return deleteVaultCredential(id);
}

export async function setCredentialPinned(id: string, isPinned: boolean): Promise<any> {
  return updateCredential(id, { isPinned });
}

export async function setTotpPinned(id: string, isPinned: boolean): Promise<any> {
  return updateTotpSecret(id, { isPinned });
}

export async function validatePublicNoteAccess(noteId: string): Promise<any> {
  const { systemTables } = await import('./system-tables');
  return systemTables().getRow({
    databaseId: APPWRITE_CONFIG.DATABASES.NOTE,
    tableId: APPWRITE_CONFIG.TABLES.NOTE.NOTES,
    rowId: noteId,
  }).catch(() => null);
}

export async function createComment(noteId: string, content: string): Promise<any> {
  const id = `comment_${ulid()}`;
  if (typeof window !== 'undefined') {
    const { createRowSecure } = await import('@/lib/actions/secure-ops');
    return createRowSecure(APPWRITE_CONFIG.DATABASES.NOTE, APPWRITE_CONFIG.TABLES.NOTE.COMMENTS, {
      id,
      noteId,
      content,
      createdAt: new Date().toISOString(),
    });
  }
  const { systemTables } = await import('./system-tables');
  return systemTables().createRow({
    databaseId: APPWRITE_CONFIG.DATABASES.NOTE,
    tableId: APPWRITE_CONFIG.TABLES.NOTE.COMMENTS,
    rowId: id,
    data: {
      id,
      noteId,
      content,
      createdAt: new Date().toISOString(),
    },
  });
}

export async function getNote(noteId: string): Promise<any> {
  if (typeof window !== 'undefined') {
    const { getRowSecure } = await import('@/lib/actions/secure-ops');
    return getRowSecure(APPWRITE_CONFIG.DATABASES.NOTE, APPWRITE_CONFIG.TABLES.NOTE.NOTES, noteId);
  }
  const { systemTables } = await import('./system-tables');
  return systemTables().getRow({
    databaseId: APPWRITE_CONFIG.DATABASES.NOTE,
    tableId: APPWRITE_CONFIG.TABLES.NOTE.NOTES,
    rowId: noteId,
  });
}

export async function listNotes(): Promise<any[]> {
  if (typeof window !== 'undefined') {
    const { authClient } = await import('@/lib/auth/better-auth-client');
    const session = await authClient.getSession().catch(() => null);
    const userId = session?.data?.user?.id || getCurrentUserSnapshot()?.$id;
    if (!userId) return [];
    const { listNotesTurso } = await import('@/lib/actions/turso-ops');
    const res = await listNotesTurso(userId);
    return (res?.rows || []).map((r: any) => ({ ...r, $id: r.$id || r.id }));
  }
  const { systemTables } = await import('./system-tables');
  const res = await systemTables().listRows({
    databaseId: APPWRITE_CONFIG.DATABASES.NOTE,
    tableId: APPWRITE_CONFIG.TABLES.NOTE.NOTES,
  });
  return res.rows;
}

export async function listNotesByUser(_userId?: string): Promise<any> {
  return listNotes();
}

export async function listNotesPaginated(_options?: any): Promise<{ rows: any[]; total: number; hasMore?: boolean; nextCursor?: string | null }> {
  try {
    const { authClient } = await import('@/lib/auth/better-auth-client');
    const session = await authClient.getSession();
    const userId = session?.data?.user?.id;
    if (!userId) return { rows: [], total: 0, hasMore: false, nextCursor: null };
    const { listNotesTurso } = await import('@/lib/actions/turso-ops');
    const res = await listNotesTurso(userId);
    const rows = (res.rows || []).map((r: any) => ({
      ...r,
      $id: r.$id || r.id,
      $createdAt: r.$createdAt || r.createdAt,
      $updatedAt: r.$updatedAt || r.updatedAt,
    }));
    return { rows, total: rows.length, hasMore: false, nextCursor: null };
  } catch (err) {
    console.warn('[data] Turso note list failed:', err);
    return { rows: [], total: 0, hasMore: false, nextCursor: null };
  }
}

export async function updateNote(id: string, data: any): Promise<any> {
  if (typeof window !== 'undefined') {
    const { updateNote: updateNoteAction } = await import('@/lib/actions/client-ops');
    return updateNoteAction(id, data);
  }
  const { systemTables } = await import('./system-tables');
  return systemTables().updateRow({
    databaseId: APPWRITE_CONFIG.DATABASES.NOTE,
    tableId: APPWRITE_CONFIG.TABLES.NOTE.NOTES,
    rowId: id,
    data,
  });
}

export function pickNoteAutosavePayload(data: any): any {
  return data;
}

export function isExcludedNote(_note: any): boolean {
  return false;
}

export function createDirectUpdateEvent(_data: any) {}
export function invalidateNoteRowClientCache(_id?: string) {}
export function ideaListExclusionQueries(): any[] { return []; }

export async function getNotesByTag(tagId: string): Promise<any[]> {
  const rows = await listNotes();
  return rows.filter((n: any) => Array.isArray(n.tags) && n.tags.includes(tagId));
}

export function getNotePublicState(note: any): boolean {
  return Boolean(note?.isPublic || note?.published || note?.isPublished);
}

export function isNoteEditableByAnyone(_note: any): boolean {
  return false;
}

export async function toggleNoteVisibility(id: string, isPublic = true): Promise<any> {
  return updateNote(id, { isPublic });
}

export async function lockNote(id: string): Promise<any> {
  return updateNote(id, { isLocked: true });
}

export async function unlockNote(id: string): Promise<any> {
  return updateNote(id, { isLocked: false });
}

export async function decryptPublicEncryptedNote(note: any): Promise<any> {
  return note;
}

export async function decryptGoalForView(goal: any): Promise<any> {
  return goal;
}

export async function getNoteShareUrlWithDek(noteId: string, dek?: string | null): Promise<string> {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://kylrix.space';
  return dek ? `${baseUrl}/idea/${noteId}#dek=${dek}` : `${baseUrl}/idea/${noteId}`;
}

export async function rotatePublicNoteLink(id: string): Promise<any> {
  return { id };
}

export function getShareableUrl(id: string, _dek?: string | null): string {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://kylrix.space';
  return `${baseUrl}/idea/${id}`;
}

export async function getCurrentPublicNoteShareUrl(id: string): Promise<string> {
  return getShareableUrl(id);
}

export async function listFlowTasks(_queries?: any[]): Promise<{ rows: any[]; total: number }> {
  if (typeof window !== 'undefined') {
    const userId = await resolveCurrentUserId();
    if (!userId) return { rows: [], total: 0 };
    const { listGoalsTurso } = await import('@/lib/actions/turso-ops');
    const res = await listGoalsTurso(userId);
    return { rows: res?.rows || [], total: res?.rows?.length || 0 };
  }
  const { systemTables } = await import('./system-tables');
  const res = await systemTables().listRows({
    databaseId: APPWRITE_CONFIG.DATABASES.FLOW,
    tableId: APPWRITE_CONFIG.TABLES.FLOW.TASKS,
  });
  return { rows: res.rows, total: res.total };
}

export async function listFlowEvents(_queries?: any[]): Promise<{ rows: any[]; total: number }> {
  const { systemTables } = await import('./system-tables');
  const res = await systemTables().listRows({
    databaseId: APPWRITE_CONFIG.DATABASES.FLOW,
    tableId: APPWRITE_CONFIG.TABLES.FLOW.EVENTS,
  });
  return { rows: res.rows, total: res.total };
}

export async function listKeepCredentials(_queries?: any[]): Promise<{ rows: any[]; total: number }> {
  if (typeof window !== 'undefined') {
    const userId = await resolveCurrentUserId();
    if (!userId) return { rows: [], total: 0 };
    const { listVaultCredentials } = await import('@/lib/actions/client-ops');
    const rows = await listVaultCredentials(userId);
    return { rows: rows || [], total: rows?.length || 0 };
  }
  const { systemTables } = await import('./system-tables');
  const res = await systemTables().listRows({
    databaseId: APPWRITE_CONFIG.DATABASES.VAULT,
    tableId: APPWRITE_CONFIG.TABLES.VAULT.CREDENTIALS,
  });
  return { rows: res.rows, total: res.total };
}

export async function getGoalShareUrlWithDek(id: string, dek?: string | null): Promise<string> {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://kylrix.space';
  return dek ? `${baseUrl}/goal/${id}#dek=${dek}` : `${baseUrl}/goal/${id}`;
}

export function isGoalLocked(goal: any): boolean {
  return Boolean(goal?.isLocked);
}

export async function lockGoal(id: string): Promise<any> {
  if (typeof window !== 'undefined') {
    const { updateGoal } = await import('@/lib/actions/client-ops');
    return updateGoal(id, { isLocked: true });
  }
  const { systemTables } = await import('./system-tables');
  return systemTables().updateRow({
    databaseId: APPWRITE_CONFIG.DATABASES.FLOW,
    tableId: APPWRITE_CONFIG.TABLES.FLOW.TASKS,
    rowId: id,
    data: { isLocked: true },
  });
}

export async function unlockGoal(id: string): Promise<any> {
  if (typeof window !== 'undefined') {
    const { updateGoal } = await import('@/lib/actions/client-ops');
    return updateGoal(id, { isLocked: false });
  }
  const { systemTables } = await import('./system-tables');
  return systemTables().updateRow({
    databaseId: APPWRITE_CONFIG.DATABASES.FLOW,
    tableId: APPWRITE_CONFIG.TABLES.FLOW.TASKS,
    rowId: id,
    data: { isLocked: false },
  });
}

export function hasAuthSessionHint(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(localStorage.getItem('kylrix_auth_hint') || document.cookie.includes('better-auth'));
}

export function getCurrentUserSnapshot(): any {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem('kylrix_user_snapshot');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

let userSnapshotFetchedAt = 0;
const USER_SNAPSHOT_TTL_MS = 60_000;

export function setCurrentUserSnapshot(user: any): void {
  if (typeof window === 'undefined' || !user) return;
  const snapshot = {
    ...user,
    $id: user.$id || user.id,
    id: user.$id || user.id,
  };
  try {
    localStorage.setItem('kylrix_user_snapshot', JSON.stringify(snapshot));
    localStorage.setItem('kylrix_auth_hint', '1');
    userSnapshotFetchedAt = Date.now();
  } catch {}
}

export function invalidateCurrentUserCache(): void {
  userSnapshotFetchedAt = 0;
  if (typeof window !== 'undefined') {
    localStorage.removeItem('kylrix_user_snapshot');
  }
}

export function onCurrentUserChanged(_callback: any): () => void {
  return () => {};
}

export async function getCurrentUser(): Promise<any> {
  return getCurrentUserSnapshot();
}

export async function createTaskFromNote(note: any): Promise<any> {
  return { success: true, note };
}

export function cleanRowData(data: any): any {
  return data;
}

export function filterNoteData(data: any): any {
  return data;
}

export function getProfilePicturePreview(_id?: string, _width?: number, _height?: number): string {
  return '';
}

export function setKylrixPulse(_pulse: any, _avatarBase64?: any): void {}

export function getKylrixPulse(): any {
  return null;
}

export function getKindAliases(kind: string): string[] {
  const k = (kind || '').toLowerCase().trim();
  if (k === 'credential' || k === 'credentials' || k === 'password' || k === 'vault_item' || k === 'secret') {
    return ['credential', 'credentials', 'password', 'vault_item', 'secret'];
  }
  if (k === 'note' || k === 'notes' || k === 'idea' || k === 'ideas') {
    return ['note', 'notes', 'idea', 'ideas'];
  }
  if (k === 'goal' || k === 'goals' || k === 'task' || k === 'tasks') {
    return ['goal', 'goals', 'task', 'tasks'];
  }
  if (k === 'totp' || k === 'totps') {
    return ['totp', 'totps'];
  }
  if (k === 'event' || k === 'events') {
    return ['event', 'events'];
  }
  if (k === 'form' || k === 'forms') {
    return ['form', 'forms'];
  }
  return [k];
}

const inFlightTaggedRequests = new Map<string, Promise<any>>();

export const ProjectsService = {
  async listUserProjects(): Promise<{ rows: any[]; total: number }> {
    const rows = await this.fetchRemoteProjects();
    return { rows, total: rows.length };
  },
  async getProject(id?: string): Promise<any> {
    if (!id) return null;
    const { getWorkspaceTurso } = await import('@/lib/actions/turso-ops');
    const res = await getWorkspaceTurso(id);
    return res.workspace ? { ...res.workspace, $id: res.workspace.id } : null;
  },
  async listProjects(..._args: any[]): Promise<any> {
    const rows = await this.fetchRemoteProjects();
    return { rows, total: rows.length };
  },
  async createProject(data: any): Promise<any> {
    const { createProjectSecure } = await import('@/lib/actions/secure-ops/projects');
    return createProjectSecure(data);
  },
  async updateProject(id: string, data: any): Promise<any> {
    const { updateProjectSecure } = await import('@/lib/actions/secure-ops/projects');
    return updateProjectSecure(id, data);
  },
  async deleteProject(id: string, deleteMode: 'detach' | 'created_within' | 'all' = 'detach'): Promise<any> {
    const { deleteProjectSecure } = await import('@/lib/actions/secure-ops/projects');
    return deleteProjectSecure(id, deleteMode);
  },
  async removeCollaborator(..._args: any[]): Promise<any> {
    return { success: true };
  },
  async addCollaborator(..._args: any[]): Promise<any> {
    return { success: true };
  },
  async rotateInviteCode(workspaceId: string, explicitCode?: string): Promise<any> {
    const { rotateWorkspaceInviteCodeSecure } = await import('@/lib/actions/secure-ops/projects');
    return rotateWorkspaceInviteCodeSecure(workspaceId, undefined, explicitCode);
  },
  async listProjectCollaborators(..._args: any[]): Promise<any> {
    return { rows: [], total: 0 };
  },
  async approveJoinRequest(..._args: any[]): Promise<any> {
    return { success: true };
  },
  async listProjectObjectsByKind(workspaceId: string, entityKind: string): Promise<any[]> {
    try {
      if (typeof window !== 'undefined') {
        const { listProjectObjectsByKindSecure } = await import('@/lib/actions/secure-ops');
        return await listProjectObjectsByKindSecure(workspaceId, entityKind);
      }
      const { listWorkspaceObjectsByKind } = await import('@/lib/workspaces/workspace-payloads');
      return await listWorkspaceObjectsByKind(workspaceId, entityKind);
    } catch {
      return [];
    }
  },
  async listTaggedResources(wsId: string): Promise<any> {
    if (!wsId) return null;
    const existingPromise = inFlightTaggedRequests.get(wsId);
    if (existingPromise) return existingPromise;

    const promise = (async () => {
      try {
        if (typeof window !== 'undefined') {
          const { listProjectTaggedResourcesSecure } = await import('@/lib/actions/secure-ops');
          return await listProjectTaggedResourcesSecure(wsId, []);
        }
        const { listWorkspaceTaggedResources } = await import('@/lib/workspaces/workspace-payloads');
        return await listWorkspaceTaggedResources(wsId);
      } catch (err) {
        console.warn('[ProjectsService] listTaggedResources failed:', err);
        return { totps: [], notes: [], tasks: [], events: [], forms: [], credentials: [] };
      } finally {
        setTimeout(() => inFlightTaggedRequests.delete(wsId), 5000);
      }
    })();

    inFlightTaggedRequests.set(wsId, promise);
    return promise;
  },
  async addObjectToProject(projectId: string, entityKind: string, entityId: string, role?: string, metadata?: any): Promise<any> {
    const { addObjectToProjectSecure } = await import('@/lib/actions/secure-ops/projects');
    return addObjectToProjectSecure(projectId, entityKind, entityId, role, metadata);
  },
  async fetchRemoteProjects(userIdParam?: string | boolean, ..._args: any[]): Promise<any[]> {
    try {
      let targetUserId = typeof userIdParam === 'string' ? userIdParam : undefined;
      if (!targetUserId || targetUserId === 'guest') {
        const { authClient } = await import('@/lib/auth/better-auth-client');
        const session = await authClient.getSession();
        targetUserId = session?.data?.user?.id || getCurrentUserSnapshot()?.$id;
      }
      if (!targetUserId || targetUserId === 'guest') return [];
      const { listWorkspacesTurso } = await import('@/lib/actions/turso-ops');
      const res = await listWorkspacesTurso(targetUserId);
      return res.rows || [];
    } catch (err) {
      console.warn('[ProjectsService] Turso workspace list failed:', err);
      return [];
    }
  },
};

export const KeychainService = {
  async getKeychainCount(userId?: string): Promise<number> {
    if (!userId) return 0;
    const { listKeychainTurso } = await import('@/lib/actions/turso-ops');
    const result = await listKeychainTurso(userId);
    return result.rows?.length || 0;
  },
  async getMasterpassState(userId?: string): Promise<any> {
    const rows = await this.listKeychainEntries(userId);
    return {
      hasMasterpass: rows.some((entry: any) => entry.type === 'password'),
      hasPasskey: rows.some((entry: any) => entry.type === 'passkey'),
      entries: rows,
    };
  },
  async unwrapDekWithPassword(): Promise<any> { return null; },
  async listKeychainEntries(userId?: string): Promise<any[]> {
    if (!userId) return [];
    const { listKeychainTurso } = await import('@/lib/actions/turso-ops');
    const { normalizeKeychainRow } = await import('@/lib/vault/normalize-keychain');
    const result = await listKeychainTurso(userId);
    return (result.rows || []).map(normalizeKeychainRow).filter(Boolean);
  },
  async hasMasterpass(userId?: string): Promise<boolean> {
    const rows = await this.listKeychainEntries(userId);
    return rows.some((entry: any) => entry.type === 'password');
  },
  async deleteKeychainEntry(id: string): Promise<any> {
    const { deleteKeychainTurso } = await import('@/lib/actions/turso-ops');
    return deleteKeychainTurso(id);
  },
};

export const VaultService = {
  async getVaultState(): Promise<any> { return null; },
  async updateTOTPSecret(id: string, data: any): Promise<any> {
    return updateTotpSecret(id, data);
  },
  async listAllCredentials(userId?: string, workspaceId?: string | null): Promise<any[]> {
    if (!userId) return [];
    const { listVaultCredentials } = await import('@/lib/actions/client-ops');
    const result = await listVaultCredentials(userId, workspaceId);
    return (result.rows || []).map((row: any) => ({ ...row, $id: row.id }));
  },
  async listTOTPSecrets(userId?: string, workspaceId?: string | null): Promise<any[]> {
    if (!userId) return [];
    const { listVaultTotps } = await import('@/lib/actions/client-ops');
    const result = await listVaultTotps(userId, workspaceId);
    return (result.rows || []).map((row: any) => ({ ...row, $id: row.id }));
  },
  async getCredential(_id: string): Promise<any> { return null; },
  async getTOTPSecret(_id: string): Promise<any> { return null; },
};
