import { db } from './index';
import * as schema from './schema';
import { QueryExpression } from './queries';
import { eq, ne, lt, lte, gt, gte, and, desc, asc, like, isNull, isNotNull, sql } from 'drizzle-orm';
import { broadcastRealtimeEvent } from '@/lib/realtime/partykit';
import { ulid } from '@/lib/utils/ulid';
import { getSurfaceContext } from '@/lib/runtime/surface-context';

const FLOW_KIND_BY_TABLE: Record<string, string> = {
  notes: 'note',
  ideas: 'note',
  tasks: 'goal',
  goals: 'goal',
  forms: 'form',
  events: 'event',
  vaultItems: 'vault',
  vault_items: 'vault',
  credentials: 'vault',
  totpSecrets: 'totp',
  totp_secrets: 'totp',
};

/** API/MCP writes fire live flows server-side; web writes are handled client-side. */
function emitSurfaceFlowEvent(tableId: string, action: 'created' | 'updated' | 'deleted', row: any): void {
  const ctx = getSurfaceContext();
  if (!ctx || ctx.surface === 'web' || !ctx.userId) return;
  const kind = FLOW_KIND_BY_TABLE[tableId];
  if (!kind) return;
  const entityId = row?.id || row?.$id;
  if (!entityId) return;
  const workspaceId = row?.projectId || row?.workspaceId || null;
  void import('@/lib/flows/runtime-server')
    .then(({ dispatchServerFlowEvent }) =>
      dispatchServerFlowEvent({
        userId: ctx.userId as string,
        surface: ctx.surface as 'api' | 'mcp',
        type: `${kind}.${action}`,
        kind,
        id: String(entityId),
        row,
        workspaceId,
      })
    )
    .catch(() => {});
}

export interface ListRowsResult<T> {
  total: number;
  rows: T[];
}

export interface DatabaseRepository {
  getRow<T>(
    databaseId: string,
    tableId: string,
    rowId: string,
    options?: { jwt?: string; forceSystem?: boolean }
  ): Promise<T>;

  listRows<T>(
    databaseId: string,
    tableId: string,
    queries?: QueryExpression[] | string[],
    options?: { jwt?: string; forceSystem?: boolean }
  ): Promise<ListRowsResult<T>>;

  createRow<T>(
    databaseId: string,
    tableId: string,
    rowId: string | null,
    data: Partial<T>,
    permissions?: string[],
    options?: { jwt?: string; forceSystem?: boolean }
  ): Promise<T>;

  updateRow<T>(
    databaseId: string,
    tableId: string,
    rowId: string,
    data: Partial<T>,
    permissions?: string[],
    options?: { jwt?: string; forceSystem?: boolean }
  ): Promise<T>;

  deleteRow(
    databaseId: string,
    tableId: string,
    rowId: string,
    options?: { jwt?: string; forceSystem?: boolean }
  ): Promise<void>;

  incrementRowColumn?(
    input: {
      databaseId: string;
      tableId: string;
      rowId: string;
      column: string;
      value?: number;
      max?: number;
    },
    options?: { jwt?: string; forceSystem?: boolean }
  ): Promise<void>;
}

function generateDefaultIvHex(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return '000000000000000000000000';
}

export function normalizeVaultItemData(data: Record<string, any>): Record<string, any> {
  if (!data || typeof data !== 'object') return {};

  const wrappedDek = data.dek || data.wrappedDek;
  const sensitiveFields = [
    'password', 'secret', 'encryptedData', 'encrypted_data',
    'username', 'notes', 'customFields',
  ];
  const hasSensitivePlaintext = sensitiveFields.some((field) =>
    data[field] !== undefined && data[field] !== null && String(data[field]).trim().length > 0
  );
  if (hasSensitivePlaintext && (!wrappedDek || !String(wrappedDek).trim())) {
    throw new Error('Refusing plaintext vault item write: encrypted fields require wrapped DEK');
  }

  const titleVal = data.title || data.name || 'Untitled Secret';
  const typeVal = data.type || data.itemType || 'login';
  const storageVersion = Number(data.storageVersion ?? data.storage_version ?? 1) >= 2 ? 2 : 1;
  const encryptedDataVal = storageVersion >= 2
    ? ''
    : (data.encrypted_data || data.encryptedData || data.password || data.secret || '');
  const ivVal = data.iv && String(data.iv).trim() !== '' ? String(data.iv).trim() : generateDefaultIvHex();
  const isTrashedVal = Boolean(data.isTrashed ?? data.isDeleted ?? data.isTrash ?? false);
  const isWorkspaceVal = Boolean(data.isWorkspace ?? false);
  const workspaceIdVal = data.workspaceId || data.projectId || null;

  let metaObj: Record<string, any> = {};
  if (typeof data.metadata === 'string') {
    try { metaObj = JSON.parse(data.metadata); } catch { metaObj = {}; }
  } else if (data.metadata && typeof data.metadata === 'object') {
    metaObj = { ...data.metadata };
  }

  const extraFields = [
    'itemType', 'tags', 'folderId', 'totpId', 'isFavorite', 'isPinned',
    'isPublic', 'isGuest', 'isShared', 'isEnv', 'dek', 'faviconUrl', 'attachments'
  ];
  if (storageVersion < 2) {
    extraFields.unshift(
      'name', 'username', 'password', 'url', 'notes', 'customFields',
      'cardNumber', 'cardholderName', 'cardExpiry', 'cardCVV', 'cardPIN', 'cardType'
    );
  }
  for (const field of extraFields) {
    if (data[field] !== undefined && !(field in metaObj)) {
      metaObj[field] = data[field];
    }
  }

  if (storageVersion >= 2) {
    for (const field of [
      'name', 'username', 'password', 'url', 'notes', 'customFields',
      'cardNumber', 'cardholderName', 'cardExpiry', 'cardCVV', 'cardPIN', 'cardType',
    ]) {
      delete metaObj[field];
    }
    return {
      title: titleVal,
      type: typeVal,
      storageVersion,
      encryptedData: '',
      iv: ivVal,
      metadata: JSON.stringify(metaObj),
      isTrashed: isTrashedVal,
      isWorkspace: isWorkspaceVal,
      workspaceId: workspaceIdVal,
      username: data.username ?? null,
      password: data.password ?? data.secret ?? null,
      url: data.url ?? null,
      notes: data.notes ?? null,
      customFields: data.customFields ?? null,
      cardNumber: data.cardNumber ?? null,
      cardholderName: data.cardholderName ?? null,
      cardExpiry: data.cardExpiry ?? null,
      cardCVV: data.cardCVV ?? null,
      cardPIN: data.cardPIN ?? null,
    };
  }

  return {
    title: titleVal,
    type: typeVal,
    encryptedData: encryptedDataVal,
    iv: ivVal,
    metadata: JSON.stringify(metaObj),
    isTrashed: isTrashedVal,
    isWorkspace: isWorkspaceVal,
    workspaceId: workspaceIdVal,
  };
}

