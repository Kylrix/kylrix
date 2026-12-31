/**
 * Sovereign Kylrix HTTP API Client.
 * Zero-dependency, isomorphic TypeScript SDK for interacting with Kylrix REST API and MCP endpoints.
 */

import { ulid } from '../../lib/utils/ulid';
import type {
  GoalRecord,
  GoalCreateInput,
  GoalUpdateInput,
  NoteRecord,
  NoteCreateInput,
  NoteUpdateInput,
  WorkspaceRecord,
  WorkspaceCreateInput,
  WorkspaceUpdateInput,
  WorkspaceInviteListResult,
  WorkspaceInviteCreateInput,
  WorkspaceInviteUpdateInput,
  WorkspaceInviteLink,
  EnsureWorkspaceInviteResult,
  EventRecord,
  EventCreateInput,
  EventUpdateInput,
  FormRecord,
  FormCreateInput,
  FlowRecord,
  FlowCreateInput,
  ChatRecord,
  ChatMessageRecord,
  ChatChannelRecord,
  ThreadRecord,
  ThreadMessageRecord,
  TagRecord,
  TagCreateInput,
  TrashRecord,
  ProfileRecord,
  TokenInfoRecord,
  ScopeCatalogRecord,
} from '@/sdk/contracts';
import { PairingClient } from '@/sdk/pairing-client';
import { toBearerCredential } from '@/lib/security/zero-exposure';

export interface KylrixClientOptions {
  baseUrl?: string;
  token?: string;
  fetch?: typeof fetch;
  headers?: Record<string, string>;
  workspaceId?: string;
}

export interface ApiRequestOptions {
  query?: Record<string, string | number | boolean | null | undefined>;
  headers?: Record<string, string>;
  body?: any;
}

export class KylrixApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
    public data?: any,
  ) {
    super(message);
    this.name = 'KylrixApiError';
  }
}

export type ListResult<T> = { items: T[]; count: number } & T[];

const WORKSPACE_PERMISSION_ALIASES: Record<string, string> = {
  editor: 'write',
  writer: 'write',
  write: 'write',
  viewer: 'read',
  reader: 'read',
  read: 'read',
  admin: 'admin',
  owner: 'admin',
};

function normalizeWorkspacePermission(value?: string): string {
  const key = String(value || 'write').trim().toLowerCase();
  return WORKSPACE_PERMISSION_ALIASES[key] || key;
}

export function toListResult<T>(raw: any): ListResult<T> {
  const items: T[] = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.items)
      ? raw.items
      : Array.isArray(raw?.data)
        ? raw.data
        : [];
  const result = [...items] as any;
  result.items = items;
  result.count = items.length;
  return result;
}

export class KylrixClient {
  private baseUrl: string;
  private token?: string;
  private customFetch: typeof fetch;
  private defaultHeaders: Record<string, string>;
  public activeWorkspaceId?: string;
  public pairing: PairingClient;

  constructor(options: KylrixClientOptions = {}) {
    let base = options.baseUrl || process.env.KYLRIX_API_URL || 'https://kylrix.tech';
    base = base.replace(/\/+$/, '');
    if (!base.endsWith('/api/v1')) {
      base = `${base}/api/v1`;
    }
    this.baseUrl = base;
    this.token = options.token || process.env.KYLRIX_API_KEY || process.env.KYLRIX_PAT;
    this.customFetch = options.fetch || globalThis.fetch;
    this.defaultHeaders = options.headers || {};
    this.activeWorkspaceId = options.workspaceId || process.env.KYLRIX_WORKSPACE_ID;
    this.pairing = new PairingClient(this.baseUrl);
  }

  public setToken(token: string) {
    this.token = token;
  }

  public setBaseUrl(baseUrl: string) {
    let base = baseUrl.replace(/\/+$/, '');
    if (!base.endsWith('/api/v1')) {
      base = `${base}/api/v1`;
    }
    this.baseUrl = base;
    this.pairing = new PairingClient(this.baseUrl);
  }

  public setWorkspaceId(workspaceId?: string) {
    this.activeWorkspaceId = workspaceId;
  }

  public getBaseUrl(): string {
    return this.baseUrl;
  }

  public async request<T = any>(
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    path: string,
    options: ApiRequestOptions = {},
  ): Promise<T> {
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    const url = new URL(`${this.baseUrl}${cleanPath}`);

    if (options.query) {
      for (const [key, val] of Object.entries(options.query)) {
        if (val !== undefined && val !== null) {
          url.searchParams.set(key, String(val));
        }
      }
    }

    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...this.defaultHeaders,
      ...options.headers,
    };

    if (this.token) {
      // An agent key's unlock part never goes on the wire; bearer part only.
      headers['Authorization'] = `Bearer ${toBearerCredential(this.token)}`;
    }