function normalizeTotpSecretData(data: Record<string, any>): Record<string, any> {
  if (!data || typeof data !== 'object') return {};

  const accountVal = data.account || data.accountName || 'Account';
  const encryptedSecretVal = data.encryptedSecret || data.secretKey || data.secret || '';

  let metaObj: Record<string, any> = {};
  if (typeof data.metadata === 'string') {
    try { metaObj = JSON.parse(data.metadata); } catch { metaObj = {}; }
  } else if (data.metadata && typeof data.metadata === 'object') {
    metaObj = { ...data.metadata };
  }

  const extraFields = [
    'accountName', 'issuer', 'algorithm', 'digits', 'period', 'url',
    'folderId', 'tags', 'dek', 'isPinned', 'isFavorite', 'isPublic', 'isGuest', 'isShared'
  ];
  for (const field of extraFields) {
    if (data[field] !== undefined && !(field in metaObj)) {
      metaObj[field] = data[field];
    }
  }

  return {
    account: accountVal,
    encryptedSecret: encryptedSecretVal,
    metadata: JSON.stringify(metaObj),
  };
}

function normalizeFormSubmissionData(data: Record<string, any>): Record<string, any> {
  if (!data || typeof data !== 'object') return {};

  const payloadVal = typeof data.payload === 'object' && data.payload !== null
    ? JSON.stringify(data.payload)
    : String(data.payload || data.responses || '{}');

  const metadataVal = typeof data.metadata === 'object' && data.metadata !== null
    ? JSON.stringify(data.metadata)
    : (data.metadata || null);

  return {
    formId: String(data.formId || data.form_id || '').trim(),
    submitterId: data.submitterId || data.submitter_id || data.userId || null,
    payload: payloadVal,
    status: String(data.status || 'unread'),
    metadata: metadataVal,
    isPublic: Boolean(data.isPublic ?? data.is_public ?? true),
    isGuest: Boolean(data.isGuest ?? data.is_guest ?? true),
    source: data.source || null,
    isTrash: Boolean(data.isTrash ?? data.is_trash ?? false),
  };
}

const TABLE_MAP: Record<string, any> = {
  // Appwrite collection IDs
  '67ff05f3002502ef239e': schema.ideas,
  '67ff06280034908cf08a': schema.tags,
  '67ff05c900247b5673d3': schema.user,
  '67ff064400263631ffe4': schema.apikey,
  '67ff065a003e2bb950f7': schema.ideas, // blogposts

  // Relational domain tables
  'ideas': schema.ideas,
  'notes': schema.ideas,
  'note': schema.ideas,
  'idea': schema.ideas,
  'tasks': schema.goals,
  'goals': schema.goals,
  'task': schema.goals,
  'goal': schema.goals,
  'workspaces': schema.workspaces,
  'workspace': schema.workspaces,
  'projects': schema.workspaces,
  'project': schema.workspaces,
  'workspaceobjects': schema.workspaceObjects,
  'workspace_objects': schema.workspaceObjects,
  'projectobjects': schema.workspaceObjects,
  'project_objects': schema.workspaceObjects,
  'objects': schema.objects,
  'object': schema.objects,
  'vaultitems': schema.vaultItems,
  'vault_items': schema.vaultItems,
  'credentials': schema.vaultItems,
  'credential': schema.vaultItems,
  'keychain': schema.keychain,
  'totpsecrets': schema.totpSecrets,
  'totp_secrets': schema.totpSecrets,
  'totp': schema.totpSecrets,
  'usersettings': schema.userSettings,
  'user_settings': schema.userSettings,
  'settings': schema.userSettings,
  'setting': schema.userSettings,
  'collaborators': schema.collaborators,
  'collaborator': schema.collaborators,
  'comments': schema.comments,
  'comment': schema.comments,
  'reactions': schema.reactions,
  'reaction': schema.reactions,
  'threads': schema.threads,
  'thread': schema.threads,
  'threadmessages': schema.threadMessages,
  'thread_messages': schema.threadMessages,
  'forms': schema.forms,
  'form': schema.forms,
  'formsubmissions': schema.formSubmissions,
  'form_submissions': schema.formSubmissions,
  'events': schema.events,
  'event': schema.events,
  'calendars': schema.calendars,
  'calendar': schema.calendars,
  'eventguests': schema.eventGuests,
  'event_guests': schema.eventGuests,
  'agenticsessions': schema.agenticSessions,
  'agentic_sessions': schema.agenticSessions,
  'agentsessions': schema.agenticSessions,
  'agent_sessions': schema.agenticSessions,
  'agenticsessionmessages': schema.agenticSessionMessages,
  'agentic_session_messages': schema.agenticSessionMessages,
  'agent_session_messages': schema.agenticSessionMessages,
  'toolcalls': schema.toolCalls,
  'tool_calls': schema.toolCalls,
  'agentictelemetry': schema.agenticTelemetry,
  'agentic_telemetry': schema.agenticTelemetry,
  'sessionobjects': schema.sessionObjects,
  'session_objects': schema.sessionObjects,
  'conversations': schema.conversations,
  'conversation': schema.conversations,
  'conversationmembers': schema.conversationMembers,
  'conversation_members': schema.conversationMembers,
  'messages': schema.messages,
  'message': schema.messages,
  'callsignals': schema.callSignals,
  'call_signals': schema.callSignals,
  'workflows': schema.workflows,
  'workflow': schema.workflows,
  'flowinstalls': schema.flowInstalls,
  'flow_installs': schema.flowInstalls,
  'flowreviews': schema.flowReviews,
  'flow_reviews': schema.flowReviews,
  'profiles': schema.profiles,
  'profile': schema.profiles,
  'userbadges': schema.userBadges,
  'user_badges': schema.userBadges,
  'referrals': schema.referrals,
  'referral': schema.referrals,
  'sponsorships': schema.sponsorships,
  'sponsorship': schema.sponsorships,
  'computeledger': schema.computeLedger,
  'compute_ledger': schema.computeLedger,
  'computebalances': schema.computeBalances,
  'compute_balances': schema.computeBalances,
  'coupons': schema.coupons,
  'coupon': schema.coupons,
  'billingtransactions': schema.billingTransactions,
  'billing_transactions': schema.billingTransactions,
  'billingwebhooklogs': schema.billingWebhookLogs,
  'billing_webhook_logs': schema.billingWebhookLogs,
  'accountledger': schema.accountLedger,
  'account_ledger': schema.accountLedger,
  'telegramconnections': schema.telegramConnections,
  'telegram_connections': schema.telegramConnections,
  'tags': schema.tags,
  'tag': schema.tags,
  'resourcetags': schema.resourceTags,
  'resource_tags': schema.resourceTags,
  'notetags': schema.resourceTags,
  'note_tags': schema.resourceTags,
  'contexts': schema.contexts,
  'context': schema.contexts,
  'externalcontexts': schema.externalContexts,
  'external_contexts': schema.externalContexts,
  'knowledgegraph': schema.knowledgeGraph,
  'knowledge_graph': schema.knowledgeGraph,
  'patterns': schema.patterns,
  'pattern': schema.patterns,
  'agentbyokkeys': schema.agentByokKeys,
  'agent_byok_keys': schema.agentByokKeys,
  'userconveniencesessions': schema.userConvenienceSessions,
  'user_convenience_sessions': schema.userConvenienceSessions,
  'conveniencesettings': schema.convenienceSettings,
  'convenience_settings': schema.convenienceSettings,
  'sealroots': schema.sealRoots,
  'seal_roots': schema.sealRoots,
  'usersealkeys': schema.userSealKeys,
  'user_seal_keys': schema.userSealKeys,
  'managedkeyseals': schema.managedKeySeals,
  'managed_key_seals': schema.managedKeySeals,
  'securitylogs': schema.securityLogs,
  'security_logs': schema.securityLogs,
  'keymapping': schema.keyMapping,
  'key_mapping': schema.keyMapping,
  'identities': schema.identities,
  'identity': schema.identities,
  'userresourcepins': schema.userResourcePins,
  'user_resource_pins': schema.userResourcePins,
  'extensions': schema.extensions,
  'extension': schema.extensions,
  'activitylog': schema.activityLog,
  'activity_log': schema.activityLog,
  'follows': schema.follows,
  'follow': schema.follows,
  'epochs': schema.epochs,
  'epoch': schema.epochs,
  'joinrequests': schema.joinRequests,
  'join_requests': schema.joinRequests,
  'unorganicemails': schema.unorganicEmails,
  'unorganic_emails': schema.unorganicEmails,
  'sourcecontrol': schema.sourceControl,
  'source_control': schema.sourceControl,
  'agents': schema.agents,
  'agent': schema.agents,
  'notifications': schema.notifications,
  'notification': schema.notifications,
  'patratestate': schema.patRateState,
  'pat_rate_state': schema.patRateState,
  'apiuserratestate': schema.apiUserRateState,
  'api_user_rate_state': schema.apiUserRateState,
  'user': schema.user,
  'users': schema.user,
  'session': schema.session,
  'sessions': schema.session,
  'account': schema.account,
  'accounts': schema.account,
  'verification': schema.verification,
  'verifications': schema.verification,
  'twofactor': schema.twoFactor,
  'two_factor': schema.twoFactor,
  'passkey': schema.passkey,
  'passkeys': schema.passkey,
  'apikey': schema.apikey,
  'apikeys': schema.apikey,
  'pats': schema.apikey,
  'pat': schema.apikey,
  'jwks': schema.jwks,
  'oauthclient': schema.oauthClient,
  'oauth_client': schema.oauthClient,
  'oauthapps': schema.oauthClient,
  'oauth_apps': schema.oauthClient,
  'oauthresource': schema.oauthResource,
  'oauth_resource': schema.oauthResource,
  'oauthclientresource': schema.oauthClientResource,
  'oauth_client_resource': schema.oauthClientResource,
  'oauthrefreshtoken': schema.oauthRefreshToken,
  'oauth_refresh_token': schema.oauthRefreshToken,
  'oauthaccesstoken': schema.oauthAccessToken,
  'oauth_access_token': schema.oauthAccessToken,
  'oauthconsent': schema.oauthConsent,
  'oauth_consent': schema.oauthConsent,
  'oauthconsentrequests': schema.oauthConsent,
  'oauth_consent_requests': schema.oauthConsent,
  'oauthclientassertion': schema.oauthClientAssertion,
  'oauth_client_assertion': schema.oauthClientAssertion,
  'subscriptions': schema.subscriptions,
  'subscription': schema.subscriptions,
};