    let body: string | undefined = undefined;
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(options.body);
    }

    const res = await this.customFetch(url.toString(), {
      method,
      headers,
      body,
    });

    const isJson = res.headers.get('content-type')?.includes('application/json');
    const data = isJson ? await res.json().catch(() => null) : await res.text();

    if (!res.ok) {
      const errObj: any = typeof data === 'object' && data !== null ? data : {};
      const errMsg =
        errObj?.error?.message ||
        errObj?.error ||
        errObj?.message ||
        `Kylrix API error HTTP ${res.status}: ${res.statusText}`;
      const errCode = errObj?.error?.code || errObj?.code || (res.status === 401 ? 'unauthorized' : 'api_error');
      throw new KylrixApiError(errMsg, res.status, errCode, data);
    }

    if (data && typeof data === 'object' && 'ok' in data && 'data' in data) {
      return (data as any).data as T;
    }

    return data as T;
  }

  // ── 1. Authentication, Profile & Token Management ──
  public auth = {
    me: (): Promise<ProfileRecord> => this.request<ProfileRecord>('GET', '/me'),
    updateProfile: (data: Record<string, unknown>) =>
      this.request<any>('PATCH', '/me', { body: data }),
    preferences: (): Promise<Record<string, any>> => this.request('GET', '/preferences'),
    updatePreferences: (data: Record<string, unknown>) =>
      this.request('PATCH', '/preferences', { body: { preferences: data } }),
    notifications: (): Promise<{ notifications: any[]; unreadCount: number }> =>
      this.request('GET', '/notifications'),
    unreadNotificationCount: (): Promise<{ unreadCount: number }> =>
      this.request('GET', '/notifications/count'),
    markAllNotificationsRead: () => this.request('POST', '/notifications/read-all'),
    markNotificationRead: (id: string) =>
      this.request('POST', `/notifications/${encodeURIComponent(id)}/read`),
    tokenInfo: (): Promise<TokenInfoRecord> => this.request<TokenInfoRecord>('GET', '/token'),
    enclave: (): Promise<{ envelope: any; scopes: string[]; expiresAt: string | null }> =>
      this.request('GET', '/token/enclave'),
    revokeCurrentToken: (): Promise<{ success: boolean }> => this.request('DELETE', '/token'),
    scopes: (): Promise<ScopeCatalogRecord> => this.request<ScopeCatalogRecord>('GET', '/token/scopes'),
    updateScopes: (scopes: string[], mode: 'grant' | 'replace' = 'grant') =>
      this.request('POST', '/token/scopes', { body: { scopes, mode } }),
    listPats: () => this.request<any[]>('GET', '/pats'),
    createPat: (data: { name: string; scopes?: string[]; expiresInDays?: number }) =>
      this.request('POST', '/pats', { body: data }),
    revokePat: (patId: string) => this.request('DELETE', `/pats/${encodeURIComponent(patId)}`),
    signin: (credentials: { email?: string; password?: string; identifier?: string }) =>
      this.request<{ token: string; user: any }>('POST', '/auth/signin', { body: credentials }),
    status: (email?: string) =>
      this.request<Record<string, any>>('GET', '/auth/status', {
        query: email ? { email } : undefined,
      }),
    sendEmailOtp: (email: string) =>
      this.request<Record<string, any>>('POST', '/auth/otp/send', { body: { email } }),
    verifyEmailOtp: (data: { email: string; code: string; name?: string }) =>
      this.request<Record<string, any>>('POST', '/auth/otp/verify', { body: data }),
    sendTelegramOtp: (email: string) =>
      this.request<Record<string, any>>('POST', '/auth/telegram/send', { body: { email } }),
    verifyTelegramOtp: (data: { email: string; code: string }) =>
      this.request<Record<string, any>>('POST', '/auth/telegram/verify', { body: data }),
    sendEmailVerification: (email: string) =>
      this.request<Record<string, any>>('POST', '/auth/email/send', { body: { email } }),
    verifyEmail: (code: string) =>
      this.request<Record<string, any>>('POST', '/auth/email/verify', { body: { code } }),
    claimUsername: (username: string) =>
      this.request<Record<string, any>>('POST', '/auth/username', { body: { username } }),
    setMasterPassword: (data: {
      masterPass: string;
      currentMasterPass?: string;
      disableManaged?: boolean;
    }) => this.request<Record<string, any>>('POST', '/auth/keys/password', { body: data }),
    logout: () => this.request<{ success: boolean }>('DELETE', '/token'),
    guide: (opts: { workspaceId?: string | null; repo?: string | null; existingVersion?: string | null } = {}) =>
      this.request<Record<string, any>>('GET', '/agent/guide', {
        query: {
          workspaceId: opts.workspaceId ?? undefined,
          repo: opts.repo ?? undefined,
          existingVersion: opts.existingVersion ?? undefined,
        },
      }),
  };

  // ── 2. Workspaces ──
  public workspaces = {
    list: async (limit = 25): Promise<ListResult<WorkspaceRecord>> => {
      const raw = await this.request('GET', '/workspaces', { query: { limit } });
      return toListResult<WorkspaceRecord>(raw);
    },
    get: (id: string): Promise<WorkspaceRecord> => this.request('GET', `/workspaces/${id}`),
    create: (data: WorkspaceCreateInput): Promise<WorkspaceRecord> =>
      this.request('POST', '/workspaces', { body: data }),
    update: (id: string, data: WorkspaceUpdateInput): Promise<WorkspaceRecord> =>
      this.request('PATCH', `/workspaces/${id}`, { body: data }),
    delete: (id: string): Promise<{ success: boolean }> =>
      this.request('DELETE', `/workspaces/${id}`),
    listCollaborators: async (workspaceId: string): Promise<ListResult<any>> => {
      const raw = await this.request('GET', `/workspaces/${workspaceId}/collaborators`);
      return toListResult<any>(raw);
    },
    addCollaborator: (workspaceId: string, data: { userId?: string; agentId?: string; email?: string; permission?: string; role?: string }) =>
      this.request('POST', `/workspaces/${workspaceId}/collaborators`, {
        body: {
          userId: data.userId || data.email,
          agentId: data.agentId,
          permission: normalizeWorkspacePermission(data.permission || data.role),
        },
      }),
    updateCollaborator: (
      workspaceId: string,
      userId: string,
      data: { permission?: string; scope?: string; keychainScope?: boolean } = {},
    ) =>
      this.request(
        'PATCH',
        `/workspaces/${encodeURIComponent(workspaceId)}/collaborators/${encodeURIComponent(userId)}`,
        {
          body: {
            ...(data.permission || data.scope
              ? { permission: normalizeWorkspacePermission(data.permission || data.scope) }
              : {}),
            ...(typeof data.keychainScope === 'boolean'
              ? { keychainScope: data.keychainScope }
              : {}),
          },
        },
      ),
    listInvites: (workspaceId: string): Promise<WorkspaceInviteListResult> =>
      this.request('GET', `/workspaces/${encodeURIComponent(workspaceId)}/invites`),
    createInvite: (
      workspaceId: string,
      data: WorkspaceInviteCreateInput = {},
    ): Promise<EnsureWorkspaceInviteResult> =>
      this.request('POST', `/workspaces/${encodeURIComponent(workspaceId)}/invites`, { body: data }),
    updateInvite: (
      workspaceId: string,
      inviteId: string,
      data: WorkspaceInviteUpdateInput = {},
    ): Promise<WorkspaceInviteLink> =>
      this.request(
        'PATCH',
        `/workspaces/${encodeURIComponent(workspaceId)}/invites/${encodeURIComponent(inviteId)}`,
        { body: data },
      ),
    revokeInvite: (
      workspaceId: string,
      inviteId: string,
    ): Promise<{ id: string; revoked: boolean; success: boolean }> =>
      this.request(
        'DELETE',
        `/workspaces/${encodeURIComponent(workspaceId)}/invites/${encodeURIComponent(inviteId)}`,
      ),
  };

  // ── 3. Ideas (aliased to notes) ──
  public ideas = {
    list: async (opts: { limit?: number; workspaceId?: string | null } = {}): Promise<ListResult<NoteRecord>> => {
      const raw = await this.request('GET', '/notes', {
        query: {
          limit: opts.limit ?? 25,
          workspaceId: opts.workspaceId !== undefined ? opts.workspaceId : this.activeWorkspaceId,
        },
      });
      return toListResult<NoteRecord>(raw);
    },
    get: (id: string): Promise<NoteRecord> => this.request('GET', `/notes/${id}`),
    create: (data: NoteCreateInput): Promise<NoteRecord> =>
      this.request('POST', '/notes', {
        body: {
          ...data,
          workspaceId: data.workspaceId || this.activeWorkspaceId,
        },
      }),
    update: (id: string, data: NoteUpdateInput): Promise<NoteRecord> =>
      this.request('PATCH', `/notes/${id}`, { body: data }),
    delete: (id: string): Promise<{ success: boolean }> =>
      this.request('DELETE', `/notes/${id}`),
    articles: async (opts: { limit?: number; workspaceId?: string | null } = {}): Promise<ListResult<NoteRecord>> => {
      const res = await this.ideas.list(opts);
      const articles = (res.items || []).filter((item: any) => item.category === 'article');
      return toListResult<NoteRecord>(articles);
    },
  };
  public notes = this.ideas;

  // ── 4. Goals ──
  public goals = {
    list: async (opts: { limit?: number; workspaceId?: string | null; status?: string | null } = {}): Promise<ListResult<GoalRecord>> => {
      const raw = await this.request('GET', '/goals', {
        query: {
          limit: opts.limit ?? 25,
          workspaceId: opts.workspaceId !== undefined ? opts.workspaceId : this.activeWorkspaceId,
          status: opts.status || undefined,
        },
      });
      return toListResult<GoalRecord>(raw);
    },
    get: (id: string): Promise<GoalRecord> => this.request('GET', `/goals/${id}`),
    create: (data: GoalCreateInput): Promise<GoalRecord> =>
      this.request('POST', '/goals', {
        body: {
          ...data,
          workspaceId: data.workspaceId || this.activeWorkspaceId,
        },
      }),
    update: (id: string, data: GoalUpdateInput): Promise<GoalRecord> =>
      this.request('PATCH', `/goals/${id}`, { body: data }),
    delete: (id: string): Promise<{ success: boolean }> =>
      this.request('DELETE', `/goals/${id}`),
  };

  // ── 5. Events / Calendar ──
  public events = {
    list: async (opts: { limit?: number; workspaceId?: string | null } = {}): Promise<ListResult<EventRecord>> => {
      const raw = await this.request('GET', '/events', {
        query: {
          limit: opts.limit ?? 25,
          workspaceId: opts.workspaceId !== undefined ? opts.workspaceId : this.activeWorkspaceId,
        },
      });
      return toListResult<EventRecord>(raw);
    },
    get: (id: string): Promise<EventRecord> => this.request('GET', `/events/${id}`),
    create: (data: EventCreateInput): Promise<EventRecord> =>
      this.request('POST', '/events', {
        body: {
          ...data,
          workspaceId: data.workspaceId || this.activeWorkspaceId,
        },
      }),
    update: (id: string, data: EventUpdateInput): Promise<EventRecord> =>
      this.request('PATCH', `/events/${id}`, { body: data }),
    delete: (id: string): Promise<{ success: boolean }> =>
      this.request('DELETE', `/events/${id}`),
  };

  // ── 6. Forms ──
  public forms = {
    list: async (opts: { limit?: number; workspaceId?: string | null } = {}): Promise<ListResult<FormRecord>> => {
      const raw = await this.request('GET', '/forms', {
        query: {
          limit: opts.limit ?? 25,
          workspaceId: opts.workspaceId !== undefined ? opts.workspaceId : this.activeWorkspaceId,
        },
      });
      return toListResult<FormRecord>(raw);
    },
    get: (id: string): Promise<FormRecord> => this.request('GET', `/forms/${encodeURIComponent(id)}`),
    create: (data: FormCreateInput): Promise<FormRecord> =>
      this.request('POST', '/forms', {
        body: {
          ...data,
          workspaceId: data.workspaceId || this.activeWorkspaceId,
        },
      }),
    update: (id: string, data: Record<string, unknown>): Promise<FormRecord> =>
      this.request('PATCH', `/forms/${encodeURIComponent(id)}`, { body: data }),
    delete: (id: string): Promise<{ success: boolean }> =>
      this.request('DELETE', `/forms/${encodeURIComponent(id)}`),
    listResponses: async (id: string): Promise<any> => {
      const raw = await this.request('GET', `/forms/${encodeURIComponent(id)}/responses`);
      return Array.isArray(raw) ? raw : Array.isArray(raw?.responses) ? raw.responses : toListResult(raw);
    },
    submitResponse: (id: string, data: { answers: Record<string, string>; visitorId?: string; responseId?: string }) =>
      this.request<any>('POST', `/forms/${encodeURIComponent(id)}/responses`, { body: data }),
    getSubmission: (id: string, visitorId?: string) =>
      this.request<any>('GET', `/forms/${encodeURIComponent(id)}/submission`, {
        query: { visitorId },
      }),
    getPublic: (id: string) => this.request<any>('GET', `/forms/public/${encodeURIComponent(id)}`),
    getPublicSubmission: (id: string, visitorId?: string) =>
      this.request<any>('GET', `/forms/public/${encodeURIComponent(id)}/submission`, {
        query: { visitorId },
      }),
    submitPublic: (id: string, data: { answers: Record<string, string>; visitorId?: string; responseId?: string }) =>
      this.request<any>('POST', `/forms/public/${encodeURIComponent(id)}/responses`, { body: data }),
  };

  // ── 7. Flows ──
  public flows = {
    list: async (limit = 25): Promise<ListResult<FlowRecord>> => {
      const raw = await this.request('GET', '/flows', { query: { limit } });
      return toListResult<FlowRecord>(raw);
    },
    get: (id: string): Promise<FlowRecord> => this.request('GET', `/flows/${encodeURIComponent(id)}`),
    create: (data: FlowCreateInput): Promise<FlowRecord> =>
      this.request('POST', '/flows', { body: data }),
    update: (id: string, data: Partial<FlowCreateInput>): Promise<FlowRecord> =>
      this.request('PATCH', `/flows/${encodeURIComponent(id)}`, { body: data }),
    delete: (id: string): Promise<{ success: boolean }> =>
      this.request('DELETE', `/flows/${encodeURIComponent(id)}`),
    templates: (): Promise<{ items: any[] }> => this.request('GET', '/flows/templates'),
    primitives: (): Promise<{ actions: any[]; triggers: any[]; templates: any[] }> =>
      this.request('GET', '/flows/primitives'),
    draft: (prompt: string, workspaceId?: string | null): Promise<any> =>
      this.request('POST', '/flows/draft', { body: { prompt, workspaceId } }),
    run: (id: string, data: Record<string, unknown> = {}): Promise<any> =>
      this.request('POST', `/flows/${encodeURIComponent(id)}/run`, { body: data }),
    runs: (id: string, limit = 25): Promise<any> =>
      this.request('GET', `/flows/${encodeURIComponent(id)}/runs`, { query: { limit } }),
    install: (id: string, scope?: string): Promise<any> =>
      this.request('POST', `/flows/${encodeURIComponent(id)}/installations`, {
        body: scope ? { scope } : {},
      }),
    uninstall: (id: string): Promise<any> =>
      this.request('DELETE', `/flows/${encodeURIComponent(id)}/installations`),
    listInstallations: (): Promise<any[]> => this.request('GET', '/flows/installations'),
    listShared: (): Promise<any[]> => this.request('GET', '/flows/shared'),
    installShared: (id: string): Promise<any> =>
      this.request('POST', `/flows/shared/${encodeURIComponent(id)}/install`),
    uninstallShared: (id: string): Promise<any> =>
      this.request('DELETE', `/flows/shared/${encodeURIComponent(id)}`),
    listBindings: (id: string): Promise<any[]> =>
      this.request('GET', `/flows/${encodeURIComponent(id)}/bindings`),
    setBinding: (id: string, data: Record<string, unknown>): Promise<any> =>
      this.request('PATCH', `/flows/${encodeURIComponent(id)}/bindings`, { body: data }),
    removeBinding: (id: string, data: Record<string, unknown>): Promise<any> =>
      this.request('DELETE', `/flows/${encodeURIComponent(id)}/bindings`, { body: data }),
    getActivation: (id: string): Promise<any> =>
      this.request('GET', `/flows/${encodeURIComponent(id)}/activation`),
    updateActivation: (id: string, data: { enabled?: boolean; surfaces?: string[] }): Promise<any> =>
      this.request('PATCH', `/flows/${encodeURIComponent(id)}/activation`, { body: data }),
    share: (id: string, data: { isPublic: boolean; expectedUpdatedAt?: string }): Promise<any> =>
      this.request('POST', `/flows/${encodeURIComponent(id)}/share`, { body: data }),
    publish: (id: string, data: Record<string, unknown> = {}): Promise<any> =>
      this.request('POST', `/flows/${encodeURIComponent(id)}/publish`, { body: data }),
    getObjectFlows: (opts: { kind: string; id: string; workspaceId?: string | null }) =>
      this.request<any>('GET', '/flows/object', { query: opts }),
    setObjectFlow: (data: {
      kind: string;
      id: string;
      flowId: string;
      enabled: boolean;
      workspaceId?: string | null;
    }) => this.request<any>('POST', '/flows/object', { body: data }),
    getPublic: (id: string) => this.request<any>('GET', `/public/flows/${encodeURIComponent(id)}`),
  };

  // ── 8. Chats, Inbox & Hangouts ──
  public chats = {
    list: async (limit = 25): Promise<ListResult<ChatRecord>> => {
      const raw = await this.request('GET', '/chats', { query: { limit } });
      return toListResult<ChatRecord>(raw);
    },
    get: (id: string): Promise<ChatRecord> => this.request('GET', `/chats/${encodeURIComponent(id)}`),
    createConversation: (data: Record<string, unknown>) =>
      this.request<any>('POST', '/chats', { body: data }),
    deleteConversation: (id: string) =>
      this.request<any>('DELETE', `/chats/${encodeURIComponent(id)}`),
    markRead: (id: string) =>
      this.request<any>('POST', `/chats/${encodeURIComponent(id)}/read`),
    messages: async (
      conversationId: string,
      limit = 50,
      channelId?: string | null,
      opts: { before?: string; asAgentId?: string } = {},
    ): Promise<ListResult<ChatMessageRecord>> => {
      const raw = await this.request('GET', `/chats/${encodeURIComponent(conversationId)}/messages`, {
        query: {
          limit,
          channelId: channelId || undefined,
          before: opts.before,
          asAgentId: opts.asAgentId,
        },
      });
      return toListResult<ChatMessageRecord>(raw);
    },
    sendMessage: (data: {
      conversationId?: string;
      participantId?: string;
      content: string;
      channelId?: string | null;
      replyToMessageId?: string;
      asAgentId?: string;
      isEncrypted?: boolean;
    }) =>
      data.conversationId
        ? this.request('POST', `/chats/${encodeURIComponent(data.conversationId)}/messages`, { body: data })
        : this.request('POST', '/chats', { body: data }),
    channels: async (conversationId: string): Promise<ListResult<ChatChannelRecord>> => {
      const raw = await this.request('GET', `/chats/${encodeURIComponent(conversationId)}/channels`);
      return toListResult<ChatChannelRecord>(raw);
    },
    createChannel: (conversationId: string, name: string): Promise<ChatChannelRecord> =>
      this.request('POST', `/chats/${encodeURIComponent(conversationId)}/channels`, { body: { name } }),
    renameChannel: (conversationId: string, channelId: string, name: string): Promise<ChatChannelRecord> =>
      this.request('PATCH', `/chats/${encodeURIComponent(conversationId)}/channels/${encodeURIComponent(channelId)}`, { body: { name } }),
    deleteChannel: (conversationId: string, channelId: string): Promise<{ success: boolean }> =>
      this.request('DELETE', `/chats/${encodeURIComponent(conversationId)}/channels/${encodeURIComponent(channelId)}`),
    ensureWorkspaceInbox: (data: { workspaceId?: string; workspaceName?: string; inboxType?: 'workspace' | 'personal' }) =>
      this.request<any>('POST', '/inbox', { body: { ...data, inboxType: data.inboxType ?? 'workspace' } }),
    listInboxThreads: (conversationId: string) =>
      this.request<any[]>('GET', `/chats/${encodeURIComponent(conversationId)}/threads`),
    createInboxThread: (conversationId: string, data: { messageId: string; title?: string }) =>
      this.request<any>('POST', `/chats/${encodeURIComponent(conversationId)}/threads`, { body: data }),
    getInboxThread: (threadId: string) =>
      this.request<any>('GET', `/inbox/threads/${encodeURIComponent(threadId)}`),
    listInboxThreadMessages: (threadId: string, limit?: number) =>
      this.request<any[]>('GET', `/inbox/threads/${encodeURIComponent(threadId)}/messages`, {
        query: { limit },
      }),
    sendInboxThreadMessage: (threadId: string, content: string, id?: string) =>
      this.request<any>('POST', `/inbox/threads/${encodeURIComponent(threadId)}/messages`, {
        body: { content, id },
      }),
  };
  public hangouts = this.chats;

  // ── 9. Threads & Comments ──
  public threads = {
    list: async (opts: { limit?: number; parentKind?: string; parentId?: string } = {}): Promise<ListResult<ThreadRecord>> => {
      const raw = await this.request('GET', '/threads', { query: opts as any });
      return toListResult<ThreadRecord>(raw);
    },
    get: (id: string): Promise<ThreadRecord> => this.request('GET', `/threads/${encodeURIComponent(id)}`),
    ensure: (data: Record<string, unknown>) =>
      this.request<any>('POST', '/threads', { body: data }),
    messages: async (threadId: string, limit = 50): Promise<ListResult<ThreadMessageRecord>> => {
      const raw = await this.request('GET', `/threads/${encodeURIComponent(threadId)}/messages`, { query: { limit } });
      return toListResult<ThreadMessageRecord>(raw);
    },
    sendMessage: (threadId: string, content: string): Promise<ThreadMessageRecord> =>
      this.request('POST', `/threads/${encodeURIComponent(threadId)}/messages`, { body: { content } }),
    comments: async (targetType: string, targetId: string) => {
      const raw = await this.request('GET', '/comments', { query: { targetType, targetId } });
      return toListResult<any>(raw);
    },
    addComment: (targetType: string, targetId: string, content: string) =>
      this.request<any>('POST', '/comments', { body: { targetType, targetId, content } }),
  };

  // ── 10. Tags ──
  public tags = {
    list: async (): Promise<ListResult<TagRecord>> => {
      const raw = await this.request('GET', '/tags');
      return toListResult<TagRecord>(raw);
    },
    create: (data: TagCreateInput): Promise<TagRecord> =>
      this.request('POST', '/tags', { body: data }),
    delete: (id: string): Promise<{ success: boolean }> =>
      this.request('DELETE', `/tags/${id}`),
  };

  // ── 11. Trash ──
  public trash = {
    list: async (limit = 25): Promise<ListResult<TrashRecord>> => {
      const raw = await this.request('GET', '/trash', { query: { limit } });
      return toListResult<TrashRecord>(raw);
    },
    restore: (kind: string, id: string): Promise<{ restored: boolean }> =>
      this.request('POST', '/trash/restore', { body: { kind, id } }),
    purge: (kind: string, id: string): Promise<{ purged: boolean }> =>
      this.request('POST', '/trash/purge', { body: { kind, id } }),
  };

  // ── 12. Vault & Secrets ──
  public vault = {
    list: async (opts: { limit?: number; workspaceId?: string; mek?: string; sealed?: boolean } = {}): Promise<ListResult<any>> => {
      const raw = await this.request<any[]>('GET', '/vault', {
        query: {
          limit: opts.limit ?? 50,
          workspaceId: opts.workspaceId || this.activeWorkspaceId,
          sealed: opts.sealed ? 1 : undefined,
        },
        headers: opts.mek ? { 'x-mek': opts.mek } : undefined,
      });
      return toListResult<any>(raw);
    },
    get: (id: string, opts: { mek?: string; masterPassword?: string; shareKey?: string; format?: string; pure?: boolean; sealed?: boolean } = {}) =>
      this.request<any>('GET', `/vault/${id}`, {
        query: {
          format: opts.format,
          pure: opts.pure,
          sealed: opts.sealed ? 1 : undefined,
        },
        headers: {
          ...(opts.mek ? { 'x-mek': opts.mek } : {}),
          ...(opts.masterPassword ? { 'x-master-password': opts.masterPassword } : {}),
          ...(opts.shareKey ? { 'x-share-key': opts.shareKey } : {}),
        },
      }),
    create: (data: any, opts: { mek?: string; workspaceId?: string } = {}) =>
      this.request<any>('POST', '/vault', {
        body: {
          ...data,
          workspaceId: data.workspaceId || opts.workspaceId || this.activeWorkspaceId,
        },
        headers: opts.mek ? { 'x-mek': opts.mek } : undefined,
      }),
    update: (id: string, data: any, opts: { mek?: string } = {}) =>
      this.request<any>('PATCH', `/vault/${id}`, {
        body: data,
        headers: opts.mek ? { 'x-mek': opts.mek } : undefined,
      }),
    prune: (
      id: string,
      data: { sample?: string; keys?: string[]; dryRun?: boolean; apply?: boolean },
      opts: { mek?: string } = {},
    ) =>
      this.request<any>('POST', `/vault/${id}/prune`, {
        body: data,
        headers: opts.mek ? { 'x-mek': opts.mek } : undefined,
      }),
    delete: (id: string) => this.request('DELETE', `/vault/${id}`),
    unlockUserMek: () =>
      this.request<{
        success: boolean;
        keychain: { wrappedKey: string; salt: string; params?: unknown; isArgon?: boolean };
        isArgon?: boolean;
      }>('POST', '/vault/unlock'),
    keychainStatus: () =>
      this.request<{
        managedEnabled: boolean;
        managedAvailable: boolean;
        personalKeychain: boolean;
        mode: 'managed' | 'personal' | 'none';
      }>('GET', '/vault/keychain/status'),
    resolvePublic: (id: string, opts: { shareKey?: string; format?: string; pure?: boolean } = {}) =>
      this.request<any>('GET', `/vault/public/${id}`, {
        headers: opts.shareKey ? { 'x-share-key': opts.shareKey } : undefined,
        query: {
          format: opts.format,
          pure: opts.pure,
        },
      }),
  };

  // ── 13. TOTP 2FA Secrets ──
  public totp = {
    list: async (opts: { limit?: number; workspaceId?: string; mek?: string; sealed?: boolean } = {}): Promise<ListResult<any>> => {
      const raw = await this.request<any[]>('GET', '/totp', {
        query: {
          limit: opts.limit ?? 50,
          workspaceId: opts.workspaceId || this.activeWorkspaceId,
          sealed: opts.sealed ? 1 : undefined,
        },
        headers: opts.mek ? { 'x-mek': opts.mek } : undefined,
      });
      return toListResult<any>(raw);
    },
    get: (id: string, opts: { mek?: string; masterPassword?: string; sealed?: boolean } = {}) =>
      this.request<any>('GET', `/totp/${id}`, {
        query: {
          sealed: opts.sealed ? 1 : undefined,
        },
        headers: {
          ...(opts.mek ? { 'x-mek': opts.mek } : {}),
          ...(opts.masterPassword ? { 'x-master-password': opts.masterPassword } : {}),
        },
      }),
    create: (data: any, opts: { mek?: string; workspaceId?: string } = {}) =>
      this.request<any>('POST', '/totp', {
        body: {
          ...data,
          workspaceId: data.workspaceId || opts.workspaceId || this.activeWorkspaceId,
        },
        headers: opts.mek ? { 'x-mek': opts.mek } : undefined,
      }),
    update: (id: string, data: any, opts: { mek?: string } = {}) =>
      this.request<any>('PATCH', `/totp/${id}`, {
        body: data,
        headers: opts.mek ? { 'x-mek': opts.mek } : undefined,
      }),
    delete: (id: string) => this.request('DELETE', `/totp/${id}`),
  };

  // ── 14. Autonomous Agents, Identities & Sessions ──
  public agents = {
    list: async (opts: { includeDetached?: boolean; limit?: number } = {}): Promise<ListResult<any>> => {
      const raw = await this.request<any>('GET', '/agents/identities', {
        query: { includeDetached: opts.includeDetached, limit: opts.limit },
      });
      return toListResult<any>(raw);
    },
    get: (agentId: string) => this.request<any>('GET', `/agents/identities/${encodeURIComponent(agentId)}`),
    mint: (data: Record<string, unknown>) =>
      this.request<any>('POST', '/agents/identities', { body: data }),
    update: (agentId: string, data: Record<string, unknown>) =>
      this.request<any>('PATCH', `/agents/identities/${encodeURIComponent(agentId)}`, { body: data }),
    delete: (agentId: string) =>
      this.request<any>('DELETE', `/agents/identities/${encodeURIComponent(agentId)}`),
    listMemories: (agentId: string, opts: { key?: string; limit?: number } = {}) =>
      this.request<any[]>('GET', `/agents/identities/${encodeURIComponent(agentId)}/memories`, {
        query: opts,
      }),
    setMemory: (agentId: string, data: Record<string, unknown>) =>
      this.request<any>('POST', `/agents/identities/${encodeURIComponent(agentId)}/memories`, { body: data }),
    deleteMemory: (agentId: string, data: Record<string, unknown>) =>
      this.request<any>('DELETE', `/agents/identities/${encodeURIComponent(agentId)}/memories`, { body: data }),
    listContexts: (agentId: string, opts: { key?: string; limit?: number } = {}) =>
      this.request<any[]>('GET', `/agents/identities/${encodeURIComponent(agentId)}/contexts`, {
        query: opts,
      }),
    setContext: (agentId: string, data: Record<string, unknown>) =>
      this.request<any>('POST', `/agents/identities/${encodeURIComponent(agentId)}/contexts`, { body: data }),
    deleteContext: (agentId: string, data: Record<string, unknown>) =>
      this.request<any>('DELETE', `/agents/identities/${encodeURIComponent(agentId)}/contexts`, { body: data }),
    listPermissions: (agentId: string) =>
      this.request<any[]>('GET', `/agents/identities/${encodeURIComponent(agentId)}/permissions`),
    grantPermission: (agentId: string, data: Record<string, unknown>) =>
      this.request<any>('POST', `/agents/identities/${encodeURIComponent(agentId)}/permissions`, { body: data }),
    revokePermission: (agentId: string, data: Record<string, unknown>) =>
      this.request<any>('DELETE', `/agents/identities/${encodeURIComponent(agentId)}/permissions`, { body: data }),
    listOwnership: (agentId: string) =>
      this.request<any[]>('GET', `/agents/identities/${encodeURIComponent(agentId)}/ownership`),
    changeOwnership: (agentId: string, data: Record<string, unknown>) =>
      this.request<any>('POST', `/agents/identities/${encodeURIComponent(agentId)}/ownership`, { body: data }),
    unlockKeychain: (agentId: string) =>
      this.request<any>('POST', `/agents/identities/${encodeURIComponent(agentId)}/keychain/unlock`),
    rotateKeychain: (agentId: string) =>
      this.request<any>('POST', `/agents/identities/${encodeURIComponent(agentId)}/keychain/rotate`),
    upgradeStandalone: (agentId: string, data: Record<string, unknown> = {}) =>
      this.request<any>('POST', `/agents/identities/${encodeURIComponent(agentId)}/standalone`, { body: data }),
    initIdentity: (name: string, data: Record<string, unknown> = {}) =>
      this.request<any>('POST', `/agents/${encodeURIComponent(name)}/identity`, { body: data }),
    listSessions: async (opts: { limit?: number; harness?: string; workspaceId?: string; scope?: string } = {}): Promise<ListResult<any>> => {
      const raw = await this.request<any[]>('GET', '/agents/sessions', {
        query: {
          limit: opts.limit ?? 25,
          harness: opts.harness,
          workspaceId: opts.workspaceId || this.activeWorkspaceId,
          scope: opts.scope,
        },
      });
      return toListResult<any>(raw);
    },
    getSession: (id: string) => this.request<any>('GET', `/agents/sessions/${encodeURIComponent(id)}`),
    createHarnessSession: (data: { title: string; prompt?: string; harness?: string; workspaceId?: string; [key: string]: unknown }) =>
      this.request<any>('POST', '/agents/harness', {
        body: {
          ...data,
          workspaceId: data.workspaceId || this.activeWorkspaceId,
        },
      }),
    updateSession: (id: string, data: Record<string, unknown>) =>
      this.request<any>('PATCH', `/agents/sessions/${encodeURIComponent(id)}`, { body: data }),
    appendHarnessMirror: (sessionId: string, data: { transcript?: any; log?: string; [key: string]: unknown }) =>
      this.request<any>('POST', `/agents/sessions/${encodeURIComponent(sessionId)}/mirror`, { body: data }),
    deleteSession: (id: string) => this.request('DELETE', `/agents/sessions/${encodeURIComponent(id)}`),
    listMessages: (id: string) =>
      this.request<any[]>('GET', `/agents/sessions/${encodeURIComponent(id)}/messages`),
    postMessage: (id: string, data: Record<string, unknown>) =>
      this.request<any>('POST', `/agents/sessions/${encodeURIComponent(id)}/messages`, { body: data }),
    listCheckpoints: (id: string, opts: { sinceSeq?: number; limit?: number } = {}) =>
      this.request<any[]>('GET', `/agents/sessions/${encodeURIComponent(id)}/checkpoints`, {
        query: { since_seq: opts.sinceSeq, limit: opts.limit },
      }),
    createCheckpoint: (id: string, data: Record<string, unknown>) =>
      this.request<any>('POST', `/agents/sessions/${encodeURIComponent(id)}/checkpoints`, { body: data }),
    getBrief: (id: string) => this.request<any>('GET', `/agents/sessions/${encodeURIComponent(id)}/brief`),
    resume: (opts: { sessionId?: string; repo?: string; workspaceId?: string; sinceSeq?: number } = {}) =>
      this.request<any>('GET', '/agents/resume', {
        query: {
          sessionId: opts.sessionId,
          repo: opts.repo,
          workspaceId: opts.workspaceId || this.activeWorkspaceId,
          since_seq: opts.sinceSeq,
        },
      }),
    createKey: (data: { agentId: string; workspaceId?: string; scopes?: string[]; [key: string]: unknown }) =>
      this.request<any>('POST', '/agents/keys', { body: data }),
    provision: (data: any) => this.request<any>('POST', '/agents/provision', { body: data }),
  };

  // ── 14c. Harnesses, Driver Claims & Instructors ──
  public harnesses = {
    register: (data: Record<string, unknown>) =>
      this.request<any>('POST', '/harnesses/register', { body: data }),
    list: async (limit?: number) => {
      const raw = await this.request<any>('GET', '/harnesses', { query: { limit } });
      return raw?.harnesses ?? raw;
    },
    overview: () => this.request<any>('GET', '/harnesses', { query: { overview: 'true' } }),
    get: (id: string) => this.request<any>('GET', `/harnesses/${encodeURIComponent(id)}`),
    listClaims: (opts: Record<string, string | boolean | undefined> = {}) =>
      this.request<any>('GET', '/harnesses/claims', { query: opts }),
    claim: (data: Record<string, unknown>) =>
      this.request<any>('POST', '/harnesses/claims', { body: data }),
    heartbeat: (claimId: string, data: Record<string, unknown> = {}) =>
      this.request<any>('POST', `/harnesses/claims/${encodeURIComponent(claimId)}/heartbeat`, { body: data }),
    release: (claimId: string, data: Record<string, unknown> = {}) =>
      this.request<any>('POST', `/harnesses/claims/${encodeURIComponent(claimId)}/release`, { body: data }),
    deleteClaim: (claimId: string) =>
      this.request<any>('DELETE', `/harnesses/claims/${encodeURIComponent(claimId)}`),
    listInstructors: (opts: { targetType?: string; targetId?: string; includeRevoked?: boolean } = {}) =>
      this.request<any>('GET', '/harnesses/instructors', { query: opts }),
    grantInstructor: (data: Record<string, unknown>) =>
      this.request<any>('POST', '/harnesses/instructors', { body: data }),
    revokeInstructor: (id: string) =>
      this.request<any>('DELETE', `/harnesses/instructors/${encodeURIComponent(id)}`),
  };

  // ── 14d. Public Feedback / Bug Reports ──
  public feedback = {
    submit: (data: {
      details: string;
      title?: string;
      category?: string;
      module?: string | string[];
      metadata?: Record<string, unknown>;
      source?: string;
    }) => this.request<{ id: string; formId: string }>('POST', '/feedback', { body: data }),
  };

  // ── 15. Billing & Subscription ──
  public billing = {
    status: () => this.request<any>('GET', '/billing/status'),
    checkout: (data: {
      planId: string;
      method?: string;
      months?: number;
      seats?: number;
      countryCode?: string;
      ticker?: string;
      couponId?: string;
      giftRecipientId?: string;
      giftRecipientName?: string;
      giftMessage?: string;
    }) => this.request<any>('POST', '/billing/checkout', { body: data }),
    coins: () => this.request<any[]>('GET', '/billing/coins'),
    listPayments: (opts: { status?: string; limit?: number } = {}) =>
      this.request<any>('GET', '/billing/payments', { query: opts }),
    getPayment: (id: string) =>
      this.request<any>('GET', `/billing/payments/${encodeURIComponent(id)}`),
    refreshPayment: (id: string) =>
      this.request<any>('POST', `/billing/payments/${encodeURIComponent(id)}/refresh`),
    cancelPayment: (id: string) =>
      this.request<any>('POST', `/billing/payments/${encodeURIComponent(id)}/cancel`),
    resumePayment: (id: string) =>
      this.request<any>('POST', `/billing/payments/${encodeURIComponent(id)}/resume`),
    claimCoupon: (couponId: string) =>
      this.request<any>('POST', '/billing/claim', { body: { couponId } }),
  };

  // ── 15d. Feed & Articles ──
  public feed = {
    publish: (data: Record<string, unknown>) =>
      this.request<any>('POST', '/feed/publish', { body: data }),
    unpublish: (data: Record<string, unknown>) =>
      this.request<any>('POST', '/feed/unpublish', { body: data }),
    publishable: () => this.request<any[]>('GET', '/feed/publishable'),
    list: async (opts: {
      limit?: number;
      category?: string;
      sourceKind?: string;
      author?: string;
      handle?: string;
    } = {}): Promise<ListResult<any>> => {
      const raw = await this.request<any>('GET', '/feed', { query: opts });
      return toListResult<any>(raw);
    },
    get: (id: string) => this.request<any>('GET', `/feed/${encodeURIComponent(id)}`),
    create: (data: Record<string, unknown>) =>
      this.request<any>('POST', '/feed', { body: data }),
    update: (id: string, data: Record<string, unknown>) =>
      this.request<any>('PATCH', `/feed/${encodeURIComponent(id)}`, { body: data }),
    delete: (id: string) =>
      this.request<any>('DELETE', `/feed/${encodeURIComponent(id)}`),
    like: (id: string) => this.request<any>('POST', `/feed/${encodeURIComponent(id)}/like`),
    repost: (id: string, data: Record<string, unknown> = {}) =>
      this.request<any>('POST', `/feed/${encodeURIComponent(id)}/repost`, { body: data }),
    save: (id: string) => this.request<any>('POST', `/feed/${encodeURIComponent(id)}/save`),
    comments: async (id: string) => {
      const raw = await this.request<any>('GET', `/feed/${encodeURIComponent(id)}/comments`);
      return toListResult<any>(raw);
    },
    addComment: (id: string, data: Record<string, unknown>) =>
      this.request<any>('POST', `/feed/${encodeURIComponent(id)}/comments`, { body: data }),
    deleteComment: (id: string, commentId: string) =>
      this.request<any>('DELETE', `/feed/${encodeURIComponent(id)}/comments/${encodeURIComponent(commentId)}`),
    attachObject: (id: string, data: Record<string, unknown>) =>
      this.request<any>('POST', `/feed/${encodeURIComponent(id)}/objects`, { body: data }),
    detachObject: (id: string, data: Record<string, unknown>) =>
      this.request<any>('DELETE', `/feed/${encodeURIComponent(id)}/objects`, { body: data }),
  };
  public articles = {
    list: async (opts: { limit?: number; author?: string; handle?: string } = {}): Promise<ListResult<any>> => {
      const raw = await this.request<any>('GET', '/articles', { query: opts });
      return toListResult<any>(raw);
    },
    create: (data: Record<string, unknown>) =>
      this.request<any>('POST', '/articles', { body: data }),
    get: (id: string) => this.request<any>('GET', `/articles/${encodeURIComponent(id)}`),
    update: (id: string, data: Record<string, unknown>) =>
      this.request<any>('PATCH', `/articles/${encodeURIComponent(id)}`, { body: data }),
    delete: (id: string) =>
      this.request<any>('DELETE', `/articles/${encodeURIComponent(id)}`),
    chapters: async (id: string) => {
      const raw = await this.request<any>('GET', `/articles/${encodeURIComponent(id)}/chapters`);
      return toListResult<any>(raw);
    },
    addChapter: (id: string, data: Record<string, unknown>) =>
      this.request<any>('POST', `/articles/${encodeURIComponent(id)}/chapters`, { body: data }),
    updateChapter: (id: string, chapterId: string, data: Record<string, unknown>) =>
      this.request<any>('POST', `/articles/${encodeURIComponent(id)}/chapters/${encodeURIComponent(chapterId)}`, { body: data }),
    removeChapter: (id: string, chapterId: string) =>
      this.request<any>('DELETE', `/articles/${encodeURIComponent(id)}/chapters/${encodeURIComponent(chapterId)}`),
    reorder: (id: string, data: Record<string, unknown>) =>
      this.request<any>('POST', `/articles/${encodeURIComponent(id)}/reorder`, { body: data }),
  };

  // ── 15e. Scheduler & Security Manager ──
  public scheduler = {
    jobs: (limit?: number) =>
      this.request<any[]>('GET', '/scheduler/jobs', { query: { limit } }),
    schedule: (data: {
      toolId: string;
      params?: Record<string, unknown>;
      runAt: string;
      intervalSeconds?: number;
      maxAttempts?: number;
    }) => this.request<any>('POST', '/scheduler/jobs', { body: data }),
    reschedule: (id: string, runAt: string) =>
      this.request<any>('PATCH', `/scheduler/jobs/${encodeURIComponent(id)}`, { body: { runAt } }),
    cancel: (id: string) =>
      this.request<any>('DELETE', `/scheduler/jobs/${encodeURIComponent(id)}`),
  };
  public security = {
    status: () => this.request<any>('GET', '/security'),
    scan: () => this.request<any>('POST', '/security/scan'),
    revokeRemote: (tokenId: string, data: Record<string, unknown> = {}) =>
      this.request<any>('DELETE', `/security/tokens/${encodeURIComponent(tokenId)}`, { body: data }),
    reportLeak: (tokenId: string, data: Record<string, unknown> = {}) =>
      this.request<any>('POST', `/security/tokens/${encodeURIComponent(tokenId)}/report-leak`, { body: data }),
    restrict: (tokenId: string, data: Record<string, unknown>) =>
      this.request<any>('POST', `/security/tokens/${encodeURIComponent(tokenId)}/restrict`, { body: data }),
  };

  // ── 15f. Public (unauthenticated) reads & reporting ──
  public publicApi = {
    feed: (opts: Record<string, string | number | undefined> = {}) =>
      this.request<any>('GET', '/feed', { query: opts }),
    feedItem: (id: string) => this.request<any>('GET', `/feed/${encodeURIComponent(id)}`),
    feedComments: (id: string) =>
      this.request<any>('GET', `/feed/${encodeURIComponent(id)}/comments`),
    article: (id: string) => this.request<any>('GET', `/articles/${encodeURIComponent(id)}`),
    articleChapters: (id: string) =>
      this.request<any>('GET', `/articles/${encodeURIComponent(id)}/chapters`),
    goal: (id: string) => this.request<any>('GET', `/goals/public/${encodeURIComponent(id)}`),
    event: (id: string) => this.request<any>('GET', `/events/public/${encodeURIComponent(id)}`),
    flow: (id: string) => this.request<any>('GET', `/flows/public/${encodeURIComponent(id)}`),
    idea: (id: string) => this.request<any>('GET', `/ideas/public/${encodeURIComponent(id)}`),
    form: (id: string) => this.request<any>('GET', `/forms/public/${encodeURIComponent(id)}`),
    vault: (id: string, opts: { format?: string; pure?: boolean } = {}, headers: Record<string, string> = {}) =>
      this.request<any>('GET', `/vault/public/${encodeURIComponent(id)}`, {
        query: { format: opts.format, pure: opts.pure ? '1' : undefined },
        headers,
      }),
    reportVault: (id: string, data: { reason?: string; details?: string }) =>
      this.request<any>('POST', `/vault/public/${encodeURIComponent(id)}/report`, { body: data }),
  };

  // ── 15a. Platform admin (ADMINS allowlist + security:write) ──
  public admin = {
    operation: (operation: string, input: Record<string, unknown> = {}): Promise<any> => {
      switch (operation) {
        case 'stats':
          return this.request('GET', '/admin/stats');
        case 'users.list':
          return this.request('POST', '/admin/users', { body: input });
        case 'coupons.list':
          return this.request('GET', '/admin/coupons');
        case 'coupons.create':
          return this.request('POST', '/admin/coupons', { body: input });
        case 'coupons.revoke':
          return this.request('POST', `/admin/coupons/${encodeURIComponent(String(input.couponId || ''))}/revoke`);
        case 'coupons.delete':
          return this.request('DELETE', `/admin/coupons/${encodeURIComponent(String(input.couponId || ''))}`);
        case 'emails.send':
          return this.request('POST', '/admin/emails', { body: input });
        case 'emails.campaign.prepare':
          return this.request('POST', '/admin/emails/campaign/prepare', { body: input });
        case 'emails.templates.list':
          return this.request('GET', '/admin/emails/templates');
        case 'emails.templates.create':
          return this.request('POST', '/admin/emails/templates', { body: input });
        case 'emails.templates.update':
          return this.request(
            'POST',
            `/admin/emails/templates/${encodeURIComponent(String(input.templateId || input.id || ''))}`,
            { body: input },
          );
        case 'emails.templates.delete':
          return this.request(
            'DELETE',
            `/admin/emails/templates/${encodeURIComponent(String(input.templateId || input.id || ''))}`,
          );
        case 'emails.recipients.list':
          return this.request('POST', '/admin/emails/recipients', { body: input });
        case 'emails.loops.status':
          return this.request('GET', '/admin/emails/loops');
        case 'emails.lists.create':
          return this.request('POST', '/admin/emails/lists', { body: input });
        case 'emails.contacts.sync':
          return this.request('POST', '/admin/emails/contacts/sync', { body: input });
        case 'emails.campaign.sync':
          return this.request('POST', '/admin/emails/campaign/sync', { body: input });
        case 'emails.campaign.render':
          return this.request('POST', '/admin/emails/campaign/render', { body: input });
        case 'emails.campaign.preview':
          return this.request('POST', '/admin/emails/campaign/preview', { body: input });
        case 'seal.status':
          return this.request('GET', '/admin/seal-key');
        case 'billing.overview':
          return this.request('POST', '/admin/billing', { body: input });
        case 'exports.generate':
          return this.request('POST', '/admin/exports', { body: input });
        case 'documents.generate':
          return this.request('POST', '/admin/documents', { body: input });
        case 'ai.analyze':
          return this.request('POST', '/admin/ai', { body: input });
        default:
          throw new Error(`Unsupported admin operation: ${operation}`);
      }
    },
    audit: (input: Record<string, unknown> = {}): Promise<any> =>
      this.request('GET', '/admin/audit', {
        query: input as Record<string, string | number | boolean | null | undefined>,
      }),
  };

  // ── 15b. Universal Collaboration ──
  public collaborators = {
    sharedWithMe: async (): Promise<ListResult<any>> => {
      const raw = await this.request('GET', '/collaborators');
      return toListResult<any>(raw?.shared ?? raw);
    },
    list: async (resourceType: string, resourceId: string): Promise<ListResult<any>> => {
      const raw = await this.request('GET', '/collaborators', {
        query: { resourceType, resourceId },
      });
      return toListResult<any>(raw);
    },
    invite: (data: { resourceType: string; resourceId: string; targetUserId: string; permission?: string }) =>
      this.request('POST', '/collaborators', {
        body: { ...data, permission: (data.permission || 'write').toLowerCase() },
      }),
    respond: (data: { resourceType: string; resourceId: string; accept?: boolean }) =>
      this.request('PATCH', '/collaborators', {
        body: { ...data, accept: data.accept !== false },
      }),
    remove: (data: { resourceType: string; resourceId: string; targetUserId: string }) =>
      this.request('DELETE', '/collaborators', { body: data }),
    createToken: (data: {
      resourceId?: string;
      resourceType?: string;
      resources?: Array<{ resourceId: string; resourceType?: string }>;
      permission?: string;
      name?: string;
      expiresInDays?: number;
    }) =>
      this.request<{ token: string; view: any }>('POST', '/collaborators/tokens', {
        body: { ...data, permission: data.permission || 'read' },
      }),
    listTokens: async (filters: { resourceType?: string; resourceId?: string } = {}) => {
      const raw = await this.request<any>('GET', '/collaborators/tokens', { query: filters });
      return toListResult<any>(raw?.tokens ?? raw);
    },
    getToken: (tokenId: string) => this.request<any>('GET', `/collaborators/tokens/${tokenId}`),
    updateToken: (tokenId: string, data: { permission: string; name?: string }) =>
      this.request<any>('PATCH', `/collaborators/tokens/${tokenId}`, { body: data }),
    revokeToken: (tokenId: string) =>
      this.request<any>('DELETE', `/collaborators/tokens/${tokenId}`),
  };

  // ── 15c. Graph objects, identities, and node sync ──
  public objects = {
    list: async (limit = 50, workspaceId?: string | null): Promise<ListResult<any>> => {
      const raw = await this.request('GET', '/objects', {
        query: {
          limit,
          workspaceId:
            workspaceId !== undefined ? workspaceId : this.activeWorkspaceId,
        },
      });
      return toListResult<any>(raw);
    },
    move: (data: {
      kind: string;
      id: string;
      targetWorkspaceId?: string | null;
      sourceWorkspaceId?: string | null;
      vault?: Record<string, unknown>;
      totp?: Record<string, unknown>;
    }) => this.request<any>('POST', '/objects/move', { body: data }),
    attachToWorkspace: (workspaceId: string, data: Record<string, unknown>) =>
      this.request<any>('POST', `/workspaces/${encodeURIComponent(workspaceId)}/objects`, { body: data }),
  };
  public identities = {
    list: async (): Promise<ListResult<any>> => {
      const raw = await this.request('GET', '/identities');
      return toListResult<any>(raw);
    },
  };
  public sync = {
    handshake: () => this.request<any>('GET', '/sync/handshake'),
    account: (data: Record<string, any>) => this.request<any>('POST', '/sync/account', { body: data }),
  };

  // ── 16. Global Search ──
  public search = {
    remote: (query: string) => this.request<any>('GET', '/search', { query: { q: query } }),
    query: async (searchTerm: string, opts: { workspaceId?: string; limit?: number } = {}) => {
      const q = searchTerm.toLowerCase().trim();
      const wsId = opts.workspaceId || this.activeWorkspaceId;
      const limit = opts.limit || 20;

      const [ideasRes, goalsRes, eventsRes, formsRes, flowsRes] = await Promise.allSettled([
        this.ideas.list({ workspaceId: wsId, limit }),
        this.goals.list({ workspaceId: wsId, limit }),
        this.events.list({ workspaceId: wsId, limit }),
        this.forms.list({ workspaceId: wsId, limit }),
        this.flows.list(limit),
      ]);

      const results: { kind: string; id: string; title: string; snippet?: string }[] = [];

      if (ideasRes.status === 'fulfilled' && ideasRes.value?.items) {
        for (const i of ideasRes.value.items) {
          if (i.title?.toLowerCase().includes(q) || i.content?.toLowerCase().includes(q)) {
            results.push({ kind: 'idea', id: i.id, title: i.title || '(Untitled Idea)', snippet: i.content?.substring(0, 100) });
          }
        }
      }

      if (goalsRes.status === 'fulfilled' && goalsRes.value?.items) {
        for (const g of goalsRes.value.items) {
          if (g.title?.toLowerCase().includes(q) || g.description?.toLowerCase().includes(q)) {
            results.push({ kind: 'goal', id: g.id, title: g.title || '(Untitled Goal)', snippet: g.description?.substring(0, 100) });
          }
        }
      }

      if (eventsRes.status === 'fulfilled' && eventsRes.value?.items) {
        for (const e of eventsRes.value.items) {
          if (e.title?.toLowerCase().includes(q) || e.description?.toLowerCase().includes(q)) {
            results.push({ kind: 'event', id: e.id, title: e.title, snippet: e.description?.substring(0, 100) });
          }
        }
      }

      if (formsRes.status === 'fulfilled' && formsRes.value?.items) {
        for (const f of formsRes.value.items) {
          if (f.title?.toLowerCase().includes(q)) {
            results.push({ kind: 'form', id: f.id, title: f.title || '(Untitled Form)' });
          }
        }
      }

      if (flowsRes.status === 'fulfilled' && flowsRes.value?.items) {
        for (const fl of flowsRes.value.items) {
          if (fl.title?.toLowerCase().includes(q) || fl.description?.toLowerCase().includes(q)) {
            results.push({ kind: 'flow', id: fl.id, title: fl.title || '(Untitled Flow)', snippet: fl.description?.substring(0, 100) });
          }
        }
      }

      return results;
    },
  };

  // ── 17. Model Context Protocol (MCP) Dispatch ──
  public mcp = {
    listTools: () =>
      this.request<any>('POST', '/mcp', {
        body: {
          jsonrpc: '2.0',
          id: ulid(),
          method: 'tools/list',
          params: {},
        },
      }),
    callTool: (name: string, args: Record<string, any> = {}) =>
      this.request('POST', '/mcp', {
        body: {
          jsonrpc: '2.0',
          id: ulid(),
          method: 'tools/call',
          params: { name, arguments: args },
        },
      }),
  };
}

export function createKylrixClient(options?: KylrixClientOptions): KylrixClient {
  return new KylrixClient(options);
}