/**
 * Tables like events/forms only carry `workspace_id`, while UI payloads speak `projectId`.
 * Mirror the alias so a workspace-scoped write is never silently dropped, and auto-stamp
 * `is_workspace` when a non-null workspace link is written.
 */
function mirrorWorkspaceColumns(table: any, source: Record<string, any>, record: Record<string, any>) {
  const hasWorkspaceCol = Boolean(table?.workspaceId);
  const hasProjectCol = Boolean(table?.projectId);
  if (!hasWorkspaceCol && !hasProjectCol) return;

  const srcWorkspace = source?.workspaceId ?? source?.workspace_id;
  const srcProject = source?.projectId ?? source?.project_id;

  if (hasWorkspaceCol && record.workspaceId === undefined) {
    if (source?.workspaceId !== undefined || source?.workspace_id !== undefined) {
      record.workspaceId = srcWorkspace ?? null;
    } else if (srcProject !== undefined) {
      record.workspaceId = srcProject ?? null;
    }
  }

  if (hasProjectCol && record.projectId === undefined) {
    if (source?.projectId !== undefined || source?.project_id !== undefined) {
      record.projectId = srcProject ?? null;
    } else if (srcWorkspace !== undefined) {
      record.projectId = srcWorkspace ?? null;
    }
  }

  if (table?.isWorkspace && record.isWorkspace === undefined && record.workspaceId) {
    record.isWorkspace = true;
  }
}

export class TursoDatabaseAdapter implements DatabaseRepository {
  private resolveTable(tableId: string): any {
    const raw = (tableId || '').trim();
    if (TABLE_MAP[raw]) return TABLE_MAP[raw];
    const key = raw.toLowerCase().replace(/[-_]/g, '');
    if (TABLE_MAP[key]) return TABLE_MAP[key];

    for (const [k, v] of Object.entries(TABLE_MAP)) {
      if (key.includes(k) || k.includes(key)) {
        return v;
      }
    }
    return null;
  }

  /**
   * libSQL only binds strings, numbers, bigints, buffers, and null. API callers
   * commonly pass arrays/objects (note tags, metadata) or Date values; encode
   * those unless the drizzle column already handles the conversion itself.
   */
  private sanitizeBindings(table: any, record: Record<string, any>): Record<string, any> {
    for (const key of Object.keys(record)) {
      const value = record[key];
      if (value === undefined) {
        record[key] = null;
        continue;
      }
      if (value === null) continue;
      if (
        typeof value === 'string' ||
        typeof value === 'number' ||
        typeof value === 'bigint' ||
        typeof value === 'boolean'
      ) {
        continue;
      }
      if (value instanceof Uint8Array) continue;
      const column = this.getColumn(table, key);
      if (column?.dataType === 'json') continue;
      if (value instanceof Date) {
        record[key] = column?.dataType === 'date' ? value : value.toISOString();
        continue;
      }
      if (typeof value === 'object') {
        try {
          record[key] = JSON.stringify(value);
        } catch {
          record[key] = String(value);
        }
      }
    }
    return record;
  }

  private getColumn(table: any, attr: string): any {
    if (!table || !attr) return undefined;
    if (attr === '$id' && table.id) return table.id;
    if (attr === '$createdAt' && table.createdAt) return table.createdAt;
    if (attr === '$updatedAt' && table.updatedAt) return table.updatedAt;
    if ((attr === 'isTrash' || attr === 'isDeleted') && table.isTrashed) return table.isTrashed;

    if (table[attr]) return table[attr];

    const camel = attr.replace(/_([a-z0-9])/g, (_, g) => g.toUpperCase());
    if (table[camel]) return table[camel];

    const snake = attr.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
    if (table[snake]) return table[snake];

    const lowerAttr = attr.toLowerCase().replace(/[-_]/g, '');
    for (const k of Object.keys(table)) {
      if (k.toLowerCase().replace(/[-_]/g, '') === lowerAttr) {
        return table[k];
      }
    }
    return undefined;
  }

  private shapeRow<T>(raw: any, tableId?: string): T {
    if (!raw || typeof raw !== 'object') return raw;
    const createdAt = raw.createdAt instanceof Date
      ? raw.createdAt.toISOString()
      : (typeof raw.createdAt === 'number'
          ? new Date(raw.createdAt).toISOString()
          : String(raw.createdAt || new Date().toISOString()));

    const updatedAt = raw.updatedAt instanceof Date
      ? raw.updatedAt.toISOString()
      : (typeof raw.updatedAt === 'number'
          ? new Date(raw.updatedAt).toISOString()
          : String(raw.updatedAt || createdAt));

    let expanded: Record<string, any> = {};
    if (raw.metadata) {
      let nested = raw.metadata;
      for (let i = 0; i < 3 && typeof nested === 'string'; i += 1) {
        try { nested = JSON.parse(nested); } catch { break; }
      }
      if (nested && typeof nested === 'object') {
        expanded = nested;
      }
    }

    const table = this.resolveTable(tableId || '');
    const isVault = table === schema.vaultItems;
    const isTotp = table === schema.totpSecrets;

    const baseShaped: Record<string, any> = {
      ...raw,
      $id: raw.id || raw.$id,
      $createdAt: createdAt,
      $updatedAt: updatedAt,
      $databaseId: 'turso',
      $tableId: tableId || 'relational',
    };

    if (isVault) {
      baseShaped.storageVersion = Number(raw.storageVersion ?? raw.storage_version ?? 1) >= 2 ? 2 : 1;
      baseShaped.name = expanded.name || raw.title || raw.name || '';
      baseShaped.username = expanded.username || raw.username || '';
      baseShaped.url = expanded.url || raw.url || '';
      baseShaped.password = expanded.password || raw.password || raw.encryptedData || '';
      baseShaped.notes = expanded.notes || raw.notes || '';
      baseShaped.customFields = expanded.customFields || raw.customFields || '';
      baseShaped.type = raw.type || expanded.itemType || 'login';
      baseShaped.itemType = expanded.itemType || raw.type || 'login';
      baseShaped.dek = expanded.dek || raw.dek || null;
      baseShaped.isFavorite = expanded.isFavorite ?? false;
      baseShaped.isPinned = expanded.isPinned ?? false;
      baseShaped.isEnv = expanded.isEnv ?? false;
      baseShaped.tags = expanded.tags || raw.tags || [];
      baseShaped.folderId = expanded.folderId || raw.folderId || null;
      baseShaped.totpId = expanded.totpId || raw.totpId || null;
      baseShaped.cardNumber = expanded.cardNumber || raw.cardNumber || null;
      baseShaped.cardholderName = expanded.cardholderName || raw.cardholderName || null;
      baseShaped.cardExpiry = expanded.cardExpiry || raw.cardExpiry || null;
      baseShaped.cardCVV = expanded.cardCVV || raw.cardCVV || null;
      baseShaped.cardPIN = expanded.cardPIN || raw.cardPIN || null;
      baseShaped.cardType = expanded.cardType || null;
    } else if (isTotp) {
      baseShaped.secretKey = raw.encryptedSecret || expanded.secretKey || '';
      baseShaped.accountName = expanded.accountName || raw.account || '';
      baseShaped.issuer = expanded.issuer || '';
      baseShaped.algorithm = expanded.algorithm || 'SHA1';
      baseShaped.digits = expanded.digits || 6;
      baseShaped.period = expanded.period || 30;
      baseShaped.url = expanded.url || '';
      baseShaped.folderId = expanded.folderId || '';
      baseShaped.tags = expanded.tags || [];
      baseShaped.dek = expanded.dek || null;
      baseShaped.isPinned = Boolean(expanded.isPinned);
      baseShaped.isFavorite = Boolean(expanded.isFavorite);
    }

    if (isVault || isTotp) {
      // Share state lives in the metadata JSON for vault/totp rows; surface it so
      // public reads (getPublicVaultItem / getPublicTotpSecret) can authorize.
      for (const flag of ['isPublic', 'isGuest', 'isShared'] as const) {
        baseShaped[flag] = Boolean(expanded[flag] ?? (raw as any)[flag] ?? false);
      }
    }

    return baseShaped as unknown as T;
  }

  async getRow<T>(
    databaseId: string,
    tableId: string,
    rowId: string,
    _options?: { jwt?: string; forceSystem?: boolean }
  ): Promise<T> {
    const table = this.resolveTable(tableId);
    if (!table) {
      throw new Error(`[TursoDatabaseAdapter] Table not mapped: "${tableId}"`);
    }

    try {
      const rows = await db.select().from(table).where(eq(table.id, rowId)).limit(1);
      if (rows.length > 0) {
        return this.shapeRow<T>(rows[0], tableId);
      }
    } catch (err: any) {
      console.warn(`[TursoDatabaseAdapter] getRow ${tableId}/${rowId} error:`, err?.message || err);
      throw err;
    }

    throw new Error(`Document with ID "${rowId}" not found in table "${tableId}".`);
  }

  async listRows<T>(
    databaseId: string,
    tableId: string,
    queries?: QueryExpression[] | string[],
    _options?: { jwt?: string; forceSystem?: boolean }
  ): Promise<ListRowsResult<T>> {
    const table = this.resolveTable(tableId);
    if (!table) {
      console.warn(`[TursoDatabaseAdapter] Table not mapped for listRows: "${tableId}"`);
      return { total: 0, rows: [] };
    }

    try {
      let limitVal = 100;
      let offsetVal = 0;
      let orderCol: any = table.createdAt || table.id;
      let isDesc = true;
      const conditions: any[] = [];

      if (Array.isArray(queries)) {
        for (const q of queries) {
          if (typeof q === 'string') {
            const match = q.match(/^([a-zA-Z]+)\("([^"]+)"(?:,\s*(.+))?\)$/);
            if (match) {
              const type = match[1];
              const attr = match[2];
              let val = match[3];
              try { if (val) val = JSON.parse(val); } catch {}

              const col = this.getColumn(table, attr);

              if (type === 'equal' && col) {
                conditions.push(eq(col, val));
              } else if (type === 'notEqual' && col) {
                conditions.push(ne(col, val));
              } else if (type === 'lessThan' && col) {
                conditions.push(lt(col, val));
              } else if (type === 'lessThanEqual' && col) {
                conditions.push(lte(col, val));
              } else if (type === 'greaterThan' && col) {
                conditions.push(gt(col, val));
              } else if (type === 'greaterThanEqual' && col) {
                conditions.push(gte(col, val));
              } else if (type === 'search' && col) {
                conditions.push(like(col, `%${val}%`));
              } else if (type === 'contains' && col) {
                conditions.push(like(col, `%${val}%`));
              } else if (type === 'startsWith' && col) {
                conditions.push(like(col, `${val}%`));
              } else if (type === 'endsWith' && col) {
                conditions.push(like(col, `%${val}`));
              } else if (type === 'isNull' && col) {
                conditions.push(isNull(col));
              } else if (type === 'isNotNull' && col) {
                conditions.push(isNotNull(col));
              } else if (type === 'limit') {
                limitVal = Number(attr) || limitVal;
              } else if (type === 'offset') {
                offsetVal = Number(attr) || offsetVal;
              } else if (type === 'orderDesc' && col) {
                orderCol = col;
                isDesc = true;
              } else if (type === 'orderAsc' && col) {
                orderCol = col;
                isDesc = false;
              }
            }
          } else if (q && typeof q === 'object') {
            const exp = q as QueryExpression;
            const col = exp.attribute ? this.getColumn(table, exp.attribute) : undefined;

            if (exp.type === 'equal' && col) {
              conditions.push(eq(col, exp.value));
            } else if (exp.type === 'notEqual' && col) {
              conditions.push(ne(col, exp.value));
            } else if (exp.type === 'lessThan' && col) {
              conditions.push(lt(col, exp.value));
            } else if (exp.type === 'lessThanEqual' && col) {
              conditions.push(lte(col, exp.value));
            } else if (exp.type === 'greaterThan' && col) {
              conditions.push(gt(col, exp.value));
            } else if (exp.type === 'greaterThanEqual' && col) {
              conditions.push(gte(col, exp.value));
            } else if (exp.type === 'search' && col) {
              conditions.push(like(col, `%${exp.value}%`));
            } else if (exp.type === 'contains' && col) {
              conditions.push(like(col, `%${exp.value}%`));
            } else if (exp.type === 'limit') {
              limitVal = Number(exp.value) || limitVal;
            } else if (exp.type === 'offset') {
              offsetVal = Number(exp.value) || offsetVal;
            } else if (exp.type === 'orderDesc' && col) {
              orderCol = col;
              isDesc = true;
            } else if (exp.type === 'orderAsc' && col) {
              orderCol = col;
              isDesc = false;
            }
          }
        }
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
      const rows = await db
        .select()
        .from(table)
        .where(whereClause)
        .orderBy(isDesc ? desc(orderCol) : asc(orderCol))
        .limit(limitVal)
        .offset(offsetVal);

      return {
        total: rows.length,
        rows: rows.map((r: any) => this.shapeRow<T>(r, tableId)),
      };
    } catch (err: any) {
      console.warn(`[TursoDatabaseAdapter] listRows ${tableId} error:`, err?.message || err);
      return { total: 0, rows: [] };
    }
  }

  async createRow<T>(
    databaseId: string,
    tableId: string,
    rowId: string | null,
    data: Partial<T>,
    _permissions?: string[],
    _options?: { jwt?: string; forceSystem?: boolean }
  ): Promise<T> {
    const table = this.resolveTable(tableId);
    if (!table) {
      throw new Error(`[TursoDatabaseAdapter] Cannot createRow: Table not mapped: "${tableId}"`);
    }

    const id = rowId || (data as any)?.id || (data as any)?.$id || ulid();
    const now = new Date().toISOString();

    const insertData: Record<string, any> = {
      id,
      createdAt: (data as any)?.createdAt || (data as any)?.$createdAt || now,
      updatedAt: (data as any)?.updatedAt || (data as any)?.$updatedAt || now,
    };

    const validKeys = new Set(Object.keys(table));
    for (const [k, v] of Object.entries(data || {})) {
      if (k.startsWith('$') || k === 'id' || v === undefined) continue;
      if (validKeys.has(k)) {
        insertData[k] = v;
      } else if ((k === 'isTrash' || k === 'isDeleted') && validKeys.has('isTrashed')) {
        // Trash aliases share one physical column on notes-style tables.
        insertData.isTrashed = v;
      } else {
        const camel = k.replace(/_([a-z0-9])/g, (_, g) => g.toUpperCase());
        if (validKeys.has(camel)) {
          insertData[camel] = v;
        }
      }
    }
    mirrorWorkspaceColumns(table, (data || {}) as Record<string, any>, insertData);

    if (table === schema.vaultItems) {
      Object.assign(insertData, normalizeVaultItemData(data as any));
      delete insertData.encrypted_data;
      delete insertData.encryptedSecret;
      delete insertData.secret;
      if (Number(insertData.storageVersion ?? 1) < 2) delete insertData.password;
      delete insertData.account;
      delete insertData.itemType;
      delete insertData.accountName;
      delete insertData.secretKey;
    } else if (table === schema.totpSecrets) {
      Object.assign(insertData, normalizeTotpSecretData(data as any));
      delete insertData.encrypted_data;
      delete insertData.encryptedData;
      delete insertData.secret;
      delete insertData.password;
      delete insertData.itemType;
      delete insertData.accountName;
      delete insertData.secretKey;
    } else if (table === schema.formSubmissions) {
      Object.assign(insertData, normalizeFormSubmissionData(data as any));
      delete insertData.form_id;
      delete insertData.submitter_id;
      delete insertData.is_public;
      delete insertData.is_guest;
      delete insertData.is_trash;
      delete insertData.responses;
    }

    try {
      this.sanitizeBindings(table, insertData);
      if (table && table.id) {
        await db
          .insert(table)
          .values(insertData)
          .onConflictDoUpdate({
            target: table.id,
            set: insertData,
          });
      } else {
        await db.insert(table).values(insertData);
      }
      const shaped = this.shapeRow<T>(insertData, tableId);
      broadcastRealtimeEvent({
        databaseId,
        tableId,
        rowId: id,
        action: 'create',
        payload: shaped,
      }).catch(() => {});
      emitSurfaceFlowEvent(tableId, 'created', shaped);
      return shaped;
    } catch (err: any) {
      if (
        err?.message?.includes('UNIQUE constraint') ||
        err?.message?.includes('PRIMARY KEY') ||
        err?.message?.includes('Failed query')
      ) {
        try {
          const existing = await db
            .select()
            .from(table)
            .where(eq(table.id, id))
            .limit(1);
          if (existing.length > 0) {
            return await this.updateRow<T>(databaseId, tableId, id, data, _permissions, _options);
          }
        } catch (fallbackError: any) {
          console.error(
            `[TursoDatabaseAdapter] createRow fallback ${tableId}/${id} failed:`,
            fallbackError?.message || fallbackError,
          );
        }
      }
      console.error(
        `[TursoDatabaseAdapter] createRow ${tableId}/${id} error:`,
        err?.message || err,
        err?.cause ? `cause=${String(err.cause?.message || err.cause)}` : '',
      );
      throw err;
    }
  }

  async updateRow<T>(
    databaseId: string,
    tableId: string,
    rowId: string,
    data: Partial<T>,
    _permissions?: string[],
    options?: { jwt?: string; forceSystem?: boolean }
  ): Promise<T> {
    const table = this.resolveTable(tableId);
    if (!table) {
      throw new Error(`[TursoDatabaseAdapter] Cannot updateRow: Table not mapped: "${tableId}"`);
    }

    const now = new Date().toISOString();
    const updateData: Record<string, any> = {
      updatedAt: (data as any)?.updatedAt || (data as any)?.$updatedAt || now,
    };

    const validKeys = new Set(Object.keys(table));
    for (const [k, v] of Object.entries(data || {})) {
      if (k.startsWith('$') || k === 'id' || v === undefined) continue;
      if (validKeys.has(k)) {
        updateData[k] = v;
      } else if ((k === 'isTrash' || k === 'isDeleted') && validKeys.has('isTrashed')) {
        updateData.isTrashed = v;
      } else {
        const camel = k.replace(/_([a-z0-9])/g, (_, g) => g.toUpperCase());
        if (validKeys.has(camel)) {
          updateData[camel] = v;
        }
      }
    }
    mirrorWorkspaceColumns(table, (data || {}) as Record<string, any>, updateData);

    if (table === schema.vaultItems) {
      // Partial updates must not re-normalize absent fields: unconditional defaults would
      // reset title/secret/workspace/trash flags on every rename or pin toggle.
      const raw = data as Record<string, any>;
      const has = (k: string) => raw[k] !== undefined;
      const normalized = normalizeVaultItemData(raw);
      const isV2 = normalized.storageVersion === 2;
      if (isV2) {
        updateData.storageVersion = 2;
        updateData.encryptedData = '';
        const copy = [
          'username', 'password', 'url', 'notes', 'customFields',
          'cardNumber', 'cardholderName', 'cardExpiry', 'cardCVV', 'cardPIN',
        ] as const;
        for (const key of copy) {
          if (raw[key] !== undefined) updateData[key] = (normalized as any)[key];
        }
      }
      if (has('title') || has('name')) updateData.title = normalized.title;
      if (has('type') || has('itemType')) updateData.type = normalized.type;
      if (!isV2 && (has('encrypted_data') || has('encryptedData') || has('password') || has('secret'))) {
        updateData.encryptedData = normalized.encryptedData;
      }
      if (has('iv')) updateData.iv = normalized.iv;
      if (has('metadata') || has('name') || has('username') || has('password') ||
          has('url') || has('notes') || has('customFields') || has('itemType') ||
          has('tags') || has('folderId') || has('totpId') || has('cardNumber') ||
          has('cardholderName') || has('cardExpiry') || has('cardCVV') || has('cardPIN') ||
          has('cardType') || has('isFavorite') || has('isPinned') || has('isEnv') ||
          has('dek') || has('faviconUrl') || has('attachments')) {
        updateData.metadata = normalized.metadata;
      }
      if (has('isTrashed') || has('isDeleted') || has('isTrash')) updateData.isTrashed = normalized.isTrashed;
      if (has('isWorkspace')) updateData.isWorkspace = normalized.isWorkspace;
      if (has('workspaceId') || has('workspace_id') || has('projectId') || has('project_id')) {
        updateData.workspaceId = normalized.workspaceId;
        if (!has('isWorkspace')) updateData.isWorkspace = Boolean(normalized.workspaceId);
      }
      delete updateData.encrypted_data;
      delete updateData.encryptedSecret;
      delete updateData.secret;
      if (!isV2) delete updateData.password;
      delete updateData.account;
      delete updateData.itemType;
      delete updateData.accountName;
      delete updateData.secretKey;
    } else if (table === schema.totpSecrets) {
      const raw = data as Record<string, any>;
      const has = (k: string) => raw[k] !== undefined;
      const normalized = normalizeTotpSecretData(raw);
      if (has('account') || has('accountName')) updateData.account = normalized.account;
      if (has('encryptedSecret') || has('secretKey') || has('secret')) {
        updateData.encryptedSecret = normalized.encryptedSecret;
      }
      if (has('metadata') || has('accountName') || has('issuer') || has('algorithm') ||
          has('digits') || has('period') || has('url') || has('folderId') || has('tags') ||
          has('dek') || has('isPinned') || has('isFavorite') || has('isPublic') ||
          has('isGuest') || has('isShared')) {
        updateData.metadata = normalized.metadata;
      }
      delete updateData.encrypted_data;
      delete updateData.encryptedData;
      delete updateData.secret;
      delete updateData.password;
      delete updateData.itemType;
      delete updateData.accountName;
      delete updateData.secretKey;
    } else if (table === schema.formSubmissions) {
      const rawData = data as Record<string, any>;
      if (rawData.formId !== undefined || rawData.form_id !== undefined) {
        updateData.formId = String(rawData.formId || rawData.form_id || '').trim();
      }
      if (rawData.submitterId !== undefined || rawData.submitter_id !== undefined || rawData.userId !== undefined) {
        updateData.submitterId = rawData.submitterId || rawData.submitter_id || rawData.userId || null;
      }
      if (rawData.payload !== undefined || rawData.responses !== undefined) {
        updateData.payload = typeof rawData.payload === 'object' && rawData.payload !== null
          ? JSON.stringify(rawData.payload)
          : String(rawData.payload || rawData.responses || '{}');
      }
      if (rawData.status !== undefined) {
        updateData.status = String(rawData.status);
      }
      if (rawData.metadata !== undefined) {
        updateData.metadata = typeof rawData.metadata === 'object' && rawData.metadata !== null
          ? JSON.stringify(rawData.metadata)
          : (rawData.metadata || null);
      }
      if (rawData.isPublic !== undefined || rawData.is_public !== undefined) {
        updateData.isPublic = Boolean(rawData.isPublic ?? rawData.is_public);
      }
      if (rawData.isGuest !== undefined || rawData.is_guest !== undefined) {
        updateData.isGuest = Boolean(rawData.isGuest ?? rawData.is_guest);
      }
      if (rawData.source !== undefined) {
        updateData.source = rawData.source || null;
      }
      if (rawData.isTrash !== undefined || rawData.is_trash !== undefined) {
        updateData.isTrash = Boolean(rawData.isTrash ?? rawData.is_trash);
      }
      delete updateData.form_id;
      delete updateData.submitter_id;
      delete updateData.is_public;
      delete updateData.is_guest;
      delete updateData.is_trash;
      delete updateData.responses;
    }

    try {
      this.sanitizeBindings(table, updateData);
      await db.update(table).set(updateData).where(eq(table.id, rowId));
      const updated = await this.getRow<T>(databaseId, tableId, rowId, options);
      broadcastRealtimeEvent({
        databaseId,
        tableId,
        rowId,
        action: 'update',
        payload: updated,
      }).catch(() => {});
      emitSurfaceFlowEvent(tableId, 'updated', updated);
      return updated;
    } catch (err: any) {
      console.error(`[TursoDatabaseAdapter] updateRow ${tableId}/${rowId} error:`, err?.message || err);
      throw err;
    }
  }

  async deleteRow(
    databaseId: string,
    tableId: string,
    rowId: string,
    _options?: { jwt?: string; forceSystem?: boolean }
  ): Promise<void> {
    const table = this.resolveTable(tableId);
    if (!table) {
      console.warn(`[TursoDatabaseAdapter] deleteRow: Table not mapped: "${tableId}"`);
      return;
    }

    try {
      await db.delete(table).where(eq(table.id, rowId));
      broadcastRealtimeEvent({
        databaseId,
        tableId,
        rowId,
        action: 'delete',
        payload: { $id: rowId, id: rowId, isDeleted: true },
      }).catch(() => {});
      emitSurfaceFlowEvent(tableId, 'deleted', { id: rowId });
    } catch (err: any) {
      console.error(`[TursoDatabaseAdapter] deleteRow ${tableId}/${rowId} error:`, err?.message || err);
      throw err;
    }
  }

  async incrementRowColumn(
    input: {
      databaseId: string;
      tableId: string;
      rowId: string;
      column: string;
      value?: number;
      max?: number;
    },
    _options?: { jwt?: string; forceSystem?: boolean }
  ): Promise<void> {
    const table = this.resolveTable(input.tableId);
    if (!table) return;
    const col = this.getColumn(table, input.column);
    if (!col) return;
    const incrementBy = input.value ?? 1;

    try {
      await db.update(table).set({
        [input.column]: sql`${col} + ${incrementBy}`
      }).where(eq(table.id, input.rowId));
      this.getRow(input.databaseId, input.tableId, input.rowId).then((updated) => {
        broadcastRealtimeEvent({
          databaseId: input.databaseId,
          tableId: input.tableId,
          rowId: input.rowId,
          action: 'update',
          payload: updated,
        }).catch(() => {});
      }).catch(() => {});
    } catch (err: any) {
      console.error(`[TursoDatabaseAdapter] incrementRowColumn error:`, err?.message || err);
    }
  }
}

let repositoryInstance: DatabaseRepository | null = null;

export function getDatabaseRepository(): DatabaseRepository {
  if (!repositoryInstance) {
    repositoryInstance = new TursoDatabaseAdapter();
  }
  return repositoryInstance;
}
